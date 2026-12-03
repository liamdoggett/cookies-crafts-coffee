const fs = require('fs');
const os = require('os');
const path = require('path');

const BLOB_PATH = 'cookies-crafts-coffee/rsvps.json';
const LOCAL_PATH = path.resolve(__dirname, '..', 'data', 'rsvps.json');
const TMP_PATH = path.join(os.tmpdir(), 'cookies-crafts-coffee-rsvps.json');

function usingBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function filePath() {
  return process.env.VERCEL ? TMP_PATH : LOCAL_PATH;
}

function emptyData() {
  return { rsvps: [] };
}

function normalize(raw) {
  if (!raw) return emptyData();
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (Array.isArray(parsed)) return { rsvps: parsed };
  if (parsed && Array.isArray(parsed.rsvps)) return { rsvps: parsed.rsvps };
  return emptyData();
}

async function streamToString(stream) {
  if (!stream) return '';
  if (typeof stream.text === 'function') return stream.text();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(c)))).toString('utf8');
}

function missingBlob(err) {
  if (!err) return false;
  if (err.name === 'BlobNotFoundError') return true;
  return err.status === 404 || err.statusCode === 404;
}

async function readFromBlob() {
  const { get } = require('@vercel/blob');
  const result = await get(BLOB_PATH, { access: 'private', useCache: false });
  if (!result || result.statusCode === 404) return emptyData();
  if (result.statusCode && result.statusCode !== 200) return emptyData();
  const text = await streamToString(result.stream);
  if (!text.trim()) return emptyData();
  return normalize(text);
}

async function writeToBlob(data) {
  const { put } = require('@vercel/blob');
  await put(BLOB_PATH, JSON.stringify(data, null, 2), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json; charset=utf-8',
  });
}

function readFromFile(file) {
  try {
    return normalize(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return emptyData();
    throw err;
  }
}

function writeToFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

async function readData() {
  if (usingBlob()) {
    try {
      return await readFromBlob();
    } catch (err) {
      if (missingBlob(err)) return emptyData();
      throw err;
    }
  }
  return readFromFile(filePath());
}

async function writeData(data) {
  const body = normalize(data);
  if (usingBlob()) {
    await writeToBlob(body);
    return;
  }
  writeToFile(filePath(), body);
}

module.exports = {
  readData,
  writeData,
  usingBlob,
};
