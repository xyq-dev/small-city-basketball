// Offline PM03 design, fixture amounts in fen. No persistence or requests.
const $ = (id) => document.getElementById(id);
const icons = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  plus: 'M5 12h14M12 5v14',
  x: 'M6 6l12 12M6 18L18 6',
  check: 'M4 12l5 5L20 6',
  date: 'M7 3v5M17 3v5M3 10h18M8 15h3M3 7q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2Z',
  clock: 'M12 7v5l4 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  money: 'M8 7l4 4 4-4M12 11v6M9 12h6M9 15h6M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  ball: 'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M2 12h20M12 2v20M5 5q7 7 0 14M19 5q-7 7 0 14',
  info: 'M12 11v5M12 8h.01M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
};
function icon(key, size = 17) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[key]}"/></svg>`;
}
$('logo').innerHTML = icon('ball', 29);
const money = (n) => '¥' + (n / 100).toFixed(2);
function fen(str, min = 0) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(str)) return null;
  const [a, b = ''] = str.split('.');
  const n = Number(a) * 100 + Number(b.padEnd(2, '0'));
  return n >= min && n <= 10000000 ? n : null;
}
const days = ['12月27日', '12月29日', '12月31日'];
const playerData = [
  ['林星远', '得分后卫', 183, 30000, 18.6, 12, 2, '#153f71'],
  ['陈泽宇', '中锋', 196, 25000, 14.2, 9, 5, '#0b756d'],
  ['许向阳', '小前锋', 188, 28000, 16.8, 15, 3, '#c65821'],
  ['梁子谦', '控球后卫', 176, 20000, 9.3, 8, 1, '#4d5885'],
  ['郑明浩', '大前锋', 191, 26000, null, 0, 4, '#774761'],
  ['吴宇川', '中锋', 198, 35000, 17.3, 6, 5, '#46657a'],
];
const invites = [
  ['石鼓镇黄坡队', '12月27日', '石鼓文化体育中心', 28000],
  ['金塘飞鹰队', '12月29日', '金塘镇篮球场', 30000],
];
const positions = ['', 'PG', 'SG', 'SF', 'PF', 'C'];
const initial = [0, 1];
let picked = new Set(initial),
  mode = 0,
  responses = ['', ''],
  date = 0,
  reviewed = false,
  filter = 0,
  timer;
