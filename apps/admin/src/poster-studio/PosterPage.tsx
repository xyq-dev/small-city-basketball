import { scopedPosterStorageKey, usePosterStudio } from './context';
import { Link } from 'react-router-dom';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { TemplateChooser } from './components/TemplateChooser';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Trophy,
} from 'lucide-react';
import { Button } from './ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from './ui/alert-dialog';
import { Checkbox } from './ui/checkbox';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Textarea } from './ui/textarea';
import { PosterImageGenerator } from './components/poster-image-generator';

type TemplateId =
  | 'pre-single'
  | 'pre-charity'
  | 'pre-prize'
  | 'pre-multi'
  | 'lineup'
  | 'countdown'
  | 'live'
  | 'final'
  | 'charity'
  | 'charity-campaign'
  | 'sponsor'
  | 'change';

type DonationEntry = {
  id: string;
  name: string;
  amount: string;
};

type PrizeEntry = {
  id: string;
  name: string;
  item: string;
  quantity: string;
  condition: string;
  sponsor: string;
};

type MatchEntry = {
  id: string;
  intensity: string;
  date: string;
  dateMode: string;
  homeTeam: string;
  homeColor: string;
  awayTeam: string;
  awayColor: string;
  time: string;
  homeScore: string;
  awayScore: string;
};

type FormState = {
  showCompetition: boolean;
  showTheme: boolean;
  showVenue: boolean;
  showSlogan: boolean;
  competition: string;
  holiday: string;
  customHoliday: string;
  intensity: string;
  theme: string;
  homeTeam: string;
  homeColor: string;
  awayTeam: string;
  awayColor: string;
  date: string;
  time: string;
  venue: string;
  slogan: string;
  matches: MatchEntry[];
  multiMode: string;
  stage: string;
  homeScore: string;
  awayScore: string;
  donations: DonationEntry[];
  prizes: PrizeEntry[];
  charityTotal: string;
  charityPurpose: string;
  sponsorName: string;
  sponsorGift: string;
  sponsorMessage: string;
  homeRoster: string;
  awayRoster: string;
  visualPreset: string;
  materialMode: string;
  noticeType: string;
  noticeStatus: string;
  oldInfo: string;
  newInfo: string;
  reason: string;
  noticeMessage: string;
  useLogo: boolean;
  useBackground: boolean;
  backgroundImage: string;
  backgroundName: string;
};

const templates: Array<{
  id: TemplateId;
  name: string;
  description: string;
  eyebrow: string;
}> = [
  { id: 'pre-single', name: '单场预告', description: '普通、外援或主题赛事', eyebrow: 'PRE-MATCH' },
  {
    id: 'pre-charity',
    name: '公益赛预告',
    description: '一场球·一份爱主题赛事',
    eyebrow: 'CHARITY MATCH',
  },
  {
    id: 'pre-prize',
    name: '有奖赛事',
    description: '奖品、获奖条件与赞助方',
    eyebrow: 'PRIZE MATCH',
  },
  {
    id: 'pre-multi',
    name: '双场／多场',
    description: '多场预告、战报与多日赛程',
    eyebrow: 'MULTI-MATCH',
  },
  { id: 'lineup', name: '阵容名单', description: '对阵信息与双方名单', eyebrow: 'LINEUP' },
  { id: 'countdown', name: '临赛提醒', description: '今晚开打与倒计时', eyebrow: 'COUNTDOWN' },
  { id: 'live', name: '实时赛况', description: '开场、半场与即时比分', eyebrow: 'LIVE SCORE' },
  { id: 'final', name: '终场战报', description: '突出最终比分与胜者', eyebrow: 'FINAL' },
  {
    id: 'charity',
    name: '比分公益战报',
    description: '比分、捐助与累计金额',
    eyebrow: 'CHARITY REPORT',
  },
  {
    id: 'charity-campaign',
    name: '公益助学海报',
    description: '累计金额与公益说明',
    eyebrow: 'PUBLIC WELFARE',
  },
  { id: 'sponsor', name: '爱心赞助海报', description: '赞助人、物品与感谢', eyebrow: 'SPONSOR' },
  {
    id: 'change',
    name: '比赛变更通知',
    description: '改期、换场、延期或取消公告',
    eyebrow: 'OFFICIAL NOTICE',
  },
];

const positiveThemes = [
  '热血开场，为梦而战',
  '每一次突破，都是成长',
  '为荣誉而战，为梦想前行',
  '点燃激情，释放无限可能',
  '以球会友，赛出风格',
  '无惧挑战，全力以赴',
  '青春正燃，篮下争锋',
  '并肩作战，逐梦球场',
];

const competitionNames = [
  '渔网杯篮球赛',
  '青锋杯篮球赛',
  '篮球友谊赛',
  '青锋公益篮球赛',
  '石鼓社区篮球赛',
  '夏日篮球邀请赛',
  '热血篮球挑战赛',
  '篮球交流赛',
  '青春篮球对抗赛',
];

const sloganPresets = [
  '点燃激情，释放无限可能',
  '友谊第一，比赛第二',
  '以球会友，团结奋进',
  '全民健身，共享健康',
  '文明观赛，快乐篮球',
  '拼搏展风采，团结创佳绩',
  '热爱不散场，篮球聚同心',
  '一场球，一份爱',
];

type HolidayDesign = {
  name: string;
  themes: string[];
  colors: [string, string, string];
  visual: string;
  slogan: string;
};
const holidayDesigns: HolidayDesign[] = [
  {
    name: '国庆',
    themes: ['热血迎国庆，篮下见真章', '以热爱为名，为荣誉而战', '欢聚国庆，逐梦球场'],
    colors: ['#e34b45', '#f5c451', '#22bcc7'],
    visual: '红金与青蓝交织，庆典彩带、星形光点和聚光灯营造热烈节庆氛围',
    slogan: '把热爱献给球场，把精彩留在假期',
  },
  {
    name: '中秋',
    themes: ['月满中秋，情聚球场', '以球会友，共赴团圆', '月圆人相聚，热爱不散场'],
    colors: ['#dfaa4a', '#4d78d4', '#ae78d8'],
    visual: '暖金、深蓝与淡紫渐变，以圆月光影、云纹和篮球圆弧呼应团圆',
    slogan: '今夜月圆，球场相见',
  },
  {
    name: '春节',
    themes: ['新春开好局，篮球聚团圆', '新岁新征程，篮下展锋芒', '热爱迎新春，球场添精彩'],
    colors: ['#e54f42', '#f6c857', '#ca66bb'],
    visual: '喜庆红、暖金与玫红，灯笼剪影、窗花纹理和少量烟花光点，保留现代商业赛事质感',
    slogan: '新的一年，为热爱全力以赴',
  },
  {
    name: '元旦',
    themes: ['新年第一战，热爱新起点', '迎新向前，篮下争锋', '新岁启程，为梦而战'],
    colors: ['#477fea', '#dc69b9', '#f6c658'],
    visual: '电光蓝、玫红与明黄，彩带和焕新光束形成新年开场感',
    slogan: '以篮球迎新，让热爱启程',
  },
  {
    name: '端午',
    themes: ['热血端午，奋勇争先', '以球会友，端午争锋', '同心逐浪，篮下争先'],
    colors: ['#24b997', '#ffc55a', '#5089e7'],
    visual: '翠青、橙金与湖蓝，以水波、龙舟线条和竹叶纹理作为边角装饰',
    slogan: '同心拼搏，让热爱乘风向前',
  },
  {
    name: '劳动节',
    themes: ['五一相聚，为热爱拼搏', '汗水铸精彩，球场见真章', '致敬每一份全力以赴'],
    colors: ['#ee7950', '#4594df', '#f4cf58'],
    visual: '活力橙、晴空蓝与金黄，以运动轨迹和明亮光束表达汗水与拼搏',
    slogan: '用汗水创造精彩，用篮球点亮假期',
  },
  {
    name: '暑假',
    themes: ['青春不散场，热爱正当燃', '盛夏逐梦，篮下争锋', '把这个夏天，交给热爱'],
    colors: ['#23c9c3', '#ff9750', '#a573e0'],
    visual: '青色、橙色与亮紫，阳光光斑、清爽渐变和运动速度线营造夏日活力',
    slogan: '这个暑假，一起把热爱打出来',
  },
  {
    name: '寒假',
    themes: ['寒假不打烊，热爱不降温', '以热血，点燃这个冬天', '冬日相聚，篮下争锋'],
    colors: ['#61b4e8', '#ffad54', '#ac83db'],
    visual: '冰蓝、暖橙与淡紫，清透光效与暖色球场灯光形成冬日冷暖对比',
    slogan: '让冬天有热度，让球场有精彩',
  },
  {
    name: '周末假期',
    themes: ['周末上场，为热爱留时间', '以球会友，共享好时光', '把周末，交给篮球'],
    colors: ['#3cbbae', '#f6ba55', '#c66dd0'],
    visual: '青绿、明黄与紫红，轻松明快的色块、篮球弧线与聚光灯',
    slogan: '相约球场，让周末更精彩',
  },
];

function holidayDesign(form: FormState): HolidayDesign | undefined {
  if (form.holiday === '自定义') {
    const name = form.customHoliday.trim();
    return name
      ? {
          name,
          themes: [`相聚${name}，热爱不散场`, `${name}相约球场，为梦而战`, '并肩作战，让热爱闪光'],
          colors: ['#20bfae', '#f4b653', '#b76be0'],
          visual:
            '青色、橙金与紫色的多彩渐变，使用篮球、运动轨迹和柔和聚光灯呼应假期聚会；不猜测该节日的宗教符号、法定日期或习俗',
          slogan: '以球会友，把精彩留在假期',
        }
      : undefined;
  }
  return holidayDesigns.find((item) => item.name === form.holiday);
}

function holidayCompetitionNames(design: HolidayDesign) {
  return [`${design.name}篮球友谊赛`, `${design.name}篮球邀请赛`, `${design.name}公益篮球赛`];
}

function copyOptions(form: FormState) {
  const design = holidayDesign(form);
  return {
    competition: [
      ...new Set([...(design ? holidayCompetitionNames(design) : []), ...competitionNames]),
    ],
    theme: [...new Set([...(design?.themes ?? []), ...positiveThemes])],
    slogan: [...new Set([...(design ? [design.slogan] : []), ...sloganPresets])],
  };
}

function pickDifferent(options: string[], current: string) {
  const candidates = options.filter((value) => value !== current);
  return candidates[Math.floor(Math.random() * candidates.length)] ?? options[0];
}

function applyHolidayCopy(form: FormState): FormState {
  const design = holidayDesign(form);
  return design
    ? {
        ...form,
        competition: pickDifferent(holidayCompetitionNames(design), form.competition),
        theme: pickDifferent(design.themes, form.theme),
        slogan: design.slogan,
      }
    : form;
}

function holidayPromptLines(form: FormState, templateId: TemplateId) {
  const design = holidayDesign(form);
  if (!design) return [];
  const restrained = !showsIntensity(templateId);
  return [
    '【节日／假期视觉构思】',
    `用户选择的氛围：${design.name}。该名称仅为设计指令，不额外生成标签文字；只显示本模板已有的准确文案。`,
    restrained
      ? `以 ${design.colors.join('、')} 作少量渐变和边角点缀；公益保持温暖、克制，通知优先使用警示色与清晰信息层级。不得增加欢庆烟花、节庆祝福、随机主题或赛前标语，取消通知不营造开赛庆祝氛围。`
      : `${design.visual}。主调参考 ${design.colors.join('、')}，辅以协调的第四种颜色，保持缤纷多彩；节日元素与篮球共同构图，装饰不能遮挡队名、日期、星级或比分。`,
    '节日配色优先于通用背景预设，球队球服和原始 Logo 颜色严格保持原样。多场、多日赛程使用统一节日风格，并用不同日期色块区分。节日选择不改变实际日期、地点、场次、星级或比分；不自行推断法定假期或调休日期。',
    '',
  ];
}

const venuePresets = ['广东小城市石鼓文化体育中心', '石鼓公园网红球场', '石鼓镇政府球场'];

const charityReportTitle = '青锋比赛公益战报';
const cancelledNoticeStatus = '本场比赛已取消';
const cancelledNoticeReminder = '请各参赛队员及观众互相转告，感谢理解与配合。';
const noticeTitleTypography =
  '标题“比赛安排变更”必须使用定制中文艺术字：厚重字形、斜切笔锋、轻微前倾，搭配金属白至暖金／警示橙渐变、清晰描边和短距立体投影；六个字完整、易读，不使用普通细体，也不靠叠加多份文字制造效果。若已勾选赛事名称，先在海报最顶部独占一行居中展示赛事名称，再在其下方展示该艺术字标题；未显示赛事名称时，顶部直接以该标题开篇。不添加发布方标识、发布单位或固定署名。1080px 宽画布中标题缩小至 56–64px，作为顶部艺术字标题；取消通知中约为状态字号的一半，不得自动放大或抢占状态文案的视觉重心。';
const cancelledStatusTypography =
  '唯一状态必须放大为 112–124px 超粗大字，明显大于艺术字标题，成为第一视觉焦点；独占整行并居中，使用深红横向底板与高对比暖白文字，行内不并排放置图标，确保大字不拥挤。不得缩成小胶囊或角标；与标题留出间距，完整显示、不裁切，仍然只出现一次。';

function noticeReminder(form: FormState) {
  if (form.noticeType !== '比赛取消') return form.noticeMessage;
  // Remove standalone status repetitions from legacy reminders without changing
  // meaningful instructions such as cancelling travel or registration.
  const punctuation = /[，,。.!！？?；;\r\n]+$/;
  const statusOnly =
    /^(?:(?:本场|本次|该场)?(?:比赛|赛事)(?:已|已经)?取消|(?:已|已经)取消|取消(?:本场|本次|该场)?(?:比赛|赛事))$/;
  const clauses = form.noticeMessage.match(/[^，,。.!！？?；;\r\n]+[，,。.!！？?；;\r\n]*/g) ?? [];
  return clauses
    .filter((clause) => !statusOnly.test(clause.replace(punctuation, '').trim()))
    .join('')
    .trim()
    .replace(/[，,；;]+$/, '。');
}

function randomPositiveTheme(currentTheme?: string) {
  const options = positiveThemes.filter((theme) => theme !== currentTheme);
  return options[Math.floor(Math.random() * options.length)] ?? positiveThemes[0];
}

function randomCompetitionName(currentName?: string) {
  const options = competitionNames.filter((name) => name !== currentName);
  return options[Math.floor(Math.random() * options.length)] ?? competitionNames[0];
}

function formatPosterDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return `${year}年${month}月${day}日`;
}

function weekdayLabel(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return '';
  return `周${['日', '一', '二', '三', '四', '五', '六'][parsed.getUTCDay()]}`;
}

function WeekdayBurst({ date }: { date: string }) {
  const weekday = weekdayLabel(date);
  return weekday ? <span className="scbp-weekday-burst">{weekday}</span> : null;
}

function MatchDateTimeParts({ date, time }: { date: string; time?: string }) {
  return (
    <span className="scbp-match-date-time-parts">
      <span className="scbp-match-calendar-date">{date ? formatPosterDate(date) : '待填日期'}</span>
      {weekdayLabel(date) && (
        <>
          {' '}
          <WeekdayBurst date={date} />
        </>
      )}
      {time !== undefined && (
        <>
          {' '}
          <b className="scbp-match-clock-time">{time || '待填时间'}</b>
        </>
      )}
    </span>
  );
}

function getCurrentMatchDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day']
    .map((type) => parts.find((part) => part.type === type)!.value)
    .join('-');
}

function donationText(donation: DonationEntry) {
  const name = donation.name.trim();
  const amount = donation.amount.trim();
  if (!name && !amount) return '';
  if (!amount) return name;
  return `${name || '公益赞助'} +${amount}元`;
}

function donationTotal(donations: DonationEntry[]) {
  return donations.reduce((total, donation) => total + Number(donation.amount || 0), 0);
}

function filledPrizes(form: FormState) {
  return form.prizes
    .map((prize) => ({
      ...prize,
      name: prize.name.trim(),
      item: prize.item.trim(),
      quantity: prize.quantity.trim(),
      condition: prize.condition.trim(),
      sponsor: prize.sponsor.trim(),
    }))
    .filter(
      (prize) => prize.name || prize.item || prize.quantity || prize.condition || prize.sponsor,
    );
}

function prizeValidation(form: FormState) {
  const prizes = filledPrizes(form);
  if (!prizes.length) return '请至少填写一项奖项名称和奖品内容，再生成提示词。';
  const incomplete = prizes.find((prize) => !prize.name || !prize.item);
  return incomplete ? '请补齐每项的奖项名称和奖品内容；不需要的奖项可删除或清空。' : '';
}

function prizeLines(prize: PrizeEntry) {
  return [
    prize.name,
    `奖品：${prize.item}`,
    ...(prize.quantity ? [`数量／规格：${prize.quantity}`] : []),
    ...(prize.condition ? [`获奖条件：${prize.condition}`] : []),
    ...(prize.sponsor ? [`奖品赞助：${prize.sponsor}`] : []),
  ];
}

const prizeAccuracyRule =
  '奖品属于赛事奖励，不是公益捐款，不得折算或累计进公益金额。逐项保留奖项、奖品、数量／规格、获奖条件和对应赞助方；空白可选字段直接省略，不写待定，不补造品牌、价值、数量、条件、赞助商或领取方式。仅做赛前预告，不能预先宣布获胜球队或获奖球员；奖项图标仅作分类标识，不代表另有实物奖杯。';

function prizeVisualStyle(style: string) {
  return style
    .replace('巨型比分', '奖品名称')
    .replace(
      '奖杯、胜利横幅与获胜标记仅在终场且存在实际胜者时使用，平局禁止胜利效果。',
      '突出奖品与公平竞技，不预设胜者。',
    );
}

const commercialDesignDirection =
  '采用专业商业体育广告的创意构图：围绕本模板的核心信息建立明确视觉焦点，以大幅篮球或运动人物、定制中文艺术字、层次光影和整齐信息网格形成完整主视觉；主次对比强烈，装饰克制，保持大字号与充足安全留白。整体缤纷多彩，以青色、电光蓝、橙金、明黄、紫红等协调配色营造鲜明、精致的赛事广告质感，球队球服与原始 Logo 颜色仍保持准确。公益模板突出真实结果与温暖公益信息，变更模板突出通知内容；不得用商业装饰挤压必要数据。';
const commercialContentRule =
  '底部不设置固定球队署名、发布单位或额外页脚，以本模板已有内容和适当留白自然收束。商业构思仅用于视觉设计，不作为画面文字；不虚构商业品牌、赞助商、购票价格、二维码或联系方式。用户已填写的球队、奖品及公益赞助信息必须完整保留。';
const teamNameColorRule =
  '【队名与球服同色（必须执行）】每支球队名称的文字填充色必须与该队球服颜色完全一致，按对应场次的主客队颜色逐一绑定。所有对阵、比分、阵容及胜负结果中的队名均遵守此规则，不能仅用同色色点、下划线或边框代替队名字色；不得统一成白色、金色或按日期色带改色。节日配色、装饰配色、胜负状态和视频动效不得覆盖队名字色。若字色与背景接近，调整背景底板或添加高对比描边、阴影，保留队名原色；视频全程保持绑定。此规则只约束独立队名文字，已提供的原始 Logo 仍保持原图颜色。';
const teamNameTypographyRule =
  '【球队名称使用体育艺术字】双方球队名称统一设计为定制中文体育艺术字：超粗字重、轻微前倾、利落斜切笔锋、清晰高对比描边与短距立体投影，形成有力量感的赛事字标，不使用普通正文黑体代替。每队文字主体仍严格填充该队球服颜色，不用金属渐变、彩虹色或光效覆盖原色；艺术效果只用于字形、轮廓和阴影。双方使用同一套字形风格与相近字号，完整保留每一个字，笔画清楚，不错字、不缺字、不重影；长队名在各自区域内合理排版，不压住 VS 或比分。对阵、赛程、比分和阵容中的独立队名均遵守，视频入场后保持清晰稳定。';

const defaultMatchTime = '19:30';
const defaultIntensity = '3';

function validMatchTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function singleTimeValidation(form: FormState, templateId: TemplateId) {
  const needsTime =
    templateId !== 'pre-multi' &&
    (showsIntensity(templateId) || (templateId === 'change' && form.noticeType !== '比赛取消'));
  return needsTime && !validMatchTime(form.time) ? '请填写有效的开赛时间。' : '';
}

function normalizedIntensity(value?: string) {
  return /^[1-5]$/.test(value ?? '') ? value! : defaultIntensity;
}

function intensityText(value?: string) {
  return `比赛强度：${'★'.repeat(Number(normalizedIntensity(value)))}`;
}

function showsIntensity(templateId: TemplateId) {
  return !['charity', 'charity-campaign', 'sponsor', 'change'].includes(templateId);
}

function matchInformationOrderRule(templateId: TemplateId) {
  return templateId === 'pre-multi'
    ? '【比赛信息固定顺序】每场比赛从上到下严格排列为“比赛时间 → 比赛队伍 → 比赛强度”：日期与开赛时间位于双方队名及 VS／真实比分上方，比赛强度直接位于该场球队名称及 VS／比分整行下方，留出更宽的空隙（1080px 宽画布约 64–80px），作为该卡片的最后一行。每场保留自己的强度，不能合并为一条全场共用强度；共用赛事标语与地点在全部比赛卡片之后。视频保持各场时间、队伍与强度一一对应。'
    : '【比赛信息固定顺序】单场比赛从上到下排列为“比赛时间 → 比赛队伍 → 比赛强度 → 阵容／奖品／公益说明等补充信息（若有） → 赛事标语（若显示） → 比赛地点（若显示）”。时间必须位于双方队伍上方。紧凑的比赛强度条直接放在双方球队名称及 VS／比分整行的正下方，横向居中，与对阵行留出更宽的空隙（1080px 宽画布约 64–80px），不要紧贴文字，也不要拉开成大片空白。队伍与强度之间不插入阵容、奖品、公益说明或标语；每场只展示一份强度，补充内容排在强度下方。标语隐藏时，强度仍跟随对阵；地点继续作为最底部最后一行。图片与视频保持同样的顺序，并遵守显示开关。';
}
const competitionPlacementRule =
  '【赛事名称固定在最顶部】赛事名称作为海报顶部安全区的第一行，独占整行、横向居中，用清晰醒目的粗体呈现，深色海报使用暖金色、浅色公益海报使用深绿色，顶部仅保留必要安全边距。赛事名称上方不放主题、比赛时间、信息卡、发布标签或其他文字；赛事名称下方可用细金线与后续内容分隔，赛事主题或模板标题放在其下方，再到比赛信息卡或该模板主体。赛事名称仅出现一次，长名称完整换行，不能省略或截断；不塞进比赛信息卡或移到通知标题下方。视频也把赛事名称固定在顶部，其他内容依次在下方呈现；隐藏时不留空白占位。';
