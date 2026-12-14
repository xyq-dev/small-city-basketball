// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../api/client';
import { YuwangWorkspacePage } from './YuwangWorkspacePage';
import { booking, court, detail, fail, ok, workspace } from './test-fixtures';

function setup(overrides?: (url: string, init?: RequestInit) => Promise<Response> | undefined) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (raw, init) => {
    const url = String(raw);
    const next = overrides?.(url, init);
    if (next) return next;
    if (url.endsWith('/local-services/bookings')) return ok({ items: [booking], limit: 200 });
    if (url.endsWith(`/listings/${court.id}`)) return ok(detail);
    if (url.endsWith('/local-services')) return ok(workspace);
    if (init?.method === 'POST')
      return ok({ resourceType: 'LISTING', resourceId: court.id, slotId: 'slot-a', version: 3 });
    throw new Error(`Unexpected synthetic request ${url}`);
  });
  return { fetcher, client: createApiClient({ fetcher }) };
}
function view(
  client: ReturnType<typeof createApiClient>,
  org = 'org-a',
  identity = 'user-a:org-a',
  scope = identity,
) {
  return (
    <MemoryRouter>
      <YuwangWorkspacePage
        client={client}
        organizationId={org}
        identityKey={identity}
        recoveryScope={scope}
      />
    </MemoryRouter>
  );
}
async function ready() {
  await screen.findByRole('heading', { name: court.title, level: 3 });
}
async function fillSlot() {
  fireEvent.change(screen.getByLabelText('开放日期'), { target: { value: '2099-05-11' } });
  fireEvent.change(screen.getByLabelText('开始时间'), { target: { value: '20:15' } });
  fireEvent.change(screen.getByLabelText('结束时间'), { target: { value: '21:15' } });
}
const posts = (fetcher: ReturnType<typeof setup>['fetcher']) =>
  fetcher.mock.calls.filter(([, init]) => init?.method === 'POST');
