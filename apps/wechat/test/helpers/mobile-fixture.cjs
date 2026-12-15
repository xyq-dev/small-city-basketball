const policy = {
  version: 'synthetic-v6',
  digest: 'a'.repeat(64),
  effectiveDate: '2026-12-15',
  operatorName: '合成测试主体（非正式协议）',
  contact: '合成测试渠道',
  terms: '合成用户服务协议，仅用于自动测试。',
  privacy: '合成隐私政策，仅用于自动测试。',
};
const capability = { wechatLogin: true, phoneLogin: true, canRegister: true, agreement: policy };
const openData = {
  capabilityState: 'open',
  wechatAvailable: true,
  phoneAvailable: true,
  canRegister: true,
  policy,
};
const consentData = { ...openData, termsRead: true, acceptedDigest: policy.digest };
const status = (wechatBound = true, phoneBound = true) => ({
  wechatBound,
  phoneBound,
  phoneMasked: phoneBound ? '138****0000' : null,
  canUnbindWechat: wechatBound && phoneBound,
  canUnbindPhone: wechatBound && phoneBound,
});
const attempt = () => ({
  challengeId: 'synthetic-challenge',
  state: 'synthetic-state',
  expiresAt: new Date(Date.now() + 300000).toISOString(),
});
module.exports = { policy, capability, openData, consentData, status, attempt };
