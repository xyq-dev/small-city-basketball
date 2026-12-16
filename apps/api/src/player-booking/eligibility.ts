/** PM02 roster and match checks. Decisions are pure so concurrency tests can replay the same facts. */

export type RosterKind = 'REGULAR' | 'FOREIGN';
export type LocalPolicy = 'UNSET' | 'NOT_REQUIRED' | 'REQUIRED';

export interface EligibilityPlayerInput {
  profileId: string;
  bound: boolean;
  application: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  entry: 'NONE' | 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'LOCKED';
  kindConfirmed: RosterKind | null;
  sheet: 'NONE' | 'DRAFT' | 'SUBMITTED' | 'RETURNED' | 'LOCKED';
  crossTeam: boolean;
  duplicate: boolean;
  /** Null means the organizer has not configured a roster cap. Never invent a default. */
  foreignLimit: number | null;
  /** Confirmed foreign players on this team, including this player when they are foreign. */
  foreignCount: number;
  localPolicy: LocalPolicy;
  localRecord: 'NONE' | 'APPROVED' | 'REVOKED';
  /** Null when this preview has no published match. */
  onMatchRoster: boolean | null;
}

export interface EligibilityMatch {
  status: string;
  side: boolean;
  scheduleMatches: boolean;
}

export interface EligibilityInput {
  players: EligibilityPlayerInput[];
  match: EligibilityMatch | null;
  /** On-court cap. It is never compared with the team registration count. */
  lineup: { onCourtForeignMax: number; onCourtLocalMin: number } | null;
}

export interface EligibilityPlayerResult {
  profileId: string;
  code: string;
  message: string;
  next: string;
  bookable: boolean;
}

export interface EligibilityDecision {
  canBook: boolean;
  blockReason: string;
  lineupNote: string | null;
  players: EligibilityPlayerResult[];
}

function player(
  input: EligibilityPlayerInput,
  match: EligibilityMatch | null,
): EligibilityPlayerResult {
  const base = { profileId: input.profileId };
  const block = (code: string, message: string, next: string): EligibilityPlayerResult => ({
    ...base,
    code,
    message,
    next,
    bookable: false,
  });
  if (!input.bound)
    return block('NOT_BOUND', '没有这支球队的有效成员绑定', '请先完成本人入队绑定，再继续邀请');
  if (input.crossTeam)
    return block(
      'CROSS_TEAM',
      '同一届已有其他球队的报名或名册',
      '请先结束另一支球队的申请，不能自动改成自由约球',
    );
  if (input.duplicate)
    return block('DUPLICATE', '同一届存在重复的未结束报名', '请处理重复申请后再核对');
  if (input.application === 'NONE')
    return block(
      'NOT_APPLIED',
      '球员尚未申请本届名单',
      '请球员从我的申请进入，或由领队发送本届邀请',
    );
  if (input.application === 'PENDING')
    return block(
      'PENDING_REVIEW',
      '入队申请待审核，待审不占名额',
      '领队核定通过后，球员再补齐资料',
    );
  if (input.application !== 'APPROVED')
    return block('APPLICATION_CLOSED', '入队申请未通过', '请重新申请或联系领队');
  if (input.entry === 'NONE' || input.entry === 'DRAFT')
    return block('MATERIALS', '资料尚未提交', '请球员本人补齐本届资料');
  if (input.entry === 'RETURNED')
    return block('RETURNED', '主办方已退回资料', '请按退回原因修改后重新提交');
  if (!input.kindConfirmed)
    return block('KIND_UNCONFIRMED', '领队尚未核定本队球员或外援', '请领队核定身份后再提交名单');
  if (input.kindConfirmed === 'FOREIGN') {
    if (input.foreignLimit === null)
      return block(
        'FOREIGN_LIMIT_UNSET',
        '请主办方设置外援上限',
        '未设置时不能按外援放行，也不能使用默认人数',
      );
    if (input.foreignCount > input.foreignLimit)
      return block(
        'FOREIGN_FULL',
        input.foreignLimit === 0 ? '本届外援上限为 0，不能以外援身份继续' : '本届外援名额已满',
        '请改核为本队球员并另核本土资格，或等待名额',
      );
  }
  if (input.kindConfirmed === 'REGULAR') {
    if (input.localPolicy === 'UNSET')
      return block(
        'LOCAL_UNSET',
        '赛事尚未说明本土资格规则，不能把本队成员视为本土球员',
        '请主办方按赛事规则标明是否需要本土资格审核',
      );
    if (input.localPolicy === 'REQUIRED' && input.localRecord !== 'APPROVED')
      return block(
        'LOCAL_MISSING',
        '缺少有效的本土资格审核记录',
        '请主办方依据赛事规则审核后再转预约',
      );
  }
  if (input.sheet !== 'LOCKED' || input.entry !== 'LOCKED')
    return block('ROSTER_OPEN', '本届名单尚未锁定', '锁定前只可协商。锁定后才能按正式场次核对');
  if (!match)
    return block(
      'INTENT_ONLY',
      '正式赛程尚未发布，意向不占档',
      '排赛后按正式场次重新确认，不能直接转预约',
    );
  if (['CANCELLED', 'POSTPONED'].includes(match.status))
    return block('MATCH_CHANGED', '正式比赛已取消或延期', '市场订单不能直接改期，请重新邀约');
  if (!match.side) return block('MATCH_TEAM', '这场正式比赛不属于当前球队', '请改选本队场次');
  if (!match.scheduleMatches)
    return block('SCHEDULE_CHANGED', '预约时间或地点与正式赛程不一致', '请读取最新赛程后重新预览');
  if (input.onMatchRoster !== true)
    return block(
      'NOT_ON_MATCH',
      '本届名册已锁定，但这场正式名单没有此人',
      '冻结名单不能自动追加。请联系主办方核对这场使用的名单版本',
    );
  return {
    ...base,
    code: 'READY',
    message: '本届名单与该场正式名单一致',
    next: '领队核对金额后转预约，球员仍须逐人接单',
    bookable: true,
  };
}

export function decideEligibility(input: EligibilityInput): EligibilityDecision {
  const players = input.players.map((item) => player(item, input.match));
  const lineupNote = input.lineup
    ? `场上限制为 ${input.lineup.onCourtForeignMax} 名外援、${input.lineup.onCourtLocalMin} 名本土。这只约束临场五人，不是整队报名上限。`
    : null;
  const blocked = players.find((item) => !item.bookable);
  return {
    canBook: players.length > 0 && !blocked,
    blockReason: blocked ? blocked.message : '',
    lineupNote,
    players,
  };
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
