/**
 * Cookies, Crafts & Coffee RSVP server.
 * Start with: npm start
 * Invitation: http://127.0.0.1:3000
 * Host list:  http://127.0.0.1:3000/admin.html
 * Host code:  data/host-code.txt, or the ORGANIZER_CODE environment variable.
 */

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');

const { readData, writeData, usingBlob } = require('./lib/store');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const CODE_PATH = path.join(DATA_DIR, 'host-code.txt');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.VERCEL ? '0.0.0.0' : '127.0.0.1';

const WORDS = ['holly', 'cocoa', 'spruce', 'cookie', 'candle', 'winter', 'nutmeg', 'ribbon', 'pine', 'star', 'berry', 'hearth'];

function randInt(max) {
  if (typeof crypto.randomInt === 'function') return crypto.randomInt(0, max);
  return crypto.randomBytes(4).readUInt32BE(0) % max;
}

function readOrganizerCode() {
  const fromEnv = process.env.ORGANIZER_CODE && process.env.ORGANIZER_CODE.trim();
  if (fromEnv) return fromEnv;
  try {
    const existing = fs.readFileSync(CODE_PATH, 'utf8').trim();
    if (existing) return existing;
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(err);
  }
  if (process.env.VERCEL) {
    console.error('ORGANIZER_CODE is not set. The host list will stay locked.');
    return '';
  }
  const code = `${WORDS[randInt(WORDS.length)]}-${WORDS[randInt(WORDS.length)]}-${randInt(90) + 10}`;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CODE_PATH, `${code}\n`, { mode: 0o600 });
  } catch (err) {
    console.error('Could not save the host code.', err);
  }
  return code;
}

const ORGANIZER_CODE = readOrganizerCode();

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data:",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  };
}

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...securityHeaders(),
  });
  res.end(body);
}

function sendText(res, status, message) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...securityHeaders(),
  });
  res.end(message);
}

function contentType(file) {
  return {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.txt': 'text/plain; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
  }[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function safeFile(pathname) {
  const rel = (pathname === '/' ? 'index.html' : pathname).replace(/^\/+/, '');
  if (!rel || rel.includes('\0') || rel.includes('\\')) return null;
  const file = path.resolve(PUBLIC_DIR, rel);
  const root = path.resolve(PUBLIC_DIR);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return file;
}

async function serve404(res) {
  try {
    const data = await fs.promises.readFile(path.join(PUBLIC_DIR, '404.html'));
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Length': data.length,
      ...securityHeaders(),
    });
    res.end(data);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

async function serveStatic(res, pathname, headOnly) {
  const file = safeFile(pathname);
  if (!file) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  try {
    const stat = await fs.promises.stat(file);
    if (!stat.isFile()) {
      await serve404(res);
      return;
    }
    const data = await fs.promises.readFile(file);
    const cache = 'no-cache';
    res.writeHead(200, {
      'Content-Type': contentType(file),
      'Content-Length': data.length,
      'Cache-Control': cache,
      ...securityHeaders(),
    });
    res.end(headOnly ? undefined : data);
  } catch (err) {
    if (err.code === 'ENOENT') {
      await serve404(res);
      return;
    }
    throw err;
  }
}

function clean(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanBlock(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

function validate(body) {
  const name = clean(body.name, 80);
  const email = clean(body.email, 120);
  const attendingRaw = clean(body.attending, 8).toLowerCase();
  let companions = clean(body.companions, 200);
  let dietary = clean(body.dietary, 240);
  const note = cleanBlock(body.note, 600);

  if (name.length < 2) return { error: 'Tell us the name to put on your seat.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Add an email so we can send a reminder.' };
  }
  if (attendingRaw !== 'yes' && attendingRaw !== 'no') {
    return { error: 'Let us know if you can come.' };
  }

  const attending = attendingRaw === 'yes';
  let partySize = 0;
  if (attending) {
    partySize = Number(body.partySize);
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 6) {
      return { error: 'Choose how many seats to save, up to 6.' };
    }
  } else {
    companions = '';
    dietary = '';
  }

  return { value: { name, email, attending, partySize, companions, dietary, note } };
}

function summarize(rsvps) {
  let seats = 0;
  let parties = 0;
  let regrets = 0;
  rsvps.forEach((rsvp) => {
    if (rsvp.attending) {
      parties += 1;
      seats += rsvp.partySize;
    } else {
      regrets += 1;
    }
  });
  return { replies: rsvps.length, parties, seats, regrets };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  const length = Math.max(left.length, right.length, 1);
  const x = Buffer.alloc(length);
  const y = Buffer.alloc(length);
  left.copy(x);
  right.copy(y);
  return crypto.timingSafeEqual(x, y) && left.length === right.length;
}

function authed(req) {
  if (!ORGANIZER_CODE) return false;
  return safeEqual(req.headers['x-organizer-key'] || '', ORGANIZER_CODE);
}

let chain = Promise.resolve();

function withData(mutator) {
  const run = chain.then(async () => {
    const data = await readData();
    const result = await mutator(data);
    if (result && result.save) await writeData(data);
    return result;
  });
  chain = run.then(() => undefined, () => undefined);
  return run;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 20_000) {
        reject(Object.assign(new Error('too big'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const type = String(req.headers['content-type'] || '');
      if (type.includes('application/json')) {
        if (!raw) {
          resolve({});
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            reject(Object.assign(new Error('bad json'), { status: 400 }));
            return;
          }
          resolve(parsed);
        } catch {
          reject(Object.assign(new Error('bad json'), { status: 400 }));
        }
        return;
      }
      resolve(Object.fromEntries(new URLSearchParams(raw)));
    });
    req.on('error', reject);
  });
}

