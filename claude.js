// Pantry Chef — server function that talks to Claude for the web app.
// Runs on Vercel (or `vercel dev` locally). Your API key stays here, never in the browser.
//
// Settings live in ../config.json (the "server" section). If that file is missing,
// it is created with defaults when the file system allows it; otherwise built-in
// defaults are used. Every run logs which config file it is using.

import fs from 'node:fs';
import path from 'node:path';

const CONFIG_PATH = path.resolve(process.cwd(), 'config.json');

const DEFAULTS = {
  client: { apiEndpoint: 'api/claude' },
  server: {
    anthropicApiUrl: 'https://api.anthropic.com/v1/messages',
    anthropicVersion: '2023-06-01',
    models: {
      quick: 'claude-haiku-5-5',
      default: 'claude-sonnet-5-5',
      complex: 'claude-opus-5-5'
    },
    maxTokens: { quick: 2000, default: 6000, complex: 8000 },
    allowedOrigins: [],
    rateLimitPerMinute: 40,
    maxImages: 6,
    maxImageBytes: 5000000,
    maxPromptChars: 40000
  }
};

function loadConfig() {
  let note = '';
  let file = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try { file = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')); }
    catch (e) { note = ' (could not parse it; using built-in defaults)'; }
  } else {
    try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULTS, null, 2) + '\n'); note = ' (was missing; created with defaults)'; }
    catch (e) { note = ' (missing and read-only; using built-in defaults)'; }
  }
  console.log(`[pantry-chef] Using config file: ${CONFIG_PATH}${note}`);
  const s = { ...DEFAULTS.server, ...(file.server || {}) };
  s.models = { ...DEFAULTS.server.models, ...((file.server || {}).models || {}) };
  s.maxTokens = { ...DEFAULTS.server.maxTokens, ...((file.server || {}).maxTokens || {}) };
  return s;
}

const hits = new Map(); // simple per-instance rate limit: ip -> [timestamps]
function limited(ip, perMinute) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > perMinute;
}

function extractJSON(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  const c = t.indexOf('['), d = t.lastIndexOf(']');
  if (c >= 0 && d > c) { try { return JSON.parse(t.slice(c, d + 1)); } catch (e) {} }
  return undefined;
}

async function callClaude(cfg, key, tier, prompt, images, nudge) {
  const content = images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } }));
  content.push({ type: 'text', text: nudge ? prompt + '\n\nYour last reply was not valid JSON. Reply with ONLY the JSON object.' : prompt });
  const r = await fetch(cfg.anthropicApiUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': cfg.anthropicVersion },
    body: JSON.stringify({
      model: cfg.models[tier],
      max_tokens: cfg.maxTokens[tier],
      system: 'You are the engine behind Pantry Chef, a cooking app. Reply with only valid JSON in the exact shape requested. No prose, no code fences.',
      messages: [{ role: 'user', content }]
    })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(j?.error?.message || `Claude API error ${r.status}`);
    err.status = r.status === 429 || r.status === 529 ? 429 : 502;
    throw err;
  }
  return (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}

export default async function handler(req, res) {
  const cfg = loadConfig();
  const origin = req.headers.origin || '';
  if (cfg.allowedOrigins.length && origin && !cfg.allowedOrigins.includes(origin)) {
    return res.status(403).json({ error: 'This site is not allowed to use the API.' });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set on the server.' });

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  if (limited(ip, cfg.rateLimitPerMinute)) return res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const prompt = String(body.prompt || '');
  const images = Array.isArray(body.images) ? body.images : [];
  const tier = ['quick', 'default', 'complex'].includes(body.tier) ? body.tier : 'default';
  if (!prompt || prompt.length > cfg.maxPromptChars) return res.status(400).json({ error: 'Missing or oversized prompt.' });
  if (images.length > cfg.maxImages) return res.status(400).json({ error: `At most ${cfg.maxImages} photos per request.` });
  if (images.some(i => typeof i !== 'string' || i.length * 0.75 > cfg.maxImageBytes)) return res.status(400).json({ error: 'A photo is too large.' });

  try {
    let text = await callClaude(cfg, key, tier, prompt, images, false);
    let value = extractJSON(text);
    if (value === undefined) {
      text = await callClaude(cfg, key, tier, prompt, images, true);
      value = extractJSON(text);
    }
    if (value === undefined) return res.status(502).json({ error: 'The AI reply could not be read. Please try again.' });
    return res.status(200).json({ value });
  } catch (e) {
    console.error('[pantry-chef]', e.message);
    return res.status(e.status || 500).json({ error: e.status === 429 ? 'The AI is busy. Try again in a moment.' : e.message });
  }
}