const matchInformationCardRule =
  '【比赛信息三合一整体卡片】将比赛时间、双方球队名称及 VS／真实比分、比赛强度设计为同一张完整的比赛信息卡，共享连续的深海军蓝渐变底板、统一闭合边框、圆角与内边距。顶部为与卡片连为一体的日期时间标题栏，时钟图标、完整日期和开赛时间清晰排列；中央为左右球队艺术字与居中的 VS／比分；底部以一条细金色分隔线接入小巧的强度标签与准确星数，保留对阵与强度之间的适度空隙。强度行沿用整张卡片底色，不再画另一块独立底板、独立边框或投影；三部分不能拆成三张漂浮卡片。单场只做一张信息卡，多场每场各有自己的完整信息卡，不跨场共用时间或强度，不缩小或取消场间宽幅留白。阵容名单、奖品、公益说明放在信息卡之后，标语与地点放在卡片外；地点仍为海报最底部一行。视频中先让整张卡片底板入场，再在卡片内部依次呈现时间、对阵和强度，三者保持同一容器和对齐关系。';
const venuePlacementRule =
  '【地点固定在最底部单行显示】比赛地点是整张海报最底部的最后一栏，位于当前模板允许的全部比赛信息、补充内容、提醒和赛事标语之后。每张只出现一次，将白色定位图标、地点标签和完整地点名称横向排列在同一行，压缩上下内边距，形成紧凑的通栏底部信息条，不做大卡片、不换行、不另起第二行。1080px 宽画布中地点字号约 36–44px，长地点按可用宽度适当收紧字距、采用窄体并等比例缩放，保持单行完整显示，不裁切、不省略文字；保留下边缘安全留白。地点栏下方不再放标语、说明、署名或其他信息。视频中地点也以同样的紧凑单行固定在画面最底部安全区，结束画面以地点作为最后一栏。';
const sloganSingleLineRule =
  '【赛事标语压缩为单行】赛事标语只出现一次，全部文字横向居中排在同一行，设计为精致的轻薄体育横幅：暖白至香槟金的细腻渐变粗体字，轻微向右倾斜并带短距柔和投影，字号比普通辅助文字略大，但小于队名与比赛强度；左右各加一组短金色双斜线，上下以向两端渐隐的细金线收边，辅以极淡金色底纹。采用紧凑字距，压缩上下留白，不拆成两行或多行，不做大标题或厚重大卡片。两端装饰不得挤压文字；长文优先减少装饰占宽。长标语按可用宽度等比例缩放，完整保留原文，不省略、不裁切。标语放在比赛信息及补充内容之后的底部收尾区；若已显示比赛地点，则标语与地点组成连续的底部区域，标语紧挨地点正上方，仅保留少量行间空隙，不插入其他内容或大块留白，地点继续作为最底部最后一行；地点隐藏时，标语单独在底部收尾。图片与视频保持同样的单行布局。';
const intensityVisualRule =
  '比赛强度由用户选择，范围为 1–5 星，5 星表示最强对抗。必须在当前模板规定的位置显示“比赛强度”及准确数量的金色实心五角星。视觉采用整张比赛信息卡底部的紧凑体育徽章行：与日期时间、双方球队共享深海军蓝渐变底板和外边框，顶部以细香槟金线分隔、左端保留短金色饰条，不另加独立底板或投影；“比赛强度”使用清晰的暖白粗体，与星星之间用细金线分隔。强度标签、星星和底板整体采用更小巧的辅助信息尺度，1080px 宽海报中星星约 56–66px、标签约 44–48px，压缩上下内边距和整体高度；星星采用统一大小的立体金色五角星，带浅金高光、琥珀色切面、细描边与短距投影，星距均匀，整组星星与标签在同一行居中对齐；留出适度内边距，形成紧凑而有质感的信息条。只绘制该场选定数量，不补空心星，不统一成五星，不增加数字评分、等级称号或额外说明，不根据队名、比分或其他场次自行推断。多日赛程每场保留独立星级条；星星清晰醒目但不能压过队名、比分和时间，不作为胜负、排名或球队战绩。视频沿用同样的造型与准确星数，可整条轻柔入场，展示后保持稳定，不闪烁、不循环点亮。';

const initialForm: FormState = {
  showCompetition: true,
  showTheme: true,
  showVenue: true,
  showSlogan: true,
  competition: competitionNames[0],
  holiday: '日常赛事',
  customHoliday: '',
  intensity: defaultIntensity,
  theme: positiveThemes[0],
  homeTeam: '青锋队',
  homeColor: '青色',
  awayTeam: '青年队',
  awayColor: '白色',
  date: '2026-08-30',
  time: defaultMatchTime,
  venue: venuePresets[0],
  slogan: '点燃激情，释放无限可能',
  matches: [
    {
      id: 'match-1',
      intensity: defaultIntensity,
      date: '2026-08-30',
      dateMode: 'auto',
      homeTeam: '青锋队',
      homeColor: '青色',
      awayTeam: '青年队',
      awayColor: '白色',
      time: defaultMatchTime,
      homeScore: '120',
      awayScore: '110',
    },
    {
      id: 'match-2',
      intensity: defaultIntensity,
      date: '2026-08-30',
      dateMode: 'auto',
      homeTeam: '渔网杯外援',
      homeColor: '蓝色',
      awayTeam: '恒讯队',
      awayColor: '橙色',
      time: defaultMatchTime,
      homeScore: '56',
      awayScore: '100',
    },
  ],
  multiMode: '多场预告',
  stage: '半场',
  homeScore: '120',
  awayScore: '110',
  donations: [
    { id: 'donation-1', name: '谢福芝裁判', amount: '10' },
    { id: 'donation-2', name: '青锋队', amount: '10' },
  ],
  prizes: [{ id: 'prize-1', name: '', item: '', quantity: '', condition: '', sponsor: '' }],
  charityTotal: '560',
  charityPurpose: '用于青锋公益助学与篮球公益行动',
  sponsorName: '爱心乡贤',
  sponsorGift: '为青锋队赞助比赛用篮球一个',
  sponsorMessage: '感谢热心支持，让每一次善意都被看见',
  homeRoster: '陈锋、谢福芝、梁浩、黄伟、李明',
  awayRoster: '张杰、刘强、王磊、赵鹏、周航',
  visualPreset: '自动匹配参考图',
  materialMode: '随机生成篮球球员',
  noticeType: '比赛时间调整',
  noticeStatus: '新安排已确认',
  oldInfo: '原定 19:00 开赛',
  newInfo: '调整至 19:30 开赛',
  reason: '场地安排调整',
  noticeMessage: '请各参赛队员及观众互相转告，以最新安排为准。',
  useLogo: true,
  useBackground: false,
  backgroundImage: '',
  backgroundName: '',
};

const visualStyles: Record<string, string> = {
  '奖品赛事·青金蓝':
    '深海军蓝篮球夜场，青色与白色保留双方球队识别，金色描边奖项卡作为视觉亮点；辅以橙色、电光蓝和少量紫红光效。上部用厚重中文艺术字点燃竞技氛围，比赛区先展示时间与双方对阵，对阵下方留出更宽的空隙展示紧凑的比赛强度，再以高对比奖品大字和奖项图标呈现奖励，奖品之后依次展示已勾选标语与底部地点；不提前呈现胜者或颁奖结果。',
  '热血对决·黑金橙':
    '深黑与深海军蓝夜场为底，顶部两侧强聚光灯；橙金火花、红蓝或双方球队色能量从左右向中央碰撞；中央篮球、球场地板反光、速度斜线和颗粒飞溅；标题使用粗犷毛笔飞白字或金属立体字，整体像专业篮球赛事主视觉。',
  '青锋战报·荧光绿黑':
    '黑色与深墨绿为底，青锋荧光绿作为绝对主色，搭配金属白和少量暖金；巨型比分使用厚重无衬线数字、描边、斜切和绿色外发光；加入篮球与场馆灯光，突出真实比分与球队对抗，不根据参考图预设胜者；奖杯、胜利横幅与获胜标记仅在终场且存在实际胜者时使用，平局禁止胜利效果。',
  '公益传递·暖金黑':
    '黑金或深蓝暖金配色，爱心轮廓、柔和光晕、篮球和公益手势作为辅助视觉；金额使用暖金或橙色巨型数字；信息卡采用金色描边、圆角矩形和清晰分隔线，兼具篮球力量感与温暖公益氛围。',
  '公益助学·清新绿白':
    '米白或浅暖白背景，青锋绿色为主色，橙色作金额强调；采用整洁的信息图式卡片、爱心、书本、幼苗和篮球元素，留出充分文字空间，整体亲和、透明、可信，不做夜场高燃效果。',
  '数据战报·蓝橙模块':
    '深蓝赛事背景，青蓝与橙红对抗配色；使用上下叠放的比赛卡、比分框、队标位和胜者角标，模块边界清楚、数字高对比，适合双赛和信息密集型战报。',
  '官方变更·警示橙青':
    '深海军蓝与黑色为底，使用警示橙、通知红和青锋青三层高对比配色；顶部加入克制的斜向警示纹衬托艺术字标题，原安排使用冷灰弱化，最新安排使用青色与橙金双重发光描边，整体像正式赛事运营公告，醒目、可信、便于转发。',
};

function resolvedVisualStyle(templateId: TemplateId, selectedStyle: string) {
  if (selectedStyle !== '自动匹配参考图') return selectedStyle;
  if (templateId === 'pre-prize') return '奖品赛事·青金蓝';
  if (templateId === 'charity-campaign') return '公益助学·清新绿白';
  if (templateId === 'pre-charity' || templateId === 'sponsor') return '公益传递·暖金黑';
  if (templateId === 'live' || templateId === 'final' || templateId === 'charity')
    return '青锋战报·荧光绿黑';
  if (templateId === 'change') return '官方变更·警示橙青';
  if (templateId === 'pre-multi') return '数据战报·蓝橙模块';
  return '热血对决·黑金橙';
}

const matchAccents = ['#20bfae', '#377dff', '#f28c28', '#b66bff', '#ed668e', '#d4a526'];
const scheduleMode = '多日赛程（单张）';

function addCalendarDays(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const day = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return '';
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function normalizeMatchSchedule(form: FormState): FormState {
  const matches: MatchEntry[] = [];
  for (const [index, match] of form.matches.entries()) {
    const dateMode = match.dateMode ?? 'auto';
    matches.push({
      ...match,
      dateMode,
      intensity: normalizedIntensity(match.intensity),
      time: match.time ?? defaultMatchTime,
      date:
        form.multiMode === scheduleMode && index > 0 && dateMode === 'auto'
          ? addCalendarDays(matches[index - 1].date, 1)
          : match.date,
    });
  }
  return {
    ...form,
    intensity: normalizedIntensity(form.intensity),
    time: form.time ?? defaultMatchTime,
    newInfo:
      form.noticeType === '比赛时间调整'
        ? form.time === ''
          ? ''
          : `调整至 ${form.time ?? defaultMatchTime} 开赛`
        : form.newInfo,
    matches,
  };
}

const draftStorageBaseKey = 'poster-draft:v1';
type DraftStatus = {
  kind: 'loading' | 'empty' | 'saved' | 'load-error' | 'save-error' | 'clear-error';
  message: string;
};
const maxBackgroundDataLength = 900_000;

function validBackgroundImage(value: string) {
  return (
    value.length <= maxBackgroundDataLength &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

function usesBackground(form: FormState) {
  return form.useBackground && validBackgroundImage(form.backgroundImage);
}

async function prepareBackgroundImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw new Error('请选择 JPG、PNG 或 WebP 图片。');
  if (!file.size || file.size > 10 * 1024 * 1024)
    throw new Error('图片不能为空，且不能超过 10MB。');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('图片无法读取，请重新选择一张有效图片。');
  }
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 40_000_000)
      throw new Error('图片尺寸过大或无效，请使用不超过 4000 万像素的图片。');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器暂时无法处理图片，请重试。');
    for (const edge of [1600, 1280, 960]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#0b1827';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.86, 0.72, 0.58]) {
        const data = canvas.toDataURL('image/jpeg', quality);
        if (validBackgroundImage(data)) return data;
      }
    }
    throw new Error('图片优化后仍过大，请换一张较小的图片。');
  } finally {
    bitmap.close();
  }
}

function backgroundPromptLines(form: FormState, video = false) {
  if (!usesBackground(form)) return [];
  return [
    '',
    '【使用用户背景图（优先于背景预设与节日背景）】',
    '使用随本提示词一起提供的 poster-background.jpg 作为实际底图，与网页下载的背景图保持一致。文字提示词本身不包含图片，若未收到背景素材，请先索取素材，不得自行生成替代背景。',
    '背景图居中、等比铺满竖版画面，可适度裁切边缘，禁止拉伸、重绘或用预设球馆替换。可为文字添加轻薄遮罩或局部信息底板，但必须保留原图主体与可辨识细节，不能被整片不透明渐变覆盖。',
    '缤纷配色与节日装饰用于文字外围、卡片和边缘点缀；球队字色与球服仍一致，所有赛程及信息勾选规则继续生效。不得照抄背景图内已有的队名、日期、比分或其他文字；文字区域优先覆盖旧字，重新排版仅使用本次允许的信息。',
    ...(video
      ? [
          '将提供的背景图放到 public/poster-background.jpg，通过 staticFile("poster-background.jpg") 引用，用 CanvasImage 等比铺满各场景底层；可用帧驱动的轻微推近，保持背景稳定，不闪烁、不切换为其他背景。',
        ]
      : ['以附上的这张背景图进行海报合成，叠加本次准确文字、球队信息与必要装饰。']),
  ];
}

function freshForm(): FormState {
  const date = getCurrentMatchDate();
  return {
    ...initialForm,
    date,
    theme: randomPositiveTheme(initialForm.theme),
    competition: randomCompetitionName(initialForm.competition),
    matches: initialForm.matches.map((match) => ({ ...match, date })),
    donations: initialForm.donations.map((item) => ({ ...item })),
    prizes: initialForm.prizes.map((item) => ({ ...item })),
  };
}

function draftRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function draftEntries<T extends Record<string, string>>(value: unknown, defaults: T): T[] {
  if (!Array.isArray(value) || !value.length) throw new Error('草稿列表无效');
  const ids = new Set<string>();
  return value.map((item) => {
    if (!draftRecord(item)) throw new Error('草稿条目无效');
    const entry = Object.fromEntries(
      Object.entries(defaults).map(([key, fallback]) => {
        if (item[key] === undefined && key !== 'intensity' && key !== 'dateMode')
          throw new Error('草稿条目字段缺失');
        const field = item[key] === undefined ? fallback : item[key];
        if (typeof field !== 'string') throw new Error('草稿字段无效');
        return [key, field];
      }),
    ) as T;
    if (!entry.id || ids.has(entry.id)) throw new Error('草稿编号无效');
    ids.add(entry.id);
    return entry;
  });
}

function parseDraft(raw: string): { form: FormState; activeTemplate: TemplateId; savedAt: string } {
  const draft: unknown = JSON.parse(raw);
  if (!draftRecord(draft) || draft.version !== 1 || !draftRecord(draft.form))
    throw new Error('草稿版本或结构不支持');
  if (!templates.some((item) => item.id === draft.activeTemplate)) throw new Error('草稿模板无效');
  if (typeof draft.savedAt !== 'string' || !Number.isFinite(Date.parse(draft.savedAt)))
    throw new Error('草稿时间无效');
  const form = { ...initialForm, date: getCurrentMatchDate() };
  for (const key of Object.keys(initialForm) as Array<keyof FormState>) {
    if (['matches', 'donations', 'prizes'].includes(key) || draft.form[key] === undefined) continue;
    if (typeof draft.form[key] !== typeof initialForm[key]) throw new Error('草稿字段类型不支持');
    Object.assign(form, { [key]: draft.form[key] });
  }
  // Existing drafts contain the actual dates; do not infer that they are automatic.
  form.matches = draftEntries(draft.form.matches, {
    ...initialForm.matches[0],
    id: '',
    dateMode: 'manual',
  });
  if (form.matches.some((match) => !['auto', 'manual'].includes(match.dateMode)))
    throw new Error('草稿日期设置无效');
  form.donations = draftEntries(draft.form.donations, { ...initialForm.donations[0], id: '' });
  form.prizes = draftEntries(draft.form.prizes, { ...initialForm.prizes[0], id: '' });
  if (!['日常赛事', '自定义', ...holidayDesigns.map((item) => item.name)].includes(form.holiday))
    throw new Error('草稿节日选项不支持');
  if (!['多场预告', '多场战报', scheduleMode].includes(form.multiMode))
    throw new Error('草稿赛程模式不支持');
  if (form.backgroundImage && !validBackgroundImage(form.backgroundImage))
    throw new Error('草稿背景图格式无效');
  if (!form.backgroundImage) form.useBackground = false;
  return {
    form: normalizeMatchSchedule(form),
    activeTemplate: draft.activeTemplate as TemplateId,
    savedAt: draft.savedAt,
  };
}

function serializeDraft(
  form: FormState,
  activeTemplate: TemplateId,
  savedAt = new Date().toISOString(),
) {
  return JSON.stringify({ version: 1, savedAt, activeTemplate, form });
}

function scheduleDate(date: string) {
  const weekday = weekdayLabel(date);
  return weekday ? `${formatPosterDate(date)} ${weekday}` : date;
}

const weekdayBurstRule =
  '【星期与爆炸底纹】每场根据实际比赛日期自动计算星期，严格使用准确数据中的周一至周日，不能按开赛时间、当前日期或其他场次推断。比赛信息栏按“完整日期 → 星期徽章 → 该场开赛时间”排列，星期只显示一次；在星期文字正后方的底层绘制橙金色漫画爆炸形背景：不规则放射锯齿、深蓝细描边、暖黄中心高光与轻微短投影，形成醒目而紧凑的体育爆炸贴纸。底纹只衬托星期，深蓝粗体星期文字置于最上层；不得遮挡日期、开赛时间和球队名称，不得额外生成 BOOM、BANG、爆、星期标签或其他文字，不增加新的独立信息卡。多场逐场匹配自己的日期与星期，保留各场时间只出现一次的规则；长日期可在同一个时间标题块内换行，不能裁切。视频沿用准确星期与同样的底纹，随日期时间栏同组入场后保持稳定，不闪烁、不循环爆炸。';

function scheduleGroups(matches: MatchEntry[]) {
  const groups = new Map<string, Array<{ match: MatchEntry; index: number }>>();
  matches.forEach((match, index) => {
    const entries = groups.get(match.date) ?? [];
    entries.push({ match, index });
    groups.set(match.date, entries);
  });
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => ({
      date,
      entries: entries.sort(
        (a, b) => a.match.time.localeCompare(b.match.time) || a.index - b.index,
      ),
    }));
}

function matchDateRange(matches: MatchEntry[]) {
  const dates = matches
    .map((match) => match.date)
    .filter(Boolean)
    .sort();
  if (!dates.length) return '';
  const first = formatPosterDate(dates[0]);
  const last = formatPosterDate(dates[dates.length - 1]);
  return first === last ? first : `${first} — ${last}`;
}

function matchLabel(index: number) {
  const numerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  return `第${numerals[index] ?? index + 1}场`;
}

function matchCaption(index: number) {
  return `${String(index + 1).padStart(2, '0')} ${matchLabel(index)}`;
}

function matchPages(matches: MatchEntry[]) {
  return Array.from({ length: Math.ceil(matches.length / 2) }, (_, page) =>
    matches.slice(page * 2, page * 2 + 2),
  );
}

const multiMatchDisplayRule =
  '【每场信息顺序（优先于通用排版）】每场只按“比赛时间 → 比赛队伍 → 比赛强度”排列，不展示场次序号、场次名称或编号徽章；战报在对阵位置保留真实比分。比赛时间是每场的第一视觉焦点：日期、星期和开赛时间连排，开赛时间紧跟日期与星期，每场只出现一次；置于卡片或日期分组最上方，用高对比彩色底板、加粗大字与时钟图标突出，时间信息字号至少为队名的 1.2 倍，不能缩成辅助小字。下方展示双方队名及 VS／比分，再下方展示该场准确星级。每场使用横向通栏的三合一信息卡，时间、对阵和强度共享同一底板与外框，强度仅用细线与对阵分隔，不另套独立卡片；卡片占画布宽度 96%，左右各留 2% 安全边距；所有比赛只允许单列上下堆叠，禁止双列、多列、左右并排小卡片或把赛程缩在画面中央。每场日期时间条、对阵行和星级行使用同一通栏宽度，双方队名分居左右、VS／比分居中，不为人物或装饰预留侧栏。优先压缩标题区与非必要装饰，将主要画面空间留给赛程，同时保留卡片内部留白与场间分隔，不能通过缩小核心文字或挤掉场间距容纳更多比赛。不同比赛以独立卡片、清晰边框、不同色带和明显留白区分；相邻两场不能紧贴、共用底板或只靠一条细线区分，不能把上一场强度行与下一场日期条连成一块。多日赛程中，每个日期的“日期时间＋双方队名＋比赛强度”必须完整包在自己的独立底板和闭合边框内；上一张日期卡片在强度行后收口，留出贯穿整行的宽空白，再开始下一张日期卡片。场间空白至少是日期时间与对阵之间留白的 3 倍，不能只拉开卡片内部三行的距离；不同日期不得共用连续底板，手机缩略图下也要一眼分清相邻两天。队名字色仍与各自球服一致。视频先展示日期时间，再让对阵和星级进入，日期时间在该场景内持续清晰可见；分镜序号仅供代码组织，不渲染到画面。';

