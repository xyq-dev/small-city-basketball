const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { uploadFile } = require('../utils/fan-transfer');

const root = '/v1/fan-media/assets';
const id = '00000000-0000-4000-8000-000000000001';
const path = root + '/' + id;
const partSize = 5 * 1024 * 1024;

function fixture(t, size = 64) {
  const file = {
    clientAssetId: '00000000-0000-4000-8000-000000000002',
    name: 'layup.mp4',
    path: '/private/layup.mp4',
    kind: 'video',
    size,
  };
  const payload = {
    clientAssetId: file.clientAssetId,
    clientBatchId: '00000000-0000-4000-8000-000000000003',
    publicEventId: 'a'.repeat(43),
    publicMatchId: 'b'.repeat(43),
    kind: file.kind,
    filename: file.name,
    byteLength: size,
  };
  const asset = {
    id,
    status: 'uploading',
    publicEventId: payload.publicEventId,
    publicMatchId: payload.publicMatchId,
    kind: file.kind,
    filename: file.name,
    byteLength: size,
    partSize,
    partCount: Math.ceil(size / partSize),
    receivedParts: [],
  };
  const reads = [];
  const posts = [];
  const puts = [];
  const progress = [];
  const state = {
    active: true,
    complete: () => ({ id, status: 'pending_review' }),
    read({ position, length, success }) {
      success({ data: new Uint8Array(length).fill(1 + position / partSize).buffer });
    },
    put: (partNumber) => ({ partNumber }),
  };
  const fs = {
    readFile(options) {
      reads.push([options.filePath, options.position, options.length]);
      state.read(options);
    },
  };
  global.wx = { getFileSystemManager: () => fs };
  t.after(() => delete global.wx);
  const client = {
    async request(url, method, body, anonymous, timeout) {
      assert.equal(method, 'POST');
      assert.equal(anonymous, false);
      assert.equal(timeout, url === root ? 30000 : 120000);
      posts.push(url);
      if (url === root) {
        assert.deepEqual(body, payload);
        state.beforeCreate?.();
        return { data: { ...asset } };
      }
      assert.equal(url, path + '/complete');
      return { data: state.complete() };
    },
    async uploadOctet(url, buffer, digest) {
      const n = Number(url.split('/').pop());
      assert.equal(url, path + '/parts/' + n);
      assert.ok(buffer instanceof ArrayBuffer);
      assert.equal(digest, createHash('sha256').update(Buffer.from(buffer)).digest('hex'));
      puts.push(n);
      return state.put(n);
    },
  };
  const run = () =>
    uploadFile(
      client,
      file,
      payload,
      () => state.active,
      (n) => progress.push(n),
    );
  return { file, payload, asset, state, reads, posts, puts, progress, run };
}

test('fan upload reads 5 MiB at a time and only retries the part missing on the server', async (t) => {
  const f = fixture(t, partSize + 57);
  f.state.put = (n) => {
    if (n === 2) throw { code: 'NETWORK_ERROR' };
    f.asset.receivedParts = [1];
    return { partNumber: n };
  };
  await assert.rejects(f.run(), {
    code: 'NETWORK_ERROR',
    stage: 'part',
    part: 2,
    total: 2,
    message: '第 2 段未收到回执，请重试续传',
  });
  assert.deepEqual(f.posts, [root, root]);
  assert.deepEqual(f.progress, [0, 50, 50]);
  f.file.received = [2];
  f.asset.receivedParts = [1];
  f.state.put = (partNumber) => ({ partNumber });
  assert.equal((await f.run()).status, 'pending_review');
  assert.deepEqual(f.reads, [
    [f.file.path, 0, partSize],
    [f.file.path, partSize, 57],
    [f.file.path, partSize, 57],
    [f.file.path, partSize, 57],
  ]);
  assert.deepEqual(f.puts, [1, 2, 2, 2]);
  assert.deepEqual(f.posts, [root, root, root, path + '/complete']);
  assert.deepEqual(f.progress, [0, 50, 50, 50, 99]);
});

test('lost complete response is reconciled by clientAssetId without uploading or completing twice', async (t) => {
  const f = fixture(t);
  f.asset.receivedParts = [1];
  f.state.complete = () => {
    f.asset.status = 'pending_review';
    throw { code: 'NETWORK_ERROR' };
  };
  assert.equal((await f.run()).status, 'pending_review');
  for (const status of ['accepted', 'adopted']) {
    f.asset.status = status;
    assert.equal((await f.run()).status, status);
  }
  assert.deepEqual(f.posts, [root, path + '/complete', root, root, root]);
  assert.deepEqual(f.reads, []);
  assert.deepEqual(f.puts, []);
});

