export type DrawMode = 'groups' | 'pairs';
export type DrawConfig = { eventName: string; mode: DrawMode; teams: string[]; seeds: string[] };
export type DrawEntry = {
  team: string;
  group?: 'A' | 'B';
  pair?: number;
  opponent?: string | null;
  bye?: boolean;
};
export type DrawRound = {
  id: string;
  config: DrawConfig;
  createdAt: string;
  entries: DrawEntry[];
  revealed: number;
  closedAt?: string;
  redrawReason?: string;
};
export type DrawBook = {
  version: 1;
  draft: DrawConfig;
  rounds: DrawRound[];
  activeId: string | null;
};

const MAX_BYTES = 1024 * 1024;
const nameKey = (name: string) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const validName = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= 40 &&
  !/[\u0000-\u001f\u007f]/u.test(value);
const validEventName = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 80 && !/[\u0000-\u001f\u007f]/u.test(value);
const cloneConfig = (config: DrawConfig): DrawConfig => ({
  ...config,
  teams: [...config.teams],
  seeds: [...config.seeds],
});
const cloneRound = (round: DrawRound): DrawRound => ({
  ...round,
  config: cloneConfig(round.config),
  entries: round.entries.map((entry) => ({ ...entry })),
});

/** Drafts may be incomplete while being edited; locked rounds must be playable. */
function configErrors(value: unknown, locked: boolean): string[] {
  if (!object(value)) return ['抽签设置格式不正确。'];
  const errors: string[] = [];
  if (!validEventName(value.eventName) || (locked && !value.eventName.trim()))
    errors.push('请填写赛事名称（最多80字）。');
  if (value.mode !== 'groups' && value.mode !== 'pairs') errors.push('请选择小组抽签或首轮对阵。');
  if (!Array.isArray(value.teams) || value.teams.length > 16 || (locked && value.teams.length < 2))
    errors.push('参赛球队须为2至16支。');
  else {
    if (value.teams.some((team) => !validName(team)))
      errors.push('队名须为1至40字，不能包含换行或控制字符。');
    else if (new Set(value.teams.map(nameKey)).size !== value.teams.length)
      errors.push('队名不能重复（忽略全半角、大小写与多余空格）。');
    if (locked && value.mode === 'groups' && value.teams.length < 4)
      errors.push('小组抽签至少需要4支球队。');
  }
  if (
    !Array.isArray(value.seeds) ||
    value.seeds.length > 2 ||
    value.seeds.some((seed) => !validName(seed))
  )
    errors.push('种子队最多可选2支。');
  else {
    if (new Set(value.seeds.map(nameKey)).size !== value.seeds.length)
      errors.push('种子队不能重复。');
    const teams = Array.isArray(value.teams) ? value.teams.filter(validName).map(nameKey) : [];
    if (value.seeds.some((seed) => !teams.includes(nameKey(seed))))
      errors.push('种子队必须来自参赛球队名单。');
    if (value.mode === 'pairs' && value.seeds.length)
      errors.push('首轮对阵不支持种子队，请清空种子队设置。');
  }
  return errors;
}

export function validateDrawConfig(config: DrawConfig): string[] {
  return configErrors(config, true);
}

function secureCrypto(): Crypto {
  if (!globalThis.crypto || typeof globalThis.crypto.getRandomValues !== 'function')
    throw new Error('当前环境不支持安全随机数，无法开始抽签。请使用安全的浏览器环境。');
  return globalThis.crypto;
}

/** Reject the uneven uint32 tail so every index has the same probability. */
function randomIndex(crypto: Crypto, bound: number): number {
  const limit = 0x100000000 - (0x100000000 % bound);
  const sample = new Uint32Array(1);
  do crypto.getRandomValues(sample);
  while (sample[0] >= limit);
  return sample[0] % bound;
}

