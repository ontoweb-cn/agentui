import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import authorizationUtil, {
  getAuthorization,
} from '@/utils/authorization-util';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUid } from '../ids';
import type { ModelRecord } from '../types';
import { ModelCenterSectionState } from './section-state';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  pending?: boolean;
}

interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
}

const ENDPOINT = '/api/bff/aistack/v1/chat/completions';
const PLAYGROUND_STORAGE_PREFIX = 'tgc-model-playground:';

interface PersistedPlayground {
  sessions: ChatSession[];
  activeSessionId: string;
  input: string;
  systemPrompt: string;
  temperature: string;
  topP: string;
  maxTokens: string;
  repetitionPenalty: string;
  customParams: string;
}

/** 单会话最多持久化的消息条数与整体序列化上限，避免写爆 localStorage。 */
const MAX_PERSISTED_MESSAGES = 40;
const MAX_PERSISTED_BYTES = 200_000;

/** 会话归属人：同一浏览器换账号时不复用上一个账号的历史。 */
function storageOwner(): string {
  try {
    const info = authorizationUtil?.getUserInfoObject?.() as
      | Record<string, unknown>
      | null
      | undefined;
    const id =
      info?.member_id ??
      info?.memberId ??
      info?.principal_id ??
      info?.principalId ??
      info?.id;
    return typeof id === 'string' || typeof id === 'number'
      ? String(id)
      : 'anonymous';
  } catch {
    return 'anonymous';
  }
}

function storageKey(modelId: string): string {
  return `${PLAYGROUND_STORAGE_PREFIX}${storageOwner()}:${modelId}`;
}

function isPersistedMessage(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const message = value as Record<string, unknown>;
  return (
    (message.role === 'user' || message.role === 'assistant') &&
    typeof message.content === 'string' &&
    (message.reasoning === undefined || typeof message.reasoning === 'string')
  );
}

function isPersistedSession(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const session = value as Record<string, unknown>;
  return (
    typeof session.id === 'string' &&
    Array.isArray(session.messages) &&
    session.messages.every(isPersistedMessage)
  );
}

