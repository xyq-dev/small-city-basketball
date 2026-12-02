import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import { createYuwangApi } from './yuwang';
import { booking, court, detail, ok, workspace } from '../yuwang/test-fixtures';

function setup(data: unknown) {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => ok(data));
  return { api: createYuwangApi(createApiClient({ fetcher }), 'org-a'), fetcher };
}
describe('渔网杯场馆工作台使用 SCB 同源组织接口', () => {
  it('只选择场地，不把其它同城供给放入场馆工作台', async () => {
    const { api, fetcher } = setup(workspace);
    expect(await api.courts()).toEqual([court]);
    expect(fetcher.mock.calls[0]?.[0]).toBe('/v1/orgs/org-a/local-services');
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      credentials: 'same-origin',
      cache: 'no-store',
    });
  });
  it('详情和机构预约读取各自授权路径', async () => {
    const { api, fetcher } = setup(detail);
    expect(await api.detail(court.id)).toEqual(detail);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      '/v1/orgs/org-a/local-services/listings/court-listing-a',
    );
    fetcher.mockResolvedValueOnce(ok({ items: [booking], limit: 200 }));
    expect(await api.bookings()).toEqual({ items: [booking], limit: 200 });
    expect(fetcher.mock.calls[1]?.[0]).toBe('/v1/orgs/org-a/local-services/bookings');
  });
  it('拒绝外机构详情、损坏时段及不能确认的支付状态，不降级演示', async () => {
    const { api, fetcher } = setup({ ...detail, listing: { ...court, id: 'other-listing' } });
    await expect(api.detail(court.id)).rejects.toMatchObject({ apiCode: 'INVALID_RESPONSE' });
    fetcher.mockResolvedValueOnce(
      ok({ ...detail, slots: [{ ...detail.slots[0], listingId: 'other-listing' }] }),
    );
    await expect(api.detail(court.id)).rejects.toMatchObject({ apiCode: 'INVALID_RESPONSE' });
    fetcher.mockResolvedValueOnce(
      ok({ items: [{ ...booking, paymentStatus: 'PAID' }], limit: 200 }),
    );
    await expect(api.bookings()).rejects.toMatchObject({ apiCode: 'INVALID_RESPONSE' });
  });
  it('时段 POST 保留命令编号与版本，回执核对不再次写入', async () => {
    const { api, fetcher } = setup({
      resourceType: 'LISTING',
      resourceId: court.id,
      slotId: 'slot-new',
      version: 3,
    });
    const command = {
      kind: 'OPEN' as const,
      listingId: court.id,
      input: {
        commandId: '892e28d6-b28f-4bfc-b35c-03011416d817',
        expectedVersion: 3,
        startsAt: '2099-05-10T11:00:00.000Z',
        endsAt: '2099-05-10T13:00:00.000Z',
      },
    };
    await api.write(command);
    await api.receipt(command);
    expect(fetcher.mock.calls[0]?.[0]).toBe('/v1/local-services/listings/court-listing-a/slots');
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: JSON.stringify(command.input),
    });
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      `/v1/local-services/receipts/${command.input.commandId}`,
    );
    expect(fetcher.mock.calls[1]?.[1]?.method).toBeUndefined();
  });
  it('禁止路径注入，且关闭时段必须核对相同 slot 回执', async () => {
    const { api, fetcher } = setup({
      resourceType: 'LISTING',
      resourceId: court.id,
      slotId: 'wrong-slot',
      version: 3,
    });
    expect(() => createYuwangApi(createApiClient(), '../org-b')).toThrow();
    await expect(api.detail('../x')).rejects.toMatchObject({ apiCode: 'INVALID_RESOURCE_ID' });
    expect(fetcher).not.toHaveBeenCalled();
    await expect(
      api.write({
        kind: 'CLOSE',
        listingId: court.id,
        slotId: 'slot-a',
        input: {
          commandId: '892e28d6-b28f-4bfc-b35c-03011416d817',
          expectedVersion: 2,
          reason: '临时维护安排',
        },
      }),
    ).rejects.toMatchObject({ apiCode: 'INVALID_RESPONSE' });
  });
});
