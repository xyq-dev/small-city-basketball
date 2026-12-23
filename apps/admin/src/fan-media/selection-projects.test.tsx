// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { createApiClient } from '../api/client';
import { ProjectTray } from './SelectionProject';
import { initialFilters, matches, type Asset } from './workbench';
import {
  moveShot,
  newProject,
  selectionCSV,
  timecode,
  useProjects,
  type ProjectSession,
  type ProjectState,
} from './selection-projects';

const item: Asset = {
  id: 'a',
  filename: '=basketball.mp4',
  caption: '突破,"投篮"',
  status: 'pending_review',
  kind: 'video',
  width: 1920,
  height: 1080,
  uploadedAt: null,
  durationMs: 7200,
  contributorName: '甲',
  creditName: '',
  source: 'DIRECT',
  eventId: null,
  assignedEventId: null,
  commercial: null,
  promo: null,
  canReview: true,
  reviewNote: '',
  promoUse: { ok: false, reason: '' },
  commercialUse: { ok: false, reason: '' },
  byteLength: 4000,
  contentType: 'video/mp4',
  canDownloadForEditing: true,
  homeTeamName: '黄坡队',
  category: 'drive',
};
const clip = { assetId: 'a', startMs: 250, endMs: 1400, note: '\t@进球\r\n' };
const second = { ...clip, startMs: 2000, endMs: null, note: '' };
const saved = { ...newProject('开幕短片', [clip, second]), version: 3 };
const missing = { ...second, assetId: '', startMs: 0 };
const later = { ...missing, assetId: 'b' };
const map = new Map([['a', item]]);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('finds teams, categories and private shot notes, never interpreting a missing field as a team', () => {
  expect(matches(item, { ...initialFilters, team: '黄坡队', category: 'drive' })).toBe(true);
  expect(matches(item, { ...initialFilters, team: '其他队' })).toBe(false);
  for (const search of ['黄坡', '突破', '进球'])
    expect(matches(item, { ...initialFilters, search }, undefined, clip.note)).toBe(true);
});
it('reorders cuts without mutating the source and preserves ranges, safe CSV cells and repeated originals', () => {
  const sorted = moveShot(saved.shots, 1, 0);
  expect(sorted).toEqual([second, clip]);
  expect(moveShot(sorted, -1, 2)).toBe(sorted);
  expect(saved.shots).toEqual([clip, second]);
  const csv = selectionCSV(sorted, map);
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.split('\r\n')).toHaveLength(3);
  expect(csv).toContain('"突破,""投篮"""');
  expect(csv).toContain("'=basketball.mp4");
  expect(csv).toContain("' @进球");
  expect(csv).toContain('00:00:00.250');
  expect(csv).toContain('片尾');
  expect(timecode(3723004)).toBe('01:02:03.004');
  expect(() => selectionCSV([missing], map)).toThrow();
  expect(() =>
    selectionCSV([clip], new Map([['a', { ...item, peopleClearance: 'blocked' }]])),
  ).toThrow();
});
it('keeps a stale edit in the workspace across navigation without overwriting the newer version', async () => {
  const session: ProjectSession = {};
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
    if (init?.method === 'POST')
      return Response.json({ error: { code: 'VERSION_CONFLICT' } }, { status: 409 });
    return Response.json({
      meta: { requestId: 'test' },
      data: { projects: [{ ...saved, version: 4 }] },
    });
  });
  const client = createApiClient({ fetcher });
  const load = (scope: ProjectSession) =>
    renderHook(() => useProjects(client, '/v1/orgs/org/fan-media', 'owner', scope));
  const submit = load(session);
  await waitFor(() => expect(submit.result.current.ready).toBe(true));
  await act(async () => {
    await submit.result.current.save(saved);
  });
  expect(submit.result.current.conflict).toBe(true);
  submit.unmount();
  const restored = load(session);
  await waitFor(() => expect(restored.result.current.conflict).toBe(true));
  expect(restored.result.current.project).toEqual(saved);
  const another = load({});
  await waitFor(() => expect(another.result.current.ready).toBe(true));
  expect(another.result.current.draft).toBeUndefined();
  act(() => restored.result.current.reload());
  await waitFor(() => expect(restored.result.current.ready).toBe(true));
  expect(restored.result.current.project?.version).toBe(4);
  expect(session.draft).toBeUndefined();
});
it('a failed GET after returning to a route does not erase the outstanding edit on retry', async () => {
  const session: ProjectSession = { draft: saved };
  let reads = 0;
  const client = createApiClient({
    fetcher: async (_url, init) => {
      expect(new Headers(init?.headers).get('x-project-user')).toBe('owner');
      if (!reads++) throw new Error('offline');
      return Response.json({ meta: { requestId: 'test' }, data: { projects: [saved] } });
    },
  });
  const page = renderHook(() => useProjects(client, '/v1/orgs/org/fan-media', 'owner', session));
  await waitFor(() => expect(page.result.current.problem).toContain('读取失败'));
  act(() => page.result.current.reload());
  await waitFor(() => expect(page.result.current.draft).toEqual(saved));
  expect(page.result.current.problem).toContain('尚未保存');
});
it('waits for a pending write across routes, then retries the uncommitted edit', async () => {
  const session: ProjectSession = {};
  let release!: () => void;
  const slow = new Promise<void>((done) => {
    release = done;
  });
  let tries = 0;
  const client = createApiClient({
    fetcher: async (_url, init) => {
      if (init?.method !== 'POST')
        return Response.json({ meta: { requestId: 'test' }, data: { projects: [saved] } });
      if (!tries++) {
        await slow;
        throw new Error('network');
      }
      return Response.json({ meta: { requestId: 'test' }, data: { ...saved, version: 4 } });
    },
  });
  const load = () =>
    renderHook(() => useProjects(client, '/v1/orgs/org/fan-media', 'owner', session));
  const first = load();
  await waitFor(() => expect(first.result.current.ready).toBe(true));
  act(() => {
    void first.result.current.save(saved);
  });
  first.unmount();
  const back = load();
  expect(back.result.current.busy).toBe(true);
  await act(async () => {
    release();
    await session.pending;
  });
  await waitFor(() => expect(back.result.current.draft).toEqual(saved));
  expect(back.result.current.conflict).toBe(false);
  await act(async () => {
    await back.result.current.save(back.result.current.draft!);
  });
  expect(back.result.current.project?.version).toBe(4);
  expect(session.draft).toBeUndefined();
});
function mount(shots: typeof saved.shots, more?: () => void) {
  const save = vi.fn(),
    download = vi.fn();
  const state: ProjectState = {
    projects: [saved],
    project: { ...saved, shots },
    busy: false,
    draft: undefined,
    ready: true,
    problem: '',
    conflict: false,
    choose: vi.fn(),
    save,
    reload: vi.fn(),
  };
  render(
    <ProjectTray
      state={state}
      root="/v1/orgs/org/fan-media"
      editing
      assets={map}
      open={vi.fn()}
      loading={false}
      more={more}
      download={download}
    />,
  );
  return { save, download };
}
it('does not offer a partial download for unloaded assets and only clears confirmed revoked placeholders', () => {
  const more = vi.fn();
  const { save } = mount([missing, later, missing, clip], more);
  expect(screen.getByRole('button', { name: '下载清单原片' })).toBeDisabled();
  fireEvent.click(screen.getByText('加载更多素材'));
  expect(more).toHaveBeenCalledOnce();
  const clear = screen.getByText(/移除失效镜头/);
  vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(clear);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(clear);
  expect(save).toHaveBeenCalledWith({ ...saved, shots: [later, clip] });
});
it('shows skipped shots and only sends one available original per id', () => {
  const { download } = mount([clip, second, missing]);
  expect(screen.getByText(/跳过 1 个不可用镜头/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '下载清单原片' }));
  expect(download).toHaveBeenCalledWith([item]);
  expect(screen.getByText('导出剪辑单')).toBeDisabled();
});
