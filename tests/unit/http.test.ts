import { describe, expect, it } from 'vitest';
import { hostCookie } from '@/lib/http/cookies';
import { MAX_BODY_BYTES, refusal } from '@/lib/http/request-guard';
import { areaOf, securityHeaders } from '@/lib/http/security-headers';

const live = { nonce: 'abc', https: true, development: false };
const policy = (situation = live) => securityHeaders('page', situation)['Content-Security-Policy']!;

describe('security headers', () => {
  it('a page runs only our scripts, and nothing may frame it', () => {
    expect(policy()).toBe(
      "default-src 'none'; script-src 'self' 'nonce-abc' 'strict-dynamic'; " +
        "style-src 'self' 'nonce-abc'; style-src-attr 'unsafe-hashes' " +
        "'sha256-qEKUM5Nf3NMojcHSmLZ+c8ntxh6x/5XWh7iOAHlGAkI='; img-src 'self'; font-src 'self'; connect-src 'self'; " +
        "manifest-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; " +
        "base-uri 'none'; form-action 'self'; upgrade-insecure-requests",
    );
  });

  it('only development loosens the rules', () => {
    for (const https of [true, false]) {
      expect(policy({ ...live, https })).not.toMatch(/unsafe-(inline|eval)/);
    }
    expect(policy({ ...live, development: true })).toContain("'unsafe-eval'");
  });

  it('asks for https for ever only when the public address has https', () => {
    const local = securityHeaders('page', { ...live, https: false });
    expect(local).not.toHaveProperty('Strict-Transport-Security');
    expect(local['Content-Security-Policy']).not.toContain('upgrade-insecure-requests');
    expect(securityHeaders('api', live)['Strict-Transport-Security']).toMatch(/^max-age=\d{8}; /);
  });

  it('pages and API answers are not stored; files of the build may be', () => {
    const store = (path: string) => securityHeaders(areaOf(path), live)['Cache-Control'];
    for (const path of ['/', '/api', '/api/x', '/apix']) expect(store(path)).toContain('no-store');
    expect(store('/_next/static/a.js')).toBeUndefined();
    expect(['/api/x', '/apix', '/_next/x'].map(areaOf)).toEqual(['api', 'page', 'file']);
  });
});

describe('requests that change something', () => {
  const APP = 'https://crm.example.com';
  const ask = (headers: Record<string, string>, method = 'POST') =>
    refusal({ method, headers: new Headers(headers) }, APP);

  it.each([
    [{ origin: APP }, null],
    [{ origin: APP, cookie: 'a=b' }, null],
    [{ 'sec-fetch-site': 'same-origin', cookie: 'a=b' }, null],
    [{}, null], // a webhook: a server without cookies
    [{ origin: 'https://evil.example' }, 403],
    [{ origin: 'https://evil.example', host: 'evil.example' }, 403],
    [{ origin: 'https://sub.crm.example.com' }, 403],
    [{ origin: 'http://crm.example.com' }, 403],
    [{ origin: `${APP}.evil.example` }, 403],
    [{ origin: 'null' }, 403],
    [{ 'sec-fetch-site': 'same-site' }, 403],
    [{ 'sec-fetch-site': 'none' }, 403],
    [{ cookie: 'a=b' }, 403],
  ])('%j gives %s', (headers, status) => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(ask(headers as Record<string, string>, method)).toBe(status);
    }
  });

  it('reading is allowed from everywhere, for example by a link', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect(ask({ origin: 'https://evil.example', cookie: 'a=b' }, method)).toBeNull();
    }
  });

  it('refuses a body that is too large or has no known size', () => {
    expect(ask({ 'content-length': String(MAX_BODY_BYTES) })).toBeNull();
    expect(ask({ 'content-length': String(MAX_BODY_BYTES + 1) })).toBe(413);
    expect(ask({ 'transfer-encoding': 'chunked' })).toBe(411);
  });
});

it('a cookie is for this host only and hidden from scripts, if nobody says otherwise', () => {
  expect(hostCookie('session', 'x', { maxAgeSeconds: 60 })).toEqual({
    name: '__Host-crm-session',
    value: 'x',
    path: '/',
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 60,
  });
  expect(hostCookie('theme', 'dark', { readableByScripts: true }).httpOnly).toBe(false);
  expect(hostCookie('admin', 'x', { sameSite: 'strict' }).sameSite).toBe('strict');
});
