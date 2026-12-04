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
import { getAuthorization } from '@/utils/authorization-util';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { createUid } from '../ids';
import type { ModelRecord } from '../types';
import { ModelCenterSectionState } from './section-state';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
}

const ENDPOINT = '/api/bff/aistack/v1/chat/completions';

function createSession(index: number): ChatSession {
  return {
    id: createUid(),
    title: `Session ${index}`,
    messages: [],
  };
}

function contentFromPayload(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const record = payload as Record<string, unknown>;
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const first = (choices[0] ?? {}) as Record<string, unknown>;
  const delta = (first.delta ?? {}) as Record<string, unknown>;
  const message = (first.message ?? {}) as Record<string, unknown>;
  return (
    (typeof delta.content === 'string' && delta.content) ||
    (typeof delta.reasoning_content === 'string' &&
      delta.reasoning_content) ||
    (typeof message.content === 'string' && message.content) ||
    ''
  );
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
  const activeSession =
    sessions.find((session) => session.id === activeSessionId) ?? sessions[0];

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

    let custom: Record<string, unknown> = {};
    try {
      custom = JSON.parse(customParams || '{}') as Record<string, unknown>;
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
      title: session.messages.length === 0 ? question.slice(0, 40) : session.title,
      messages: [
        ...session.messages,
        userMessage,
        { id: assistantId, role: 'assistant', content: '' },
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
        const content = contentFromPayload(payload);
        updateSession((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.id === assistantId ? { ...message, content } : message,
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
            const content = contentFromPayload(JSON.parse(data));
            if (!content) continue;
            updateSession((session) => ({
              ...session,
              messages: session.messages.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + content }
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
      } else {
        updateSession((session) => ({
          ...session,
          messages: session.messages.map((message) =>
            message.id === assistantId && !message.content
              ? {
                  ...message,
                  content: t('tgcAihub.modelCenter.playground.stopped'),
                }
              : message,
          ),
        }));
      }
    } finally {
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
            <Button variant="outline" size="sm" className="mb-3 w-full" onClick={newSession}>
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
          </aside>

          <section className="flex min-h-0 min-w-0 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {activeSession.messages.length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('tgcAihub.modelCenter.playground.empty')}
                  description={t('tgcAihub.modelCenter.playground.emptyDescription')}
                />
              ) : (
                activeSession.messages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'ml-auto max-w-[85%] rounded-lg bg-accent-primary/10 px-4 py-3 text-sm text-text-primary'
                        : 'mr-auto max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-bg-card px-4 py-3 text-sm text-text-primary'
                    }
                  >
                    {message.content ||
                      t('tgcAihub.modelCenter.playground.thinking')}
                  </div>
                ))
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
                  placeholder={t('tgcAihub.modelCenter.playground.inputPlaceholder')}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                {streaming ? (
                  <Button variant="outline" onClick={() => abortRef.current?.abort()}>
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
              <Input value={temperature} onChange={(event) => setTemperature(event.target.value)} />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.topP')}>
              <Input value={topP} onChange={(event) => setTopP(event.target.value)} />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.maxTokens')}>
              <Input value={maxTokens} onChange={(event) => setMaxTokens(event.target.value)} />
            </Param>
            <Param label={t('tgcAihub.modelCenter.playground.repetitionPenalty')}>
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
