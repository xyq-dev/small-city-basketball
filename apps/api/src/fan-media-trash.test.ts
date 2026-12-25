import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { ApiError } from './errors.js';
import { parseTrash } from './fan-media-trash.js';

const id = randomUUID();
const batch = { action: 'trash', ids: [id], reason: ' 重复投稿 ' };

test('only the explicit irreversible command accepts a permanent deletion confirmation', () => {
  expect(parseTrash(batch)).toEqual({ ...batch, reason: '重复投稿' });
  expect(parseTrash({ action: 'restore', ids: [id] }).action).toBe('restore');
  expect(
    parseTrash({
      action: 'purge',
      ids: [id],
      confirm: '永久删除',
      trashedAt: new Date().toISOString(),
    }).action,
  ).toBe('purge');
});

test.each([
  { action: 'purge' },
  { action: 'purge', confirm: true },
  { action: 'purge', confirm: '永久删除' },
  { action: 'purge', confirm: '永久删除', trashedAt: 'invalid' },
  {
    action: 'purge',
    confirm: '永久删除',
    trashedAt: new Date().toISOString(),
    ids: [id, randomUUID()],
  },
  { action: 'remove' },
  { ids: [] },
  { ids: [id, id.toUpperCase()] },
  { ids: Array.from({ length: 101 }, () => randomUUID()) },
  { ids: ['wrong'] },
  { reason: ' ' },
  { reason: 'x'.repeat(201) },
  { reason: '\udc00' },
  { trashedAt: '2020-01-01' },
  { purgeRequested: true },
  { orgId: randomUUID() },
  { cosKey: 'direct/bad' },
])('rejects invalid, forged or duplicate deletion request %#', (patch) => {
  const input = 'action' in patch && patch.action === 'purge' ? { ids: [id] } : batch;
  expect(() => parseTrash({ ...input, ...patch })).toThrow(ApiError);
});
