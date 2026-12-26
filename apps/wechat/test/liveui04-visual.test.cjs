const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { eventCaption } = require('../pages/watch/live-board');
const { buildPreview } = require('./helpers/native-preview.cjs');
const root = path.resolve(__dirname, '..');

test('LIVEUI04 cup captions retain the full selector value and avoid ambiguous editions', () => {
  const name = '石鼓镇第三届渔网杯篮球赛（模拟）';
  const items = [{ name }, { name: '城东邀请赛' }];
  assert.equal(eventCaption(name, items), '石鼓镇渔网杯');
  assert.equal(items[0].name, name);
  const division = '城东第三届迎春杯篮球赛（女子组）';
  assert.equal(eventCaption(division, items), division);
  assert.equal(eventCaption(items[1].name, items), '城东邀请赛');
  assert.equal(eventCaption(undefined, []), '');
  assert.equal(eventCaption(name, [...items, { name: '石鼓镇第二届渔网杯篮球赛' }]), name);
  const preview = buildPreview({
    root,
    route: 'pages/watch/index',
    data: {
      liveOnly: true,
      dir: { items },
      liveBoard: { loaded: true, eventName: name, eventCaption: eventCaption(name, items) },
    },
  });
  assert.match(preview.phone, /aria-label="选择赛事，当前石鼓镇第三届渔网杯篮球赛（模拟）"/);
  assert.match(preview.phone, />石鼓镇渔网杯<\//);
});

test('LIVEUI04 clips retain distinct titles below the matchup when the end time is unknown', () => {
  const data = {
    liveOnly: true,
    mediaTab: 'highlight',
    liveBoard: {
      loaded: true,
      replays: [
        { key: 'a', label: '甲 VS 乙', title: '反击上篮', durationLabel: '' },
        { key: 'b', label: '甲 VS 乙', title: '底角三分', durationLabel: '00:09' },
      ],
    },
  };
  const html = buildPreview({ root, route: 'pages/watch/index', data }).phone.split('<body>')[1];
  const visible = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(visible, /甲 VS 乙 反击上篮 00:09 甲 VS 乙 底角三分/);
  assert.equal((html.match(/class="watch-clip-label"/g) || []).length, 2);
  assert.equal((html.match(/class="watch-replay__play"/g) || []).length, 2);
});
