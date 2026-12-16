import type { Pool, PoolClient } from 'pg';
import { ApiError } from '../errors.js';
import { validateMobilePolicy, type MobilePolicy } from '../mobile-policy.js';
import { invalid, objectInput } from '../validation.js';
import { changed } from './store.js';

type Draft = Omit<MobilePolicy, 'digest'>;
export type CheckStatus = 'OK' | 'REJECTED' | 'UNAVAILABLE';
export type Command = 'draft' | 'check' | 'publish' | 'switches';
const limits = {
  version: 80,
  effectiveDate: 10,
  operatorName: 200,
  contact: 300,
  terms: 60000,
  privacy: 60000,
};
const badPolicy = () =>
  new ApiError(
    422,
    'WECHAT_POLICY_INVALID',
    '请核对协议版本、生效日期、运营主体、联系方式和两份完整正文',
  );
export const noCredentials = () =>
  new ApiError(409, 'WECHAT_CREDENTIALS_REQUIRED', '请先在管理后台保存小程序凭据');
export const unavailable = () =>
  new ApiError(403, 'WECHAT_CONSOLE_DISABLED', '当前环境未开放登录配置');

export function parseCommand(kind: Command, raw: unknown) {
  const fields = {
    draft: ['policy'],
    publish: ['approved'],
    check: [],
    switches: ['wechatLogin', 'canRegister'],
  };
  const body = objectInput(raw, ['expectedRevision', 'expectedVersion', ...fields[kind]]);
  for (const n of [body.expectedRevision, body.expectedVersion])
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) invalid('请先读取最新配置');
  if (kind === 'publish' && body.approved !== true) throw badPolicy();
  if (
    kind === 'switches' &&
    (typeof body.wechatLogin !== 'boolean' ||
      typeof body.canRegister !== 'boolean' ||
      (!body.wechatLogin && body.canRegister))
  )
    invalid('自动注册需要开启微信登录');
  let draft: Draft | undefined;
  if (kind === 'draft') {
    const input = objectInput(body.policy, Object.keys(limits));
    for (const [k, max] of Object.entries(limits)) {
      const s = input[k];
      if (
        typeof s !== 'string' ||
        s.length > max ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s) ||
        /[\ud800-\udfff]/u.test(s)
      )
        throw badPolicy();
    }
    draft = input as Draft;
  }
  return {
    kind,
    expectedVersion: body.expectedVersion as number,
    expectedRevision: body.expectedRevision as number,
    wechatLogin: body.wechatLogin === true,
    canRegister: body.canRegister === true,
    draft,
  };
}

interface Row {
  revision: number;
  draft: Draft | null;
  published_version: string | null;
  policy: unknown;
  digest: string | null;
  published_at: Date | null;
  mobile_only: boolean;
  wechat_login: boolean;
  auto_register: boolean;
  checked_at: Date | null;
  checked_version: number | null;
  check_status: CheckStatus | null;
  fresh: boolean;
}

export async function settings(
  db: Pool | PoolClient,
  audience: 'platform' | 'mobile' = 'platform',
) {
  const row = (
    await db.query<Row>(
      `SELECT s.revision,s.published_version,s.mobile_only,s.wechat_login,s.auto_register,
    s.checked_at,s.checked_version,s.check_status,
    ${audience === 'platform' ? 's.draft' : 'NULL AS draft'},p.policy,p.digest,p.published_at,
    s.checked_at BETWEEN clock_timestamp()-interval '30 minutes' AND clock_timestamp() AS fresh
    FROM wechat_login_settings s LEFT JOIN wechat_policy_publications p ON p.version=s.published_version
    WHERE s.singleton`,
    )
  ).rows[0];
  if (!row) throw unavailable();
  const published = row.published_version ? validateMobilePolicy(row.policy) : null;
  if (published && (published.digest !== row.digest || published.version !== row.published_version))
    throw badPolicy();
  return { ...row, published };
}

