const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const apiOrigin = require('../utils/api-origin');
const api = require('../utils/api');
const { buildPreview } = require('./helpers/native-preview.cjs');

const root = path.resolve(__dirname, '..');
const scriptUrl = pathToFileURL(
  path.resolve(root, '..', '..', 'scripts', 'configure-wechat-origin.mjs'),
).href;

test('committed WeChat api-origin defaults strictly to production with empty badge and frozen exports', () => {
  assert.equal(apiOrigin.API_ORIGIN, 'https://basketball.playhubs.cn');
  assert.equal(apiOrigin.IS_STAGING, false);
  assert.equal(apiOrigin.ENV_BADGE, '');
  assert.equal(Object.isFrozen(apiOrigin), true);
  assert.equal(api.API_ORIGIN, 'https://basketball.playhubs.cn');
  assert.equal(api.IS_STAGING, false);
  assert.equal(api.ENV_BADGE, '');
});

test('configure-wechat-origin validates staging HTTPS and LAN dev targets while rejecting loopback and production override', async () => {
  const mod = await import(scriptUrl);

  assert.deepEqual(mod.validateWechatOriginConfig({ target: 'prod' }), {
    API_ORIGIN: 'https://basketball.playhubs.cn',
    IS_STAGING: false,
    ENV_BADGE: '',
  });
  assert.deepEqual(
    mod.validateWechatOriginConfig({
      target: 'staging',
      origin: 'https://test-basketball.playhubs.cn',
    }),
    {
      API_ORIGIN: 'https://test-basketball.playhubs.cn',
      IS_STAGING: true,
      ENV_BADGE: '测试环境',
    },
  );
  assert.deepEqual(
    mod.validateWechatOriginConfig({
      target: 'lan-dev',
      origin: 'http://192.168.33.104:18787',
    }),
    {
      API_ORIGIN: 'http://192.168.33.104:18787',
      IS_STAGING: true,
      ENV_BADGE: '测试环境',
    },
  );

  for (const bad of [
    { target: 'staging', origin: 'http://test-basketball.playhubs.cn' },
    { target: 'staging', origin: 'https://basketball.playhubs.cn' },
    { target: 'staging', origin: 'https://localhost:18787' },
    { target: 'staging', origin: 'https://127.0.0.1:18787' },
    { target: 'staging', origin: 'https://test-basketball.playhubs.cn/v1' },
    { target: 'staging', origin: 'https://user:pass@test-basketball.playhubs.cn' },
    { target: 'lan-dev', origin: 'http://127.0.0.1:18787' },
    { target: 'lan-dev', origin: 'http://localhost:18787' },
    { target: 'lan-dev', origin: 'http://159.75.151.224:18787' },
    { target: 'prod', origin: 'https://test-basketball.playhubs.cn' },
  ]) {
    assert.throws(() => mod.validateWechatOriginConfig(bad), JSON.stringify(bad));
  }
});

test('staging build uses only staging origin, never falls back to production on network failure, and ignores runtime URL inputs', async () => {
  const originPath = require.resolve('../utils/api-origin');
  const apiPath = require.resolve('../utils/api');
  const origOriginCache = require.cache[originPath];
  const origApiCache = require.cache[apiPath];
  try {
    require.cache[originPath] = {
      id: originPath,
      filename: originPath,
      loaded: true,
      exports: Object.freeze({
        API_ORIGIN: 'https://test-basketball.playhubs.cn',
        IS_STAGING: true,
        ENV_BADGE: '测试环境',
      }),
    };
    delete require.cache[apiPath];
    const stagingApi = require('../utils/api');
    assert.equal(stagingApi.API_ORIGIN, 'https://test-basketball.playhubs.cn');
    assert.equal(stagingApi.IS_STAGING, true);
    assert.equal(stagingApi.ENV_BADGE, '测试环境');

    const id = 'e'.repeat(43);
    const mediaPath = `/v1/public/events/${id}/matches/${id}/media/${id}/content`;
    assert.equal(stagingApi.mediaUrl(mediaPath), `https://test-basketball.playhubs.cn${mediaPath}`);
    // Watch URLs matching the fixed build-time staging origin are accepted; foreign/prod URLs are rejected
    assert.equal(stagingApi.eventFromInput('https://test-basketball.playhubs.cn/watch/' + id), id);
    assert.throws(() => stagingApi.eventFromInput('https://basketball.playhubs.cn/watch/' + id));
    assert.throws(() => stagingApi.eventFromInput('https://evil.example.invalid/watch/' + id));
    assert.equal(stagingApi.API_ORIGIN, 'https://test-basketball.playhubs.cn');

    const calls = [];
    const client = stagingApi.createClient({
      request(opts) {
        calls.push(opts.url);
        opts.fail({ errMsg: 'request:fail timeout' });
      },
    });
    await assert.rejects(
      () => client.request('/v1/auth/session', 'GET'),
      (err) =>
        err &&
        err.code === 'NETWORK_ERROR' &&
        err.message.includes('测试环境') &&
        err.message.includes('不会自动切换至正式环境'),
    );
    assert.deepEqual(calls, ['https://test-basketball.playhubs.cn/v1/auth/session']);
  } finally {
    if (origOriginCache) require.cache[originPath] = origOriginCache;
    else delete require.cache[originPath];
    if (origApiCache) require.cache[apiPath] = origApiCache;
    else delete require.cache[apiPath];
  }
});

test('header component omits env badge in production and renders 测试环境 pill in staging without altering routes', () => {
  const { renderWxml } = require('./helpers/native-preview.cjs');
  const fs = require('node:fs');
  const prodPreview = buildPreview({
    root,
    route: 'pages/home/index',
    width: 390,
    data: {},
  });
  const prodBody = prodPreview.phone.split('<body>')[1] || '';
  assert.doesNotMatch(prodBody, /figma-header__env-badge/);

  const headerWxml = fs.readFileSync(path.join(root, 'components/header/index.wxml'), 'utf8');
  for (const mode of ['uir01', 'home', 'account', 'detail']) {
    const renderedProd = renderWxml(
      headerWxml,
      { mode, title: '测试页', statusBarHeight: 44, capsuleReserve: 96, envBadge: '' },
      { root, pageDirectory: path.join(root, 'components/header') },
    );
    assert.doesNotMatch(renderedProd, /figma-header__env-badge/, mode + ' prod');

    const renderedStaging = renderWxml(
      headerWxml,
      { mode, title: '测试页', statusBarHeight: 44, capsuleReserve: 96, envBadge: '测试环境' },
      { root, pageDirectory: path.join(root, 'components/header') },
    );
    assert.match(renderedStaging, /figma-header__env-badge[^>]*>测试环境</, mode + ' staging');
  }
});