beforeEach(() => {
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('场馆预约工作台交互', () => {
  it('同一用户机构刷新或session epoch变化后，仍恢复同一个未知操作', async () => {
    const pending = {
      kind: 'OPEN',
      listingId: court.id,
      input: {
        commandId: '892e28d6-b28f-4bfc-b35c-03011416d817',
        expectedVersion: 3,
        startsAt: '2099-05-11T12:15:00.000Z',
        endsAt: '2099-05-11T13:15:00.000Z',
      },
    };
    sessionStorage.setItem(
      'scb.yuwang-slot-command.v1:' + JSON.stringify(['stable-user-org-a', 'org-a']),
      JSON.stringify(pending),
    );
    const { client, fetcher } = setup();
    const rendered = render(view(client, 'org-a', 'user-a:epoch-1', 'stable-user-org-a'));
    await ready();
    expect(screen.getByRole('region', { name: '原操作核对' })).toHaveTextContent(
      pending.input.commandId,
    );
    rendered.rerender(view(client, 'org-a', 'user-a:epoch-2', 'stable-user-org-a'));
    await ready();
    expect(screen.getByRole('region', { name: '原操作核对' })).toHaveTextContent(
      pending.input.commandId,
    );
    expect(screen.getByRole('button', { name: '保存开放时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('未发布的供给明确禁用新增开放时段，已配置时段仍可核对', async () => {
    const { client, fetcher } = setup((url) =>
      url.endsWith(`/listings/${court.id}`)
        ? Promise.resolve(ok({ ...detail, listing: { ...court, published: false } }))
        : undefined,
    );
    render(view(client));
    await ready();
    expect(screen.getByText(/供给需审核通过、已发布/)).toBeVisible();
    expect(screen.getByRole('button', { name: '保存开放时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
  });

  it('只读场地能力不显示写操作，不把菜单权限当作资源授权', async () => {
    const { client, fetcher } = setup((url) =>
      url.endsWith(`/listings/${court.id}`)
        ? Promise.resolve(ok({ ...detail, capabilities: { canManage: false } }))
        : undefined,
    );
    render(view(client));
    await ready();
    expect(screen.queryByRole('button', { name: '保存开放时段' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '关闭此时段' })).not.toBeInTheDocument();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('损坏恢复记录阻止新写入，不默默丢弃未知操作', async () => {
    sessionStorage.setItem(
      'scb.yuwang-slot-command.v1:' + JSON.stringify(['user-a:org-a', 'org-a']),
      'broken',
    );
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    expect(screen.getByRole('alert')).toHaveTextContent('操作凭据无法读取');
    expect(screen.getByRole('button', { name: '保存开放时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('切换机构后忽略上一机构迟到的场地与预约响应', async () => {
    let resolveOld!: (response: Response) => void;
    const oldWorkspace = new Promise<Response>((resolve) => {
      resolveOld = resolve;
    });
    const secondCourt = { ...court, id: 'court-listing-b', title: '合成乙馆' };
    const { client } = setup((url) => {
      if (url === '/v1/orgs/org-a/local-services') return oldWorkspace;
      if (url === '/v1/orgs/org-b/local-services')
        return Promise.resolve(ok({ ...workspace, listings: [secondCourt] }));
      if (url === '/v1/orgs/org-b/local-services/bookings')
        return Promise.resolve(ok({ items: [], limit: 200 }));
      if (url.endsWith('/listings/court-listing-b'))
        return Promise.resolve(ok({ ...detail, listing: secondCourt, slots: [] }));
      return undefined;
    });
    const rendered = render(view(client));
    expect(screen.getByText('正在读取机构场地与预约…')).toBeVisible();
    rendered.rerender(view(client, 'org-b', 'user-a:org-b'));
    await screen.findByRole('heading', { name: '合成乙馆', level: 3 });
    await act(async () => {
      resolveOld(ok(workspace));
    });
    expect(screen.queryByRole('heading', { name: court.title, level: 3 })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '合成乙馆', level: 3 })).toBeVisible();
    expect(screen.getByText('暂无场地预约。')).toBeVisible();
  });

  it('读取真实机构路径，区分开放配置和可预约，预约详情不提供付款', async () => {
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    expect(screen.getByRole('combobox', { name: '选择场地供给' })).toHaveValue(court.id);
    expect(screen.queryByText('合成裁判服务')).not.toBeInTheDocument();
    expect(screen.getByText(/“开放”仅表示时段配置未关闭/)).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: '查看预约 king-a' }));
    expect(screen.getByRole('region', { name: '预约详情' })).toHaveTextContent('合成预约条款');
    expect(screen.queryByRole('button', { name: /付款|退款/ })).not.toBeInTheDocument();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('默认不套用晚场，显式选择参考才填入时间，自定义20:15正常提交', async () => {
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    expect(screen.getByLabelText('开始时间')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: '晚场参考' })).toHaveValue('');
    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: '晚场参考' }), '19:30');
    expect(screen.getByLabelText('开始时间')).toHaveValue('19:30');
    expect(screen.getByLabelText('结束时间')).toHaveValue('21:30');
    await fillSlot();
    expect(screen.getByRole('combobox', { name: '晚场参考' })).toHaveValue('');
    await userEvent.setup().click(screen.getByRole('button', { name: '保存开放时段' }));
    await screen.findByText('操作已确认，已重新读取场地与预约资料。');
    const body = JSON.parse(String(posts(fetcher)[0]?.[1]?.body));
    expect(body).toMatchObject({
      expectedVersion: 3,
      startsAt: '2099-05-11T12:15:00.000Z',
      endsAt: '2099-05-11T13:15:00.000Z',
    });
    expect(sessionStorage.length).toBe(0);
  });
  it('关闭前必须核对级联取消影响，确认后才发送关闭命令', async () => {
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '关闭此时段' }));
    expect(screen.getByRole('region', { name: '确认关闭时段' })).toHaveTextContent('关闭会取消');
    expect(screen.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
    await user.click(screen.getByLabelText('我已核对关联预约及约赛的取消影响'));
    expect(screen.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
    await user.selectOptions(screen.getByRole('combobox', { name: '关闭原因' }), '临时维护安排');
    await user.click(screen.getByRole('button', { name: '确认关闭时段' }));
    await screen.findByText('操作已确认，已重新读取场地与预约资料。');
    expect(posts(fetcher)[0]?.[0]).toBe(
      `/v1/local-services/listings/${court.id}/slots/slot-a/close`,
    );
    expect(JSON.parse(String(posts(fetcher)[0]?.[1]?.body))).toMatchObject({
      expectedVersion: 2,
      reason: '临时维护安排',
    });
  });
  it('关闭原因不能替代影响确认，重新打开时不沿用上次选择', async () => {
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '关闭此时段' }));
    await user.selectOptions(screen.getByRole('combobox', { name: '关闭原因' }), '场地暂不可用');
    expect(screen.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
    await user.click(screen.getByLabelText('我已核对关联预约及约赛的取消影响'));
    expect(screen.getByRole('button', { name: '确认关闭时段' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '保留时段' }));
    await user.click(screen.getByRole('button', { name: '关闭此时段' }));
    expect(screen.getByRole('combobox', { name: '关闭原因' })).toHaveValue('');
    expect(screen.getByLabelText('我已核对关联预约及约赛的取消影响')).not.toBeChecked();
    expect(screen.getByRole('button', { name: '确认关闭时段' })).toBeDisabled();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('关闭结果未知后刷新查询原回执，不再次发送关闭操作', async () => {
    const { client, fetcher } = setup((url, init) => {
      if (url.includes('/receipts/'))
        return Promise.resolve(
          ok({ resourceType: 'LISTING', resourceId: court.id, slotId: 'slot-a', version: 3 }),
        );
      if (init?.method === 'POST') return Promise.reject(new Error('synthetic disconnect'));
      return undefined;
    });
    const mounted = render(view(client));
    await ready();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '关闭此时段' }));
    await user.selectOptions(screen.getByRole('combobox', { name: '关闭原因' }), '运营安排调整');
    await user.click(screen.getByLabelText('我已核对关联预约及约赛的取消影响'));
    await user.click(screen.getByRole('button', { name: '确认关闭时段' }));
    await screen.findByText('操作结果尚未确认，请先核对原结果，勿重复建立新操作。');
    const original = JSON.parse(String(posts(fetcher)[0]?.[1]?.body));
    expect(original.reason).toBe('运营安排调整');
    mounted.unmount();
    render(view(client));
    await ready();
    expect(screen.getByRole('region', { name: '原操作核对' })).toHaveTextContent(
      original.commandId,
    );
    await user.click(screen.getByRole('button', { name: '核对原结果' }));
    await screen.findByText('操作已确认，已重新读取场地与预约资料。');
    expect(posts(fetcher)).toHaveLength(1);
    expect(
      fetcher.mock.calls.some(([url]) => String(url).endsWith(`/receipts/${original.commandId}`)),
    ).toBe(true);
  });
  it('403只显示错误与恢复入口，不显示旧场地或发送写请求', async () => {
    const { client, fetcher } = setup((url) =>
      url.endsWith('/local-services') ? Promise.resolve(fail(403)) : undefined,
    );
    render(view(client));
    expect(await screen.findByRole('alert')).toHaveTextContent('当前身份没有权限');
    expect(screen.queryByRole('button', { name: '保存开放时段' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '选择场地供给' })).not.toBeInTheDocument();
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('未知结果先查回执，404后显式重试保留完全相同的编号和payload', async () => {
    let writeCount = 0;
    const { client, fetcher } = setup((url, init) => {
      if (url.includes('/receipts/')) return Promise.resolve(fail(404, 'NOT_FOUND', '未找到回执'));
      if (init?.method === 'POST' && ++writeCount === 1)
        return Promise.reject(new Error('synthetic disconnect'));
      return undefined;
    });
    render(view(client));
    await ready();
    await fillSlot();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '保存开放时段' }));
    await screen.findByText('操作结果尚未确认，请先核对原结果，勿重复建立新操作。');
    expect(screen.getByRole('button', { name: '保存开放时段' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '使用原编号重试' })).not.toBeInTheDocument();
    expect(sessionStorage.length).toBe(1);
    await user.click(screen.getByRole('button', { name: '核对原结果' }));
    await user.click(await screen.findByRole('button', { name: '使用原编号重试' }));
    await screen.findByText('操作已确认，已重新读取场地与预约资料。');
    expect(posts(fetcher)).toHaveLength(2);
    expect(posts(fetcher)[1]?.[1]?.body).toBe(posts(fetcher)[0]?.[1]?.body);
  });
  it('成功回执恢复不再次POST，换账号机构不沿用旧凭据和迟到结果', async () => {
    const a = setup((url, init) => {
      if (url.includes('/receipts/'))
        return Promise.resolve(
          ok({ resourceType: 'LISTING', resourceId: court.id, slotId: 'new-slot', version: 3 }),
        );
      if (init?.method === 'POST') return Promise.reject(new Error('synthetic disconnect'));
      return undefined;
    });
    const rendered = render(view(a.client));
    await ready();
    await fillSlot();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '保存开放时段' }));
    await screen.findByRole('region', { name: '原操作核对' });
    rendered.unmount();
    const next = render(view(a.client));
    await screen.findByRole('region', { name: '原操作核对' });
    await user.click(screen.getByRole('button', { name: '核对原结果' }));
    await screen.findByText('操作已确认，已重新读取场地与预约资料。');
    expect(posts(a.fetcher)).toHaveLength(1);
    next.unmount();
    const b = setup((url) =>
      url.includes('/org-b/') && url.endsWith('/local-services')
        ? Promise.resolve(ok({ ...workspace, listings: [] }))
        : undefined,
    );
    render(view(b.client, 'org-b', 'user-b:org-b'));
    await screen.findByText(/当前没有场地供给/);
    expect(screen.queryByRole('region', { name: '原操作核对' })).not.toBeInTheDocument();
    expect(posts(b.fetcher)).toHaveLength(0);
  });
  it('409不自动重试，新操作前要求刷新核对', async () => {
    const { client, fetcher } = setup((_url, init) =>
      init?.method === 'POST'
        ? Promise.resolve(fail(409, 'VERSION_CONFLICT', '版本已变化'))
        : undefined,
    );
    render(view(client));
    await ready();
    await fillSlot();
    await userEvent.setup().click(screen.getByRole('button', { name: '保存开放时段' }));
    await screen.findByText('资料已变化，未自动重试。请刷新后重新核对操作。');
    expect(posts(fetcher)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '保存开放时段' })).not.toBeInTheDocument();
    expect(sessionStorage.length).toBe(0);
  });
  it('存储不可用时阻止发送，避免丢失未知结果的原编号', async () => {
    const { client, fetcher } = setup();
    render(view(client));
    await ready();
    await fillSlot();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    await userEvent.setup().click(screen.getByRole('button', { name: '保存开放时段' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('本次没有发送操作');
    expect(posts(fetcher)).toHaveLength(0);
  });
  it('空列表展示恢复方向，不虚构预约或统计', async () => {
    const { client, fetcher } = setup((url) =>
      url.endsWith('/local-services')
        ? Promise.resolve(ok({ ...workspace, listings: [] }))
        : url.endsWith('/bookings')
          ? Promise.resolve(ok({ items: [], limit: 200 }))
          : undefined,
    );
    render(view(client));
    await screen.findByText(/当前没有场地供给/);
    expect(screen.getByText('暂无场地预约。')).toBeVisible();
    expect(posts(fetcher)).toHaveLength(0);
  });
});
