import pino from 'pino';
import { env, isProd, isTest } from './env';

export const logger = pino({
  level: env.LOG_LEVEL ?? (isTest ? 'silent' : isProd ? 'info' : 'debug'),
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'req.headers["x-csrf-token"]',
      '*.password',
      '*.passwordHash',
      '*.token',
    ],
    remove: true,
  },
  ...(isProd || isTest
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
        },
      }),
});
