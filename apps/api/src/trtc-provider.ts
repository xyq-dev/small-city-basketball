import { trtc } from 'tencentcloud-sdk-nodejs-trtc';
import type {
  McuWaterMarkParams,
  UpdatePublishCdnStreamRequest,
} from 'tencentcloud-sdk-nodejs-trtc/tencentcloud/services/trtc/v20190722/trtc_models.js';
import tls from 'tls-sig-api-v2';
import type { CloudMix, CloudPort } from './cloud-port.js';
import type { TrtcTicket } from '../../../packages/contracts/cloud-director.js';

interface TrtcOptions {
  sdkAppId: number;
  sdkSecret: string;
  secretId: string;
  secretKey: string;
  region: string;
}

// Create/join this room, then send only camera video (+ audio for 01) or receive A/V.
// The dedicated TRTC application MUST have advanced room permission checks enabled.
const rights = { main: 1 | 2 | 4 | 16, camera: 1 | 2 | 16, watch: 1 | 2 | 8 | 32 };
const userId = /^[A-Za-z0-9_-]{1,32}$/;
const roomId = /^[A-Za-z0-9_-]{1,64}$/;
const width = 1920;
const height = 1080;

function userInfo(room: string, user: string) {
  // tls-sig-api-v2 serializes these strings byte by byte. Disallow lossy identifiers.
  if (
    typeof room !== 'string' ||
    typeof user !== 'string' ||
    !roomId.test(room) ||
    !userId.test(user)
  )
    throw Error('TRTC_ID_INVALID');
  return { RoomIdType: 1, RoomId: room, UserId: user };
}

function watermark(text: string, score: boolean): McuWaterMarkParams {
  const length = score ? 40 : 25;
  const size = score ? 40 : 32;
  const w = length * size + 48;
  return {
    WaterMarkType: 1,
    WaterMarkText: {
      Text: Array.from(text.trim()).slice(0, length).join(''),
      LocationX: score ? (width - w) / 2 : 48,
      LocationY: score ? height - 128 : 48,
      WaterMarkWidth: w,
      WaterMarkHeight: 72,
      Font: 'SourceHanSans',
      FontSize: size,
      FontColor: '0xFFFFFF',
      BackGroundColor: score ? '0x111F2F' : '0x182B40',
      ZOrder: 1,
    },
  };
}

function composition(mix: CloudMix) {
  // An empty audio allowlist mixes EVERY publisher. Keep a silent 01 explicitly selected.
  if (!mix.audio || mix.video === mix.agent || mix.audio === mix.agent)
    throw Error('TRTC_MIX_INVALID');
  const WaterMarkList: McuWaterMarkParams[] = [];
  if (mix.score.trim()) WaterMarkList.push(watermark(mix.score, true));
  if (mix.ad.trim()) WaterMarkList.push(watermark(mix.ad, false));
  return {
    WithTranscoding: 1,
    AudioParams: {
      SubscribeAudioList: [{ UserInfo: userInfo(mix.room, mix.audio) }],
      UnSubscribeAudioList: [],
    },
    VideoParams: {
      LayoutParams: {
        MixLayoutMode: 4,
        MixLayoutList: [
          {
            UserMediaStream: { UserInfo: userInfo(mix.room, mix.video), StreamType: 0 },
            LocationX: 0,
            LocationY: 0,
            ImageWidth: width,
            ImageHeight: height,
            RenderMode: 0,
            ZOrder: 0,
            EnableStreamSEI: 0,
          },
        ],
      },
      // Explicitly send [] when removing the last overlay from an existing task.
      WaterMarkList,
    },
  } satisfies Pick<
    UpdatePublishCdnStreamRequest,
    'WithTranscoding' | 'AudioParams' | 'VideoParams'
  >;
}

function receipt(result: { TaskId?: string; RequestId?: string }, expected?: string) {
  if (
    typeof result?.RequestId !== 'string' ||
    !result.RequestId.trim() ||
    typeof result.TaskId !== 'string' ||
    !result.TaskId.trim() ||
    (expected !== undefined && result.TaskId !== expected)
  )
    throw Error('TRTC_RECEIPT_UNKNOWN');
  return result.TaskId;
}

/** SDK errors and nested causes can contain the signed publish URL. No retry on an ambiguous result. */
async function send<T>(
  request: () => Promise<T>,
  alreadyDone: readonly string[] = [],
): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      request(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error()), 7000);
      }),
    ]);
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      typeof error.code === 'string' &&
      alreadyDone.includes(error.code)
    )
      return;
    throw Error('TRTC_REQUEST_UNCERTAIN');
  } finally {
    clearTimeout(timer);
  }
}

