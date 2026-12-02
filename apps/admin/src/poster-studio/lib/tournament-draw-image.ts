import { type DrawRound } from './tournament-draw';

export async function downloadDrawImage(round: DrawRound) {
  if (round.revealed !== round.entries.length)
    throw new Error('请先揭晓全部球队，再下载完整结果图。');
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  const rows =
    round.config.mode === 'groups'
      ? Math.ceil(round.entries.length / 2)
      : Math.ceil(round.entries.length / 2);
  canvas.height = Math.max(1420, 560 + rows * 125);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器暂不支持图片导出，可先复制文字结果。');
  ctx.fillStyle = '#123C73';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#ffffff16';
  ctx.lineWidth = 4;
  ctx.strokeRect(45, 45, 990, canvas.height - 90);
  ctx.beginPath();
  ctx.arc(540, canvas.height / 2, 200, 0, Math.PI * 2);
  ctx.stroke();
  const font = '"Microsoft YaHei", "PingFang SC", sans-serif';
  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    color = '#123C73',
    width = 950,
    weight = 700,
  ) {
    while (
      size > 20 &&
      ((ctx!.font = `${weight} ${size}px ${font}`), ctx!.measureText(value).width > width)
    )
      size--;
    ctx!.font = `${weight} ${size}px ${font}`;
    ctx!.fillStyle = color;
    ctx!.fillText(value, x, y, width);
  }
  function card(x: number, y: number, width: number, height: number) {
    ctx!.fillStyle = '#fffdf8';
    ctx!.beginPath();
    ctx!.roundRect(x, y, width, height, 18);
    ctx!.fill();
  }
  text('YUWANG CUP / 公开抽签', 70, 100, 24, '#ffb15c', 940);
  text(round.config.eventName, 70, 180, 58, '#ffffff', 940);
  text(round.config.mode === 'groups' ? '小组抽签结果' : '首轮对阵结果', 70, 245, 36, '#ffffff');
  text(
    `${round.config.teams.length} 支球队 · ${new Date(round.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })}`,
    70,
    296,
    23,
    '#bdd0e6',
    940,
    400,
  );
  text(
    round.config.seeds.length
      ? `公开种子队：${round.config.seeds.join('、')}（分入不同组）`
      : round.config.mode === 'pairs'
        ? '球队随机配对；奇数队随机产生一支轮空。'
        : '无种子队；全部球队随机分组。',
    70,
    345,
    23,
    '#ffb15c',
    940,
    400,
  );
  if (round.config.mode === 'groups') {
    for (const [index, group] of ['A', 'B'].entries()) {
      const x = 70 + index * 490;
      const entries = round.entries.filter((entry) => entry.group === group);
      card(x, 385, 450, 78);
      text(`${group}组 · ${entries.length}队`, x + 24, 436, 32);
      entries.forEach((entry, i) => {
        card(x, 480 + i * 105, 450, 88);
        text(`${i + 1}. ${entry.team}`, x + 22, 536 + i * 105, 34, '#123C73', 400);
        if (round.config.seeds.includes(entry.team)) {
          text('种子', x + 354, 500 + i * 105, 16, '#b77627', 70);
        }
      });
    }
  } else {
    const pairs = [
      ...new Set(round.entries.filter((entry) => !entry.bye).map((entry) => entry.pair!)),
    ].sort((a, b) => a - b);
    pairs.forEach((number, i) => {
      const pair = round.entries.filter((entry) => entry.pair === number);
      const y = 385 + i * 125;
      card(70, y, 940, 105);
      text(`第${number}场`, 94, y + 29, 18, '#8b9db2', 120);
      text(pair[0].team, 94, y + 76, 34, '#123C73', 385);
      text('VS', 505, y + 73, 32, '#F28C28', 75);
      text(pair[1].team, 601, y + 76, 34, '#123C73', 385);
    });
    const bye = round.entries.find((entry) => entry.bye);
    if (bye) {
      const y = 385 + pairs.length * 125;
      card(70, y, 940, 105);
      text(`随机轮空：${bye.team}`, 94, y + 67, 36, '#a76620', 890);
    }
  }
  text(`抽签编号：${round.id}`, 70, canvas.height - 120, 18, '#bdd0e6', 940, 400);
  text(
    '名单与规则锁定后抽取 · 重新抽签须说明原因并保留记录',
    70,
    canvas.height - 72,
    21,
    '#ffb15c',
    940,
    400,
  );
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('图片生成失败，请重试。'))),
      'image/png',
    ),
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${round.config.eventName.replace(/[\\/:*?"<>|]/g, '_')}-抽签结果.png`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
