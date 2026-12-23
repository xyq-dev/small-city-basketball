import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { ApiError } from './errors.js';
import { parseProject } from './fan-media-projects.js';

const shot = { assetId: randomUUID(), startMs: 0, endMs: null, note: '' };
const draft = { id: randomUUID(), version: 0, name: ' 渔网杯 ', shots: [shot] };

test('projects retain order and repeated shots and permit empty drafts', () => {
  const shots = Array.from({ length: 100 }, (_, startMs) => ({
    ...shot,
    startMs,
    endMs: startMs + 1,
    note: '🏀'.repeat(80),
  }));
  expect(parseProject({ ...draft, shots })).toEqual({ ...draft, name: '渔网杯', shots });
  expect(parseProject({ ...draft, shots: [] })).toEqual({ ...draft, name: '渔网杯', shots: [] });
  expect(parseProject(draft).shots).toEqual([shot]);
});

test.each([
  { id: '' },
  { version: -1 },
  { version: 1.5 },
  { version: '1' },
  { version: 2147483647 },
  { name: '  ' },
  { name: '球'.repeat(61) },
  { shots: null },
  { shots: Array(101).fill(shot) },
  { orgId: randomUUID() },
  { userId: randomUUID() },
  { purpose: 'internal_edit' },
])('rejects invalid project or reserved fields %#', (patch) => {
  expect(() => parseProject({ ...draft, ...patch })).toThrow(ApiError);
});

test.each([
  { assetId: '' },
  { assetId: 'bad-id' },
  { startMs: -1 },
  { startMs: 0.1 },
  { startMs: 86400000 },
  { endMs: 0 },
  { endMs: 86400001 },
  { endMs: 0.1 },
  { endMs: 1, startMs: 1 },
  { endMs: 1, startMs: 2 },
  { note: '球'.repeat(81) },
  { note: '\u0000' },
  { note: '\ud800' },
  { note: null },
  { url: 'https://example.test' },
  { canDownloadForEditing: true },
])('rejects bad or untrusted shot fields %#', (patch) => {
  expect(() => parseProject({ ...draft, shots: [{ ...shot, ...patch }] })).toThrow(ApiError);
});
