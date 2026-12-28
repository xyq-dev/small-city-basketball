import { inflateSync } from 'node:zlib';
import { trtc } from 'tencentcloud-sdk-nodejs-trtc';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TrtcProvider } from './trtc-provider.js';

const sdk = trtc.v20190722.Client.prototype;
const config = {
  sdkAppId: 1234567,
  sdkSecret: 'synthetic-only',
  secretId: 'test-identity',
  secretKey: 'test-secret',
  region: 'ap-guangzhou',
};
const mix = {
  room: 'court_35',
  video: 'cam_04',
  audio: 'cam_01',
  agent: 'mixer_35',
  score: '黄坡村 28 : 26 石鼓村',
  ad: '测试广告',
};
const url = 'rtmp://css.example.test/live/game?txSecret=synthetic';
const ack = { RequestId: 'receipt-1', TaskId: '-example+id..' };

// Read only our own synthetic tickets to check the room, scope and TTL encoded by the Tencent SDK.
function claims(ticket: string) {
  const encoded = ticket.replaceAll('*', '+').replaceAll('-', '/').replaceAll('_', '=');
  return JSON.parse(inflateSync(Buffer.from(encoded, 'base64')).toString('utf8'));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('TRTC server credentials and cloud mixer', () => {
  it.each([
    ['watch', 43],
    ['camera', 19],
    ['main', 23],
  ] as const)('issues a room-scoped %s ticket', (role, bits) => {
    vi.useFakeTimers().setSystemTime(1800000000000);
    const provider = new TrtcProvider(config);
    expect(JSON.stringify(provider)).toBe('{}');
    const ticket = provider.ticket(mix.room, 'subject', role, 120);
    expect(ticket.expiresAt).toBe(new Date(1800000120000).toISOString());
    expect(claims(ticket.userSig)).toMatchObject({
      'TLS.identifier': 'subject',
      'TLS.sdkappid': config.sdkAppId,
      'TLS.expire': 120,
    });
    const scoped = claims(ticket.privateMapKey);
    const buffer = Buffer.from(scoped['TLS.userbuf'], 'base64');
    expect(buffer[0]).toBe(1);
    const offset = 3 + buffer.readUInt16BE(1);
    expect(buffer.toString('utf8', 3, offset)).toBe('subject');
    expect(buffer.readUInt32BE(offset)).toBe(config.sdkAppId);
    expect(buffer.readUInt32BE(offset + 8)).toBe(1800000120);
    expect(buffer.readUInt32BE(offset + 12)).toBe(bits);
    expect(buffer.toString('utf8', offset + 22)).toBe(mix.room);
  });

  it('rejects lossy room IDs and invalid lifetimes, sources and output protocols before dispatch', async () => {
    const provider = new TrtcProvider(config);
    const start = vi.spyOn(sdk, 'StartPublishCdnStream').mockResolvedValue(ack);
    expect(() => new TrtcProvider({ ...config, sdkAppId: -1 })).toThrow('TRTC_CONFIG_INVALID');
    expect(() => new TrtcProvider({ ...config, sdkSecret: '' })).toThrow('TRTC_CONFIG_INVALID');
    expect(() => provider.ticket('球场', 'phone', 'camera', 300)).toThrow('TRTC_ID_INVALID');
    expect(() => provider.ticket(mix.room, 'phone', 'camera', 0)).toThrow('TRTC_TICKET_INVALID');
    await expect(provider.start({ ...mix, audio: undefined }, url)).rejects.toThrow(
      'TRTC_MIX_INVALID',
    );
    await expect(provider.start(mix, url.replace('rtmp:', 'rtmps:'))).rejects.toThrow(
      'TRTC_PUSH_PROTOCOL',
    );
    expect(start).not.toHaveBeenCalled();
  });

  it('mixes a single selected camera, isolated main audio, score and ad into one CSS task', async () => {
    const provider = new TrtcProvider(config);
    const start = vi.spyOn(sdk, 'StartPublishCdnStream').mockResolvedValue(ack);
    const update = vi.spyOn(sdk, 'UpdatePublishCdnStream').mockResolvedValue(ack);
    const stop = vi.spyOn(sdk, 'StopPublishCdnStream').mockResolvedValue(ack);
    const id = await provider.start(mix, url);
    expect(id).toBe(ack.TaskId);
    const request = start.mock.calls[0]![0];
    const audio = {
      SubscribeAudioList: [{ UserInfo: { RoomId: mix.room, RoomIdType: 1, UserId: 'cam_01' } }],
      UnSubscribeAudioList: [],
    };
    expect(request).toMatchObject({
      SdkAppId: config.sdkAppId,
      RoomId: mix.room,
      RoomIdType: 1,
      WithTranscoding: 1,
      AgentParams: { UserId: mix.agent, MaxIdleTime: 30 },
      AudioParams: audio,
      VideoParams: {
        VideoEncode: { Width: 1920, Height: 1080, Fps: 30 },
        LayoutParams: {
          MixLayoutMode: 4,
          MixLayoutList: [
            {
              UserMediaStream: { UserInfo: { UserId: 'cam_04' } },
              ImageWidth: 1920,
              ImageHeight: 1080,
            },
          ],
        },
        WaterMarkList: [
          { WaterMarkText: { Text: mix.score } },
          { WaterMarkText: { Text: mix.ad } },
        ],
      },
      PublishCdnParams: [{ PublishCdnUrl: url, IsTencentCdn: 1 }],
    });
    expect(claims(request.AgentParams.UserSig!)['TLS.identifier']).toBe(mix.agent);
    for (const seq of [1, 2, 3, 4])
      await provider.update(id, seq, { ...mix, video: 'cam_0' + seq, score: '', ad: '' });
    expect(update.mock.calls).toHaveLength(4);
    for (const [index, [command]] of update.mock.calls.entries()) {
      expect(command).toMatchObject({
        TaskId: id,
        SequenceNumber: index + 1,
        AudioParams: audio,
        VideoParams: {
          WaterMarkList: [],
          LayoutParams: {
            MixLayoutList: [{ UserMediaStream: { UserInfo: { UserId: 'cam_0' + (index + 1) } } }],
          },
        },
      });
      expect(command).not.toHaveProperty('PublishCdnParams');
      expect(command.AudioParams).not.toHaveProperty('AudioEncode');
    }
    await provider.stop(id);
    expect(stop).toHaveBeenCalledWith({ SdkAppId: config.sdkAppId, TaskId: id });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('fails closed on lost, unrelated, or incomplete receipts and never echoes signed URLs', async () => {
    const provider = new TrtcProvider(config);
    const start = vi
      .spyOn(sdk, 'StartPublishCdnStream')
      .mockRejectedValueOnce(new Error(url, { cause: config.secretKey }))
      .mockResolvedValueOnce({ RequestId: 'request' });
    vi.spyOn(sdk, 'UpdatePublishCdnStream').mockResolvedValue({ ...ack, TaskId: 'unrelated' });
    vi.spyOn(sdk, 'StopPublishCdnStream').mockResolvedValue({ TaskId: ack.TaskId });
    await expect(provider.start(mix, url)).rejects.toEqual(Error('TRTC_REQUEST_UNCERTAIN'));
    expect(start).toHaveBeenCalledTimes(1);
    await expect(provider.start(mix, url)).rejects.toThrow('TRTC_RECEIPT_UNKNOWN');
    await expect(provider.update(ack.TaskId, 1, mix)).rejects.toThrow('TRTC_RECEIPT_UNKNOWN');
    await expect(provider.stop(ack.TaskId)).rejects.toThrow('TRTC_REQUEST_UNCERTAIN');
  });

  it('bounds SDK stalls without automatically repeating a billable start', async () => {
    vi.useFakeTimers();
    const provider = new TrtcProvider(config);
    const start = vi
      .spyOn(sdk, 'StartPublishCdnStream')
      .mockImplementation(() => new Promise(() => {}));
    const check = expect(provider.start(mix, url)).rejects.toThrow('TRTC_REQUEST_UNCERTAIN');
    await vi.advanceTimersByTimeAsync(7001);
    await check;
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('evicts only the intended user, accepting explicit absence but never generic failure', async () => {
    const provider = new TrtcProvider(config);
    const kick = vi
      .spyOn(sdk, 'RemoveUserByStrRoomId')
      .mockResolvedValueOnce({ RequestId: ack.RequestId })
      .mockRejectedValueOnce({ code: 'FailedOperation.UserNotExist' })
      .mockRejectedValueOnce({ code: 'FailedOperation.RoomNotExist' })
      .mockRejectedValueOnce({ code: 'AuthFailure', message: config.secretKey });
    for (let i = 0; i < 3; i++) await provider.kick(mix.room, mix.video);
    expect(kick).toHaveBeenCalledWith({
      SdkAppId: config.sdkAppId,
      RoomId: mix.room,
      UserIds: [mix.video],
    });
    await expect(provider.kick(mix.room, mix.video)).rejects.toThrow('TRTC_REQUEST_UNCERTAIN');
    vi.spyOn(sdk, 'StopPublishCdnStream')
      .mockRejectedValueOnce({ code: 'FailedOperation.TaskFinished' })
      .mockRejectedValueOnce({ code: 'ResourceNotFound' });
    await provider.stop(ack.TaskId);
    await expect(provider.stop(ack.TaskId)).rejects.toThrow('TRTC_REQUEST_UNCERTAIN');
  });
});
