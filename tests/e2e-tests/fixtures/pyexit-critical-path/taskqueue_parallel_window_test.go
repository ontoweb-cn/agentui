// Tests for the parallel-window ownership rule (pyexit-critical-path, D-PCP-01).
//
// While the Python executor and the Go worker both consume the production
// group, a new message goes to whoever reads it first; what must NOT happen is
// the Go worker taking an entry the Python executor is still working on. These
// tests pin both halves: Python's in-flight entries stay put, and a dead Go
// worker's entries still come back to the family.
//
//	REDIS_E2E_ADDR=127.0.0.1:6379 go test ./internal/taskqueue/ -run 'Window|Family'
//
//	Copyright 2024 The ONTOWEB Authors. All Rights Reserved.
//	Licensed under the Apache License, Version 2.0.
package taskqueue

import (
	"context"
	"testing"
	"time"

	"github.com/redis/go-redis/v9"
)

// ownerOf reports which consumer currently holds one pending entry.
func ownerOf(t *testing.T, c *Client, stream, id string) string {
	t.Helper()
	rows, err := c.rdb.XPendingExt(context.Background(), &redis.XPendingExtArgs{
		Stream: stream, Group: testGroup, Start: id, End: id, Count: 1,
	}).Result()
	if err != nil {
		t.Fatalf("xpending %s: %v", id, err)
	}
	if len(rows) != 1 {
		t.Fatalf("entry %s is not pending (rows=%d)", id, len(rows))
	}
	return rows[0].Consumer
}

// pythonConsumer has the shape of the Python executor's name
// (rag/svr/task_executor.py:1997: task_executor_<type>_<index>).
const pythonConsumer = "task_executor_common_intellect-rag-pod_0"

// takeWithoutClaiming reads one new entry as `name` and never acks it, with
// stale-claiming switched off so the entry cannot change hands on its own.
func takeWithoutClaiming(t *testing.T, c *Client, stream, name string) *Message {
	t.Helper()
	a := &Client{rdb: c.rdb, groups: c.groups, staleIdle: -1}
	msg, err := a.Consume(context.Background(), []string{stream}, testGroup, name)
	if err != nil || msg == nil {
		t.Fatalf("%s read = %v, %v", name, msg, err)
	}
	return msg
}

// The hazard itself: a Python executor's entry that has been in flight longer
// than the idle threshold must not be claimed by a Go worker of the same group.
// XAUTOCLAIM over the whole pending list does exactly that, and neither side
// holds a task lock, so a takeover means two stacks run one task.
func TestClaimStaleNeverTakesPythonInflightEntry(t *testing.T) {
	c := newRealClient(t)
	ctx := context.Background()
	stream := testStream("window")
	cleanStream(t, c, stream)
	mustEnsureGroup(t, c, stream)
	if err := c.Enqueue(ctx, stream, map[string]any{"id": "py-task"}); err != nil {
		t.Fatalf("enqueue: %v", err)
	}
	held := takeWithoutClaiming(t, c, stream, pythonConsumer)
	time.Sleep(50 * time.Millisecond)

	claimed, err := c.ClaimStale(ctx, []string{stream}, testGroup, "task_executor_go_common_newpod", time.Millisecond)
	if err != nil {
		t.Fatalf("claim: %v", err)
	}
	if len(claimed) != 0 {
		t.Fatalf("Go worker took %d in-flight entry(ies) owned by %q (ids %v): Python keeps processing while Go starts the same task",
			len(claimed), pythonConsumer, claimed[0].ID)
	}

	// Ownership is unchanged: the entry is still pending under the Python name.
	if owner := ownerOf(t, c, stream, held.ID); owner != pythonConsumer {
		t.Fatalf("entry %s owner = %q, want %q", held.ID, owner, pythonConsumer)
	}
}

// The other half: scoping the claim to the family must not cost recovery. A Go
// worker that died mid-task leaves its entry with a task_executor_go_* owner,
// and the replacement worker must take it over with the original id.
func TestClaimStaleRecoversDeadFamilyWorker(t *testing.T) {
	c := newRealClient(t)
	ctx := context.Background()
	stream := testStream("family")
	cleanStream(t, c, stream)
	mustEnsureGroup(t, c, stream)
	if err := c.Enqueue(ctx, stream, map[string]any{"id": "go-task"}); err != nil {
		t.Fatalf("enqueue: %v", err)
	}
	held := takeWithoutClaiming(t, c, stream, "task_executor_go_common_oldpod")
	time.Sleep(50 * time.Millisecond)

	claimed, err := c.ClaimStale(ctx, []string{stream}, testGroup, "task_executor_go_common_newpod", time.Millisecond)
	if err != nil {
		t.Fatalf("claim: %v", err)
	}
	if len(claimed) != 1 || claimed[0].ID != held.ID {
		t.Fatalf("claimed %+v, want the dead worker's entry %s", claimed, held.ID)
	}
	if claimed[0].Consumer != "task_executor_go_common_newpod" {
		t.Fatalf("claimed by %q", claimed[0].Consumer)
	}
}

// A page of pending entries that holds nothing but foreign owners must not
// loop forever, and a family entry behind it must still be reached.
func TestClaimStaleSkipsForeignPageAndReachesFamily(t *testing.T) {
	c := newRealClient(t)
	ctx := context.Background()
	stream := testStream("mixed")
	cleanStream(t, c, stream)
	mustEnsureGroup(t, c, stream)
	for i := 0; i < StaleClaimBatch+2; i++ {
		if err := c.Enqueue(ctx, stream, map[string]any{"id": "py"}); err != nil {
			t.Fatalf("enqueue: %v", err)
		}
	}
	var last *Message
	for i := 0; i < StaleClaimBatch+2; i++ {
		last = takeWithoutClaiming(t, c, stream, pythonConsumer)
	}
	if err := c.Enqueue(ctx, stream, map[string]any{"id": "go"}); err != nil {
		t.Fatalf("enqueue: %v", err)
	}
	goHeld := takeWithoutClaiming(t, c, stream, "task_executor_go_common_oldpod")
	_ = last
	time.Sleep(50 * time.Millisecond)

	done := make(chan []*Message, 1)
	go func() {
		msgs, _ := c.ClaimStale(ctx, []string{stream}, testGroup, "task_executor_go_common_newpod", time.Millisecond)
		done <- msgs
	}()
	select {
	case msgs := <-done:
		if len(msgs) != 1 || msgs[0].ID != goHeld.ID {
			t.Fatalf("claimed %+v, want exactly the family entry %s", msgs, goHeld.ID)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("claim did not return: a page of foreign entries stalled the scan")
	}
}
