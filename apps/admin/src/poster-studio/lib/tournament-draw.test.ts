import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDrawRound,
  drawText,
  parseDrawBook,
  revealDraw,
  serializeDrawBook,
  validateDrawConfig,
  type DrawBook,
  type DrawConfig,
  type DrawRound,
} from './tournament-draw';
import { downloadDrawImage } from './tournament-draw-image';

const config = (overrides: Partial<DrawConfig> = {}): DrawConfig => ({
  eventName: '小城市篮球抽签',
  mode: 'groups',
  teams: ['甲队', '乙队', '丙队', '丁队', '戊队', '己队', '庚队', '辛队'],
  seeds: ['甲队', '乙队'],
  ...overrides,
});
const book = (round: DrawRound): DrawBook => ({
  version: 1,
  draft: round.config,
  rounds: [round],
  activeId: round.id,
});
const archived = (round: DrawRound): DrawRound => ({
  ...round,
  closedAt: round.createdAt,
  redrawReason: '参赛名单经确认后调整',
});

beforeEach(() => {
  let id = 0;
  vi.stubGlobal('crypto', {
    randomUUID: () => `test-round-${++id}`,
    getRandomValues: (array: Uint32Array | Uint8Array) => {
      array.fill(0);
      return array;
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('抽签锁定、恢复与公开导出', () => {
  it('4 至 16 队分组完整且均衡，两种子永不在同组', () => {
    for (let count = 4; count <= 16; count++) {
      const teams = Array.from({ length: count }, (_, index) => `队伍${index + 1}`);
      const round = createDrawRound(config({ teams, seeds: teams.slice(0, 2) }));
      expect(new Set(round.entries.map((entry) => entry.team))).toEqual(new Set(teams));
      const a = round.entries.filter((entry) => entry.group === 'A').length;
      expect(Math.abs(a - (count - a))).toBeLessThanOrEqual(1);
      expect(round.entries.find((entry) => entry.team === teams[0])!.group).not.toBe(
        round.entries.find((entry) => entry.team === teams[1])!.group,
      );
      expect(round.revealed).toBe(0);
    }
  });

  it('2 至 16 队首轮成对互认，奇数队恰好一支轮空', () => {
    for (let count = 2; count <= 16; count++) {
      const teams = Array.from({ length: count }, (_, index) => `球队${index + 1}`);
      const round = createDrawRound(config({ mode: 'pairs', teams, seeds: [] }));
      expect(new Set(round.entries.map((entry) => entry.team))).toEqual(new Set(teams));
      expect(round.entries.filter((entry) => entry.bye)).toHaveLength(count % 2);
      for (const entry of round.entries) {
        if (entry.bye) {
          expect(entry.opponent).toBeNull();
          expect(entry.pair).toBeUndefined();
        } else {
          expect(round.entries.find((other) => other.team === entry.opponent)).toMatchObject({
            pair: entry.pair,
            opponent: entry.team,
            bye: false,
          });
        }
      }
    }
  });

  it('拒绝归一化重复队名、名单外种子及对阵模式的种子', () => {
    for (const teams of [
      ['ABC', 'ａｂｃ', '甲', '乙'],
      ['TEAM A', 'team   a', '甲', '乙'],
    ]) {
      expect(validateDrawConfig(config({ teams, seeds: [] })).join()).toMatch(/重复/);
      expect(() => createDrawRound(config({ teams, seeds: [] }))).toThrow(/重复/);
    }
    expect(() => createDrawRound(config({ seeds: ['未知'] }))).toThrow(/参赛球队/);
    expect(() => createDrawRound(config({ mode: 'pairs' }))).toThrow(/不支持种子/);
    expect(() =>
      createDrawRound(config({ teams: ['甲\n队', '乙', '丙', '丁'], seeds: [] })),
    ).toThrow(/控制字符/);
  });

  it('缺少安全随机数能力时拒绝开始', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => createDrawRound(config())).toThrow(/安全随机数/);
  });

  it('不均匀的随机数尾部被重采样，备用ID不依赖randomUUID', () => {
    let calls = 0;
    const samples = [0xffffffff, 0, 0, 0, 0];
    vi.stubGlobal('crypto', {
      randomUUID: () => 'rejection-sample',
      getRandomValues: (array: Uint32Array) => {
        array[0] = samples[calls++];
        return array;
      },
    });
    createDrawRound(config({ mode: 'pairs', teams: ['甲', '乙', '丙'], seeds: [] }));
    expect(calls).toBe(5);
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint32Array | Uint8Array) => {
        array.fill(3);
        return array;
      },
    });
    expect(createDrawRound(config()).id).toMatch(/^[0-9a-f]{32}$/);
  });

  it('锁定结果不受输入数组或后续揭晓副本修改影响', () => {
    const input = config();
    const round = createDrawRound(input);
    const snapshot = JSON.stringify(round);
    input.teams[0] = '新球队';
    input.seeds[0] = '新种子';
    input.eventName = '改赛事';
    expect(JSON.stringify(round)).toBe(snapshot);
    const revealed = revealDraw(round);
    revealed.entries[0].team = '外部修改';
    revealed.config.teams[0] = '外部队名';
    expect(JSON.stringify(round)).toBe(snapshot);
  });

  it('逐队与一键揭晓使用同一既定顺序，结束记录不能继续', () => {
    const round = createDrawRound(config());
    let stepped = round;
    for (let index = 1; index <= round.entries.length; index++) {
      stepped = revealDraw(stepped);
      expect(stepped.revealed).toBe(index);
      expect(stepped.entries).toEqual(round.entries);
    }
    expect(stepped).toEqual(revealDraw(round, true));
    expect(revealDraw(stepped)).toEqual(stepped);
    expect(() => revealDraw(archived(round))).toThrow(/已结束/);
  });

  it('部分揭晓的公开文本隐藏未揭晓对手和球队', () => {
    const round = createDrawRound(config({ mode: 'pairs', seeds: [] }));
    for (const team of round.config.teams) expect(drawText(round)).not.toContain(team);
    const one = revealDraw(round);
    const text = drawText(one);
    expect(text).toContain(one.entries[0].team);
    expect(text).toContain('待揭晓');
    for (const entry of one.entries.slice(1)) expect(text).not.toContain(entry.team);
    const full = drawText(revealDraw(round, true));
    for (const team of round.config.teams) expect(full).toContain(team);
    expect(full).not.toContain('待揭晓');
  });

  it('导出完整结果图前必须揭晓全部球队', async () => {
    const round = revealDraw(createDrawRound(config()));
    await expect(downloadDrawImage(round)).rejects.toThrow(/揭晓全部球队/);
  });

  it('备份完整恢复揭晓进度、既定结果与重抽归档原因', () => {
    const first = archived(revealDraw(createDrawRound(config())));
    const current = createDrawRound(config({ mode: 'pairs', seeds: [] }));
    const original: DrawBook = {
      version: 1,
      draft: current.config,
      rounds: [first, current],
      activeId: current.id,
    };
    const restored = parseDrawBook(serializeDrawBook(original));
    expect(restored).toEqual(original);
    expect(restored.rounds[0].revealed).toBe(1);
    expect(restored.rounds[0].redrawReason).toBe('参赛名单经确认后调整');
    restored.rounds[1] = revealDraw(restored.rounds[1], true);
    expect(parseDrawBook(serializeDrawBook(restored)).rounds[1].entries).toEqual(current.entries);
  });

  it('拒绝篡改后的重复球队、失衡小组和非对应首轮对手', () => {
    const original = book(createDrawRound(config()));
    const repeated = structuredClone(original);
    repeated.rounds[0].entries[0].team = repeated.rounds[0].entries[1].team;
    expect(() => parseDrawBook(JSON.stringify(repeated))).toThrow(/重复/);
    const unbalanced = structuredClone(original);
    unbalanced.rounds[0].entries.forEach((entry) => {
      entry.group = 'A';
    });
    expect(() => parseDrawBook(JSON.stringify(unbalanced))).toThrow(/均衡/);
    const pairs = book(createDrawRound(config({ mode: 'pairs', seeds: [] })));
    const entry = pairs.rounds[0].entries[0];
    entry.opponent = pairs.rounds[0].entries.find(
      (other) => other.team !== entry.team && other.team !== entry.opponent,
    )!.team;
    expect(() => parseDrawBook(JSON.stringify(pairs))).toThrow(/双方/);
  });

  it('拒绝未知活动记录、重复ID、虚假进度及无原因归档', () => {
    const original = book(createDrawRound(config()));
    expect(() => parseDrawBook(JSON.stringify({ ...original, activeId: 'missing' }))).toThrow(
      /不存在/,
    );
    expect(() =>
      parseDrawBook(
        JSON.stringify({ ...original, rounds: [original.rounds[0], original.rounds[0]] }),
      ),
    ).toThrow(/编号不能重复/);
    const invalidProgress = structuredClone(original);
    invalidProgress.rounds[0].revealed = 999;
    expect(() => parseDrawBook(JSON.stringify(invalidProgress))).toThrow(/已揭晓/);
    const noReason = { ...archived(original.rounds[0]), redrawReason: ' ' };
    expect(() =>
      parseDrawBook(JSON.stringify({ ...original, rounds: [noReason], activeId: null })),
    ).toThrow(/原因/);
  });

  it('限制备份UTF-8字节、版本和额外字段，允许未完成编辑草稿', () => {
    expect(() => parseDrawBook('中'.repeat(350000))).toThrow(/1MB/);
    expect(() => parseDrawBook('{')).toThrow(/JSON/);
    const empty: DrawBook = {
      version: 1,
      draft: config({ eventName: '', teams: [], seeds: [] }),
      rounds: [],
      activeId: null,
    };
    expect(parseDrawBook(serializeDrawBook(empty))).toEqual(empty);
    expect(() => parseDrawBook(JSON.stringify({ ...empty, version: 2 }))).toThrow(/版本/);
    expect(() => parseDrawBook(JSON.stringify({ ...empty, injected: true }))).toThrow(/格式/);
  });
});