function readPersistedPlayground(modelId: string): PersistedPlayground | null {
  try {
    const raw = localStorage.getItem(storageKey(modelId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPlayground>;
    if (
      !Array.isArray(parsed.sessions) ||
      parsed.sessions.length === 0 ||
      !parsed.sessions.every(isPersistedSession)
    ) {
      return null;
    }
    return {
      sessions: parsed.sessions,
      activeSessionId:
        parsed.activeSessionId &&
        parsed.sessions.some((item) => item.id === parsed.activeSessionId)
          ? parsed.activeSessionId
          : parsed.sessions[0].id,
      input: parsed.input ?? '',
      systemPrompt: parsed.systemPrompt ?? '',
      temperature: parsed.temperature ?? '0.7',
      topP: parsed.topP ?? '1',
      maxTokens: parsed.maxTokens ?? '2048',
      repetitionPenalty: parsed.repetitionPenalty ?? '1',
      customParams: parsed.customParams ?? '{}',
    };
  } catch {
    return null;
  }
}

function createSession(index: number): ChatSession {
  return {
    id: createUid(),
    title: `Session ${index}`,
    messages: [],
  };
}

interface StreamFragment {
  content: string;
  reasoning: string;
}

function fragmentFromPayload(payload: unknown): StreamFragment {
  if (!payload || typeof payload !== 'object') {
    return { content: '', reasoning: '' };
  }
  const record = payload as Record<string, unknown>;
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const first = (choices[0] ?? {}) as Record<string, unknown>;
  const delta = (first.delta ?? {}) as Record<string, unknown>;
  const message = (first.message ?? {}) as Record<string, unknown>;
  return {
    content:
      (typeof delta.content === 'string' && delta.content) ||
      (typeof message.content === 'string' && message.content) ||
      '',
    reasoning:
      (typeof delta.reasoning === 'string' && delta.reasoning) ||
      (typeof delta.reasoning_content === 'string' &&
        delta.reasoning_content) ||
      (typeof message.reasoning === 'string' && message.reasoning) ||
      '',
  };
}

export function ModelPlaygroundSheet({
  model,
  open,
  onOpenChange,
}: {
  model: ModelRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const abortRef = useRef<AbortController | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([createSession(1)]);
  const [activeSessionId, setActiveSessionId] = useState(sessions[0].id);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [temperature, setTemperature] = useState('0.7');
  const [topP, setTopP] = useState('1');
  const [maxTokens, setMaxTokens] = useState('2048');
  const [repetitionPenalty, setRepetitionPenalty] = useState('1');
  const [customParams, setCustomParams] = useState('{}');
  const [hydratedModelId, setHydratedModelId] = useState('');
  const activeSession =
    sessions.find((session) => session.id === activeSessionId) ?? sessions[0];

  useEffect(() => {
    if (!open || !model) return;
    if (hydratedModelId === model.id) return;
    const persisted = readPersistedPlayground(model.id);
    if (persisted) {
      setSessions(persisted.sessions);
      setActiveSessionId(persisted.activeSessionId);
      setInput(persisted.input);
      setSystemPrompt(persisted.systemPrompt);
      setTemperature(persisted.temperature);
      setTopP(persisted.topP);
      setMaxTokens(persisted.maxTokens);
      setRepetitionPenalty(persisted.repetitionPenalty);
      setCustomParams(persisted.customParams);
    }
    setHydratedModelId(model.id);
  }, [hydratedModelId, model, open]);

  useEffect(() => {
    if (!open || !model || hydratedModelId !== model.id) return;
    try {
      const payload = JSON.stringify({
        sessions: sessions.map((session) => ({
          ...session,
          messages: session.messages.slice(-MAX_PERSISTED_MESSAGES),
        })),
        activeSessionId,
        input,
        systemPrompt,
        temperature,
        topP,
        maxTokens,
        repetitionPenalty,
        customParams,
      } satisfies PersistedPlayground);
      // 超限直接跳过本次落盘，避免触发 QuotaExceededError 打断交互。
      if (payload.length > MAX_PERSISTED_BYTES) return;
      localStorage.setItem(storageKey(model.id), payload);
    } catch {
      // Storage may be unavailable in private or constrained browser modes.
    }
  }, [
    activeSessionId,
    customParams,
    hydratedModelId,
    input,
    maxTokens,
    model,
    open,
    repetitionPenalty,
    sessions,
    systemPrompt,
    temperature,
    topP,
  ]);

  const updateSession = (updater: (session: ChatSession) => ChatSession) => {
    setSessions((current) =>
      current.map((session) =>
        session.id === activeSession.id ? updater(session) : session,
      ),
    );
  };

  const newSession = () => {
    abortRef.current?.abort();
    const next = createSession(sessions.length + 1);
    setSessions((current) => [...current, next]);
    setActiveSessionId(next.id);
    setError('');
  };

  const send = async () => {
    const question = input.trim();
    if (!question || !model) return;

    const numericParams = [
      ['temperature', temperature, 0, 2],
      ['topP', topP, 0, 1],
      ['maxTokens', maxTokens, 1, 32768],
      ['repetitionPenalty', repetitionPenalty, 0, 10],
    ] as const;
    for (const [name, raw, min, max] of numericParams) {
      const value = Number(raw);
      if (!Number.isFinite(value) || value < min || value > max) {
        setError(
          t('tgcAihub.modelCenter.playground.invalidParameter', {
            name,
            min,
            max,
          }),
        );
        return;
      }
    }

    let custom: Record<string, unknown> = {};
    try {
      custom = JSON.parse(customParams || '{}') as Record<string, unknown>;
      if (!custom || typeof custom !== 'object' || Array.isArray(custom)) {
        throw new Error('not an object');
      }
    } catch {
      setError(t('tgcAihub.modelCenter.playground.invalidCustomParams'));
      return;
    }

    setInput('');
    setError('');
    const userMessage: ChatMessage = {
      id: createUid(),
      role: 'user',
      content: question,
    };
    const assistantId = createUid();
    updateSession((session) => ({
      ...session,
      title:
        session.messages.length === 0 ? question.slice(0, 40) : session.title,
      messages: [
        ...session.messages,
        userMessage,
        {
          id: assistantId,
          role: 'assistant',
          content: '',
          reasoning: '',
          pending: true,
        },
      ],
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);
    try {
      const history = [...activeSession.messages, userMessage].map(
        ({ role, content }) => ({ role, content }),
      );
      const authorization = getAuthorization();
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(authorization ? { Authorization: authorization } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: model.id,
          stream: true,
          messages: [
            ...(systemPrompt.trim()
              ? [{ role: 'system', content: systemPrompt.trim() }]
              : []),
            ...history,
          ],
          temperature: Number(temperature),
          top_p: Number(topP),
          max_tokens: Number(maxTokens),
          repetition_penalty: Number(repetitionPenalty),
          ...custom,
        }),
      });
      if (!response.ok) {
        const body = await response.text();
        throw new Error(
          t('tgcAihub.modelCenter.playground.upstreamUnavailable', {
            status: response.status,
            body: body.slice(0, 300),
          }),
        );
      }

      const contentType = response.headers.get('Content-Type') ?? '';
      if (!contentType.includes('text/event-stream')) {
        const payload = (await response.json()) as unknown;
        const fragment = fragmentFromPayload(payload);
        updateSession((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.id === assistantId
              ? {
                  ...message,
                  content: fragment.content,
                  reasoning: fragment.reasoning,
                  pending: false,
                }
              : message,
          ),
        }));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('EMPTY_STREAM');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          try {
            const fragment = fragmentFromPayload(JSON.parse(data));
            if (!fragment.content && !fragment.reasoning) continue;
            updateSession((session) => ({
              ...session,
              messages: session.messages.map((message) =>
                message.id === assistantId
                  ? {
                      ...message,
                      content: message.content + fragment.content,
                      reasoning: (message.reasoning ?? '') + fragment.reasoning,
                    }
                  : message,
              ),
            }));
          } catch {
            // Ignore malformed SSE frames and continue streaming.
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message);
        updateSession((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.id === assistantId
              ? { ...message, pending: false }
              : message,
          ),
        }));
      } else {
        updateSession((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.id === assistantId && !message.content && !message.reasoning
              ? {
                  ...message,
                  content: t('tgcAihub.modelCenter.playground.stopped'),
                  pending: false,
                }
              : message.id === assistantId
                ? { ...message, pending: false }
                : message,
          ),
        }));
      }
    } finally {
      updateSession((session) => ({
        ...session,
        messages: session.messages.map((message) =>
          message.id === assistantId ? { ...message, pending: false } : message,
        ),
      }));
      setStreaming(false);
      abortRef.current = null;
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[min(1180px,98vw)] max-w-none overflow-hidden p-0">
        <SheetHeader className="border-b border-border-button px-6 py-4 pr-14">
          <SheetTitle>{t('tgcAihub.modelCenter.playground.title')}</SheetTitle>
          <SheetDescription>
            {model?.name} · {model?.id}
          </SheetDescription>
        </SheetHeader>

        <div className="grid h-[calc(100vh-7.5rem)] grid-cols-[12rem_minmax(0,1fr)_18rem] max-lg:grid-cols-[minmax(0,1fr)_18rem] max-md:grid-cols-1">
          <aside className="min-h-0 border-r border-border-button p-3 max-lg:hidden">
            <Button
              variant="outline"
              size="sm"
              className="mb-3 w-full"
              onClick={newSession}
            >
              {t('tgcAihub.modelCenter.playground.newSession')}
            </Button>
            <div className="space-y-1">
              {sessions.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  className={`w-full truncate rounded-md px-2 py-2 text-left text-sm ${
                    session.id === activeSession.id
                      ? 'bg-bg-card text-text-primary'
                      : 'text-text-secondary hover:bg-bg-card'
                  }`}
                  onClick={() => setActiveSessionId(session.id)}
                >
                  {session.title}
                </button>
              ))}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 w-full text-state-error"
              onClick={() => {
                if (
                  window.confirm(
                    t('tgcAihub.modelCenter.playground.clearHistoryConfirm'),
                  )
                ) {
                  const reset = createSession(1);
                  setSessions([reset]);
                  setActiveSessionId(reset.id);
                  try {
                    localStorage.removeItem(storageKey(model!.id));
                  } catch {
                    // Ignore storage failures.
                  }
                }
              }}
              disabled={!model}
            >
              {t('tgcAihub.modelCenter.playground.clearHistory')}
            </Button>
          </aside>

          <section className="flex min-h-0 min-w-0 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {activeSession.messages.length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('tgcAihub.modelCenter.playground.empty')}
                  description={t(
                    'tgcAihub.modelCenter.playground.emptyDescription',
                  )}
                />
              ) : (
                activeSession.messages.map((message) =>
                  message.role === 'user' ? (
                    <div
                      key={message.id}
                      className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-accent-primary/10 px-4 py-3 text-sm text-text-primary"
                    >
                      {message.content}
                    </div>
                  ) : (
                    <div
                      key={message.id}
                      className="mr-auto grid max-w-[85%] gap-2 rounded-lg bg-bg-card px-4 py-3 text-sm text-text-primary"
                    >
                      {message.reasoning ? (
                        <details
                          className="rounded-md border border-border-button bg-bg-base/40 px-3 py-2"
                          data-testid="playground-reasoning"
                        >
                          <summary className="cursor-pointer text-xs text-text-secondary">
                            {t('tgcAihub.modelCenter.playground.reasoning')}
                          </summary>
                          <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-xs leading-5 text-text-secondary">
                            {message.reasoning}
                          </pre>
                        </details>
                      ) : null}
                      {message.content ? (
                        <div
                          className="whitespace-pre-wrap break-words"
                          data-testid="playground-answer"
                        >
                          {message.content}
                        </div>
                      ) : message.pending ? (
                        <div className="text-text-secondary">
                          {t('tgcAihub.modelCenter.playground.thinking')}
                        </div>
                      ) : message.reasoning ? (
                        <div className="text-xs text-state-warning">
                          {t('tgcAihub.modelCenter.playground.reasoningOnly')}
                        </div>
                      ) : (
                        <div className="text-xs text-text-secondary">
                          {t('tgcAihub.modelCenter.playground.emptyResponse')}
                        </div>
                      )}
                    </div>
                  ),
                )
              )}
            </div>
            {error ? (
              <p className="mx-5 mb-2 rounded-md border border-state-error/30 bg-state-error/5 px-3 py-2 text-sm text-state-error">
                {error}
              </p>
            ) : null}
            <div className="border-t border-border-button p-4">
              <div className="flex items-end gap-2">
                <Textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  rows={3}
                  placeholder={t(
                    'tgcAihub.modelCenter.playground.inputPlaceholder',
                  )}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                {streaming ? (
                  <Button
                    variant="outline"
                    onClick={() => abortRef.current?.abort()}
                  >
                    {t('tgcAihub.modelCenter.playground.stop')}
                  </Button>
                ) : (
                  <Button onClick={() => void send()} disabled={!input.trim()}>
                    {t('tgcAihub.modelCenter.playground.send')}
                  </Button>
                )}
              </div>
            </div>
          </section>

          <aside className="min-h-0 space-y-4 overflow-y-auto border-l border-border-button p-4 max-md:hidden">
            <h3 className="text-sm font-medium">
              {t('tgcAihub.modelCenter.playground.parameters')}
            </h3>
            <Param label={t('tgcAihub.modelCenter.playground.temperature')}>
              <Input
                value={temperature}
                onChange={(event) => setTemperature(event.target.value)}
              />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.topP')}>
              <Input
                value={topP}
                onChange={(event) => setTopP(event.target.value)}
              />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.maxTokens')}>
              <Input
                value={maxTokens}
                onChange={(event) => setMaxTokens(event.target.value)}
              />
            </Param>
            <Param
              label={t('tgcAihub.modelCenter.playground.repetitionPenalty')}
            >
              <Input
                value={repetitionPenalty}
                onChange={(event) => setRepetitionPenalty(event.target.value)}
              />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.systemPrompt')}>
              <Textarea
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                rows={3}
              />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.customParams')}>
              <Textarea
                value={customParams}
                onChange={(event) => setCustomParams(event.target.value)}
                rows={4}
                className="font-mono text-xs"
              />
            </Param>
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Param({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-xs">
      <span className="text-text-secondary">{label}</span>
      {children}
    </label>
  );
}
