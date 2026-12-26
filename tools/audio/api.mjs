// ElevenLabs API helper. Loads the key from the repo's .env at runtime and
// sends it only in the xi-api-key header. Never prints it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://api.elevenlabs.io';

let key = null;
function apiKey() {
  if (key) return key;
  const env = readFileSync(path.join(ROOT, '.env'), 'utf8');
  for (const line of env.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ELEVEN_LABS_API_KEY\s*=\s*(.*)\s*$/.exec(line);
    if (m) key = m[1].replace(/^['"]|['"]$/g, '').trim();
  }
  if (!key) throw new Error('ELEVEN_LABS_API_KEY not found in .env');
  return key;
}

function scrub(s) {
  return key ? String(s).split(key).join('[key]') : String(s);
}

export async function api(method, route, { query, body } = {}) {
  const url = new URL(BASE + route);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method,
    headers: { 'xi-api-key': apiKey(), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = scrub(await res.text()).slice(0, 600);
    const err = new Error(`HTTP ${res.status} ${method} ${route}: ${text}`);
    err.status = res.status;
    throw err;
  }
  return res;
}

export async function getJson(route, query) {
  return (await api('GET', route, { query })).json();
}

export async function postAudio(route, body, query) {
  const res = await api('POST', route, { body, query });
  return {
    bytes: Buffer.from(await res.arrayBuffer()),
    characterCost: Number(res.headers.get('character-cost') ?? NaN),
  };
}

export async function subscription() {
  const s = await getJson('/v1/user/subscription');
  return {
    tier: s.tier,
    status: s.status,
    used: s.character_count,
    limit: s.character_limit,
    remaining: s.character_limit - s.character_count,
    canExtend: s.can_extend_character_limit,
    maxCreditExtension: s.max_credit_limit_extension,
    overage: s.current_overage ?? null,
    resetUnix: s.next_character_count_reset_unix,
  };
}
