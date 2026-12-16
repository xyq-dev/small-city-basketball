import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { ConsoleCommand, ConsoleConfig } from './api';

export interface ControlProps {
  config: ConsoleConfig;
  busy: boolean;
  send: (command: ConsoleCommand) => Promise<ConsoleConfig>;
  reread: () => void;
}

export function formatTime(value: string) {
  return new Date(value).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' });
}

export function ConsoleDialog({
  title,
  busy,
  close,
  actions,
  children,
  wide = false,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  actions: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = panel.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [title]);
  return (
    <dialog
      ref={panel}
      className={'ss-dialog wx-dialog' + (wide ? ' wx-wide' : '')}
      aria-labelledby="wx-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="ss-dialog-head">
        <h2 id="wx-dialog-title">{title}</h2>
        <button className="ss-close" aria-label="关闭对话框" onClick={close} disabled={busy}>
          <X size={21} />
        </button>
      </div>
      <div className="ss-dialog-body" ref={body}>
        {children}
      </div>
      <div className="ss-dialog-footer">{actions}</div>
    </dialog>
  );
}
