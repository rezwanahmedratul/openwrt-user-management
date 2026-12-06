import crypto from 'node:crypto';

const MAX_JSON_BODY_BYTES = 1024 * 1024; // 1MB

export function computeStrongEtag(content: string): string {
  const digest = crypto.createHash('sha256').update(content, 'utf8').digest('base64url');
  return `"${digest}"`;
}

export function matchesIfNoneMatch(req: Request, etag: string): boolean {
  const header = req.headers.get('if-none-match');
  if (!header) return false;
  if (header.trim() === '*') return true;
  const cleanTarget = etag.replace(/^W\//i, '').trim();
  return header
    .split(',')
    .map((part) => part.trim().replace(/^W\//i, ''))
    .some((tag) => tag === cleanTarget);
}

export function jsonResponse(
  body: unknown,
  options?: { status?: number; headers?: Record<string, string> }
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    Vary: 'Cookie, Authorization',
    ...options?.headers,
  });
  return new Response(JSON.stringify(body), {
    status: options?.status ?? 200,
    headers,
  });
}

export function jsonWithEtag(
  req: Request,
  body: unknown,
  options?: {
    status?: number;
    cacheControl?: string;
    vary?: string;
    headers?: Record<string, string>;
  }
): Response {
  const serialized = JSON.stringify(body);
  const etag = computeStrongEtag(serialized);
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    ETag: etag,
    'Cache-Control': options?.cacheControl ?? 'private, no-cache',
    Vary: options?.vary ?? 'Cookie, Authorization',
    ...options?.headers,
  });

  if (matchesIfNoneMatch(req, etag)) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(serialized, {
    status: options?.status ?? 200,
    headers,
  });
}

export function textWithEtag(
  req: Request,
  text: string,
  options?: {
    status?: number;
    cacheControl?: string;
    vary?: string;
    headers?: Record<string, string>;
  }
): Response {
  const etag = computeStrongEtag(text);
  const headers = new Headers({
    'Content-Type': 'text/plain; charset=utf-8',
    ETag: etag,
    'Cache-Control': options?.cacheControl ?? 'private, no-cache',
    Vary: options?.vary ?? 'Authorization',
    ...options?.headers,
  });

  if (matchesIfNoneMatch(req, etag)) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(text, {
    status: options?.status ?? 200,
    headers,
  });
}

export class PayloadTooLargeError extends Error {
  constructor() {
    super('Request body exceeds maximum size limit');
  }
}

export class InvalidJsonError extends Error {
  constructor() {
    super('Malformed JSON request body');
  }
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new InvalidJsonError();
  } catch (err) {
    if (err instanceof InvalidJsonError) throw err;
    throw new InvalidJsonError();
  }
}