const multiMatchTypography =
  '1080×1920 画布中，每场卡片横向占画布宽度 96%，文字距画布左右边缘至少 40px；日期与开赛时间约 88–104px、队名约 72–84px，时间字号至少为队名的 1.2 倍；星级图形约 56–66px，强度标签约 44–48px，已勾选地点按底部紧凑单行规则排版。相邻比赛卡片或日期分组之间保留 120–144px 的净间距（以 1080px 宽画布为基准，4K 等比例放大），从上一张卡片的底边量到下一张卡片的顶边；这段间隔必须贯穿整行，只露出海报背景，不放文字、人物、色带或装饰；每张卡片上下内边距至少 40px，日期时间与对阵之间保留 32–40px 留白，对阵与强度之间加大到 64–80px，让更小巧的强度条稍向下放。整体以三行通栏信息为主：日期时间、对阵、强度。日期时间过长时在同一标题块内自然换行，不截断、不重复；长队名允许在自己的半区换行，禁止截断或缩成小字；VS／比分不挤占队名空间。减少无关装饰，保留清晰的场间分隔，保证手机端无需放大即可阅读。';

function matchDataLine(match: MatchEntry, index: number, report: boolean, timeReference = '') {
  return `比赛时间：${scheduleDate(match.date)} ${timeReference ? `（开赛时间${timeReference}）` : match.time}；比赛队伍：主队 ${match.homeTeam}（球服／识别色：${match.homeColor}；队名字色：${match.homeColor}）${report ? `，比分 ${match.homeScore} : ${match.awayScore}，` : ' VS '}客队 ${match.awayTeam}（球服／识别色：${match.awayColor}；队名字色：${match.awayColor}）；${intensityText(match.intensity)}；卡片装饰色带：${matchAccents[index % matchAccents.length]}，不改变球队色。`;
}

function multiMatchValidation(form: FormState) {
  form = normalizeMatchSchedule(form);
  if (!form.matches.length) return '请至少添加一场比赛。';
  const incomplete = form.matches.findIndex(
    (match) =>
      ![match.homeTeam, match.awayTeam, match.homeColor, match.awayColor, match.date].every(
        (value) => value?.trim(),
      ),
  );
  if (incomplete !== -1)
    return `请补齐${matchLabel(incomplete)}的双方队名、球服颜色和比赛日期，或删除该场。`;
  const missingTime = form.matches.findIndex((match) => !validMatchTime(match.time));
  if (missingTime !== -1) return `请填写${matchLabel(missingTime)}有效的开赛时间。`;
  if (form.multiMode === '多场战报') {
    const missingScore = form.matches.findIndex(
      (match) => ![match.homeScore, match.awayScore].every((score) => /^\d+$/.test(score.trim())),
    );
    if (missingScore !== -1) return `请填写${matchLabel(missingScore)}的双方比分（非负整数）。`;
  }
  return '';
}

const basicInfoOptions = [
  { key: 'showCompetition', field: 'competition', label: '赛事名称' },
  { key: 'showTheme', field: 'theme', label: '赛事主题' },
  { key: 'showSlogan', field: 'slogan', label: '赛事标语' },
  { key: 'showVenue', field: 'venue', label: '比赛地点' },
] as const;

function basicInfoAvailability(form: FormState, templateId: TemplateId) {
  const coreOnly = ['charity', 'charity-campaign', 'sponsor'].includes(templateId);
  return {
    showCompetition: templateId !== 'charity',
    showTheme: !coreOnly && templateId !== 'change',
    showVenue: !coreOnly && !(templateId === 'change' && form.noticeType === '比赛取消'),
    showSlogan: !coreOnly && templateId !== 'change',
  };
}

function basicVisibility(form: FormState, templateId: TemplateId) {
  const allowed = basicInfoAvailability(form, templateId);
  return Object.fromEntries(
    basicInfoOptions.map(({ key, field }) => [
      key,
      allowed[key] && form[key] !== false && !!form[field].trim(),
    ]),
  ) as Record<(typeof basicInfoOptions)[number]['key'], boolean>;
}

function basicVisibilityRule(form: FormState, templateId: TemplateId) {
  const visible = basicVisibility(form, templateId);
  const included = basicInfoOptions.filter(({ key }) => visible[key]).map(({ label }) => label);
  const excluded = basicInfoOptions.filter(({ key }) => !visible[key]).map(({ label }) => label);
  return [
    '【基础信息显示规则（优先于通用版式描述）】',
    `允许展示的基础信息：${included.join('、') || '无'}。`,
    ...(excluded.length
      ? [
          `不展示：${excluded.join('、')}。这些项目不生成正文、标签、图标、占位文字或替代文案，也不从节日主题推断补回；收起对应空区，扩大核心内容。`,
        ]
      : []),
    '本模板原本需要的赛程与核心信息完整保留，特殊模板不补入原本隐藏的信息；固定标题、比分、奖品和公益明细仍按本模板规则显示。图片与视频遵守同一选择，分镜也不得恢复隐藏项目。',
  ].join('\n');
}

function layoutBlueprint(templateId: TemplateId, form: FormState) {
  const visible = basicVisibility(form, templateId);
  const top =
    [
      visible.showCompetition && '海报最顶部独占整行居中展示赛事名称',
      visible.showTheme &&
        (visible.showCompetition ? '赛事名称下方展示正能量艺术字主题' : '顶部展示正能量艺术字主题'),
    ]
      .filter(Boolean)
      .join('；') || '顶部不设额外文案区，核心内容向上展开';
  const footer =
    [
      visible.showSlogan &&
        `全部比赛内容及补充信息之后，在底部用轻薄暖金色体育横幅单行展示赛事标语${visible.showVenue ? '，紧挨比赛地点上方，仅留少量行间空隙' : '并收尾'}`,
      visible.showVenue &&
        '最后在海报最底部用紧凑单行展示定位图标、地点标签与完整比赛地点，地点下方不再放任何信息',
    ]
      .filter(Boolean)
      .join('；') || '底部以核心内容自然收束，不留空白信息栏';
  const competitionNote = visible.showCompetition
    ? '顶部先独占整行居中展示赛事名称；其下方'
    : '顶部';
  const matchStack = `比赛区使用统一比赛信息卡，从上到下依次为卡片顶部日期时间栏、${templateId === 'live' || templateId === 'final' ? '双方队名与准确比分' : '双方队名与 VS'}，时间配白色时钟图标并始终位于队伍上方${showsIntensity(templateId) ? '；双方队名及 VS／比分整行正下方留出更宽的空隙，再展示紧凑的比赛强度条' : ''}`;
  const blueprints: Record<TemplateId, string> = {
    'pre-single': `${top}；${matchStack}；对阵层左右两队对峙，中央设置巨大火焰感“VS”和悬浮篮球；${footer}。`,
    'pre-charity': `${top}；${matchStack}；强度条下方加入绿色或金色公益信息条，保留“一场球·一份爱”和公益用途；${footer}。`,
    'pre-prize': `${top}；${matchStack}；强度条下方使用独立的“赛事奖品”金色描边模块，逐项展示奖项名称、奖品、数量／规格、获奖条件及对应赞助方；${footer}。1–2 项单列，3–6 项双列；超过 6 项分成多张 9:16 海报，每张最多 6 项，各张重复比赛信息，全部奖项按顺序完整覆盖，不能缩小到不可读或省略后续奖项。`,
    'pre-multi':
      form.multiMode === scheduleMode
        ? `只生成一张包含全部 ${form.matches.length} 场比赛的 9:16 多日赛程总览。${top}；中部按各场实际填写的日期从早到晚分组，同日允许多场，也允许不连续日期。每个日期使用完整独立的日期分组，分组之间留出宽幅空白；每场开赛时间紧接自己的日期与星期，组成完整日期时间栏，时钟图标放在左侧；下方依次展示横向对阵行与独立强度行，不再重复放时间。同日多场也必须逐场使用自己的时间，不得用首场时间代替其他场次，不得擅自改日期或强制顺延。无论比赛数量多少，每个日期分组与每场比赛都必须横向通栏、单列从上到下排列，禁止双列或多列缩小卡片。${footer}。日期与队名用大号高对比文字，优先减少人物装饰与标题区占用，保留每场之间的明显间距。全部场次只排在这同一张图片内，禁止自动分张、只取前两场或遗漏后面的日期；不能把不同日期的比赛合并成同一天。`
        : `${top}；共 ${form.matches.length} 场比赛，按顺序生成 ${Math.ceil(form.matches.length / 2)} 张 9:16 海报，每张最多 2 场。中部为横向铺满可用宽度、单列上下堆叠的独立${form.multiMode === '多场战报' ? '比分' : '对阵'}卡，每场从醒目的日期与开赛时间开始，再展示双方队名、球队色、${form.multiMode === '多场战报' ? '比分' : 'VS'}及比赛强度；用独立闭合边框、不同色带与宽幅空白区分，不添加场次序号或场次名称。每场卡片将独立日期、星期和开赛时间连在同一条信息内，时间紧跟日期与星期；每张均按相同勾选设置排版；${footer}。必须覆盖全部场次，禁止只生成前两场，禁止缩小字体硬塞所有比赛。`,
    lineup: `${top}；${matchStack}；强度条下方分成左右两列阵容名单卡，主队和客队标题、名单严格对应；${footer}。`,
    countdown: `${top}；用超大刷字“今晚开打”固定标题与篮球、聚光灯、斜向速度线制造迫近感；${matchStack}；${footer}。`,
    live: `${top}；${matchStack}；对阵层保留比赛阶段标签，当前比分使用超大数字，比所有文字更醒目；${footer}。`,
    final: `${top}；${matchStack}；对阵层突出超大终场比分，只在实际胜者一侧以奖杯和“获胜”标识强化结果，队名字色仍按球服；${footer}。`,
    charity: `顶部仅使用“${charityReportTitle}”固定标题；上半部分展示双方队名、超大终场比分和实际胜负结果；下半部分用独立金色或绿色描边公益卡，完整展示全部赞助人／单位、各笔金额、本场新增公益金额、累计公益金额和公益用途，根据明细数量自适应排版。底部以公益用途与适当留白收束。禁止展示赛事名称、随机主题、日期、开赛时间、比赛地点或赛前标语。`,
    'charity-campaign': `${visible.showCompetition ? '最顶部居中展示赛事名称；下方为' : '顶部为'}“一场球·一份爱／青锋公益助学行动”；中央用超大金额数字展示累计公益金额；下方完整展示全部爱心赞助名单，1 至 2 条使用单列、3 条及以上自动改为双列或紧凑多列，再放公益用途说明；底部放透明公益承诺与温暖口号，信息清晰、可信。`,
    sponsor: `${visible.showCompetition ? '最顶部居中展示赛事名称；下方为' : '顶部为'}暖金刷字“爱心赞助”；中央突出赞助人姓名，并以篮球或赞助物品作为主视觉；中下部用金色描边信息卡展示赞助内容和感谢语；底部放公益口号，温暖但仍保持篮球赛事质感。`,
    change:
      form.noticeType === '比赛取消'
        ? `${competitionNote}以较小的“比赛安排变更”艺术字为标题，斜向警示纹作装饰，随后以明显更大、独占整行的红色大字区突出文字清单中的唯一状态文案，作为第一视觉焦点，全图仅出现一次。中部展示双方对阵与冷灰删除线原安排卡；下部只放变更原因与转告提醒。不再设置状态箭头、结果卡、印章或同义状态标签。禁止出现新的比赛日期、时间、地点、时钟图标或定位图标。`
        : `${competitionNote}以较小的“比赛安排变更”艺术字为标题，斜向警示纹作装饰，随后只放确认状态，不显示表单中选择的通知类型。中部先放双方对阵条，再将“原安排”置于冷灰弱化卡片，将“最新安排”置于青色与橙金双重高亮卡片，两者用清晰的向下箭头和“已调整”连接。下部用独立原因卡和提醒卡展示变更原因、转告文案；以时钟信息栏展示最新日期和时间；${footer}。禁止把原安排与最新安排做成相同权重。`,
  };
  return blueprints[templateId];
}

