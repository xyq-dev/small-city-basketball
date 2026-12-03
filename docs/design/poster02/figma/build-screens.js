const page = await figma.getNodeByIdAsync('25:539');
if (page?.type !== 'PAGE') throw Error('Missing POSTER02 page');
await figma.setCurrentPageAsync(page);
const v = {};
for (const [k, id] of Object.entries({
  ink: 'VariableID:25:541',
  muted: 'VariableID:25:542',
  navy: 'VariableID:25:543',
  orange: 'VariableID:25:544',
  paper: 'VariableID:25:545',
  white: 'VariableID:25:546',
  line: 'VariableID:25:547',
  selected: 'VariableID:25:548',
  success: 'VariableID:25:549',
  successBg: 'VariableID:25:550',
  error: 'VariableID:25:551',
  errorBg: 'VariableID:25:552',
  gap: 'VariableID:25:553',
  s8: 'VariableID:25:554',
  s12: 'VariableID:25:555',
  s24: 'VariableID:25:556',
  r8: 'VariableID:25:557',
  r12: 'VariableID:25:558',
}))
  v[k] = $fig.getVar(id);
const fill = (c) => [{ type: 'SOLID', color: c }];
const t = (s, size = 16, col = v.ink, style = 'Regular', width) =>
  $fig.text({
    characters: s,
    fontName: { family: 'Noto Sans SC', style },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: size + 8 },
    fills: fill(col),
    ...(width ? { width, textAutoResize: 'HEIGHT' } : {}),
  });
const col = (name, w, children, opts = {}) =>
  $fig.autoLayout(
    { name, layoutMode: 'VERTICAL', width: w, itemSpacing: v.s12, ...opts },
    children,
  );
const row = (name, w, children, opts = {}) =>
  $fig.autoLayout(
    { name, layoutMode: 'HORIZONTAL', width: w, itemSpacing: v.s12, ...opts },
    children,
  );
const button = (s, kind = 'secondary') =>
  $fig.instance(kind === 'primary' ? '25:561' : kind === 'danger' ? '25:565' : '25:563', {
    props: { Label: s },
  });
const field = (a, b, w) => $fig.instance('25:567', { width: w, props: { Label: a, Value: b } });
const card = (name, w, children) =>
  col(name, w, children, {
    paddingLeft: v.s24,
    paddingRight: v.s24,
    paddingTop: v.s24,
    paddingBottom: v.s24,
    cornerRadius: v.r12,
    fills: fill(v.white),
  });
