// Fixed build-time API origin. Shared links, QR payloads, and user input never select a server.
// Use scripts/configure-wechat-origin.mjs only for local staging/preview builds; never commit a non-production origin.
module.exports = Object.freeze({
  API_ORIGIN: 'https://basketball.playhubs.cn',
  IS_STAGING: false,
  ENV_BADGE: '',
});
