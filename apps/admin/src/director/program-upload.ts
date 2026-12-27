/** The caller supplies a new canvas capture and cloned mix tracks. These belong
 * to this sender; live camera and microphone source tracks are never stopped. */
export function prepareProgram(stream: MediaStream) {
  const close = () => stream.getTracks().forEach((t) => t.stop());
  try {
    const mimeType = 'video/webm;codecs=vp8,opus';
    if (!window.MediaRecorder?.isTypeSupported(mimeType))
      throw Error('此浏览器不支持节目编码，请使用桌面版 Chrome 或 Edge。');
    if (
      ![stream.getVideoTracks(), stream.getAudioTracks()].every(
        (tracks) => tracks.length === 1 && tracks[0].readyState === 'live',
      )
    )
      throw Error('请先检查节目画面及混音输出。');
    return new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 128_000,
    });
  } catch (err) {
    close();
    throw err;
  }
}

export function uploadProgram(
  recorder: MediaRecorder,
  path: string,
  grant: string,
  onRate: (kbps: number) => void,
  onFailure: (message: string) => void,
) {
  let ended = false;
  let seq = 0;
  const limit = 2 * 1024 * 1024;
  let pending = new Blob();
  let sending = false;
  let sampledAt = Date.now(),
    confirmedAt = sampledAt,
    bytes = 0;
  const cancel = new AbortController();
  function close() {
    if (ended) return;
    ended = true;
    clearInterval(watch);
    window.removeEventListener('pagehide', leave);
    cancel.abort();
    if (recorder.state !== 'inactive') recorder.stop();
    recorder.stream.getTracks().forEach((t) => t.stop());
  }
  function fail(message: string) {
    if (ended) return;
    close();
    onFailure(message);
  }
  function leave() {
    fail('页面已离开，节目上传停止，请核对停流状态。');
  }
  window.addEventListener('pagehide', leave);
  const watch = setInterval(() => {
    if (Date.now() - confirmedAt > 9000) fail('节目上传超时，请检查网络及推流状态。');
  }, 1000);
  recorder.stream
    .getTracks()
    .forEach((t) => t.addEventListener('ended', () => fail('节目源已中断。'), { once: true }));
  recorder.onerror = () => fail('节目编码失败。');
  recorder.onstop = () => fail('节目编码已停止。');
  // Timeslices are arbitrary byte ranges. A slow capture can burst both tiny
  // headers and frames larger than the HTTP limit. Coalesce and re-slice in order.
  async function drain() {
    if (sending) return;
    sending = true;
    try {
      while (!ended && pending.size) {
        const data = pending.slice(0, limit);
        pending = pending.slice(data.size);
        const index = seq++;
        const response = await fetch(path + '/chunk/' + index, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          signal: cancel.signal,
          headers: { 'Content-Type': 'application/octet-stream', 'X-SCB-Program': grant },
          body: data,
        });
        if (!response.ok) throw Error();
        const ack = await response.json();
        if (ack?.data?.next !== index + 1) throw Error();
        if (ended) return;
        confirmedAt = Date.now();
        bytes += data.size;
        if (confirmedAt - sampledAt >= 2000) {
          onRate(Math.round((bytes * 8) / (confirmedAt - sampledAt)));
          bytes = 0;
          sampledAt = confirmedAt;
        }
      }
    } catch {
      fail('节目上传中断，请检查本场授权和网络，核对停流后再开播。');
    } finally {
      sending = false;
    }
  }
  recorder.ondataavailable = ({ data }) => {
    if (ended || !data.size) return;
    if (pending.size + data.size > 4 * limit) {
      fail('节目上传积压，请检查上行网络后重新开播。');
      return;
    }
    pending = pending.size ? new Blob([pending, data]) : data;
    void drain();
  };
  try {
    recorder.start(500);
  } catch (err) {
    close();
    throw err;
  }
  return close;
}
