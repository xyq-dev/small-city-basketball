const root = '/v1/auth/mobile';
const validPhone = (value) => /^1[3-9]\d{9}$/.test(value || '');
const validSms = (value) => /^\d{6}$/.test(value || '');
function canonicalPhone(number) {
  if (!validPhone(number)) throw new Error('请输入有效的中国大陆手机号');
  return '+86' + number;
}
function wxCode() {
  return new Promise((resolve, reject) =>
    wx.login({
      timeout: 5000,
      success: (v) => (v.code ? resolve(v.code) : reject(new Error('微信未返回登录凭据'))),
      fail: () => reject(new Error('微信登录未完成，请重新发起')),
    }),
  );
}
function verifiedPolicy(data) {
  const policy = data && data.agreement;
  if (
    !policy ||
    !['version', 'digest', 'effectiveDate', 'operatorName', 'contact', 'terms', 'privacy'].every(
      (field) => typeof policy[field] === 'string' && policy[field].trim().length > 0,
    ) ||
    !/^[0-9a-f]{64}$/.test(policy.digest)
  )
    return null;
  return policy;
}
function accepted(policy, checked, digest) {
  return policy && checked === true && policy.digest === digest
    ? { version: policy.version, digest: policy.digest, consent: true }
    : null;
}
function status(data) {
  if (
    !data ||
    !['wechatBound', 'phoneBound', 'canUnbindWechat', 'canUnbindPhone'].every(
      (field) => typeof data[field] === 'boolean',
    ) ||
    (data.phoneBound && typeof data.phoneMasked !== 'string')
  )
    throw new Error('无法核对账号安全状态，请重新读取');
  return {
    wechatBound: data.wechatBound,
    phoneBound: data.phoneBound,
    phoneMasked: data.phoneBound ? data.phoneMasked : '',
    canUnbindWechat: data.wechatBound && data.phoneBound && data.canUnbindWechat,
    canUnbindPhone: data.phoneBound && data.wechatBound && data.canUnbindPhone,
  };
}
function snapshot(client) {
  return { revision: client.sessionRevision(), actor: client.viewerId() };
}
function same(client, before) {
  return before.revision === client.sessionRevision() && before.actor === client.viewerId();
}
function retryableSmsCode(error, attempt) {
  return (
    error?.status === 422 &&
    error.code === 'MOBILE_CODE_INVALID' &&
    Date.parse(attempt?.expiresAt) > Date.now()
  );
}
function completeAttempt(attempt) {
  if (
    !attempt ||
    typeof attempt.challengeId !== 'string' ||
    typeof attempt.state !== 'string' ||
    typeof attempt.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(attempt.expiresAt)) ||
    Date.parse(attempt.expiresAt) <= Date.now()
  )
    throw new Error('认证请求已失效，请重新发起');
  return attempt;
}
async function challenge(client, input) {
  const { method, purpose, action, phoneNumber, agreement, reauthToken } = input;
  return completeAttempt(
    (
      await client.request(root + '/challenges', 'POST', {
        method,
        purpose,
        consent: true,
        ...(phoneNumber ? { phone: canonicalPhone(phoneNumber) } : {}),
        ...(agreement ? { agreement } : {}),
        ...(action ? { action } : {}),
        ...(reauthToken ? { reauthToken } : {}),
      })
    ).data,
  );
}
async function verify(client, attempt, code, phoneNumber, purpose) {
  completeAttempt(attempt);
  if (phoneNumber && !validSms(code)) throw new Error('请输入6位短信验证码');
  const body = {
    challengeId: attempt.challengeId,
    state: attempt.state,
    code,
    ...(phoneNumber ? { phone: canonicalPhone(phoneNumber) } : {}),
  };
  return (await client.request(root + '/verify', 'POST', body, false, 8000, purpose === 'LOGIN'))
    .data;
}
module.exports = {
  root,
  validPhone,
  validSms,
  wxCode,
  verifiedPolicy,
  accepted,
  status,
  snapshot,
  same,
  retryableSmsCode,
  challenge,
  verify,
};
