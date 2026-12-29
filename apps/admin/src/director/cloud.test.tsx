// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CloudAction, CloudCameraCommand, CloudDesk } from '@small-city-basketball/contracts';
import type { ApiClient } from '../api/client';
import CloudDirector from './CloudDirector';
import CloudPhone from './CloudPhone';

const fake = vi.hoisted(() => {
  const listeners = new Map<string, (e: unknown) => void>();
  const emit = (event: string, payload: unknown) => listeners.get(event)?.(payload);
  const remote = { readyState: 'live', kind: 'video' };
  const rtc = {
    on: vi.fn((event: string, callback: (e: unknown) => void) => listeners.set(event, callback)),
    enterRoom: vi.fn(async () => {
      for (const userId of ['cam1', 'cam4', 'stranger'])
        emit('available', { userId, streamType: 'main' });
    }),
    startRemoteVideo: vi.fn(async () => {}),
    stopRemoteVideo: vi.fn(async () => {}),
    getVideoTrack: vi.fn(() => remote),
    startLocalVideo: vi.fn(async () => {
      emit('publish', { mediaType: 'video', state: 'started' });
    }),
    startLocalAudio: vi.fn(async () => {}),
    exitRoom: vi.fn(async () => {}),
    destroy: vi.fn(),
  };
  return { rtc, listeners, emit };
});
vi.mock('trtc-sdk-v5', () => ({
  default: {
    create: () => fake.rtc,
    setLogLevel: vi.fn(),
    TYPE: {
      SCENE_LIVE: 'live',
      ROLE_AUDIENCE: 'viewer',
      ROLE_ANCHOR: 'camera',
      STREAM_TYPE_MAIN: 'main',
    },
    EVENT: {
      REMOTE_VIDEO_AVAILABLE: 'available',
      REMOTE_VIDEO_UNAVAILABLE: 'gone',
      TRACK: 'track',
      PUBLISH_STATE_CHANGED: 'publish',
      REMOTE_USER_EXIT: 'left',
      CONNECTION_STATE_CHANGED: 'connection',
      KICKED_OUT: 'kicked',
    },
  },
}));
const ticket = {
  userId: 'watcher',
  sdkAppId: 100,
  strRoomId: 'test',
  userSig: 'sig',
  privateMapKey: 'room',
  expiresAt: '2099-01-01',
};
const invite = 'I'.repeat(43),
  device = 'D'.repeat(43);
const match = {
  id: 'm',
  eventId: 'e',
  eventName: '杯赛',
  homeTeamName: '主队',
  awayTeamName: '客队',
  courtName: '体育馆',
  startsAt: '',
  status: 'LIVE',
};
const stop = vi.fn();
const video = {
  kind: 'video',
  readyState: 'live',
  stop,
  getSettings: () => ({ facingMode: 'environment' }),
  clone: () => ({ kind: 'video', readyState: 'live', stop: vi.fn() }),
};
class Stream {
  getVideoTracks() {
    return [video];
  }
  getAudioTracks() {
    return [];
  }
  getTracks() {
    return [video];
  }
}
const capture = vi.fn(async () => new Stream());
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
beforeEach(() => {
  fake.listeners.clear();
  vi.stubGlobal('MediaStream', Stream);
  vi.stubGlobal('RTCPeerConnection', class {});
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: capture },
    configurable: true,
  });
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false;
      },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'mediaDevices');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  history.replaceState({}, '', '/');
});

function desk(changes: Partial<CloudDesk> = {}) {
  const commands: CloudAction[] = [];
  const state: CloudDesk = {
    match,
    enabled: true,
    version: 2,
    program: 1,
    peers: ([1, 4] as const).map((slot) => ({
      slot,
      peerId: 'peer' + slot,
      userId: 'cam' + slot,
      code: '',
      state: 'ONLINE',
      audio: slot === 1,
    })),
    score: true,
    scoreText: '主队 28 26 客队',
    ad: false,
    adText: '测试广告',
    message: '',
    state: 'IDLE',
    endsAt: null,
    target: '测试 CSS',
    maxSeconds: 120,
    ...changes,
  };
  const client = {
    request: vi.fn(async (_path: string, init: RequestInit) => {
      const cmd = JSON.parse(String(init.body)) as CloudAction;
      commands.push(cmd);
      if (cmd.type === 'CUT') {
        state.program = cmd.slot;
        state.version++;
      }
      if (cmd.type === 'START') {
        state.state = 'ACCEPTED';
        state.version++;
      }
      if (cmd.type === 'STOP') {
        state.state = 'STOPPING';
        state.version++;
      }
      if (cmd.type === 'LAYERS') {
        state.ad = cmd.ad;
        state.score = cmd.score;
        state.version++;
      }
      return {
        data: { ...state, ticket: cmd.type === 'WATCH' ? ticket : undefined },
        meta: { requestId: 'test' },
      };
    }),
  } as unknown as ApiClient;
  const view = render(
    <MemoryRouter>
      <CloudDirector client={client} orgId="org" matchId="m" />
    </MemoryRouter>,
  );
  return { commands, ...view };
}

