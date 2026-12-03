// AUTH01 v1 targeted refinements. Run after build-figma.js.
const page = await figma.getNodeByIdAsync('18:568');
if (!page || page.type !== 'PAGE') return { missing: true };
await figma.setCurrentPageAsync(page);
const trophy = page.query('COMPONENT[name="AUTH01/Icon/Trophy"]').first();
if (!trophy || trophy.type !== 'COMPONENT') return { missingTrophy: true };
$fig
  .get('18:597')
  .set({ height: 32, layoutSizingVertical: 'FIXED', layoutSizingHorizontal: 'HUG' });
const tok = $fig.getVarCollection('AUTH01 / Runtime CSS');
const vars = await figma.variables.getLocalVariablesAsync();
const green = tok.colorVar({
  name: 'color/successText',
  values: { Default: '#315d46' },
  scopes: ['TEXT_FILL'],
});
const greenBg = tok.colorVar({
  name: 'color/successBg',
  values: { Default: '#edf7f0' },
  scopes: ['FRAME_FILL'],
});
const greenLine = tok.colorVar({
  name: 'color/successLine',
  values: { Default: '#d7e9dc' },
  scopes: ['STROKE_COLOR'],
});
const C = {
  host: $fig.getVar(vars.find((v) => v.name === 'color/host').id),
  muted: $fig.getVar(vars.find((v) => v.name === 'color/muted').id),
  label: $fig.getVar(vars.find((v) => v.name === 'color/label').id),
  inputLine: $fig.getVar(vars.find((v) => v.name === 'color/inputLine').id),
  introMuted: $fig.getVar(vars.find((v) => v.name === 'color/introMuted').id),
  introKicker: $fig.getVar(vars.find((v) => v.name === 'color/introKicker').id),
  paper: $fig.getVar('VariableID:10:546'),
  white: $fig.getVar('VariableID:10:551'),
  text: $fig.getVar('VariableID:10:547'),
};
const p = (c) => [{ type: 'SOLID', color: c }];
const t = (s, size = 14, c = C.text, bold = false, o = {}) =>
  $fig.text({
    characters: s,
    name: s,
    fontName: { family: 'Noto Sans SC', style: bold ? 'Bold' : 'Regular' },
    fontSize: size,
    lineHeight: { unit: 'PIXELS', value: Math.round(size * 1.5) },
    fills: p(c),
    ...o,
  });
const col = (name, children, o = {}) =>
  $fig.autoLayout({ name, layoutMode: 'VERTICAL', itemSpacing: 0, fills: [], ...o }, children);