function buildPrompt(form: FormState, templateId: TemplateId) {
  form = normalizeMatchSchedule(form);
  const visible = basicVisibility(form, templateId);
  if (singleTimeValidation(form, templateId)) return singleTimeValidation(form, templateId);
  if (templateId === 'pre-prize' && prizeValidation(form)) return prizeValidation(form);
  if (templateId === 'pre-multi' && multiMatchValidation(form)) return multiMatchValidation(form);
  const template = templates.find((item) => item.id === templateId) ?? templates[0];
  const winner =
    Number(form.homeScore) > Number(form.awayScore)
      ? form.homeTeam
      : Number(form.homeScore) < Number(form.awayScore)
        ? form.awayTeam
        : '双方战平';
  const selectedStyle = resolvedVisualStyle(templateId, form.visualPreset);
  const isPureCharity = templateId === 'charity-campaign' || templateId === 'sponsor';
  const isCharityReport = templateId === 'charity';
  const isCancelledNotice = templateId === 'change' && form.noticeType === '比赛取消';
  const donationTexts = form.donations.map(donationText).filter(Boolean);
  const prizes = templateId === 'pre-prize' ? filledPrizes(form) : [];
  const exactText = isCharityReport
    ? [charityReportTitle]
    : templateId === 'change'
      ? [...(visible.showCompetition ? [form.competition] : []), '比赛安排变更']
      : [
          ...(visible.showCompetition ? [form.competition] : []),
          ...(visible.showTheme ? [form.theme] : []),
        ];

  if (!isPureCharity) {
    if (templateId !== 'pre-multi') exactText.push(form.homeTeam, form.awayTeam);
    if (!isCancelledNotice && !isCharityReport) {
      if (templateId === 'pre-multi') {
        exactText.push(
          ...(form.multiMode !== scheduleMode ? [`赛程日期：${matchDateRange(form.matches)}`] : []),
          ...(visible.showVenue ? [`比赛地点：${form.venue}`] : []),
        );
      } else {
        exactText.push(
          templateId === 'change' && form.noticeType === '比赛时间调整'
            ? `最新日期：${scheduleDate(form.date)}`
            : `${templateId === 'change' ? '最新时间' : '比赛时间'}：${scheduleDate(form.date)} ${form.time}`,
          ...(visible.showVenue
            ? [`${templateId === 'change' ? '最新地点' : '比赛地点'}：${form.venue}`]
            : []),
        );
      }
    }
    if (visible.showSlogan) exactText.push(form.slogan);
  }

  if (templateId === 'pre-charity') exactText.push('一场球·一份爱', form.charityPurpose);
  if (showsIntensity(templateId) && templateId !== 'pre-multi')
    exactText.push(intensityText(form.intensity));
  if (templateId === 'pre-prize') exactText.push('赛事奖品', ...prizes.flatMap(prizeLines));
  if (templateId === 'countdown') exactText.push('今晚开打');
  if (templateId === 'live') exactText.push(form.stage, `${form.homeScore} : ${form.awayScore}`);
  if (templateId === 'final' || templateId === 'charity')
    exactText.push(
      `${form.homeScore} : ${form.awayScore}`,
      winner === '双方战平' ? winner : `${winner}获胜`,
    );
  if (templateId === 'pre-multi') {
    exactText.push(form.multiMode === scheduleMode ? '多日赛程' : form.multiMode);
    form.matches.forEach((match) => {
      exactText.push(
        `${scheduleDate(match.date)} ${match.time}`,
        match.homeTeam,
        match.awayTeam,
        intensityText(match.intensity),
      );
      if (form.multiMode === '多场战报') exactText.push(`${match.homeScore} : ${match.awayScore}`);
    });
  }
  if (templateId === 'lineup') exactText.push('双方阵容', form.homeRoster, form.awayRoster);
  if (templateId === 'charity' || templateId === 'charity-campaign') {
    exactText.push(
      '公益明细',
      ...donationTexts,
      `累计青锋公益金额 ${form.charityTotal}元`,
      form.charityPurpose,
    );
    if (isCharityReport) exactText.push(`本场新增公益金额 ${donationTotal(form.donations)}元`);
  }
  if (templateId === 'sponsor')
    exactText.push('爱心赞助', form.sponsorName, form.sponsorGift, form.sponsorMessage);
  if (templateId === 'change') {
    exactText.push(
      isCancelledNotice ? cancelledNoticeStatus : form.noticeStatus,
      `原安排：${form.oldInfo}`,
      ...(!isCancelledNotice ? [`最新安排：${form.newInfo}`] : []),
      `变更原因：${form.reason}`,
      noticeReminder(form),
    );
  }

  const posterCount =
    templateId === 'pre-multi'
      ? form.multiMode === scheduleMode
        ? 1
        : Math.ceil(form.matches.length / 2)
      : Math.ceil(prizes.length / 6);
  const content = [
    `${posterCount > 1 ? `生成一组 ${posterCount} 张` : '生成一张'}手机竖版 9:16、高清 4K、缤纷多彩、可直接发布的专业商业体育广告风格的中文篮球海报。以当前表单的赛事、队名、球服颜色、比分和结果为准；参考图只取构图、信息层级与材质，不得复制参考图的球队身份、赛事数据或胜负。信息丰富但分区明确、主标题有力量、核心数字巨大、球队色和公益色准确。赛前及进行中不得预设胜负；终场胜利效果仅用于真实胜者，平局不使用胜利效果。`,
    '',
    `【海报类型】${template.name}`,
    `【参考视觉预设】${selectedStyle}`,
    templateId === 'pre-prize'
      ? prizeVisualStyle(visualStyles[selectedStyle])
      : isCancelledNotice
        ? visualStyles[selectedStyle].replace(
            '最新安排使用青色与橙金双重发光描边',
            '唯一状态使用通知红高亮',
          )
        : visualStyles[selectedStyle],
    '',
    '【固定版式结构】',
    layoutBlueprint(templateId, form),
    basicVisibilityRule(form, templateId),
    ...(visible.showCompetition ? [competitionPlacementRule] : []),
    ...(showsIntensity(templateId)
      ? [matchInformationOrderRule(templateId), matchInformationCardRule, intensityVisualRule]
      : []),
    '',
    '【只允许出现的文字】',
    ...exactText.filter(Boolean).map((text) => `“${text}”`),
  ];

  if (!isPureCharity) {
    content.push(
      '',
      '【比赛数据关系】',
      ...(templateId !== 'pre-multi'
        ? [
            `主队：${form.homeTeam}；球服颜色：${form.homeColor}；队名字色：${form.homeColor}`,
            `客队：${form.awayTeam}；球服颜色：${form.awayColor}；队名字色：${form.awayColor}`,
          ]
        : []),
      ...(showsIntensity(templateId) && templateId !== 'pre-multi'
        ? [intensityText(form.intensity)]
        : []),
    );
    if (isCharityReport) {
      content.push(
        '比赛已经结束：只展示双方队名、终场比分、胜负结果和公益情况，不输出任何比赛基础信息。',
      );
    } else if (isCancelledNotice) {
      content.push('本通知不包含新的比赛日期、时间或地点；状态只使用文字清单中的唯一文案。');
    } else if (templateId === 'pre-multi') {
      content.push(
        `${form.multiMode === scheduleMode ? '' : `赛程日期：${matchDateRange(form.matches)}；`}每场必须采用自己的比赛日期，不能用同一个日期覆盖全部比赛。`,
        ...(visible.showVenue ? [`全部场次共用比赛地点：${form.venue}`] : []),
      );
    } else {
      content.push(
        '开赛时间引用文字清单中的对应安排，只显示一次，不增加另一条重复时间。',
        ...(visible.showVenue
          ? [`${templateId === 'change' ? '变更后的最新比赛地点' : '比赛地点'}：${form.venue}`]
          : []),
      );
    }
  }

  if (templateId === 'pre-multi') {
    content.push(
      '',
      '【全部场次对阵关系—严格禁止串场】',
      ...form.matches.map((match, index) =>
        matchDataLine(match, index, form.multiMode === '多场战报', '见该场文字清单'),
      ),
      ...(form.multiMode === scheduleMode
        ? [
            '【单张多日赛程分组】',
            ...scheduleGroups(form.matches).map(
              (group) =>
                `${scheduleDate(group.date)}：${group.entries.map(({ match }) => `${match.homeTeam} VS ${match.awayTeam}；${intensityText(match.intensity)}；时间引用该场文字清单`).join('；')}`,
            ),
            `上述日期分组全部在同一张海报中呈现；每行对应时间、双方队名和球队色，禁止交换或遗漏。每场按“完整日期、星期、该场开赛时间”的顺序连排，时间引用该场文字清单且只出现一次；同日多场分别展示自己的时间，不得显示场次序号或场次名称；${visible.showVenue ? '共用地点仅在海报底部出现一次。' : ''}不要展示模式选项中的括号说明。`,
          ]
        : [
            '【逐张海报分配】',
            ...matchPages(form.matches).map(
              (matches, page) =>
                `第 ${page + 1} 张：${matches.map((match) => `${scheduleDate(match.date)} ${match.homeTeam} VS ${match.awayTeam}`).join('、')}。只使用这几场的数据，重复已勾选且适用的基础信息。`,
            ),
            '每场必须使用独立卡片，日期、开赛时间、队名、球队色、比分和星级逐项对应；禁止交换、合并、遗漏或串场。所有场次必须按上述分张计划完整输出。',
          ]),
    );
  }
  if (templateId === 'lineup') {
    content.push(`主队名单：${form.homeRoster}`, `客队名单：${form.awayRoster}`);
  }
  if (templateId === 'pre-prize') {
    content.push(
      '',
      '【奖项对应关系】',
      ...prizes.map((prize, index) => `第 ${index + 1} 项：${prizeLines(prize).join('；')}`),
      prizeAccuracyRule,
      '1080×1920 画布中，奖项标题与奖品名称约 64–80px，数量、条件和赞助方不小于 44px；奖项之间使用金色、青色、蓝色分区，但球衣颜色不得随奖项颜色改变。奖品不被人物遮挡，优先展示清晰文字，只有提供真实奖品照片时才使用对应商品素材。',
    );
  }
  if (templateId === 'live') {
    content.push(
      `当前阶段：${form.stage}`,
      `当前比分：${form.homeTeam} ${form.homeScore} : ${form.awayScore} ${form.awayTeam}`,
      '比赛尚未结束，只展示当前比分或领先关系，不得宣告胜者或使用终场胜利效果。',
    );
  }
  if (templateId === 'final' || templateId === 'charity') {
    content.push(
      `终场比分：${form.homeTeam} ${form.homeScore} : ${form.awayScore} ${form.awayTeam}`,
      `结果：${winner === '双方战平' ? winner : `${winner}获胜`}`,
      winner === '双方战平'
        ? '平局不得出现任一队获胜、奖杯或胜利横幅；仅呈现真实比分与双方战平。'
        : `胜利效果仅用于实际获胜球队${winner}，不得将获胜标记、奖杯或胜利横幅放在另一队。`,
    );
  }
  if (templateId === 'charity' || templateId === 'charity-campaign') {
    content.push(
      '',
      '【公益数据】',
      ...donationTexts,
      `本场新增公益金额：${donationTotal(form.donations)}元`,
      `累计青锋公益金额：${form.charityTotal}元`,
      `公益用途：${form.charityPurpose}`,
      `公益明细共 ${donationTexts.length} 条，必须逐条完整展示，不得只保留前两条、合并姓名或省略后续赞助人／单位。1 至 2 条使用单列；3 至 6 条优先双列；7 条及以上使用紧凑多列，但仍须保证每个名称和金额清晰可读。`,
    );
  }
  if (templateId === 'sponsor') {
    content.push(
      '',
      '【赞助信息】',
      `赞助人：${form.sponsorName}`,
      `赞助内容：${form.sponsorGift}`,
      `感谢语：${form.sponsorMessage}`,
    );
  }
  if (templateId === 'change') {
    content.push(
      '',
      '【变更通知内容】',
      '主标题：比赛安排变更',
      noticeTitleTypography,
      ...(isCancelledNotice ? [cancelledStatusTypography] : []),
      `内部逻辑选择：${form.noticeType}（仅用于切换表单、版式和规则，不得作为海报文字）`,
      isCancelledNotice
        ? '确认状态：沿用文字清单中的唯一状态文案，不增加第二处状态文字。'
        : `确认状态：${form.noticeStatus}`,
      `原安排：${form.oldInfo}`,
      ...(!isCancelledNotice ? ['最新安排沿用文字清单，不重复创建时间标签。'] : []),
      `变更原因：${form.reason}`,
      `转告提醒：${noticeReminder(form)}`,
    );
    if (isCancelledNotice) {
      content.push(
        '信息层级必须严格按“官方标题 → 唯一状态 → 对阵 → 原安排 → 变更原因与提醒”排列。唯一状态使用通知红高亮；原安排只用冷灰删除线弱化，不附加状态印章。提醒只保留转告、感谢等内容，不复述状态。',
        '取消通知中严禁出现新的比赛日期、开赛时间、比赛地点、时钟图标、定位图标或任何暗示后续开赛安排的内容。只能在“原安排”卡片中保留用户填写的旧安排。',
      );
    } else {
      content.push(
        '最新比赛时间引用文字清单中唯一的开赛时间；若最新安排已经写出时刻，底部仅展示最新日期及已勾选的地点。',
        ...(visible.showVenue ? [`最新比赛地点：${form.venue}`] : []),
        '信息层级必须严格按“官方标题 → 确认状态 → 对阵 → 原安排 → 已调整箭头 → 最新安排 → 原因与提醒 → 最新时间地点”排列。原安排使用冷灰、较小字号或删除线弱化；最新安排字号至少放大 20%，使用青色与橙金高亮并带确认图标。不得颠倒新旧安排，不得把原因误写成最新安排。',
      );
    }
    content.push(
      '表单中的通知类型只供逻辑选择。严禁在海报画面上显示“通知类型”标签，严禁显示当前选项文字；只呈现由该选项决定的确认状态和实际通知内容。',
    );
  }

  content.push(
    '',
    '【商业广告设计构思】',
    commercialDesignDirection,
    commercialContentRule,
    ...holidayPromptLines(form, templateId),
    ...backgroundPromptLines(form),
    ...(!isPureCharity ? [teamNameColorRule, teamNameTypographyRule] : []),
    ...(templateId === 'pre-multi' ? [multiMatchDisplayRule] : []),
    ...(!isPureCharity && !isCharityReport && !isCancelledNotice ? [weekdayBurstRule] : []),
    ...(visible.showVenue ? [venuePlacementRule] : []),
    ...(visible.showSlogan ? [sloganSingleLineRule] : []),
    '',
    '【统一视觉细节】',
    templateId === 'pre-multi'
      ? multiMatchTypography
      : isCharityReport
        ? '竖版安全区完整；顶部为固定战报标题，上半部分以终场比分为第一视觉中心，下半部分以全部公益明细和累计金额为第二视觉中心。用篮球、聚光灯、少量颗粒和金属描边营造赛后氛围，不遮挡结果与明细。1080×1920 画布中标题约 100–140px、队名约 64–90px、比分约 180–260px、公益明细至少 44px；不得为了填充版面补入赛事基础信息。'
        : isCancelledNotice
          ? '竖版安全区完整；顶部保留较小艺术字标题及独占整行的大号唯一状态，中部放对阵和原安排，底部放原因与提醒。1080×1920 画布中艺术字标题约 56–64px、唯一状态约 112–124px、队名和正文约 44–48px；用警示橙、通知红和青色分区，状态字号必须大于标题，不以重复状态填充版面。'
          : templateId === 'change'
            ? '竖版安全区完整；顶部直接使用较小艺术字标题，中部清晰对比原安排与最新安排，底部保留原因、提醒、时间与已勾选的地点。1080×1920 画布中艺术字标题约 56–64px、队名约 64–90px、正文和时间约 44–56px，地点按底部紧凑单行规则排版，最新安排高对比突出，文字完整可读。'
            : '竖版安全区完整；顶部只为已勾选的赛事名称和主题分配空间，中部放对阵／比分／金额核心信息；必要信息与已勾选基础信息按模板分区排版，隐藏项目不占位。使用篮球、篮筐、球场地板、看台聚光灯、速度斜线、烟雾、颗粒飞溅、金属描边和光效，但不能遮挡文字。主标题使用粗犷刷字或厚重立体中文字体；比分与金额使用超大高对比数字。整体文字在常规海报基础上放大约 10% 至 15%，减少无意义小字；1080×1920 画布中主标题约 100–140px、队名约 64–90px、比分约 180–260px、时间约 44–56px，地点按底部紧凑单行规则排版，确保手机端无需放大即可阅读。',
    isCharityReport
      ? '本模板禁止显示赛事名称、随机赛事主题、比赛日期、开赛时间、比赛地点、赛前标语、倒计时、时钟图标或定位图标；即使表单保留了其他模板的数据也不得带入。'
      : isCancelledNotice
        ? '不要创建新的时间栏或地点栏，不要使用时钟和定位图标，不要在画面任何位置生成新的日期、时间或地点；全图仅显示一次状态，不设置重复标签、结果卡或状态箭头。'
        : templateId === 'pre-multi'
          ? `每场的日期、星期与开赛时间必须在对应卡片或日期分组标题中连排，时间紧跟在日期与星期之后，时钟图标放在整条信息左侧，不另设时间行；${visible.showVenue ? '海报最底部用紧凑单行展示共用地点并配白色定位图标。' : ''}不得遗漏、交换或合并任何场次的日期或时间。`
          : `比赛日期与时间使用独立横向发光信息栏，左侧使用白色时钟图标；${visible.showVenue ? '比赛地点在最底部压缩为单行信息条，左侧使用白色定位图标；' : ''}信息栏标签使用白色粗体，内容使用亮黄色或金色粗体。图标只能作为图形出现，不得替换或遮挡中文信息。`,
    templateId === 'pre-multi'
      ? '每场球衣、队名色、色点严格遵守全部场次对阵关系中的双方球队颜色；相邻场次用独立卡片和不同色带区分，装饰色不能替换真实球衣颜色。'
      : `主队球服与队名字色严格使用${form.homeColor}，客队球服与队名字色严格使用${form.awayColor}。公益信息使用暖金、橙色、爱心和柔光。画面可以丰富，但必须保持清楚的上、中、下分区。`,
    '',
    '【缤纷多彩配色（必须执行）】',
    '整体必须缤纷多彩、鲜明饱满、有层次，至少使用青色、电光蓝、橙金、明黄、紫色、玫红中的 4 种协调配色。通过大面积彩色渐变、明亮色块、多色聚光灯和少量彩色粒子形成丰富的篮球赛事氛围；不能只在黑色背景上点缀几条细彩线，不能把整张海报做成单一黑金、蓝黑或灰暗色调。深色仅用于局部衬底、描边和文字对比。本条色彩要求优先于参考视觉预设中的暗色或单一配色描述，保留所选预设的构图、材质和信息层级。',
    templateId === 'pre-multi'
      ? '多日赛程严格按实际填写的日期分组，每个日期使用不同的彩色标题条；同日可多场，允许非连续日期，不得重新分配或顺延日期；其他多场海报按场次使用不同色带。青蓝、紫红、橙金、明黄交替搭配，相邻分组明显区分，不能全用同一种颜色。'
      : '已有信息区块采用协调但有区别的彩色底板或渐变描边，核心内容保持第一视觉焦点；公益信息保留暖金与绿色识别，变更通知保留警示橙及通知红的状态识别。不要为了增加颜色而新增文字或信息模块。',
    '丰富配色只用于背景、装饰、光效和信息区块；球队球服、队名识别色与原始 Logo 仍严格遵守用户提供的颜色，禁止擅自改色。正文采用高对比白色、深色或明黄色，避免彩虹渐变文字影响阅读，不能用多色效果遮挡队名、数字和正文。',
    '',
    ...(!isPureCharity && !isCharityReport && !isCancelledNotice
      ? [
          '【时间去重】',
          '每张海报中，每场比赛的开赛时间只显示一次。时间以文字清单为准，数据关系及版式中的引用不是新增文字；禁止在同一场同时放带标签的时间和另一份独立时刻，也不额外增加全场共用时间条。',
          '',
        ]
      : []),
    '【素材规则】',
  );

  if (form.useLogo) {
    content.push(
      '如已提供球队 Logo，必须直接使用原始 Logo 素材，保持图形、文字、颜色和比例完全不变；禁止图片模型重绘、仿制或改字。未提供对手 Logo 时使用纯文字队名，不得虚构队徽。',
    );
  } else {
    content.push('不使用任何球队 Logo，以队名和球队颜色完成视觉区分。');
  }

  if (form.materialMode === '随机生成篮球球员') {
    content.push(
      templateId === 'pre-multi'
        ? '每张海报允许随机生成 1 至 2 名不对应真实人物的成年篮球球员，并明确归属该页某一场比赛，球衣严格使用该场对应球队颜色。不得跨场或遮挡任何比赛的日期、开赛时间、队名、比分和星级。球衣不得出现姓名、品牌、虚构队徽或无关文字，人物与篮球结构必须自然准确。'
        : `允许随机生成 1 至 2 名不对应任何真实人物的成年篮球球员作为主视觉。每次随机选择突破、跳投、扣篮、持球或防守动作；若生成两名球员，${form.homeTeam}球员穿${form.homeColor}球服、${form.awayTeam}球员穿${form.awayColor}球服；若生成单人，优先表现${form.homeTeam}球员。球衣不得出现姓名、品牌、虚构队徽或无关文字；人物不能遮挡${isCharityReport ? '队名、比分、胜负结果、赞助明细和公益金额' : '队名、比分、时间、地点和公益金额'}，并确保面部、手指、四肢与篮球结构自然准确。`,
    );
  } else if (form.materialMode === '仅使用已提供的真实球员照片') {
    content.push(
      '仅可使用用户提供的真实球员照片；保持人物身份、面部、球衣和身体比例，不得生成或替换为虚构球员。',
    );
  } else {
    content.push(
      '不使用球员头像、人物照片或虚构人物；用 Logo、篮球、球场和抽象能量效果完成主视觉。',
    );
  }

  content.push(
    '',
    '【严格禁止】',
    isCharityReport
      ? '禁止错字、漏字、错误比分、错误金额、混淆胜负、遗漏赞助人／单位、虚构数据、二维码、水印或无关英文；禁止恢复比赛基础信息。只能使用准确的比赛结果和公益情况，平局不得标注任一队获胜。'
      : '禁止错字、漏字、重复文字、错误比分、错误金额、混淆主客队、擅自增加日期或赞助商；禁止二维码、水印、无关英文、虚构数据；禁止廉价电竞界面、过量霓虹和杂乱小元素。优先保证中文、数字、队名、时间、地点与公益金额完全准确。',
  );

  return content.join('\n');
}

function remotionStoryboard(form: FormState, templateId: TemplateId, referenceTimes = false) {
  form = normalizeMatchSchedule(form);
  const visible = basicVisibility(form, templateId);
  const opening = [
    visible.showCompetition && `最顶部居中展示赛事名称“${form.competition}”`,
    visible.showTheme &&
      `${visible.showCompetition ? '其下方' : '顶部'}展示艺术字主题“${form.theme}”`,
  ]
    .filter(Boolean)
    .join('；');
  const openingScene = opening
    ? `篮球聚光灯下，${opening}，按以上位置依次入场`
    : '篮球与球场光效入场，不添加开场文字';
  const matchupIntensity = `在双方球队名称及 VS／比分整行正下方留出更宽的空隙，展示紧凑的“${intensityText(form.intensity)}”徽章条，随对阵保持可见`;
  const closing = [
    visible.showSlogan &&
      `在底部用轻薄暖金色体育横幅单行完整展示标语“${form.slogan}”${visible.showVenue ? '，紧挨比赛地点上方，仅留少量行间空隙' : '并收尾'}`,
    visible.showVenue &&
      `最后在画面最底部用紧凑单行显示白色定位图标与“比赛地点：${form.venue}”，地点下方不再放文字`,
  ]
    .filter(Boolean)
    .join('；');
  const time = referenceTimes ? '（见准确数据中的对应开赛时间）' : form.time;
  const newInfo = referenceTimes ? '（见准确数据中的最新安排）' : form.newInfo;
  const score = `${form.homeTeam} ${form.homeScore} : ${form.awayScore} ${form.awayTeam}`;

  if (templateId === 'pre-prize') {
    const prizes = filledPrizes(form);
    // Each award gets a readable hold; additional awards extend the video.
    const awardFrames = prizes.map((prize) =>
      Math.max(90, Math.ceil(prizeLines(prize).join('').length / 8) * 30),
    );
    let nextFrame = 120;
    const awardScenes = prizes.map((prize, index) => {
      const start = nextFrame;
      nextFrame += awardFrames[index];
      return `场景 ${index + 3}｜${start}–${nextFrame} 帧：在强度条下方独立揭晓第 ${index + 1} 项，完整展示“${prizeLines(prize).join('；')}”；使用金色、青色或蓝色描边卡，静止可读时间至少 ${awardFrames[index] / 30 - 0.5} 秒，不混淆条件和赞助归属，不提前宣布获奖者。`;
    });
    return {
      durationInFrames: nextFrame + 90,
      scenes: [
        `场景 1｜0–60 帧：${openingScene}。`,
        `场景 2｜60–120 帧：先在上方显示白色时钟图标与“比赛时间：${scheduleDate(form.date)} ${time}”，再在时间下方显示 ${form.homeTeam}（${form.homeColor}）VS ${form.awayTeam}（${form.awayColor}）；${matchupIntensity}；时间与对阵保持可见，用篮球与速度线呈现赛前对抗，不展示比分或胜者。`,
        ...awardScenes,
        `场景 ${prizes.length + 3}｜${nextFrame}–${nextFrame + 90} 帧：${closing || '篮球主视觉定格收束，不新增文字'}；不再添加另一份比赛时间。`,
      ],
    };
  }

  if (templateId === 'pre-multi') {
    const entries =
      form.multiMode === scheduleMode
        ? scheduleGroups(form.matches).flatMap((group) => group.entries)
        : form.matches.map((match, index) => ({ match, index }));
    const closingFrame = 60 + entries.length * 120;
    return {
      durationInFrames: closingFrame + 90,
      scenes: [
        `场景 1｜0–60 帧：${openingScene}。`,
        ...entries.map(
          ({ match, index }, sceneIndex) =>
            `场景 ${sceneIndex + 2}｜${60 + sceneIndex * 120}–${60 + (sceneIndex + 1) * 120} 帧：清场后先展示醒目的日期时间；${matchDataLine(match, index, form.multiMode === '多场战报', referenceTimes ? '见准确数据中的对应场次' : '')}双方队名从左右入场，中央突出${form.multiMode === '多场战报' ? '准确比分' : '对阵 VS'}；开赛时间紧接在该场日期与星期后面连排，时钟图标置于整条日期时间信息左侧，只显示一次，不另设时间行。`,
        ),
        `场景 ${form.matches.length + 2}｜${closingFrame}–${closingFrame + 90} 帧：${[form.multiMode !== scheduleMode && `赛程日期 ${matchDateRange(form.matches)}`, closing].filter(Boolean).join('，') || '篮球主视觉定格收束，不新增文字'}；不把所有比赛挤在结束画面。`,
      ],
    };
  }

  if (templateId === 'lineup') {
    return {
      durationInFrames: 450,
      scenes: [
        `场景 1｜0–60 帧：${openingScene}。`,
        `场景 2｜60–170 帧：先在上方用时钟图标显示 ${scheduleDate(form.date)} ${time}，随后在时间下方让 ${form.homeTeam}（${form.homeColor}）与 ${form.awayTeam}（${form.awayColor}）左右对峙，中央篮球与巨大 VS 冲击出现；${matchupIntensity}；时间与对阵保持可见。`,
        `场景 3｜170–350 帧：在强度条下方依次揭晓左右两列阵容名单；主队名单“${form.homeRoster}”，客队名单“${form.awayRoster}”，姓名逐项对应且不得串列。`,
        `场景 4｜350–450 帧：${closing || '篮球主视觉定格收束，不新增文字'}；不再添加另一份比赛时间。`,
      ],
    };
  }

  if (templateId === 'charity' || templateId === 'charity-campaign') {
    const donationTexts = form.donations.map(donationText).filter(Boolean).join('；');
    return {
      durationInFrames: 450,
      scenes: [
        templateId === 'charity'
          ? `场景 1｜0–60 帧：篮球与暖金光效揭晓固定标题“${charityReportTitle}”，直接进入赛后结果，不出现赛事名称、随机主题、日期或场地。`
          : `场景 1｜0–60 帧：以篮球与暖金爱心光效${visible.showCompetition ? `在最顶部居中揭晓赛事名称“${form.competition}”，下方展示` : '开启，'}固定标题“一场球·一份爱”。`,
        templateId === 'charity'
          ? `场景 2｜60–180 帧：双方队名与终场比分 ${score} 巨大入场，胜负关系必须准确。`
          : `场景 2｜60–180 帧：中央用超大数字突出累计青锋公益金额 ${form.charityTotal} 元。`,
        `场景 3｜180–340 帧：公益明细分批滚动或逐卡揭晓，共 ${form.donations.length} 条：${donationTexts}；任何赞助人／单位不得省略。`,
        `场景 4｜340–405 帧：突出“累计青锋公益金额 ${form.charityTotal}元”与公益用途“${form.charityPurpose}”${templateId === 'charity' ? `，同时展示本场新增公益金额 ${donationTotal(form.donations)}元` : ''}。`,
        templateId === 'charity'
          ? `场景 5｜405–450 帧：终场比分与累计公益金额定格收束，不补入赛前标语或基础信息。`
          : `场景 5｜405–450 帧：以“篮球有温度，公益在传递”的温暖收束。`,
      ],
    };
  }

  if (templateId === 'sponsor') {
    return {
      durationInFrames: 360,
      scenes: [
        `场景 1｜0–60 帧：${visible.showCompetition ? `最顶部居中展示赛事名称“${form.competition}”，下方让` : ''}篮球、暖金光效与“爱心赞助”标题入场。`,
        `场景 2｜60–165 帧：赞助人／单位“${form.sponsorName}”成为画面中心，姓名保持完整。`,
        `场景 3｜165–285 帧：展示赞助内容“${form.sponsorGift}”，篮球或实物素材轻微推近。`,
        `场景 4｜285–360 帧：显示感谢语“${form.sponsorMessage}”。`,
      ],
    };
  }

  if (templateId === 'change') {
    const cancelled = form.noticeType === '比赛取消';
    return {
      durationInFrames: 360,
      scenes: [
        `场景 1｜0–60 帧：警示橙与通知红斜线快速扫入，${visible.showCompetition ? `先在最顶部居中显示赛事名称“${form.competition}”，再在其下方` : '在顶部'}以小型的 56–64px 厚重斜切、白金橙渐变中文立体艺术字揭晓标题“比赛安排变更”；不添加发布标识或固定署名。`,
        cancelled
          ? `场景 2｜60–135 帧：显示 ${form.homeTeam} VS ${form.awayTeam}，唯一状态文案（见准确数据）以独占整行的 112–124px 超粗大字配深红底板入场，字号明显大于前一场景标题，仅在本场景出现一次，之后退场；不要显示通知类型选项名称。`
          : `场景 2｜60–135 帧：显示 ${form.homeTeam} VS ${form.awayTeam} 与确认状态“${form.noticeStatus}”，不要显示通知类型选项名称。`,
        cancelled
          ? `场景 3｜135–255 帧：展示原安排“${form.oldInfo}”，以冷灰和删除线弱化，不再复述状态、不添加结果卡或印章；严禁出现新的日期、时间、地点、时钟或定位图标。`
          : `场景 3｜135–255 帧：原安排“${form.oldInfo}”冷灰弱化，随后以向下箭头切换到高亮最新安排“${newInfo}”；同步显示最新时间 ${scheduleDate(form.date)} ${time}。`,
        `场景 4｜255–360 帧：显示原因“${form.reason}”与提醒“${noticeReminder(form)}”${cancelled ? '，不重播状态文案' : visible.showVenue ? `；最后在画面最底部用白色定位图标显示最新地点“${form.venue}”，地点下方不再放文字` : ''}。`,
      ],
    };
  }

  return {
    durationInFrames: 360,
    scenes: [
      `场景 1｜0–60 帧：${openingScene}${templateId === 'countdown' ? '；再展示固定标题“今晚开打”' : ''}。`,
      `场景 2｜60–210 帧：先在上方用时钟图标显示 ${scheduleDate(form.date)} ${time}，随后在时间下方让 ${form.homeTeam}（${form.homeColor}）与 ${form.awayTeam}（${form.awayColor}）从左右入场，中央显示${templateId === 'live' || templateId === 'final' ? `超大比分 ${form.homeScore} : ${form.awayScore}` : '悬浮篮球与巨大 VS'}；${matchupIntensity}；时间与对阵保持可见。`,
      `场景 3｜210–300 帧：延续上一场景“时间、队伍、强度”从上到下的布局，不新增时间条${templateId === 'pre-charity' ? `；在强度条下方显示公益说明“${form.charityPurpose}”` : ''}。`,
      `场景 4｜300–360 帧：${closing || '保持篮球主视觉定格收束，不新增文字'}。`,
    ],
  };
}

