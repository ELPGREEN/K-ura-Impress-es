// api/[...path].js — roteador único das APIs.
// Mantém todas as rotas /api/* funcionando com uma só Serverless Function,
// deixando espaço para novas rotas no plano Hobby da Vercel.
const { sendJson } = require('./_lib/auth');

// Requires estáticos: a Vercel precisa enxergar os arquivos para incluí-los no bundle.
const ROUTES = {
  affiliates: require('./_handlers/affiliates'),
  audit: require('./_handlers/audit'),
  auth: require('./_handlers/auth'),
  catalog: require('./_handlers/catalog'),
  'customer-auth': require('./_handlers/customer-auth'),
  customers: require('./_handlers/customers'),
  expenses: require('./_handlers/expenses'),
  health: require('./_handlers/health'),
  images: require('./_handlers/images'),
  'livraria-page': require('./_handlers/livraria-page'),
  mercadolivre: require('./_handlers/mercadolivre'),
  mercadopago: require('./_handlers/mercadopago'),
  news: require('./_handlers/news'),
  orders: require('./_handlers/orders'),
  'print-orders': require('./_handlers/print-orders'),
  settings: require('./_handlers/settings'),
  suppliers: require('./_handlers/suppliers'),
  users: require('./_handlers/users'),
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

const ALIASES = { livraria: 'livraria-page' };

module.exports = async function handler(req, res) {
  const segments = segmentsFromRequest(req);
  const requested = String(segments[0] || '').toLowerCase();
  const name = ALIASES[requested] || requested;

  const mod = ROUTES[name];
  if (!mod) return sendJson(res, 404, { error: 'Rota de API não encontrada.' });
  const fn = typeof mod === 'function' ? mod : (mod && mod.default);
  if (typeof fn !== 'function') return sendJson(res, 500, { error: 'Rota de API inválida.' });

  if (req.query) {
    delete req.query.path;
    delete req.query['...path'];
    // /api/orders/KOU-... (sem depender de rewrite)
    if (name === 'orders' && segments.length > 1 && !req.query.id) {
      req.query.id = segments.slice(1).join('/');
    }
    // /api/mercadopago/oauth/callback, /api/mercadopago/checkout, /api/mercadopago/webhook
    if (name === 'mercadopago' && segments.length > 1 && !req.query.action) {
      req.query.action = segments.slice(1).join('/');
    }
    // /api/mercadolivre/oauth/start, /api/mercadolivre/oauth/callback, /status, /disconnect
    if (name === 'mercadolivre' && segments.length > 1 && !req.query.action) {
      req.query.action = segments.slice(1).join('/');
    }
  }

  return fn(req, res);
};
