// tools/dev-server.js — servidor local de desenvolvimento.
// Emula o essencial da Vercel: arquivos estáticos, cleanUrls, rewrites do
// vercel.json e a função única api/[...path].js. Não é usado em produção.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
loadEnvFile(path.join(ROOT, '.env.development.local'));
loadEnvFile(path.join(ROOT, '.env'));

const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

function compileRewrite({ source, destination }) {
  const keys = [];
  const pattern = source
    .split('(.*)')
    .map((part) => part
      .replace(/[.+?^${}()|[\]\\*]/g, '\\$&')
      .replace(/:(\w+)/g, (_, key) => { keys.push(key); return '([^/]+)'; }))
    .join('(.*)');
  return { regex: new RegExp(`^${pattern}$`), keys, destination };
}
const rewrites = (vercelConfig.rewrites || []).map(compileRewrite);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp4': 'video/mp4',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.csv': 'text/csv',
};

function applyRewrites(pathname, search) {
  for (const rule of rewrites) {
    const match = pathname.match(rule.regex);
    if (!match) continue;
    let dest = rule.destination;
    rule.keys.forEach((key, i) => { dest = dest.replace(`:${key}`, match[i + 1]); });
    const url = new URL(dest, 'http://localhost');
    new URLSearchParams(search).forEach((v, k) => url.searchParams.append(k, v));
    return url;
  }
  return null;
}

function resolveStatic(pathname) {
  const safe = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const base = path.join(ROOT, safe);
  if (!base.startsWith(ROOT)) return null;
  const candidates = [base, `${base}.html`, path.join(base, 'index.html')];
  return candidates.find((file) => fs.existsSync(file) && fs.statSync(file).isFile()) || null;
}

// The handlers read the request stream themselves (readJsonBody), while others
// use req.body like the Vercel runtime. After buffering, replay the stream so both work.
function replayStream(req, rawBuffer) {
  const originalOn = req.on.bind(req);
  const replay = (event, listener) => {
    if (event === 'data') {
      if (rawBuffer.length) setImmediate(() => listener(rawBuffer));
      return req;
    }
    if (event === 'end') {
      setImmediate(() => setImmediate(listener));
      return req;
    }
    return originalOn(event, listener);
  };
  req.on = replay;
  req.addListener = replay;
  req.once = replay;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buffer = Buffer.concat(chunks);
      replayStream(req, buffer);
      const raw = buffer.toString('utf8');
      if (!raw) return resolve(undefined);
      if ((req.headers['content-type'] || '').includes('application/json')) {
        try { return resolve(JSON.parse(raw)); } catch { return resolve(raw); }
      }
      if ((req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')) {
        return resolve(Object.fromEntries(new URLSearchParams(raw)));
      }
      resolve(raw);
    });
  });
}

function decorateResponse(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
    return res;
  };
  res.send = (data) => {
    if (data && typeof data === 'object' && !Buffer.isBuffer(data)) return res.json(data);
    res.end(data);
    return res;
  };
  res.redirect = (codeOrUrl, maybeUrl) => {
    const code = typeof codeOrUrl === 'number' ? codeOrUrl : 307;
    res.writeHead(code, { Location: maybeUrl || codeOrUrl });
    res.end();
    return res;
  };
}

async function handleApi(req, res, url) {
  try {
    const handler = require(path.join(ROOT, 'api', '[...path].js'));
    req.query = Object.fromEntries(url.searchParams);
    req.body = await readBody(req);
    decorateResponse(res);
    await handler(req, res);
  } catch (error) {
    console.error('[dev-server] API error:', error);
    if (!res.headersSent) { res.statusCode = 500; res.end(JSON.stringify({ error: 'Erro interno no servidor local.' })); }
  }
}

const server = http.createServer(async (req, res) => {
  let url = new URL(req.url, 'http://localhost');
  const rewritten = applyRewrites(url.pathname, url.search);
  if (rewritten) { url = rewritten; req.url = url.pathname + url.search; }

  if (url.pathname.startsWith('/api/') || url.pathname === '/api') return handleApi(req, res, url);

  const file = resolveStatic(url.pathname === '/' ? '/index.html' : url.pathname);
  if (!file) {
    const notFound = resolveStatic('/404.html');
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(notFound ? fs.readFileSync(notFound) : 'Página não encontrada');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => console.log(`[dev-server] http://localhost:${PORT}`));
