import { it, vi, expect, afterEach } from 'vitest';
import { organizerAI } from './organizer-ai.js';
import { opening, recap } from './solo-live-copy.js';
vi.mock('./organizer-ai.js', () => ({ organizerAI: vi.fn() }));
const model = vi.mocked(organizerAI);
const game = {
  eventName: '石鼓镇第三届渔网杯',
  home: '九罡村委',
  away: '黄坡村委',
  courtName: '石鼓文化体育中心',
};
afterEach(() => {
  model.mockReset();
});

it('renders only validated editorial choices, keeps identifiers out of requests and replaces a repeated edition', async () => {
  model.mockResolvedValue({ choices: [1, 0, 0, 1], headline: 1, lead: 1, body: '虚构绝杀' });
  const script = await opening(game, '');
  expect(script.method).toBe('AI');
  expect(script.text).toContain('九罡村委对阵黄坡村委');
  expect(script.text).toContain(game.courtName);
  expect((await opening(game, script.text)).text).not.toEqual(script.text);
  const post = await recap(game, 72, 78);
  expect(post.method).toBe('AI');
  expect(post.title).toBe('黄坡村委以6分优势战胜九罡村委');
  expect(post.body).toContain('九罡村委 72 比 78 黄坡村委');
  expect(post.body).not.toContain('绝杀');
  for (const v of Object.values(game)) expect(JSON.stringify(model.mock.calls)).not.toContain(v);
});
it('rejects malformed replies, handles ties, and provides an offline alternative', async () => {
  model.mockResolvedValue({ choices: [null, 1, 900, '1'], headline: 3, lead: -1 });
  const copy = await opening(game, '');
  expect(copy.method).toBe('RULES');
  expect((await opening(game, copy.text)).text).not.toBe(copy.text);
  const draft = await recap(game, 55, 55);
  expect(draft.method).toBe('RULES');
  expect(draft.body).toContain('双方战平');
  model.mockResolvedValue(null);
  expect((await recap(game, 88, 72)).body).toContain('九罡村委以16分优势战胜黄坡村委');
});
