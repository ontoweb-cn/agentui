/**
 * 命令式确认/警示框（U2，ui-audit 2026-12-11）。
 *
 * 基于 AlertDialog + createRoot 的 Promise 封装，替代退役 ui/modal 的命令式
 * 接口（Modal.warning/info/success/confirm/show）。原生 window.confirm 不跟随
 * 主题皮肤且按钮文案不可国际化，同样由本组件承接（U3 范围）。
 */

import type { ReactNode } from 'react';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog';

export interface ConfirmDialogOptions {
  title?: ReactNode;
  /** 正文：字符串走 AlertDialogDescription，节点原样渲染。 */
  content?: ReactNode;
  okText?: string;
  cancelText?: string;
  /** true（默认）= 双按钮确认；false = 单 OK 警示（替代 Modal.warning/info/success）。 */
  showCancel?: boolean;
  /** OK 按钮附加类名（如删除语义的 bg-state-error）。 */
  okClassName?: string;
}

export function confirmDialog(options: ConfirmDialogOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let done = false;
    const cleanup = (ret: boolean) => {
      if (done) return;
      done = true;
      root.unmount();
      host.remove();
      resolve(ret);
    };
    root.render(<ConfirmDialogBody {...options} onSettle={cleanup} />);
  });
}

function ConfirmDialogBody({
  title,
  content,
  okText,
  cancelText,
  showCancel = true,
  okClassName,
  onSettle,
}: ConfirmDialogOptions & { onSettle: (ret: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <AlertDialog open onOpenChange={(open) => !open && onSettle(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          {title != null ? <AlertDialogTitle>{title}</AlertDialogTitle> : null}
          {content != null ? (
            typeof content === 'string' ? (
              <AlertDialogDescription>{content}</AlertDialogDescription>
            ) : (
              // 节点正文：radix 要求 Description 存在，用 asChild 挂到宿主元素上
              <AlertDialogDescription asChild>
                <div>{content}</div>
              </AlertDialogDescription>
            )
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          {showCancel && (
            <AlertDialogCancel onClick={() => onSettle(false)}>
              {cancelText ?? t('common.cancel')}
            </AlertDialogCancel>
          )}
          <AlertDialogAction
            className={okClassName}
            onClick={() => onSettle(true)}
          >
            {okText ?? t('common.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export interface PromptDialogOptions {
  title?: ReactNode;
  /** 输入框上方说明。 */
  label?: ReactNode;
  initialValue?: string;
  placeholder?: string;
  okText?: string;
  okClassName?: string;
}

/**
 * 命令式输入对话框（U3）：替代 window.prompt——主题/皮肤跟随、可国际化。
 * 确定返回输入值（原样，未裁剪）；取消/Esc 返回 null（调用方按需 `?? ''` 保持旧语义）。
 */
export function promptDialog(
  options: PromptDialogOptions,
): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let done = false;
    const cleanup = (ret: string | null) => {
      if (done) return;
      done = true;
      root.unmount();
      host.remove();
      resolve(ret);
    };
    root.render(<PromptDialogBody {...options} onSettle={cleanup} />);
  });
}

function PromptDialogBody({
  title,
  label,
  initialValue = '',
  placeholder,
  okText,
  okClassName,
  onSettle,
}: PromptDialogOptions & { onSettle: (ret: string | null) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialValue);
  return (
    <AlertDialog open onOpenChange={(open) => !open && onSettle(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          {title != null ? <AlertDialogTitle>{title}</AlertDialogTitle> : null}
          {label != null ? (
            <AlertDialogDescription>{label}</AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        <input
          autoFocus
          value={value}
          placeholder={placeholder}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSettle(value);
          }}
          className="h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary"
          data-testid="prompt-dialog-input"
        />
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onSettle(null)}>
            {t('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            className={okClassName}
            onClick={() => onSettle(value)}
          >
            {okText ?? t('common.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
