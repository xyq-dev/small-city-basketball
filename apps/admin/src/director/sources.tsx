import { useEffect, useRef, useState } from 'react';
import { Mic, Volume2, VolumeX } from 'lucide-react';
import type { ApiClient } from '../api/client';
import type { DirectorAds } from '@small-city-basketball/contracts';
import { createOverlayManagementApi } from '../api/overlay';
import type { Studio } from './studio';
import { Popup } from './AdPanel';

export function useData(studio: Studio, client: ApiClient, orgId: string, matchId: string) {
  useEffect(() => {
    const api = createOverlayManagementApi(client, orgId);
    const base =
      '/v1/orgs/' + encodeURIComponent(orgId) + '/matches/' + encodeURIComponent(matchId);
    let done = false;
    function poll(ms: number, job: () => Promise<void>) {
      let handle: number;
      const next = async () => {
        try {
          await job();
        } finally {
          if (!done) handle = window.setTimeout(next, ms);
        }
      };
      void next();
      return () => clearTimeout(handle);
    }
    const score = poll(1000, async () => {
      try {
        const data = await api.workbench(matchId);
        // The server snapshot already accounts for time before sampling.
        const at = performance.now();
        if (!done) studio.ads.score = data.preview ? { value: data.preview, at } : null;
      } catch {
        if (!done) studio.ads.score = null;
      }
    });
    const ads = poll(3000, async () => {
      const at = performance.now();
      try {
        const res = await client.request<DirectorAds>(base + '/director-ads');
        if (!done) studio.ads.refresh(res.data, at);
      } catch {
        if (!done) studio.ads.refresh({ serverTime: new Date().toISOString(), items: [] }, at);
      }
    });
    return () => {
      done = true;
      score();
      ads();
    };
  }, [client, studio, orgId, matchId]);
}
type Device = 'mic' | 'field' | 'video';
type Inputs = Partial<Record<Device, MediaStream>>;
const release = (s?: MediaStream) => s?.getTracks().forEach((t) => t.stop());
export function useInputs(studio: Studio) {
  const inputs = useRef<Inputs>({});
  const [streams, setStreams] = useState<Inputs>({});
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [open, show] = useState(false);
  const epoch = useRef(0);
  async function list() {
    try {
      setDevices(await navigator.mediaDevices.enumerateDevices());
    } catch {
      setError('请使用 HTTPS 和支持摄像头的浏览器');
    }
  }
  useEffect(() => {
    const store = inputs.current;
    navigator.mediaDevices?.addEventListener('devicechange', list);
    return () => {
      epoch.current++;
      Object.values(store).forEach(release);
      navigator.mediaDevices?.removeEventListener('devicechange', list);
    };
  }, []);
  function replace(key: Device, s?: MediaStream) {
    const old = inputs.current[key];
    if (key !== 'video') studio.audio.attach(key, s ?? null);
    inputs.current[key] = s;
    release(old);
    setStreams({ ...inputs.current });
  }
  async function connect(key: Device, id: string) {
    setBusy(true);
    setError('');
    const request = epoch.current;
    let stream: MediaStream | undefined;
    try {
      studio.audio.enable();
      const deviceId = id ? { exact: id } : undefined;
      stream = await navigator.mediaDevices.getUserMedia(
        key === 'video'
          ? {
              video: {
                deviceId,
                width: { ideal: 3840 },
                height: { ideal: 2160 },
                frameRate: { ideal: 30 },
              },
              audio: false,
            }
          : {
              video: false,
              audio: { deviceId, echoCancellation: key === 'mic', noiseSuppression: key === 'mic' },
            },
      );
      if (request !== epoch.current) return release(stream);
      if (
        key !== 'video' &&
        Object.entries(inputs.current).some(
          ([k, s]) =>
            k !== key &&
            s?.getAudioTracks()[0]?.getSettings().deviceId ===
              stream?.getAudioTracks()[0]?.getSettings().deviceId,
        )
      ) {
        release(stream);
        setError('此音频设备已在使用，请为两路声音选择不同设备');
        return;
      }
      replace(key, stream);
      void list();
      stream.getTracks()[0].onended = () => {
        if (inputs.current[key] === stream) replace(key);
      };
      if (key === 'video') show(false);
    } catch {
      release(stream);
      setError('无法打开设备，请检查权限、连接和设备占用');
    } finally {
      setBusy(false);
    }
  }
  const settings = () => {
    setError('');
    show(true);
    void list();
  };
  const dialog = (phoneMain: boolean) =>
    open && (
      <Popup close={() => show(false)} title="采集与声音">
        <p>
          {phoneMain
            ? '01 已接入手机。改用电脑视频前，请先切走并解绑。'
            : '01 可扫码接入手机，或选用电脑摄像头、采集卡。'}
          手机只传画面，现场声与解说在电脑接入。
        </p>
        {(['video', 'field', 'mic'] as const).map((key) => {
          const forbidden =
            busy ||
            (key === 'video' &&
              (phoneMain || (!!streams.video && studio.program === 1 && studio.live)));
          const label = { video: '全场主机位', field: '现场声', mic: '解说' }[key];
          return (
            <div key={key}>
              <label>
                {label}
                <select id={'sd-' + key} disabled={forbidden}>
                  <option value="">默认设备</option>
                  {devices
                    .filter(
                      (d) =>
                        d.deviceId && d.kind === (key === 'video' ? 'videoinput' : 'audioinput'),
                    )
                    .map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || label + (i + 1)}
                      </option>
                    ))}
                </select>
                <button
                  className="sd-main"
                  disabled={forbidden}
                  onClick={() =>
                    void connect(
                      key,
                      (document.getElementById('sd-' + key) as HTMLSelectElement).value,
                    )
                  }
                >
                  接入{label}
                </button>
              </label>
              {streams[key] && (
                <p>
                  {streams[key]?.getTracks()[0].label}　
                  <button className="sd-outline" disabled={forbidden} onClick={() => replace(key)}>
                    断开
                  </button>
                </p>
              )}
            </div>
          );
        })}
        {error && <p role="alert">{error}</p>}
        <p>直播时请保持本页在前台。切走主机位后才能更换采集卡。</p>
      </Popup>
    );
  return { settings, dialog, streams, busy };
}

