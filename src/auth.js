import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { URL } from 'node:url';
import axios from 'axios';
import open from 'open';
import { config, assertCredentials } from './config.js';

const TOKEN_URL = `${config.apiBase}/oauth/token`;
const AUTHORIZE_URL = `${config.authBase}/authorize`;
const REFRESH_LEEWAY_MS = 60_000;

export async function getAccessToken() {
  assertCredentials();
  let tokens = await loadTokens();

  if (!tokens) {
    tokens = await runInteractiveFlow();
    await saveTokens(tokens);
    return tokens.access_token;
  }

  if (Date.now() >= tokens.expires_at - REFRESH_LEEWAY_MS) {
    tokens = await refresh(tokens.refresh_token);
    await saveTokens(tokens);
  }

  return tokens.access_token;
}

async function loadTokens() {
  try {
    const raw = await fs.readFile(config.tokensPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed.access_token || !parsed.refresh_token || !parsed.expires_at) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function saveTokens(tokens) {
  await fs.mkdir(path.dirname(config.tokensPath), { recursive: true });
  const tmpPath = `${config.tokensPath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  await fs.rename(tmpPath, config.tokensPath);
}

function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generatePkce() {
  const verifier = base64url(crypto.randomBytes(64));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

async function runInteractiveFlow() {
  const { verifier, challenge } = generatePkce();
  const state = base64url(crypto.randomBytes(16));

  const authUrl = new URL(AUTHORIZE_URL);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', config.redirectUri);
  authUrl.searchParams.set('scope', config.scopes.join(' '));
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', state);

  const code = await waitForCallback(state);

  const tokenResponse = await postToken({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: config.redirectUri,
  });

  return tokenResponseToTokens(tokenResponse);

  async function waitForCallback(expectedState) {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const reqUrl = new URL(req.url, config.redirectUri);
        if (reqUrl.pathname !== '/callback') {
          res.writeHead(404).end('Not found');
          return;
        }
        const receivedState = reqUrl.searchParams.get('state');
        const code = reqUrl.searchParams.get('code');
        const error = reqUrl.searchParams.get('error');

        const respond = (status, body) => {
          res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(body);
        };

        if (error) {
          respond(400, `<h1>Authorization failed</h1><p>${escapeHtml(error)}</p>`);
          server.close();
          reject(new Error(`OAuth error: ${error}`));
          return;
        }
        if (!code || receivedState !== expectedState) {
          respond(400, '<h1>Invalid callback</h1><p>Missing code or state mismatch.</p>');
          server.close();
          reject(new Error('OAuth callback missing code or state mismatch.'));
          return;
        }

        respond(
          200,
          '<h1>Canva tool authorized.</h1><p>You can close this tab and return to your terminal.</p>',
        );
        server.close();
        resolve(code);
      });

      server.on('error', reject);
      server.listen(config.redirectPort, '127.0.0.1', () => {
        console.log(`Opening browser to authorize Canva access (listening on ${config.redirectUri})...`);
        open(authUrl.toString()).catch(() => {
          console.log(`If the browser did not open, visit:\n${authUrl.toString()}`);
        });
      });
    });
  }
}

async function refresh(refreshToken) {
  const data = await postToken({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  return tokenResponseToTokens(data);
}

async function postToken(params) {
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  try {
    const res = await axios.post(TOKEN_URL, new URLSearchParams(params).toString(), {
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    return res.data;
  } catch (err) {
    const detail = err.response?.data ? JSON.stringify(err.response.data) : err.message;
    throw new Error(`Canva token request failed: ${detail}`);
  }
}

function tokenResponseToTokens(data) {
  const expiresInMs = (data.expires_in ?? 3600) * 1000;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + expiresInMs,
  };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
