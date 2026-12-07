// api/[...path].js — roteador único das APIs.
// Mantém todas as rotas /api/* funcionando com uma só Serverless Function,
// deixando espaço para novas rotas no plano Hobby da Vercel.
const { sendJson } = require('./_lib/auth');

const ROUTES = {
  audit: './_handlers/audit',
  auth: './_handlers/auth',
  catalog: './_handlers/catalog',
  'customer-auth': './_handlers/customer-auth',
  customers: './_handlers/customers',
  expenses: './_handlers/expenses',
  health: './_handlers/health',
  images: './_handlers/images',
  news: './_handlers/news',
  orders: './_handlers/orders',
  'print-orders': './_handlers/print-orders',
  users: './_handlers/users',
};

function segmentsFromRequest(req) {
  // Fonte principal: a própria URL (/api/<rota>/...). Funciona mesmo quando
  // o runtime não popula o parâmetro do catch-all.
  try {
    const pathname = new URL(req.url || '', 'http://localhost').pathname;
    const fromUrl = pathname.replace(/^\/api\/?/i, '').split('/').filter(Boolean);
    if (fromUrl.length) return fromUrl.map((part) => decodeURIComponent(part));
  } catch { /* segue para o query */ }
  const raw = req.query && (req.query.path || req.query['...path']);
  return (Array.isArray(raw) ? raw : String(raw || '').split('/'))
    .map((part) => String(part || '').trim())
    .filter(Boolean);
}

module.exports = async function handler(req, res) {
  const segments = segmentsFromRequest(req);
  const name = String(segments[0] || '').toLowerCase();

  const loader = ROUTES[name];
  if (!loader) return sendJson(res, 404, { error: 'Rota de API não encontrada.' });

  let mod;
  try {
    mod = require(loader);
  } catch (err) {
    console.error('api router require', loader, err);
    return sendJson(res, 500, { error: 'Erro interno.', detail: String((err && err.message) || err) });
  }
  const fn = typeof mod === 'function' ? mod : (mod && mod.default);
  if (typeof fn !== 'function') return sendJson(res, 500, { error: 'Rota de API inválida.' });

  if (req.query) {
    delete req.query.path;
    delete req.query['...path'];
    // /api/orders/KOU-... (sem depender de rewrite)
    if (name === 'orders' && segments.length > 1 && !req.query.id) {
      req.query.id = segments.slice(1).join('/');
    }
  }

  return fn(req, res);
};
