/// <reference types="node" />

/**
 * PlanetX analytics proxy (Phase 2, M11).
 *
 * Hardened forwarding to the Supabase ingest function: payload size
 * cap, upstream timeout, and a clean 502 JSON on any upstream failure
 * — never an unhandled rejection or a platform 500 page. Source
 * fields are always overridden server-side so clients cannot spoof
 * another product's analytics.
 */

const INGEST_URL = 'https://lufvkrnwqbqdaqcgljxt.supabase.co/functions/v1/planetx-analytics-ingest'

export const MAX_ANALYTICS_BODY_BYTES = 32 * 1024
export const ANALYTICS_UPSTREAM_TIMEOUT_MS = 5000

export type AnalyticsBodyValidation =
  | { ok: true; body: Record<string, unknown>; serializedBytes: number }
  | { ok: false; status: 400 | 413; error: string }

export function validateAnalyticsBody(body: unknown): AnalyticsBodyValidation {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Analytics payload must be a JSON object' }
  }
  const record = body as Record<string, unknown>
  if (typeof record.event !== 'string' || !record.event) {
    return { ok: false, status: 400, error: 'Analytics payload requires an event name' }
  }
  const serializedBytes = Buffer.byteLength(JSON.stringify(record), 'utf8')
  if (serializedBytes > MAX_ANALYTICS_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Analytics payload exceeds the size cap' }
  }
  return { ok: true, body: record, serializedBytes }
}

export interface AnalyticsForwardResult {
  status: number
  body: string
}

/** Forward one validated payload upstream; failures become a clean 502. */
export async function forwardAnalytics(
  body: Record<string, unknown>,
  headers: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = ANALYTICS_UPSTREAM_TIMEOUT_MS,
): Promise<AnalyticsForwardResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const upstream = await fetchImpl(INGEST_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...body, source_product: 'xfactor-os', source_surface: 'web-app' }),
      signal: controller.signal,
    })
    const text = await upstream.text()
    if (!upstream.ok) {
      return { status: 502, body: JSON.stringify({ error: 'Analytics upstream unavailable', upstream_status: upstream.status }) }
    }
    return { status: upstream.status, body: text }
  } catch {
    return { status: 502, body: JSON.stringify({ error: 'Analytics upstream unavailable' }) }
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const validation = validateAnalyticsBody(req.body)
  if (!validation.ok) return res.status(validation.status).json({ error: validation.error })
  const key = process.env.PLANETX_ANALYTICS_INGEST_KEY
  const oidc = String(req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || '')
  if (!key && !oidc) return res.status(503).json({ error: 'Analytics is not configured' })
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (key) headers['X-PlanetX-Analytics-Key'] = key
  if (oidc) headers.Authorization = `Bearer ${oidc}`
  const result = await forwardAnalytics(validation.body, headers)
  return res.status(result.status).setHeader('Content-Type', 'application/json').send(result.body)
}
