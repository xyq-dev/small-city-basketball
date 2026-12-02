import { resolveMatch } from './tournament';
import type { Tournament } from './tournament';

/** Derive the image brief from the live schedule, never from unsaved setup fields. */
export function buildSchedulePosterPrompt(tournament: Tournament): string {
  const matches = [...tournament.matches].sort(
    (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
  );
  const format = {
    groups: '分组循环＋淘汰赛',
    'round-robin': '单循环积分赛',
    knockout: '单败淘汰赛',
  }[tournament.config.format];
  const pages = Math.ceil(matches.length / 16);
  const lines = [
    `请根据以下已确认赛程，设计${pages === 1 ? '一张' : `一套共${pages}张`}中文篮球赛事赛程海报，手机竖版9:16，高清4K，适合直接分享到微信群。`,
    '',
    '【视觉设计】',
    '采用专业篮球赛事视觉：深蓝 #123C73 与橙色 #F28C28 为主色，暖白信息卡配深蓝文字，少量金色点缀；使用球场线条、篮球纹理和聚光灯营造运动氛围。信息清晰、有秩序，避免复杂人物装饰、电竞风和花哨背景干扰中文阅读。赛事名称用有力量的体育艺术字，日期和队名醒目。',
    '',
    '【固定信息层级】',
    '顶部：赛事名称独占一行，其下为“赛事赛程”、赛制、球队数量与总场次。',
    ...(tournament.config.format === 'groups'
      ? ['分组区：用A、B两张紧凑信息卡完整列出各组球队。']
      : []),
    '主体：按下面的真实日期从早到晚分组。每个日期为独立的通栏区域，日期之间保留明显空隙，不能把相邻日期混在一起。每场比赛使用独立信息行或卡片，先显示开赛时间，再显示双方队名与VS或已录入的准确比分；场次编号和阶段作为辅助信息。日期大于辅助说明，队名和时间保持清晰可读。',
    '底部：简洁说明晋级或积分规则；比赛地点作为整张海报最底部最后一行，紧凑单行展示，不在其下放其他内容。',
    '',
    '【必须遵守】',
    '以下日期和时间已经人工调整并确认，只负责视觉排版，不得重新排赛、排序对阵关系、补场或改变开赛时间。全部比赛须逐场完整覆盖且仅出现一次，保持场次编号与球队一一对应；不要恢复成初始生成的赛程。',
    '未确定的晋级队伍必须保留原文来源，例如“A组第1名（待定）”“M13胜者（待定）”，不得猜测球队、冠军或比分。只有明确写出的比分才可显示；其他场次使用VS。不要添加报名费、奖金、球员姓名、球队强度、二维码、赞助商或未提供的信息。',
    pages === 1
      ? '本次全部比赛排在同一张图片，优先减少装饰占用，保留日期分隔和文字可读性。'
      : `本次分为${pages}张，每张最多16场，严格按下方分页制作，不漏场、不重复场次；每张重复赛事名称、赛制及地点，标清页码；跨页日期重复日期标题，球队名单可放在第一页。`,
    '',
    '【赛事信息】',
    `赛事名称：${tournament.config.name}`,
    `赛制：${format}`,
    `参赛：${tournament.teams.length}支球队；总计${matches.length}场比赛`,
    `赛程范围：${matches[0]?.date ?? tournament.config.startDate} 至 ${matches.at(-1)?.date ?? tournament.config.startDate}`,
    `比赛地点：${tournament.config.venue || '待定'}`,
  ];
  if (tournament.config.format === 'groups') {
    for (const group of ['A', 'B'])
      lines.push(
        `${group}组：${tournament.teams
          .filter((team) => team.group === group)
          .map((team) => team.name)
          .join('、')}`,
      );
    lines.push(
      `晋级规则：各组前两名交叉半决赛，A1对B2、B1对A2；胜者进入决赛${tournament.config.thirdPlace ? '，半决赛负者参加季军赛' : '，不设季军赛'}。`,
    );
  } else {
    lines.push(`参赛球队：${tournament.teams.map((team) => team.name).join('、')}`);
    lines.push(
      tournament.config.format === 'knockout'
        ? `晋级规则：单败淘汰，胜者晋级，轮空不计正式比赛${tournament.config.thirdPlace && tournament.teams.length >= 4 ? '，另设季军赛' : '，不设季军赛'}。`
        : '排名规则：全部单循环比赛结束后按积分榜确定名次。',
    );
  }
  if (tournament.config.format !== 'knockout')
    lines.push('积分规则：胜2分、负1分，依次比较积分、净胜分、总得分；仍并列由主办方确认顺序。');
  for (let page = 0; page < pages; page++) {
    lines.push('', `【第${page + 1}/${pages}张：准确赛程】`);
    let previousDate = '';
    for (const match of matches.slice(page * 16, (page + 1) * 16)) {
      if (match.date !== previousDate) {
        lines.push(`日期：${match.date}`);
        previousDate = match.date;
      }
      const pair = resolveMatch(tournament, match),
        score = tournament.scores[match.id];
      lines.push(
        `${match.id}｜${match.time}｜${match.stage}${match.stage === '小组赛' && pair.home?.group ? `·${pair.home.group}组` : ''}｜${pair.homeLabel} ${score ? `${score.home} : ${score.away}` : 'VS'} ${pair.awayLabel}`,
      );
    }
  }
  return lines.join('\n');
}