type Settings = Awaited<ReturnType<typeof settings>>;
export function publicSettings(s: Settings, version: number, registrationAllowed: boolean) {
  const match = version > 0 && s.checked_version === version;
  return {
    agreementReady: !!s.published,
    wechatLogin: s.wechat_login,
    canRegister: s.wechat_login && s.auto_register && registrationAllowed,
    console: {
      revision: s.revision,
      draft: s.draft,
      published: s.published,
      publishedAt: s.published_at?.toISOString() ?? null,
      checkedAt: match ? (s.checked_at?.toISOString() ?? null) : null,
      checkStatus: match ? s.check_status : null,
      checkFresh: match && s.check_status === 'OK' && s.fresh,
      registrationAllowed,
    },
  };
}

export async function applyCommand(
  client: PoolClient,
  command: ReturnType<typeof parseCommand>,
  s: Settings,
  check: CheckStatus | undefined,
  registrationAllowed: boolean,
) {
  const { kind, expectedVersion, wechatLogin, canRegister } = command;
  if (s.revision !== command.expectedRevision) throw changed();
  switch (kind) {
    case 'draft':
      await client.query(
        'UPDATE wechat_login_settings SET draft=$1,revision=revision+1 WHERE singleton',
        [command.draft],
      );
      return {};
    case 'check':
      if (!check) throw changed();
      await client.query(
        `UPDATE wechat_login_settings SET checked_at=clock_timestamp(),checked_version=$1,
        check_status=$2,revision=revision+1 WHERE singleton`,
        [expectedVersion, check],
      );
      return { result: check };
    case 'publish': {
      if (!s.draft) throw badPolicy();
      const document = { ...s.draft, approved: true };
      let published: MobilePolicy;
      try {
        published = validateMobilePolicy(document);
      } catch {
        throw badPolicy();
      }
      const result = await client.query(
        `INSERT INTO wechat_policy_publications(version,policy,digest)
        SELECT $1,$2,$3 WHERE NOT EXISTS(SELECT 1 FROM mobile_policy_consents WHERE version=$1)
        ON CONFLICT(version) DO NOTHING`,
        [published.version, document, published.digest],
      );
      if (!result.rowCount)
        throw new ApiError(409, 'WECHAT_POLICY_VERSION_USED', '该版本已经使用，请更换版本号');
      await client.query(
        'UPDATE wechat_login_settings SET published_version=$1,draft=NULL,revision=revision+1 WHERE singleton',
        [published.version],
      );
      return { version: published.version, digest: published.digest };
    }
    case 'switches': {
      if (wechatLogin && !s.published)
        throw new ApiError(409, 'WECHAT_POLICY_REQUIRED', '请先发布协议');
      if (canRegister && !registrationAllowed)
        throw new ApiError(409, 'WECHAT_REGISTRATION_UNAVAILABLE', '服务器未开放个人注册');
      if ((wechatLogin && !s.wechat_login) || (canRegister && !s.auto_register)) {
        if (!expectedVersion) throw noCredentials();
        if (!publicSettings(s, expectedVersion, registrationAllowed).console.checkFresh)
          throw new ApiError(409, 'WECHAT_CHECK_REQUIRED', '请先检测当前凭据的连接');
      }
      await client.query(
        `UPDATE wechat_login_settings SET wechat_login=$1,auto_register=$2,
        mobile_only=mobile_only OR $1,revision=revision+1 WHERE singleton`,
        [wechatLogin, canRegister],
      );
      if (wechatLogin !== s.wechat_login || canRegister !== s.auto_register) {
        // Outstanding challenges must not cross a close/reopen or obtain new registration rights.
        await client.query(`UPDATE mobile_auth_challenges SET status='FAILED'
          WHERE method='WECHAT' AND status IN ('PENDING','CLAIMED')`);
      }
      return { wechatLogin, canRegister };
    }
  }
}
