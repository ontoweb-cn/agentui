import message from '@/components/ui/message';
import { Authorization } from '@/constants/authorization';
import { ResponseType } from '@/interfaces/database/base';
import { IReferenceObject } from '@/interfaces/database/chat';
import { BeginQuery } from '@agentui/canvas-plugin/editor/interface';
import { getAuthorization } from '@/utils/authorization-util';
import { adaptCanvasLiveSsePayload } from '@/utils/go-canvas-sse-adapter';
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { useCallback, useRef, useState } from 'react';
import { MessageEventType } from './message-event-type';

export { MessageEventType };

export interface IAnswerEvent<T> {
  event: MessageEventType;
  message_id: string;
  session_id: string;
  created_at: number;
  task_id: string;
  data: T;
}

export interface INodeData {
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  component_id: string;
  component_name: string;
  component_type: string;
  error: null | string;
  elapsed_time: number;
  created_at: number;
  thoughts: string;
}

export interface IInputData {
  content: string;
  inputs: Record<string, BeginQuery>;
  tips: string;
}
export interface IAttachment {
  doc_id: string;
  format: string;
  file_name: string;
}
export interface IMessageData {
  content: string;
  audio_binary: string;
  outputs: any;
  start_to_think?: boolean;
  end_to_think?: boolean;
}

export interface IMessageEndData {
  reference: IReferenceObject;
}

export interface ILogData extends INodeData {
  logs: {
    name: string;
    result: string;
    args: {
      query: string;
      topic: string;
    };
  };
}

export type INodeEvent = IAnswerEvent<INodeData>;

export type IMessageEvent = IAnswerEvent<IMessageData>;

export type IMessageEndEvent = IAnswerEvent<IMessageEndData>;

export type IInputEvent = IAnswerEvent<IInputData>;

export type ILogEvent = IAnswerEvent<ILogData>;

export type IChatEvent = INodeEvent | IMessageEvent | IMessageEndEvent;

export type IEventList = Array<IChatEvent>;

const getSseErrorMessage = (payload: any, fallback = 'Request failed') => {
  const candidates = [
    payload?.message,
    payload?.data?.message,
    payload?.data?.outputs?._ERROR,
    payload?.data?._ERROR,
    payload?.error,
  ];
  const msg = candidates.find(
    (x) => typeof x === 'string' && x.trim().length > 0,
  );
  if (msg) return msg;

  const code = payload?.code ?? payload?.status;
  return code ? `${fallback} (${code})` : fallback;
};

export const useSendMessageBySSE = (url: string) => {
  const [answerList, setAnswerList] = useState<IEventList>([]);
  const [done, setDone] = useState(true);
  const timer = useRef<any | undefined>(undefined);
  const sseRef = useRef<AbortController | undefined>(undefined);

  const initializeSseRef = useCallback(() => {
    sseRef.current = new AbortController();
  }, []);

  const resetAnswerList = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      setAnswerList([]);
      clearTimeout(timer.current);
    }, 1000);
  }, []);

  const send = useCallback(
    async (
      body: any,
      controller?: AbortController,
    ): Promise<{ response: Response; data: ResponseType } | undefined> => {
      initializeSseRef();
      try {
        setDone(false);
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            [Authorization]: getAuthorization(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
          signal: controller?.signal || sseRef.current?.signal,
        });
        const responseDataPromise = response
          .clone()
          .json()
          .then((data: ResponseType) => data)
          .catch(() => undefined);
        if (!response.ok) {
          let errorMessage = response.statusText || 'Request failed';
          try {
            const errorBody = (await response
              .clone()
              .json()) as Partial<ResponseType>;
            if (typeof errorBody?.message === 'string' && errorBody.message) {
              errorMessage = errorBody.message;
            }
          } catch {
            // Non-JSON error body; fall back to the HTTP status text.
          }
          return {
            response,
            data: {
              code: response.status,
              data: null,
              message: errorMessage,
              status: response.status,
            },
          };
        }

        const reader = response?.body
          ?.pipeThrough(new TextDecoderStream())
          .pipeThrough(new EventSourceParserStream())
          .getReader();
        let lastEventData: ResponseType | undefined;
        let workflowFinishedSeen = false;

        try {
          // eslint-disable-next-line no-constant-condition
          while (true) {
            const x = await reader?.read();
            if (!x) {
              break;
            }
            const { done, value } = x;
            if (done) {
              break;
            }

            try {
              const raw = (value?.data ?? '').trim();
              // SSE end-of-stream sentinel — no payload, skip without
              // surfacing a JSON.parse error to the console.
              if (!raw) {
                continue;
              }
              // Some upstreams double-wrap the body in a `data:` prefix;
              // strip one layer so JSON.parse sees a real object.
              const payload = raw.startsWith('data:')
                ? raw.slice(5).trimStart()
                : raw;
              // Check the sentinel after prefix stripping so a
              // `data: [DONE]` payload is caught and the stream
              // loop is terminated.
              if (payload === '[DONE]') {
                break;
              }
              const val = JSON.parse(payload);
              const adapted = adaptCanvasLiveSsePayload(val, {
                workflowFinishedSeen,
              });

              if (adapted.streamError) {
                message.error(adapted.streamError);
              }
              if (typeof val?.code === 'number' && val.code !== 0) {
                message.error(getSseErrorMessage(val));
              }
              const pushed = adapted.events;
              lastEventData = (pushed.at(-1) ?? val) as ResponseType;

              if (
                pushed.some(
                  (ev) =>
                    !!ev &&
                    typeof ev === 'object' &&
                    (ev as { event?: string }).event ===
                      MessageEventType.WorkflowFinished,
                )
              ) {
                workflowFinishedSeen = true;
              }

              if (pushed.length > 0) {
                setAnswerList((list) => [
                  ...list,
                  ...(pushed as IEventList),
                ]);
              }
            } catch (e) {
              console.warn(e);
            }
          }
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') {
            console.log('Request was aborted by user or logic.');
          } else {
            throw e;
          }
        }

        const responseData = await responseDataPromise;
        return {
          response,
          data:
            responseData ??
            lastEventData ??
            ({
              code: 0,
              data: true,
              message: 'success',
              status: response.status,
            } as ResponseType),
        };
      } catch (e) {
        console.warn(e);
        return undefined;
      } finally {
        setDone(true);
        resetAnswerList();
      }
    },
    [initializeSseRef, url, resetAnswerList],
  );

  const stopOutputMessage = useCallback(() => {
    sseRef.current?.abort();
  }, []);

  return {
    send,
    answerList,
    done,
    setDone,
    resetAnswerList,
    stopOutputMessage,
  };
};
