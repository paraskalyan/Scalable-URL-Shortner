import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Options } from 'pino-http';
import type { Environment } from '../../config/environment';

const ids = new WeakMap<IncomingMessage, string>();
export function requestId(req: IncomingMessage) {
  const known = ids.get(req);
  if (known) return known;
  const incoming = req.headers['x-request-id'];
  const id =
    typeof incoming === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(incoming)
      ? incoming
      : randomUUID();
  ids.set(req, id);
  return id;
}
export function httpLogger(env: Environment): Options {
  return {
    level: env.LOG_LEVEL,
    genReqId: requestId,
    wrapSerializers: false,
    serializers: {
      req: (req) => ({ id: requestId(req), method: req.method }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
    redact: {
      paths: [
        'password',
        'token',
        'authorization',
        'cookie',
        '*.password',
        '*.token',
        'req.headers',
        'req.body',
        'res.headers',
      ],
      remove: true,
    },
    ...(env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty' } }
      : {}),
  };
}