const frames = ['desk', 'price', 'market'];
function show(n) {
  frames.forEach((id, i) => $(id).classList.toggle('active', i === n));
  document.querySelectorAll('nav button').forEach((b, i) => b.classList.toggle('active', i === n));
  if (innerWidth > 1010) {
    $(frames[n]).animate([{ outline: '3px solid #e65b22' }, { outline: '3px solid transparent' }], {
      duration: 800,
    });
    $(frames[n]).scrollIntoView({ block: 'nearest' });
  }
}
function bar(title, back) {
  return `<div class="bar"><button data-act="${back}" class="arrow" aria-label="返回">${icon('back', 23)}</button><h1>${title}</h1><span class="capsule" aria-hidden="true"><svg width="20" height="12" fill="currentColor"><circle cx="3" cy="6" r="2"/><circle cx="10" cy="6" r="2.5"/><circle cx="17" cy="6" r="2"/></svg><i></i><svg width="18" height="18"><circle cx="9" cy="9" r="7.5" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="9" cy="9" r="3" fill="currentColor"/></svg></span></div>`;
}
function jersey(n, tone) {
  return `<svg class="jersey" viewBox="0 0 58 62" aria-hidden="true">
  <path fill="${tone}" d="M8 6L20 2Q29 14 38 2L50 6Q45 20 56 25L51 34L48 33L50 58Q29 63 8 58L10 33L7 34L2 25Q13 20 8 6Z"/>
  <path fill="white" opacity=".16" d="M8 6L16 4L13 23L18 59L8 58L10 33L7 34L2 25Q13 20 8 6Z M48 33L50 58L41 59L42 45Z"/>
  <path fill="none" stroke="#fff" stroke-width="2" opacity=".78" d="M18 3Q29 20 40 3M10 6Q15 21 4 26M48 6Q43 21 54 26M9 54Q29 58 49 54"/>
  <path d="M22 16h14" stroke="#ffc083" stroke-width="2"/>
  <text x="29" y="42" text-anchor="middle" font-family="Arial" fill="white" font-size="18" font-weight="900">${positions[n]}</text></svg>`;
}
function panel(title, html) {
  $('sheet').innerHTML =
    `<div class="row"><h2 id="title">${title}</h2><button class="close" data-act="close" aria-label="关闭">${icon('x', 21)}</button></div>` +
    html;
  if (!$('sheet').open) $('sheet').showModal();
}
function note(msg) {
  clearTimeout(timer);
  $('toast').textContent = msg;
  timer = setTimeout(() => ($('toast').textContent = ''), 3400);
}
function goDesk() {
  desk();
  show(0);
}
function mine() {
  $('desk').innerHTML =
    bar('我的', 'desk') +
    `<div class="scroll">
  <div class="card"><div class="info">${jersey(2, '#153f71')}<div><h2>林一航</h2><div class="meta">微信已登录</div></div></div></div>
  <div class="card hero"><h2>球队管理</h2><div class="meta">已加入 1 支球队</div><div class="row" style="padding:20px 0"><button class="primary wide" data-act="team">创建球队</button><button class="edit wide" data-act="team">扫码入队</button></div></div>
  <button class="card entry row full" data-act="desk">${icon('ball', 24)}<div class="wide">我要接单<div class="meta">设置报价、档期和回复邀约</div></div>${icon('next')}</button>
  <button class="card entry row full" data-view="2">${icon('search', 24)}<div class="wide">球员市场<div class="meta">按位置找人、组队出价</div></div>${icon('next')}</button>
  <p class="muted">仅演示登录后的接单入口位置</p></div>`;
  show(0);
}
function invitation(i) {
  const [team, day, venue, offer] = invites[i];
  return `<article class="card invite"><div class="row"><h2>${team}</h2><span class="money">${money(offer)}</span></div>
    <div class="time">${icon('clock', 15)}${day}　19:30 – 21:30<span class="tag">自由约球</span></div>
    <div class="time">${icon('pin', 15)}${venue}</div>
    <div class="row actions"><button class="outline" data-act="counter" data-i="${i}">还价</button><button class="primary wide" data-act="agree" data-i="${i}">同意报价</button></div></article>`;
}
function desk() {
  const pending = invites.map((_, i) => i).filter((i) => !responses[i]);
  const tabs = [`待回复 ${pending.length}`, '协商中', '已接单 2'];
  const bookings = [
    ['石鼓晨光队', '12月26日', 28000],
    ['高州新星队', '12月30日', 30000],
  ];
  const content =
    mode === 0
      ? pending.map(invitation).join('')
      : mode === 1
        ? responses
            .map((r, i) =>
              r
                ? `<div class="card"><div class="row"><h2>${invites[i][0]}</h2><b>${r}</b></div><p class="meta">意向不占档，正式预约后需另行接单。</p></div>`
                : '',
            )
            .join('')
        : bookings
            .map(
              ([team, day, n]) =>
                `<div class="card"><div class="row"><h2>${team}</h2><b>${money(n)}</b></div><p class="meta">${day}　19:30 – 21:30 · 已接单</p></div>`,
            )
            .join('');
  $('desk').innerHTML =
    bar('我要接单', 'mine') +
    `<div class="scroll">
    <div class="card hero">
      <svg viewBox="0 0 220 200" class="art" aria-hidden="true" stroke="currentColor" fill="none" stroke-width="1.8"><path d="M18 26H209V198H18zM76 26v79h75V26M18 52q96 246 191 0M97 39h32M29 26v48m169-48v48"/><circle cx="113" cy="105" r="37"/><circle cx="113" cy="51" r="8"/><path d="M36 195l46-41" stroke="#ffb681" stroke-dasharray="5 5"/></svg>
      <div class="row"><h2>林一航</h2><span class="badge"><i class="dot"></i>${reviewed ? '等待审核' : '已挂牌'}</span></div>
      <div class="meta">高州　·　得分后卫　·　183 cm</div>
      <div class="row heroPrice"><div><div class="meta">${reviewed ? '原挂牌价' : '我的挂牌价'}</div><div class="value"><span>¥</span>300.00<small>/ 场</small></div></div>
      <button class="edit" data-view="1">${reviewed ? '查看报价' : '修改报价'}</button></div>
      <button class="row full avail" data-view="1">${icon('date', 18)} 可约　12月27日　18:00 – 22:00 ${icon('next')}</button>
    </div>
    <div class="amounts"><div><div class="muted">本月已接单</div><div class="value">2 <small>场</small></div></div><div><div class="muted">约定服务费</div><div class="value">¥580.00</div></div>
    <p>${icon('info', 15)} 仅统计已接单的服务费，暂未开通线上收款</p></div>
    <div class="tabs">${tabs.map((s, i) => `<button data-act="tab" data-i="${i}" class="${mode === i ? 'on' : ''}">${s}</button>`).join('')}</div>
    ${content || '<div class="card muted">这里暂时没有邀约</div>'}</div>`;
}
function totals(prices, extras = 0, label = '领队预计费用 · 市场单场') {
  const service = prices.reduce((sum, x) => sum + x, 0);
  const fee = Math.min(
    8000,
    prices.reduce((sum, x) => sum + Math.floor((x + 5) / 10), 0),
  );
  const line = (a, b, c = '') =>
    `<div class="sum ${c}"><span>${a}</span><span class="num">${money(b)}</span></div>`;
  return `<div class="card breakdown"><h2>${label}</h2>${line('出场服务费', service)}${line('平台费 · 10%（单笔最高 ¥80）', fee)}${line('交通和食宿', extras)}${line('预计合计', service + fee + extras, 'total')}</div>`;
}
function field(label, id, amount) {
  return `<label class="editline">${label}<input aria-label="${label}" inputmode="decimal" id="${id}" value="${(amount / 100).toFixed(2)}">元</label>`;
}
function pricing() {
  const times = (n) =>
    [16, 17, 18, 19, 20, 21, 22, 23]
      .map((t) => `<option ${t === n ? 'selected' : ''}>${t}:00</option>`)
      .join('');
  $('price').innerHTML =
    bar('挂牌报价', 'desk') +
    `<div class="scroll">
    <div class="card"><div class="headrow flex">${icon('money', 21)} 每场服务费</div>
      <label class="field"><strong>¥</strong><input id="fee" inputmode="decimal" aria-label="每场服务费" value="300.00"><span class="muted">元 / 场</span></label>
      ${field('交通费', 'travel', 0)}${field('食宿费', 'stay', 0)}
    </div>
    <div class="card"><div class="row"><div class="headrow flex">${icon('date', 20)} 可约档期</div><span class="muted">北京时间</span></div>
      <div class="days">${days.map((d, i) => `<button class="${i === date ? 'on' : ''}" data-act="day" data-i="${i}">${d}<small>${['周日', '周二', '周四'][i]}</small></button>`).join('')}</div>
      <div class="row"><select id="begin" aria-label="开始时间">${times(18)}</select><span class="muted">至</span><select id="end" aria-label="结束时间">${times(22)}</select></div>
    </div>
    <div id="preview"></div>
    <label class="confirm"><input type="checkbox" id="adult">本人已成年，并确认资料和报价真实</label>
    </div>
    <div class="dock"><p id="checkNote">新报价需审核，已预约订单保留原价</p><button class="primary full" data-act="submit" id="submit">提交审核</button></div>`;
  preview();
}
function preview() {
  const fee = fen($('fee').value, 1),
    travel = fen($('travel').value),
    stay = fen($('stay').value);
  const error = [fee, travel, stay].includes(null)
    ? '请核对金额，服务费须大于零，最多两位小数'
    : $('begin').value >= $('end').value
      ? '结束时间须晚于开始时间'
      : '';
  // Fixture has one window. The production editor also checks overlaps across windows.
  $('preview').innerHTML = error
    ? `<div class="card orange" role="alert">${error}</div>`
    : totals([fee], travel + stay);
  $('submit').disabled = !!error || reviewed;
}
function submit() {
  if (!$('adult').checked) {
    $('adult').focus();
    note('请先确认已成年以及报价真实');
    return;
  }
  reviewed = true;
  $('price')
    .querySelectorAll('.scroll input,.scroll select,.days button')
    .forEach((e) => (e.disabled = true));
  $('submit').textContent = '已提交 · 等待审核';
  $('submit').disabled = true;
  $('checkNote').textContent = '演示结果，未写入真实档案';
  desk();
  note('提交演示成功，已接订单仍使用原价');
}
function market() {
  $('market').innerHTML =
    bar('球员市场', 'mine') +
    `<div class="marketMenu">
    <div class="tabs"><button class="on" data-act="all">找球员</button><button data-act="games">找比赛</button><button class="extra" data-act="desk">我要接单 ${icon('next', 15)}</button></div>
    <label class="search">${icon('search', 19)}<input type="search" placeholder="搜索球员姓名" aria-label="搜索球员姓名" id="query"><button data-act="area">高州 ${icon('down', 15)}</button></label>
    <div class="chips">${positions.map((_, i) => `<button data-act="filter" data-i="${i}">${i ? i + '号位' : '全部'}</button>`).join('')}</div></div>
    <div class="scroll" id="list"></div><div class="dock" id="selection"></div>`;
  list();
}
function list() {
  $('market')
    .querySelectorAll('.chips button')
    .forEach((b, i) => b.classList.toggle('on', filter === i));
  const query = $('query').value.trim();
  $('list').innerHTML =
    playerData
      .map(([name, role, h, price, points, games, n, tone], i) => {
        if ((filter && n !== filter) || !name.includes(query)) return '';
        const on = picked.has(i);
        return `<article class="card player"><div class="row"><div class="info">${jersey(n, tone)}
      <div><div class="name">${name}</div><div class="meta">${role} · ${h} cm</div></div></div>
      <span class="per"><span class="money">${money(price)}</span><small>/ 场</small></span></div>
      <div class="row more"><span class="desc">场均 ${points === null ? '未统计' : points + ' 分'}　·　履约 ${games} 场</span>
      <button data-act="pick" data-i="${i}" aria-pressed="${on}" class="smallBtn ${on ? 'selected' : ''}">${icon(on ? 'check' : 'plus', 16)}${on ? '已选' : '选入'}</button></div></article>`;
      })
      .join('') ||
    '<div class="card muted">暂无匹配的球员<button class="full blue" data-act="all">重置筛选</button></div>';
  const count = picked.size;
  const total = Array.from(picked).reduce((v, i) => v + playerData[i][3], 0);
  $('selection').innerHTML =
    `<div class="row"><button data-act="detail" ${count ? '' : 'disabled'}><span>已选 ${count} 人　</span><span class="num">${money(total)}</span><span class="sub">服务费 · 查看含费明细 ${icon('next', 14)}</span></button>
    <button class="primary" ${count ? '' : 'disabled'} data-act="offer">${count > 1 ? '组合出价' : '单人出价'}</button></div>`;
}
function offer(editing) {
  const ids = [...picked];
  const prices = ids.map((i) => playerData[i][3]);
  panel(
    editing ? (ids.length > 1 ? '组合出价' : '单人出价') : '费用明细',
    ids
      .map((i, k) =>
        editing
          ? field(playerData[i][0], 'bid' + i, prices[k])
          : `<div class="row record">${playerData[i][0]}<b>${money(prices[k])}</b></div>`,
      )
      .join('') +
      `<div id="bidSum">${totals(prices)}</div><p class="muted">仅预估，未启用收款。意向不占档，转预约后仍需逐人接单。</p><button data-act="${editing ? 'continue' : 'offer'}" id="bidSubmit" class="full primary">${editing ? '下一步，填写场次' : '按人出价'}</button>`,
  );
  if (editing)
    $('sheet')
      .querySelectorAll('input')
      .forEach(
        (e) =>
          (e.oninput = () => {
            const values = ids.map((i) => fen($('bid' + i).value, 1));
            $('bidSubmit').disabled = values.includes(null);
            $('bidSum').innerHTML = values.includes(null)
              ? '<p class="orange">请核对服务费金额</p>'
              : totals(values);
          }),
      );
}
function respond(i, counter) {
  const [team, day, venue, price] = invites[i];
  panel(
    counter ? '向领队还价' : '确认同意报价',
    `<h2>${team}</h2><p class="muted">${day} · ${venue}</p><p>领队出价　<b class="orange">${money(price)}</b></p>
    ${counter ? field('我的还价', 'counter', 30000) : ''}<p class="muted">同意仅表示接受本次价格。领队转预约后，你还需要确认接单。</p>
    <button class="primary full" id="reply">${counter ? '发送还价' : '确认同意报价'}</button>`,
  );
  if (counter) $('counter').oninput = () => $('counter').setCustomValidity('');
  $('reply').onclick = () => {
    const n = counter ? fen($('counter').value, 1) : price;
    if (n === null) {
      $('counter').focus();
      $('counter').setCustomValidity('请核对还价金额');
      $('counter').reportValidity();
      return;
    }
    responses[i] = counter ? '已还价 ' + money(n) : '等领队转预约';
    $('sheet').close();
    mode = 1;
    desk();
    note('已更新演示状态，未发送真实邀约');
  };
}
document.addEventListener('click', (evt) => {
  const b = evt.target.closest('button');
  if (!b || b.disabled) return;
  const i = Number(b.dataset.i);
  if (b.dataset.view != null) {
    if (b.dataset.view === '0') desk();
    show(Number(b.dataset.view));
    return;
  }
  switch (b.dataset.act) {
    case 'desk':
      goDesk();
      break;
    case 'mine':
      mine();
      break;
    case 'team':
      note('球队管理沿用现有流程，本次仅预览接单');
      break;
    case 'tab':
      mode = i;
      desk();
      break;
    case 'counter':
      respond(i, true);
      break;
    case 'agree':
      respond(i, false);
      break;
    case 'close':
      $('sheet').close();
      break;
    case 'day':
      date = i;
      document
        .querySelectorAll('.days button')
        .forEach((el, j) => el.classList.toggle('on', i === j));
      break;
    case 'submit':
      submit();
      break;
    case 'pick':
      if (picked.has(i)) picked.delete(i);
      else if (picked.size === 5) return note('单场组合最多选 5 人');
      else picked.add(i);
      list();
      break;
    case 'filter':
      filter = i;
      list();
      $('list').scrollTop = 0;
      break;
    case 'all':
      filter = 0;
      $('query').value = '';
      list();
      $('list').scrollTop = 0;
      break;
    case 'detail':
      offer(false);
      break;
    case 'offer':
      offer(true);
      break;
    case 'continue':
      panel(
        '选择场次类型',
        '<p>自由约球</p><p class="muted">填写场地、日期和报到时间，不进入正式赛事名单。</p><p>赛事邀请</p><p class="muted">选择赛事、球队和场次，转预约时核验参赛资格。</p><button data-act="close" class="primary full">结束预览，不发送邀约</button>',
      );
      break;
    case 'area':
      note('演示数据仅包含高州球员');
      break;
    case 'games':
      panel(
        '找比赛',
        '<h2>石鼓镇黄坡队</h2><p>12 月 27 日 · 招募得分后卫</p><p class="muted">正式版沿用公开招募，本演示不提交报名。</p><button class="primary full" data-act="close">返回选人</button>',
      );
      break;
  }
});
$('price').addEventListener('input', preview);
$('market').addEventListener('input', list);
function reset() {
  $('sheet').close();
  mode = 0;
  responses = ['', ''];
  date = 0;
  reviewed = false;
  filter = 0;
  picked = new Set(initial);
  $('toast').textContent = '';
  desk();
  pricing();
  market();
  show(0);
}
$('reset').onclick = reset;
reset();