function shuffled<T>(values: readonly T[], crypto: Crypto): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomIndex(crypto, index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function createDrawRound(config: DrawConfig): DrawRound {
  const errors = validateDrawConfig(config);
  if (errors.length) throw new Error(errors.join('\n'));
  const crypto = secureCrypto();
  const teams = config.teams.map((team) => team.trim());
  const seeds = config.seeds.map((seed) => teams.find((team) => nameKey(team) === nameKey(seed))!);
  const locked: DrawConfig = {
    eventName: config.eventName.trim(),
    mode: config.mode,
    teams,
    seeds,
  };
  const entries: DrawEntry[] = [];
  if (locked.mode === 'groups') {
    const larger: 'A' | 'B' = randomIndex(crypto, 2) === 0 ? 'A' : 'B';
    const capacities = { A: Math.floor(teams.length / 2), B: Math.floor(teams.length / 2) };
    if (teams.length % 2) capacities[larger]++;
    const seedGroups = shuffled(['A', 'B'] as const, crypto);
    seeds.forEach((team, index) => {
      const group = seedGroups[index];
      entries.push({ team, group });
      capacities[group]--;
    });
    const slots: ('A' | 'B')[] = [
      ...Array<'A'>(capacities.A).fill('A'),
      ...Array<'B'>(capacities.B).fill('B'),
    ];
    shuffled(
      teams.filter((team) => !seeds.includes(team)),
      crypto,
    ).forEach((team, index) => entries.push({ team, group: slots[index] }));
  } else {
    const order = shuffled(teams, crypto);
    for (let index = 0; index < order.length; index += 2) {
      if (!order[index + 1]) entries.push({ team: order[index], opponent: null, bye: true });
      else {
        const pair = index / 2 + 1;
        entries.push({ team: order[index], pair, opponent: order[index + 1], bye: false });
        entries.push({ team: order[index + 1], pair, opponent: order[index], bye: false });
      }
    }
  }
  let id: string;
  if (typeof crypto.randomUUID === 'function') id = crypto.randomUUID();
  else
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  return {
    id,
    config: locked,
    createdAt: new Date().toISOString(),
    entries: shuffled(entries, crypto),
    revealed: 0,
  };
}

export function revealDraw(round: DrawRound, all = false): DrawRound {
  const verified = parseRound(round);
  if (verified.closedAt) throw new Error('本次抽签已结束，不能继续揭晓。');
  return {
    ...cloneRound(verified),
    revealed: all
      ? verified.entries.length
      : Math.min(verified.revealed + 1, verified.entries.length),
  };
}

export function drawText(round: DrawRound): string {
  const verified = parseRound(round);
  const entries = verified.entries.slice(0, verified.revealed);
  const visible = new Set(entries.map((entry) => entry.team));
  const lines = [
    verified.config.eventName,
    `${verified.config.mode === 'groups' ? '小组抽签' : '首轮对阵'}｜${verified.config.teams.length}支球队`,
    `抽签编号：${verified.id}`,
    `锁定时间：${new Date(verified.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}`,
    `公开种子：${verified.config.seeds.join('、') || '不设置种子队'}`,
    `已揭晓 ${verified.revealed}/${verified.entries.length} 支球队`,
    '',
    ...entries.map((entry, index) => {
      if (entry.group) return `${index + 1}. ${entry.team} → ${entry.group}组`;
      if (entry.bye) return `${index + 1}. ${entry.team} → 首轮轮空`;
      return `${index + 1}. ${entry.team} → 第${entry.pair}场，对手：${entry.opponent && visible.has(entry.opponent) ? entry.opponent : '待揭晓'}`;
    }),
  ];
  if (!entries.length) lines.push('尚未揭晓球队。名单与规则已锁定。');
  if (verified.redrawReason)
    lines.push('', `原轮次已归档，重抽／修改原因：${verified.redrawReason}`);
  return lines.join('\n');
}

function exactKeys(value: Record<string, unknown>, allowed: string[], required: string[]): boolean {
  return (
    Object.keys(value).every((key) => allowed.includes(key)) &&
    required.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  );
}

function parseConfig(value: unknown, locked: boolean): DrawConfig {
  const errors = configErrors(value, locked);
  if (
    errors.length ||
    !object(value) ||
    !exactKeys(
      value,
      ['eventName', 'mode', 'teams', 'seeds'],
      ['eventName', 'mode', 'teams', 'seeds'],
    )
  )
    throw new Error(errors.join('\n') || '抽签设置字段不正确。');
  return cloneConfig(value as unknown as DrawConfig);
}

function validDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}