function screen(key, title, body, mobile = false, index = 0) {
  const w = mobile ? 390 : 1440;
  const inner = mobile ? 358 : 1168;
  const heading = col(
    '页面内容',
    mobile ? 390 : 1216,
    [
      t(title, 24, v.ink, 'Bold'),
      t('设计样例 · 本机宣传与预演，不修改正式赛事', 14, v.muted),
      row(
        '工具导航',
        inner,
        ['海报制作', '赛程预演', '抽签舞台'].map((s, i) =>
          t(
            s,
            16,
            key === 'PS10' || key === 'PS11'
              ? i === 2
                ? v.ink
                : v.muted
              : key === 'PS07' || key === 'PS08' || key === 'PS09'
                ? i === 1
                  ? v.ink
                  : v.muted
                : i === 0
                  ? v.ink
                  : v.muted,
            i === 0 ? 'Medium' : 'Regular',
          ),
        ),
      ),
      ...body,
    ],
    {
      paddingLeft: mobile ? v.gap : v.s24,
      paddingRight: mobile ? v.gap : v.s24,
      paddingTop: v.s24,
      paddingBottom: v.s24,
      itemSpacing: v.gap,
    },
  );
  const content = col(
    '工作区',
    mobile ? 390 : 1216,
    [$fig.instance(mobile ? '28:609' : '28:605'), heading],
    {
      height: mobile ? 844 : 900,
      layoutSizingVertical: 'FIXED',
      fills: fill(v.paper),
      itemSpacing: 0,
    },
  );
  const n = $fig.autoLayout(
    {
      name: key + ' · ' + title + (mobile ? ' / 手机H5' : ' / 桌面'),
      x: mobile ? 1504 : 0,
      y: 1100 + index * 1100,
      width: w,
      height: mobile ? 844 : 900,
      layoutMode: 'HORIZONTAL',
      layoutSizingVertical: 'FIXED',
      itemSpacing: 0,
      clipsContent: true,
      fills: fill(v.paper),
    },
    mobile ? [content] : [$fig.instance('28:592'), content],
  );
  return n;
}
const created = [];
const templates = [
  '单场预告',
  '公益赛预告',
  '有奖赛事',
  '双场／多场',
  '阵容名单',
  '临赛提醒',
  '实时赛况',
  '终场战报',
  '比分公益战报',
  '公益助学',
  '爱心赞助',
  '比赛变更',
];
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168;
  const list = templates.map((s, i) =>
    $fig.instance('25:573', {
      width: mobile ? 310 : 340,
      props: {
        Title: String(i + 1).padStart(2, '0') + ' ' + s,
        Caption:
          i === 0
            ? '已选 · 赛前宣传'
            : i < 6
              ? '赛前宣传'
              : i < 9
                ? '比分战报'
                : i < 11
                  ? '公益赞助'
                  : '赛事通知',
      },
      ...(i === 0 ? { fills: fill(v.selected) } : {}),
    }),
  );
  const rows = [];
  if (mobile) rows.push(...list);
  else
    for (let i = 0; i < list.length; i += 3) rows.push(row('模板一行', 1120, list.slice(i, i + 3)));
  created.push(
    screen(
      'PS02',
      '更换模板',
      [
        card('12类模板选择', w, [
          t('选择海报用途', 18, v.ink, 'Medium'),
          t(
            '赛前宣传 / 比分战报 / 公益赞助 / 赛事通知',
            14,
            v.muted,
            mobile ? 'Regular' : 'Medium',
            mobile ? 310 : 1050,
          ),
          ...rows,
          button('保留当前模板'),
        ]),
      ],
      mobile,
      0,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168;
  const fw = mobile ? 310 : 520;
  created.push(
    screen(
      'PS03',
      '样式与素材',
      [
        card('风格与背景', w, [
          t('视觉样式', 18, v.ink, 'Medium'),
          field('视觉预设', '热血对决', fw),
          field('节日氛围', '日常赛事', fw),
          field('自定义节日', '未设置', fw),
          t('背景素材', 18, v.ink, 'Medium'),
          t('未选择背景 · 复制提示词不会携带图片', 14, v.muted, mobile ? 'Regular' : 'Medium', fw),
          row('背景操作', fw, [button('上传背景'), button('使用预设背景')]),
          t('上传后：优化 / 启用 / 移除 / 下载', 14, v.muted),
          button('返回内容'),
        ]),
      ],
      mobile,
      1,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168;
  const fw = mobile ? 310 : 1080;
  created.push(
    screen(
      'PS05',
      '提示词输出',
      [
        card('图片与视频文本', w, [
          t('按当前内容生成', 18, v.ink, 'Medium'),
          t('修改表单后，复制会重新构建当前提示词。', 14, v.muted, 'Regular', fw),
          row('输出类型', fw, [button('图片提示词'), button('视频提示词')]),
          col(
            '图片文本示例',
            fw,
            [
              t('生成竖版篮球海报。赛事：青锋杯篮球赛。', 16, v.ink, 'Regular', fw - 32),
              t('2026-12-20 周日19:30；石鼓青锋对沙田青年。', 16, v.ink, 'Regular', fw - 32),
              t('球服色与球队对应；赛前不预设胜负。', 16, v.ink, 'Regular', fw - 32),
            ],
            {
              paddingLeft: v.gap,
              paddingRight: v.gap,
              paddingTop: v.gap,
              paddingBottom: v.gap,
              cornerRadius: v.r8,
              fills: fill(v.paper),
            },
          ),
          row('复制操作', fw, [button('复制图片提示词', 'primary'), button('复制全部')]),
          t('视频输出仅为Remotion提示词，不是MP4。', 14, v.muted, 'Regular', fw),
          button('AI成图设置'),
        ]),
      ],
      mobile,
      2,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168;
  const fw = mobile ? 310 : 760;
  created.push(
    screen(
      'PS06',
      'AI成图',
      [
        card('生成前确认', w, [
          t('平台管理员专用', 18, v.ink, 'Medium'),
          t('服务配置已核对（状态样例）', 14, v.success),
          field('输出尺寸', '1152×2048 PNG', fw),
          field('画质', 'medium', fw),
          field('本次数量', '2张 · 按当前快照顺序生成', fw),
          t('每张请求可能计费。超时结果未知，不自动重试。', 16, v.ink, 'Regular', fw),
          row('确认操作', fw, [button('开始生成2张', 'primary'), button('返回编辑')]),
          t('已完成图片只保存在本页内存，刷新前请下载。', 14, v.muted, 'Regular', fw),
        ]),
      ],
      mobile,
      3,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 520;
  created.push(
    screen(
      'PS07',
      '赛事设置与分组',
      [
        card('本机预演设置', w, [
          t('赛程预演', 18, v.ink, 'Medium'),
          field('赛事名称', '青锋杯 · 示例预演', fw),
          field('赛制', '分组循环 + 淘汰', fw),
          field('队伍数量', '8队', fw),
          field('开始日期', '2026-12-20', fw),
          row('分组入口', fw, [button('球队与分组'), button('抽签准备')]),
          t('种子、拖动、点选交换和顺序按钮均保留。', 14, v.muted, 'Regular', fw),
          button('生成预演赛程', 'primary'),
        ]),
      ],
      mobile,
      4,
    ),
  );
}
const mobileMatch = $fig.component(
  {
    name: 'POSTER02/MobileMatchCard',
    x: -1500,
    y: 2500,
    width: 310,
    layoutMode: 'VERTICAL',
    paddingLeft: v.gap,
    paddingRight: v.gap,
    paddingTop: v.s12,
    paddingBottom: v.s12,
    itemSpacing: v.s8,
    cornerRadius: v.r8,
    fills: fill(v.white),
    strokes: fill(v.line),
    strokeWeight: 1,
  },
  [
    t('12月20日 19:30', 14, v.muted).textProp('Time'),
    t('甲队 VS 乙队', 16, v.ink, 'Medium').textProp('Match'),
    t('未开赛 · 编辑时间 / 比分', 14, v.muted).textProp('Status'),
  ],
);
await $fig.done();
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 1120;
  const values = [
    ['12月20日 19:30', '石鼓青锋 VS 沙田青年'],
    ['12月21日 19:30', '合成甲队 VS 合成乙队'],
    ['12月22日 20:15', '合成丙队 VS 合成丁队'],
  ];
  created.push(
    screen(
      'PS08',
      '赛程与比分',
      [
        card('预演比赛列表', w, [
          row('赛程视图', fw, [button('赛程与比分'), button('排名与晋级')]),
          t('按日期查看 · 示例赛程', 14, v.muted),
          ...values.map((a) =>
            $fig.instance(mobile ? mobileMatch : '25:576', {
              width: fw,
              props: { Time: a[0], Match: a[1], Status: '未开赛 · 编辑' },
            }),
          ),
          row('排时操作', fw, [button('隔日安排'), button('随机时段')]),
          t('重新生成清比分前确认；改期有连带影响与撤销。', 14, v.muted, 'Regular', fw),
          button('导出与备份'),
        ]),
      ],
      mobile,
      5,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168;
  created.push(
    screen(
      'PS09',
      '导出与备份',
      [
        card('当前本机预演', w, [
          t('选择导出格式', 18, v.ink, 'Medium'),
          ...['复制赛程文字', '下载赛程CSV', '打印 / 另存PDF', '导出JSON备份', '导入JSON备份'].map(
            (s) => button(s),
          ),
          t(
            '导入成功前核验备份；替换当前预演必须确认。失败不覆盖原数据。',
            16,
            v.muted,
            'Regular',
            mobile ? 310 : 900,
          ),
          button('返回赛程'),
        ]),
      ],
      mobile,
      6,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 358 : 1168,
    fw = mobile ? 310 : 1120;
  created.push(
    screen(
      'PS10',
      '抽签准备',
      [
        card('核对名单与种子', w, [
          t('8队 · 种子设置', 18, v.ink, 'Medium'),
          ...[
            '石鼓青锋 · 种子',
            '沙田青年 · 种子',
            '合成甲队 / 合成乙队',
            '合成丙队 / 合成丁队',
            '合成戊队 / 合成己队',
          ].map((s) => t(s, 16)),
          t('确认锁定后开始揭晓。修改名单或种子须先归档重置。', 14, v.muted, 'Regular', fw),
          row('准备操作', fw, [button('确认并锁定名单', 'primary'), button('查看历史')]),
        ]),
      ],
      mobile,
      7,
    ),
  );
}
for (const mobile of [false, true]) {
  const w = mobile ? 390 : 1440;
  const reveal = col(
    'PS11 · 抽签揭晓' + (mobile ? ' / 手机H5' : ' / 大屏'),
    w,
    [
      row('舞台操作', w - 48, [button('返回准备'), button('大屏显示')]),
      t('青锋杯 · 抽签舞台', mobile ? 24 : 40, v.white, 'Bold'),
      t('已揭晓3 / 8队', 18, v.white),
      ...['A组 · 石鼓青锋', 'B组 · 沙田青年', 'A组 · 合成甲队'].map((s) =>
        col('已揭晓', mobile ? 342 : 900, [t(s, mobile ? 24 : 32, v.white, 'Bold')], {
          paddingLeft: v.s24,
          paddingRight: v.s24,
          paddingTop: v.gap,
          paddingBottom: v.gap,
          cornerRadius: v.r12,
          strokes: fill(v.white),
          strokeWeight: 1,
        }),
      ),
      t('其余队伍尚未揭晓', 16, v.white),
      row('揭晓动作', w - 48, [button('揭晓下一队'), button('一键揭晓')]),
      t(
        '完整揭晓后可导出PNG/JSON；重抽须填写原因并归档。',
        14,
        v.white,
        'Regular',
        mobile ? 342 : 1100,
      ),
    ],
    {
      x: mobile ? 1504 : 0,
      y: 1100 + 8 * 1100,
      height: mobile ? 844 : 900,
      layoutSizingVertical: 'FIXED',
      paddingLeft: v.s24,
      paddingRight: v.s24,
      paddingTop: v.s24,
      paddingBottom: v.s24,
      itemSpacing: v.s24,
      clipsContent: true,
      fills: fill(v.navy),
    },
  );
  created.push(reveal);
}
$fig
  .query('TEXT', $fig.get('25:580'))
  .set({ layoutSizingHorizontal: 'FILL', textAutoResize: 'HEIGHT' });
const states = [
  ['草稿读取失败', '暂停写入，保护原记录。', '重试读取'],
  ['保存失败', '输入保留，尚未存到本设备。', '重试保存'],
  ['字段需修改', '定位错误字段，保留其余输入。', '返回字段'],
  ['复制失败', '原文本保留，可手动全选复制。', '选择文本'],
  ['背景处理失败', '不将未完成素材加入快照。', '重新选择'],
  ['AI未配置', '本地编辑与复制仍可用。', '重新检查'],
  ['AI无权限', '仅平台管理员可在本站成图。', '复制提示词'],
  ['AI运行中', '第2/3张 · 已完成结果保留。', '查看已完成'],
  ['AI结果未知', '不自动重试，可能已计费。', '手动决定后续'],
  ['版本/导入错误', '不替换原预演，不伪报成功。', '返回检查'],
  ['未登录/须改密', '沿既有门禁，清旧身份状态。', '前往登录'],
  ['权限已撤回', '隐藏旧数据，重新核验会话。', '返回工作台'],
];
const grid = [];
for (let i = 0; i < states.length; i += 3) {
  grid.push(
    row(
      '状态一行',
      1152,
      states
        .slice(i, i + 3)
        .map((s) =>
          col('恢复动作', 368, [
            $fig.instance('25:580', { width: 368, props: { Title: s[0], Message: s[1] } }),
            button(s[2]),
          ]),
        ),
    ),
  );
}
created.push(
  col(
    'PS12 · 共享状态与恢复动作',
    1200,
    [
      t('POSTER02 · 状态组件规格', 28, v.ink, 'Bold'),
      t('状态示例，不代表真实请求或生产结果。', 16, v.muted),
      ...grid,
    ],
    {
      x: 0,
      y: 1100 + 9 * 1100,
      paddingLeft: v.s24,
      paddingRight: v.s24,
      paddingTop: v.s24,
      paddingBottom: v.s24,
      itemSpacing: v.s24,
      fills: fill(v.paper),
    },
  ),
);
await $fig.done();
return {
  screens: created.map((n) => ({
    id: n.node.id,
    name: n.node.name,
    width: n.node.width,
    height: n.node.height,
  })),
  mobileMatchComponent: mobileMatch.node.id,
};
