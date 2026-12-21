const { sha256 } = require('./media-request');

const ASSETS = '/v1/fan-media/assets';
const PART = 5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function invalid() {
  fail('INVALID_RESPONSE', '暂时无法核对上传结果，请重试');
}

async function readPart(path, position, length) {
  try {
    const result = await new Promise((resolve, reject) => {
      wx.getFileSystemManager().readFile({
        filePath: path,
        position,
        length,
        success: resolve,
        fail: reject,
      });
    });
    if (result.data.byteLength === length) return new Uint8Array(result.data);
  } catch {
    // Temporary files can expire before a retry. Never send a partial read.
  }
  fail('READ_FAILED', '原片无法读取，请重新选择这一份');
}

function confirmed(asset, id) {
  if (!asset || asset.id !== id) invalid();
  if (asset.duplicateOf || asset.status === 'rejected') {
    fail('RESELECT', asset.reviewNote || '这份素材已被拒绝，请重新选择');
  }
  if (asset.purgedAt || asset.status === 'withdrawn' || asset.status === 'needs_changes') {
    fail('RESELECT', '这份投稿状态已变化，请到我的投稿查看');
  }
  if (!['pending_review', 'accepted', 'adopted'].includes(asset.status)) invalid();
  return asset;
}

// Each attempt uses the original clientAssetId to recover authoritative part
// numbers, including when a previous PUT or /complete lost its response.
async function uploadFile(client, file, payload, current, progress) {
  const attempt = {};
  for (let retry = 0; ; retry++) {
    try {
      return await sendFile(client, file, payload, current, progress, attempt);
    } catch (error) {
      if (!current()) fail('SESSION_CHANGED', '已离开页面或登录身份已变化');
      const { stage, part, total } = attempt;
      const transient =
        (!error?.status && ['UPLOAD_TIMEOUT', 'NETWORK_ERROR'].includes(error?.code)) ||
        [408, 502, 504].includes(error?.status);
      if (transient && !retry) {
        // At most one automatic reconciliation per file; a second failure
        // waits for user action. Never re-send a PUT or /complete blindly.
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      if (!transient || error.status)
        throw { ...error, message: error?.message, stage, part, total };
      const where =
        stage === 'part' ? '第 ' + part + ' 段' : stage === 'complete' ? '最终确认' : '准备上传';
      const reason = error.code === 'UPLOAD_TIMEOUT' ? '超时' : '未收到回执';
      const action = stage === 'part' ? '请重试续传' : '请重试核对';
      throw { code: error.code, stage, part, total, message: where + reason + '，' + action };
    }
  }
}

async function sendFile(client, file, payload, current, progress, attempt) {
  function check() {
    if (!current()) fail('SESSION_CHANGED', '已离开页面或登录身份已变化');
  }
  check();
  const { path, size, kind, name, clientAssetId } = file;
  if (
    !clientAssetId ||
    payload.clientAssetId !== clientAssetId ||
    payload.kind !== kind ||
    payload.filename !== name ||
    payload.byteLength !== size ||
    !Number.isSafeInteger(size) ||
    size < 32
  ) {
    fail('RESELECT', '原片信息无效，请重新选择');
  }

  let asset;
  Object.assign(attempt, { stage: 'create', part: 0, total: 0 });
  try {
    const response = await client.request(ASSETS, 'POST', payload, false, 30000);
    asset = response?.data;
  } catch (error) {
    if (error.details?.fieldErrors?.byteLength) fail('RESELECT', error.message);
    throw error;
  }
  check();
  if (!asset || !UUID.test(asset.id) || (attempt.id && attempt.id !== asset.id)) invalid();
  attempt.id = asset.id;
  if (
    asset.kind !== kind ||
    asset.filename !== name ||
    asset.byteLength !== size ||
    (asset.publicEventId || null) !== (payload.publicEventId || null) ||
    (asset.publicMatchId || null) !== (payload.publicMatchId || null)
  ) {
    fail('RESELECT', '原片或比赛与已有记录不一致，请重新选择');
  }
  if (asset.status !== 'uploading' || asset.purgedAt) {
    return confirmed(asset, asset.id);
  }
  const { id, receivedParts, partCount } = asset;
  if (
    asset.partSize !== PART ||
    partCount !== Math.ceil(size / PART) ||
    !Array.isArray(receivedParts) ||
    receivedParts.some((n) => !Number.isInteger(n) || n < 1 || n > partCount)
  )
    invalid();

  const received = new Set(receivedParts);
  const url = ASSETS + '/' + id;
  // Even all parts acknowledged is not a successful submission. The page
  // reports 100% only after checking the final asset state.
  const report = () => progress(Math.min(99, Math.round((100 * received.size) / partCount)));
  report();
  for (let part = 1; part <= partCount; part++) {
    if (received.has(part)) continue;
    check();
    Object.assign(attempt, { stage: 'part', part, total: partCount });
    const offset = (part - 1) * PART;
    const bytes = await readPart(path, offset, Math.min(PART, size - offset));
    check();
    let receipt;
    try {
      receipt = await client.uploadOctet(url + '/parts/' + part, bytes.buffer, sha256(bytes));
    } catch (error) {
      // An unstructured proxy response says nothing about the source file.
      if (error.status === 422 && error.code !== 'UPLOAD_HTTP_ERROR')
        fail('RESELECT', error.message);
      throw error;
    }
    check();
    if (receipt?.partNumber !== part) invalid();
    received.add(part);
    report();
  }
  check();
  let result;
  Object.assign(attempt, { stage: 'complete', part: partCount, total: partCount });
  try {
    // Completing a large video includes object-store assembly and hashing.
    result = await client.request(url + '/complete', 'POST', {}, false, 120000);
  } catch (error) {
    if (error.details?.fieldErrors?.byteLength) fail('RESELECT', error.message);
    throw error;
  }
  check();
  return confirmed(result?.data, id);
}

module.exports = { uploadFile };
