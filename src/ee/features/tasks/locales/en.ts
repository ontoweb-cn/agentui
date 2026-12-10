// Task center strings (moved from models/locales into the tasks module, 2026-12-10).
// Namespace stays models.tasks.* (page t() calls unchanged); deep-merged via this
// module manifest's i18n.lazy, non-conflicting with the models module strings.

export default {
  models: {
      tasks: {
        title: 'Task Center',
        subtitle:
          'Unified view of KG, training and annotation tasks (read & stop)',
        confirm: {
          cancel: 'Stop this task? This cannot be undone.',
        },
        stats: {
          title: 'Task statistics',
          name: 'Name',
          total: 'Total',
          bySource: 'By source',
          byDomain: 'By domain',
          empty: 'No tasks in this window',
          loading: 'Loading statistics…',
          refresh: 'Refresh',
          hint: 'Aggregated from the mirror table by update time, not live upstream data.',
          window: {
            '30m': '30 min',
            '24h': '24 h',
            '7d': '7 days',
          },
        },
        refresh: 'Refresh',
        loadMore: 'Load more',
        loading: 'Loading tasks…',
        empty: 'No tasks.',
        degraded: 'Showing mirror snapshot; upstream unavailable',
        events: 'Event timeline',
        eventsEmpty: 'No events for this task.',
        filter: {
          keyword: 'Search title or id',
          allStatus: 'All statuses',
          allSource: 'All sources',
          allDomain: 'All domains',
        },
        status: {
          queued: 'Queued',
          running: 'Running',
          succeeded: 'Succeeded',
          failed: 'Failed',
          cancelled: 'Cancelled',
          paused: 'Paused',
          unknown: 'Unknown',
        },
        source: {
          ontoweb: 'Knowledge Graph',
          aidevops: 'Training',
          aihub: 'AI Hub',
        },
        domain: {
          kg: 'Knowledge Graph',
          training: 'Training',
          annotation: 'Annotation',
        },
        col: {
          title: 'Task',
          source: 'Source',
          type: 'Type',
          status: 'Status',
          progress: 'Progress',
          createdAt: 'Created',
          actions: 'Actions',
        },
        action: {
          detail: 'Details',
          close: 'Close',
        },
        op: {
          cancel: 'Stop',
          pause: 'Pause',
          resume: 'Resume',
          retry: 'Retry',
        },
        warning: {
          OWNER_FILTER_UNAVAILABLE:
            '“Only mine” is unavailable (owner mapping pending); showing all tasks',
          ANNOTATION_PAGING_EXCLUDED:
            'Annotation tasks are excluded when paging across sources',
        },
      },
  },
};