const gap = (h) => $fig.frame({ name: 'Space ' + h, width: 1, height: h, fills: [] });
for (const [id, mobile] of [
  ['18:1043', false],
  ['18:1084', true],
]) {
  const screen = await figma.getNodeByIdAsync(id);
  if (!screen || screen.type !== 'FRAME' || screen.parent?.id !== page.id) continue;
  for (const child of screen.children) $fig.get(child.id).remove();
  const brand = $fig.autoLayout(
    {
      name: 'Brand',
      layoutMode: 'HORIZONTAL',
      itemSpacing: 12,
      counterAxisAlignItems: 'CENTER',
      fills: [],
    },
    [
      $fig.instance(trophy.id, { width: 28, height: 28 }),
      t('小城市篮球', mobile ? 21 : 24, C.white, true),
    ],
  );
  const story = col(
    'Login story',
    [
      t('YOUR NEXT HOME COURT', 12, C.introKicker),
      gap(mobile ? 12 : 18),
      t(
        mobile ? '小城市，也有大主场。' : '小城市，\n也有大主场。',
        mobile ? 31 : 50,
        C.white,
        true,
        {
          layoutSizingHorizontal: 'FILL',
          textAutoResize: 'HEIGHT',
          lineHeight: { unit: 'PIXELS', value: mobile ? 44 : 75 },
        },
      ),
      gap(mobile ? 12 : 18),
      t('从创建一届赛事开始，\n把热爱一步步办成好比赛。', mobile ? 13 : 16, C.introMuted, false, {
        layoutSizingHorizontal: 'FILL',
        lineHeight: { unit: 'PIXELS', value: mobile ? 25 : 30 },
      }),
      gap(18),
      col(
        'Password changed success notice',
        [
          t('新密码已设置，所有旧会话已退出，请使用新密码重新登录。', 14, green, false, {
            layoutSizingHorizontal: 'FILL',
            textAutoResize: 'HEIGHT',
            lineHeight: { unit: 'PIXELS', value: 25 },
          }),
        ],
        {
          layoutSizingHorizontal: 'FILL',
          paddingTop: 14,
          paddingBottom: 14,
          paddingLeft: 14,
          paddingRight: 14,
          cornerRadius: 7,
          fills: p(greenBg),
          strokes: p(greenLine),
          strokeWeight: 1,
        },
      ),
    ],
    { layoutSizingHorizontal: 'FILL' },
  );
  const intro = col(
    'Login brand panel',
    mobile
      ? [brand, gap(22), story]
      : [brand, story, t('机构赛事工作台 · 业务服务', 12, C.introKicker)],
    {
      width: mobile ? 390 : 648,
      height: mobile ? 343 : 900,
      layoutSizingHorizontal: 'FIXED',
      layoutSizingVertical: 'FIXED',
      paddingTop: mobile ? 28 : 48,
      paddingBottom: mobile ? 30 : 48,
      paddingLeft: mobile ? 30 : 78,
      paddingRight: mobile ? 30 : 78,
      primaryAxisAlignItems: mobile ? 'MIN' : 'SPACE_BETWEEN',
      fills: p(C.host),
    },
  );
  const input = (label) =>
    col(
      label,
      [
        t(label, 14, C.label),
        gap(9),
        $fig.frame({
          name: 'Empty input',
          height: 46,
          layoutSizingHorizontal: 'FILL',
          cornerRadius: 6,
          fills: p(C.white),
          strokes: p(C.inputLine),
          strokeWeight: 1,
        }),
      ],
      { layoutSizingHorizontal: 'FILL' },
    );
  const card = col(
    'Existing AuthForm / login',
    [
      col('Connection badge', [t('机构工作台 · 资料持久保存', 12, green)], {
        paddingLeft: 10,
        paddingRight: 10,
        paddingTop: 6,
        paddingBottom: 6,
        cornerRadius: 5,
        fills: p(greenBg),
      }),
      gap(24),
      t('欢迎回到你的主场', mobile ? 25 : 28, C.host, true, { layoutSizingHorizontal: 'FILL' }),
      gap(8),
      t('使用邮箱与密码登录机构或球队工作台。', 14, C.muted, false, {
        layoutSizingHorizontal: 'FILL',
        textAutoResize: 'HEIGHT',
      }),
      gap(25),
      input('邮箱或用户名'),
      gap(16),
      input('密码'),
      gap(25),
      $fig.instance('11:541', {
        name: 'Primary submit',
        props: { Label: '登录工作台' },
        height: 46,
        layoutSizingHorizontal: 'FILL',
      }),
      gap(20),
      t('本站暂未开放自助注册。已有账号可继续登录。', 12, C.muted, false, {
        layoutSizingHorizontal: 'FILL',
        textAutoResize: 'HEIGHT',
      }),
      gap(20),
      $fig.rectangle({
        name: 'Divider',
        height: 1,
        layoutSizingHorizontal: 'FILL',
        fills: p(C.inputLine),
      }),
      gap(20),
      t(
        '个人账号仅通过绑定本人 ID 的邀请获取球队权限。本站尚无邮件投递或邮箱验证。',
        12,
        C.muted,
        false,
        {
          layoutSizingHorizontal: 'FILL',
          textAutoResize: 'HEIGHT',
          lineHeight: { unit: 'PIXELS', value: 22 },
        },
      ),
    ],
    { width: mobile ? 344 : 420, layoutSizingHorizontal: 'FIXED' },
  );
  const main = col('Login main', [card], {
    width: mobile ? 390 : 792,
    height: mobile ? 600 : 900,
    layoutSizingHorizontal: 'FIXED',
    layoutSizingVertical: 'FIXED',
    paddingTop: mobile ? 32 : 48,
    paddingBottom: mobile ? 40 : 48,
    paddingLeft: mobile ? 23 : 30,
    paddingRight: mobile ? 23 : 30,
    primaryAxisAlignItems: mobile ? 'MIN' : 'CENTER',
    counterAxisAlignItems: 'CENTER',
    fills: p(C.paper),
  });
  $fig.get(screen.id).append(intro, main);
}
await $fig.done();
$fig
  .query('INSTANCE[name="Primary submit"] TEXT', page)
  .set({ fontSize: 14, lineHeight: { unit: 'PIXELS', value: 21 } });
await $fig.done();
return { refined: ['18:597', '18:1043', '18:1084'] };
