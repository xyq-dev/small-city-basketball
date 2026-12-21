// Only asynchronous WeChat storage supports encryption. The synchronous marker is a
// routing hint, never an identity or credential. Older runtimes stay memory-only.
function sessionStore(wxApi, origin) {
  let key, ready, pending;
  try {
    if (
      !wxApi.getStorage ||
      !wxApi.setStorage ||
      !wxApi.getStorageSync ||
      !wxApi.setStorageSync ||
      !wxApi.removeStorageSync
    )
      return null;
    const sdk = wxApi.getAppBaseInfo?.().SDKVersion || wxApi.getSystemInfoSync?.().SDKVersion;
    const [major, minor, patch] = (sdk || '').split('.').map(Number);
    if (!(major > 2 || (major === 2 && (minor > 21 || (minor === 21 && patch >= 3))))) return null;
    const env = wxApi.getAccountInfoSync?.().miniProgram?.envVersion;
    if (!['develop', 'trial', 'release'].includes(env)) return null;
    key = 'scb.session.v1.' + env + '.' + origin;
    ready = key + '.ready';
    pending = wxApi.getStorageSync(ready) === true;
  } catch {
    return null;
  }

  let generation = 0;
  let writes = Promise.resolve();
  function remove(name) {
    try {
      wxApi.removeStorageSync(name);
    } catch {
      // Revocation and expiry are still enforced by the server.
    }
  }
  function clear() {
    generation++;
    remove(ready);
    remove(key);
  }
  function read() {
    return new Promise((resolve) => {
      wxApi.getStorage({
        key,
        encrypt: true,
        success: ({ data }) => resolve(data),
        fail: () => resolve(null),
      });
    });
  }
  function save(data) {
    const current = ++generation;
    remove(ready);
    // A late completion after logout must never re-enable a cached credential.
    writes = writes.then(async () => {
      if (current !== generation) return;
      try {
        await new Promise((resolve, reject) => {
          wxApi.setStorage({ key, encrypt: true, data, success: resolve, fail: reject });
        });
        if (current === generation) wxApi.setStorageSync(ready, true);
        else remove(key);
      } catch {
        remove(key);
      }
    });
    return writes;
  }
  return { pending, read, save, clear };
}
module.exports = { sessionStore };