test('a mismatched file or game never appends to another upload', async (t) => {
  const f = fixture(t);
  for (const [key, value] of Object.entries({
    byteLength: 88,
    filename: 'other.mp4',
    kind: 'image',
    publicEventId: 'z'.repeat(43),
    publicMatchId: null,
  })) {
    const saved = f.asset[key];
    f.asset[key] = value;
    await assert.rejects(f.run(), { code: 'RESELECT' });
    f.asset[key] = saved;
  }
  f.payload.clientAssetId = id;
  await assert.rejects(f.run(), { code: 'RESELECT' });
  assert.equal(f.posts.length, 5);
  assert.deepEqual(f.reads, []);
});

test('invalid plans, part acknowledgements and completion bodies never count as success', async (t) => {
  const f = fixture(t);
  for (const [key, value] of Object.entries({
    id: 'bad',
    partSize: 1024,
    partCount: 0,
    receivedParts: [2],
    status: 'unknown',
  })) {
    const saved = f.asset[key];
    f.asset[key] = value;
    await assert.rejects(f.run(), { code: 'INVALID_RESPONSE' });
    f.asset[key] = saved;
  }
  assert.deepEqual(f.reads, []);
  f.state.put = () => ({ partNumber: 2 });
  await assert.rejects(f.run(), { code: 'INVALID_RESPONSE' });
  assert.ok(f.posts.every((url) => url === root));
  f.asset.receivedParts = [1];
  for (const body of [
    null,
    { id, status: 'uploading' },
    { id: 'other', status: 'pending_review' },
  ]) {
    f.state.complete = () => body;
    await assert.rejects(f.run(), { code: 'INVALID_RESPONSE' });
  }
  assert.ok(!f.progress.includes(100));
});

test('HTTP success with duplicate, rejected, withdrawn, or purged asset is not a receipt', async (t) => {
  const f = fixture(t);
  f.asset.receivedParts = [1];
  f.state.complete = () => ({
    id,
    status: 'rejected',
    duplicateOf: 'other',
    reviewNote: '素材重复',
  });
  await assert.rejects(f.run(), { code: 'RESELECT', message: '素材重复' });
  for (const status of ['rejected', 'withdrawn', 'needs_changes']) {
    f.asset.status = status;
    await assert.rejects(f.run(), { code: 'RESELECT' });
  }
  f.asset.status = 'accepted';
  f.asset.purgedAt = new Date().toISOString();
  await assert.rejects(f.run(), { code: 'RESELECT' });
  assert.equal(f.posts.filter((url) => url.endsWith('/complete')).length, 1);
});

test('expired paths, truncated reads, and invalid file headers require reselecting just this file', async (t) => {
  const f = fixture(t);
  const valid = f.state.read;
  f.state.read = ({ fail }) => fail();
  await assert.rejects(f.run(), { code: 'READ_FAILED' });
  f.state.read = ({ success }) => success({ data: new ArrayBuffer(63) });
  await assert.rejects(f.run(), { code: 'READ_FAILED' });
  assert.deepEqual(f.puts, []);
  f.state.read = valid;
  f.state.put = () => {
    throw { status: 422, message: '文件内容与所选类型不符' };
  };
  await assert.rejects(f.run(), { code: 'RESELECT' });
  assert.ok(f.posts.every((url) => url === root));
});

test('leaving before or during a read, PUT or completion prevents further work', async (t) => {
  const f = fixture(t);
  f.state.active = false;
  await assert.rejects(f.run(), { code: 'SESSION_CHANGED' });
  assert.deepEqual(f.posts, []);
  f.state.active = true;
  const valid = f.state.read;
  f.state.read = (o) => {
    f.state.active = false;
    valid(o);
  };
  await assert.rejects(f.run(), { code: 'SESSION_CHANGED' });
  assert.deepEqual(f.puts, []);
  f.state.active = true;
  f.state.read = valid;
  f.state.put = (partNumber) => {
    f.state.active = false;
    return { partNumber };
  };
  await assert.rejects(f.run(), { code: 'SESSION_CHANGED' });
  assert.deepEqual(f.progress, [0, 0]);
  assert.deepEqual(f.posts, [root, root]);
  f.state.active = true;
  f.asset.receivedParts = [1];
  f.state.complete = () => {
    f.state.active = false;
    return { id, status: 'pending_review' };
  };
  await assert.rejects(f.run(), { code: 'SESSION_CHANGED' });
});

test('gateway validation failures keep the original upload and only complete after a receipt', async (t) => {
  const f = fixture(t, 200 * 1024);
  f.state.put = () => {
    throw { status: 422, code: 'UPLOAD_HTTP_ERROR' };
  };
  await assert.rejects(f.run(), { code: 'UPLOAD_HTTP_ERROR' });
  assert.deepEqual(f.posts, [root]);
  f.state.put = (partNumber) => ({ partNumber });
  assert.equal((await f.run()).status, 'pending_review');
  assert.deepEqual(f.posts, [root, root, path + '/complete']);
  assert.deepEqual(f.puts, [1, 1]);
});

