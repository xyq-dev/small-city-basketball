import { describe, expect, test, vi } from 'vitest';
import {
  assertMobileCutover,
  normalizeMobilePhone,
  readMobileAuthOptions,
} from './mobile-auth-service.js';
import { validateMobilePolicy } from './mobile-policy.js';
import { TencentSmsProvider } from './mobile-sms.js';

const policyInput = {
  approved: true,
  version: 'fixture-v1',
  effectiveDate: '2020-01-01',
  operatorName: '合成测试运营主体',
  contact: 'privacy@scb-fixture.invalid',
  terms: '测试服务协议仅在隔离单元测试中使用。'.repeat(10),
  privacy: '测试隐私政策仅在隔离单元测试中使用。'.repeat(10),
};
const config = {
  secretId: 'SYNTHETICSECRETID',
  secretKey: 'SYNTHETICSECRETKEY1234567890',
  region: 'ap-guangzhou',
  appId: '1400000000',
  signName: '测试签名',
  templateId: '1234567',
};
const number = '+8619900000001';

describe('mobile auth server configuration', () => {
  test('production cutover rejects either legacy bypass before mobile credentials are served', () => {
    expect(() => assertMobileCutover(true, true, false, false)).toThrow();
    expect(() => assertMobileCutover(true, true, true, true)).toThrow();
    expect(() => assertMobileCutover(true, true, true, false)).not.toThrow();
    expect(() => assertMobileCutover(true, false, false, true)).not.toThrow();
  });
  test('normalizes only mainland E.164 without whitespace or alternate country code', () => {
    expect(normalizeMobilePhone('19900000001')).toBe(number);
    expect(normalizeMobilePhone(number)).toBe(number);
    for (const value of [
      '+12025550117',
      ' 19900000001',
      '199 0000 0001',
      '11111111111',
      19900000001,
    ])
      expect(() => normalizeMobilePhone(value)).toThrow();
  });
  test('policy digest is canonical and exact; placeholders, invalid approval and future dates are rejected', () => {
    const first = validateMobilePolicy(policyInput);
    expect(first.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(validateMobilePolicy({ ...policyInput }).digest).toBe(first.digest);
    expect(
      validateMobilePolicy({ ...policyInput, terms: policyInput.terms + '修改' }).digest,
    ).not.toBe(first.digest);
    for (const input of [
      { ...policyInput, approved: false },
      { ...policyInput, operatorName: '待确认' },
      { ...policyInput, contact: '' },
      { ...policyInput, effectiveDate: '2050-01-01' },
      { ...policyInput, effectiveDate: '2020-02-31' },
      { ...policyInput, privacy: policyInput.terms },
    ])
      expect(() => validateMobilePolicy(input)).toThrow('Invalid or unapproved');
  });
  test('mobile access stays closed if requested flags are on but approved policy is absent', () => {
    vi.stubEnv('MOBILE_AUTH_WECHAT_ENABLED', 'true');
    vi.stubEnv('MOBILE_AUTH_PHONE_ENABLED', 'true');
    vi.stubEnv('MOBILE_AUTH_REGISTRATION_ENABLED', 'true');
    vi.stubEnv('MOBILE_AUTH_POLICY_FILE', undefined);
    try {
      expect(readMobileAuthOptions()).toMatchObject({
        wechatEnabled: false,
        phoneEnabled: false,
        registrationEnabled: false,
        policy: null,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('Tencent SMS API transport (mock only)', () => {
  test('signs official versioned endpoint, sends exactly one number and one OTP variable', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ Response: { SendStatusSet: [{ Code: 'Ok', PhoneNumber: number }] } }),
        ),
      );
    await new TencentSmsProvider(config, fetcher, () => 1704067200000).send(number, '000123');
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://sms.tencentcloudapi.com/');
    expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({
      'X-TC-Action': 'SendSms',
      'X-TC-Timestamp': '1704067200',
      'X-TC-Version': '2021-01-11',
      'X-TC-Region': 'ap-guangzhou',
    });
    expect((init?.headers as Record<string, string>).Authorization).toMatch(
      /^TC3-HMAC-SHA256 Credential=SYNTHETICSECRETID\/2024-01-01\/sms\/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=[0-9a-f]{64}$/,
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      PhoneNumberSet: [number],
      SmsSdkAppId: config.appId,
      SignName: config.signName,
      TemplateId: config.templateId,
      TemplateParamSet: ['000123'],
    });
  });
  test.each([
    () => new Response(JSON.stringify({ Response: { Error: { Message: 'PRIVATE_BODY' } } })),
    () =>
      new Response(
        JSON.stringify({
          Response: { SendStatusSet: [{ Code: 'Ok', PhoneNumber: '+8619900000002' }] },
        }),
      ),
    () => new Response('PRIVATE_BODY', { status: 503 }),
    () => new Response('X'.repeat(9000)),
    () => new Response('INVALID JSON'),
  ])('fails closed without exposing provider response or OTP', async (response) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response());
    await expect(
      new TencentSmsProvider(config, fetcher).send(number, '000123'),
    ).rejects.toMatchObject({
      status: 503,
      code: 'MOBILE_SMS_UNAVAILABLE',
    });
    try {
      await new TencentSmsProvider(
        config,
        vi.fn<typeof fetch>().mockRejectedValue(new Error('PRIVATE_BODY')),
      ).send(number, '000123');
      throw new Error('expected');
    } catch (error) {
      expect(String(error)).not.toMatch(/PRIVATE_BODY|000123|SYNTHETICSECRET/);
    }
  });
});
