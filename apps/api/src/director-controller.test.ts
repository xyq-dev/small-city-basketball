import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiExceptionFilter, notFound, unauthenticated } from './errors.js';
import { DirectorController } from './director-controller.js';
import { SCB_STREAMING_SERVICE } from './streaming-controller.js';

const cookie = 'scb.sid=' + 'a'.repeat(43);
const other = 'scb.sid=' + 'b'.repeat(43);
const directorId = randomUUID(),
  org = randomUUID(),
  match = randomUUID();
const info = {
  match: {
    id: match,
    eventId: randomUUID(),
    status: 'LIVE',
    eventName: '本场赛事',
    homeTeamName: '甲',
    awayTeamName: '乙',
    courtName: '主场地',
    startsAt: '2030-01-01T00:00:00Z',
  },
  capabilities: { canManage: false, canExecute: true, providerReady: false, blockers: [] },
};
const workspace = vi.fn(async (c: string, o: string, m: string, requireOpenEvent: boolean) => {
  if (c !== cookie && c !== other) throw unauthenticated();
  if (o !== org || m !== match || !requireOpenEvent) throw notFound();
  return info;
});

@Module({
  controllers: [DirectorController],
  providers: [{ provide: SCB_STREAMING_SERVICE, useValue: { workspace } }],
})
class DirectorTestModule {}
let app: INestApplication;
const post = (
  body: object,
  path = '/v1/orgs/' + org + '/matches/' + match + '/director',
  sid = cookie,
) =>
  request(app.getHttpServer())
    .post(path)
    .set('Cookie', sid)
    .send({ directorId, ...body });
const camera = (body: object) =>
  request(app.getHttpServer()).post('/v1/director/camera').send(body);
beforeAll(async () => {
  app = await NestFactory.create(DirectorTestModule, { logger: false });
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.init();
});
afterEach(async () => {
  await post({ type: 'CLOSE' }).expect(200);
  workspace.mockClear();
});
afterAll(async () => {
  await app.close();
});

describe('director HTTP boundary', () => {
  it('authenticates each poll, checks event permissions, and binds the exclusive lease to the cookie and tab', async () => {
    await post({ type: 'POLL' }, undefined, '').expect(401);
    await post({ type: 'POLL', userId: 'forged' }).expect(422);
    expect(workspace).not.toHaveBeenCalled();
    await post(
      { type: 'POLL' },
      '/v1/orgs/' + randomUUID() + '/matches/' + match + '/director',
    ).expect(404);
    await post({ type: 'POLL' }).expect(200);
    await post({ type: 'POLL', directorId: randomUUID() }).expect(409);
    await post({ type: 'CLOSE' }, undefined, other).expect(409);
    await post({ type: 'INVITE', slot: 2 }, undefined, other).expect(409);
    expect(workspace).toHaveBeenCalledTimes(5);
    expect(workspace).toHaveBeenLastCalledWith(other, org, match, true);
  });

  it('offers only limited match details to the camera and removes active invites on role loss', async () => {
    await post({ type: 'POLL' }).expect(200);
    const invitation = await post({ type: 'INVITE', slot: 3 }).expect(200);
    const token = invitation.body.data.invite.token;
    const response = await camera({ type: 'INSPECT', token }).expect(200);
    expect(response.body.data).toMatchObject({
      slot: 3,
      state: 'INVITED',
      match: { homeTeamName: '甲', awayTeamName: '乙' },
    });
    expect(response.body.data.match).not.toHaveProperty('eventId');
    expect(response.body.data).not.toHaveProperty('capabilities');
    expect(response.body.data).not.toHaveProperty('token');
    await request(app.getHttpServer())
      .post('/v1/director/camera')
      .set('Cookie', cookie)
      .send({ type: 'INSPECT' })
      .expect(422);
    workspace.mockResolvedValueOnce({
      ...info,
      capabilities: { ...info.capabilities, canExecute: false },
    });
    await post({ type: 'POLL' }).expect(403);
    await camera({ type: 'INSPECT', token }).expect(410);
  });

  it('accepts only one competing claim and closes the device when the match ends', async () => {
    await post({ type: 'POLL' }).expect(200);
    const invitation = await post({ type: 'INVITE', slot: 4 }).expect(200);
    const claim = {
      type: 'JOIN',
      token: invitation.body.data.invite.token,
      sdp: 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n',
    };
    const claims = await Promise.all([camera(claim), camera(claim)]);
    expect(claims.map((x) => x.status).sort()).toEqual([200, 410]);
    const token = claims.find((x) => x.status === 200)!.body.data.token;
    const director = await post({ type: 'POLL' }).expect(200);
    expect(director.body.data.peers).toHaveLength(1);
    expect(JSON.stringify(director.body)).not.toContain(token);
    workspace.mockResolvedValueOnce({ ...info, match: { ...info.match, status: 'FINAL' } });
    await post({ type: 'POLL' }).expect(409);
    await camera({ type: 'POLL', token }).expect(410);
  });
});