async function partClient() {
  let pending;
  const client = require('../utils/api').createClient({
    request(o) {
      if (o.method === 'PUT') {
        pending = o;
        return;
      }
      o.success({
        statusCode: 200,
        header: { 'Set-Cookie': 'scb.sid=' + 'x'.repeat(43) + '; Path=/; Secure; HttpOnly' },
        data: { data: null, meta: { requestId: 'test' } },
      });
    },
  });
  await client.request('/v1/auth/login', 'POST', {});
  const bytes = new ArrayBuffer(200 * 1024);
  const digest = createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  function send() {
    const promise = client.uploadOctet(path + '/parts/1', bytes, digest);
    assert.equal(pending.data, bytes);
    assert.equal(pending.header['Content-Type'], 'application/octet-stream');
    assert.equal(pending.header['X-Part-Sha256'], digest);
    return promise;
  }
  return {
    client,
    send,
    respond: (response) => pending.success(response),
    fail: (error) => pending.fail(error),
  };
}

test('binary PUT separates proxy failures from file rejection without echoing raw diagnostics', async () => {
  const h = await partClient();
  for (const [statusCode, reason] of [
    [413, /超过服务限制/],
    [405, /分段提交/],
    [502, /连接中断/],
    [429, /繁忙/],
    [422, /未成功/],
    [504, /超时/],
  ]) {
    const promise = h.send();
    h.respond({
      statusCode,
      data: '<html>private-marker</html>',
      header: { 'X-Request-ID': 'not-a-uuid' },
    });
    await assert.rejects(promise, (e) => {
      assert.equal(e.status, statusCode);
      assert.equal(e.code, 'UPLOAD_HTTP_ERROR');
      assert.equal(e.requestId, '');
      assert.match(e.message, reason);
      assert.ok(e.message.includes(String(statusCode)));
      assert.doesNotMatch(JSON.stringify(e), /private-marker|not-a-uuid/);
      return true;
    });
    assert.equal(h.client.hasSession(), true);
  }
  for (const error of [
    { code: 'VALIDATION_ERROR', message: 'private-marker' },
    { code: 'PROXY', message: 'private-marker', requestId: id },
  ]) {
    const rejected = h.send();
    h.respond({ statusCode: 422, data: { error } });
    await assert.rejects(rejected, {
      code: 'UPLOAD_HTTP_ERROR',
      message: '上传未成功，请稍后重试（422）',
    });
  }
  const promise = h.send();
  h.respond({
    statusCode: 403,
    header: { 'X-Request-Id': id },
    data: { error: { code: 'FAILED', message: '<html>private-marker' } },
  });
  await assert.rejects(promise, { requestId: id, code: 'UPLOAD_HTTP_ERROR' });
});

test('binary PUT accepts JSON text, keeps API errors and protects the session on 401 or late responses', async () => {
  const h = await partClient();
  const receipt = { partNumber: 1, bytesReceived: 204800 };
  const error = { code: 'VALIDATION_ERROR', message: '文件内容与所选类型不符', requestId: id };
  for (const encode of [(x) => x, JSON.stringify]) {
    const p = h.send();
    h.respond({ statusCode: 200, data: encode({ data: receipt }) });
    assert.deepEqual(await p, receipt);
    const q = h.send();
    h.respond({ statusCode: 422, data: encode({ error }) });
    await assert.rejects(q, { ...error, status: 422 });
  }
  const invalid = h.send();
  h.respond({ data: { data: receipt } });
  await assert.rejects(invalid, { code: 'INVALID_RESPONSE' });
  const expired = h.send();
  h.respond({ statusCode: 401, data: '<html>login</html>' });
  await assert.rejects(expired, { code: 'UNAUTHENTICATED' });
  assert.equal(h.client.hasSession(), false);
  const other = await partClient();
  const late = other.send();
  other.client.clearSession();
  other.respond({ statusCode: 200, data: { data: receipt } });
  await assert.rejects(late, { code: 'SESSION_CHANGED' });
});

