import {
  ASSET_COLS,
  ASSET_FROM,
  consentDto,
  assetDto,
  canDownloadForEditing,
} from './fan-media-dto.js';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import sharp from 'sharp';
import type { Actor } from './service.js';
import { archiveList, archiveCommand, archiveHistory } from './fan-media-archive.js';
import { claimPurge, purgeClaim, trashList, trashCommand } from './fan-media-trash.js';
import { ApiError, notFound, forbidden } from './errors.js';
import { invalid } from './validation.js';
import { readProjects, parseProject, writeProject } from './fan-media-projects.js';
import { FanPreviewProxy } from './fan-media-preview-proxy.js';
import { StandingsService } from './standings-service.js';
import { governanceOperator } from './city-operations-service.js';
import { fanObjectKey, type FanObjectStore } from './fan-media-store.js';
import {
  FAN_MEDIA_DEFAULTS,
  assetUsableFor,
  assertSha,
  expectedPartLength,
  initialPeopleClearance,
  orientationOf,
  parseFanAssetInput,
  parseFanCommand,
  partPlan,
  routeId,
  sha256Hex,
  sniffFanMedia,
  zipStored,
} from './fan-media-domain.js';
import type { AssetFacts, ConsentFacts, FanPurpose, UseRequest } from './fan-media-domain.js';

type Row = Record<string, any>;
type StoreResolver = (client: PoolClient) => Promise<FanObjectStore>;
const REVIEW = ['approve', 'return', 'reject', 'adopt', 'clear_people', 'block_people'] as const;

function settingsFrom(row?: Row) {
  const base = FAN_MEDIA_DEFAULTS;
  if (!row) return { ...base, configured: false };
  return {
    imageMaxBytes: Number(row.image_max_bytes),
    videoMaxBytes: Number(row.video_max_bytes),
    maxFilesPerBatch: Number(row.max_files_per_batch),
    orgQuotaBytes: Number(row.org_quota_bytes),
    retentionDays: Number(row.retention_days),
    promoDays: Number(row.promo_days),
    commercialDays: Number(row.commercial_days),
    termsVersion: String(row.terms_version),
    termsPromo: String(row.terms_promo),
    termsCommercial: String(row.terms_commercial),
    configured: true,
  };
}
function mustRow(row: Row | null): Row {
  if (!row) throw notFound();
  return row;
}
export class FanMediaService extends StandingsService {
  private readonly previews = new FanPreviewProxy();

  constructor(
    pool: ConstructorParameters<typeof StandingsService>[0],
    options: ConstructorParameters<typeof StandingsService>[1],
    private readonly stores: StoreResolver,
  ) {
    super(pool, options);
  }

  private async consents(c: PoolClient, assetId: string) {
    return (await c.query<Row>('SELECT * FROM fan_media_consents WHERE asset_id=$1', [assetId]))
      .rows;
  }
  private async one(c: PoolClient, where: string, values: unknown[]) {
    return (await c.query<Row>(`${ASSET_COLS} ${ASSET_FROM} ${where}`, values)).rows[0] ?? null;
  }
  private facts(row: Row, consent: Row | undefined, now: Date, request?: UseRequest) {
    const asset: AssetFacts = {
      status: row.status,
      peopleClearance: row.people_clearance,
      minorDepicted: row.minor_depicted,
      identifiablePeople: row.identifiable_people,
      purgedAt: row.purged_at || row.trashed_at ? new Date(row.purged_at || row.trashed_at) : null,
    };
    const grant: ConsentFacts | undefined = consent
      ? {
          purpose: consent.purpose,
          status: consent.status,
          expiresAt: new Date(consent.expires_at),
          brand: consent.brand,
          channels: Array.isArray(consent.channels) ? consent.channels.map(String) : [],
        }
      : undefined;
    return assetUsableFor(asset, grant, now, request);
  }
  private bound(store: FanObjectStore, row: Row) {
    if (
      (row.cos_bucket && store.bucket !== row.cos_bucket) ||
      (row.cos_region && store.region !== row.cos_region) ||
      (row.cos_key && !String(row.cos_key).startsWith(`${store.prefix}/`))
    )
      throw new ApiError(
        503,
        'MEDIA_STORAGE_UNAVAILABLE',
        '素材仍在原来的云存储位置，当前配置不能读取',
      );
    return store;
  }
  private useRequest(purpose: string, brand: string, channels: string[]): UseRequest | undefined {
    return purpose === 'commercial' ? { brand, channels } : undefined;
  }
  private async role(c: PoolClient, orgId: string, eventId: string, userId: string) {
    const membership = (
      await c.query<Row>(
        `SELECT role FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'`,
        [orgId, userId],
      )
    ).rows[0];
    if (!membership) return null;
    if (['ORG_OWNER', 'ORG_ADMIN'].includes(membership.role)) return 'admin' as const;
    const staff = (
      await c.query<Row>(
        `SELECT role FROM event_staff WHERE org_id=$1 AND event_id=$2 AND user_id=$3 AND status='ACTIVE'`,
        [orgId, eventId, userId],
      )
    ).rows[0];
    if (staff && ['EVENT_MANAGER', 'REVIEWER'].includes(staff.role)) return 'review' as const;
    if (['EVENT_MANAGER', 'REVIEWER'].includes(membership.role)) return 'review' as const;
    if (staff?.role === 'STREAMER' || membership?.role === 'STREAMER') return 'edit' as const;
    return null;
  }
  private async requireEventStaff(
    c: PoolClient,
    orgId: string,
    eventId: string,
    userId: string,
    allowEditor = false,
  ) {
    const org = await c.query(
      `SELECT id FROM organizations WHERE id=$1 AND status='ACTIVE' FOR SHARE`,
      [orgId],
    );
    if (!org.rowCount) throw notFound();
    const event = await c.query(`SELECT id FROM events WHERE org_id=$1 AND id=$2 FOR SHARE`, [
      orgId,
      eventId,
    ]);
    if (!event.rowCount) throw notFound();
    const role = await this.role(c, orgId, eventId, userId);
    if (!role) throw notFound();
    if (!allowEditor && role === 'edit')
      throw new ApiError(403, 'FORBIDDEN', '剪辑人员不能审核入库');
    return role;
  }

