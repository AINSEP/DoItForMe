import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const binding = 'desktop:google-calendar';
const authorization = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const revokeEndpoint = 'https://oauth2.googleapis.com/revoke';
const nonce = () => randomBytes(32).toString('base64url');
const fiveMinutes = 300_000;

function equal(actual, expected) {
  const left = Buffer.from(actual ?? '');
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function reply(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'", Connection: 'close',
  });
  response.end(message);
}

async function authorizationCode({ clientId, scopes, openBrowser, signal }) {
  const state = nonce();
  const verifier = nonce();
  let redirect;
  let finish;
  // Resolve failures as data because the callback can settle before the browser launch returns.
  const result = new Promise((resolve) => { finish = resolve; });
  const failed = (error) => finish({ error });
  const server = createServer((request, response) => {
    const host = server.address();
    if (request.method !== 'GET' || !host || request.headers.host !== '127.0.0.1:' + host.port || !request.url?.startsWith('/?')) {
      return reply(response, 400, 'Unexpected request.');
    }
    const url = new URL(request.url ?? '/', redirect);
    if (url.pathname !== '/' || !equal(url.searchParams.get('state'), state)) {
      return reply(response, 400, 'This is not the active sign-in request.');
    }
    const code = url.searchParams.get('code');
    if (!code || url.searchParams.has('error')) {
      reply(response, 400, 'Google sign-in was not completed. Return to Do It For Me.');
      return failed(new Error('Google sign-in was declined.'));
    }
    reply(response, 200, 'Google returned to Do It For Me. Close this tab and check Calendar for the connection status.');
    finish({ code });
  });
  const stop = () => failed(signal.reason);
  signal.addEventListener('abort', stop, { once: true });
  try {
    signal.throwIfAborted();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.removeListener('error', reject);
        server.once('error', failed);
        resolve();
      });
    });
    redirect = 'http://127.0.0.1:' + server.address().port + '/';
    signal.throwIfAborted();
    const url = new URL(authorization);
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '),
      state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      access_type: 'offline', prompt: 'consent select_account',
    });
    await openBrowser(url.href);
    const callback = await result;
    if (callback.error) throw callback.error;
    return { code: callback.code, verifier, redirect };
  } finally {
    signal.removeEventListener('abort', stop);
    server.close();
    server.closeAllConnections();
  }
}

function clientParams(client) {
  return { client_id: client.clientId, ...(client.clientSecret ? { client_secret: client.clientSecret } : {}) };
}

async function exchange(fetch, client, request, signal) {
  const response = await fetch(tokenEndpoint, {
    method: 'POST', body: new URLSearchParams({ ...clientParams(client), ...request }), signal, redirect: 'error',
  });
  if (!response.ok) {
    const raw = await response.json();
    if (raw?.error === 'invalid_grant') return null;
    throw new Error('Google OAuth token exchange failed (HTTP ' + response.status + ').');
  }
  return response.json();
}

function tokensFrom(raw, scopes, previous, rememberSecret) {
  const granted = typeof raw.scope === 'string' ? raw.scope.split(/\s+/u) : previous?.scopes ?? [];
  if (typeof raw.access_token !== 'string' || !Number.isFinite(Number(raw.expires_in)) || Number(raw.expires_in) <= 0 || !scopes.every((scope) => granted.includes(scope))) {
    throw new Error('Google did not issue a token for the requested scope.');
  }
  const refreshToken = raw.refresh_token ?? previous?.refreshToken;
  if (typeof refreshToken !== 'string' || !refreshToken) throw new Error('Google did not grant offline access.');
  rememberSecret(raw.access_token);
  rememberSecret(refreshToken);
  return { accessToken: raw.access_token, refreshToken, scopes: granted, tokenType: 'Bearer',
    expiresAt: new Date(Date.now() + Number(raw.expires_in) * 1000).toISOString() };
}

/** Host adapter implementing GoogleAuthPort. The Calendar API adapter receives only that port. */
export function bindGoogleAuth({ vault, fetch, openBrowser, env, rememberSecret, report }) {
  const file = JSON.parse(readFileSync(new URL('./desktop-oauth.json', import.meta.url), 'utf8'));
  const shipped = { clientId: env.DIFM_GOOGLE_OAUTH_CLIENT_ID || file.clientId, clientSecret: env.DIFM_GOOGLE_OAUTH_CLIENT_SECRET || file.clientSecret || undefined };
  let invalid = false;
  let refreshing;
  const status = () => invalid ? 'expired' : vault.configured({ binding }) ? 'connected' : shipped.clientId ? 'disconnected' : 'unconfigured';

  const signInWith = async (client, scopes, abort) => {
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/u.test(client.clientId)) throw new Error('A Google Desktop OAuth client ID is required.');
    if (client.clientSecret) rememberSecret(client.clientSecret);
    const signal = AbortSignal.any([abort, AbortSignal.timeout(fiveMinutes)]);
    const { code, verifier, redirect } = await authorizationCode({ ...client, scopes, openBrowser, signal });
    const raw = await exchange(fetch, client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect }, signal);
    if (!raw) throw new Error('Google rejected the authorization code.');
    const tokens = tokensFrom(raw, scopes, undefined, rememberSecret);
    const current = await vault.read({ binding });
    await vault.save({ binding, expectedRevision: current?.revision ?? null, signal,
      credentials: { client: { ...client, authMethod: client.clientSecret ? 'client_secret_post' : 'none' }, tokenEndpoint, tokens } });
    invalid = false;
  };
  const getGoogleToken = async (scopes, signal) => {
    if (invalid) return null;
    const current = await vault.read({ binding });
    if (!current || !scopes.every((scope) => current.credentials.tokens.scopes.includes(scope))) return null;
    const { client, tokens } = current.credentials;
    if (Date.parse(tokens.expiresAt) > Date.now() + 60_000) {
      rememberSecret(tokens.accessToken);
      return tokens.accessToken;
    }
    return refreshing ??= (async () => {
      const raw = await exchange(fetch, client, { grant_type: 'refresh_token', refresh_token: tokens.refreshToken ?? '' }, signal);
      if (!raw) { invalid = true; return null; }
      const next = tokensFrom(raw, scopes, tokens, rememberSecret);
      await vault.save({ binding, expectedRevision: current.revision, signal, credentials: { ...current.credentials, tokens: next } });
      return next.accessToken;
    })().finally(() => { refreshing = undefined; });
  };
  const signOut = async () => {
    const current = await vault.read({ binding });
    vault.clear({ binding });
    invalid = false;
    const token = current?.credentials.tokens.refreshToken ?? current?.credentials.tokens.accessToken;
    if (!token) return;
    try {
      const response = await fetch(revokeEndpoint, {
        method: 'POST', body: new URLSearchParams({ token }), signal: AbortSignal.timeout(8_000), redirect: 'error',
      });
      if (!response.ok && response.status !== 400) throw new Error('Google token revocation failed (HTTP ' + response.status + ').');
    } catch (error) { report({ operation: 'calendar.revoke_google_access', error }); }
  };

  return {
    auth: { getGoogleToken, signIn: (scopes, signal) => signInWith(shipped, scopes, signal), signOut },
    signInAdvanced: signInWith, status,
  };
}