/** Server-only. A task receipt is not evidence of live CDN media. */
export class TrtcProvider implements CloudPort {
  readonly #sdkAppId: number;
  readonly #signer: tls.Api;
  readonly #client: InstanceType<typeof trtc.v20190722.Client>;

  constructor({ sdkAppId, sdkSecret, secretId, secretKey, region }: TrtcOptions) {
    if (
      !Number.isSafeInteger(sdkAppId) ||
      sdkAppId < 1 ||
      sdkAppId > 0xffffffff ||
      ![sdkSecret, secretId, secretKey, region].every((v) => typeof v === 'string' && v.trim())
    )
      throw Error('TRTC_CONFIG_INVALID');
    this.#sdkAppId = sdkAppId;
    this.#signer = new tls.Api(sdkAppId, sdkSecret);
    this.#client = new trtc.v20190722.Client({
      credential: { secretId, secretKey },
      region,
      profile: { httpProfile: { reqTimeout: 5 } },
    });
  }

  ticket(room: string, user: string, role: keyof typeof rights, seconds: number): TrtcTicket {
    userInfo(room, user);
    if (
      !Number.isSafeInteger(seconds) ||
      seconds < 1 ||
      seconds > 86400 ||
      !Object.hasOwn(rights, role)
    )
      throw Error('TRTC_TICKET_INVALID');
    return {
      sdkAppId: this.#sdkAppId,
      strRoomId: room,
      userId: user,
      expiresAt: new Date((Math.floor(Date.now() / 1000) + seconds) * 1000).toISOString(),
      userSig: this.#signer.genUserSig(user, seconds),
      privateMapKey: this.#signer.genPrivateMapKeyWithStringRoomID(
        user,
        seconds,
        room,
        rights[role],
      ),
    };
  }

  async kick(room: string, user: string) {
    userInfo(room, user);
    await send(async () => {
      const result = await this.#client.RemoveUserByStrRoomId({
        SdkAppId: this.#sdkAppId,
        RoomId: room,
        UserIds: [user],
      });
      if (typeof result?.RequestId !== 'string' || !result.RequestId.trim())
        throw Error('TRTC_RECEIPT_UNKNOWN');
    }, ['FailedOperation.RoomNotExist', 'FailedOperation.UserNotExist']);
  }

  async start(mix: CloudMix, pushUrl: string) {
    // The caller binds a single verified CSS test destination. Tencent MCU only accepts RTMP.
    if (!pushUrl.startsWith('rtmp://')) throw Error('TRTC_PUSH_PROTOCOL');
    userInfo(mix.room, mix.agent);
    const params = composition(mix);
    const result = await send(() =>
      this.#client.StartPublishCdnStream({
        SdkAppId: this.#sdkAppId,
        RoomId: mix.room,
        RoomIdType: 1,
        AgentParams: {
          UserId: mix.agent,
          UserSig: this.#signer.genUserSig(mix.agent, 300),
          MaxIdleTime: 30,
        },
        WithTranscoding: params.WithTranscoding,
        AudioParams: {
          ...params.AudioParams,
          AudioEncode: { SampleRate: 48000, Channel: 2, BitRate: 128, Codec: 0 },
        },
        VideoParams: {
          ...params.VideoParams,
          VideoEncode: { Width: width, Height: height, Fps: 30, BitRate: 4500, Gop: 2 },
        },
        PublishCdnParams: [{ PublishCdnUrl: pushUrl, IsTencentCdn: 1 }],
      }),
    );
    return receipt(result ?? {});
  }

  async update(taskId: string, sequence: number, mix: CloudMix) {
    if (!taskId || !Number.isSafeInteger(sequence) || sequence < 1)
      throw Error('TRTC_UPDATE_INVALID');
    // Sequence is reserved durably before dispatch by the owning task. Keep the original target.
    const params = composition(mix);
    const result = await send(() =>
      this.#client.UpdatePublishCdnStream({
        SdkAppId: this.#sdkAppId,
        TaskId: taskId,
        SequenceNumber: sequence,
        ...params,
      }),
    );
    receipt(result ?? {}, taskId);
  }

  async stop(taskId: string) {
    if (!taskId) throw Error('TRTC_TASK_INVALID');
    await send(async () => {
      const result = await this.#client.StopPublishCdnStream({
        SdkAppId: this.#sdkAppId,
        TaskId: taskId,
      });
      receipt(result, taskId);
    }, ['FailedOperation.TaskFinished']);
  }
}
