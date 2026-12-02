// Figma Plugin API + $fig builder. Target file and observed IDs are recorded in spec.json.
// This is editable design reconstruction, not a web runtime or a pixel-perfect capture.
await figma.setCurrentPageAsync(await figma.getNodeByIdAsync('10:553'));
if (figma.currentPage.children.some((n) => n.name === '01 场馆预约 · 1440×900'))
  return { exists: true };
const V = Object.fromEntries(
  Object.entries({
    paper: 'VariableID:10:546',
    text: 'VariableID:10:547',
    line: 'VariableID:10:548',
    action: 'VariableID:10:549',
    muted: 'VariableID:10:550',
    surface: 'VariableID:10:551',
    host: 'VariableID:10:552',
    white: 'VariableID:4:24',
    green: 'VariableID:4:27',
  }).map(([k, v]) => [k, $fig.getVar(v)]),
);
const paint = (v) => [{ type: 'SOLID', color: v }];
const T = (s, size = 14, bold = false, color = V.text, width) =>
  $fig.text({
    characters: s,
    fontName: { family: 'Noto Sans SC', style: bold ? 'Bold' : 'Regular' },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: Math.ceil(size * 1.5) },
    fills: paint(color),
    ...(width ? { width, textAutoResize: 'HEIGHT' } : { textAutoResize: 'WIDTH_AND_HEIGHT' }),
  });
const row = (name, children, extra = {}) =>
  $fig.autoLayout(
    {
      name,
      layoutMode: 'HORIZONTAL',
      itemSpacing: 16,
      fills: [],
      counterAxisAlignItems: 'CENTER',
      ...extra,
    },
    children,
  );
const col = (name, w, children, extra = {}) =>
  $fig.autoLayout(
    { name, layoutMode: 'VERTICAL', width: w, itemSpacing: 12, fills: [], ...extra },
    children,
  );
const btn = (label, primary = false, disabled = false) =>
  $fig.instance(primary ? '11:541' : '4:153', {
    height: 44,
    props: { Label: label },
    ...(disabled ? { opacity: 0.6 } : {}),
    name: label,
  });
const field = (label, value, w) =>
  $fig.instance('11:543', { width: w, props: { Label: label, Value: value } });
const panel = (name, w, children, mobile = false) =>
  col(name, w, children, {
    paddingLeft: mobile ? 16 : 24,
    paddingRight: mobile ? 16 : 24,
    paddingTop: mobile ? 16 : 24,
    paddingBottom: mobile ? 16 : 24,
    fills: paint(V.surface),
    strokes: paint(V.line),
    strokeWeight: 1,
    cornerRadius: 9,
  });
