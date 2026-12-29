// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { useState, useEffect } from 'react';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  renderHook,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LiveSessionData, StreamingWorkspace } from '@small-city-basketball/contracts';
import { ApiError, type ApiClient } from '../api/client';
import {
  activeAudio,
  elapsed,
  preflight,
  observedRequest,
  stopped,
  type BroadcastPanel,
  type RequestRecord,
} from './broadcast';
import { BroadcastControls } from './BroadcastControls';
import { useProgram } from './program';
import { useDualPlatform } from './dual-platform';
import { useOutputWindow } from './output-window';
import { prepareProgram, uploadProgram } from './program-upload';
import { Studio } from './studio';

vi.mock('./output-window', () => ({ useOutputWindow: vi.fn() }));
vi.mock('./program-upload', () => ({ prepareProgram: vi.fn(), uploadProgram: vi.fn() }));

function fixture() {
  const channel = {
    id: 'wx',
    matchId: 'm',
    platform: 'WECHAT_CHANNELS',
    label: '本场',
    verifiedUntil: '2099-01-01T00:00:00Z',
    revoked: false,
    version: 1,
  };
  const session: LiveSessionData = {
    id: 's',
    matchId: 'm',
    version: 3,
    epoch: 1,
    sourceEpoch: 0,
    sourceExpiresAt: null,
    leaseOwned: false,
    desired: 'DRAFT',
    observed: 'IDLE',
    createdByMe: true,
    approved: true,
    approvedByMe: false,
    recordEnabled: false,
    recordingApproved: false,
    maximumSeconds: 7200,
    budgetFen: 3000,
    startedAt: null,
    targets: [
      {
        channelId: 'wx',
        platform: channel.platform,
        label: '本场',
        state: 'IDLE',
        epoch: 1,
        observedAt: null,
        platformState: 'UNKNOWN',
        verifiedAt: null,
      },
    ],
  };
  const workspace: StreamingWorkspace = {
    capabilities: { canManage: true, canExecute: true, providerReady: true, blockers: [] },
    match: {
      id: 'm',
      eventId: 'e',
      eventName: '本届',
      homeTeamName: '甲',
      awayTeamName: '乙',
      startsAt: '',
      status: 'LIVE',
      courtName: '体育馆',
    },
    sessions: [session],
    channels: [channel],
  };
  return {
    workspace,
    session,
    ready: true,
    synced: true,
    sound: true,
    captured: true,
    previewAd: false,
    wechatOnly: false,
  };
}
const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('已批准的渠道协议必须和本场目标一致', () => {
  const f = fixture();
  f.workspace.channels[0]!.protocol = 'rtmp';
  expect(preflight(f)[4].error).toBeTruthy();
  f.session.targets[0]!.protocol = 'rtmp';
  expect(preflight(f)[4].error).toBe('');
  f.session.targets[0]!.protocol = null;
  expect(preflight(f)[4].error).toBeTruthy();
});
it('按场校验权限、机位、音轨、记分台、采集和独立审批', () => {
  const base = fixture(),
    check = () =>
      preflight(base)
        .filter((r) => r.error)
        .map((r) => r.label);
  expect(check()).toEqual([]);
  base.workspace.capabilities.canExecute = false;
  base.ready = false;
  base.synced = false;
  base.captured = false;
  base.session.approved = false;
  expect(check()).toHaveLength(5);
  base.wechatOnly = true;
  expect(check()).not.toContain('抖音直播伴侣');
  base.workspace.capabilities.canExecute = true;
  base.session.approvedByMe = true;
  expect(check()).toContain('场次与权限');
  base.ready = true;
  base.sound = false;
  expect(check()).toContain('节目与声音');
  base.sound = true;
  base.previewAd = true;
  expect(check()).toContain('节目与声音');
});
it.each(['revoked', 'expired', 'owner', 'multiple', 'stopping', 'provider', 'budget'] as const)(
  '拒绝无效渠道或任务 %s',
  (kind) => {
    const f = fixture(),
      channel = f.workspace.channels[0];
    if (kind === 'revoked') channel.revoked = true;
    if (kind === 'expired') channel.verifiedUntil = '2000-01-01';
    if (kind === 'owner') channel.matchId = 'other';
    if (kind === 'multiple') f.session.targets.push({ ...f.session.targets[0] });
    if (kind === 'stopping') {
      f.session.desired = 'PAUSED';
      f.session.observed = 'STOPPING';
    }
    if (kind === 'provider') f.workspace.capabilities.providerReady = false;
    if (kind === 'budget') f.session.budgetFen = 0;
    expect(preflight(f)[4].error).toBeTruthy();
  },
);
it('静音、音轨终止或零增益都不能通过声音检查。输出时钟按服务端开播时间计', () => {
  const track = { enabled: true, muted: false, readyState: 'live' };
  const stream = { getAudioTracks: () => [track] } as unknown as MediaStream;
  expect(activeAudio(stream, 1)).toBe(true);
  expect(activeAudio(stream, 0)).toBe(false);
  track.muted = true;
  expect(activeAudio(stream, 1)).toBe(false);
  track.muted = false;
  track.readyState = 'ended';
  expect(activeAudio(stream, 1)).toBe(false);
  expect(elapsed('1970-01-01T00:00:00Z', 3661000)).toBe('01:01:01');
  expect(elapsed(null)).toBe('--:--:--');
});
it('同场其他任务或同任务不同源的结束状态不得充当回执', () => {
  const { workspace, session } = fixture(),
    req: RequestRecord = {
      action: 'stop',
      sessionId: 's',
      matchId: 'm',
      requestId: 'r',
      sourceEpoch: 0,
      at: 1,
    };
  session.desired = 'STOPPED';
  session.observed = 'STOPPING';
  workspace.sessions.unshift(
    { ...session, id: 'another', observed: 'ENDED' },
    { ...session, sourceEpoch: 2, observed: 'ENDED' },
  );
  expect(stopped(observedRequest(req, workspace))).toBe(false);
  session.observed = 'ENDED';
  expect(stopped(observedRequest(req, workspace))).toBe(true);
  expect(observedRequest(req, null)).toBeUndefined();
});

