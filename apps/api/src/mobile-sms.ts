import { createHash, createHmac } from 'node:crypto';
import { readRequiredSecret } from './env.js';
import { ApiError } from './errors.js';

export interface MobileSmsProvider {
  send(phone: string, code: string): Promise<void>;
}

export interface TencentSmsConfiguration {
  secretId: string;
  secretKey: string;
  region: string;
  appId: string;
  signName: string;
  templateId: string;
}

const host = 'sms.tencentcloudapi.com';
const unavailable = () =>
  new ApiError(503, 'MOBILE_SMS_UNAVAILABLE', '短信验证码暂时无法发送，请稍后重试');
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Buffer, message: string) =>
  createHmac('sha256', key).update(message).digest();

export function validateTencentSmsConfiguration(
  value: TencentSmsConfiguration,
): TencentSmsConfiguration {
  if (
    !/^[A-Za-z0-9]{10,128}$/.test(value.secretId) ||
    !/^[A-Za-z0-9_-]{16,256}$/.test(value.secretKey) ||
    !/^ap-[a-z0-9-]{2,32}$/.test(value.region) ||
    !/^\d{5,20}$/.test(value.appId) ||
    !/^[\p{L}\p{N} \-]{1,40}$/u.test(value.signName) ||
    !/^\d{3,20}$/.test(value.templateId)
  )
    throw new Error('Invalid Tencent SMS configuration');
  return { ...value };
}

export function readTencentSmsConfiguration(): TencentSmsConfiguration {
  return validateTencentSmsConfiguration({
    secretId: readRequiredSecret('MOBILE_AUTH_SMS_SECRET_ID'),
    secretKey: readRequiredSecret('MOBILE_AUTH_SMS_SECRET_KEY'),
    region: process.env.MOBILE_AUTH_SMS_REGION ?? 'ap-guangzhou',
    appId: process.env.MOBILE_AUTH_SMS_APP_ID ?? '',
    signName: process.env.MOBILE_AUTH_SMS_SIGN_NAME ?? '',
    templateId: process.env.MOBILE_AUTH_SMS_TEMPLATE_ID ?? '',
  });
}

/** Official Tencent Cloud API 3.0, SMS SendSms (2021-01-11).
 * The operator must approve a domestic signature/template with exactly one OTP variable,
 * including the five-minute validity in static template copy.
 * https://cloud.tencent.com/document/product/382/55981
 * https://cloud.tencent.com/document/product/1689/108880
 */
export class TencentSmsProvider implements MobileSmsProvider {
  readonly configuration: TencentSmsConfiguration;
  constructor(
    configuration: TencentSmsConfiguration,
    private readonly fetcher: typeof fetch = globalThis.fetch,
    private readonly now = Date.now,
  ) {
    this.configuration = validateTencentSmsConfiguration(configuration);
  }

  async send(phone: string, code: string): Promise<void> {
    if (!/^\+861[3-9]\d{9}$/.test(phone) || !/^\d{6}$/.test(code)) throw unavailable();
    const c = this.configuration;
    const body = JSON.stringify({
      PhoneNumberSet: [phone],
      SmsSdkAppId: c.appId,
      SignName: c.signName,
      TemplateId: c.templateId,
      TemplateParamSet: [code],
    });
    const timestamp = Math.floor(this.now() / 1000);
    const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
    const contentType = 'application/json; charset=utf-8';
    const canonicalHeaders = `content-type:${contentType}\nhost:${host}\nx-tc-action:sendsms\n`;
    const signedHeaders = 'content-type;host;x-tc-action';
    const canonical = `POST\n/\n\n${canonicalHeaders}\n${signedHeaders}\n${sha(body)}`;
    const scope = `${date}/sms/tc3_request`;
    const toSign = `TC3-HMAC-SHA256\n${timestamp}\n${scope}\n${sha(canonical)}`;
    const secretDate = hmac(`TC3${c.secretKey}`, date);
    const secretService = hmac(secretDate, 'sms');
    const signing = hmac(secretService, 'tc3_request');
    const signature = hmac(signing, toSign).toString('hex');
    const authorization = `TC3-HMAC-SHA256 Credential=${c.secretId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    try {
      const response = await this.fetcher(`https://${host}/`, {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'X-TC-Action': 'SendSms',
          'X-TC-Timestamp': String(timestamp),
          'X-TC-Version': '2021-01-11',
          'X-TC-Region': c.region,
          Authorization: authorization,
        },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok || !response.body) throw unavailable();
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let length = 0;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > 8192) {
            await reader.cancel();
            throw unavailable();
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const reply = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.Response;
      if (
        !reply ||
        reply.Error ||
        !Array.isArray(reply.SendStatusSet) ||
        reply.SendStatusSet.length !== 1 ||
        reply.SendStatusSet[0]?.Code !== 'Ok' ||
        reply.SendStatusSet[0]?.PhoneNumber !== phone
      )
        throw unavailable();
    } catch {
      // Provider response, OTP, phone number, secret and request body must never enter logs/errors.
      throw unavailable();
    }
  }
}
