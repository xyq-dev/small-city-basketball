import { useCallback, useEffect, useRef, useState } from 'react';
import type { Studio } from './studio';

type Output = {
  popup: Window;
  video: HTMLVideoElement;
  dispose: () => void;
};
const idle = { active: false, muted: true, error: '' };
const lost = '节目源中断，独立窗口已关闭。请恢复信号后重新采集。';
const blocked = '请允许此站点打开弹窗，再试一次。';
const blockedAudio = '浏览器未允许窗口出声，请在节目窗口内点击一次以开启声音。';

export function useOutputWindow(studio: Studio) {
  const current = useRef<Output | null>(null);
  const [status, update] = useState(idle);

  const finish = useCallback((error = '') => {
    const previous = current.current;
    current.current = null;
    previous?.dispose();
    update(error ? { ...idle, error } : idle);
  }, []);
  const close = useCallback(() => finish(), [finish]);
  useEffect(() => {
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      close();
    };
  }, [close, studio]);

  const open = useCallback(() => {
    const existing = current.current;
    if (existing && !existing.popup.closed) {
      existing.popup.focus();
      return;
    }
    close();
    if (!studio.ready.includes(studio.program)) return finish('请先接入有信号的节目源。');
    // Open synchronously in the operator's click. Never navigate to a URL containing
    // match data or credentials, or attach the director's controls to the new document.
    let popup: Window | null;
    try {
      popup = window.open('', '_blank', 'popup,width=1920,height=1080');
    } catch {
      return finish(blocked);
    }
    if (!popup || popup.closed) return finish(blocked);
    let stream: MediaStream | undefined;
    try {
      popup.opener = null;
      const doc = popup.document;
      doc.title = '节目输出 PGM';
      Object.assign(doc.body.style, {
        margin: '0',
        background: 'black',
        overflow: 'hidden',
        cursor: 'none',
      });
      const video = doc.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.disableRemotePlayback = true;
      Object.assign(video.style, {
        display: 'block',
        width: '100vw',
        height: '100vh',
        objectFit: 'contain',
        pointerEvents: 'none',
      });
      doc.body.replaceChildren(video);
      // capture() creates a dedicated canvas track and clones the mix. Releasing
      // these tracks cannot end a camera input or a concurrent cloud upload.
      stream = studio.capture();
      const tracks = stream.getTracks();
      if (
        !stream.getVideoTracks().length ||
        !stream.getAudioTracks().length ||
        tracks.some((track) => track.readyState !== 'live')
      )
        throw Error();
      const cancel = new AbortController();
      const { signal } = cancel;
      const fail = (error: string) => {
        if (current.current?.video === video) finish(error);
      };
      const watch = window.setInterval(() => {
        if (popup.closed) fail('');
        else if (!studio.ready.includes(studio.program)) fail(lost);
      }, 500);
      const timeout = window.setTimeout(() => fail('节目窗口启动超时，请检查画面后重试。'), 10000);
      current.current = {
        popup,
        video,
        dispose() {
          cancel.abort();
          window.clearInterval(watch);
          window.clearTimeout(timeout);
          video.srcObject = null;
          tracks.forEach((track) => track.stop());
          if (!popup.closed) popup.close();
        },
      };
      popup.addEventListener('pagehide', close, { signal });
      tracks.forEach((track) => track.addEventListener('ended', () => fail(lost), { signal }));
      video.addEventListener('error', () => fail(lost), { signal });
      video.srcObject = stream;
      void video.play().then(
        () => {
          if (signal.aborted) return;
          window.clearTimeout(timeout);
          update({ active: true, muted: true, error: '' });
        },
        () => fail('独立窗口无法播放，请允许自动播放后重试。'),
      );
    } catch {
      if (!current.current) {
        stream?.getTracks().forEach((track) => track.stop());
        popup.close();
      }
      finish('无法输出节目，请检查浏览器采集能力和本场音画。');
    }
  }, [close, finish, studio]);

  const toggleAudio = useCallback(() => {
    const output = current.current;
    if (!output || output.popup.closed || !status.active) return;
    const video = output.video;
    video.muted = !video.muted;
    update({ active: true, muted: video.muted, error: '' });
    if (!video.muted) {
      void video.play().catch(() => {
        if (current.current !== output || video.muted) return;
        video.muted = true;
        update({ active: true, muted: true, error: blockedAudio });
        void video.play().catch(() => {
          if (current.current === output) finish(lost);
        });
      });
    }
  }, [finish, status.active]);

  // Some browsers require activation in the playback window itself. Only
  // accept a click there after an explicit unmute request was blocked.
  useEffect(() => {
    const output = current.current;
    if (!output || status.error !== blockedAudio) return;
    const doc = output.video.ownerDocument;
    const retry = () => {
      if (current.current === output && output.video.muted) toggleAudio();
    };
    doc.addEventListener('click', retry, { once: true });
    return () => doc.removeEventListener('click', retry);
  }, [status, toggleAudio]);

  return { open, close, toggleAudio, ...status };
}