  async limits(cookie: string | undefined, raw: unknown) {
    const query = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const publicEventId = typeof query.publicEventId === 'string' ? query.publicEventId : '';
    if (!publicEventId) return this.directLimits(cookie);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const { event, pub } = await this.publicAccess(c, publicEventId);
      const row = (
        await c.query<Row>('SELECT * FROM fan_media_settings WHERE org_id=$1', [event.org_id])
      ).rows[0];
      await this.ensureFreshSession(c, actor);
      return {
        ...settingsFrom(row),
        eventId: event.id,
        publicationId: pub.id,
        eventName: event.name,
      };
    });
  }

  async createAsset(cookie: string | undefined, raw: unknown) {
    const input = parseFanAssetInput(raw);
    const plan = partPlan(input.byteLength);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.rateLimit(`fan-media:${actor.user.id}`, 40, 60);
      await this.sweep(c, 10);
      const direct = input.source === 'DIRECT';
      const located = direct ? null : await this.publicAccess(c, input.publicEventId || '');
      const event = located?.event ?? null;
      const pub = located?.pub ?? null;
      if (!direct && !event) throw notFound();
      const linked = direct ? null : mustRow(event);
      const orgId = linked ? linked.org_id : await this.intakeOrg(c);
      const settings = settingsFrom(
        (await c.query<Row>('SELECT * FROM fan_media_settings WHERE org_id=$1', [orgId])).rows[0],
      );
      const limit = input.kind === 'image' ? settings.imageMaxBytes : settings.videoMaxBytes;
      if (input.byteLength > limit)
        invalid(input.kind === 'image' ? '图片超过当前上限' : '视频超过当前上限', {
          byteLength: `当前上限 ${Math.floor(limit / (1024 * 1024))} MB`,
        });
      let matchId: string | null = null;
      let home: string | null = null;
      let away: string | null = null;
      if (!direct && input.publicMatchId) {
        if (!event || !pub) throw notFound();
        const match = (
          await c.query<Row>(
            `SELECT m.id, m.home_team_name, m.away_team_name FROM public_match_links l
             JOIN published_matches m ON m.org_id=l.org_id AND m.event_id=l.event_id AND m.id=l.match_id
             WHERE l.org_id=$1 AND l.event_id=$2 AND l.publication_id=$3 AND l.public_match_id=$4`,
            [event.org_id, event.id, pub.id, input.publicMatchId],
          )
        ).rows[0];
        if (!match) throw notFound();
        matchId = match.id;
        home = match.home_team_name;
        away = match.away_team_name;
      }
      const existing = await this.one(c, 'WHERE a.contributor_id=$1 AND a.client_asset_id=$2', [
        actor.user.id,
        input.clientAssetId,
      ]);
      if (existing?.trashed_at) throw notFound();
      if (existing) {
        const received = (
          await c.query<Row>(
            'SELECT part_number FROM fan_media_parts WHERE asset_id=$1 ORDER BY part_number',
            [existing.id],
          )
        ).rows.map((row) => Number(row.part_number));
        await this.ensureFreshSession(c, actor);
        return {
          created: false,
          data: {
            ...assetDto(existing, await this.consents(c, existing.id)),
            ...partPlan(Number(existing.byte_length)),
            receivedParts: received,
          },
        };
      }
      const used = Number(
        (
          await c.query<Row>(
            `SELECT COALESCE(SUM(byte_length),0)::text AS used FROM fan_media_assets
             WHERE org_id=$1 AND purged_at IS NULL AND status <> 'rejected'`,
            [orgId],
          )
        ).rows[0]?.used ?? '0',
      );
      if (used + input.byteLength > settings.orgQuotaBytes)
        invalid('主办方的素材存储额度已满', { byteLength: '请稍后再试或联系主办方' });
      let batch = (
        await c.query<Row>(
          'SELECT id FROM fan_media_batches WHERE contributor_id=$1 AND client_batch_id=$2',
          [actor.user.id, input.clientBatchId],
        )
      ).rows[0];
      if (!batch) {
        const batchId = randomUUID();
        await c.query(
          `INSERT INTO fan_media_batches(id,org_id,event_id,match_id,contributor_id,client_batch_id,display_name,note,captured_at,home_team_name,away_team_name,public_event_id,public_match_id,source)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            batchId,
            orgId,
            linked?.id ?? null,
            direct ? null : matchId,
            actor.user.id,
            input.clientBatchId,
            input.displayName,
            input.note,
            input.capturedAt,
            home,
            away,
            direct ? null : input.publicEventId,
            direct ? null : input.publicMatchId,
            input.source,
          ],
        );
        batch = { id: batchId };
      }
      const count = Number(
        (
          await c.query<Row>('SELECT count(*)::text AS n FROM fan_media_assets WHERE batch_id=$1', [
            batch.id,
          ])
        ).rows[0]?.n ?? '0',
      );
      if (count >= settings.maxFilesPerBatch)
        invalid('这一批文件数量已达上限', {
          clientBatchId: `最多 ${settings.maxFilesPerBatch} 个`,
        });
      const assetId = randomUUID();
      const clearance = initialPeopleClearance(input);
      await c.query(
        `INSERT INTO fan_media_assets(id,batch_id,org_id,event_id,match_id,contributor_id,client_asset_id,kind,category,filename,byte_length,width,height,duration_ms,orientation,highlights,caption,minor_depicted,identifiable_people,credit_name,people_clearance,status,source)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19,$20,$21,'uploading',$22)`,
        [
          assetId,
          batch.id,
          orgId,
          linked?.id ?? null,
          direct ? null : matchId,
          actor.user.id,
          input.clientAssetId,
          input.kind,
          input.category,
          input.filename,
          input.byteLength,
          input.width,
          input.height,
          input.durationMs,
          orientationOf(input.width, input.height),
          JSON.stringify(input.highlights),
          input.caption,
          input.minorDepicted,
          input.identifiablePeople,
          input.creditName,
          clearance,
          input.source,
        ],
      );
      const now = new Date();
      for (const purpose of ['promo', 'commercial'] as const) {
        if (purpose === 'promo' ? !input.promoConsent : !input.commercialConsent) continue;
        // Settings may change while a batch is uploading. Never extend a displayed grant.
        const key = purpose === 'promo' ? 'promoDays' : 'commercialDays';
        const days = Math.min(input[key] ?? settings[key], settings[key]);
        await c.query(
          `INSERT INTO fan_media_consents(id,asset_id,contributor_id,org_id,event_id,purpose,brand,channels,terms_version,granted_at,expires_at,status)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,'active')`,
          [
            randomUUID(),
            assetId,
            actor.user.id,
            orgId,
            linked?.id ?? null,
            purpose,
            purpose === 'commercial' ? input.brand : '',
            JSON.stringify(purpose === 'commercial' ? input.channels : []),
            settings.termsVersion,
            now,
            new Date(now.getTime() + days * 86400000),
          ],
        );
      }
      await this.audit(c, actor.user.id, orgId, 'fan_media.created', 'fan_media_asset', assetId, {
        kind: input.kind,
        byteLength: input.byteLength,
      });
      const row = await this.one(c, 'WHERE a.id=$1', [assetId]);
      await this.ensureFreshSession(c, actor);
      return {
        created: true,
        data: {
          ...assetDto(mustRow(row), await this.consents(c, assetId)),
          ...plan,
          receivedParts: [] as number[],
        },
      };
    });
  }

  async putPart(
    cookie: string | undefined,
    assetId: string,
    partRaw: string,
    body: Buffer,
    sha: string,
  ) {
    const id = routeId(assetId);
    const partNumber = Number(partRaw);
    const digest = assertSha(sha);
    if (!Buffer.isBuffer(body)) invalid('请重新上传这一段');
    if (sha256Hex(body) !== digest) invalid('这一段内容和校验不一致', { sha256: '请重传这一段' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.one(c, 'WHERE a.id=$1 AND a.contributor_id=$2 FOR UPDATE OF a', [
        id,
        actor.user.id,
      ]);
      if (!row || row.status !== 'uploading' || row.purged_at) throw notFound();
      const length = expectedPartLength(Number(row.byte_length), partNumber);
      if (body.length !== length) invalid('分段大小不正确', { partNumber: '请按原文件重传这一段' });
      const prior = (
        await c.query<Row>(
          'SELECT sha256, etag FROM fan_media_parts WHERE asset_id=$1 AND part_number=$2',
          [id, partNumber],
        )
      ).rows[0];
      if (prior) {
        if (prior.sha256 !== digest)
          invalid('这一段已经上传过不同内容', { partNumber: '不能替换已成功的分段' });
        await this.ensureFreshSession(c, actor);
        return { partNumber, bytesReceived: Number(row.bytes_received), replayed: true };
      }
      const sniffed = partNumber === 1 ? sniffFanMedia(row.kind, body.subarray(0, 32)) : null;
      if (partNumber === 1 && !sniffed)
        invalid('文件内容与所选类型不符', { kind: '请上传 JPG、PNG、MP4 或 MOV 原文件' });
      const store = this.bound(await this.stores(c), row);
      let key = row.cos_key as string | null;
      let uploadId = row.upload_id as string | null;
      if (!key || !uploadId) {
        // COS fixes the key and content type before it accepts any parts.
        if (!sniffed) invalid('请先上传第一段', { partNumber: '首段用于识别文件格式' });
        key = fanObjectKey(
          store.prefix,
          row.org_id,
          id,
          row.source === 'DIRECT' ? 'direct' : 'event',
          sniffed,
        );
        uploadId = await store.initiate(key, sniffed);
        await c.query(
          `UPDATE fan_media_assets SET cos_bucket=$2, cos_region=$3, cos_key=$4, upload_id=$5, updated_at=clock_timestamp() WHERE id=$1`,
          [id, store.bucket, store.region, key, uploadId],
        );
      }
      const etag = await store.putPart(key, uploadId, partNumber, body);
      await c.query(
        `INSERT INTO fan_media_parts(id,asset_id,part_number,sha256,byte_length,etag) VALUES($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), id, partNumber, digest, body.length, etag],
      );
      const received = Number(row.bytes_received) + body.length;
      await c.query(
        'UPDATE fan_media_assets SET bytes_received=$2, content_type=COALESCE($3,content_type), updated_at=clock_timestamp() WHERE id=$1',
        [id, received, sniffed],
      );
      await this.ensureFreshSession(c, actor);
      return { partNumber, bytesReceived: received, replayed: false };
    });
  }

  async complete(cookie: string | undefined, assetId: string) {
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.one(c, 'WHERE a.id=$1 AND a.contributor_id=$2 FOR UPDATE OF a', [
        id,
        actor.user.id,
      ]);
      if (!row || row.purged_at || row.trashed_at) throw notFound();
      if (row.status !== 'uploading') {
        await this.ensureFreshSession(c, actor);
        return assetDto(mustRow(row), await this.consents(c, id));
      }
      const plan = partPlan(Number(row.byte_length));
      const parts = (
        await c.query<Row>(
          'SELECT part_number, etag, byte_length FROM fan_media_parts WHERE asset_id=$1 ORDER BY part_number',
          [id],
        )
      ).rows;
      if (
        parts.length !== plan.partCount ||
        parts.some((part, index) => Number(part.part_number) !== index + 1)
      )
        invalid('还有分段没有上传成功', { parts: '请重试未完成的分段' });
      if (!row.cos_key || !row.upload_id || !row.content_type) invalid('文件还没有开始上传');
      const store = this.bound(await this.stores(c), row);
      await store.complete(
        row.cos_key,
        row.upload_id,
        parts.map((part) => ({ partNumber: Number(part.part_number), etag: part.etag })),
      );
      const hashed = await store.hash(row.cos_key, Number(row.byte_length));
      if (hashed.bytes !== Number(row.byte_length)) {
        await store.delete(row.cos_key);
        invalid('上传后的文件大小与选择时不一致', { byteLength: '请重新选择原文件' });
      }
      const duplicate = (
        await c.query<Row>(
          `SELECT id, contributor_id, status,trashed_at FROM fan_media_assets WHERE org_id=$1 AND sha256=$2 AND id<>$3
           AND status IN ('pending_review','needs_changes','accepted','adopted') FOR UPDATE`,
          [row.org_id, hashed.sha256, id],
        )
      ).rows[0];
      if (
        duplicate?.status === 'needs_changes' &&
        !duplicate.trashed_at &&
        duplicate.contributor_id === actor.user.id
      ) {
        await c.query(
          `UPDATE fan_media_assets SET status='rejected', review_note='已由更正后的投稿替换', updated_at=clock_timestamp() WHERE id=$1`,
          [duplicate.id],
        );
        await c.query(
          `INSERT INTO fan_media_reviews(id,asset_id,org_id,actor_id,action,reason) VALUES($1,$2,$3,$4,'reject','投稿人提交了更正后的版本')`,
          [randomUUID(), duplicate.id, row.org_id, actor.user.id],
        );
      } else if (duplicate) {
        await store.delete(row.cos_key);
        await c.query(
          `UPDATE fan_media_assets SET status='rejected', review_note='与已入库素材重复', sha256=$2,cos_key=NULL, upload_id=NULL, updated_at=clock_timestamp() WHERE id=$1`,
          [id, hashed.sha256],
        );
        await c.query(
          `INSERT INTO fan_media_reviews(id,asset_id,org_id,actor_id,action,reason) VALUES($1,$2,$3,$4,'duplicate','与已入库素材重复')`,
          [randomUUID(), id, row.org_id, actor.user.id],
        );
        const rejected = await this.one(c, 'WHERE a.id=$1', [id]);
        await this.ensureFreshSession(c, actor);
        return {
          ...assetDto(mustRow(rejected), await this.consents(c, id)),
          ...(!duplicate.trashed_at ? { duplicateOf: duplicate.id } : {}),
        };
      }
      let width = row.width as number | null;
      let height = row.height as number | null;
      if (row.kind === 'image') {
        try {
          const image = await store.read(row.cos_key, Number(row.byte_length));
          const meta = await sharp(image, { failOn: 'error' }).metadata();
          width = meta.width ?? null;
          height = meta.height ?? null;
        } catch {
          width = null;
          height = null;
        }
      }
      await c.query(
        `UPDATE fan_media_assets SET status='pending_review', sha256=$2, width=$3, height=$4, orientation=$5, media_created_at=$6, uploaded_at=COALESCE(uploaded_at, clock_timestamp()), updated_at=clock_timestamp() WHERE id=$1`,
        [
          id,
          hashed.sha256,
          width,
          height,
          orientationOf(width, height),
          row.kind === 'video' ? (hashed.mediaCreatedAt ?? null) : null,
        ],
      );
      await this.audit(c, actor.user.id, row.org_id, 'fan_media.completed', 'fan_media_asset', id, {
        byteLength: hashed.bytes,
      });
      const done = await this.one(c, 'WHERE a.id=$1', [id]);
      await this.ensureFreshSession(c, actor);
      return assetDto(mustRow(done), await this.consents(c, id));
    });
  }

  async mine(cookie: string | undefined) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const rows = (
        await c.query<Row>(
          `${ASSET_COLS} ${ASSET_FROM} WHERE a.contributor_id=$1 ORDER BY a.created_at DESC LIMIT 100`,
          [actor.user.id],
        )
      ).rows;
      const items = [];
      for (const row of rows) items.push(assetDto(mustRow(row), await this.consents(c, row.id)));
      await this.ensureFreshSession(c, actor);
      return { items };
    });
  }

  async ownerCommand(cookie: string | undefined, assetId: string, raw: unknown) {
    const id = routeId(assetId);
    const { command, reason } = parseFanCommand(raw, ['withdraw']);
    const purpose =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>).purpose : undefined;
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.one(c, 'WHERE a.id=$1 AND a.contributor_id=$2 FOR UPDATE OF a', [
        id,
        actor.user.id,
      ]);
      if (!row || row.purged_at) throw notFound();
      if (command === 'withdraw') {
        if (purpose !== 'promo' && purpose !== 'commercial' && purpose !== 'submission')
          invalid('请选择撤回投稿或某一项授权', { purpose: 'promo、commercial 或 submission' });
        if (purpose === 'submission') {
          await c.query(
            `UPDATE fan_media_assets SET status='withdrawn', review_note=$2, updated_at=clock_timestamp() WHERE id=$1`,
            [id, reason || '投稿人撤回'],
          );
        }
        const targets = (
          await c.query<Row>(
            `SELECT * FROM fan_media_consents WHERE asset_id=$1 AND status='active' AND ($2::text='submission' OR purpose=$2)`,
            [id, purpose],
          )
        ).rows;
        if (purpose !== 'submission' && !targets.length)
          invalid('没有可撤回的有效授权', { purpose: '当前没有这项授权' });
        for (const consent of targets) {
          await c.query(
            `UPDATE fan_media_consents SET status='withdrawn', withdrawn_at=clock_timestamp(), withdrawn_by=$2 WHERE id=$1`,
            [consent.id, actor.user.id],
          );
          await c.query(
            `INSERT INTO fan_media_withdrawals(id,asset_id,consent_id,contributor_id,org_id,purpose,reason,status)
             VALUES($1,$2,$3,$4,$5,$6,$7,'paused')`,
            [
              randomUUID(),
              id,
              consent.id,
              actor.user.id,
              row.org_id,
              consent.purpose,
              reason || '投稿人撤回授权',
            ],
          );
          await c.query(
            `UPDATE fan_media_pack_items i SET excluded_reason='授权已撤回'
             FROM fan_media_packs p
             WHERE i.pack_id=p.id AND i.asset_id=$1 AND p.purpose=$2 AND p.status IN ('draft','ready')`,
            [id, consent.purpose],
          );
        }
        await this.audit(
          c,
          actor.user.id,
          row.org_id,
          'fan_media.withdrawn',
          'fan_media_asset',
          id,
          { purpose },
        );
      }
      const next = await this.one(c, 'WHERE a.id=$1', [id]);
      await this.ensureFreshSession(c, actor);
      return assetDto(mustRow(next), await this.consents(c, id));
    });
  }

  async list(cookie: string | undefined, orgId: string, eventId: string, raw: unknown) {
    const org = routeId(orgId);
    const event = routeId(eventId);
    const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const query = Object.fromEntries(
      Object.entries(source).map(([key, value]) => [key, typeof value === 'string' ? value : '']),
    );
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const role = await this.requireEventStaff(c, org, event, actor.user.id, true);
      const values: unknown[] = [org, event];
      const filters = [
        'a.org_id=$1',
        '(a.event_id=$2 OR a.assigned_event_id=$2)',
        'a.trashed_at IS NULL',
        `a.status <> 'uploading'`,
      ];
      const add = (sql: string, value: unknown) => {
        values.push(value);
        filters.push(sql.replace('?', `$${values.length}`));
      };
      if (query.kind === 'image' || query.kind === 'video') add('a.kind=?', query.kind);
      if (query.category) add('a.category=?', query.category);
      if (query.orientation) add('a.orientation=?', query.orientation);
      if (query.status) add('a.status=?', query.status);
      if (query.matchId) add('a.match_id=?', routeId(query.matchId));
      if (query.adopted === 'yes') filters.push(`a.status='adopted'`);
      if (query.adopted === 'no') filters.push(`a.status<>'adopted'`);
      if (query.consent === 'promo' || query.consent === 'commercial') {
        values.push(query.consent);
        filters.push(
          `EXISTS (SELECT 1 FROM fan_media_consents consent WHERE consent.asset_id=a.id AND consent.purpose=$${values.length} AND consent.status='active' AND consent.expires_at>clock_timestamp())`,
        );
      }
      if (query.q) {
        values.push(`%${query.q.slice(0, 40)}%`);
        filters.push(
          `(a.filename ILIKE $${values.length} OR a.credit_name ILIKE $${values.length} OR b.home_team_name ILIKE $${values.length} OR b.away_team_name ILIKE $${values.length} OR e.name ILIKE $${values.length})`,
        );
      }
      if (query.before && query.beforeId) {
        const before = new Date(query.before);
        if (!Number.isFinite(before.getTime()))
          invalid('翻页位置无效', { before: '请使用上一页返回的时间' });
        values.push(before.toISOString(), routeId(query.beforeId));
        filters.push(
          `(a.created_at, a.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
        );
      }
      const rows = (
        await c.query<Row>(
          `${ASSET_COLS} ${ASSET_FROM} WHERE ${filters.join(' AND ')} ORDER BY a.created_at DESC, a.id DESC LIMIT 81`,
          values,
        )
      ).rows;
      const page = rows.slice(0, 80);
      const items = [];
      for (const row of page)
        items.push({
          ...assetDto(mustRow(row), await this.consents(c, row.id)),
          canDownloadForEditing: canDownloadForEditing(row, role),
        });
      const last = page[page.length - 1];
      await this.ensureFreshSession(c, actor);
      return {
        items,
        nextCursor:
          rows.length > 80 && last
            ? { before: new Date(last.created_at).toISOString(), beforeId: String(last.id) }
            : null,
      };
    });
  }

  async review(
    cookie: string | undefined,
    orgId: string,
    eventId: string,
    assetId: string,
    raw: unknown,
  ) {
    const org = routeId(orgId);
    const event = routeId(eventId);
    const id = routeId(assetId);
    const { command, reason } = parseFanCommand(raw, REVIEW);
    if (['return', 'reject', 'block_people'].includes(command) && Array.from(reason).length < 2)
      invalid('请填写原因', { reason: '至少 2 个字，投稿人会看到' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.requireEventStaff(c, org, event, actor.user.id, false);
      const row = await this.one(
        c,
        'WHERE a.id=$1 AND a.org_id=$2 AND (a.event_id=$3 OR a.assigned_event_id=$3) FOR UPDATE OF a',
        [id, org, event],
      );
      if (
        !row ||
        row.contributor_id === actor.user.id ||
        ['uploading', 'withdrawn'].includes(row.status) ||
        row.trashed_at ||
        row.purged_at
      )
        throw notFound();
      if (
        ['approve', 'return', 'reject'].includes(command) &&
        !['pending_review', 'needs_changes'].includes(row.status)
      )
        invalid('当前状态不能这样审核', { command: '请刷新后再看' });
      const next =
        command === 'approve'
          ? 'accepted'
          : command === 'return'
            ? 'needs_changes'
            : command === 'reject'
              ? 'rejected'
              : command === 'adopt'
                ? 'adopted'
                : row.status;
      if (command === 'adopt' && !['accepted', 'adopted'].includes(row.status))
        invalid('只有已入库的素材可以标记采用');
      if (command === 'clear_people' || command === 'block_people') {
        await c.query(
          `UPDATE fan_media_assets SET people_clearance=$2, updated_at=clock_timestamp() WHERE id=$1`,
          [id, command === 'clear_people' ? 'cleared' : 'blocked'],
        );
      } else {
        await c.query(
          `UPDATE fan_media_assets SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=clock_timestamp(), updated_at=clock_timestamp() WHERE id=$1`,
          [id, next, reason, actor.user.id],
        );
      }
      await c.query(
        `INSERT INTO fan_media_reviews(id,asset_id,org_id,actor_id,action,reason) VALUES($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), id, org, actor.user.id, command, reason],
      );
      await this.audit(c, actor.user.id, org, 'fan_media.reviewed', 'fan_media_asset', id, {
        command,
      });
      const updated = await this.one(c, 'WHERE a.id=$1', [id]);
      await this.ensureFreshSession(c, actor);
      return assetDto(mustRow(updated), await this.consents(c, id));
    });
  }

  async openOriginal(
    cookie: string | undefined,
    orgId: string,
    eventId: string,
    assetId: string,
    query: Record<string, unknown>,
  ) {
    const purposeRaw = typeof query.purpose === 'string' ? query.purpose : '';
    const purpose =
      purposeRaw === 'commercial' ? 'commercial' : purposeRaw === 'promo' ? 'promo' : null;
    if (!purpose) invalid('请选择宣传或商业用途', { purpose: 'promo 或 commercial' });
    const brand = typeof query.brand === 'string' ? query.brand.trim() : '';
    const channels = (Array.isArray(query.channel) ? query.channel : [query.channel])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
    const org = routeId(orgId);
    const event = routeId(eventId);
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.requireEventStaff(c, org, event, actor.user.id, true);
      const row = await this.one(
        c,
        'WHERE a.id=$1 AND a.org_id=$2 AND (a.event_id=$3 OR a.assigned_event_id=$3) AND a.trashed_at IS NULL FOR SHARE OF a',
        [id, org, event],
      );
      if (!row || !row.cos_key) throw notFound();
      const consent = (await this.consents(c, id)).find((item) => item.purpose === purpose);
      const usable = this.facts(
        row,
        consent,
        new Date(),
        this.useRequest(purpose, brand, channels),
      );
      if (!usable.ok) throw new ApiError(403, 'FAN_MEDIA_NOT_LICENSED', usable.reason);
      const store = this.bound(await this.stores(c), row);
      const file = await this.deliver(store, row);
      await c.query(
        `INSERT INTO fan_media_downloads(id,org_id,asset_id,actor_id,purpose) VALUES($1,$2,$3,$4,$5)`,
        [randomUUID(), org, id, actor.user.id, purpose],
      );
      await this.audit(c, actor.user.id, org, 'fan_media.downloaded', 'fan_media_asset', id, {
        purpose,
      });
      await this.ensureFreshSession(c, actor);
      return file;
    });
  }

  // Lock the entire selection in the same order as trashCommand and project
  // writes. Keep the caller's presentation order independent from lock order.
  private async lockPackAssets(c: PoolClient, org: string, ids: string[], event: string | null) {
    const { rows } = await c.query<Row>(
      `SELECT a.* FROM fan_media_assets a
       WHERE a.org_id=$1 AND a.id=ANY($2::uuid[]) AND a.trashed_at IS NULL
         AND ($3::uuid IS NULL OR a.event_id=$3 OR a.assigned_event_id=$3)
       ORDER BY a.id FOR SHARE OF a`,
      [org, ids, event],
    );
    return new Map(rows.map((row) => [String(row.id), row]));
  }

  async createPack(cookie: string | undefined, orgId: string, eventId: string, raw: unknown) {
    const org = routeId(orgId);
    const event = routeId(eventId);
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const { body } = parseFanCommand({ ...source, command: 'create' }, ['create']);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const purpose = body.purpose === 'commercial' || body.purpose === 'promo' ? body.purpose : null;
    const assetIds = Array.isArray(body.assetIds)
      ? [...new Set(body.assetIds.map((item) => routeId(String(item))))]
      : [];
    if (Array.from(name).length < 1 || Array.from(name).length > 40)
      invalid('请填写剪辑包名称', { name: '1–40 个字' });
    if (!purpose) invalid('请选择剪辑用途', { purpose: '宣传或商业广告' });
    if (!assetIds.length || assetIds.length > 100) invalid('请选择要放入剪辑包的素材');
    const brand =
      purpose === 'commercial' && typeof body.brand === 'string' ? body.brand.trim() : '';
    const channels = (Array.isArray(body.channels) ? body.channels : [])
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (purpose === 'commercial' && (Array.from(brand).length < 1 || Array.from(brand).length > 40))
      invalid('商业广告剪辑包需要填写品牌', { brand: '1–40 个字' });
    if (purpose === 'commercial' && channels.length < 1)
      invalid('商业广告剪辑包需要填写发布渠道', { channels: '至少 1 个' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.requireEventStaff(c, org, event, actor.user.id, true);
      const packId = randomUUID();
      await c.query(
        `INSERT INTO fan_media_packs(id,org_id,event_id,name,purpose,brand,channels,status,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,'draft',$8)`,
        [packId, org, event, name, purpose, brand, JSON.stringify(channels), actor.user.id],
      );
      const included: string[] = [];
      const excluded: string[] = [];
      const selected = await this.lockPackAssets(c, org, assetIds, event);
      for (const assetId of assetIds) {
        const row = selected.get(assetId);
        if (!row) continue;
        const consent = (await this.consents(c, assetId)).find((item) => item.purpose === purpose);
        const usable = this.facts(
          row,
          consent,
          new Date(),
          this.useRequest(purpose, brand, channels),
        );
        await c.query(
          `INSERT INTO fan_media_pack_items(pack_id,asset_id,excluded_reason) VALUES($1,$2,$3)`,
          [packId, assetId, usable.ok ? '' : usable.reason],
        );
        (usable.ok ? included : excluded).push(assetId);
      }
      await this.ensureFreshSession(c, actor);
      return { id: packId, included, excluded };
    });
  }

  async exportPack(cookie: string | undefined, orgId: string, eventId: string, packId: string) {
    const org = routeId(orgId);
    const event = routeId(eventId);
    const id = routeId(packId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.requireEventStaff(c, org, event, actor.user.id, true);
      const pack = (
        await c.query<Row>(
          'SELECT * FROM fan_media_packs WHERE id=$1 AND org_id=$2 AND event_id=$3 FOR UPDATE',
          [id, org, event],
        )
      ).rows[0];
      if (!pack) throw notFound();
      const items = (
        await c.query<Row>(
          `SELECT i.excluded_reason, a.* , b.display_name, b.note, b.captured_at, b.home_team_name, b.away_team_name, e.name AS event_name
           FROM fan_media_pack_items i
           JOIN fan_media_assets a ON a.id=i.asset_id
           JOIN fan_media_batches b ON b.id=a.batch_id
           LEFT JOIN events e ON e.id=a.event_id
           WHERE i.pack_id=$1 AND a.org_id=$2 AND (a.event_id=$3 OR a.assigned_event_id=$3)
             AND a.trashed_at IS NULL AND a.purged_at IS NULL ORDER BY a.id FOR SHARE OF a`,
          [id, org, event],
        )
      ).rows;
      const now = new Date();
      const ready = [];
      for (const row of items) {
        const consent = (await this.consents(c, row.id)).find(
          (item) => item.purpose === pack.purpose,
        );
        const packChannels = Array.isArray(pack.channels) ? pack.channels.map(String) : [];
        const usable = this.facts(
          row,
          consent,
          now,
          this.useRequest(String(pack.purpose), String(pack.brand || ''), packChannels),
        );
        if (!usable.ok) {
          await c.query(
            'UPDATE fan_media_pack_items SET excluded_reason=$3 WHERE pack_id=$1 AND asset_id=$2',
            [id, row.id, usable.reason],
          );
          continue;
        }
        // A previously excluded file can now be licensed. Protect it as a live
        // pack reference in the same transaction that rechecks the grant.
        if (row.excluded_reason)
          await c.query(
            "UPDATE fan_media_pack_items SET excluded_reason='' WHERE pack_id=$1 AND asset_id=$2",
            [id, row.id],
          );
        ready.push({ row, consent });
      }
      const manifest = {
        name: pack.name,
        purpose: pack.purpose,
        brand: pack.brand,
        channels: pack.channels,
        files: ready.map(({ row, consent }) => ({
          assetId: row.id,
          filename: row.filename,
          byteLength: Number(row.byte_length),
          contentType: row.content_type,
          highlights: row.highlights,
          caption: row.caption,
          creditName: row.credit_name,
          consent: consentDto(consent),
        })),
        note: '已下载到外部设备的副本无法由服务器删除。',
      };
      const total = manifest.files.reduce((sum, file) => sum + file.byteLength, 0);
      let archive: Uint8Array | null = null;
      if (total > 0 && total <= 80 * 1024 * 1024) {
        const store = await this.stores(c);
        const files: { name: string; data: Uint8Array }[] = [
          { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2)) },
        ];
        for (const file of ready) {
          if (!file.row.cos_key) continue;
          files.push({
            name: `${file.row.id.slice(0, 8)}-${String(file.row.filename).replace(/[^\w.\-\u4e00-\u9fff]+/g, '_')}`.slice(
              0,
              80,
            ),
            data: await this.bound(store, file.row).read(
              file.row.cos_key,
              Number(file.row.byte_length),
            ),
          });
        }
        archive = zipStored(files);
      }
      await c.query(
        `UPDATE fan_media_packs SET status=$2, manifest=$3::jsonb, export_error=$4, updated_at=clock_timestamp() WHERE id=$1`,
        [
          id,
          'ready',
          JSON.stringify({ ...manifest, bundled: !!archive, totalBytes: total }),
          archive ? '' : total ? '文件较大，请逐份下载原片' : '',
        ],
      );
      await c.query(
        `INSERT INTO fan_media_downloads(id,org_id,pack_id,actor_id,purpose) VALUES($1,$2,$3,$4,$5)`,
        [randomUUID(), org, id, actor.user.id, pack.purpose],
      );
      await this.ensureFreshSession(c, actor);
      return {
        manifest,
        archive,
        message: archive ? '' : total ? '文件较大，请逐份下载原片' : '剪辑包里没有可导出的原片',
      };
    });
  }

  async saveSettings(cookie: string | undefined, orgId: string, raw: unknown) {
    const org = routeId(orgId);
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const number = (key: string, min: number, max: number) => {
      const value = body[key];
      if (!Number.isInteger(value) || (value as number) < min || (value as number) > max)
        invalid('配置超出允许范围', { [key]: `${min}–${max}` });
      return value as number;
    };
    const imageMaxBytes = number('imageMaxBytes', 1024, 20 * 1024 * 1024);
    const videoMaxBytes = number('videoMaxBytes', 1024 * 1024, 2 * 1024 * 1024 * 1024);
    const maxFilesPerBatch = number('maxFilesPerBatch', 1, 30);
    const orgQuotaBytes = number('orgQuotaBytes', 1024 * 1024, 2 * 1024 * 1024 * 1024 * 1024);
    const retentionDays = number('retentionDays', 7, 3650);
    const promoDays = number('promoDays', 1, 3650);
    const commercialDays = number('commercialDays', 1, 3650);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const membership = (
        await c.query<Row>(
          `SELECT role FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'`,
          [org, actor.user.id],
        )
      ).rows[0];
      if (!membership || !['ORG_OWNER', 'ORG_ADMIN'].includes(membership.role))
        throw new ApiError(403, 'FORBIDDEN', '只有机构管理员可以修改素材配置');
      await c.query(
        `INSERT INTO fan_media_settings(org_id,image_max_bytes,video_max_bytes,max_files_per_batch,org_quota_bytes,retention_days,promo_days,commercial_days,terms_version,terms_promo,terms_commercial,updated_at,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,clock_timestamp(),$12)
         ON CONFLICT (org_id) DO UPDATE SET image_max_bytes=$2, video_max_bytes=$3, max_files_per_batch=$4, org_quota_bytes=$5,
           retention_days=$6, promo_days=$7, commercial_days=$8, terms_version=$9, terms_promo=$10, terms_commercial=$11,
           updated_at=clock_timestamp(), updated_by=$12`,
        [
          org,
          imageMaxBytes,
          videoMaxBytes,
          maxFilesPerBatch,
          orgQuotaBytes,
          retentionDays,
          promoDays,
          commercialDays,
          FAN_MEDIA_DEFAULTS.termsVersion,
          FAN_MEDIA_DEFAULTS.termsPromo,
          FAN_MEDIA_DEFAULTS.termsCommercial,
          actor.user.id,
        ],
      );
      await this.audit(
        c,
        actor.user.id,
        org,
        'fan_media.settings_updated',
        'fan_media_settings',
        org,
        {},
      );
      await this.ensureFreshSession(c, actor);
      return settingsFrom(
        (await c.query<Row>('SELECT * FROM fan_media_settings WHERE org_id=$1', [org])).rows[0],
      );
    });
  }

  async readSettings(cookie: string | undefined, orgId: string) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const membership = (
        await c.query<Row>(
          `SELECT 1 FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'`,
          [org, actor.user.id],
        )
      ).rows[0];
      if (!membership) throw notFound();
      const row = (await c.query<Row>('SELECT * FROM fan_media_settings WHERE org_id=$1', [org]))
        .rows[0];
      await this.ensureFreshSession(c, actor);
      return settingsFrom(row);
    });
  }

  async withdrawals(cookie: string | undefined, orgId: string) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const membership = (
        await c.query<Row>(
          `SELECT role FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'`,
          [org, actor.user.id],
        )
      ).rows[0];
      if (
        !membership ||
        !['ORG_OWNER', 'ORG_ADMIN', 'EVENT_MANAGER', 'REVIEWER'].includes(membership.role)
      )
        throw notFound();
      const rows = (
        await c.query<Row>(
          `SELECT w.*, a.filename FROM fan_media_withdrawals w JOIN fan_media_assets a ON a.id=w.asset_id
           WHERE w.org_id=$1 ORDER BY w.created_at DESC LIMIT 80`,
          [org],
        )
      ).rows;
      await this.ensureFreshSession(c, actor);
      return {
        items: rows.map((row) => ({
          id: row.id,
          assetId: row.asset_id,
          filename: row.filename,
          purpose: row.purpose,
          reason: row.reason,
          status: row.status,
          resolution: row.resolution,
          createdAt: row.created_at,
          externalCopies: '已经下载到外部设备的副本无法由服务器删除',
        })),
      };
    });
  }

  async resolveWithdrawal(
    cookie: string | undefined,
    orgId: string,
    withdrawalId: string,
    raw: unknown,
  ) {
    const org = routeId(orgId);
    const id = routeId(withdrawalId);
    const { reason } = parseFanCommand(raw, ['resolve']);
    if (Array.from(reason).length < 2) invalid('请填写处理说明', { reason: '至少 2 个字' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const membership = (
        await c.query<Row>(
          `SELECT role FROM organization_memberships WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'`,
          [org, actor.user.id],
        )
      ).rows[0];
      if (!membership || !['ORG_OWNER', 'ORG_ADMIN', 'EVENT_MANAGER'].includes(membership.role))
        throw new ApiError(403, 'FORBIDDEN', '没有处理撤回申请的权限');
      const updated = await c.query(
        `UPDATE fan_media_withdrawals SET status='resolved', resolution=$3, resolved_by=$4, updated_at=clock_timestamp()
         WHERE id=$1 AND org_id=$2 AND status IN ('open','paused')`,
        [id, org, reason, actor.user.id],
      );
      if (!updated.rowCount) throw notFound();
      await this.audit(
        c,
        actor.user.id,
        org,
        'fan_media.withdrawal_resolved',
        'fan_media_withdrawal',
        id,
        {},
      );
      await this.ensureFreshSession(c, actor);
      return { id, status: 'resolved' };
    });
  }

  async ownerContent(cookie: string | undefined, assetId: string) {
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.one(
        c,
        'WHERE a.id=$1 AND a.contributor_id=$2 AND a.trashed_at IS NULL FOR SHARE OF a',
        [id, actor.user.id],
      );
      if (
        !row ||
        !row.cos_key ||
        row.duplicate_record ||
        row.status === 'uploading' ||
        row.purged_at
      )
        throw notFound();
      if (Number(row.byte_length) > 12 * 1024 * 1024)
        throw new ApiError(413, 'FAN_MEDIA_TOO_LARGE', '文件较大，请在管理后台下载原片');
      const store = this.bound(await this.stores(c), row);
      const body = await store.read(row.cos_key, Number(row.byte_length));
      await this.ensureFreshSession(c, actor);
      return {
        filename: row.filename as string,
        contentType: (row.content_type as string) || 'application/octet-stream',
        body,
      };
    });
  }

  async preview(cookie: string | undefined, orgId: string, eventId: string, assetId: string) {
    const org = routeId(orgId);
    const event = routeId(eventId);
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      await this.requireEventStaff(c, org, event, actor.user.id, false);
      const role = await this.role(c, org, event, actor.user.id);
      if (role !== 'admin' && role !== 'review') throw notFound();
      const row = await this.one(
        c,
        'WHERE a.id=$1 AND a.org_id=$2 AND (a.event_id=$3 OR a.assigned_event_id=$3) AND a.trashed_at IS NULL FOR SHARE OF a',
        [id, org, event],
      );
      if (
        !row ||
        !row.cos_key ||
        row.duplicate_record ||
        ['uploading', 'withdrawn'].includes(row.status) ||
        row.purged_at
      )
        throw notFound();
      const store = this.bound(await this.stores(c), row);
      const file = await this.deliver(store, row);
      await this.audit(c, actor.user.id, org, 'fan_media.preview', 'fan_media_asset', id, {});
      await this.ensureFreshSession(c, actor);
      return file;
    });
  }

  private async deliver(store: FanObjectStore, row: Row) {
    const bytes = Number(row.byte_length);
    const filename = row.filename as string;
    const contentType = (row.content_type as string) || 'application/octet-stream';
    if (row.kind === 'video' || bytes > 8 * 1024 * 1024) {
      const redirect = await store.signedGet(row.cos_key, 600);
      if (redirect) return { filename, contentType, redirect, byteLength: bytes };
    }
    return { filename, contentType, body: await store.read(row.cos_key, bytes) };
  }

  private async intakeOrg(c: PoolClient) {
    const row = (
      await c.query<Row>(
        'SELECT org_id, auto_when_single_org FROM fan_media_intake WHERE singleton=true FOR SHARE',
      )
    ).rows[0];
    const missing = '还没有设置素材接收机构。请管理员在后台素材库完成配置后再上传。';
    if (!row) throw new ApiError(409, 'INTAKE_UNCONFIGURED', missing);
    if (row.org_id) {
      const org = await c.query(
        `SELECT id FROM organizations WHERE id=$1 AND status='ACTIVE' FOR SHARE`,
        [row.org_id],
      );
      if (!org.rowCount)
        throw new ApiError(409, 'INTAKE_UNCONFIGURED', '素材接收机构已停用。请管理员重新配置。');
      return String(row.org_id);
    }
    if (row.auto_when_single_org) {
      const orgs = await c.query(`SELECT id FROM organizations WHERE status='ACTIVE'`);
      if (orgs.rowCount === 1) return String(orgs.rows[0].id);
    }
    throw new ApiError(409, 'INTAKE_UNCONFIGURED', missing);
  }

  private async directLimits(cookie: string | undefined) {
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const orgId = await this.intakeOrg(c);
      const row = (await c.query<Row>('SELECT * FROM fan_media_settings WHERE org_id=$1', [orgId]))
        .rows[0];
      await this.ensureFreshSession(c, actor);
      return {
        ...settingsFrom(row),
        eventId: null,
        publicationId: null,
        eventName: '',
        direct: true,
      };
    });
  }

  private orgMediaRole(role: string) {
    if (['ORG_OWNER', 'ORG_ADMIN'].includes(role)) return 'admin' as const;
    if (['EVENT_MANAGER', 'REVIEWER'].includes(role)) return 'review' as const;
    if (role === 'STREAMER') return 'edit' as const;
    return null;
  }

  // An event assignment cannot reactivate a disabled organization or membership.
  private async libraryRole(c: PoolClient, org: string, actor: Actor) {
    const member = await this.lockOrganization(c, actor, org);
    return this.orgMediaRole(member.role);
  }

  private shanghaiBounds(query: Record<string, string>) {
    const shifted = new Date(Date.now() + 8 * 3600000);
    const startOf = (offset: number) =>
      new Date(
        Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + offset) -
          8 * 3600000,
      ).toISOString();
    if (query.range === 'today') return { start: startOf(0), end: startOf(1) };
    if (query.range === 'yesterday') return { start: startOf(-1), end: startOf(0) };
    if (query.range === '7') return { start: startOf(-6), end: startOf(1) };
    if (query.range === '30') return { start: startOf(-29), end: startOf(1) };
    if (!query.from && !query.to) return null;
    const parse = (value: string, field: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid('日期无效', { [field]: '请使用 YYYY-MM-DD' });
      const [year, month, day] = value.split('-').map(Number);
      const date = new Date(Date.UTC(year!, month! - 1, day!) - 8 * 3600000);
      if (!Number.isFinite(date.getTime())) invalid('日期无效', { [field]: '请使用 YYYY-MM-DD' });
      return date;
    };
    const start = query.from ? parse(query.from, 'from') : parse('2020-01-01', 'from');
    const end = query.to ? parse(query.to, 'to') : new Date();
    if (end.getTime() + 86400000 <= start.getTime())
      invalid('日期范围无效', { to: '结束日期不能早于开始日期' });
    return { start: start.toISOString(), end: new Date(end.getTime() + 86400000).toISOString() };
  }

  async readIntake(cookie: string | undefined, orgId: string) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const operator = await governanceOperator(c, actor.user.id);
      const role = operator ? null : await this.libraryRole(c, org, actor);
      if (!role && !operator) throw notFound();
      const intake = (
        await c.query<Row>(
          `SELECT i.org_id, i.auto_when_single_org, o.name
           FROM fan_media_intake i LEFT JOIN organizations o ON o.id=i.org_id
           WHERE i.singleton=true`,
        )
      ).rows[0];
      const active = Number(
        (await c.query<Row>(`SELECT count(*)::text AS n FROM organizations WHERE status='ACTIVE'`))
          .rows[0]?.n ?? '0',
      );
      await this.ensureFreshSession(c, actor);
      const receiving = intake?.org_id === org || (intake?.auto_when_single_org && active === 1);
      return {
        configured:
          Boolean(intake?.org_id) || Boolean(intake?.auto_when_single_org && active === 1),
        receivesHere: receiving,
        orgId: operator || receiving ? intake?.org_id || null : null,
        orgName: operator || (receiving && intake?.org_id === org) ? intake?.name || '' : '',
        autoWhenSingleOrg: Boolean(intake?.auto_when_single_org),
        activeOrganizations: active,
        canEdit: operator || (role === 'admin' && active === 1),
      };
    });
  }

  async saveIntake(cookie: string | undefined, raw: unknown) {
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const auto = body.autoWhenSingleOrg === true;
    const orgId =
      body.orgId === undefined || body.orgId === null || body.orgId === ''
        ? null
        : routeId(String(body.orgId));
    if (auto && orgId) invalid('请只选择一种接收方式', { orgId: '自动归属和指定机构不能同时开启' });
    if (!auto && !orgId) invalid('请选择接收机构', { orgId: '或开启单机构自动归属' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const operator = await governanceOperator(c, actor.user.id);
      const active = await c.query<Row>(
        `SELECT id FROM organizations WHERE status='ACTIVE' ORDER BY id`,
      );
      if (!operator) {
        if (active.rowCount !== 1)
          throw new ApiError(403, 'FORBIDDEN', '多机构环境需由平台管理员指定接收机构');
        const only = String(active.rows[0]?.id);
        const role = await this.libraryRole(c, only, actor);
        if (role !== 'admin' || (orgId && orgId !== only))
          throw new ApiError(403, 'FORBIDDEN', '只能把本机构设为素材接收机构');
      } else if (orgId) {
        const found = active.rows.some((row) => row.id === orgId);
        if (!found) throw notFound();
      }
      await c.query(
        `UPDATE fan_media_intake SET org_id=$1, auto_when_single_org=$2, updated_at=clock_timestamp(), updated_by=$3 WHERE singleton=true`,
        [auto ? null : orgId, auto, actor.user.id],
      );
      await this.ensureFreshSession(c, actor);
      return { orgId: auto ? null : orgId, autoWhenSingleOrg: auto };
    });
  }

  // User-specific collections are deliberately separate from shared asset metadata.
  async workbench(cookie: string | undefined, orgId: string) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const role = await this.libraryRole(c, org, actor);
      const events = (
        await c.query(
          `SELECT e.id, e.name,
           ($3 OR ($4 AND s.role IN ('EVENT_MANAGER','REVIEWER'))) AS "canAssign"
           FROM events e LEFT JOIN event_staff s ON s.org_id=e.org_id AND s.event_id=e.id
             AND s.user_id=$2 AND s.status='ACTIVE'
           WHERE e.org_id=$1 AND ($3 OR s.role IN ('EVENT_MANAGER','REVIEWER','STREAMER'))
           ORDER BY e.start_date DESC,e.id`,
          [org, actor.user.id, role === 'admin', role === 'review'],
        )
      ).rows;
      if (!role && !events.length) throw notFound();
      const packs = role
        ? (
            await c.query(
              `SELECT p.id,p.name,p.purpose,p.brand,p.channels,
          ARRAY(SELECT i.asset_id FROM fan_media_pack_items i JOIN fan_media_assets a ON a.id=i.asset_id
            WHERE i.pack_id=p.id AND i.excluded_reason='' AND a.org_id=$1 AND a.purged_at IS NULL AND a.trashed_at IS NULL AND a.status<>'withdrawn') AS "assetIds"
          FROM fan_media_packs p WHERE p.org_id=$1 AND p.event_id IS NULL
            AND p.created_by=$2 AND p.status='draft' ORDER BY p.updated_at DESC,p.id`,
              [org, actor.user.id],
            )
          ).rows
        : [];
      // A download audit proves that a transfer was requested, not that a local save finished.
      const downloads = (
        await c.query(
          `SELECT d.asset_id AS "assetId",max(d.created_at) AS "requestedAt" FROM fan_media_downloads d
         JOIN fan_media_assets a ON a.id=d.asset_id AND a.org_id=d.org_id
         WHERE d.org_id=$1 AND d.actor_id=$2 AND a.purged_at IS NULL AND a.trashed_at IS NULL AND
         ($3 OR EXISTS (SELECT 1 FROM event_staff s WHERE s.org_id=$1 AND s.event_id IN (a.event_id,a.assigned_event_id)
           AND s.user_id=$2 AND s.status='ACTIVE' AND s.role IN ('EVENT_MANAGER','REVIEWER','STREAMER')))
         GROUP BY d.asset_id ORDER BY max(d.created_at) DESC LIMIT 100`,
          [org, actor.user.id, Boolean(role)],
        )
      ).rows;
      await this.ensureFreshSession(c, actor);
      return { events, packs, downloads, archiveEnabled: role === 'admin' };
    });
  }

  private async libraryScope(c: PoolClient, org: string, actor: Actor) {
    const role = await this.libraryRole(c, org, actor);
    const assignments = role
      ? []
      : (
          await c.query<{ event_id: string; role: string }>(
            `SELECT event_id,role FROM event_staff WHERE org_id=$1 AND user_id=$2 AND status='ACTIVE'
         AND role IN ('EVENT_MANAGER','REVIEWER','STREAMER') FOR SHARE`,
            [org, actor.user.id],
          )
        ).rows;
    if (!role && !assignments.length) throw notFound();
    return { role, assignments };
  }

  async projects(cookie: string | undefined, orgId: string, expectedUser: string | undefined) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== expectedUser)
        throw new ApiError(
          403,
          'PROJECT_ACCOUNT_CHANGED',
          '当前账号已切换，请确认登录身份后再操作',
        );
      const { role, assignments } = await this.libraryScope(c, org, actor);
      const projects = await readProjects(
        c,
        org,
        actor.user.id,
        role ? null : assignments.map((s) => s.event_id),
      );
      await this.ensureFreshSession(c, actor);
      return { projects };
    });
  }

  async saveProject(
    cookie: string | undefined,
    orgId: string,
    raw: unknown,
    expectedUser: string | undefined,
  ) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if (actor.user.id !== expectedUser)
        throw new ApiError(
          403,
          'PROJECT_ACCOUNT_CHANGED',
          '当前账号已切换，请确认登录身份后再操作',
        );
      const { role, assignments } = await this.libraryScope(c, org, actor);
      const project = await writeProject(
        c,
        org,
        actor.user.id,
        role ? null : assignments.map((s) => s.event_id),
        parseProject(raw),
      );
      await this.ensureFreshSession(c, actor);
      return project;
    });
  }

  async library(cookie: string | undefined, orgId: string, raw: unknown) {
    const org = routeId(orgId);
    const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const query = Object.fromEntries(
      Object.entries(source).map(([key, value]) => [key, typeof value === 'string' ? value : '']),
    );
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const { role, assignments } = await this.libraryScope(c, org, actor);
      const reviewers = new Set(
        assignments.filter((s) => s.role !== 'STREAMER').map((s) => s.event_id),
      );
      const values: unknown[] = [org];
      const filters = [
        `a.org_id=$1`,
        `a.status <> 'uploading'`,
        `a.purged_at IS NULL`,
        `a.trashed_at IS NULL`,
      ];
      if (!role) {
        values.push(assignments.map((s) => s.event_id));
        filters.push(`COALESCE(a.event_id,a.assigned_event_id) = ANY($2::uuid[])`);
      }
      // Refresh selected originals beyond the bounded workbench window.
      // Intersect with all visibility filters and current grants below.
      if (Object.hasOwn(source, 'ids')) {
        if (role !== 'admin') throw forbidden();
        const ids = query.ids?.split(',') ?? [];
        if (!query.ids || ids.length > 80) invalid('每次请核验 1 至 80 份原片');
        values.push(ids.map((id) => routeId(id)));
        filters.push(`a.id = ANY($${values.length}::uuid[])`);
      }
      if (query.source === 'DIRECT' || query.source === 'EVENT') {
        values.push(query.source);
        filters.push(`a.source=$${values.length}`);
      }
      if (query.kind === 'image' || query.kind === 'video') {
        values.push(query.kind);
        filters.push(`a.kind=$${values.length}`);
      }
      if (query.status) {
        values.push(query.status);
        filters.push(`a.status=$${values.length}`);
      }
      if (query.consent === 'promo' || query.consent === 'commercial' || query.consent === 'none') {
        if (query.consent === 'none')
          filters.push(
            `NOT EXISTS (SELECT 1 FROM fan_media_consents consent WHERE consent.asset_id=a.id AND consent.status='active' AND consent.expires_at>clock_timestamp())`,
          );
        else {
          values.push(query.consent);
          filters.push(
            `EXISTS (SELECT 1 FROM fan_media_consents consent WHERE consent.asset_id=a.id AND consent.purpose=$${values.length} AND consent.status='active' AND consent.expires_at>clock_timestamp())`,
          );
        }
      }
      if (query.q) {
        values.push(`%${query.q.slice(0, 80)}%`);
        filters.push(
          `(a.filename ILIKE $${values.length} OR a.credit_name ILIKE $${values.length} OR u.display_name ILIKE $${values.length} OR a.id::text ILIKE $${values.length})`,
        );
      }
      const bounds = this.shanghaiBounds(query);
      if (bounds) {
        values.push(bounds.start, bounds.end);
        filters.push(
          `a.uploaded_at >= $${values.length - 1}::timestamptz AND a.uploaded_at < $${values.length}::timestamptz`,
        );
      }
      if (query.before) {
        values.push(routeId(query.before));
        filters.push(`(COALESCE(a.uploaded_at,'-infinity'),a.id) <
          (SELECT COALESCE(prev.uploaded_at,'-infinity'),prev.id FROM fan_media_assets prev
            WHERE prev.id=$${values.length} AND prev.org_id=$1 AND prev.status<>'uploading' AND prev.purged_at IS NULL AND prev.trashed_at IS NULL
            ${role ? '' : 'AND COALESCE(prev.event_id,prev.assigned_event_id) = ANY($2::uuid[])'})`);
      }
      const rows = (
        await c.query<Row>(
          `${ASSET_COLS} ${ASSET_FROM} WHERE ${filters.join(' AND ')} ORDER BY a.uploaded_at DESC NULLS LAST, a.id DESC LIMIT 81`,
          values,
        )
      ).rows;
      const page = rows.slice(0, 80);
      const grants = (
        await c.query<Row>(
          'SELECT * FROM fan_media_consents WHERE org_id=$1 AND asset_id=ANY($2::uuid[])',
          [org, page.map((r) => r.id)],
        )
      ).rows;
      const now = new Date();
      const items = page.map((row) => {
        const consents = grants.filter((x) => x.asset_id === row.id);
        const promo = consents.find((x) => x.purpose === 'promo');
        const commercial = consents.find((x) => x.purpose === 'commercial');
        return {
          ...assetDto(row, consents),
          canDownloadForEditing: canDownloadForEditing(row, role),
          canReview:
            row.contributor_id !== actor.user.id &&
            row.status !== 'withdrawn' &&
            (role === 'admin' ||
              role === 'review' ||
              reviewers.has(row.event_id || row.assigned_event_id)),
          promoUse: this.facts(row, promo, now),
          commercialUse: this.facts(row, commercial, now, {
            brand: commercial?.brand || '',
            channels: commercial?.channels || [],
          }),
        };
      });
      await this.ensureFreshSession(c, actor);
      return {
        items,
        role: role || 'event',
        nextCursor: rows.length > 80 ? page.at(-1)?.id : null,
      };
    });
  }

  private async libraryAsset(
    c: PoolClient,
    org: string,
    assetId: string,
    actor: Actor,
    operation: 'read' | 'review' | 'assign' | 'internal_edit',
  ) {
    const role = await this.libraryRole(c, org, actor);
    if (operation === 'internal_edit' && role !== 'admin') throw notFound();
    if (operation === 'assign' && !role) throw notFound();
    if (role === 'edit' && operation !== 'read')
      throw new ApiError(403, 'FORBIDDEN', '剪辑人员不能审核入库');
    const row = await this.one(c, 'WHERE a.id=$1 AND a.org_id=$2 FOR UPDATE OF a', [assetId, org]);
    if (!row || row.purged_at || row.trashed_at || row.status === 'uploading') throw notFound();
    if (operation !== 'read' && row.status === 'withdrawn') throw notFound();
    if (operation === 'internal_edit' && !canDownloadForEditing(row, role))
      throw new ApiError(403, 'FORBIDDEN', '该素材当前不可下载剪辑');
    if (operation === 'review' && row.contributor_id === actor.user.id) throw notFound();
    if (!role) {
      const eventId = row.event_id || row.assigned_event_id;
      if (!eventId) throw notFound();
      await this.requireEventStaff(c, org, eventId, actor.user.id, operation === 'read');
    }
    return row;
  }

  async reviewLibrary(cookie: string | undefined, orgId: string, assetId: string, raw: unknown) {
    const org = routeId(orgId);
    const id = routeId(assetId);
    const { command, reason } = parseFanCommand(raw, REVIEW);
    if (['return', 'reject', 'block_people'].includes(command) && Array.from(reason).length < 2)
      invalid('请填写原因', { reason: '至少 2 个字，投稿人会看到' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.libraryAsset(c, org, id, actor, 'review');
      const result = await this.applyReview(c, actor.user.id, org, id, row, command, reason);
      await this.ensureFreshSession(c, actor);
      return result;
    });
  }

  private async applyReview(
    c: PoolClient,
    userId: string,
    org: string,
    id: string,
    row: Row,
    command: string,
    reason: string,
  ) {
    if (
      ['approve', 'return', 'reject'].includes(command) &&
      !['pending_review', 'needs_changes'].includes(row.status)
    )
      invalid('当前状态不能这样审核', { command: '请刷新后再看' });
    const next =
      command === 'approve'
        ? 'accepted'
        : command === 'return'
          ? 'needs_changes'
          : command === 'reject'
            ? 'rejected'
            : command === 'adopt'
              ? 'adopted'
              : row.status;
    if (command === 'adopt' && !['accepted', 'adopted'].includes(row.status))
      invalid('只有已入库的素材可以标记采用');
    if (command === 'clear_people' || command === 'block_people') {
      await c.query(
        `UPDATE fan_media_assets SET people_clearance=$2, updated_at=clock_timestamp() WHERE id=$1`,
        [id, command === 'clear_people' ? 'cleared' : 'blocked'],
      );
    } else {
      await c.query(
        `UPDATE fan_media_assets SET status=$2, review_note=$3, reviewed_by=$4, reviewed_at=clock_timestamp(), updated_at=clock_timestamp() WHERE id=$1`,
        [id, next, reason, userId],
      );
    }
    await c.query(
      `INSERT INTO fan_media_reviews(id,asset_id,org_id,actor_id,action,reason) VALUES($1,$2,$3,$4,$5,$6)`,
      [randomUUID(), id, org, userId, command, reason],
    );
    await this.audit(c, userId, org, 'fan_media.reviewed', 'fan_media_asset', id, { command });
    return assetDto(mustRow(await this.one(c, 'WHERE a.id=$1', [id])), await this.consents(c, id));
  }

  // A proxy fallback must never expose an asset that has lost preview access.
  private async libraryPreviewAsset(c: PoolClient, org: string, id: string, actor: Actor) {
    const row = await this.libraryAsset(c, org, id, actor, 'read');
    if (
      !['pending_review', 'needs_changes', 'accepted', 'adopted', 'rejected'].includes(
        row.status,
      ) ||
      !['not_required', 'pending', 'cleared'].includes(row.people_clearance) ||
      row.duplicate_record ||
      !row.cos_key ||
      !row.sha256 ||
      Number(row.bytes_received) !== Number(row.byte_length)
    )
      throw notFound();
    return row;
  }

  async previewLibrary(cookie: string | undefined, orgId: string, assetId: string) {
    const org = routeId(orgId);
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.libraryPreviewAsset(c, org, id, actor);
      const store = this.bound(await this.stores(c), row);
      const file = await this.deliver(store, row);
      await this.audit(c, actor.user.id, org, 'fan_media.preview', 'fan_media_asset', id, {});
      await this.ensureFreshSession(c, actor);
      return file;
    });
  }

  async previewProxy(cookie: string | undefined, orgId: string, assetId: string) {
    const org = routeId(orgId);
    const id = routeId(assetId);
    const source = await this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.libraryPreviewAsset(c, org, id, actor);
      // Rejected submissions may still be inspected through the review preview.
      if (row.status === 'rejected') throw notFound();
      const byteLength = Number(row.byte_length);
      const supported =
        row.kind === 'video' && ['video/mp4', 'video/quicktime'].includes(row.content_type);
      const store = supported ? this.bound(await this.stores(c), row) : null;
      if (store)
        await this.audit(c, actor.user.id, org, 'fan_media.preview', 'fan_media_asset', id, {
          proxy: true,
        });
      await this.ensureFreshSession(c, actor);
      return (
        store && {
          org,
          id,
          userId: actor.user.id,
          sessionId: actor.sessionId,
          store,
          byteLength,
          key: String(row.cos_key),
          sha256: String(row.sha256),
        }
      );
    });
    // Never hold the asset lock or a pool connection while reading COS or encoding.
    return source ? this.previews.get(source) : 204;
  }

  async originalLibrary(
    cookie: string | undefined,
    orgId: string,
    assetId: string,
    query: Record<string, unknown>,
  ) {
    const purpose = query.purpose;
    if (purpose !== 'internal_edit' && purpose !== 'promo' && purpose !== 'commercial')
      invalid('请选择原片取用用途', { purpose: 'internal_edit、promo 或 commercial' });
    if (purpose === 'internal_edit' && Object.keys(query).some((key) => key !== 'purpose'))
      invalid('内部剪辑下载不能同时指定对外用途');
    const brand = typeof query.brand === 'string' ? query.brand.trim() : '';
    const channels = (Array.isArray(query.channel) ? query.channel : [query.channel])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
    const org = routeId(orgId);
    const id = routeId(assetId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.libraryAsset(
        c,
        org,
        id,
        actor,
        purpose === 'internal_edit' ? 'internal_edit' : 'read',
      );
      if (!row.cos_key) throw notFound();
      if (purpose !== 'internal_edit') {
        const consent = (await this.consents(c, id)).find((item) => item.purpose === purpose);
        const usable = this.facts(
          row,
          consent,
          new Date(),
          this.useRequest(purpose, brand, channels),
        );
        if (!usable.ok) throw new ApiError(403, 'FAN_MEDIA_NOT_LICENSED', usable.reason);
      }
      const store = this.bound(await this.stores(c), row);
      const file = await this.deliver(store, row);
      await c.query(
        `INSERT INTO fan_media_downloads(id,org_id,asset_id,actor_id,purpose) VALUES($1,$2,$3,$4,$5)`,
        // Use the existing owner code for organization retrieval, never as an upload grant.
        [randomUUID(), org, id, actor.user.id, purpose === 'internal_edit' ? 'owner' : purpose],
      );
      await this.audit(c, actor.user.id, org, 'fan_media.downloaded', 'fan_media_asset', id, {
        purpose,
      });
      await this.ensureFreshSession(c, actor);
      return file;
    });
  }

  async assignLibrary(cookie: string | undefined, orgId: string, assetId: string, raw: unknown) {
    const org = routeId(orgId);
    const id = routeId(assetId);
    const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const eventId = routeId(String(body.eventId || ''));
    const matchId = body.matchId ? routeId(String(body.matchId)) : null;
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const row = await this.libraryAsset(c, org, id, actor, 'assign');
      if (row.source !== 'DIRECT') invalid('赛事投稿已经关联赛事', { eventId: '不用再次绑定' });
      // Library moderation does not grant access to the entire event directory.
      // Reassignment removes the item from its prior event as well.
      const affected = [
        ...new Set<string>([eventId, ...(row.assigned_event_id ? [row.assigned_event_id] : [])]),
      ];
      const role = await this.libraryRole(c, org, actor);
      const events =
        role === 'admin'
          ? await c.query(
              'SELECT id FROM events WHERE org_id=$1 AND id=ANY($2::uuid[]) FOR SHARE',
              [org, affected],
            )
          : await c.query(
              `SELECT event_id FROM event_staff WHERE org_id=$1 AND event_id=ANY($2::uuid[])
            AND user_id=$3 AND status='ACTIVE' AND role IN ('EVENT_MANAGER','REVIEWER') FOR SHARE`,
              [org, affected, actor.user.id],
            );
      if (events.rowCount !== affected.length) throw notFound();
      if (matchId) {
        const match = await c.query(
          `SELECT id FROM matches WHERE org_id=$1 AND event_id=$2 AND id=$3`,
          [org, eventId, matchId],
        );
        if (!match.rowCount) throw notFound();
      }
      await c.query(
        `UPDATE fan_media_assets SET assigned_event_id=$2, assigned_match_id=$3, assigned_at=clock_timestamp(), assigned_by=$4, updated_at=clock_timestamp() WHERE id=$1`,
        [id, eventId, matchId, actor.user.id],
      );
      await this.audit(c, actor.user.id, org, 'fan_media.assigned', 'fan_media_asset', id, {
        eventId,
      });
      await this.ensureFreshSession(c, actor);
      return assetDto(
        mustRow(await this.one(c, 'WHERE a.id=$1', [id])),
        await this.consents(c, id),
      );
    });
  }

  async createLibraryPack(cookie: string | undefined, orgId: string, raw: unknown) {
    const org = routeId(orgId);
    const source =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const { packId: target, ...fields } = source;
    const existing = target === undefined ? null : routeId(String(target));
    const { body } = parseFanCommand({ ...fields, command: 'create' }, ['create']);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const purpose = body.purpose === 'commercial' || body.purpose === 'promo' ? body.purpose : null;
    const assetIds = Array.isArray(body.assetIds)
      ? [...new Set(body.assetIds.map((item) => routeId(String(item))))]
      : [];
    if (Array.from(name).length < 1 || Array.from(name).length > 40)
      invalid('请填写剪辑包名称', { name: '1–40 个字' });
    if (!purpose) invalid('请选择剪辑用途', { purpose: '宣传或商业广告' });
    if (!assetIds.length || assetIds.length > 100) invalid('请选择要放入剪辑包的素材');
    const brand =
      purpose === 'commercial' && typeof body.brand === 'string' ? body.brand.trim() : '';
    const channels = (Array.isArray(body.channels) ? body.channels : [])
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (purpose === 'commercial' && (Array.from(brand).length < 1 || Array.from(brand).length > 40))
      invalid('商业广告剪辑包需要填写品牌', { brand: '1–40 个字' });
    if (purpose === 'commercial' && channels.length < 1)
      invalid('商业广告剪辑包需要填写发布渠道', { channels: '至少 1 个' });
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      const role = await this.libraryRole(c, org, actor);
      if (!role) throw notFound();
      const packId = existing || randomUUID();
      if (existing) {
        const pack = (
          await c.query<Row>(
            `SELECT purpose,brand,channels FROM fan_media_packs WHERE id=$1 AND org_id=$2
           AND created_by=$3 AND event_id IS NULL AND status='draft' FOR UPDATE`,
            [packId, org, actor.user.id],
          )
        ).rows[0];
        if (!pack) throw notFound();
        if (
          pack.purpose !== purpose ||
          pack.brand !== brand ||
          JSON.stringify(pack.channels) !== JSON.stringify(channels)
        )
          invalid('请使用原剪辑包的用途、品牌和渠道');
        await c.query('UPDATE fan_media_packs SET updated_at=clock_timestamp() WHERE id=$1', [
          packId,
        ]);
      } else
        await c.query(
          `INSERT INTO fan_media_packs(id,org_id,event_id,name,purpose,brand,channels,status,created_by)
         VALUES($1,$2,NULL,$3,$4,$5,$6::jsonb,'draft',$7)`,
          [packId, org, name, purpose, brand, JSON.stringify(channels), actor.user.id],
        );
      const included: string[] = [];
      const excluded: { id: string; reason: string }[] = [];
      const selected = await this.lockPackAssets(c, org, assetIds, null);
      for (const assetId of assetIds) {
        const row = selected.get(assetId);
        if (!row) {
          excluded.push({ id: assetId, reason: '素材不可用' });
          continue;
        }
        const consent = (await this.consents(c, assetId)).find((item) => item.purpose === purpose);
        const usable = this.facts(
          row,
          consent,
          new Date(),
          this.useRequest(purpose, brand, channels),
        );
        await c.query(
          `INSERT INTO fan_media_pack_items(pack_id,asset_id,excluded_reason) VALUES($1,$2,$3) ON CONFLICT (pack_id,asset_id) DO UPDATE SET excluded_reason=EXCLUDED.excluded_reason`,
          [packId, assetId, usable.ok ? '' : usable.reason],
        );
        if (usable.ok) included.push(assetId);
        else excluded.push({ id: assetId, reason: usable.reason });
      }
      await this.ensureFreshSession(c, actor);
      return { id: packId, included, excluded };
    });
  }

  private async asMediaAdmin<T>(
    cookie: string | undefined,
    orgId: string,
    work: (c: PoolClient, org: string, user: string) => Promise<T>,
  ) {
    const org = routeId(orgId);
    return this.transaction(async (c) => {
      const actor = await this.lockActor(c, cookie);
      if ((await this.libraryRole(c, org, actor)) !== 'admin') throw forbidden();
      const result = await work(c, org, actor.user.id);
      await this.ensureFreshSession(c, actor);
      return result;
    });
  }

  archiveList(cookie: string | undefined, orgId: string, raw: unknown) {
    return this.asMediaAdmin(cookie, orgId, (c, org, user) =>
      archiveList(c, org, user, raw, this.facts.bind(this)),
    );
  }

  archiveCommand(cookie: string | undefined, orgId: string, raw: unknown) {
    return this.asMediaAdmin(cookie, orgId, (c, org, user) => archiveCommand(c, org, user, raw));
  }

  archiveHistory(cookie: string | undefined, orgId: string, raw: unknown) {
    return this.asMediaAdmin(cookie, orgId, (c, org, user) => archiveHistory(c, org, user, raw));
  }

  trashList(cookie: string | undefined, orgId: string, raw: unknown) {
    return this.asMediaAdmin(cookie, orgId, (c, org, user) => trashList(c, org, user, raw));
  }

  trashCommand(cookie: string | undefined, orgId: string, raw: unknown) {
    return this.asMediaAdmin(cookie, orgId, (c, org, user) => trashCommand(c, org, user, raw));
  }

  private trashTimer?: NodeJS.Timeout;
  private pendingPurge?: Promise<void>;

  startTrashWorker(enabled: boolean) {
    if (!enabled || this.trashTimer) return;
    this.trashTimer = setInterval(() => {
      if (this.pendingPurge) return;
      this.pendingPurge = this.sweepTrash()
        .then(({ failed }) => {
          if (failed) console.warn('fan_media.trash_cleanup_retry', failed);
        })
        .catch(() => {
          console.warn('fan_media.trash_cleanup_unavailable');
        })
        .finally(() => {
          this.pendingPurge = undefined;
        });
    }, 60_000);
    this.trashTimer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.trashTimer);
    this.trashTimer = undefined;
    await this.pendingPurge;
  }

  async sweepTrash() {
    const due = await this.transaction(claimPurge);
    let purged = 0;
    let failed = 0;
    for (const { id } of due) {
      try {
        if (await this.transaction((c) => purgeClaim(c, id, this.stores))) purged++;
      } catch {
        // Keep the committed claim. A later pass retries the same object key.
        failed++;
      }
    }
    return { purged, failed };
  }

  private async sweep(c: PoolClient, limit: number) {
    const rows = (
      await c.query<Row>(
        `SELECT a.id, a.cos_key, a.cos_bucket, a.cos_region, a.upload_id, a.status FROM fan_media_assets a
         LEFT JOIN fan_media_settings s ON s.org_id=a.org_id
         WHERE a.purged_at IS NULL AND a.trashed_at IS NULL AND (
           (a.status='uploading' AND a.updated_at < clock_timestamp() - interval '7 days')
           OR (a.status IN ('rejected','withdrawn') AND a.updated_at < clock_timestamp() - make_interval(days => COALESCE(s.retention_days, 365)))
         )
         ORDER BY a.updated_at LIMIT $1 FOR UPDATE OF a SKIP LOCKED`,
        [limit],
      )
    ).rows;
    if (!rows.length) return;
    const store = await this.stores(c);
    for (const row of rows) {
      if (row.cos_key) {
        try {
          const current = this.bound(store, row);
          if (row.status === 'uploading' && row.upload_id)
            await current.abort(row.cos_key, row.upload_id);
          else await current.delete(row.cos_key);
        } catch {
          /* Leave the row for the next sweep. A failed abort or delete must not mark the object purged. */
          continue;
        }
      }
      await c.query(
        `UPDATE fan_media_assets SET status=CASE WHEN status='uploading' THEN 'rejected' ELSE status END,
           review_note=CASE WHEN status='uploading' THEN '上传未完成，已清理' ELSE review_note END,
           purged_at=clock_timestamp(), updated_at=clock_timestamp() WHERE id=$1`,
        [row.id],
      );
    }
  }
}
