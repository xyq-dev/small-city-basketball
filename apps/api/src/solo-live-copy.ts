import { organizerAI } from './organizer-ai.js';

export interface SoloMatch {
  matchId: string;
  eventId: string;
  eventName: string;
  home: string;
  away: string;
  startsAt: string;
  courtName: string;
  stage: string;
  notice: boolean;
}
type Draft = Pick<SoloMatch, 'home' | 'away' | 'eventName' | 'courtName'>;

// The model assembles a script from a bounded language, never writes an unverified
// event, player name, result or arbitrary text. No team names go to the provider.
export async function opening(g: Draft, previous: string) {
  const venue = g.courtName ? '，这里是' + g.courtName : '';
  const lines = [
    ['各位乡亲，大家好！', '喜欢篮球的朋友们，欢迎来到现场！', '屏幕前的球迷朋友们，大家好！'],
    [
      '欢迎收看' + g.eventName + '的比赛' + venue + '。',
      '这里是' + g.eventName + '的直播现场。',
      '我们正在为大家带来' + g.eventName + '的比赛。',
    ],
    [
      '本场由' + g.home + '对阵' + g.away + '。',
      '今天登场的两支队伍是' + g.home + '和' + g.away + '。',
      '接下来一起看' + g.home + '与' + g.away + '的对决。',
    ],
    [
      '大家支持哪一队？在评论区为他们加油吧！',
      '让我们把镜头交给球场，一起为两队加油！',
      '请在评论区打出你支持的球队，给场上的队员们鼓鼓劲！',
    ],
  ];
  const model = await organizerAI(
    '创作篮球直播开场白，按问候、引入、对阵、互动顺序为每段选一个衔接自然的句式，返回 {"choices":[0,1,0,2]}。尽量避免上一版。',
    {
      style: '乡镇联赛，亲切简短',
      options: lines.map((l, i) =>
        i === 1
          ? ['赛事与场地', '直播现场', '带来比赛']
          : i === 2
            ? ['本场对阵', '介绍双方', '对决']
            : l,
      ),
      previous: lines.map((l) => l.findIndex((v) => previous.includes(v))),
    },
  );
  const choices = model?.choices;
  if (
    Array.isArray(choices) &&
    choices.length === 4 &&
    choices.every((i) => Number.isInteger(i) && i >= 0 && i < 3)
  ) {
    const text = lines.map((l, i) => l[choices[i]]).join('');
    if (text !== previous) return { text, method: 'AI' };
  }
  const next = (lines[0]!.findIndex((s) => previous.startsWith(s)) + 1) % 3;
  return { text: lines.map((l) => l[next]).join(''), method: 'RULES' };
}

export async function recap(g: Draft, h: number, a: number) {
  const winner = h > a ? g.home : g.away,
    other = h > a ? g.away : g.home,
    margin = Math.abs(h - a);
  const result = margin === 0 ? '双方战平' : winner + '以' + margin + '分优势战胜' + other;
  const score = g.home + ' ' + h + ' 比 ' + a + ' ' + g.away;
  const model = await organizerAI(
    '根据赛果选择战报标题和导语的叙事顺序，各返回整数，格式 {"headline":0,"lead":1}。不编造过程。',
    {
      homeScore: h,
      awayScore: a,
      margin,
      headline: ['对阵', '结果', '比分'],
      lead: ['比分在前', '结果在前'],
    },
  );
  const ai =
    Number.isInteger(model?.headline) &&
    [0, 1, 2].includes(Number(model?.headline)) &&
    [0, 1].includes(model?.lead as number);
  const title = [g.home + ' 对阵 ' + g.away, result, score][ai ? Number(model!.headline) : 2]!;
  const note =
    ai && model!.lead === 1 ? result + '。全场比分为' + score + '。' : score + '，' + result + '。';
  return {
    title,
    body: g.eventName + '本场比赛结束。' + note + '感谢两队球员和到场助威的乡亲们！',
    homeScore: h,
    awayScore: a,
    method: ai ? 'AI' : 'RULES',
  };
}
