import type {
  CloudAction,
  CloudCameraCommand,
  CloudSlot,
} from '../../../packages/contracts/cloud-director.js';
import { invalid, objectInput, resourceId } from './validation.js';

function slot(raw: unknown): CloudSlot {
  if (raw !== 1 && raw !== 2 && raw !== 3 && raw !== 4) invalid('请选择 01 至 04 号机位');
  return raw;
}
function version(raw: unknown) {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 1)
    invalid('请刷新导播台后重试');
  return raw;
}
export function parseDesk(raw: unknown): CloudAction {
  const { type } = objectInput(raw, [
    'type',
    'slot',
    'peerId',
    'version',
    'ad',
    'score',
    'confirm',
  ]);
  const read = (...keys: string[]) => objectInput(raw, ['type', ...keys]);
  switch (type) {
    case 'POLL':
    case 'WATCH':
      read();
      return { type };
    case 'INVITE':
    case 'REVOKE':
      return { type, slot: slot(read('slot').slot) };
    case 'APPROVE':
    case 'REJECT':
    case 'REMOVE': {
      const { peerId } = read('peerId');
      if (typeof peerId !== 'string') invalid('请先选择要核对的手机');
      return { type, peerId: resourceId(peerId) };
    }
    case 'CUT': {
      const b = read('version', 'slot');
      return { type, slot: slot(b.slot), version: version(b.version) };
    }
    case 'LAYERS': {
      const b = read('version', 'ad', 'score');
      if (typeof b.ad !== 'boolean' || typeof b.score !== 'boolean') invalid('请核对云端图层');
      return { type, ad: b.ad, score: b.score, version: version(b.version) };
    }
    case 'START':
    case 'STOP': {
      const b = read('version', 'confirm');
      if (b.confirm !== true) invalid('请确认本次测试推流操作');
      return { type, confirm: true, version: version(b.version) };
    }
    default:
      invalid('未知云导播操作');
  }
}
export function parseHandset(raw: unknown): CloudCameraCommand {
  const { token, type, audio, publishing } = objectInput(raw, [
    'type',
    'token',
    'audio',
    'publishing',
  ]);
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{43}$/.test(token)) invalid('机位凭证无效');
  if (type === 'POLL' && typeof publishing === 'boolean' && audio === undefined)
    return { type, token, publishing };
  if (type === 'PUBLISH' && typeof audio === 'boolean' && publishing === undefined)
    return { type, token, audio };
  objectInput(raw, ['type', 'token']);
  if (
    type === 'INSPECT' ||
    type === 'JOIN' ||
    type === 'POLL' ||
    type === 'LEAVE' ||
    type === 'TICKET'
  )
    return { type, token };
  invalid('未知机位操作');
}