export function Sound({
  studio,
  bus,
  connected,
  settings,
}: {
  studio: Studio;
  bus: 'mic' | 'field';
  connected: boolean;
  settings: () => void;
}) {
  const label = bus === 'mic' ? '解说' : '现场声',
    audio = studio.audio;
  const [last, remember] = useState(audio.gains[bus]);
  const v = audio.gains[bus];
  return (
    <div className="sd-line sd-audio">
      <button onClick={settings} title={connected ? '已接入，点击更换' : '点击接入音源'}>
        {bus === 'mic' ? <Mic /> : <Volume2 />}
        {label}
      </button>
      <div className="sd-meter">
        {Array.from({ length: 21 }, (_, i) => (
          <i
            key={i}
            style={{
              background:
                audio.level[bus] * 21 > i
                  ? i < 14
                    ? '#4ae1a3'
                    : i < 18
                      ? '#ffbf52'
                      : '#ff6269'
                  : undefined,
            }}
          />
        ))}
      </div>
      <input
        aria-label={label + '音量'}
        type="range"
        max="100"
        value={v * 100}
        onChange={(e) => audio.mix(bus, +e.target.value / 100)}
      />
      <button
        aria-label={label + '静音切换'}
        onClick={() => {
          if (!connected) return settings();
          if (v) remember(v);
          audio.mix(bus, v ? 0 : last || 0.7);
        }}
      >
        {v && connected ? <Volume2 /> : <VolumeX />}
      </button>
    </div>
  );
}
