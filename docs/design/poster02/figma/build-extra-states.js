const p = await figma.getNodeByIdAsync('25:539');
if (p?.type !== 'PAGE') throw Error('Missing page');
await figma.setCurrentPageAsync(p);
const paper = $fig.getVar('VariableID:25:545'),
  white = $fig.getVar('VariableID:25:546'),
  navy = $fig.getVar('VariableID:25:543'),
  muted = $fig.getVar('VariableID:25:542'),
  gap = $fig.getVar('VariableID:25:553'),
  s24 = $fig.getVar('VariableID:25:556'),
  s12 = $fig.getVar('VariableID:25:555'),
  r8 = $fig.getVar('VariableID:25:557');
const fill = (c) => [{ type: 'SOLID', color: c }];
const disabled = $fig.component(
  {
    name: 'POSTER02/Button/disabled',
    x: -1500,
    y: 3100,
    layoutMode: 'HORIZONTAL',
    height: 44,
    layoutSizingVertical: 'FIXED',
    paddingLeft: gap,
    paddingRight: gap,
    counterAxisAlignItems: 'CENTER',
    cornerRadius: r8,
    fills: fill(paper),
  },
  [
    $fig
      .text({
        characters: '当前不可用',
        textStyle: $fig.getStyle('S:195e561ced4bec2eda1718e099ad53a48522402b,'),
        fills: fill(muted),
      })
      .textProp('Label'),
  ],
);
const values = [
  ['草稿读取中', '正在读取当前身份的本机草稿，编辑暂停。', '正在读取'],
  ['尚无草稿', '填写内容后自动保存到当前设备。', '开始编辑'],
  ['暂无赛事预演', '可创建新的本机预演或导入备份。', '创建预演'],
  ['AI配置检查中', '尚未确认服务是否可用。', '正在检查'],
  ['AI配置检查失败', '不能据此判断未配置，编辑与复制仍可用。', '重新检查'],
  ['AI全部完成', '只根据真实图片响应确认完成，刷新前先下载。', '下载已完成'],
  ['按钮禁用', '说明真实业务原因，不能只以灰色表达。', '当前不可用'],
  ['焦点与键盘', '按Tab顺序移动，焦点环和返回位置明确。', '返回编辑'],
];
const chunks = [];
for (let i = 0; i < values.length; i += 3)
  chunks.push(
    $fig.autoLayout(
      { name: '加载与恢复一行', layoutMode: 'HORIZONTAL', width: 1152, itemSpacing: s12 },
      values
        .slice(i, i + 3)
        .map(([title, message, label]) =>
          $fig.autoLayout({ name: title, layoutMode: 'VERTICAL', width: 368, itemSpacing: s12 }, [
            $fig.instance('25:580', { width: 368, props: { Title: title, Message: message } }),
            $fig.instance(title.includes('中') || title === '按钮禁用' ? disabled : '25:563', {
              props: { Label: label },
            }),
          ]),
        ),
    ),
  );
const board = $fig.autoLayout(
  {
    name: 'PS12B · 加载空白与控件语义',
    x: 0,
    y: 16500,
    width: 1200,
    layoutMode: 'VERTICAL',
    paddingLeft: s24,
    paddingRight: s24,
    paddingTop: s24,
    paddingBottom: s24,
    itemSpacing: s24,
    fills: fill(paper),
  },
  [
    $fig.text({
      characters: 'POSTER02 · 加载、空白与控件语义',
      textStyle: $fig.getStyle('S:8b0d197b454d9de0bef32c183870e5f5daed6fba,'),
      fills: fill(navy),
    }),
    $fig.text({
      characters: '控件hover/pressed/focus按实现规则检查；不将静态稿当运行结果。',
      textStyle: $fig.getStyle('S:3ce8303e13f0f46d8e191dcf6ddc565af6a7d37e,'),
      fills: fill(muted),
    }),
    ...chunks,
  ],
);
await $fig.done();
return { board: board.node.id, disabledComponent: disabled.node.id };