test('64.7 MB direct video resumes after lost part 7 receipt without duplicating an accepted part', async (t) => {
  const size = Math.round(64.7 * 1024 * 1024);
  const f = fixture(t, size);
  f.payload.durationMs = 48000;
  f.payload.publicEventId = f.payload.publicMatchId = null;
  f.asset.publicEventId = f.asset.publicMatchId = null;
  f.state.put = (partNumber) => {
    f.asset.receivedParts.push(partNumber);
    if (partNumber === 7) throw { code: 'UPLOAD_TIMEOUT' };
    return { partNumber };
  };
  assert.equal((await f.run()).status, 'pending_review');
  assert.deepEqual(f.posts, [root, root, path + '/complete']);
  assert.deepEqual(
    f.puts,
    Array.from({ length: 13 }, (_, i) => i + 1),
  );
  assert.deepEqual(
    f.reads,
    f.puts.map((n) => [
      f.file.path,
      (n - 1) * partSize,
      n === 13 ? size - partSize * 12 : partSize,
    ]),
  );
  assert.equal(f.progress.at(-1), 99);
  assert.ok(f.progress.every((n, i) => i === 0 || n >= f.progress[i - 1]));
});

test('transient setup failures are retried once, a different asset is never resumed', async (t) => {
  const f = fixture(t);
  f.state.beforeCreate = () => {
    if (f.posts.length === 1) throw { status: 504 };
  };
  assert.equal((await f.run()).status, 'pending_review');
  assert.deepEqual(f.posts, [root, root, path + '/complete']);
  f.state.put = () => {
    f.asset.id = '00000000-0000-4000-8000-000000000005';
    throw { code: 'NETWORK_ERROR' };
  };
  await assert.rejects(f.run(), { code: 'INVALID_RESPONSE' });
  assert.deepEqual(f.puts, [1, 1]);
  assert.deepEqual(f.posts, [root, root, path + '/complete', root, root]);
});

test('leaving during automatic reconciliation prevents a second create or upload', async (t) => {
  const f = fixture(t);
  f.state.put = () => {
    setImmediate(() => {
      f.state.active = false;
    });
    throw { code: 'NETWORK_ERROR' };
  };
  await assert.rejects(f.run(), { code: 'SESSION_CHANGED' });
  assert.deepEqual(f.posts, [root]);
  assert.deepEqual(f.puts, [1]);
});

test('native upload failures keep explicit gateway status separate from TLS, domain, timeout and no receipt', async () => {
  const h = await partClient();
  for (const [diagnostic, code, status] of [
    [{ statusCode: 413 }, 'UPLOAD_HTTP_ERROR', 413],
    [{ errMsg: 'request:fail HTTP/2 413' }, 'UPLOAD_HTTP_ERROR', 413],
    [{ errMsg: 'request:fail timeout' }, 'UPLOAD_TIMEOUT'],
    [{ errMsg: 'request:fail url not in domain list' }, 'UPLOAD_DOMAIN'],
    [{ errMsg: 'request:fail SSL certificate failed' }, 'UPLOAD_TLS'],
    [{ errMsg: 'request:fail network is offline' }, 'UPLOAD_OFFLINE'],
    [{ errMsg: 'request:fail abort' }, 'UPLOAD_CANCELLED'],
    [{ errMsg: 'request:fail socket reset -413' }, 'NETWORK_ERROR'],
  ]) {
    const request = h.send();
    h.fail({
      ...diagnostic,
      errMsg: (diagnostic.errMsg || '') + ' https://private-marker.invalid/secret',
      header: { 'X-Request-Id': 'private-marker' },
    });
    await assert.rejects(request, (e) => {
      assert.equal(e.code, code);
      assert.equal(e.status, status);
      assert.doesNotMatch(JSON.stringify(e), /private-marker|socket|secret/);
      return true;
    });
  }
  const expired = h.send();
  h.fail({ statusCode: 401 });
  await assert.rejects(expired, { code: 'UNAUTHENTICATED' });
  assert.equal(h.client.hasSession(), false);
});

test('only fan upload POSTs use upload transport diagnostics, no raw wx error is displayed', async () => {
  const client = require('../utils/api').createClient({
    request(options) {
      options.fail({ errMsg: 'request:fail TLS private-marker' });
    },
  });
  for (const url of [root, path + '/complete']) {
    await assert.rejects(client.request(url, 'POST', {}), {
      code: 'UPLOAD_TLS',
      message: '无法建立安全连接，请联系管理员',
    });
  }
  await assert.rejects(client.request('/v1/fan-media/mine'), { code: 'NETWORK_ERROR' });
});

test('a failed final confirmation never reports success and tells the caller what to retry', async (t) => {
  const f = fixture(t);
  f.asset.receivedParts = [1];
  f.state.complete = () => {
    throw { code: 'UPLOAD_TIMEOUT' };
  };
  await assert.rejects(f.run(), {
    code: 'UPLOAD_TIMEOUT',
    stage: 'complete',
    message: '最终确认超时，请重试核对',
  });
  assert.deepEqual(f.posts, [root, path + '/complete', root, path + '/complete']);
  assert.deepEqual(f.puts, []);
  assert.ok(!f.progress.includes(100));
});
