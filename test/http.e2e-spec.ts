import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { IsString } from 'class-validator';
import { NEVER } from 'rxjs';
import { createApp } from '../src/bootstrap';
import { readEnvironment } from '../src/config/environment';

class Sample {
  @IsString() value!: string;
}
@Controller('fixture')
class Fixture {
  @Post() echo(@Body() body: Sample) {
    return body;
  }
  @Get('slow') slow() {
    return NEVER;
  }
  @Get('failure') failure() {
    throw new Error('private detail');
  }
}
@Module({ controllers: [Fixture] })
class FixtureModule {}
describe('HTTP setup', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createApp(
      readEnvironment({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        BODY_LIMIT_BYTES: '128',
        HANDLER_TIMEOUT_MS: '50',
        CORS_ORIGINS: 'https://example.org',
      }),
      [FixtureModule],
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });
  afterAll(async () => {
    await app?.close();
  });
  const url = '/api/v1/fixture';
  it('validates and versions routes', async () => {
    const response = await app.inject({
      method: 'POST',
      url,
      payload: { value: 'ok' },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ value: 'ok' });
    for (const payload of [{ value: 1 }, { value: 'ok', role: 'admin' }]) {
      expect(
        (await app.inject({ method: 'POST', url, payload })).statusCode,
      ).toBe(400);
    }
    const docs = await app.inject('/docs-json');
    expect(docs.json().paths[url].post).toBeDefined();
  });
  it('handles parser errors and body limits', async () => {
    for (const [payload, status] of [
      ['{', 400],
      [JSON.stringify({ value: 'x'.repeat(140) }), 413],
    ] as const) {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': 'application/json' },
        payload,
      });
      expect(res.statusCode).toBe(status);
      expect(res.json().requestId).toBe(res.headers['x-request-id']);
    }
  });
  it('applies deadlines and hides internal details', async () => {
    expect((await app.inject(url + '/slow')).statusCode).toBe(504);
    const res = await app.inject(url + '/failure');
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('private detail');
  });
  it('applies headers, allowlist and request IDs to missing routes', async () => {
    const res = await app.inject({
      url: '/missing',
      headers: { origin: 'https://example.org', 'x-request-id': 'demo-1' },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      requestId: 'demo-1',
      status: 404,
      code: 'NOT_FOUND',
    });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe(
      'https://example.org',
    );
    const denied = await app.inject({
      url: '/missing',
      headers: { origin: 'https://elsewhere.org', 'x-request-id': 'bad id' },
    });
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    expect(denied.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
it('rejects invalid configuration without printing values', () => {
  expect(() =>
    readEnvironment({
      NODE_ENV: 'production',
      TRUSTED_PROXIES: 'private-value',
    }),
  ).toThrow(/^Invalid configuration fields: TRUSTED_PROXIES/);
});
it('keeps documentation private in production', async () => {
  const app = await createApp(
    readEnvironment({ NODE_ENV: 'production', LOG_LEVEL: 'silent' }),
  );
  try {
    await app.init();
    for (const url of ['/docs', '/docs-json'])
      expect((await app.inject(url)).statusCode).toBe(404);
  } finally {
    await app.close();
  }
});
