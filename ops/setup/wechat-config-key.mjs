import { prepareWechatConfigKey } from './storage-config-key.mjs';

try {
  if (process.argv.length !== 3) throw new Error();
  const result = await prepareWechatConfigKey(process.argv[2]);
  process.stdout.write(`WeChat configuration key ${result.status}\n`);
} catch {
  process.stderr.write('WeChat configuration key preparation failed\n');
  process.exitCode = 1;
}
