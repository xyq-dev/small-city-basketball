import type { SlotWrite } from '../api/yuwang';

export const closeReasons = ['临时维护安排', '场地暂不可用', '运营安排调整'] as const;
const uuid = (v: unknown) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const resource = (v: unknown) =>
  typeof v === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v) &&
  !['constructor', 'prototype', '__proto__'].includes(v);
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const stamp = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
const keys = (v: Record<string, unknown>, allowed: string[]) =>
  Object.keys(v).length === allowed.length && Object.keys(v).every((k) => allowed.includes(k));
export function recoveryKey(recoveryScope: string, organizationId: string) {
  return `scb.yuwang-slot-command.v1:${JSON.stringify([recoveryScope, organizationId])}`;
}
export function validRecovery(v: unknown): v is SlotWrite {
  if (
    !record(v) ||
    !['OPEN', 'CLOSE'].includes(String(v.kind)) ||
    !resource(v.listingId) ||
    !record(v.input) ||
    !uuid(v.input.commandId) ||
    !Number.isSafeInteger(v.input.expectedVersion) ||
    Number(v.input.expectedVersion) < 1
  )
    return false;
  if (v.kind === 'OPEN')
    return (
      keys(v, ['kind', 'listingId', 'input']) &&
      keys(v.input, ['commandId', 'expectedVersion', 'startsAt', 'endsAt']) &&
      stamp(v.input.startsAt) &&
      stamp(v.input.endsAt) &&
      Date.parse(v.input.startsAt) < Date.parse(v.input.endsAt)
    );
  return (
    keys(v, ['kind', 'listingId', 'slotId', 'input']) &&
    resource(v.slotId) &&
    keys(v.input, ['commandId', 'expectedVersion', 'reason']) &&
    closeReasons.includes(v.input.reason as (typeof closeReasons)[number])
  );
}
export function readRecovery(key: string): { command?: SlotWrite; error?: string } {
  try {
    const raw = sessionStorage.getItem(key);
    if (raw === null) return {};
    if (raw.length > 4096) throw new Error();
    const command: unknown = JSON.parse(raw);
    if (!validRecovery(command)) throw new Error();
    return { command };
  } catch {
    return { error: '操作凭据无法读取，请保留当前页面并联系管理员核对，暂不发送新操作。' };
  }
}
export function saveRecovery(key: string, command: SlotWrite): void {
  if (!validRecovery(command)) throw new Error('操作凭据格式无效');
  const value = JSON.stringify(command);
  sessionStorage.setItem(key, value);
  if (sessionStorage.getItem(key) !== value) throw new Error('操作凭据无法保存');
}
export function clearRecovery(key: string): void {
  sessionStorage.removeItem(key);
}