function parseRound(value: unknown): DrawRound {
  if (
    !object(value) ||
    !exactKeys(
      value,
      ['id', 'config', 'createdAt', 'entries', 'revealed', 'closedAt', 'redrawReason'],
      ['id', 'config', 'createdAt', 'entries', 'revealed'],
    )
  )
    throw new Error('抽签记录格式不正确。');
  const config = parseConfig(value.config, true);
  if (typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/u.test(value.id))
    throw new Error('抽签记录编号不正确。');
  if (!validDate(value.createdAt)) throw new Error('抽签记录时间不正确。');
  if (!Array.isArray(value.entries) || value.entries.length !== config.teams.length)
    throw new Error('抽签结果必须完整包含每支参赛球队。');
  if (
    !Number.isInteger(value.revealed) ||
    (value.revealed as number) < 0 ||
    (value.revealed as number) > value.entries.length
  )
    throw new Error('已揭晓球队数量不正确。');
  if (value.closedAt !== undefined) {
    if (!validDate(value.closedAt) || value.closedAt < value.createdAt)
      throw new Error('重新抽签的结束时间不正确。');
    if (
      typeof value.redrawReason !== 'string' ||
      !value.redrawReason.trim() ||
      value.redrawReason.length > 500 ||
      /[\u0000-\u001f\u007f]/u.test(value.redrawReason)
    )
      throw new Error('重新抽签必须保留原因（最多500字）。');
  } else if (value.redrawReason !== undefined)
    throw new Error('重新抽签原因必须关联已结束的抽签记录。');
  const teams = new Set(config.teams);
  const entries: DrawEntry[] = [];
  const seen = new Set<string>();
  for (const raw of value.entries) {
    if (
      !object(raw) ||
      !exactKeys(raw, ['team', 'group', 'pair', 'opponent', 'bye'], ['team']) ||
      typeof raw.team !== 'string' ||
      !teams.has(raw.team) ||
      seen.has(raw.team)
    )
      throw new Error('抽签结果存在重复、遗漏或未知球队。');
    seen.add(raw.team);
    if (config.mode === 'groups') {
      if (
        (raw.group !== 'A' && raw.group !== 'B') ||
        raw.pair !== undefined ||
        raw.opponent !== undefined ||
        raw.bye !== undefined
      )
        throw new Error('小组抽签结果格式不正确。');
      entries.push({ team: raw.team, group: raw.group });
    } else {
      if (raw.group !== undefined || typeof raw.bye !== 'boolean')
        throw new Error('首轮对阵结果格式不正确。');
      if (raw.bye) {
        if (raw.opponent !== null || raw.pair !== undefined)
          throw new Error('轮空球队不能同时存在对手或比赛场次。');
        entries.push({ team: raw.team, opponent: null, bye: true });
      } else {
        if (
          !Number.isInteger(raw.pair) ||
          (raw.pair as number) < 1 ||
          (raw.pair as number) > Math.floor(config.teams.length / 2) ||
          typeof raw.opponent !== 'string' ||
          raw.opponent === raw.team ||
          !teams.has(raw.opponent)
        )
          throw new Error('首轮对手或场次不正确。');
        entries.push({
          team: raw.team,
          pair: raw.pair as number,
          opponent: raw.opponent,
          bye: false,
        });
      }
    }
  }
  if (config.mode === 'groups') {
    const groupA = entries.filter((entry) => entry.group === 'A').length;
    if (Math.abs(groupA - (entries.length - groupA)) > 1) throw new Error('小组人数必须均衡。');
    if (config.seeds.length === 2) {
      const groups = config.seeds.map(
        (seed) => entries.find((entry) => nameKey(entry.team) === nameKey(seed))!.group,
      );
      if (groups[0] === groups[1]) throw new Error('两支种子队必须分入不同小组。');
    }
  } else {
    if (entries.filter((entry) => entry.bye).length !== entries.length % 2)
      throw new Error('奇数球队须且只能有一支轮空；偶数球队不得轮空。');
    const pairs = new Map<number, DrawEntry[]>();
    for (const entry of entries.filter((entry) => !entry.bye))
      pairs.set(entry.pair!, [...(pairs.get(entry.pair!) ?? []), entry]);
    if (
      pairs.size !== Math.floor(entries.length / 2) ||
      [...pairs.values()].some(
        (pair) =>
          pair.length !== 2 ||
          pair[0].opponent !== pair[1].team ||
          pair[1].opponent !== pair[0].team,
      )
    )
      throw new Error('首轮对阵双方必须对应且场次一致。');
  }
  return {
    id: value.id,
    config,
    createdAt: value.createdAt,
    entries,
    revealed: value.revealed as number,
    ...(value.closedAt !== undefined
      ? { closedAt: value.closedAt as string, redrawReason: value.redrawReason as string }
      : {}),
  };
}

export function parseDrawBook(raw: string): DrawBook {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).byteLength > MAX_BYTES)
    throw new Error('抽签备份须小于1MB。');
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error('抽签备份不是有效的JSON。');
  }
  if (
    !object(value) ||
    !exactKeys(
      value,
      ['version', 'draft', 'rounds', 'activeId'],
      ['version', 'draft', 'rounds', 'activeId'],
    ) ||
    value.version !== 1 ||
    !Array.isArray(value.rounds) ||
    value.rounds.length > 100
  )
    throw new Error('抽签备份版本或记录格式不正确（最多100次抽签）。');
  const draft = parseConfig(value.draft, false);
  const rounds = value.rounds.map(parseRound);
  if (new Set(rounds.map((round) => round.id)).size !== rounds.length)
    throw new Error('抽签记录编号不能重复。');
  if (
    value.activeId !== null &&
    (typeof value.activeId !== 'string' ||
      !rounds.some((round) => round.id === value.activeId && !round.closedAt))
  )
    throw new Error('当前抽签记录不存在或已结束。');
  if (rounds.filter((round) => !round.closedAt).some((round) => round.id !== value.activeId))
    throw new Error('只有当前抽签可以保持未结束状态。');
  return { version: 1, draft, rounds, activeId: value.activeId as string | null };
}

export function serializeDrawBook(book: DrawBook): string {
  return JSON.stringify(parseDrawBook(JSON.stringify(book)));
}