function setup() {
  const { workspace, session } = fixture(),
    studio = new Studio();
  const output = {
    active: true,
    muted: true,
    open: vi.fn(),
    close: vi.fn(),
    toggleAudio: vi.fn(),
    error: '',
  };
  vi.mocked(useOutputWindow).mockReturnValue(output);
  const release = vi.fn(),
    shut = vi.fn();
  vi.mocked(prepareProgram).mockReturnValue({
    stream: { getTracks: () => [{ stop: release }] },
  } as unknown as MediaRecorder);
  vi.mocked(uploadProgram).mockReturnValue(shut);
  const actions: string[] = [];
  const opts = {
    missing: false,
    loseStart: false,
    loseStop: false,
    reject: false,
    wrongReceipt: false,
    delayStop: false,
  };
  const request = vi.fn(async (path: string, init?: RequestInit) => {
    const cmd = JSON.parse(String(init?.body ?? '{}'));
    if (path.endsWith('/streaming')) return { data: structuredClone(workspace) };
    if (path.includes('/receipts/')) {
      actions.push('GET');
      if (opts.missing) throw new ApiError(404, 'NOT_FOUND', '无回执');
      return { data: { session: { ...session, id: opts.wrongReceipt ? 'other' : session.id } } };
    }
    actions.push(cmd.type ?? 'START');
    if (opts.reject) throw new ApiError(409, 'VERSION_CONFLICT', '任务版本变化');
    if (path.endsWith('/program/start')) {
      if (opts.missing) throw new ApiError(0, 'NETWORK_ERROR', '原请求未送达');
      session.desired = 'RUNNING';
      session.leaseOwned = true;
      session.observed = 'LIVE';
      session.targets[0].state = 'CONNECTED';
      session.sourceEpoch++;
      session.version++;
      if (opts.loseStart) throw Error('响应丢失');
      return { data: { session: structuredClone(session), grant: 'local-test' } };
    }
    if (cmd.type !== 'STOP') throw Error('unexpected command');
    if (!opts.delayStop) {
      session.desired = 'STOPPED';
      session.observed = 'STOPPING';
    }
    if (opts.loseStop) throw Error('停止响应超时');
    return { data: { session: structuredClone(session) } };
  });
  const api = { request } as unknown as ApiClient;
  studio.ready = [1];
  studio.program = 1;
  const params = {
    orgId: 'org',
    matchId: 'm',
    api,
    ready: true,
    getStream: () => ({}) as MediaStream,
  };
  const platforms = vi.fn();
  function TestDesk({ local = false }: { local?: boolean }) {
    const [panel, show] = useState<BroadcastPanel>(null);
    const program = useProgram({ ...params, review: show, monitoring: !!panel });
    const dual = useDualPlatform(studio, program, true);
    const { setWechatStarted } = dual;
    useEffect(() => {
      if (!local) setWechatStarted(true);
    }, [local, setWechatStarted]);
    return (
      <BroadcastControls
        {...{ panel, show, studio, program, dual: { ...dual, captureChecked: true } }}
        synced
        sound
        settings={() => {}}
        platforms={platforms}
      />
    );
  }
  return {
    TestDesk,
    platforms,
    workspace,
    session,
    actions,
    output,
    opts,
    studio,
    request,
    release,
    shut,
    params,
  };
}
it('默认本机模式即使已有云草稿也只引导窗口采集，核对关播不写云任务', async () => {
  const h = setup();
  render(<h.TestDesk local />);
  await screen.findByText('窗口已开');
  click('开始直播');
  expect(h.platforms).toHaveBeenCalledOnce();
  click('结束直播');
  expect(button('确认结束直播')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('Windows 微信直播已关闭或未开播'));
  expect(button('确认结束直播')).toBeDisabled();
  fireEvent.click(screen.getByLabelText('抖音直播伴侣已关闭或未开播'));
  click('确认结束直播');
  expect(h.output.close).toHaveBeenCalledOnce();
  expect(h.actions).toEqual([]);
  expect(await screen.findByText('本场直播已结束')).toBeInTheDocument();
});
async function launch() {
  const h = setup();
  render(<h.TestDesk />);
  await screen.findByText('待开播');
  expect(button('结束直播')).toBeDisabled();
  click('开始直播');
  await screen.findByText('确认启动输出');
  expect(h.actions).toEqual([]);
  click('确认启动输出');
  await screen.findByRole('button', { name: '微信视频号我已核对' });
  expect(h.actions).toEqual(['START']);
  click('微信视频号我已核对');
  expect(screen.queryByText('直播中')).not.toBeInTheDocument();
  click('抖音直播伴侣我已核对');
  await screen.findByText('直播中');
  return h;
}
function confirm() {
  click('结束直播');
  const [dy, wx] = screen.getAllByRole('checkbox');
  fireEvent.click(dy);
  expect(button('确认结束直播')).toBeDisabled();
  fireEvent.click(wx);
  fireEvent.click(dy);
  expect(button('确认结束直播')).toBeDisabled();
  fireEvent.click(dy);
  click('确认结束直播');
}
it('误点、回车与取消均不停止。勾选完整才发一次 STOP，等原任务 ENDED 才显示摘要', async () => {
  const h = await launch();
  click('结束直播');
  expect(button('取消，继续直播')).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
  click('取消，继续直播');
  expect(h.actions).toEqual(['START']);
  expect(h.shut).not.toHaveBeenCalled();
  expect(h.output.close).not.toHaveBeenCalled();
  confirm();
  await waitFor(() => expect(h.output.close).toHaveBeenCalledTimes(1));
  expect(h.shut).toHaveBeenCalledOnce();
  expect(screen.queryByText('本场直播已结束')).not.toBeInTheDocument();
  h.session.observed = 'ENDED';
  await waitFor(() => expect(button('查询状态')).toBeEnabled(), { timeout: 3000 });
  click('查询状态');
  await screen.findByText('本场直播已结束');
  expect(h.actions).toEqual(['START', 'STOP', 'GET']);
  const stop = h.request.mock.calls.find(([u]) => u.endsWith('/commands'))!;
  const cmd = JSON.parse(String(stop[1]?.body));
  expect(cmd).toMatchObject({ type: 'STOP', sessionId: 's', expectedVersion: 4 });
  expect(
    h.request.mock.calls.some(([url]) => url.endsWith('/receipts/' + cmd.clientRequestId)),
  ).toBe(true);
  fireEvent.click(await screen.findByRole('button', { name: '完成并返回' }));
  expect(button('开始直播')).toBeEnabled();
});
it('停止超时不关本机输出，查询不重复停流，拒绝跨任务回执', async () => {
  const h = await launch();
  h.opts.loseStop = true;
  h.opts.delayStop = true;
  confirm();
  await screen.findByText('尚未确认停止');
  expect(h.output.close).not.toHaveBeenCalled();
  expect(h.shut).not.toHaveBeenCalled();
  h.opts.wrongReceipt = true;
  await waitFor(() => expect(button('查询状态')).toBeEnabled(), { timeout: 3000 });
  click('查询状态');
  await screen.findByText('原任务或节目源已变更，请核对本场渠道。');
  expect(h.actions).toEqual(['START', 'STOP', 'GET']);
  expect(h.output.close).not.toHaveBeenCalled();
});
it('停止被版本冲突拒绝后保持上传和节目窗口', async () => {
  const h = await launch();
  h.opts.reject = true;
  confirm();
  await screen.findByText('任务版本变化');
  expect(h.output.close).not.toHaveBeenCalled();
  expect(h.shut).not.toHaveBeenCalled();
});
it('提交锁防止双启动，响应丢失不会伪造本机上传或复用一次性凭据', async () => {
  const h = setup();
  h.opts.loseStart = true;
  const hook = renderHook(() => useProgram({ ...h.params, review: vi.fn() }));
  await waitFor(() => expect(hook.result.current.session).toBeTruthy());
  await act(async () => {
    await Promise.all([hook.result.current.begin(true), hook.result.current.begin(true)]);
  });
  expect(hook.result.current.active).toBe(false);
  expect(hook.result.current.request?.uncertain).toBe(true);
  expect(h.release).toHaveBeenCalledOnce();
  await act(async () => {
    await hook.result.current.queryReceipt();
  });
  expect(h.actions).toEqual(['START', 'GET']);
  expect(uploadProgram).not.toHaveBeenCalled();
});