describe('云端四机位测试台', () => {
  it('仅点击确认才监看，只订阅本场已核对主流。预选不切节目，退出观察不发 STOP', async () => {
    const { commands, unmount } = desk();
    await screen.findByText('开启监看', { selector: '.cc-cut button' });
    expect(commands.map((c) => c.type)).toEqual(['POLL']);
    click('开启监看');
    expect(fake.rtc.enterRoom).not.toHaveBeenCalled();
    click('确认开启监看');
    await screen.findByRole('button', { name: /04 场边特写 预选/ });
    expect(fake.rtc.enterRoom).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'viewer', autoReceiveAudio: false }),
    );
    expect(fake.rtc.startRemoteVideo).toHaveBeenCalledTimes(2);
    expect(fake.rtc.startLocalVideo).not.toHaveBeenCalled();
    click(/04 场边特写 预选/);
    expect(commands.some((c) => c.type === 'CUT')).toBe(false);
    click(/切换/);
    await waitFor(() => expect(commands).toContainEqual({ type: 'CUT', slot: 4, version: 2 }));
    await waitFor(() => expect(screen.getByRole('button', { name: '开始推流' })).toBeEnabled());
    click('开始推流');
    expect(commands.some((c) => c.type === 'START')).toBe(false);
    expect(screen.getByText(/RTMP 明文/)).toBeVisible();
    click('确认开始推流');
    await screen.findByText('云端已受理 · 待验流');
    expect(screen.queryByText('测试端已收流')).toBeNull();
    expect(commands).toContainEqual({ type: 'START', version: 3, confirm: true });
    unmount();
    expect(fake.rtc.exitRoom).toHaveBeenCalledOnce();
    expect(commands.some((c) => c.type === 'STOP')).toBe(false);
  });
  it('回执未知禁止再次启动或选切，停止前必须确认', async () => {
    const { commands } = desk({ state: 'UNKNOWN' });
    await screen.findByText('状态未知 · 待核对');
    expect(screen.getByRole('button', { name: '开始推流' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /切换/ })).toBeDisabled();
    click('停止推流');
    click('取消');
    expect(commands.some((c) => c.type === 'STOP')).toBe(false);
    click('停止推流');
    click('确认停止推流');
    await screen.findByText('正在停止');
    expect(commands).toContainEqual({ type: 'STOP', version: 2, confirm: true });
  });
  it('未配置真实测试环境时，不自动进房或允许推流', async () => {
    const { commands } = desk({ enabled: false, message: '未配置测试环境' });
    await screen.findByText('未配置测试环境');
    expect(screen.getByRole('button', { name: '开启监看' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '开始推流' })).toBeDisabled();
    expect(commands.map((c) => c.type)).toEqual(['POLL']);
  });
  it('图层开关携带服务端版本和目标布尔值，客户端不能传入广告文案', async () => {
    const { commands } = desk();
    await screen.findByRole('switch', { name: '比分条' });
    fireEvent.click(screen.getByRole('switch', { name: '比分条' }));
    await waitFor(() =>
      expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'),
    );
    click('播放角标');
    await screen.findByText('撤下角标');
    expect(commands.filter((c) => c.type === 'LAYERS')).toEqual([
      { type: 'LAYERS', version: 2, score: false, ad: false },
      { type: 'LAYERS', version: 3, score: false, ad: true },
    ]);
  });
  it('无效邀请不申请媒体权限，也不连接云端', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    history.replaceState({}, '', '/camera/cloud#bad');
    render(<CloudPhone />);
    await screen.findByText('邀请无效，请重新扫码');
    expect(location.hash).toBe('');
    expect(fetcher).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
    expect(fake.rtc.enterRoom).not.toHaveBeenCalled();
  });
  it('手机仅在核准后发布试拍轨道，掉线主动上报，退出释放相机及房间', async () => {
    const sent: CloudCameraCommand[] = [];
    history.replaceState({}, '', '/camera/cloud#' + invite);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_path: string, init: RequestInit) => {
        const cmd = JSON.parse(String(init.body)) as CloudCameraCommand;
        sent.push(cmd);
        const phase =
          cmd.type === 'INSPECT'
            ? { state: 'INVITED' }
            : cmd.type === 'JOIN'
              ? { token: device, state: 'PENDING' }
              : cmd.type === 'TICKET'
                ? { ticket, state: 'APPROVED' }
                : cmd.type === 'PUBLISH'
                  ? { state: 'ONLINE' }
                  : { state: 'APPROVED' };
        return Response.json({
          data: { ...phase, slot: 4, match, code: '184720', program: false },
          meta: { requestId: 'test' },
        });
      }),
    );
    render(<CloudPhone />);
    await screen.findByText('允许相机并试拍');
    expect(location.hash).toBe('');
    expect(capture).not.toHaveBeenCalled();
    click('允许相机并试拍');
    await screen.findByText('发送接入申请');
    expect(fake.rtc.enterRoom).not.toHaveBeenCalled();
    expect(sent.map((c) => c.type)).toEqual(['INSPECT']);
    click('发送接入申请');
    await waitFor(() => expect(fake.rtc.startLocalVideo).toHaveBeenCalledOnce());
    expect(fake.rtc.startLocalAudio).not.toHaveBeenCalled();
    expect(fake.rtc.enterRoom).toHaveBeenCalledWith(expect.objectContaining({ role: 'camera' }));
    await waitFor(
      () => expect(sent).toContainEqual({ type: 'PUBLISH', token: device, audio: false }),
      { timeout: 4800 },
    );
    expect(sent.slice(0, 4).map((c) => c.type)).toEqual(['INSPECT', 'JOIN', 'POLL', 'TICKET']);
    fake.emit('connection', { state: 'RECONNECTING' });
    await waitFor(
      () => expect(sent).toContainEqual({ type: 'POLL', token: device, publishing: false }),
      { timeout: 4600 },
    );
    click('退出机位');
    click('确认退出');
    expect(stop).toHaveBeenCalled();
    expect(fake.rtc.exitRoom).toHaveBeenCalledOnce();
    expect(sent.at(-1)).toEqual({ type: 'LEAVE', token: device });
  }, 12500);
});
