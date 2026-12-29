// Portable match list. A page stays below 4096px even on low-memory phones.
const perPage = 32;
function paint(canvas, title, games, page, total) {
  canvas.width = 900;
  canvas.height = 218 + games.length * 118;
  const ctx = canvas.getContext('2d');
  function text(value, x, y, width, size, color) {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.fillText(value, x, y, width);
  }
  ctx.fillStyle = '#112e4a';
  ctx.fillRect(0, 0, 900, canvas.height);
  text(title, 32, 62, 835, 38, '#fff');
  text('公开赛程  /  北京时间', 32, 115, 600, 26, '#ffd0aa');
  text(page + 1 + ' / ' + total, 765, 115, 106, 26, '#fff');
  games.forEach((g, index) => {
    const y = 148 + index * 118;
    ctx.fillStyle = index % 2 ? '#eff5fc' : '#fff';
    ctx.fillRect(0, y, 900, 118);
    text(g.date + '   ' + g.time, 32, y + 46, 294, 30, '#13456c');
    text(g.home.name + '   ' + g.scoreText + '   ' + g.away.name, 346, y + 46, 524, 32, '#102b46');
    text(
      [g.stage, g.group, g.court, g.status].filter(Boolean).join('  ·  '),
      32,
      y + 94,
      836,
      26,
      '#486079',
    );
  });
  text('小城市篮球    请以小程序最新赛程为准', 32, canvas.height - 25, 832, 24, '#fff');
}
async function save(page, title, rows, active) {
  const node = await new Promise((resolve, reject) => {
    wx.nextTick(() =>
      wx
        .createSelectorQuery()
        .in(page)
        .select('#fixturePoster')
        .fields({ node: true })
        .exec((res) => {
          if (res?.[0]?.node) resolve(res[0].node);
          else reject(Error('未能生成海报'));
        }),
    );
  });
  const total = Math.ceil(rows.length / perPage);
  for (let i = 0; i < total; i++) {
    if (!active()) throw Error('已退出');
    paint(node, title, rows.slice(i * perPage, (i + 1) * perPage), i, total);
    const file = await new Promise((resolve, reject) =>
      wx.canvasToTempFilePath({ canvas: node, success: resolve, fail: reject }, page),
    );
    if (!active()) throw Error('已退出');
    await new Promise((resolve, reject) =>
      wx.saveImageToPhotosAlbum({ filePath: file.tempFilePath, success: resolve, fail: reject }),
    );
  }
  return total;
}
module.exports = { save, paint };
