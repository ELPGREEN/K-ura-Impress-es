// api/expenses.js - Despesas operacionais por mês (admin)
const { getAdminSession, readJsonBody, sendJson, rejectCrossOrigin } = require('./_lib/auth');
const { redisGet, redisSet, hasRedis } = require('./_lib/redis');

const MAX_EXPENSES = 500;

function monthKey(month) {
  return `koura:expenses:${month}`;
}

function validMonth(m) {
  return /^\d{4}-\d{2}$/.test(String(m || ''));
}

function cleanStr(v, max) {
  return String(v || '').trim().slice(0, max);
}

async function readMonth(month) {
  const raw = await redisGet(monthKey(month));
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeMonth(month, list) {
  await redisSet(monthKey(month), JSON.stringify(list.slice(-MAX_EXPENSES)));
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }
    const admin = getAdminSession(req);
    if (!admin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });

    if (req.method === 'GET') {
      const month = req.query && req.query.month;
      if (!validMonth(month)) return sendJson(res, 400, { error: 'Mês inválido (use AAAA-MM).' });
      const expenses = await readMonth(month);
      return sendJson(res, 200, { ok: true, month, expenses });
    }

    if (req.method === 'POST') {
    if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const month = cleanStr(body.month, 7);
      if (!validMonth(month)) return sendJson(res, 400, { error: 'Mês inválido (use AAAA-MM).' });

      const date = cleanStr(body.date, 10);
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return sendJson(res, 400, { error: 'Data inválida.' });
      }
      const description = cleanStr(body.description, 160);
      if (!description) return sendJson(res, 400, { error: 'Informe a descrição da despesa.' });

      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) {
        return sendJson(res, 400, { error: 'Valor da despesa inválido.' });
      }

      const list = await readMonth(month);
      const expense = {
        id: 'EXP-' + Date.now().toString(36).toUpperCase(),
        date: date || new Date().toISOString().slice(0, 10),
        category: cleanStr(body.category, 40) || 'Geral',
        description,
        amount: Math.round(amount * 100) / 100,
        createdAt: new Date().toISOString(),
      };
      list.push(expense);
      await writeMonth(month, list);
      return sendJson(res, 201, { ok: true, expense });
    }

    if (req.method === 'DELETE') {
    if (rejectCrossOrigin(req, res)) return;
      const month = req.query && req.query.month;
      const id = req.query && req.query.id;
      if (!validMonth(month) || !id) return sendJson(res, 400, { error: 'Mês/id obrigatórios.' });
      const list = await readMonth(month);
      const next = list.filter((e) => e.id !== id);
      if (next.length === list.length) return sendJson(res, 404, { error: 'Despesa não encontrada.' });
      await writeMonth(month, next);
      return sendJson(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/expenses error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