function buildRemotionPrompt(form: FormState, templateId: TemplateId) {
  form = normalizeMatchSchedule(form);
  const visible = basicVisibility(form, templateId);
  if (singleTimeValidation(form, templateId)) return singleTimeValidation(form, templateId);
  if (templateId === 'pre-prize' && prizeValidation(form)) return prizeValidation(form);
  if (templateId === 'pre-multi' && multiMatchValidation(form)) return multiMatchValidation(form);
  const template = templates.find((item) => item.id === templateId) ?? templates[0];
  const selectedStyle = resolvedVisualStyle(templateId, form.visualPreset);
  const isPureCharity = templateId === 'charity-campaign' || templateId === 'sponsor';
  const isCharityReport = templateId === 'charity';
  const isCancelledNotice = templateId === 'change' && form.noticeType === '比赛取消';
  const storyboard = remotionStoryboard(form, templateId, true);
  const donationTexts = form.donations.map(donationText).filter(Boolean);
  const dataLines = [`视频类型：${template.name}`];
  if (showsIntensity(templateId) && templateId !== 'pre-multi')
    dataLines.push(intensityText(form.intensity));
  if (isCharityReport) dataLines.push(`固定标题：${charityReportTitle}`);
  else if (visible.showCompetition) dataLines.push(`赛事名称：${form.competition}`);

  if (visible.showTheme) dataLines.push(`赛事主题：${form.theme}`);
  if (visible.showSlogan) dataLines.push(`结束标语：${form.slogan}`);

  if (!isPureCharity) {
    if (templateId !== 'pre-multi')
      dataLines.push(
        `主队：${form.homeTeam}；球服／识别色：${form.homeColor}；队名字色：${form.homeColor}`,
        `客队：${form.awayTeam}；球服／识别色：${form.awayColor}；队名字色：${form.awayColor}`,
      );
    if (templateId !== 'change' && !isCharityReport) {
      if (templateId !== 'pre-multi')
        dataLines.push(`比赛时间：${scheduleDate(form.date)} ${form.time}`);
      else
        dataLines.push(
          `${form.multiMode === scheduleMode ? '' : `赛程日期：${matchDateRange(form.matches)}；`}每场按自己的日期和时间展示。`,
        );
      if (visible.showVenue) dataLines.push(`比赛地点：${form.venue}`);
    }
  }

  if (templateId === 'pre-multi') {
    dataLines.push(
      `呈现方式：${form.multiMode === scheduleMode ? '多日赛程，按实际填写日期分组，同日可多场、日期可不连续，不得重新顺延，开赛时间见各场准确数据' : form.multiMode}；共 ${form.matches.length} 场`,
      ...form.matches.map((match, index) =>
        matchDataLine(match, index, form.multiMode === '多场战报'),
      ),
    );
  } else if (templateId === 'live' || templateId === 'final' || templateId === 'charity') {
    dataLines.push(`比分：${form.homeTeam} ${form.homeScore} : ${form.awayScore} ${form.awayTeam}`);
    if (templateId === 'live') {
      dataLines.push(
        `比赛阶段：${form.stage}`,
        '比赛尚未结束，只展示当前比分或领先关系，不得宣告胜者或使用终场胜利效果。',
      );
    }
    if (templateId === 'final' || isCharityReport) {
      const result =
        Number(form.homeScore) > Number(form.awayScore)
          ? `${form.homeTeam}获胜`
          : Number(form.homeScore) < Number(form.awayScore)
            ? `${form.awayTeam}获胜`
            : '双方战平';
      dataLines.push(
        `比赛结果：${result}；胜负以此结果为准，不得沿用参考图的胜者。`,
        result === '双方战平'
          ? '平局不得出现任一队获胜、奖杯或胜利横幅；仅呈现真实比分与双方战平。'
          : `胜利效果仅用于实际获胜球队${Number(form.homeScore) > Number(form.awayScore) ? form.homeTeam : form.awayTeam}，不得将获胜标记、奖杯或胜利横幅放在另一队。`,
      );
    }
  } else if (templateId === 'lineup') {
    dataLines.push(`主队名单：${form.homeRoster}`, `客队名单：${form.awayRoster}`);
  }

  if (templateId === 'pre-charity') dataLines.push(`公益用途：${form.charityPurpose}`);
  if (templateId === 'pre-prize') {
    dataLines.push(
      '奖项设置：',
      ...filledPrizes(form).map(
        (prize, index) => `第 ${index + 1} 项：${prizeLines(prize).join('；')}`,
      ),
    );
  }

  if (templateId === 'charity' || templateId === 'charity-campaign') {
    dataLines.push(
      `公益明细：${donationTexts.join('；')}`,
      `累计青锋公益金额：${form.charityTotal}元`,
      `公益用途：${form.charityPurpose}`,
    );
    if (isCharityReport) dataLines.push(`本场新增公益金额：${donationTotal(form.donations)}元`);
  }

  if (templateId === 'sponsor') {
    dataLines.push(
      `赞助人／单位：${form.sponsorName}`,
      `赞助内容：${form.sponsorGift}`,
      `感谢语：${form.sponsorMessage}`,
    );
  }

  if (templateId === 'change') {
    dataLines.push(
      isCancelledNotice
        ? `唯一状态文案：${cancelledNoticeStatus}`
        : `确认状态：${form.noticeStatus}`,
      `原安排：${form.oldInfo}`,
      ...(!isCancelledNotice ? [`最新安排：${form.newInfo}`] : []),
      `原因：${form.reason}`,
      `提醒：${noticeReminder(form)}`,
    );
    if (!isCancelledNotice)
      dataLines.push(
        form.noticeType === '比赛时间调整'
          ? `最新日期：${scheduleDate(form.date)}`
          : `最新时间：${scheduleDate(form.date)} ${form.time}`,
        ...(visible.showVenue ? [`最新地点：${form.venue}`] : []),
      );
  }

  const materialRule =
    form.materialMode === '随机生成篮球球员'
      ? '可使用 1 至 2 名不对应真实人物的成年篮球球员素材，动作可选突破、跳投、扣篮、持球或防守；球衣必须跟随所属球队颜色，不得遮挡文字。'
      : form.materialMode === '仅使用已提供的真实球员照片'
        ? '仅使用用户提供的真实球员照片，保持身份、面部、球衣与身体比例，不得生成替代人物。'
        : '不使用人物素材，以官方 Logo、篮球、篮筐、球场与抽象能量效果完成画面。';

  return [
    '@Remotion',
    '',
    '请使用 Remotion、React 与 TypeScript 制作一条可直接发布的具有专业商业体育广告质感的手机竖版中文篮球赛事短视频。不要只对静态海报做缩放；必须通过分镜、信息层级、节奏和帧驱动动效形成真正的视频叙事。',
    '',
    '【视频规格】',
    'Composition ID：YuwangBasketballVideo',
    `画布：1080 × 1920；比例：9:16；帧率：30fps；总时长：${storyboard.durationInFrames / 30} 秒（${storyboard.durationInFrames} 帧）`,
    '输出：H.264 MP4，画面锐利、文字清晰，适合微信视频号、朋友圈和竖屏短视频平台。',
    '',
    '【项目与代码要求】',
    '若当前目录已有 Remotion 工程，直接在现有工程实现；若没有，使用 npx create-video@latest --yes --blank --no-tailwind small-city-basketball-video 创建项目。',
    '每个场景单独放在 scenes/ 目录的 TSX 文件中，主合成使用 TransitionSeries 串联，并在 Root 中注册主 Composition；如缺少依赖，使用 npx remotion add @remotion/transitions 安装同版本依赖。',
    '所有动画必须由 useCurrentFrame()、interpolate()、spring() 或 Easing 驱动；禁止 CSS transition、CSS animation、Tailwind 动画类和不可复现的 Math.random()。',
    '图片、Logo、音乐和音效放在 public/ 目录，通过 staticFile() 引用；图片优先使用 CanvasImage。不得重绘或篡改官方 Logo。',
    '',
    '【商业广告设计构思】',
    commercialDesignDirection,
    commercialContentRule,
    ...holidayPromptLines(form, templateId),
    ...backgroundPromptLines(form, true),
    ...(!isPureCharity ? [teamNameColorRule, teamNameTypographyRule] : []),
    ...(templateId === 'pre-multi' ? [multiMatchDisplayRule] : []),
    ...(!isPureCharity && !isCharityReport && !isCancelledNotice ? [weekdayBurstRule] : []),
    ...(visible.showVenue ? [venuePlacementRule] : []),
    ...(visible.showSlogan ? [sloganSingleLineRule] : []),
    '',
    '【视觉风格】',
    '参考图只供构图、信息层级与材质参考，球队身份、球服颜色、赛事数据和比赛结果必须使用本次准确数据。赛前及进行中不得预设胜负；终场胜利效果仅用于真实胜者，平局不使用胜利效果。',
    `预设：${selectedStyle}`,
    templateId === 'pre-prize'
      ? prizeVisualStyle(visualStyles[selectedStyle])
      : isCancelledNotice
        ? visualStyles[selectedStyle].replace(
            '最新安排使用青色与橙金双重发光描边',
            '唯一状态使用通知红高亮',
          )
        : visualStyles[selectedStyle],
    '画面使用深蓝黑夜场、聚光灯、篮球、速度线、烟雾、颗粒与金属描边；重要内容每个场景只突出一个视觉中心，避免廉价电竞界面和无意义小字。',
    ...(templateId === 'change' ? [noticeTitleTypography] : []),
    ...(isCancelledNotice ? [cancelledStatusTypography] : []),
    ...(templateId === 'pre-prize'
      ? [
          prizeAccuracyRule,
          '所有奖项使用独立分镜，奖项标题与奖品名称 64–80px，数量、条件与对应赞助方不小于 44px。根据全部奖项和文字长度延长时长，不得固定截断为 12 秒，也不得遗漏后续奖项。',
        ]
      : []),
    templateId === 'pre-multi'
      ? multiMatchTypography
      : isCharityReport
        ? '1080 宽画布中，重要文字距离左右至少 80px、距离上下至少 100px；战报标题不小于 84px，队名、比分、赞助明细与公益金额不小于 44px。只分配比赛结果与公益内容的画面空间，手机端无需放大即可阅读。'
        : isCancelledNotice
          ? '1080 宽画布中，重要文字距离左右至少 80px、距离上下至少 100px；艺术字标题约 56–64px，唯一状态约 112–124px，队名、原安排、原因和提醒约 44–48px。状态字号必须大于标题，所有字幕在手机端无需放大即可阅读。'
          : templateId === 'change'
            ? '1080 宽画布中，重要文字距离左右至少 80px、距离上下至少 100px；艺术字标题约 56–64px，队名、安排、时间、原因和提醒不小于 44px，地点按底部紧凑单行规则排版。所有字幕必须在手机端无需放大即可阅读。'
            : '1080 宽画布中，重要文字距离左右至少 80px、距离上下至少 100px；主标题不小于 84px，关键队名、比分、时间不小于 44px，地点按底部紧凑单行规则排版。所有字幕必须在手机端无需放大即可阅读。',
    '',
    basicVisibilityRule(form, templateId),
    ...(visible.showCompetition ? [competitionPlacementRule] : []),
    '',
    '【准确数据】',
    ...dataLines,
    '',
    '【分镜与时间线】',
    ...storyboard.scenes,
    '',
    '【动效与素材规则】',
    ...(!isPureCharity && !isCharityReport && !isCancelledNotice
      ? [
          '每场比赛的开赛时间只在准确数据中定义一次，分镜引用该值。每场只安排一处时间展示，不重复添加另一份时间字幕；变更通知若最新安排已含时刻，同画面只补充日期及已勾选的地点。',
        ]
      : []),
    ...(showsIntensity(templateId)
      ? [
          matchInformationOrderRule(templateId),
          matchInformationCardRule,
          intensityVisualRule,
          '星级按对应场次的规定位置入场并稳定停留；禁止用循环点亮到五星的动画改变该场强度。',
        ]
      : []),
    isCharityReport
      ? '固定战报标题用遮罩揭晓，双方队名与终场比分用帧驱动弹簧缩放；公益明细逐卡进入，累计金额突出定格；结尾停留至少 1.5 秒。所有 interpolate() 必须设置 extrapolateLeft／Right 为 clamp。不得添加时间地点信息条。'
      : isCancelledNotice
        ? '标题用遮罩揭晓；唯一状态只执行一次入场与退场，后续仅展示原安排、原因和提醒，不复制、不重播、不用同义标签再次强调状态；结尾停留至少 1.5 秒。所有 interpolate() 必须设置 extrapolateLeft／Right 为 clamp。不得添加新时间地点信息条。'
        : showsIntensity(templateId)
          ? '标题使用快速遮罩揭晓、轻微弹性缩放与金属扫光；先让完整比赛信息卡底板入场，再在卡片顶部展示时间，让球队从左右进入卡片中央，VS／比分用弹簧缩放；随后在双方队名及 VS／比分整行正下方留出更宽的空隙显示紧凑的比赛强度条，再按模板在强度下方展示补充信息；结尾展示已勾选标语及底部地点；多场在各自卡片的球队名称下方显示对应强度，不增加共用强度。结尾停留至少 1.5 秒。所有 interpolate() 必须设置 extrapolateLeft／Right 为 clamp。'
          : '标题使用快速遮罩揭晓、轻微弹性缩放与金属扫光；球队从左右进入，VS／比分用弹簧缩放；必要时间信息条及已勾选的地点信息条依次上移；结尾停留至少 1.5 秒。所有 interpolate() 必须设置 extrapolateLeft／Right 为 clamp。',
    '转场控制在 8–14 帧，优先使用推拉、擦除、闪白或速度线过渡；禁止每个元素同时乱动。粒子与光效必须确定性渲染，不能导致逐帧闪烁。',
    materialRule,
    form.useLogo
      ? '如提供球队官方 Logo，必须直接使用原始素材并保持比例、文字和颜色完全不变；没有对手 Logo 时仅显示文字队名，不得虚构队徽。'
      : '不使用球队 Logo，仅以队名、球队色和信息卡完成区分。',
    isCharityReport
      ? '本视频只呈现比赛结果和公益情况：禁止赛事名称、随机赛事主题、比赛日期、开赛时间、比赛地点、赛前标语、倒计时、时钟或定位图标，不得读取其他模板残留的基础信息。'
      : isCancelledNotice
        ? '取消通知严禁在任何场景生成新的日期、时间、地点、时钟图标或定位图标，只能保留用户填写的原安排。全片只显示一次唯一状态；禁止重复状态卡、箭头、印章或同义字幕。'
        : templateId === 'pre-multi'
          ? '所有场次逐一使用独立场景和色带，不显示场次序号或场次名称；队名、球衣色、时间、比分不得交换、合并或串场。视频按全部场次数延长，不得截成固定时长或省略后续场次。时间线为最终合成的绝对帧区间；TransitionSeries 有转场重叠时必须补足相应帧数，确保总帧数与分镜一致。'
          : `比赛时间配白色时钟图标${visible.showVenue ? '，已勾选的地点配白色定位图标' : ''}，内容使用亮黄色或金色高对比文字。`,
    '',
    '【严格禁止】',
    '禁止错字、漏字、重复文字、错误比分、错误金额、混淆球队、虚构队徽、二维码、水印、无关英文和额外赞助商；禁止人物或特效遮挡核心信息。',
    '',
    '【完成与验证】',
    '完成代码后运行 npx remotion studio --no-open，并对第 30 帧、中间场景和结尾帧进行预览检查；确认中文无溢出、所有场次及双方数据对应、底部无固定署名。',
    '最后渲染 Composition YuwangBasketballVideo 为 MP4，并报告项目路径、Composition ID、总帧数、预览地址、输出文件路径与验证结果。',
  ].join('\n');
}

