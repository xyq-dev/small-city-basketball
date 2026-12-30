import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { call, PASSWORD, type Api, type User } from './support.js';

// Exercise the actual native Page, request allowlist and authentication code.
// Replace only wx transport with supertest on the owned isolated Nest app.
export async function soloPage(api: Api, owner: User, eventId: string) {
  const root = fileURLToPath(new URL('../../wechat/', import.meta.url));
  const { createWx, loadPage } = createRequire(import.meta.url)(
    '../../wechat/test/helpers/native-page.cjs',
  );
  const wx = createWx({ modalAnswers: [true, true] });
  wx.request = async (req: any) => {
    try {
      const url = new URL(req.url);
      const response = await call(
        api,
        req.method === 'GET' ? 'get' : 'post',
        url.pathname + url.search,
        { cookie: req.header.Cookie, body: req.data },
      );
      req.success({ statusCode: response.status, data: response.body, header: response.headers });
    } catch {
      req.fail({ errMsg: 'test request failed' });
    }
  };
  const h = loadPage({
    root,
    route: 'pages/organizer/solo',
    wx,
    globals: { setTimeout: () => 1, clearTimeout: () => {} },
  });
  try {
    const client = h.requireLocal('utils/api.js').getClient();
    await client.request('/v1/auth/login', 'POST', { email: owner.email, password: PASSWORD });
    h.page.onLoad({ orgId: owner.orgId, eventId });
    await h.page.onShow();
    return h;
  } catch (e) {
    h.unload();
    throw e;
  }
}
