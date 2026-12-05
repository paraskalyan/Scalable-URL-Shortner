import { isIP } from 'node:net';
import { z } from 'zod';

const list = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
function validOrigin(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}
function validProxy(value: string) {
  const [ip, bits, ...rest] = value.split('/');
  const family = isIP(ip);
  return (
    family !== 0 &&
    rest.length === 0 &&
    (bits === undefined ||
      (/^\d+$/.test(bits) && Number(bits) <= (family === 4 ? 32 : 128)))
  );
}
const positive = (fallback: number) =>
  z.coerce.number().int().min(1).max(2147483647).default(fallback);
const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z
    .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'])
    .default('info'),
  CORS_ORIGINS: list.pipe(z.array(z.string().refine(validOrigin))),
  TRUSTED_PROXIES: list.pipe(z.array(z.string().refine(validProxy))),
  BODY_LIMIT_BYTES: positive(1048576),
  REQUEST_TIMEOUT_MS: positive(30000),
  HANDLER_TIMEOUT_MS: positive(10000),
});
export type Environment = z.infer<typeof schema>;
export function readEnvironment(input: NodeJS.ProcessEnv): Environment {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error(
      'Invalid configuration fields: ' +
        result.error.issues.map((issue) => issue.path.join('.')).join(', '),
    );
  }
  return result.data;
}
