// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  LiveChannelData,
  LiveSessionData,
  StreamingWorkspace,
} from '@small-city-basketball/contracts';
import type { ApiClient } from '../api/client';
import { Studio } from './studio';
import { useOutputWindow } from './output-window';
import { DualPlatform, useDualPlatform, type Program } from './dual-platform';
import { WechatPush } from './wechat-push';

vi.mock('./output-window', () => ({ useOutputWindow: vi.fn() }));
const verified: LiveChannelData = {
  id: 'channel',
  platform: 'WECHAT_CHANNELS',
  matchId: 'match',
  label: '本场视频号',
  revoked: false,
  version: 1,
  verifiedUntil: '2099-01-01T00:00:00Z',
};
const position = {
  id: 'match',
  eventId: 'event',
  eventName: '本届',
  homeTeamName: '甲队',
  awayTeamName: '乙队',
  status: 'LIVE',
  startsAt: '2026-12-31T11:00:00.000Z',
  courtName: '中心球场',
};
function harness() {
  const output = {
    open: vi.fn(),
    close: vi.fn(),
    toggleAudio: vi.fn(),
    active: false,
    muted: true,
    error: '',
  };
  vi.mocked(useOutputWindow).mockReturnValue(output);
  const session: LiveSessionData = {
    id: 'session',
    matchId: 'match',
    version: 1,
    epoch: 1,
    sourceEpoch: 1,
    desired: 'RUNNING',
    observed: 'LIVE',
    sourceExpiresAt: null,
    leaseOwned: true,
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
        channelId: 'channel',
        platform: verified.platform,
        label: verified.label,
        epoch: 1,
        state: 'CONNECTED',
        observedAt: null,
        platformState: 'UNKNOWN',
        verifiedAt: null,
      },
    ],
  };
  const workspace: StreamingWorkspace = {
    match: position,
    capabilities: { providerReady: true, canExecute: true, canManage: true, blockers: [] },
    channels: [verified],
    sessions: [session],
  };
  const program: Program = {
    workspace,
    session,
    active: true,
    live: true,
    sentKbps: 0,
    busy: false,
    error: '',
    dialog: null,
    command: vi.fn(),
    request: null,
    queryReceipt: vi.fn(),
    clearRequest: vi.fn(),
    begin: vi.fn(),
    ready: true,
    refresh: vi.fn(),
    stop: vi.fn(),
    open: vi.fn(),
  };
  const studio = new Studio();
  const hook = renderHook((authorized: boolean) => useDualPlatform(studio, program, authorized), {
    initialProps: true,
  });
  const request = vi.fn();
  const props = () => ({
    studio,
    dual: hook.result.current,
    program,
    client: client,
    orgId: 'org',
    canvas: { current: null },
    streams: {},
    synced: false,
    audio: false,
    close: vi.fn(),
    settings: vi.fn(),
  });
  const client = { request } as unknown as ApiClient;
  const setup = () => {
    program.session = null;
    program.active = false;
    program.live = false;
    workspace.channels = [];
    hook.rerender(true);
  };
  return { hook, props, setup, request, output, session, program, workspace };
}
const profile = {
  eventId: 'event',
  name: '篮球社',
  finderUserName: 'sphSport999',
  enabled: true,
  version: 3,
  templates: [{ key: 'only', label: '已核验模板' }],
  matches: [
    {
      id: 'match',
      homeTeamName: '甲队',
      awayTeamName: '乙队',
      startsAt: position.startsAt,
      courtName: '中心球场',
      status: 'LIVE',
      score: null,
      pushConfigured: false,
    },
  ],
};
const button = (name: string) => screen.getByRole('button', { name });
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('双平台开播的人工确认', () => {
  it('引导去官方窗口扫码，打开说明或链接不会签发凭据或确认开播', () => {
    const h = harness();
    h.setup();
    render(<DualPlatform {...h.props()} />);
    const links = screen.getAllByRole('link');
    expect(new Set(links.map((node) => node.getAttribute('href')))).toEqual(
      new Set(['https://streamingtool.douyin.com/']),
    );
    links.forEach((link) => expect(link).toHaveAttribute('rel', 'noopener noreferrer'));
    expect(screen.queryByText(/示意图/)).toBeNull();
    expect(screen.getByText(/Windows 微信 → 视频号直播工具/)).toBeInTheDocument();
    fireEvent.click(button('打开独立节目窗口'));
    expect(h.output.open).toHaveBeenCalledTimes(1);
    expect(h.hook.result.current.count).toBe(0);
    expect(h.request).not.toHaveBeenCalled();
  });
  it('本地两端分别核对，同一窗口关闭时清除两端记录，不会启动云推流', () => {
    const h = harness();
    h.setup();
    const { hook, output, program } = h;
    act(() => hook.result.current.advanceWx());
    expect(hook.result.current.wxChecked).toBe(false);
    output.active = true;
    hook.rerender(true);
    h.props().studio.program = 1;
    const view = render(<DualPlatform {...h.props()} />);
    const press = (name: string) => {
      fireEvent.click(button(name));
      view.rerender(<DualPlatform {...h.props()} />);
    };
    press('已核对微信画面与声音');
    expect(hook.result.current).toMatchObject({ count: 0, wxChecked: true, captureChecked: false });
    press('我已在视频号确认开播');
    expect(button('关闭窗口')).toBeDisabled();
    expect(hook.result.current).toMatchObject({
      count: 1,
      localWechat: true,
      wx: false,
      dy: false,
    });
    press('已扫码并核对采集与声音');
    press('我已在抖音确认开播');
    expect(hook.result.current.count).toBe(2);
    press('撤销视频号确认');
    expect(hook.result.current).toMatchObject({ count: 1, dy: true, localWechat: false });
    press('我已在视频号确认开播');
    output.active = false;
    hook.rerender(true);
    expect(hook.result.current).toMatchObject({
      count: 0,
      captureChecked: false,
      wxChecked: false,
    });
    expect(program.begin).not.toHaveBeenCalled();
    expect(program.command).not.toHaveBeenCalled();
    expect(program.stop).not.toHaveBeenCalled();
    expect(h.request).not.toHaveBeenCalled();
  });
  it('只允许已连接的本机目标，重复点击、单路撤销和窗口丢失互不干扰', () => {
    const { hook, output, program, session } = harness();
    output.active = true;
    hook.rerender(true);
    const confirm = () =>
      act(() => {
        hook.result.current.checkCapture(true);
        hook.result.current.confirmDy(true);
        hook.result.current.confirmWx(true);
      });
    confirm();
    confirm();
    expect(hook.result.current.count).toBe(2);
    act(() => hook.result.current.confirmWx(false));
    expect(hook.result.current).toMatchObject({ count: 1, dy: true, wx: false });
    confirm();
    output.active = false;
    hook.rerender(true);
    expect(hook.result.current).toMatchObject({
      count: 1,
      dy: false,
      wx: true,
      captureChecked: false,
    });
    output.active = true;
    hook.rerender(true);
    expect(hook.result.current.count).toBe(1);
    confirm();
    session.targets[0].state = 'FAILED';
    hook.rerender(true);
    expect(hook.result.current).toMatchObject({ count: 1, dy: true, wx: false });
    act(() => hook.result.current.confirmWx(true));
    session.targets[0].state = 'CONNECTED';
    hook.rerender(true);
    expect(hook.result.current.wx).toBe(false);
    expect(program.command).not.toHaveBeenCalled();
    expect(program.stop).not.toHaveBeenCalled();
    expect(session.targets[0].platformState).toBe('UNKNOWN');
  });
  it('新目标代次、新源、失去租约和换会话都须重新复核，失权关闭输出', () => {
    const { hook, session, output } = harness();
    output.active = true;
    hook.rerender(true);
    for (const change of [
      () => session.targets[0].epoch++,
      () => session.sourceEpoch++,
      () => (session.id = 'second'),
      () => (session.leaseOwned = false),
    ]) {
      act(() => hook.result.current.confirmWx(true));
      expect(hook.result.current.wx).toBe(true);
      change();
      hook.rerender(true);
      expect(hook.result.current.wx).toBe(false);
    }
    act(() => hook.result.current.confirmDy(true));
    hook.rerender(false);
    expect(hook.result.current.count).toBe(0);
    expect(output.close).toHaveBeenCalled();
  });
  it('其他比赛、机构公共渠道与撤销渠道不能代替本场配置', () => {
    const h = harness();
    h.workspace.channels = [
      { ...verified, matchId: 'other' },
      { ...verified, matchId: null },
      { ...verified, revoked: true },
    ];
    h.hook.rerender(true);
    render(<WechatPush {...h.props()} />);
    expect(screen.getByText('已有推流任务')).toBeInTheDocument();
    expect(h.hook.result.current.target).toBeUndefined();
    expect(h.request).not.toHaveBeenCalled();
  });
});
describe('视频号设置和独立审批', () => {
  it('密钥只写当前场次，拒绝整条地址，遮挡后清空且不显示服务端错误原文', async () => {
    const h = harness();
    h.setup();
    h.request
      .mockResolvedValueOnce({ data: profile })
      .mockRejectedValueOnce(Error('sample-not-a-real-key'));
    render(<WechatPush {...h.props()} />);
    const select = await screen.findByLabelText('推流地址模板');
    fireEvent.change(select, { target: { value: 'only' } });
    const input = screen.getByLabelText('本场推流密钥');
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.change(input, { target: { value: 'rtmps://invalid.example/path' } });
    fireEvent.click(button('保存本场推流设置'));
    expect(input).toHaveValue('');
    expect(h.request).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { value: 'sample-not-a-real-key' } });
    fireEvent.click(button('保存本场推流设置'));
    expect(input).toHaveValue('');
    await screen.findByText(/保存未确认/);
    expect(document.body.innerHTML).not.toContain('sample-not-a-real-key');
    const [path, init] = h.request.mock.calls[1];
    expect(path).toBe('/v1/orgs/org/events/event/channel-profile');
    expect(JSON.parse(init.body)).toEqual({
      name: profile.name,
      enabled: true,
      finderUserName: profile.finderUserName,
      expectedVersion: 3,
      push: { matchId: 'match', templateKey: 'only', publishKey: 'sample-not-a-real-key' },
    });
    expect(h.program.command).not.toHaveBeenCalled();
  });
  it('区分两种同名模板，选择 RTMP 提醒明文并显式确认，换模板清空密钥', async () => {
    const h = harness();
    h.setup();
    h.request
      .mockResolvedValueOnce({
        data: {
          ...profile,
          templates: [
            { key: 'tls', label: '主办方', protocol: 'rtmps' },
            { key: 'plain', label: '主办方', protocol: 'rtmp' },
          ],
        },
      })
      .mockRejectedValueOnce(Error('test'));
    render(<WechatPush {...h.props()} />);
    const select = await screen.findByLabelText('推流地址模板');
    expect(screen.getByRole('option', { name: 'RTMPS · 主办方' })).toBeInTheDocument();
    const input = screen.getByLabelText('本场推流密钥');
    fireEvent.change(select, { target: { value: 'tls' } });
    fireEvent.change(input, { target: { value: 'old' } });
    fireEvent.change(select, { target: { value: 'plain' } });
    expect(input).toHaveValue('');
    expect(screen.getByRole('alert')).toHaveTextContent('RTMP 明文传输');
    fireEvent.change(input, { target: { value: 'synthetic' } });
    fireEvent.click(button('保存本场推流设置'));
    await screen.findByText(/保存未确认/);
    expect(JSON.parse(h.request.mock.calls[1][1].body).push).toEqual({
      matchId: 'match',
      templateKey: 'plain',
      protocol: 'rtmp',
      publishKey: 'synthetic',
    });
  });
  it('配置成功后重新核验渠道，提交需手填预算和时长，不自动开播', async () => {
    const h = harness();
    h.setup();
    h.request
      .mockResolvedValueOnce({ data: profile })
      .mockResolvedValueOnce({ data: { ...profile, version: 4 } });
    const view = render(<WechatPush {...h.props()} />);
    fireEvent.change(await screen.findByLabelText('推流地址模板'), { target: { value: 'only' } });
    fireEvent.change(screen.getByLabelText('本场推流密钥'), { target: { value: 'example' } });
    fireEvent.click(button('保存本场推流设置'));
    await waitFor(() => expect(h.program.refresh).toHaveBeenCalledOnce());
    h.workspace.channels = [verified];
    h.hook.rerender(true);
    view.rerender(<WechatPush {...h.props()} />);
    const apply = button('提交推流申请');
    expect(apply).toBeDisabled();
    fireEvent.change(screen.getByLabelText('时长上限（分钟）'), { target: { value: '120' } });
    const budget = screen.getByLabelText('预算上限（元）');
    for (const value of ['0', '12.345', '10000.01', '-2']) {
      fireEvent.change(budget, { target: { value } });
      expect(apply).toBeDisabled();
    }
    fireEvent.change(budget, { target: { value: '12.34' } });
    fireEvent.click(apply);
    expect(h.program.command).toHaveBeenCalledWith({
      type: 'CREATE',
      channelIds: ['channel'],
      maximumSeconds: 7200,
      budgetFen: 1234,
      record: false,
    });
    expect(h.program.begin).not.toHaveBeenCalled();
  });
  it('普通导播无法加载或写入密钥，失去权限后丢弃输入', async () => {
    const h = harness();
    h.setup();
    h.request.mockResolvedValue({ data: profile });
    const view = render(<WechatPush {...h.props()} />);
    fireEvent.change(await screen.findByLabelText('推流地址模板'), { target: { value: 'only' } });
    fireEvent.change(screen.getByLabelText('本场推流密钥'), { target: { value: 'local-draft' } });
    h.workspace.capabilities.canManage = false;
    view.rerender(<WechatPush {...h.props()} />);
    expect(screen.queryByLabelText('本场推流密钥')).toBeNull();
    expect(h.request.mock.calls[0][1].signal.aborted).toBe(true);
    expect(h.request).toHaveBeenCalledOnce();
    h.workspace.capabilities.canManage = true;
    view.rerender(<WechatPush {...h.props()} />);
    expect(await screen.findByLabelText('本场推流密钥')).toHaveValue('');
  });
  it('模板协议失配时禁止确认开播，保留停流', () => {
    const h = harness();
    h.session.targets[0]!.protocol = 'rtmp';
    h.hook.rerender(true);
    render(<WechatPush {...h.props()} />);
    expect(screen.getByText('请重新核验推流协议')).toBeInTheDocument();
    expect(button('我已在视频号确认开播')).toBeDisabled();
    fireEvent.click(button('结束直播'));
    expect(h.program.stop).toHaveBeenCalledOnce();
  });
  it('申请人不能自审，审批人不能开播，未接入服务时禁止启动', () => {
    const h = harness();
    Object.assign(h.session, { desired: 'DRAFT', approved: false });
    h.program.live = false;
    h.program.active = false;
    const view = render(<WechatPush {...h.props()} />);
    const repaint = () => view.rerender(<WechatPush {...h.props()} />);
    expect(button('等待管理员审批')).toBeDisabled();
    h.session.createdByMe = false;
    repaint();
    expect(button('批准本场推流')).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/审批说明/), { target: { value: '授权已核对' } });
    fireEvent.click(button('批准本场推流'));
    expect(h.program.command).toHaveBeenCalledWith({ type: 'APPROVE', reason: '授权已核对' });
    h.session.approved = h.session.approvedByMe = true;
    repaint();
    expect(button('启动视频号推流')).toBeDisabled();
    h.session.approvedByMe = false;
    h.workspace.capabilities.providerReady = false;
    repaint();
    expect(button('启动视频号推流')).toBeDisabled();
    h.workspace.capabilities.providerReady = true;
    repaint();
    fireEvent.click(button('启动视频号推流'));
    expect(h.program.begin).toHaveBeenCalledOnce();
  });
});
