import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';

const REDIRECT_PORT = Number(process.env.CANVA_REDIRECT_PORT || 8765);

export const config = {
  clientId: process.env.CANVA_CLIENT_ID,
  clientSecret: process.env.CANVA_CLIENT_SECRET,
  redirectPort: REDIRECT_PORT,
  redirectUri: `http://127.0.0.1:${REDIRECT_PORT}/callback`,
  tokensPath: path.join(os.homedir(), '.canva-tool', 'tokens.json'),
  apiBase: 'https://api.canva.com/rest/v1',
  authBase: 'https://www.canva.com/api/oauth',
  scopes: ['asset:read', 'asset:write', 'design:meta:read', 'design:content:write'],
  maxImageBytes: 50 * 1024 * 1024,
  minDimension: 40,
  maxDimension: 8000,
};

export function assertCredentials() {
  if (!config.clientId || !config.clientSecret) {
    throw new Error(
      'Missing CANVA_CLIENT_ID or CANVA_CLIENT_SECRET. Copy .env.example to .env and fill in your Canva integration credentials.',
    );
  }
}
