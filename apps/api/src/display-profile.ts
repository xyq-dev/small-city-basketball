import { Body, Controller, Get, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import { ApiError, type ApiRequest } from './errors.js';
import { ApplicationService } from './service.js';
import { invalid, objectInput, text } from './validation.js';

export const SCB_DISPLAY_PROFILES = 'SCB_DISPLAY_PROFILES';
const avatarLimit = 256 * 1024;
type Row = { nickname: string | null; avatar_jpeg: Buffer | null; version: number };
function present(row?: Row) {
  return {
    nickname: row?.nickname ?? null,
    avatar: row?.avatar_jpeg
      ? 'data:image/jpeg;base64,' + row.avatar_jpeg.toString('base64')
      : null,
    version: row?.version ?? 0,
  };
}

export async function normalizeDisplayAvatar(value: unknown) {
  if (typeof value !== 'string' || value.length > 24 + 4 * Math.ceil(avatarLimit / 3))
    invalid('请选择不超过 256 KB 的头像');
  const match = /^data:image\/(jpeg|png);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) invalid('请使用 JPG 或 PNG 头像');
  const bytes = Buffer.from(match[2]!, 'base64');
  if (
    bytes.length > avatarLimit ||
    bytes.toString('base64') !== match[2] ||
    !match[2].startsWith(match[1] === 'jpeg' ? '/9j/' : 'iVBORw0KGgo')
  )
    invalid('头像内容不正确');
  try {
    const { default: sharp } = await import('sharp');
    const image = sharp(bytes, { limitInputPixels: 12_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (meta.format !== match[1] || (meta.pages ?? 1) > 1) invalid('请使用静态头像');
    const result = await image
      .rotate()
      .resize(256, 256, { fit: 'cover' })
      .flatten({ background: '#fff' })
      .jpeg({ quality: 84 })
      .toBuffer();
    if (result.length > avatarLimit) invalid('请重新选择头像');
    return result;
  } catch {
    return invalid('无法读取该头像，请重新选择');
  }
}

export class DisplayProfiles extends ApplicationService {
  async read(cookie: string | undefined) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const result = await c.query<Row>(
        'SELECT nickname,avatar_jpeg,version FROM user_display_profiles WHERE user_id=$1',
        [actor.user.id],
      );
      return present(result.rows[0]);
    });
  }
  async save(cookie: string | undefined, body: unknown) {
    const user = await this.transaction(async (c) => (await this.lockActor(c, cookie)).user.id);
    await this.rateLimit('display-profile:' + user, 12, 60);
    const b = objectInput(body, ['nickname', 'avatar', 'version']);
    const version = b.version;
    if (
      typeof version !== 'number' ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      version >= 2147483647
    )
      invalid('请刷新后重试');
    const nickname = b.nickname === null ? null : text(b.nickname, 'nickname', 1, 16);
    if (nickname && /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(nickname))
      invalid('昵称中不能包含控制字符');
    // Decode outside the DB transaction. Re-check the same session before writing.
    const avatar = b.avatar == null ? null : await normalizeDisplayAvatar(b.avatar);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== user) throw new ApiError(401, 'SESSION_CHANGED', '请重新登录');
      const result =
        version === 0
          ? await c.query<Row>(
              'INSERT INTO user_display_profiles (user_id,nickname,avatar_jpeg) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO NOTHING RETURNING nickname,avatar_jpeg,version',
              [user, nickname, avatar],
            )
          : await c.query<Row>(
              'UPDATE user_display_profiles SET nickname=$2, avatar_jpeg=CASE WHEN $4 THEN $3::bytea ELSE avatar_jpeg END, club_avatar_jpeg=NULL, version=version+1,updated_at=clock_timestamp() WHERE user_id=$1 AND version=$5 RETURNING nickname,avatar_jpeg,version',
              [user, nickname, avatar, b.avatar !== undefined, version],
            );
      if (!result.rowCount)
        throw new ApiError(409, 'VERSION_CONFLICT', '个人资料已变化，请重新读取');
      await this.audit(c, user, null, 'display_profile.update', 'user_display_profile', user);
      return present(result.rows[0]);
    });
  }
}

@Controller('v1/me/display-profile')
export class DisplayProfileController {
  constructor(@Inject(SCB_DISPLAY_PROFILES) readonly profiles: DisplayProfiles) {}
  @Get()
  async read(@Req() r: ApiRequest, @Query() query: unknown) {
    objectInput(query, []);
    return { data: await this.profiles.read(r.headers.cookie), meta: { requestId: r.requestId } };
  }
  @Post()
  @HttpCode(200)
  async save(@Req() r: ApiRequest, @Body() body: unknown, @Query() query: unknown) {
    objectInput(query, []);
    return {
      data: await this.profiles.save(r.headers.cookie, body),
      meta: { requestId: r.requestId },
    };
  }
}