it('停流请求未送达，查无回执且任务未变时允许重新确认，不自动重发', async () => {
  const h = await launch();
  h.opts.delayStop = true;
  h.opts.loseStop = true;
  h.opts.missing = true;
  confirm();
  await screen.findByText('尚未确认停止');
  await waitFor(() => expect(button('查询状态')).toBeEnabled(), { timeout: 3000 });
  click('查询状态');
  fireEvent.click(await screen.findByRole('button', { name: '返回重新确认' }));
  expect(button('确认结束直播')).toBeDisabled();
  expect(h.actions).toEqual(['START', 'STOP', 'GET']);
  expect(h.output.close).not.toHaveBeenCalled();
});
it('启动请求未送达后需重新检查，不把查无记录视作已开播', async () => {
  const h = setup();
  h.opts.missing = true;
  render(<h.TestDesk />);
  await screen.findByText('待开播');
  click('开始直播');
  fireEvent.click(await screen.findByRole('button', { name: '确认启动输出' }));
  await screen.findByText('暂时无法确认启动结果');
  await waitFor(() => expect(button('查询状态')).toBeEnabled(), { timeout: 3000 });
  click('查询状态');
  fireEvent.click(await screen.findByRole('button', { name: '返回重新确认' }));
  await screen.findByRole('button', { name: '确认启动输出' });
  expect(h.actions).toEqual(['START', 'GET']);
  expect(uploadProgram).not.toHaveBeenCalled();
});
it('旧操作不会锁定或关闭新一代节目输出', async () => {
  const h = await launch();
  h.opts.delayStop = true;
  h.opts.loseStop = true;
  confirm();
  await screen.findByText('尚未确认停止');
  h.session.sourceEpoch++;
  h.session.version++;
  await waitFor(() => expect(button('查询状态')).toBeEnabled(), { timeout: 3000 });
  click('查询状态');
  await screen.findByText('本场任务或节目源已切换，旧操作失效，请重新核对。');
  click('返回导播台');
  expect(button('结束直播')).toBeEnabled();
  expect(h.output.close).not.toHaveBeenCalled();
  expect(h.actions).toEqual(['START', 'STOP', 'GET']);
});
it('刷新遇到服务端停止中只显示状态和查询，不开放开播', async () => {
  const h = setup();
  h.session.desired = 'STOPPED';
  h.session.observed = 'STOPPING';
  render(<h.TestDesk />);
  fireEvent.click((await screen.findAllByRole('button', { name: '结束中' }))[0]);
  await screen.findByText('正在结束直播');
  expect(h.actions).toEqual([]);
});

it('只读人员可查看阻断项但不能发起开播', async () => {
  const h = setup();
  h.workspace.capabilities.canExecute = false;
  render(<h.TestDesk />);
  await screen.findByText('仅查看');
  expect(button('开始直播')).toBeDisabled();
  click('仅查看');
  await screen.findByText('请联系赛事管理员授予直播权限');
  expect(screen.queryByText('确认启动输出')).not.toBeInTheDocument();
  expect(h.actions).toEqual([]);
});
