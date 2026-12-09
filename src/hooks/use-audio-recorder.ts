import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 内置语音录制 hook（MediaRecorder 封装）。
 *
 * 取代 react-audio-voice-recorder@2.2.0：该包 2023-09 起无维护，且其 dist
 * 内嵌了旧版 react/jsx-runtime（读取 React 18 内部对象
 * `__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED.ReactCurrentOwner`），
 * 在 React 19 下模块求值即崩溃（聊天页白屏 P0，2026-12-09）。
 *
 * 本仓库实际只用到了 startRecording/stopRecording + 录制完成回调三件事，
 * UI（波形/计时/按钮）本就自研，故就地内聚实现。
 */

export interface AudioRecorderControls {
  /** 请求麦克风并开始录制;权限被拒等失败仅记日志,不抛未处理 Promise rejection */
  startRecording: () => void;
  /** 停止录制;停止后经 onComplete 回调产出音频 Blob */
  stopRecording: () => void;
  isRecording: boolean;
}

interface UseAudioRecorderOptions {
  /** 录制正常结束时回调（与原包 onRecordingComplete 对齐） */
  onComplete?: (blob: Blob) => void;
}

export function useAudioRecorder(
  options?: UseAudioRecorderOptions,
): AudioRecorderControls {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  // getUserMedia 异步 pending 期间 mediaRecorderRef 尚为 null,防重入守卫
  // 须另用此标志,否则权限弹窗期连点会发起多个 getUserMedia,先到的 stream
  // 被 ref 覆盖后无人 stop(麦克风指示灯常亮)。
  const startingRef = useRef(false);
  // 组件卸载后 getUserMedia 才 resolve 的场景:必须立即释放流,否则泄漏。
  const disposedRef = useRef(false);
  const [isRecording, setIsRecording] = useState(false);

  // onComplete 经 ref 读取,避免调用方每次渲染的新闭包导致重新初始化
  const onCompleteRef = useRef(options?.onComplete);
  onCompleteRef.current = options?.onComplete;

  const releaseStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const startRecording = useCallback(() => {
    // 已在录制中或已有一次启动在途(权限弹窗期)则忽略重复启动
    if (
      startingRef.current ||
      mediaRecorderRef.current?.state === 'recording' ||
      mediaRecorderRef.current?.state === 'paused'
    ) {
      return;
    }
    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      console.error('MediaRecorder or getUserMedia is not supported');
      return;
    }
    startingRef.current = true;
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        startingRef.current = false;
        // 权限弹窗期间组件已卸载:立即释放,不进入录制流程
        if (disposedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        chunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data.size > 0) {
            chunksRef.current.push(event.data);
          }
        };
        recorder.onstop = () => {
          const mimeType = recorder.mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: mimeType });
          releaseStream();
          mediaRecorderRef.current = null;
          setIsRecording(false);
          onCompleteRef.current?.(blob);
        };
        recorder.start();
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
      })
      .catch((err: unknown) => {
        startingRef.current = false;
        // 麦克风权限被拒/设备不可用:保持与原包一致的静默降级(仅记日志)
        console.error('Failed to start audio recording:', err);
      });
  }, [releaseStream]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, []);

  // 卸载时释放麦克风,避免指示灯常亮
  useEffect(() => {
    return () => {
      disposedRef.current = true;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
      releaseStream();
    };
  }, [releaseStream]);

  return { startRecording, stopRecording, isRecording };
}
