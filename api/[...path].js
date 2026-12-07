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

module.exports = async function handler(req, res) {
  const raw = req.query && req.query.path;
  const segments = (Array.isArray(raw) ? raw : String(raw || '').split('/'))
    .map((part) => String(part || '').trim())
    .filter(Boolean);
  const name = String(segments[0] || '').toLowerCase();

  const loader = ROUTES[name];
  if (!loader) return sendJson(res, 404, { error: 'Rota de API não encontrada.' });

  const mod = require(loader);
  const fn = typeof mod === 'function' ? mod : (mod && mod.default);
  if (typeof fn !== 'function') return sendJson(res, 500, { error: 'Rota de API inválida.' });

  if (req.query) {
    delete req.query.path;
    // /api/orders/KOU-... (sem depender de rewrite)
    if (name === 'orders' && segments.length > 1 && !req.query.id) {
      req.query.id = segments.slice(1).join('/');
    }
  }

  return fn(req, res);
};
