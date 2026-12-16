import { describe, expect, it, vi } from 'vitest';
import { sanitizeAnalyticsReferrer, storedAnalyticsId, stripAnalyticsPath } from '../services/analyticsPath';
import handler, { MAX_ANALYTICS_BODY_BYTES, forwardAnalytics, validateAnalyticsBody } from '../../api/analytics';

describe('analytics path stripping (M11)', () => {
  it('a page view with ?token=secret#x records only the pathname', () => {
    expect(stripAnalyticsPath('/floor', '?token=secret&x=1', '#section')).toBe('/floor');
    expect(stripAnalyticsPath('/', '?token=secret', '#x')).toBe('/');
    expect(stripAnalyticsPath('/vault/item', '', '')).toBe('/vault/item');
  });

  it('referrers reduce to origin + pathname', () => {
    expect(sanitizeAnalyticsReferrer('https://example.com/page?token=secret#frag')).toBe('https://example.com/page');
    expect(sanitizeAnalyticsReferrer('not a url')).toBe('');
    expect(sanitizeAnalyticsReferrer('')).toBe('');
  });

  it('stored ids survive throwing storage and missing crypto', () => {
    const hostile = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    };
    expect(storedAnalyticsId(hostile, 'k')).toBeTruthy();
    expect(storedAnalyticsId(null, 'k')).toBeTruthy();
    const memory = new Map<string, string>();
    const storage = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); } };
    const first = storedAnalyticsId(storage, 'k');
    expect(storedAnalyticsId(storage, 'k')).toBe(first);
  });
});

describe('analytics proxy hardening (M11)', () => {
  it('validates payload shape and enforces the size cap', () => {
    expect(validateAnalyticsBody(null)).toMatchObject({ ok: false, status: 400 });
    expect(validateAnalyticsBody({})).toMatchObject({ ok: false, status: 400 });
    expect(validateAnalyticsBody({ event: 'page_view' })).toMatchObject({ ok: true });
    const oversized = { event: 'page_view', blob: 'x'.repeat(MAX_ANALYTICS_BODY_BYTES) };
    expect(validateAnalyticsBody(oversized)).toMatchObject({ ok: false, status: 413 });
  });

  it('a dead upstream returns a clean 502 JSON, never a throw', async () => {
    const deadFetch = vi.fn(async () => { throw new Error('ECONNREFUSED'); });
    const result = await forwardAnalytics({ event: 'page_view' }, {}, deadFetch as never);
    expect(result.status).toBe(502);
    expect(JSON.parse(result.body)).toEqual({ error: 'Analytics upstream unavailable' });
  });

  it('an upstream 500 becomes 502 with the upstream status noted', async () => {
    const failingFetch = vi.fn(async () => new Response('boom', { status: 500 }));
    const result = await forwardAnalytics({ event: 'page_view' }, {}, failingFetch as never);
    expect(result.status).toBe(502);
    expect(JSON.parse(result.body)).toMatchObject({ upstream_status: 500 });
  });

  it('a hung upstream times out into 502', async () => {
    const hungFetch = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const result = await forwardAnalytics({ event: 'page_view' }, {}, hungFetch as never, 20);
    expect(result.status).toBe(502);
  });

  it('source fields are overridden server-side', async () => {
    let sentBody = '';
    const okFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      sentBody = String(init?.body ?? '');
      return new Response('{"ok":true}', { status: 200 });
    });
    const result = await forwardAnalytics({ event: 'page_view', source_product: 'spoofed' }, {}, okFetch as never);
    expect(result.status).toBe(200);
    expect(JSON.parse(sentBody).source_product).toBe('xfactor-os');
  });

  it('handler rejects non-POST and unconfigured deployments cleanly', async () => {
    const makeRes = () => {
      const res: Record<string, unknown> = { statusCode: 0, payload: undefined as unknown };
      res.status = (code: number) => { res.statusCode = code; return res; };
      res.json = (payload: unknown) => { res.payload = payload; return res; };
      res.setHeader = () => res;
      res.send = (payload: unknown) => { res.payload = payload; return res; };
      return res;
    };
    const getRes = makeRes();
    await handler({ method: 'GET', headers: {}, body: {} }, getRes);
    expect(getRes.statusCode).toBe(405);

    const savedKey = process.env.PLANETX_ANALYTICS_INGEST_KEY;
    const savedOidc = process.env.VERCEL_OIDC_TOKEN;
    delete process.env.PLANETX_ANALYTICS_INGEST_KEY;
    delete process.env.VERCEL_OIDC_TOKEN;
    try {
      const unconfiguredRes = makeRes();
      await handler({ method: 'POST', headers: {}, body: { event: 'page_view' } }, unconfiguredRes);
      expect(unconfiguredRes.statusCode).toBe(503);
    } finally {
      if (savedKey !== undefined) process.env.PLANETX_ANALYTICS_INGEST_KEY = savedKey;
      if (savedOidc !== undefined) process.env.VERCEL_OIDC_TOKEN = savedOidc;
    }
  });
});
