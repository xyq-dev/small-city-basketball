// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { clearRecovery, readRecovery, recoveryKey, saveRecovery, validRecovery } from './recovery';
const command = {
  kind: 'OPEN' as const,
  listingId: 'listing-a',
  input: {
    commandId: '892e28d6-b28f-4bfc-b35c-03011416d817',
    expectedVersion: 2,
    startsAt: '2099-05-10T11:00:00.000Z',
    endsAt: '2099-05-10T13:00:00.000Z',
  },
};
beforeEach(() => sessionStorage.clear());
describe('按身份和机构保留时段操作凭据', () => {
  it('刷新可读取原命令，另一身份和机构不可读，完成后清除', () => {
    const key = recoveryKey('user-a', 'org-a');
    saveRecovery(key, command);
    expect(readRecovery(key).command).toEqual(command);
    expect(readRecovery(recoveryKey('user-b', 'org-a'))).toEqual({});
    expect(readRecovery(recoveryKey('user-a', 'org-b'))).toEqual({});
    clearRecovery(key);
    expect(readRecovery(key)).toEqual({});
  });
  it('损坏存储明确阻断，不删除原内容或默认为可重新写入', () => {
    const key = recoveryKey('user-a', 'org-a');
    sessionStorage.setItem(key, 'invalid');
    expect(readRecovery(key).error).toBeTruthy();
    expect(sessionStorage.getItem(key)).toBe('invalid');
  });
  it('不保留任意关闭说明、预约个人资料、路径注入或空编号', () => {
    expect(validRecovery({ ...command, listingId: '../other' })).toBe(false);
    expect(validRecovery({ ...command, input: { ...command.input, commandId: '' } })).toBe(false);
    expect(validRecovery({ ...command, userEmail: 'private@example.test' })).toBe(false);
    expect(
      validRecovery({
        kind: 'CLOSE',
        listingId: 'listing-a',
        slotId: 'slot-a',
        input: {
          commandId: command.input.commandId,
          expectedVersion: 2,
          reason: '某人的私人联系方式',
        },
      }),
    ).toBe(false);
    expect(
      validRecovery({
        kind: 'CLOSE',
        listingId: 'listing-a',
        slotId: 'slot-a',
        input: { commandId: command.input.commandId, expectedVersion: 2, reason: '临时维护安排' },
      }),
    ).toBe(true);
  });
});