function sidebar(height = 900) {
  const nav = [
    ['工作总览', '4:41'],
    ['赛事管理', '4:49'],
    ['报名审核', '4:54'],
    ['抽签排赛', '4:66'],
    ['记分与赛果', '4:54'],
    ['排名与观赛', '4:49'],
    ['球队与球员', '4:71'],
    ['球员预约', '4:75'],
    ['球员数据授权', '4:79'],
    ['工作人员', '4:79'],
    ['直播与 OBS', '4:86'],
    ['内容与交付', '4:90'],
    ['海报制作', '4:90'],
    ['场馆预约', '4:66'],
  ];
  return col(
    'SCB / 侧栏',
    230,
    [
      row('Brand', [
        $fig.instance('4:150', { width: 42, height: 47 }),
        col(
          'Brand text',
          140,
          [T('小城市篮球', 20, true, V.white), T('让热爱，有自己的主场', 9, false, V.muted)],
          { itemSpacing: 4 },
        ),
      ]),
      panel('机构选择', 198, [T('合成场馆机构', 14, true), T('机构负责人', 12)], false),
      T('机构工作台', 10, false, V.muted),
      ...nav.map(([Label, Icon]) => $fig.instance('4:175', { props: { Label, Icon }, height: 44 })),
    ],
    {
      height,
      primaryAxisSizingMode: 'FIXED',
      counterAxisSizingMode: 'FIXED',
      paddingLeft: 16,
      paddingRight: 16,
      paddingTop: 10,
      itemSpacing: 4,
      fills: paint(V.host),
      clipsContent: true,
    },
  );
}
function header(w, mobile) {
  return row(
    'SCB / 顶栏',
    mobile
      ? [
          $fig.instance('4:105'),
          T('机构工作台', 12),
          $fig.instance('4:97', { width: 14, height: 14 }),
          T('场馆预约', 12),
          btn('退出'),
        ]
      : [
          T('机构工作台', 13),
          $fig.instance('4:97', { width: 14, height: 14 }),
          T('场馆预约', 13),
          T('合成验收管理员', 13),
          btn('个人 ID / 邀请'),
          btn('退出'),
        ],
    {
      width: w,
      height: mobile ? 58 : 70,
      primaryAxisSizingMode: 'FIXED',
      counterAxisSizingMode: 'FIXED',
      paddingLeft: mobile ? 18 : 36,
      paddingRight: mobile ? 18 : 36,
      fills: paint(V.surface),
      primaryAxisAlignItems: 'SPACE_BETWEEN',
      strokes: paint(V.line),
      strokeBottomWeight: 1,
    },
  );
}
function courtPanel(w, mobile, disabled = false) {
  const cw = w - (mobile ? 32 : 48);
  const slot = $fig.instance('11:550', {
    width: cw,
    layoutMode: mobile ? 'VERTICAL' : 'HORIZONTAL',
    props: { Title: '2099/5/10 19:00:00', Subtitle: '至 2099/5/10 21:00:00', Status: '开放配置' },
    counterAxisAlignItems: mobile ? 'MIN' : 'CENTER',
  });
  const inputs = [
    field('开放日期', 'mm/dd/yyyy', mobile ? cw : (cw - 32) / 3),
    field('开始时间', '--:--', mobile ? cw : (cw - 32) / 3),
    field('结束时间', '--:--', mobile ? cw : (cw - 32) / 3),
  ];
  return panel(
    '机构场地供给',
    w,
    [
      T('机构场地供给', 20, true),
      field('选择场地供给', '合成甲馆 · 审核通过', cw),
      T(
        '最多展示最近200项可管理供给中的场地。审核状态与是否已发布分别核对。',
        14,
        false,
        V.text,
        cw,
      ),
      T('合成甲馆', 17, true),
      T('合成机构甲场地'),
      T('审核通过 · 已发布'),
      T('查看当前服务条款'),
      T('已配置时段', 17, true),
      T(
        '“开放”仅表示时段配置未关闭，不代表没有预约或冲突；提交时会核对实际占用。',
        14,
        false,
        V.text,
        cw,
      ),
      slot,
      T('新增开放时段', 17, true),
      T(
        '自定义时段不受晚场参考限制，不改变赛事排程。供给需审核通过、已发布、经营方已确认且资格有效；保存时会再次核对。',
        14,
        false,
        V.text,
        cw,
      ),
      field('晚场参考', '自定义时段', cw),
      mobile ? col('日期与时间', cw, inputs) : row('日期与时间', inputs, { width: cw }),
      btn('保存开放时段', true, disabled),
    ],
    mobile,
  );
}
function bookings(w, mobile) {
  const cw = w - (mobile ? 32 : 48);
  return panel(
    '机构场地预约',
    w,
    [
      T('机构场地预约', 20, true),
      T('显示当前机构最近200条场地预约；仅显示当前机构的预约资料。', 14, false, V.text, cw),
      $fig.instance('11:557', {
        width: cw,
        layoutMode: mobile ? 'VERTICAL' : 'HORIZONTAL',
        props: {
          Title: '合成甲馆',
          Subtitle: '2099/5/10 19:00:00 至 2099/5/10 21:00:00',
          Status: '已确认',
        },
        counterAxisAlignItems: mobile ? 'MIN' : 'CENTER',
      }),
    ],
    mobile,
  );
}
function body(w, mobile, unknown) {
  const pad = mobile ? 18 : 36,
    cw = w - pad * 2;
  const title = col(
    '页面标题',
    cw,
    [
      T('场馆预约', mobile ? 25 : 30, true),
      T('管理当前机构的场地开放时段，核对预约与服务条款。', 12, false, V.muted, cw),
      btn('管理机构场地'),
    ],
    { itemSpacing: 8, paddingBottom: 24 },
  );
  const note = panel(
    '付款状态说明',
    cw,
    [
      T(
        '场地时段以北京时间显示。线上付款尚未开通，预约状态不表示已付款。',
        14,
        false,
        V.text,
        cw - (mobile ? 32 : 48),
      ),
    ],
    mobile,
  );
  const pending = unknown
    ? [
        panel(
          '原操作待核对',
          cw,
          [
            T('请先核对原操作', 20, true),
            T('操作结果尚未确认，请先核对原结果，勿重复建立新操作。', 14, false, V.text, cw - 32),
            T('10000000-0000-4000-8000-000000000001', 11, false, V.muted, cw - 32),
            btn('核对原结果'),
          ],
          mobile,
        ),
      ]
    : [];
  return col(
    '页面滚动内容',
    w,
    [
      title,
      note,
      ...pending,
      courtPanel(cw, mobile, unknown),
      bookings(cw, mobile),
      T('小城市篮球 · 小城市，也有大主场。', 11, false, V.muted),
    ],
    { paddingLeft: pad, paddingRight: pad, paddingTop: 30, paddingBottom: 32, itemSpacing: 20 },
  );
}
function screen(name, x, y, mobile = false, unknown = false) {
  const w = mobile ? 390 : 1440,
    h = mobile ? 844 : 900,
    rw = mobile ? w : w - 230;
  const content = col(
    '页面滚动区',
    rw,
    [
      header(rw, mobile),
      panel(
        '业务服务提示',
        rw,
        [
          T(
            '业务服务 · 数据持久保存  —  赛事资料刷新后保留。比赛与媒体操作以当前授权为准。',
            mobile ? 10 : 11,
            false,
            V.green,
            rw - 36,
          ),
        ],
        true,
      ),
      body(rw, mobile, unknown),
    ],
    {
      height: h,
      primaryAxisSizingMode: 'FIXED',
      counterAxisSizingMode: 'FIXED',
      itemSpacing: 0,
      clipsContent: true,
      overflowDirection: 'VERTICAL',
      fills: paint(V.paper),
    },
  );
  return $fig.autoLayout(
    {
      name,
      x,
      y,
      width: w,
      height: h,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizingMode: 'FIXED',
      counterAxisSizingMode: 'FIXED',
      itemSpacing: 0,
      clipsContent: true,
      fills: paint(V.paper),
    },
    mobile ? [content] : [sidebar(h), content],
  );
}
const desktop = screen('01 场馆预约 · 1440×900', 0, 100);
const mobile = screen('02 场馆预约 · 390×844', 1520, 100, true);
const unknown = screen('03 未确认操作恢复 · 390×844', 1990, 100, true, true);
const close = panel('04 关闭时段确认 · 640宽', 640, [
  T('核对关闭影响', 24, true),
  T('2099/5/10 19:00:00 至 2099/5/10 21:00:00'),
  T(
    '关闭会取消该时段的待确认和已确认预约，并可能同步取消关联约赛；已有履约或争议记录时无法自动关闭。',
    14,
    false,
    V.text,
    592,
  ),
  field('关闭原因', '临时维护安排', 592),
  row('确认影响', [
    $fig.rectangle({
      width: 20,
      height: 20,
      cornerRadius: 3,
      strokes: paint(V.line),
      fills: paint(V.surface),
    }),
    T('我已核对关联预约及约赛的取消影响', 14, false, V.text, 545),
  ]),
  row('Actions', [btn('保留时段'), btn('确认关闭时段', true, true)]),
  T('勾选影响确认后，才允许提交关闭。该稿未连接自动提交原型。', 12, false, V.muted, 592),
]);
close.set({ x: 2460, y: 100 });
const statuses = [
  ['加载', '正在读取机构场地与预约…\n不显示旧机构数据，不发送写请求。'],
  ['空白', '当前没有场地供给。请先建立机构场地，并在同城服务中完善供给与审核。\n暂无场地预约。'],
  ['错误与恢复', '读取失败显示错误；“刷新并核对”重读当前机构。\n409：资料已变化，未自动重试。'],
  [
    '无权限 / 未登录',
    '匿名转登录工作台；非ORG_OWNER/ORG_ADMIN深链显示“当前身份无法管理场馆预约”。',
  ],
  [
    '选中与禁用',
    '选择场地后重读其时段和条款。供给未审核、未发布、资格失效或有未确认命令时暂停新操作。',
  ],
  [
    '未知结果',
    '保留原commandId与原负载。刷新后先“核对原结果”；仅查无原回执后显式“使用原编号重试”。',
  ],
  [
    '日期与参考',
    '日期按Asia/Shanghai，拒绝非法日期及倒置区间。19:00/19:30只作显式120分钟参考，自定义20:15保持。',
  ],
  [
    '边界',
    'paymentStatus始终NOT_ENABLED。设计与测试中的合成场馆、日期和订单均为示例，不代表生产数据。',
  ],
];
const stateRows = [];
for (let i = 0; i < statuses.length; i += 2)
  stateRows.push(
    row(
      'State row ' + i,
      statuses
        .slice(i, i + 2)
        .map(([Title, Body]) => $fig.instance('11:547', { width: 650, props: { Title, Body } })),
      { counterAxisAlignItems: 'MIN' },
    ),
  );
const states = panel('05 状态与交互说明 · 1400宽', 1400, [
  T('场馆预约 · 状态与交互', 28, true),
  T('实施代码ab11556a；只重建已实现功能，不表示全量渔网杯迁入。', 14, false, V.muted),
  ...stateRows,
]);
states.set({ x: 0, y: 1100 });
await $fig.done();
return {
  frames: [desktop, mobile, unknown, close, states].map((n) => ({
    id: n.node.id,
    name: n.node.name,
    width: n.node.width,
    height: n.node.height,
  })),
  pageId: figma.currentPage.id,
};