function colorValue(value: string, fallback: string) {
  const colors: Record<string, string> = {
    绿色: '#45e16f',
    青色: '#20d7c4',
    蓝色: '#377dff',
    深蓝色: '#123c73',
    橙色: '#f28c28',
    红色: '#ef4b4b',
    黄色: '#f5c451',
    白色: '#f7f8fa',
    黑色: '#3c4350',
    紫色: '#956cff',
  };
  return (
    colors[value.trim()] ?? (/^#([0-9a-f]{3}){1,2}$/i.test(value.trim()) ? value.trim() : fallback)
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <div className="scbp-field">
      <Label>
        {label}
        {type === 'date' && weekdayLabel(value) && (
          <span className="scbp-field-weekday" aria-label="日期对应星期">
            {weekdayLabel(value)}
          </span>
        )}
      </Label>
      <Input
        aria-label={label}
        type={type}
        value={value}
        placeholder={placeholder}
        readOnly={readOnly}
        onChange={(event) => {
          if (!readOnly) onChange?.(event.target.value);
        }}
      />
    </div>
  );
}

function CopySelectField({
  id,
  label,
  value,
  options,
  onChange,
  fullWidth = false,
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  fullWidth?: boolean;
}) {
  return (
    <div className={`scbp-field scbp-copy-select-field${fullWidth ? ' scbp-field-span-2' : ''}`}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        aria-label={label}
        value={value}
        list={`${id}-suggestions`}
        onChange={(event) => onChange(event.target.value)}
      />
      <datalist id={`${id}-suggestions`}>
        {options.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </div>
  );
}

function PrizePreview({ prizes }: { prizes: PrizeEntry[] }) {
  return (
    <section className="scbp-poster-prizes" aria-label="赛事奖品预览">
      <h4>
        <Trophy aria-hidden="true" />
        赛事奖品
      </h4>
      {prizes.length ? (
        <div className={`scbp-poster-prizes-grid${prizes.length > 2 ? ' scbp-is-grid' : ''}`}>
          {prizes.map((prize) => (
            <article className="scbp-poster-prize-card" key={prize.id}>
              {prize.name && <strong>{prize.name}</strong>}
              {prize.item && <p className="scbp-poster-prize-item">奖品：{prize.item}</p>}
              {prize.quantity && <p>数量／规格：{prize.quantity}</p>}
              {prize.condition && <p>获奖条件：{prize.condition}</p>}
              {prize.sponsor && <p>奖品赞助：{prize.sponsor}</p>}
            </article>
          ))}
        </div>
      ) : (
        <p className="scbp-poster-prize-empty">填写奖项与奖品后在此预览</p>
      )}
    </section>
  );
}

function matchStyle(match: MatchEntry, index: number) {
  return {
    '--match-home': colorValue(match.homeColor, '#20d7c4'),
    '--match-away': colorValue(match.awayColor, '#f7f8fa'),
    '--match-accent': matchAccents[index % matchAccents.length],
  } as CSSProperties;
}

function IntensityField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="scbp-field scbp-intensity-field">
      <Label htmlFor={id}>比赛强度</Label>
      <Select value={normalizedIntensity(value)} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label="比赛强度，1至5星">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {[1, 2, 3, 4, 5].map((level) => (
            <SelectItem key={level} value={String(level)}>
              <span className="scbp-intensity-option-stars">{'★'.repeat(level)}</span>　{level}星
              {level === 5 ? ' · 最强对抗' : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="scbp-intensity-help">1星最低，5星为最强对抗；默认3星，可按实际情况调整。</p>
    </div>
  );
}

function IntensityBadge({ value }: { value: string }) {
  const level = normalizedIntensity(value);
  return (
    <p className="scbp-match-intensity" role="img" aria-label={`比赛强度 ${level} 星，最高 5 星`}>
      <span className="scbp-intensity-label" aria-hidden="true">
        比赛强度
      </span>
      <strong className="scbp-intensity-stars" aria-hidden="true">
        {Array.from({ length: Number(level) }, (_, index) => (
          <svg className="scbp-intensity-star" key={index} viewBox="0 0 24 24" focusable="false">
            <path
              d="M12 2.5 15 8.6 21.8 9.6 16.9 14.4 18.1 21.2 12 18 5.9 21.2 7.1 14.4 2.2 9.6 9 8.6Z"
              fill="#f6bd45"
              stroke="#ffe9a8"
              strokeWidth="0.8"
              strokeLinejoin="round"
            />
            <path d="M12 2.5 12 12 2.2 9.6 9 8.6Z" fill="#fff0ad" />
            <path d="M12 12 15 8.6 21.8 9.6Z" fill="#ffdc72" />
            <path d="M12 12 18.1 21.2 16.9 14.4 21.8 9.6Z" fill="#c7801e" />
            <path d="M12 12 5.9 21.2 12 18Z" fill="#e2a32d" />
          </svg>
        ))}
      </strong>
    </p>
  );
}

function MultiMatchEditor({
  matches,
  report,
  sequential = false,
  onUpdate,
  onAdd,
  onRemove,
}: {
  matches: MatchEntry[];
  report: boolean;
  sequential?: boolean;
  onUpdate: (id: string, key: Exclude<keyof MatchEntry, 'id'>, value: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="scbp-multi-match-editor">
      <p className="scbp-multi-game-hint">
        已添加 {matches.length} 场，不设数量上限。开赛时间默认晚上
        7:30（19:30），每场均可单独调整，地点共用。
        {sequential
          ? '后续日期默认顺延一天；每场日期均可单独修改，手动设置后会保留。'
          : '每场独立选择日期和对阵。'}
      </p>
      {matches.map((match, index) => (
        <fieldset className="scbp-multi-game-entry" key={match.id} style={matchStyle(match, index)}>
          <legend>{matchCaption(index)} · 对阵信息</legend>
          <div className="scbp-field-grid">
            <Field
              label={`${matchLabel(index)}比赛日期 *`}
              type="date"
              value={match.date}
              onChange={(value) => onUpdate(match.id, 'date', value)}
            />
            <Field
              label="开赛时间"
              type="time"
              value={match.time}
              onChange={(value) => onUpdate(match.id, 'time', value)}
            />
          </div>
          <IntensityField
            id={`${match.id}-intensity`}
            value={match.intensity}
            onChange={(value) => onUpdate(match.id, 'intensity', value)}
          />
          <div className="scbp-team-fields">
            <div className="scbp-team-block scbp-match-home-block">
              <div className="scbp-team-label">
                <span />
                主队
              </div>
              <Field
                label="球队名称 *"
                value={match.homeTeam}
                onChange={(value) => onUpdate(match.id, 'homeTeam', value)}
              />
              <Field
                label="球服／队名字色 *"
                value={match.homeColor}
                onChange={(value) => onUpdate(match.id, 'homeColor', value)}
                placeholder="青色或 #20D7C4"
              />
              {report && (
                <Field
                  label="主队比分 *"
                  type="number"
                  value={match.homeScore}
                  onChange={(value) => onUpdate(match.id, 'homeScore', value)}
                />
              )}
            </div>
            <div className="scbp-versus-chip">VS</div>
            <div className="scbp-team-block scbp-match-away-block">
              <div className="scbp-team-label">
                <span />
                客队
              </div>
              <Field
                label="球队名称 *"
                value={match.awayTeam}
                onChange={(value) => onUpdate(match.id, 'awayTeam', value)}
              />
              <Field
                label="球服／队名字色 *"
                value={match.awayColor}
                onChange={(value) => onUpdate(match.id, 'awayColor', value)}
                placeholder="白色或 #F7F8FA"
              />
              {report && (
                <Field
                  label="客队比分 *"
                  type="number"
                  value={match.awayScore}
                  onChange={(value) => onUpdate(match.id, 'awayScore', value)}
                />
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            className="scbp-match-remove"
            disabled={matches.length === 1}
            aria-label={`删除${matchLabel(index)}`}
            onClick={() => onRemove(match.id)}
          >
            <Trash2 aria-hidden="true" />
            删除此场
          </Button>
        </fieldset>
      ))}
      <Button type="button" variant="outline" className="scbp-match-add" onClick={onAdd}>
        <Plus aria-hidden="true" />
        添加一场比赛
      </Button>
    </div>
  );
}

function SingleLineText({ value }: { value: string }) {
  const textRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const text = textRef.current;
    const row = text?.parentElement;
    if (!text || !row) return;

    const fit = () => {
      text.style.fontSize = '';
      if (text.clientWidth > 0 && text.scrollWidth > text.clientWidth) {
        const computed = window.getComputedStyle(text);
        const fontSize = Number.parseFloat(computed.fontSize);
        const padding =
          (Number.parseFloat(computed.paddingLeft) || 0) +
          (Number.parseFloat(computed.paddingRight) || 0);
        const availableWidth = text.clientWidth - padding;
        if (availableWidth > 1)
          text.style.fontSize = `${(fontSize * (availableWidth - 1)) / (text.scrollWidth - padding)}px`;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [value]);

  return (
    <strong ref={textRef} title={value}>
      {value}
    </strong>
  );
}

function MultiMatchPreview({
  matches,
  report,
  offset,
}: {
  matches: MatchEntry[];
  report: boolean;
  offset: number;
}) {
  return (
    <div className="scbp-poster-matches">
      {matches.map((match, index) => (
        <div
          className="scbp-poster-match-card scbp-dynamic-match-card"
          key={match.id}
          style={matchStyle(match, offset + index)}
        >
          <time className="scbp-match-card-date">
            <Clock aria-hidden="true" />
            <MatchDateTimeParts date={match.date} time={match.time} />
          </time>
          <div className="scbp-match-card-versus">
            <b className="scbp-match-team scbp-dynamic-match-home">
              <i />
              {match.homeTeam || '待填主队'}
            </b>
            <strong>{report ? `${match.homeScore || '—'}:${match.awayScore || '—'}` : 'VS'}</strong>
            <b className="scbp-match-team scbp-dynamic-match-away">
              <i />
              {match.awayTeam || '待填客队'}
            </b>
          </div>
          <IntensityBadge value={match.intensity} />
        </div>
      ))}
    </div>
  );
}

function SchedulePreview({ matches }: { matches: MatchEntry[] }) {
  const groups = scheduleGroups(matches);
  return (
    <section className="scbp-poster-schedule" aria-label="单张多日赛程预览">
      <div className="scbp-schedule-groups">
        {groups.map((group, dayIndex) => (
          <section
            className="scbp-schedule-day"
            key={group.date}
            style={
              { '--day-accent': matchAccents[dayIndex % matchAccents.length] } as CSSProperties
            }
          >
            <h4>
              <time>
                <Clock aria-hidden="true" />
                <MatchDateTimeParts
                  date={group.date}
                  time={group.entries.length === 1 ? group.entries[0].match.time : undefined}
                />
              </time>
            </h4>
            {group.entries.map(({ match, index }) => (
              <div className="scbp-schedule-game" key={match.id} style={matchStyle(match, index)}>
                {group.entries.length > 1 && (
                  <time className="scbp-match-card-date">
                    <Clock aria-hidden="true" />
                    <MatchDateTimeParts date={match.date} time={match.time} />
                  </time>
                )}
                <div className="scbp-schedule-teams">
                  <b className="scbp-schedule-home">
                    <i />
                    {match.homeTeam || '待填主队'}
                  </b>
                  <em>VS</em>
                  <b className="scbp-schedule-away">
                    <i />
                    {match.awayTeam || '待填客队'}
                  </b>
                </div>
                <IntensityBadge value={match.intensity} />
              </div>
            ))}
          </section>
        ))}
      </div>
    </section>
  );
}

function useNarrowViewport(maxWidth: number) {
  const query = `(max-width: ${maxWidth}px)`;
  const matchesNow = () =>
    typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false;
  const [matches, setMatches] = useState(matchesNow);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

export default function Home() {
  const { scopeKey, portalContainer } = usePosterStudio();
  const narrowViewport = useNarrowViewport(700);
  const draftStorageKey = scopedPosterStorageKey(draftStorageBaseKey, scopeKey);
  const [activeTemplate, setActiveTemplateState] = useState<TemplateId>('pre-single');
  const [form, setFormState] = useState<FormState>(initialForm);
  const [generatedPosterPrompt, setGeneratedPosterPrompt] = useState(() =>
    buildPrompt(initialForm, 'pre-single'),
  );
  const [generatedVideoPrompt, setGeneratedVideoPrompt] = useState(() =>
    buildRemotionPrompt(initialForm, 'pre-single'),
  );
  const [copiedTarget, setCopiedTarget] = useState<'poster' | 'video' | 'all' | null>(null);
  const [matchPreviewPage, setMatchPreviewPage] = useState(0);
  const [editorSection, setEditorSection] = useState<'content' | 'style' | 'output'>('content');
  const [mobileReview, setMobileReview] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [copyFailure, setCopyFailure] = useState<string | null>(null);
  const [promptSource, setPromptSource] = useState('');
  const editorScroll = useRef(0);
  const previewRef = useRef<HTMLElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const uiFrame = useRef<number | null>(null);
  const scheduleUI = (action: () => void) => {
    if (uiFrame.current !== null) cancelAnimationFrame(uiFrame.current);
    uiFrame.current = requestAnimationFrame(() => {
      uiFrame.current = null;
      action();
    });
  };
  const [draftStatus, setDraftStatus] = useState<DraftStatus>({
    kind: 'loading',
    message: '正在恢复本机草稿…',
  });
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [backgroundStatus, setBackgroundStatus] = useState<{
    kind: 'idle' | 'loading' | 'error';
    message: string;
  }>({ kind: 'idle', message: '' });
  const draftRef = useRef({ form, activeTemplate, ready: false, writable: false });
  const backgroundJob = useRef(0);

  const saveCurrentDraft = () => {
    if (!draftRef.current.ready || !draftRef.current.writable) return;
    try {
      window.localStorage.setItem(
        draftStorageKey,
        serializeDraft(draftRef.current.form, draftRef.current.activeTemplate),
      );
      setDraftStatus({ kind: 'saved', message: '已自动保存 · 刷新后可恢复' });
    } catch {
      setDraftStatus({
        kind: 'save-error',
        message: '保存失败，当前输入仍保留在页面中。请重试保存，成功前不要关闭页面。',
      });
    }
  };

  const setForm = (value: FormState | ((current: FormState) => FormState)) => {
    const next = typeof value === 'function' ? value(draftRef.current.form) : value;
    draftRef.current.form = next;
    setFormState(next);
    saveCurrentDraft();
  };

  const setActiveTemplate = (value: TemplateId) => {
    draftRef.current.activeTemplate = value;
    setActiveTemplateState(value);
    saveCurrentDraft();
  };

  const restoreDraft = () => {
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      const restored =
        raw === null
          ? { form: freshForm(), activeTemplate: 'pre-single' as TemplateId }
          : parseDraft(raw);
      draftRef.current = { ...restored, ready: true, writable: true };
      setFormState(restored.form);
      setActiveTemplateState(restored.activeTemplate);
      setGeneratedPosterPrompt(buildPrompt(restored.form, restored.activeTemplate));
      setGeneratedVideoPrompt(buildRemotionPrompt(restored.form, restored.activeTemplate));
      setPromptSource(JSON.stringify([restored.form, restored.activeTemplate]));
      setDraftStatus(
        raw === null
          ? { kind: 'empty', message: '填写后自动保存' }
          : { kind: 'saved', message: '已恢复上次草稿 · 修改后自动保存' },
      );
    } catch {
      draftRef.current.ready = true;
      draftRef.current.writable = false;
      setDraftStatus({
        kind: 'load-error',
        message:
          '草稿读取失败，已暂停编辑和自动保存以保护原内容。请重试读取，或确认清空后重新开始。',
      });
    }
  };

  useEffect(() => {
    if (!draftRef.current.ready) restoreDraft();
    return () => {
      backgroundJob.current += 1;
      if (uiFrame.current !== null) cancelAnimationFrame(uiFrame.current);
    };
    // Initialization only reads; writes happen synchronously in user actions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearDraft = () => {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      setDraftStatus({
        kind: 'clear-error',
        message: '清空失败，原草稿和页面内容均已保留，请重试。',
      });
      return;
    }
    backgroundJob.current += 1;
    setBackgroundStatus({ kind: 'idle', message: '' });
    const next = freshForm();
    draftRef.current = { form: next, activeTemplate: 'pre-single', ready: true, writable: true };
    setFormState(next);
    setActiveTemplateState('pre-single');
    setGeneratedPosterPrompt(buildPrompt(next, 'pre-single'));
    setGeneratedVideoPrompt(buildRemotionPrompt(next, 'pre-single'));
    setCopiedTarget(null);
    setCopyFailure(null);
    setPromptSource(JSON.stringify([next, 'pre-single']));
    setMobileReview(false);
    setMatchPreviewPage(0);
    setDraftStatus({ kind: 'empty', message: '草稿已清空，填写后自动保存' });
    setClearDialogOpen(false);
  };

  const selected = templates.find((item) => item.id === activeTemplate) ?? templates[0];
  const winner =
    Number(form.homeScore) > Number(form.awayScore)
      ? form.homeTeam
      : Number(form.homeScore) < Number(form.awayScore)
        ? form.awayTeam
        : '平局';
  const donationItems = form.donations.map(donationText).filter(Boolean);
  const currentDonationTotal = donationTotal(form.donations);
  const prizeItems = filledPrizes(form);
  const prizeError = activeTemplate === 'pre-prize' ? prizeValidation(form) : '';
  const matchError = activeTemplate === 'pre-multi' ? multiMatchValidation(form) : '';
  const timeError = singleTimeValidation(form, activeTemplate);
  const promptError =
    prizeError ||
    matchError ||
    timeError ||
    (backgroundStatus.kind === 'loading' ? '背景图正在处理，请稍候。' : '');
  const backgroundEnabled = usesBackground(form);
  const isSchedule = activeTemplate === 'pre-multi' && form.multiMode === scheduleMode;
  const previewPages = matchPages(form.matches);
  const currentMatchPage = Math.min(matchPreviewPage, Math.max(0, previewPages.length - 1));
  const posterStyle = {
    '--team-home': colorValue(form.homeColor, '#20d7c4'),
    '--team-away': colorValue(form.awayColor, '#f7f8fa'),
    '--holiday-primary': holidayDesign(form)?.colors[0],
    '--holiday-secondary': holidayDesign(form)?.colors[1],
    '--holiday-third': holidayDesign(form)?.colors[2],
    ...(backgroundEnabled
      ? {
          backgroundImage: `linear-gradient(180deg, #06101c24, #06101c38 55%, #06101c70), url("${form.backgroundImage}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }
      : {}),
  } as CSSProperties;

  const copyPresets = copyOptions(form);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => normalizeMatchSchedule({ ...current, [key]: value }));
    setCopiedTarget(null);
  };

  const uploadBackground = async (file?: File) => {
    if (!file || !draftRef.current.writable) return;
    const job = ++backgroundJob.current;
    setBackgroundStatus({ kind: 'loading', message: '正在优化背景图…' });
    try {
      const data = await prepareBackgroundImage(file);
      if (job !== backgroundJob.current || !draftRef.current.writable) return;
      setForm((current) => ({
        ...current,
        backgroundImage: data,
        backgroundName: file.name,
        useBackground: true,
      }));
      setCopiedTarget(null);
      setBackgroundStatus({
        kind: 'idle',
        message: '背景图已就绪，预览与下载使用同一张优化后的图片。',
      });
    } catch (error) {
      if (job !== backgroundJob.current) return;
      setBackgroundStatus({
        kind: 'error',
        message: error instanceof Error ? error.message : '背景图处理失败，请重试。',
      });
    }
  };

  const removeBackground = () => {
    backgroundJob.current += 1;
    setBackgroundStatus({ kind: 'idle', message: '背景图已移除。' });
    setForm((current) => ({
      ...current,
      useBackground: false,
      backgroundImage: '',
      backgroundName: '',
    }));
    setCopiedTarget(null);
  };

  const invalidBackground = () => {
    if (draftRef.current.form.backgroundImage !== form.backgroundImage) return;
    setForm((current) => ({
      ...current,
      useBackground: false,
      backgroundImage: '',
      backgroundName: '',
    }));
    if (backgroundStatus.kind !== 'loading')
      setBackgroundStatus({
        kind: 'error',
        message: '背景图无法显示，请重新上传；其他草稿内容已保留。',
      });
    setCopiedTarget(null);
  };

  const updateMatch = (id: string, key: Exclude<keyof MatchEntry, 'id'>, value: string) => {
    setForm((current) =>
      normalizeMatchSchedule({
        ...current,
        matches: current.matches.map((match) =>
          match.id === id
            ? { ...match, [key]: value, ...(key === 'date' ? { dateMode: 'manual' } : {}) }
            : match,
        ),
      }),
    );
    setCopiedTarget(null);
  };

  const addMatch = () => {
    const id = `match-${crypto.randomUUID()}`;
    setForm((current) =>
      normalizeMatchSchedule({
        ...current,
        matches: [
          ...current.matches,
          {
            id,
            intensity: defaultIntensity,
            date: getCurrentMatchDate(),
            dateMode: 'auto',
            homeTeam: '',
            homeColor: '青色',
            awayTeam: '',
            awayColor: '白色',
            time: defaultMatchTime,
            homeScore: '',
            awayScore: '',
          },
        ],
      }),
    );
    setCopiedTarget(null);
  };

  const removeMatch = (id: string) => {
    setForm((current) => {
      if (current.matches.length === 1) return current;
      const matches = current.matches.filter((match) => match.id !== id);
      if (
        current.multiMode === scheduleMode &&
        matches.length &&
        matches[0].dateMode !== 'manual'
      ) {
        matches[0] = { ...matches[0], date: current.matches[0].date };
      }
      return normalizeMatchSchedule({ ...current, matches });
    });
    setMatchPreviewPage(0);
    setCopiedTarget(null);
  };

  const updateNoticeType = (noticeType: string) => {
    setForm((current) => {
      const defaultReminder = '请各参赛队员及观众互相转告，以最新安排为准。';
      const presets: Record<
        string,
        { noticeStatus: string; newInfo: string; noticeMessage: string }
      > = {
        比赛时间调整: {
          noticeStatus: '新安排已确认',
          newInfo: `调整至 ${current.time} 开赛`,
          noticeMessage: defaultReminder,
        },
        比赛地点调整: {
          noticeStatus: '新安排已确认',
          newInfo: `调整至 ${current.venue}`,
          noticeMessage: defaultReminder,
        },
        对阵队伍调整: {
          noticeStatus: '新安排已确认',
          newInfo: `调整为 ${current.homeTeam} VS ${current.awayTeam}`,
          noticeMessage: defaultReminder,
        },
        比赛延期: {
          noticeStatus: '请等待后续通知',
          newInfo: '具体比赛时间另行通知',
          noticeMessage: '请各参赛队员及观众互相转告，后续安排另行通知。',
        },
        比赛取消: {
          noticeStatus: cancelledNoticeStatus,
          newInfo: '',
          noticeMessage: cancelledNoticeReminder,
        },
      };
      return normalizeMatchSchedule({ ...current, noticeType, ...(presets[noticeType] ?? {}) });
    });
    setCopiedTarget(null);
  };

  const updateDonation = (id: string, key: 'name' | 'amount', value: string) => {
    setForm((current) => ({
      ...current,
      donations: current.donations.map((donation) =>
        donation.id === id ? { ...donation, [key]: value } : donation,
      ),
    }));
    setCopiedTarget(null);
  };

  const addDonation = () => {
    setForm((current) => ({
      ...current,
      donations: [
        ...current.donations,
        { id: `donation-${Date.now()}-${current.donations.length + 1}`, name: '', amount: '' },
      ],
    }));
    setCopiedTarget(null);
  };

  const removeDonation = (id: string) => {
    setForm((current) =>
      current.donations.length === 1
        ? current
        : { ...current, donations: current.donations.filter((donation) => donation.id !== id) },
    );
    setCopiedTarget(null);
  };

  const updatePrize = (id: string, key: Exclude<keyof PrizeEntry, 'id'>, value: string) => {
    setForm((current) => ({
      ...current,
      prizes: current.prizes.map((prize) => (prize.id === id ? { ...prize, [key]: value } : prize)),
    }));
    setCopiedTarget(null);
  };

  const addPrize = () => {
    const id = `prize-${crypto.randomUUID()}`;
    setForm((current) => ({
      ...current,
      prizes: [
        ...current.prizes,
        { id, name: '', item: '', quantity: '', condition: '', sponsor: '' },
      ],
    }));
    setCopiedTarget(null);
  };

  const removePrize = (id: string) => {
    setForm((current) => {
      const remaining = current.prizes.filter((prize) => prize.id !== id);
      return {
        ...current,
        prizes: remaining.length
          ? remaining
          : [{ id, name: '', item: '', quantity: '', condition: '', sponsor: '' }],
      };
    });
    setCopiedTarget(null);
  };

  const generate = () => {
    if (promptError) return;
    setGeneratedPosterPrompt(buildPrompt(form, activeTemplate));
    setGeneratedVideoPrompt(buildRemotionPrompt(form, activeTemplate));
    setCopiedTarget(null);
    setPromptSource(JSON.stringify([form, activeTemplate]));
    setEditorSection('output');
  };

  const imagePosterCount =
    activeTemplate === 'pre-multi' && !isSchedule
      ? previewPages.length
      : activeTemplate === 'pre-prize'
        ? Math.max(1, Math.ceil(prizeItems.length / 6))
        : 1;
  const preparePosterImages = () => {
    if (promptError) throw new Error(promptError);
    generate();
    let pages = [form];
    if (activeTemplate === 'pre-multi' && !isSchedule) {
      pages = matchPages(form.matches).map((matches) => ({ ...form, matches }));
    } else if (activeTemplate === 'pre-prize' && prizeItems.length > 6) {
      pages = Array.from({ length: Math.ceil(prizeItems.length / 6) }, (_, index) => ({
        ...form,
        prizes: prizeItems.slice(index * 6, index * 6 + 6),
      }));
    }
    return pages.map((page) => ({
      prompt: buildPrompt(page, activeTemplate),
      ...(backgroundEnabled ? { backgroundImage: form.backgroundImage } : {}),
    }));
  };

  const copyPrompt = async (target: 'poster' | 'video' | 'all') => {
    if (promptError) return;
    const posterPrompt = buildPrompt(form, activeTemplate);
    const videoPrompt = buildRemotionPrompt(form, activeTemplate);
    const nextPrompt =
      target === 'poster'
        ? posterPrompt
        : target === 'video'
          ? videoPrompt
          : `【图片海报提示词】\n\n${posterPrompt}\n\n==============================\n\n【Remotion 视频提示词】\n\n${videoPrompt}`;
    setGeneratedPosterPrompt(posterPrompt);
    setGeneratedVideoPrompt(videoPrompt);
    setCopyFailure(null);
    setPromptSource(JSON.stringify([form, activeTemplate]));
    let copied = false;
    try {
      await navigator.clipboard.writeText(nextPrompt);
      copied = true;
    } catch {
      const helper = document.createElement('textarea');
      helper.value = nextPrompt;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      try {
        helper.select();
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      } catch {
        /* The readable result below remains available for manual copying. */
      } finally {
        helper.remove();
      }
    }
    if (copied) {
      setCopiedTarget(target);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } else {
      setCopiedTarget(null);
      setCopyFailure(nextPrompt);
    }
  };

  const showScores =
    activeTemplate === 'live' || activeTemplate === 'final' || activeTemplate === 'charity';
  const isPureCharity = activeTemplate === 'charity-campaign' || activeTemplate === 'sponsor';
  const isCharityReport = activeTemplate === 'charity';
  const isCancelledNotice = activeTemplate === 'change' && form.noticeType === '比赛取消';
  const showTeams = !isPureCharity;
  const basicAvailable = basicInfoAvailability(form, activeTemplate);
  const visible = basicVisibility(form, activeTemplate);

  const selectTemplate = (value: string) => {
    const nextTemplate = value as TemplateId;
    setActiveTemplate(nextTemplate);
    setGeneratedPosterPrompt(buildPrompt(form, nextTemplate));
    setGeneratedVideoPrompt(buildRemotionPrompt(form, nextTemplate));
    setPromptSource(JSON.stringify([form, nextTemplate]));
    setCopiedTarget(null);
  };

  const currentPromptSource = JSON.stringify([form, activeTemplate]);
  const draftHasError = draftStatus.kind.endsWith('error');
  const draftSummary = draftHasError
    ? draftStatus.message
    : draftStatus.kind === 'saved'
      ? '已保存到本设备'
      : draftStatus.message;
  const moreCount = [form.theme, form.slogan].filter(Boolean).length;
  const review = () => {
    editorScroll.current = window.scrollY;
    setMobileReview(true);
    scheduleUI(() => previewRef.current?.scrollIntoView({ block: 'start' }));
  };
  const returnToEditor = () => {
    setMobileReview(false);
    scheduleUI(() => window.scrollTo({ top: editorScroll.current, behavior: 'instant' }));
  };
  const preview = (
    <aside
      ref={previewRef}
      className="scbp-preview-panel scbp-panel"
      aria-label="结构预览"
      tabIndex={-1}
    >
      <div className="scbp-preview-heading">
        <div>
          <span className="scbp-preview-live">
            <i />
            结构预览
          </span>
          <h3>9:16 海报结构</h3>
          <span className="scbp-preview-kind">非AI成图</span>
        </div>
        <span>1080 × 1920</span>
        <Button
          ref={expandButton}
          type="button"
          variant="outline"
          onClick={() => setPreviewExpanded(!previewExpanded)}
          aria-label={previewExpanded ? '还原预览' : '放大预览'}
        >
          {previewExpanded ? '还原' : '放大'}
        </Button>
      </div>
      {backgroundStatus.kind === 'loading' && (
        <div className="scbp-skeleton-preview" role="status" aria-label="预览加载中">
          背景图处理中，生成已暂停
        </div>
      )}

      {activeTemplate === 'pre-multi' && !isSchedule && (
        <div className="scbp-match-pagination" aria-label="多场海报翻页">
          <Button
            type="button"
            variant="outline"
            disabled={currentMatchPage === 0}
            onClick={() => setMatchPreviewPage(currentMatchPage - 1)}
          >
            上一张
          </Button>
          <span aria-live="polite">
            第 {currentMatchPage + 1} / {previewPages.length} 张 · 共 {form.matches.length} 场
          </span>
          <Button
            type="button"
            variant="outline"
            disabled={currentMatchPage >= previewPages.length - 1}
            onClick={() => setMatchPreviewPage(currentMatchPage + 1)}
          >
            下一张
          </Button>
        </div>
      )}

      {isSchedule && (
        <p className="scbp-schedule-preview-count">
          单张赛程 · {scheduleGroups(form.matches).length} 天 · {form.matches.length} 场
        </p>
      )}
      <div
        className={`scbp-poster-preview scbp-poster-${activeTemplate}${isSchedule ? ' is-schedule' : ''}${holidayDesign(form) ? (showsIntensity(activeTemplate) ? ' scbp-has-holiday' : ' scbp-has-holiday-muted') : ''}`}
        style={posterStyle}
      >
        {!backgroundEnabled && (
          <>
            <div className="scbp-poster-grid" />
            <div className="scbp-poster-flare scbp-poster-flare-home" />
            <div className="scbp-poster-flare scbp-poster-flare-away" />
          </>
        )}
        {visible.showCompetition && (
          <div className="scbp-poster-topline">
            <span>{form.competition}</span>
          </div>
        )}
        {(visible.showTheme ||
          ['charity', 'change', 'charity-campaign', 'sponsor'].includes(activeTemplate)) && (
          <div className="scbp-poster-title">
            {activeTemplate !== 'change' && (
              <small>
                {activeTemplate === 'final' || activeTemplate === 'charity'
                  ? '终场战报'
                  : isSchedule
                    ? '多日赛程'
                    : selected.name}
              </small>
            )}
            <strong>
              {isCharityReport
                ? charityReportTitle
                : activeTemplate === 'change'
                  ? '比赛安排变更'
                  : activeTemplate === 'charity-campaign'
                    ? '一场球·一份爱'
                    : activeTemplate === 'sponsor'
                      ? '爱心赞助'
                      : form.theme}
            </strong>
          </div>
        )}

        {isSchedule ? (
          <SchedulePreview matches={form.matches} />
        ) : activeTemplate === 'pre-multi' ? (
          <MultiMatchPreview
            matches={previewPages[currentMatchPage] ?? []}
            report={form.multiMode === '多场战报'}
            offset={currentMatchPage * 2}
          />
        ) : activeTemplate === 'sponsor' ? (
          <div className="scbp-poster-sponsor-card">
            <small>一场球 · 一份爱</small>
            <strong>{form.sponsorName}</strong>
            <div>{form.sponsorGift}</div>
            <p>{form.sponsorMessage}</p>
          </div>
        ) : activeTemplate === 'charity-campaign' ? (
          <div className="scbp-poster-campaign">
            <small>青锋公益助学行动</small>
            <strong>
              {form.charityTotal}
              <em>元</em>
            </strong>
            <span>累计青锋公益金额</span>
            <div
              className={`scbp-poster-campaign-donations${donationItems.length > 2 ? ' scbp-is-grid' : ''}`}
            >
              {donationItems.map((donation, index) => (
                <div key={`${donation}-${index}`}>{donation}</div>
              ))}
            </div>
            <p>{form.charityPurpose}</p>
          </div>
        ) : activeTemplate === 'change' ? (
          <div
            className={`scbp-poster-notice${form.noticeType === '比赛取消' ? ' scbp-is-cancelled' : ''}`}
          >
            <div className="scbp-notice-status-row">
              <span>
                <ShieldAlert aria-hidden="true" />
                官方通知
              </span>
              <b>
                {!isCancelledNotice && <CheckCircle2 aria-hidden="true" />}
                {isCancelledNotice ? cancelledNoticeStatus : form.noticeStatus}
              </b>
            </div>
            <div className="scbp-notice-matchup">
              <strong>{form.homeTeam}</strong>
              <span>VS</span>
              <strong>{form.awayTeam}</strong>
            </div>
            <div className="scbp-notice-change-flow">
              <div className="scbp-notice-arrangement scbp-old-arrangement">
                <span>
                  <AlertTriangle aria-hidden="true" />
                  原安排
                </span>
                <strong>{form.oldInfo}</strong>
              </div>
              {!isCancelledNotice && (
                <>
                  <div className="scbp-notice-arrow">
                    <ArrowDown aria-hidden="true" />
                    <span>已调整</span>
                  </div>
                  <div className="scbp-notice-arrangement scbp-new-arrangement">
                    <span>
                      <CheckCircle2 aria-hidden="true" />
                      最新安排
                    </span>
                    <strong>{form.newInfo}</strong>
                  </div>
                </>
              )}
            </div>
            <div className="scbp-notice-reason">
              <span>变更原因</span>
              <strong>{form.reason}</strong>
            </div>
            {noticeReminder(form) && <p>{noticeReminder(form)}</p>}
          </div>
        ) : activeTemplate === 'lineup' ? (
          <div className="scbp-poster-lineup">
            <div
              className="scbp-match-info-card lineup-match-card"
              role="group"
              aria-label="比赛信息"
            >
              <time className="scbp-match-info-time">
                <Clock aria-hidden="true" />
                <MatchDateTimeParts date={form.date} time={form.time} />
              </time>
              <div className="scbp-lineup-versus">
                <b>{form.homeTeam}</b>
                <span>VS</span>
                <b>{form.awayTeam}</b>
              </div>
              <IntensityBadge value={form.intensity} />
            </div>
            <div className="scbp-lineup-lists">
              <div>
                <small>{form.homeTeam}阵容</small>
                <p>{form.homeRoster}</p>
              </div>
              <div>
                <small>{form.awayTeam}阵容</small>
                <p>{form.awayRoster}</p>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`scbp-poster-versus${showsIntensity(activeTemplate) ? ' scbp-has-intensity scbp-match-info-card' : ''}`}
            role={showsIntensity(activeTemplate) ? 'group' : undefined}
            aria-label={showsIntensity(activeTemplate) ? '比赛信息' : undefined}
          >
            {showsIntensity(activeTemplate) && (
              <time className="scbp-match-info-time">
                <Clock aria-hidden="true" />
                <MatchDateTimeParts date={form.date} time={form.time} />
              </time>
            )}
            <div className="scbp-poster-team scbp-poster-team-home">
              {form.useLogo && <span className="scbp-logo-slot">LOGO</span>}
              <small>HOME</small>
              <strong>{form.homeTeam}</strong>
            </div>
            {showScores ? (
              <div className="scbp-poster-score">
                {activeTemplate === 'live' && <small>{form.stage}</small>}
                <div>
                  <b>{form.homeScore}</b>
                  <span>:</span>
                  <b>{form.awayScore}</b>
                </div>
                {(activeTemplate === 'final' || activeTemplate === 'charity') && (
                  <em
                    style={{
                      color:
                        winner === '平局'
                          ? undefined
                          : Number(form.homeScore) > Number(form.awayScore)
                            ? 'var(--team-home)'
                            : 'var(--team-away)',
                    }}
                  >
                    {winner === '平局' ? '双方战平' : `${winner} · 胜`}
                  </em>
                )}
              </div>
            ) : (
              <div className="scbp-poster-vs">VS</div>
            )}
            <div className="scbp-poster-team scbp-poster-team-away">
              <small>AWAY</small>
              <strong>{form.awayTeam}</strong>
            </div>
            {showsIntensity(activeTemplate) && <IntensityBadge value={form.intensity} />}
          </div>
        )}

        {activeTemplate === 'pre-prize' && <PrizePreview prizes={prizeItems} />}

        {activeTemplate === 'change' && !isCancelledNotice && (
          <div className="scbp-poster-info">
            <div className="scbp-poster-info-row scbp-poster-time-row">
              <Clock aria-hidden="true" />
              <span>{form.noticeType === '比赛时间调整' ? '最新日期：' : '最新时间：'}</span>
              <strong>
                <MatchDateTimeParts
                  date={form.date}
                  time={form.noticeType === '比赛时间调整' ? undefined : form.time}
                />
              </strong>
            </div>
          </div>
        )}

        {activeTemplate === 'pre-charity' && (
          <div className="scbp-poster-mini-charity">一场球 · 一份爱　{form.charityPurpose}</div>
        )}

        {activeTemplate === 'charity' && (
          <div className="scbp-poster-charity-summary">
            <div>
              <span>公益明细 · {donationItems.length}条</span>
              <b>+{currentDonationTotal}元</b>
            </div>
            <p>{donationItems.join(' · ')}</p>
            <strong>
              累计青锋公益金额 <b>{form.charityTotal}元</b>
            </strong>
            <p className="scbp-poster-charity-purpose">{form.charityPurpose}</p>
          </div>
        )}

        {(visible.showSlogan || visible.showVenue) && (
          <div className="scbp-poster-footer">
            {visible.showSlogan && (
              <div className="scbp-poster-slogan">
                <SingleLineText value={form.slogan} />
              </div>
            )}
            {!isPureCharity && !isCancelledNotice && !isCharityReport && visible.showVenue && (
              <div className="scbp-poster-info scbp-poster-venue-footer">
                <div className="scbp-poster-info-row scbp-poster-venue-row">
                  <MapPin aria-hidden="true" />
                  <span>{activeTemplate === 'change' ? '最新地点：' : '比赛地点：'}</span>
                  <SingleLineText value={form.venue} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="scbp-preview-note">
        <span />
        {isSchedule
          ? '每个日期独立成卡，日期之间留出明显空白。赛程较多时可滚动预览，图片提示词按单张生成，优先保证比赛信息清晰。'
          : activeTemplate === 'pre-multi'
            ? '场次不限；每张海报展示最多两场，可翻页查看全部比赛。复制提示词包含全部场次，视频时长随场次增加。'
            : activeTemplate === 'pre-prize'
              ? '奖项较多时可滚动预览；超过 6 项时图片分张、视频增加分镜。最终高清画面由图片模型生成。'
              : showsIntensity(activeTemplate)
                ? '比赛时间、双方球队与强度整合为一张信息卡，从上到下清晰阅读；最终高清画面由图片模型生成。'
                : '采用商业赛事广告构图，底部自然留白；此处预览信息层级，最终高清画面由图片模型生成。'}
      </div>
    </aside>
  );

  return (
    <div
      className={`scbp-studio-shell scbp-editor-v2${mobileReview ? ' is-reviewing' : ''}`}
      data-editor-section={editorSection}
    >
      <header className={`scbp-topbar${draftHasError ? ' has-draft-error' : ''}`}>
        <div className="scbp-uir-heading">
          <h1>海报制作</h1>
        </div>
        <section
          className={`scbp-draft-bar${draftStatus.kind.endsWith('error') ? ' scbp-has-error' : ''}`}
          aria-label="本机草稿"
        >
          <div>
            <strong role="status" aria-live="polite">
              {draftSummary}
            </strong>
          </div>
          <div className="scbp-draft-actions">
            {!draftRef.current.writable && draftStatus.kind !== 'loading' && (
              <Button type="button" variant="outline" onClick={restoreDraft}>
                重试读取
              </Button>
            )}
            {draftStatus.kind === 'save-error' && (
              <Button type="button" variant="outline" onClick={saveCurrentDraft}>
                重试保存
              </Button>
            )}
            <details className="scbp-draft-options">
              <summary>草稿操作</summary>
              <div className="scbp-draft-options-body">
                <p>仅保存在当前浏览器；清理浏览器数据会删除草稿，不跨设备同步。</p>
                <AlertDialog open={clearDialogOpen} onOpenChange={setClearDialogOpen}>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={draftStatus.kind === 'loading'}
                    >
                      清空草稿
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>清空当前草稿？</AlertDialogTitle>
                      <AlertDialogDescription>
                        将删除本浏览器保存的全部比赛、公益与奖品明细、节日设置与背景图，并恢复默认表单。此操作无法撤销。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    {draftStatus.kind === 'clear-error' && (
                      <p className="scbp-draft-dialog-error" role="alert">
                        {draftSummary}
                      </p>
                    )}
                    <AlertDialogFooter>
                      <AlertDialogCancel>保留草稿</AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        onClick={(event) => {
                          event.preventDefault();
                          clearDraft();
                        }}
                      >
                        确认清空
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </details>
          </div>
        </section>
      </header>
      <nav className="scbp-studio-tools" aria-label="工作台导航">
        <Link to="/posters" aria-current="page">
          海报制作
        </Link>
        <Link to="/posters/tournament" aria-label="赛事赛程 · 排赛预演">
          赛程预演
        </Link>
        <Link to="/posters/tournament?view=draw">抽签舞台</Link>
      </nav>
      <main className="scbp-studio-main">
        <button type="button" className="scbp-review-back" onClick={returnToEditor}>
          返回编辑
        </button>
        <fieldset
          className="scbp-workspace-shell"
          disabled={!draftRef.current.writable}
          aria-label="赛事编辑区"
        >
          <div className="scbp-workspace">
            <section className="scbp-form-panel scbp-panel" aria-label="海报编辑">
              <TemplateChooser
                templates={templates}
                activeId={activeTemplate}
                disabled={!draftRef.current.writable}
                onSelect={(id) => {
                  selectTemplate(id);
                  setEditorSection('content');
                  setCopyFailure(null);
                }}
              />
              <nav className="scbp-editor-sections" aria-label="编辑区段">
                {(
                  [
                    ['content', '内容'],
                    ['style', '样式与素材'],
                    ['output', '输出'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={editorSection === id}
                    aria-controls={`poster-section-${id}`}
                    onClick={() => {
                      setEditorSection(id);
                      setMobileReview(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </nav>
              <div id="poster-section-content" hidden={editorSection !== 'content'}>
                {!isCharityReport && (
                  <div className="scbp-form-section scbp-core-basics">
                    <div className="scbp-field-grid">
                      <CopySelectField
                        id="competition-choice"
                        label="赛事名称"
                        value={form.competition}
                        options={copyPresets.competition}
                        onChange={(value) => update('competition', value)}
                        fullWidth
                      />
                      {!isPureCharity && !isCancelledNotice && (
                        <>
                          {activeTemplate !== 'pre-multi' && (
                            <Field
                              label={activeTemplate === 'change' ? '最新比赛日期 *' : '比赛日期 *'}
                              type="date"
                              value={form.date}
                              onChange={(value) => update('date', value)}
                            />
                          )}
                          {activeTemplate !== 'pre-multi' && (
                            <Field
                              label={activeTemplate === 'change' ? '最新开赛时间' : '开赛时间'}
                              type="time"
                              value={form.time}
                              onChange={(value) => update('time', value)}
                            />
                          )}
                          {timeError && (
                            <p className="scbp-prize-validation scbp-field-span-2" role="status">
                              {timeError}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {showTeams && activeTemplate !== 'pre-multi' && (
                  <div className="scbp-form-section scbp-core-teams">
                    <div className="scbp-team-fields">
                      <div
                        className="scbp-team-block home-team-block"
                        role="group"
                        aria-label="主队"
                      >
                        <div className="scbp-team-label">
                          <span />
                          主队<small>球服色</small>
                        </div>
                        <Field
                          label="球队名称 *"
                          value={form.homeTeam}
                          onChange={(value) => update('homeTeam', value)}
                        />
                        <Field
                          label="球服／队名字色 *"
                          value={form.homeColor}
                          onChange={(value) => update('homeColor', value)}
                          placeholder="青色或 #20D7C4"
                        />
                      </div>
                      <div className="scbp-versus-chip">VS</div>
                      <div
                        className="scbp-team-block scbp-away-team-block"
                        role="group"
                        aria-label="客队"
                      >
                        <div className="scbp-team-label">
                          <span />
                          客队<small>球服色</small>
                        </div>
                        <Field
                          label="球队名称 *"
                          value={form.awayTeam}
                          onChange={(value) => update('awayTeam', value)}
                        />
                        <Field
                          label="球服／队名字色 *"
                          value={form.awayColor}
                          onChange={(value) => update('awayColor', value)}
                          placeholder="白色或 #F7F8FA"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {!isCharityReport && !isPureCharity && !isCancelledNotice && (
                  <div className="scbp-form-section scbp-core-venue">
                    {' '}
                    <div className="scbp-field scbp-field-span-2">
                      <Label htmlFor="poster-venue">
                        {activeTemplate === 'change'
                          ? '最新比赛地点'
                          : activeTemplate === 'pre-multi'
                            ? '比赛地点（全部场次共用）'
                            : '比赛地点'}
                      </Label>
                      <Input
                        id="poster-venue"
                        value={form.venue}
                        onChange={(event) => update('venue', event.target.value)}
                      />
                    </div>
                  </div>
                )}
                {showTeams && activeTemplate !== 'pre-multi' && (
                  <div className="scbp-form-section scbp-core-intensity">
                    {' '}
                    {showsIntensity(activeTemplate) && (
                      <IntensityField
                        id="single-intensity"
                        value={form.intensity}
                        onChange={(value) => update('intensity', value)}
                      />
                    )}
                  </div>
                )}
                {activeTemplate === 'pre-multi' && (
                  <div className="scbp-form-section">
                    <div className="scbp-form-section-title">
                      <span />
                      比赛列表 · {form.matches.length} 场
                    </div>
                    <div className="scbp-field">
                      <Label>呈现方式</Label>
                      <Select
                        value={form.multiMode}
                        onValueChange={(value) => update('multiMode', value)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="多场预告">多场预告</SelectItem>
                          <SelectItem value="多场战报">多场战报</SelectItem>
                          <SelectItem value={scheduleMode}>{scheduleMode}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {isSchedule && (
                      <p className="scbp-multi-game-hint scbp-schedule-mode-help">
                        全部比赛按实际日期分组，合成一张海报。后续日期默认顺延，也可逐场修改为同日或其他日期；手动日期不会被修改首日、增删场次或重新生成覆盖。
                      </p>
                    )}
                    <MultiMatchEditor
                      matches={form.matches}
                      report={form.multiMode === '多场战报'}
                      sequential={isSchedule}
                      onUpdate={updateMatch}
                      onAdd={addMatch}
                      onRemove={removeMatch}
                    />
                    {matchError && (
                      <p className="scbp-prize-validation" role="status">
                        {matchError}
                      </p>
                    )}
                  </div>
                )}

                {activeTemplate === 'pre-charity' && (
                  <div className="scbp-form-section scbp-charity-section">
                    <div className="scbp-form-section-title">
                      <span />
                      公益主题
                    </div>
                    <div className="scbp-field scbp-field-span-2">
                      <Label>公益用途／说明</Label>
                      <Input
                        value={form.charityPurpose}
                        onChange={(event) => update('charityPurpose', event.target.value)}
                      />
                    </div>
                  </div>
                )}

                {activeTemplate === 'lineup' && (
                  <div className="scbp-form-section scbp-special-section">
                    <div className="scbp-form-section-title">
                      <span />
                      双方阵容
                    </div>
                    <div className="scbp-field-grid">
                      <div className="scbp-field">
                        <Label>{form.homeTeam}名单</Label>
                        <Textarea
                          value={form.homeRoster}
                          onChange={(event) => update('homeRoster', event.target.value)}
                        />
                      </div>
                      <div className="scbp-field">
                        <Label>{form.awayTeam}名单</Label>
                        <Textarea
                          value={form.awayRoster}
                          onChange={(event) => update('awayRoster', event.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {showScores && (
                  <div className="scbp-form-section scbp-special-section">
                    <div className="scbp-form-section-title">
                      <span />
                      {activeTemplate === 'live' ? '实时赛况' : '比赛结果'}
                    </div>
                    <div className="scbp-score-fields">
                      {activeTemplate === 'live' && (
                        <div className="scbp-field scbp-stage-field">
                          <Label>比赛阶段</Label>
                          <Select
                            value={form.stage}
                            onValueChange={(value) => update('stage', value)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="第一节">第一节</SelectItem>
                              <SelectItem value="第二节">第二节</SelectItem>
                              <SelectItem value="半场">半场</SelectItem>
                              <SelectItem value="第三节">第三节</SelectItem>
                              <SelectItem value="第四节">第四节</SelectItem>
                              <SelectItem value="加时赛">加时赛</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <Field
                        label={`${form.homeTeam}比分`}
                        type="number"
                        value={form.homeScore}
                        onChange={(value) => update('homeScore', value)}
                      />
                      <div className="scbp-score-colon">:</div>
                      <Field
                        label={`${form.awayTeam}比分`}
                        type="number"
                        value={form.awayScore}
                        onChange={(value) => update('awayScore', value)}
                      />
                    </div>
                  </div>
                )}

                {(activeTemplate === 'charity' || activeTemplate === 'charity-campaign') && (
                  <div className="scbp-form-section scbp-charity-section">
                    <div className="scbp-form-section-title">
                      <span />
                      公益信息
                    </div>
                    <div className="donation-editor">
                      {form.donations.map((donation, index) => (
                        <div className="scbp-donation-row" key={donation.id}>
                          <Field
                            label={`赞助人／单位 ${index + 1}`}
                            value={donation.name}
                            onChange={(value) => updateDonation(donation.id, 'name', value)}
                          />
                          <Field
                            label="金额（元）"
                            type="number"
                            value={donation.amount}
                            onChange={(value) => updateDonation(donation.id, 'amount', value)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="scbp-donation-remove"
                            disabled={form.donations.length === 1}
                            aria-label={`删除第 ${index + 1} 条公益赞助`}
                            onClick={() => removeDonation(donation.id)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="scbp-donation-add"
                        onClick={addDonation}
                      >
                        <Plus aria-hidden="true" />
                        继续添加赞助人／单位
                      </Button>
                    </div>
                    <div className="scbp-charity-total-field">
                      <Field
                        label="累计青锋公益金额（元）*"
                        type="number"
                        value={form.charityTotal}
                        onChange={(value) => update('charityTotal', value)}
                      />
                    </div>
                    <div className="scbp-field scbp-charity-purpose-field">
                      <Label>公益用途／说明</Label>
                      <Input
                        value={form.charityPurpose}
                        onChange={(event) => update('charityPurpose', event.target.value)}
                      />
                    </div>
                  </div>
                )}

                {activeTemplate === 'pre-prize' && (
                  <div className="scbp-form-section scbp-prize-section">
                    <div className="scbp-form-section-title">
                      <span />
                      赛事奖品
                    </div>
                    <p className="scbp-prize-help">
                      填奖项和奖品即可，如“胜方奖励 · 篮球 1 个”。需要时可补充条件或赞助方。
                    </p>
                    <div className="scbp-prize-editor">
                      {form.prizes.map((prize, index) => (
                        <fieldset className="scbp-prize-entry" key={prize.id}>
                          <legend>奖项 {index + 1}</legend>
                          <div className="scbp-prize-entry-fields">
                            {(
                              [
                                {
                                  key: 'name',
                                  label: '奖项 *',
                                  placeholder: '例如：胜方奖励、MVP',
                                },
                                {
                                  key: 'item',
                                  label: '奖品（含数量）*',
                                  placeholder: '例如：篮球 1 个、饮料 1 箱',
                                },
                              ] as const
                            ).map((field) => (
                              <label className="scbp-field" key={field.key}>
                                <span>{field.label}</span>
                                <Input
                                  value={prize[field.key]}
                                  placeholder={field.placeholder}
                                  aria-required="true"
                                  onChange={(event) =>
                                    updatePrize(prize.id, field.key, event.target.value)
                                  }
                                />
                              </label>
                            ))}
                          </div>
                          <details className="scbp-prize-optional">
                            <summary>
                              补充信息（选填）
                              {[prize.quantity, prize.condition, prize.sponsor].some((value) =>
                                value.trim(),
                              ) && <span>已填写</span>}
                            </summary>
                            <div className="scbp-prize-entry-fields">
                              {(
                                [
                                  {
                                    key: 'quantity',
                                    label: '单独补充数量／规格',
                                    placeholder: '奖品中已写数量可不填',
                                  },
                                  {
                                    key: 'condition',
                                    label: '获奖条件',
                                    placeholder: '例如：本场获胜球队',
                                  },
                                  {
                                    key: 'sponsor',
                                    label: '赞助方',
                                    placeholder: '个人或单位名称',
                                  },
                                ] as const
                              ).map((field) => (
                                <label className="scbp-field" key={field.key}>
                                  <span>{field.label}</span>
                                  <Input
                                    value={prize[field.key]}
                                    placeholder={field.placeholder}
                                    onChange={(event) =>
                                      updatePrize(prize.id, field.key, event.target.value)
                                    }
                                  />
                                </label>
                              ))}
                            </div>
                          </details>
                          <Button
                            type="button"
                            variant="outline"
                            className="scbp-prize-remove"
                            aria-label={`删除第 ${index + 1} 项奖品`}
                            onClick={() => removePrize(prize.id)}
                          >
                            <Trash2 aria-hidden="true" />
                            删除此奖项
                          </Button>
                        </fieldset>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="scbp-prize-add"
                        onClick={addPrize}
                      >
                        <Plus aria-hidden="true" />
                        添加奖项
                      </Button>
                    </div>
                    {prizeError && (
                      <p className="scbp-prize-validation" role="status">
                        {prizeError}
                      </p>
                    )}
                  </div>
                )}

                {activeTemplate === 'sponsor' && (
                  <div className="scbp-form-section scbp-charity-section">
                    <div className="scbp-form-section-title">
                      <span />
                      赞助信息
                    </div>
                    <div className="scbp-field-grid">
                      <Field
                        label="赞助人／单位 *"
                        value={form.sponsorName}
                        onChange={(value) => update('sponsorName', value)}
                      />
                      <Field
                        label="赞助内容 *"
                        value={form.sponsorGift}
                        onChange={(value) => update('sponsorGift', value)}
                      />
                      <div className="scbp-field scbp-field-span-2">
                        <Label>感谢语</Label>
                        <Input
                          value={form.sponsorMessage}
                          onChange={(event) => update('sponsorMessage', event.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTemplate === 'change' && (
                  <div className="scbp-form-section scbp-notice-section">
                    <div className="scbp-form-section-title">
                      <span />
                      官方变更通知
                    </div>
                    <div className="scbp-field-grid">
                      <div className="scbp-field">
                        <Label>通知类型</Label>
                        <Select value={form.noticeType} onValueChange={updateNoticeType}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="比赛时间调整">比赛时间调整</SelectItem>
                            <SelectItem value="比赛地点调整">比赛地点调整</SelectItem>
                            <SelectItem value="对阵队伍调整">对阵队伍调整</SelectItem>
                            <SelectItem value="比赛延期">比赛延期</SelectItem>
                            <SelectItem value="比赛取消">比赛取消</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {!isCancelledNotice && (
                        <div className="scbp-field">
                          <Label>通知状态</Label>
                          <Select
                            value={form.noticeStatus}
                            onValueChange={(value) => update('noticeStatus', value)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="新安排已确认">新安排已确认</SelectItem>
                              <SelectItem value="请等待后续通知">请等待后续通知</SelectItem>
                              <SelectItem value="本场比赛已取消">本场比赛已取消</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <Field
                        label={isCancelledNotice ? '原安排（可含原时间、地点）*' : '原安排 *'}
                        value={form.oldInfo}
                        onChange={(value) => update('oldInfo', value)}
                        placeholder={
                          isCancelledNotice
                            ? '例如：原定 19:00，石鼓公园网红球场'
                            : '例如：原定 19:00 开赛'
                        }
                      />
                      {!isCancelledNotice && (
                        <Field
                          label={
                            form.noticeType === '比赛时间调整'
                              ? '最新安排（随开赛时间同步）'
                              : '最新安排 *'
                          }
                          value={form.newInfo}
                          readOnly={form.noticeType === '比赛时间调整'}
                          onChange={(value) => update('newInfo', value)}
                          placeholder="例如：调整至 19:30 开赛"
                        />
                      )}
                      <div className="scbp-field scbp-field-span-2">
                        <Label>变更原因 *</Label>
                        <Input
                          value={form.reason}
                          onChange={(event) => update('reason', event.target.value)}
                        />
                      </div>
                      <div className="scbp-field scbp-field-span-2">
                        <Label>转告提醒</Label>
                        <Input
                          value={form.noticeMessage}
                          onChange={(event) => update('noticeMessage', event.target.value)}
                          placeholder={
                            isCancelledNotice ? '填写转告或感谢内容，无需重复说明状态' : undefined
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}

                <details className="scbp-more-information">
                  <summary>
                    更多信息 <span>已填{moreCount}项</span>
                  </summary>
                  <div className="scbp-form-section">
                    <div className="scbp-field-grid">
                      {!isCharityReport && !isPureCharity && !isCancelledNotice && (
                        <div className="scbp-field-span-2">
                          {' '}
                          <details className="scbp-venue-options">
                            <summary>常用比赛地点</summary>
                            <div className="scbp-venue-preset-list" aria-label="常用比赛地点">
                              {venuePresets.map((venue) => (
                                <button
                                  key={venue}
                                  type="button"
                                  className={`scbp-venue-preset${form.venue === venue ? ' scbp-is-active' : ''}`}
                                  aria-pressed={form.venue === venue}
                                  onClick={() => update('venue', venue)}
                                >
                                  {venue}
                                </button>
                              ))}
                            </div>
                          </details>
                        </div>
                      )}
                      {basicAvailable.showTheme && (
                        <CopySelectField
                          id="theme-choice"
                          label="赛事主题"
                          value={form.theme}
                          options={copyPresets.theme}
                          onChange={(value) => update('theme', value)}
                        />
                      )}
                      {basicAvailable.showSlogan && (
                        <CopySelectField
                          id="slogan-choice"
                          label="赛事标语"
                          value={form.slogan}
                          options={copyPresets.slogan}
                          onChange={(value) => update('slogan', value)}
                          fullWidth
                        />
                      )}
                    </div>
                  </div>
                  <div className="scbp-form-section">
                    <div className="scbp-form-section-title">
                      <span />
                      海报信息显示
                    </div>
                    <div className="scbp-basic-visibility-options">
                      {basicInfoOptions.map(({ key, label }) => (
                        <label
                          key={key}
                          className={`scbp-basic-visibility-option${basicAvailable[key] ? '' : ' scbp-is-unavailable'}`}
                        >
                          <Checkbox
                            aria-label={`显示${label}`}
                            checked={basicAvailable[key] && form[key] !== false}
                            disabled={!basicAvailable[key]}
                            onCheckedChange={(checked) => update(key, checked === true)}
                          />
                          <span>
                            显示{label}
                            {!basicAvailable[key] && <small>本模板不展示</small>}
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="scbp-basic-visibility-help">
                      勾选后才出现在海报和视频中，取消勾选不会删除已填内容。赛程与模板核心信息保持显示。
                    </p>
                  </div>
                </details>
              </div>
              <div id="poster-section-style" hidden={editorSection !== 'style'}>
                <div className="scbp-form-section scbp-holiday-section">
                  <div className="scbp-form-section-title">
                    <span />
                    节日／假期主题
                  </div>
                  <div className="scbp-field">
                    <Label htmlFor="holiday-choice">场景氛围</Label>
                    <Select
                      value={form.holiday}
                      onValueChange={(value) => update('holiday', value)}
                    >
                      <SelectTrigger id="holiday-choice">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="日常赛事">日常赛事</SelectItem>
                        {holidayDesigns.map((design) => (
                          <SelectItem key={design.name} value={design.name}>
                            {design.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="自定义">自定义节日／假期</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.holiday === '自定义' && (
                    <div className="scbp-field scbp-custom-holiday-field">
                      <Label htmlFor="custom-holiday">节日／假期名称</Label>
                      <Input
                        id="custom-holiday"
                        value={form.customHoliday}
                        maxLength={32}
                        placeholder="例如：家乡文化节"
                        onChange={(event) => update('customHoliday', event.target.value)}
                      />
                    </div>
                  )}
                  {holidayDesign(form) ? (
                    <div className="scbp-holiday-design-card">
                      <div className="scbp-holiday-swatches" aria-label="节日主色">
                        {holidayDesign(form)!.colors.map((color) => (
                          <i key={color} style={{ background: color }} />
                        ))}
                        <span>{holidayDesign(form)!.name} · 商业赛事风格</span>
                      </div>
                      <p>
                        {showsIntensity(activeTemplate)
                          ? holidayDesign(form)!.visual
                          : '此模板仅应用节日配色，保留固定标题和真实通知／公益内容。'}
                      </p>
                      {showsIntensity(activeTemplate) && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            className="scbp-holiday-apply"
                            onClick={() => {
                              setForm((current) => applyHolidayCopy(current));
                              setCopiedTarget(null);
                            }}
                          >
                            一键套用节日文案
                          </Button>
                          <small>
                            替换赛事名称、主题和标语；下拉框会优先列出当前节日文案，也可逐项选择。
                          </small>
                        </>
                      )}
                    </div>
                  ) : (
                    <p className="scbp-holiday-help">
                      选择节日只调整视觉风格；填写自定义名称后也可一键套用文案。比赛日期由你设置。
                    </p>
                  )}
                </div>

                <div className="scbp-form-section finishing-section">
                  <div className="scbp-form-section-title">
                    <span />
                    素材设置
                  </div>
                  <div className="scbp-field-grid">
                    <div className="scbp-field">
                      <Label>参考视觉预设</Label>
                      <Select
                        value={form.visualPreset}
                        onValueChange={(value) => update('visualPreset', value)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="自动匹配参考图">自动匹配参考图</SelectItem>
                          <SelectItem value="奖品赛事·青金蓝">奖品赛事·青金蓝</SelectItem>
                          <SelectItem value="热血对决·黑金橙">热血对决·黑金橙</SelectItem>
                          <SelectItem value="青锋战报·荧光绿黑">青锋战报·荧光绿黑</SelectItem>
                          <SelectItem value="公益传递·暖金黑">公益传递·暖金黑</SelectItem>
                          <SelectItem value="公益助学·清新绿白">公益助学·清新绿白</SelectItem>
                          <SelectItem value="数据战报·蓝橙模块">数据战报·蓝橙模块</SelectItem>
                          <SelectItem value="官方变更·警示橙青">官方变更·警示橙青</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="scbp-field">
                      <Label>人物素材</Label>
                      <Select
                        value={form.materialMode}
                        onValueChange={(value) => update('materialMode', value)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="随机生成篮球球员">随机生成篮球球员</SelectItem>
                          <SelectItem value="不使用人物照片">不使用人物照片</SelectItem>
                          <SelectItem value="仅使用已提供的真实球员照片">
                            仅使用已提供的真实球员照片
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <label className="scbp-logo-check scbp-field-span-2">
                      <Checkbox
                        checked={form.useLogo}
                        onCheckedChange={(checked) => update('useLogo', checked === true)}
                      />
                      <span>
                        <strong>使用球队官方 Logo</strong>
                        <small>提示词将强调必须保留原始素材，不重绘、不变形</small>
                      </span>
                    </label>
                  </div>
                </div>

                <div className="scbp-form-section scbp-background-section">
                  <div className="scbp-form-section-title">
                    <span />
                    背景图
                  </div>
                  <label className="scbp-logo-check scbp-background-enable">
                    <Checkbox
                      aria-label="使用背景图"
                      checked={backgroundEnabled}
                      disabled={!form.backgroundImage || backgroundStatus.kind === 'loading'}
                      onCheckedChange={(checked) => update('useBackground', checked === true)}
                    />
                    <span>
                      <strong>使用上传的背景图</strong>
                      <small>上传后自动启用；取消勾选会保留图片。</small>
                    </span>
                  </label>
                  <div className="scbp-field">
                    <Label htmlFor="poster-background-file">
                      {form.backgroundImage ? '替换背景图' : '上传背景图'}
                    </Label>
                    <Input
                      id="poster-background-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={async (event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        await uploadBackground(file);
                      }}
                    />
                  </div>
                  <p className="scbp-background-help">
                    支持 JPG、PNG、WebP，最大 10MB，建议使用竖版纯背景。自动优化为
                    JPG，透明区域填充深蓝色，并随本机草稿保存。
                  </p>
                  {form.backgroundImage && (
                    <div className="scbp-background-asset">
                      <img
                        src={form.backgroundImage}
                        alt="已选背景图缩略图"
                        onError={invalidBackground}
                      />
                      <div>
                        <strong>{form.backgroundName || '已上传背景图'}</strong>
                        <span>{backgroundEnabled ? '正在使用' : '已保留，未启用'}</span>
                        <a href={form.backgroundImage} download="poster-background.jpg">
                          下载背景图
                        </a>
                      </div>
                    </div>
                  )}
                  {(form.backgroundImage || backgroundStatus.kind === 'loading') && (
                    <Button type="button" variant="outline" onClick={removeBackground}>
                      移除背景图
                    </Button>
                  )}
                  {backgroundStatus.message && (
                    <p
                      className={`scbp-background-feedback${backgroundStatus.kind === 'error' ? ' scbp-is-error' : ''}`}
                      role={backgroundStatus.kind === 'error' ? 'alert' : 'status'}
                    >
                      {backgroundStatus.message}
                    </p>
                  )}
                  {backgroundEnabled && (
                    <p className="scbp-background-handoff">
                      复制提示词后，请同时附上“下载背景图”保存的图片。图片不会随文字自动复制或发送给生成工具。
                    </p>
                  )}
                </div>
              </div>
              <div id="poster-section-output" hidden={editorSection !== 'output'}>
                <div className="scbp-output-state" role="status">
                  {promptSource === currentPromptSource
                    ? '提示词已按当前内容更新'
                    : '提示词待更新；复制时会使用当前内容'}
                </div>
                {copyFailure && (
                  <div className="scbp-copy-recovery scbp-state-error" role="alert">
                    <strong>未能复制，请选取下面的文本手动复制</strong>
                    <Textarea
                      aria-label="手动复制提示词"
                      readOnly
                      value={copyFailure}
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <button type="button" onClick={() => setCopyFailure(null)}>
                      关闭提示
                    </button>
                  </div>
                )}
                <div className="scbp-output-copy-actions">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={Boolean(promptError)}
                    onClick={() => copyPrompt('poster')}
                  >
                    {copiedTarget === 'poster' ? '图片已复制 ✓' : '复制图片提示词'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={Boolean(promptError)}
                    onClick={() => copyPrompt('video')}
                  >
                    {copiedTarget === 'video' ? '视频已复制 ✓' : '复制视频提示词'}
                  </Button>
                </div>
                <div className="scbp-prompt-results">
                  <div className="scbp-prompt-results-heading">
                    <div>
                      <span>03</span>
                      <div>
                        <p>输出内容</p>
                        <h3>提示词与 AI 成图</h3>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(promptError)}
                      onClick={() => copyPrompt('all')}
                      className="scbp-copy-button scbp-copy-all-button"
                    >
                      {copiedTarget === 'all' ? '两套已复制 ✓' : '复制全部'}
                    </Button>
                  </div>

                  <PosterImageGenerator
                    prepareRequests={preparePosterImages}
                    count={imagePosterCount}
                    disabledReason={promptError}
                  />

                  <article className="scbp-prompt-result prompt-result-poster">
                    <div className="scbp-prompt-heading">
                      <div>
                        <span className="scbp-prompt-kind-badge image-badge">IMAGE</span>
                        <div>
                          <p>供图片模型使用</p>
                          <h3>图片海报提示词</h3>
                        </div>
                      </div>
                    </div>
                    <Textarea
                      value={generatedPosterPrompt}
                      readOnly
                      aria-label="生成的图片海报提示词"
                    />
                  </article>

                  <article className="scbp-prompt-result scbp-prompt-result-video">
                    <div className="scbp-prompt-heading">
                      <div>
                        <span className="scbp-prompt-kind-badge scbp-video-badge">VIDEO</span>
                        <div>
                          <p>只输出文本，不生成视频</p>
                          <h3>Remotion 视频提示词</h3>
                        </div>
                      </div>
                    </div>
                    <Textarea
                      value={generatedVideoPrompt}
                      readOnly
                      aria-label="生成的 Remotion 视频提示词"
                    />
                  </article>
                </div>
              </div>
              {promptError && (
                <p className="scbp-editor-error" role="alert">
                  {promptError}
                </p>
              )}
              <div
                className={
                  narrowViewport && editorSection !== 'output' && !mobileReview
                    ? 'scbp-editor-actions scbp-mobile-dock'
                    : 'scbp-editor-actions'
                }
              >
                <Button type="button" onClick={generate} disabled={Boolean(promptError)}>
                  生成提示词
                </Button>
                {narrowViewport && editorSection !== 'output' && !mobileReview && (
                  <Button
                    type="button"
                    variant="outline"
                    className="scbp-dock-output"
                    onClick={() => {
                      setEditorSection('output');
                      setMobileReview(false);
                    }}
                  >
                    输出
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="scbp-mobile-review"
                  onClick={review}
                >
                  核对预览
                </Button>
              </div>
            </section>
            {previewExpanded ? (
              <DialogPrimitive.Root open onOpenChange={setPreviewExpanded}>
                <DialogPrimitive.Portal container={portalContainer}>
                  <DialogPrimitive.Overlay className="scbp-preview-overlay" />
                  <DialogPrimitive.Content
                    className="scbp-preview-dialog"
                    aria-label="放大结构预览"
                    aria-describedby={undefined}
                    onCloseAutoFocus={(event) => {
                      event.preventDefault();
                      scheduleUI(() => expandButton.current?.focus());
                    }}
                  >
                    <DialogPrimitive.Title className="scbp-editor-visually-hidden">
                      放大结构预览
                    </DialogPrimitive.Title>
                    {preview}
                  </DialogPrimitive.Content>
                </DialogPrimitive.Portal>
              </DialogPrimitive.Root>
            ) : (
              preview
            )}
          </div>
        </fieldset>
        <div className="scbp-review-actions">
          <Button
            type="button"
            onClick={() => {
              setEditorSection('output');
              setMobileReview(false);
            }}
          >
            查看提示词与AI成图
          </Button>
        </div>
      </main>
    </div>
  );
}
