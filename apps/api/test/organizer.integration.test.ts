import { openRegistration } from './p03-support.js';
import { beforeAll, afterAll, describe, test, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { call, data, error, eventInput, eventsPath } from './support.js';
import { court, frozen, publishPath, matchesPath } from './p04-support.js';
import type { Harness } from './p05b-support.js';
import {
  createScoringHarness,
  closeHarness,
  published,
  savePublishRules,
  enable,
  disable,
  publicSchedulePath,
  publicMatchPath,
  anonymous,
  confirmMatch,
  reopen,
} from './p05b-support.js';
import type {
  PublicScheduleMatchData,
  PublicMatchSnapshotData,
} from '@small-city-basketball/contracts';

describe('ORGWX01 authenticated workflows', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createScoringHarness();
  }, 90000);
  afterAll(async () => {
    if (h) await closeHarness(h);
  });
  const path = (event: string, org = h.owner.orgId) =>
    '/v1/orgs/' + org + '/events/' + event + '/organizer';
  const read = (uri: string, cookie = h.owner.cookie) => call(h.api, 'get', uri, { cookie });
  const post = (uri: string, body: object, cookie = h.owner.cookie) =>
    call(h.api, 'post', uri, { cookie, body });
  test('organizer profile belongs to its organization and event, never to the defaults', async () => {
    const organizer = {
      region: '高州市 · 石鼓镇',
      playersPerSide: 5,
      teamCount: 32,
      cover: 'court',
    };
    const created = data<any>(
      await post(
        eventsPath(h.owner.orgId),
        eventInput('渔网杯-' + randomUUID().slice(0, 8), { organizer, format: 'GROUP_KNOCKOUT' }),
      ),
      201,
    );
    expect(data<any>(await read(path(created.id))).organizer).toEqual(organizer);
    error(await read(path(created.id), h.otherOwner.cookie), 404);
    error(
      await post(
        eventsPath(h.owner.orgId),
        eventInput('退回', { organizer: { ...organizer, teamCount: 99 } }),
      ),
      422,
    );
  });
  test('groups and counts survive team preview and commit while remaining unapproved', async () => {
    const reg = await openRegistration(h.api, h.owner, '主办方本届');
    const url = path(reg.event.id);
    const view = data<any>(await read(url));
    expect(view.canImportTeams).toBe(true);
    const teamPath = url.replace(/organizer$/, 'team-import/');
    const table = {
      kind: 'teams',
      filename: '球队.csv',
      base64: Buffer.from(
        '队名,小组,球员人数\n黄坡-' +
          randomUUID().slice(0, 8) +
          ',A,12\n祥山-' +
          randomUUID().slice(0, 8) +
          ',B,9',
      ).toString('base64'),
    };
    const { rows } = data<any>(await post(url + '/parse', table));
    const p = data<any>(
      await post(teamPath + 'previews', {
        rows,
        clientRequestId: randomUUID(),
        expectedEventVersion: view.event.version,
      }),
      201,
    ).preview;
    data(
      await post(teamPath + 'commit', {
        clientRequestId: randomUUID(),
        expectedEventVersion: p.eventVersion,
        previewId: p.id,
        previewHash: p.previewHash,
      }),
    );
    const overview = data<any>(await read(url));
    expect(overview.teams).toMatchObject([
      { group: 'A', playerCount: 12, status: 'DRAFT' },
      { group: 'B', playerCount: 9, status: 'DRAFT' },
    ]);
    expect(overview.canImportSchedule).toBe(false);
  });
  test('group import checks the same venue conflicts, standings and publication rules as the original scheduler', async () => {
    const { event, freeze } = await frozen(h, h.owner, h.teams, { format: 'GROUP_KNOCKOUT' });
    const field = await court(h.api, h.owner);
    const url = path(event.id);
    const rules = await savePublishRules(h, event.id, {
      winPoints: 2,
      lossPoints: 1,
      drawPoints: 0,
      tiebreakers: ['SCORE_DIFFERENCE', 'POINTS_FOR'],
    });
    const names = freeze!.entries.map((x) => x.teamName);
    const rows = ['A', 'B'].map((group, i) => ({
      date: event.startDate,
      time: '18:00',
      court: field.name,
      home: names[i * 2],
      away: names[i * 2 + 1],
      group,
    }));
    const req = { rows, durationMinutes: 60, expectedEventVersion: rules.event.version };
    const first = data<any>(await post(url + '/preview', req));
    expect(first.conflicts).toMatchObject([{ index: 1, suggestion: { time: '19:00' } }]);
    error(await post(url + '/confirm', { ...req, hash: first.hash }), 422);
    rows[1]!.time = '19:00';
    const preview = data<any>(await post(url + '/preview', req));
    data(await post(url + '/confirm', { ...req, hash: preview.hash }));
    const plan = data<any>(await read(url));
    expect(plan).toMatchObject({ groupCount: 2, matchCount: 2, canPublish: true });
    data(
      await post(publishPath(h.owner.orgId, plan.revisionId), {
        expectedEventVersion: plan.event.version,
        expectedRevisionVersion: plan.revisionVersion,
      }),
    );
    expect(data<any>(await read(url))).toMatchObject({ published: true, canPublish: false });
    const games = data<any[]>(await read(matchesPath(h.owner.orgId, event.id)));
    expect(games.map((t) => [t.home.teamName, t.away.teamName])).toEqual([
      [names[0], names[1]],
      [names[2], names[3]],
    ]);
  });
  test('import previews are scoped; version and row binding survive concurrent commits; allocations publish in the original direction', async () => {
    const { freeze, event } = await frozen(h);
    const url = path(event.id);
    const field = await court(h.api, h.owner);
    const view = data<any>(await read(url));
    expect(view.canImportSchedule).toBe(true);
    error(await read(url, h.otherOwner.cookie), 404);
    error(await read(path(event.id, h.otherOwner.orgId), h.otherOwner.cookie), 404);
    const game = {
      home: freeze!.entries[1]!.teamName,
      away: freeze!.entries[0]!.teamName,
      court: field.name,
      date: event.startDate,
      time: '19:30',
      group: '',
    };
    const table = {
      filename: 'schedule.csv',
      kind: 'schedule',
      base64: Buffer.from(
        '日期,时间,场地,主队,客队\n' +
          [game.date, game.time, game.court, game.home, game.away].join(','),
      ).toString('base64'),
    };
    error(await post(url + '/parse', table, h.otherOwner.cookie), 404);
    const { rows } = data<any>(await post(url + '/parse', table));
    expect(rows).toEqual([game]);
    const request = { rows, durationMinutes: 60 };
    const { hash, conflicts } = data<any>(await post(url + '/preview', request));
    expect(conflicts).toHaveLength(0);
    expect(data<any>(await read(url)).revisionId).toBeNull();
    const write = { ...request, hash, expectedEventVersion: event.version };
    error(await post(url + '/confirm', { ...write, rows: [{ ...game, time: '20:30' }] }), 409);
    const answers = await Promise.all([
      post(url + '/confirm', write),
      post(url + '/confirm', write),
    ]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    const draft = data<any>(await read(url));
    expect(draft.published).toBe(false);
    data(
      await post(publishPath(h.owner.orgId, draft.revisionId), {
        expectedEventVersion: draft.event.version,
        expectedRevisionVersion: draft.revisionVersion,
      }),
    );
    const [actual] = data<any[]>(await read(matchesPath(h.owner.orgId, event.id)));
    expect(actual.home.teamName).toBe(game.home);
    expect(actual.away.teamName).toBe(game.away);
    expect(Date.parse(actual.startsAt)).toBe(Date.parse(game.date + 'T19:30:00+08:00'));
  });
  test('confirmation automatically drafts private PNG + recap; scoped review, concurrent edits, withdrawal and reopening', async () => {
    const fixture = await published(h, h.teams.slice(0, 2));
    const id = fixture.event.event.id;
    await savePublishRules(h, id);
    const key = (await enable(h, id)).publication!.publicEventId;
    const [game] = data<PublicScheduleMatchData[]>(await anonymous(h, publicSchedulePath(key)));
    const publicPath = publicMatchPath(key, game!.publicMatchId);
    const poster = () => anonymous(h, publicPath + '/report-poster');
    const audience = async () => data<PublicMatchSnapshotData>(await anonymous(h, publicPath));
    const mid = fixture.matches[0]!.id;
    const url = path(id) + '/reports/' + mid;
    error(await read(url), 409);
    await confirmMatch(h, fixture, 0, 6, 3);
    expect(
      (
        await h.api.pool.query(
          'select count(*)::int as count from match_reports where match_id=$1',
          [mid],
        )
      ).rows[0].count,
    ).toBe(1);
    expect((await audience()).report).toBeUndefined();
    error(await poster(), 404);
    error(await read(url, h.otherOwner.cookie), 404);
    const other = await frozen(h);
    error(await read(path(other.event.id) + '/reports/' + mid), 404);
    const draft = data<any>(await read(url));
    expect(draft.body).toContain('6 比 3');
    expect(Buffer.from(draft.posterBase64, 'base64').subarray(1, 4).toString()).toBe('PNG');
    const args = { confirmationId: draft.confirmationId, expectedVersion: 1, action: 'PUBLISH' };
    error(await post(url, args), 422);
    const edit = { ...args, action: 'SAVE', title: '小组赛战报', body: '末节战罢。' };
    data(await post(url, edit));
    error(await post(url, { ...args, reviewed: true }), 409);
    const release = { ...args, expectedVersion: 2, reviewed: true };
    const both = await Promise.all([post(url, release), post(url, release)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await audience()).report).toEqual({ title: edit.title, body: edit.body, version: 3 });
    expect(data<any>(await poster())).toMatchObject({
      reportVersion: 3,
      posterBase64: draft.posterBase64,
    });
    data(await post(url, { ...args, expectedVersion: 3, action: 'UNPUBLISH' }));
    expect((await audience()).report).toBeUndefined();
    error(await poster(), 404);
    data(await post(url, { ...release, expectedVersion: 4 }));
    await reopen(h, mid);
    expect((await audience()).report).toBeUndefined();
    error(await poster(), 404);
    error(await read(url), 409);
    await disable(h, id);
    error(await anonymous(h, publicPath), 404);
  }, 30000);
});
