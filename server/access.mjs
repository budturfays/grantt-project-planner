import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE_NAME = 'grantt_session';
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
const noStore = { 'Cache-Control': 'private, no-store' };

export function matches(secret, value) {
  if (!secret || typeof value !== 'string') return false;
  const left = Buffer.from(secret);
  const right = Buffer.from(value);
  return left.length === right.length && timingSafeEqual(left, right);
}

function signature(secret, expires) {
  return createHmac('sha256', secret).update('grantt_session/v1/' + expires).digest('base64url');
}

export function browserUser(request, secret) {
  if (!secret) return false;
  const cookie = request.headers.get('cookie')?.split(';').map(item => item.trim())
    .find(item => item.startsWith(COOKIE_NAME + '='));
  const [expires, mac] = cookie?.slice(COOKIE_NAME.length + 1).split('.') ?? [];
  return /^\d{10}$/.test(expires ?? '') && Number(expires) > Date.now() / 1000 &&
    matches(signature(secret, expires), mac);
}

export function browserLogin(request, secret) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...noStore, Allow: 'GET' } });
  if (!secret) return new Response('Grantt access is not configured.', { status: 503, headers: noStore });
  const authorization = request.headers.get('authorization') ?? '';
  const credentials = authorization.startsWith('Basic ') ? Buffer.from(authorization.slice(6), 'base64').toString('utf8') : '';
  if (!matches('grantt:' + secret, credentials) && !browserUser(request, secret)) {
    return new Response('Sign in with username grantt and your Grantt access key.', {
      status: 401, headers: { ...noStore, 'WWW-Authenticate': 'Basic realm="Grantt", charset="UTF-8"' },
    });
  }
  const draft = new URL(request.url).searchParams.get('draft');
  const next = draft && UUID.test(draft) ? '/?aiDraft=' + draft : '/';
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  const cookie = COOKIE_NAME + '=' + expires + '.' + signature(secret, expires) +
    '; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + SESSION_SECONDS;
  return new Response(null, { status: 303, headers: { ...noStore, Location: next, 'Set-Cookie': cookie } });
}