function wantsHtml(req) {
  const type = String(req.headers['content-type'] || '');
  const accept = String(req.headers.accept || '');
  return type.includes('application/x-www-form-urlencoded') && !accept.includes('application/json');
}

function clientIp(req) {
  return req.socket.remoteAddress || 'local';
}

const buckets = new Map();

function limited(ip, action, limit, windowMs) {
  const key = `${action}:${ip}`;
  const now = Date.now();
  const recent = (buckets.get(key) || []).filter((stamp) => now - stamp < windowMs);
  recent.push(now);
  buckets.set(key, recent);
  return recent.length > limit;
}

function redirectThanks(res, { name, attending, updated }) {
  const target = `/thanks.html?going=${attending ? 'yes' : 'no'}&updated=${updated ? '1' : '0'}&name=${encodeURIComponent(name)}`;
  res.writeHead(303, {
    Location: target,
    'Cache-Control': 'no-store',
    ...securityHeaders(),
  });
  res.end();
}

function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return crypto.randomBytes(16).toString('hex');
}

async function handleApi(req, res, pathname) {
  if (pathname === '/api/summary' && req.method === 'GET') {
    const result = await withData(async (data) => ({ save: false, summary: summarize(data.rsvps) }));
    sendJSON(res, 200, { ok: true, summary: result.summary });
    return;
  }

  if (pathname === '/api/rsvp' && req.method === 'POST') {
    if (limited(clientIp(req), 'rsvp', 10, 10 * 60 * 1000)) {
      sendJSON(res, 429, { ok: false, error: 'Too many replies from here. Wait a few minutes and try again.' });
      return;
    }
    const body = await readBody(req);
    if (clean(body.ccc_trap, 80)) {
      sendJSON(res, 400, { ok: false, error: 'Something did not look right. Please try again.' });
      return;
    }
    const parsed = validate(body);
    if (parsed.error) {
      if (wantsHtml(req)) {
        sendText(res, 400, parsed.error);
        return;
      }
      sendJSON(res, 400, { ok: false, error: parsed.error });
      return;
    }
    const saved = await withData(async (data) => {
      const { value } = parsed;
      const key = value.email.toLowerCase();
      const index = data.rsvps.findIndex((item) => String(item.email).toLowerCase() === key);
      if (index === -1 && data.rsvps.length >= 500) {
        return { save: false, full: true };
      }
      const now = new Date().toISOString();
      let updated = false;
      let record;
      if (index >= 0) {
        const prev = data.rsvps[index];
        record = {
          id: prev.id,
          createdAt: prev.createdAt,
          ...value,
          updatedAt: now,
        };
        data.rsvps[index] = record;
        updated = true;
      } else {
        record = { id: newId(), ...value, createdAt: now, updatedAt: now };
        data.rsvps.push(record);
      }
      return { save: true, updated, record, summary: summarize(data.rsvps) };
    });
    if (saved.full) {
      sendJSON(res, 429, { ok: false, error: 'The list is full. Please write the host.' });
      return;
    }
    console.log(`RSVP ${saved.updated ? 'updated' : 'saved'} (${saved.record.attending ? 'yes' : 'no'}, party ${saved.record.partySize})`);
    if (wantsHtml(req)) {
      redirectThanks(res, {
        name: saved.record.name,
        attending: saved.record.attending,
        updated: saved.updated,
      });
      return;
    }
    sendJSON(res, 200, {
      ok: true,
      updated: saved.updated,
      rsvp: saved.record,
      summary: saved.summary,
    });
    return;
  }

  if (pathname === '/api/admin/unlock' && req.method === 'POST') {
    if (limited(clientIp(req), 'unlock', 8, 10 * 60 * 1000)) {
      sendJSON(res, 429, { ok: false, error: 'Too many tries. Wait a few minutes.' });
      return;
    }
    const body = await readBody(req);
    if (!ORGANIZER_CODE || !safeEqual(clean(body.code, 80), ORGANIZER_CODE)) {
      sendJSON(res, 401, { ok: false, error: 'That code did not open the list.' });
      return;
    }
    sendJSON(res, 200, { ok: true });
    return;
  }

  const adminList = pathname === '/api/admin/rsvps';
  const adminDelete = pathname.match(/^\/api\/admin\/rsvps\/([A-Za-z0-9-]{8,40})$/);

  if ((adminList && req.method === 'GET') || (adminDelete && req.method === 'DELETE')) {
    if (!authed(req)) {
      sendJSON(res, 401, { ok: false, error: 'The host code is needed for this page.' });
      return;
    }
    if (adminList) {
      const result = await withData(async (data) => ({
        save: false,
        rsvps: [...data.rsvps].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
        summary: summarize(data.rsvps),
      }));
      sendJSON(res, 200, { ok: true, rsvps: result.rsvps, summary: result.summary });
      return;
    }
    const removed = await withData(async (data) => {
      const before = data.rsvps.length;
      data.rsvps = data.rsvps.filter((item) => item.id !== adminDelete[1]);
      return { save: data.rsvps.length !== before, removed: data.rsvps.length !== before, summary: summarize(data.rsvps) };
    });
    if (!removed.removed) {
      sendJSON(res, 404, { ok: false, error: 'That reply is already gone.' });
      return;
    }
    sendJSON(res, 200, { ok: true, summary: removed.summary });
    return;
  }

  sendJSON(res, 404, { ok: false, error: 'Not found' });
}

async function handle(req, res) {
  let url;
  try {
    url = new URL(req.url, 'http://127.0.0.1');
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  if (pathname.includes('\\') || pathname.includes('\0')) {
    sendText(res, 400, 'Bad request');
    return;
  }
  if (pathname.startsWith('/api/')) {
    await handleApi(req, res, pathname);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed');
    return;
  }
  if (pathname === '/favicon.ico') {
    res.writeHead(204, securityHeaders());
    res.end();
    return;
  }
  await serveStatic(res, pathname, req.method === 'HEAD');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err);
    if (res.headersSent || res.writableEnded) return;
    const message = err.status === 413
      ? 'That note is a little too long.'
      : err.status === 400
        ? 'That reply could not be read. Please try again.'
        : 'Something spilled in the kitchen. Please try again.';
    sendJSON(res, err.status || 500, { ok: false, error: message });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Cookies, Crafts & Coffee is at http://${HOST}:${PORT}`);
  console.log(`Host list: http://${HOST}:${PORT}/admin.html`);
  console.log(
    usingBlob()
      ? 'RSVP storage: Vercel Blob'
      : process.env.VERCEL
        ? 'RSVP storage: temporary until a Blob store is connected'
        : 'RSVP storage: local data/rsvps.json'
  );
});
