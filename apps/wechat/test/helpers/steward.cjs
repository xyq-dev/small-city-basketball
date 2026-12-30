const path = require('node:path');
const { createWx, loadPage } = require('./native-page.cjs');
const api = require('../../utils/api');
const root = path.resolve(__dirname, '../..');
const route = 'pages/organizer/import';
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

// Native page harness. All HTTP responses are supplied by the caller. No storage or network access.
async function fixture({
  orgId = id(1),
  eventId = id(2),
  actor = id(3),
  handler,
  bytes = Buffer.from('test'),
  filename = '合成赛程.xlsx',
  answers = [true],
  screen = route,
}) {
  const wx = createWx({ modalAnswers: answers });
  const listeners = new Set(),
    calls = [];
  let viewer = actor,
    epoch = 1;
  wx.chooseMessageFile = ({ success }) =>
    success({ tempFiles: [{ path: 'test.xlsx', name: filename, size: bytes.length }] });
  wx.getFileSystemManager = () => ({
    readFile: ({ success }) => success({ data: Buffer.from(bytes).toString('base64') }),
  });
  const client = {
    viewerId: () => viewer,
    hasSession: () => !!viewer,
    sessionRevision: () => epoch,
    onSessionChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async request(url, method = 'GET', body) {
      if (!api.pathAllowed(url, method)) throw new Error('URL denied: ' + url);
      calls.push({ url, method, body: structuredClone(body) });
      return handler(url, method, body);
    },
  };
  const h = loadPage({
    root,
    route: screen,
    wx,
    modules: { [path.join(root, 'utils/api.js')]: { ...api, getClient: () => client } },
  });
  h.page.onLoad({ orgId, eventId, steward: '1' });
  await h.page.onShow();
  await h.flush();
  return {
    ...h,
    wx,
    calls,
    switchUser() {
      viewer = id(11);
      epoch++;
      for (const fn of listeners) fn();
    },
  };
}

module.exports = { fixture, root, route, id };
