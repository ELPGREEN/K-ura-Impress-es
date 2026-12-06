// api/orders.js
const crypto = require('crypto');
const { getAuthenticatedSession } = require('./_lib/auth');
const { listOrders, saveOrders } = require('./_lib/store');

const VALID_STATUSES = [
  'novo',
  'aguardando_dados',
  'em_andamento',
  'aguardando_pagamento',
  'concluido',
  'cancelado'
];

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body);
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 65536) {
        reject(new Error('Payload excedeu o limite permitido'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeBrPhone(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  return digits;
}

function isValidBrPhone(digits) {
  if (!/^\d{10,11}$/.test(digits)) return false;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return false;
  if (/^(\d)\1+$/.test(digits.slice(2))) return false;
  if (digits.length === 11 && digits[2] !== '9') return false;
  return true;
}

function generateProtocol() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `KOU-${y}${m}${d}-${rand}`;
}

function sanitizeText(value, maxLen = 280) {
  return String(value || '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const customerName = sanitizeText(body.customerName, 120);
      const phoneDigits = normalizeBrPhone(body.customerPhone);
      const notes = sanitizeText(body.notes, 500);
      const items = Array.isArray(body.items) ? body.items : [];

      if (customerName.split(/\s+/).filter(Boolean).length < 2) {
        res.status(400).json({ error: 'Informe nome e sobrenome completos.' });
        return;
      }

      if (!isValidBrPhone(phoneDigits)) {
        res.status(400).json({ error: 'Informe um WhatsApp válido com DDD (ex.: 11 99542-5863).' });
        return;
      }

      if (items.length === 0 || items.length > 25) {
        res.status(400).json({ error: 'Selecione ao menos 1 serviço para gerar o pedido.' });
        return;
      }

      const sanitizedItems = items.map((item) => {
        const qty = Math.max(1, Math.min(99, Number(item.qty) || 1));
        const unitPrice =
          item.unitPrice === null || item.unitPrice === undefined
            ? null
            : Math.max(0, Number(item.unitPrice) || 0);
        return {
          id: sanitizeText(item.id, 60),
          title: sanitizeText(item.title, 120),
          category: sanitizeText(item.category, 60),
          qty,
          unitPrice,
          priceType: unitPrice === null ? 'quote' : 'fixed'
        };
      });

      const knownTotal = sanitizedItems.reduce((sum, item) => {
        return item.unitPrice !== null ? sum + item.unitPrice * item.qty : sum;
      }, 0);
      const hasQuoteItems = sanitizedItems.some((item) => item.unitPrice === null);

      const protocol = sanitizeText(body.protocol, 32) || generateProtocol();
      const nowIso = new Date().toISOString();

      const newOrder = {
        id: crypto.randomUUID ? crypto.randomUUID() : protocol,
        protocol,
        customerName,
        customerPhone: phoneDigits,
        notes,
        items: sanitizedItems,
        knownTotal,
        hasQuoteItems,
        status: 'novo',
        internalNote: '',
        createdAt: nowIso,
        updatedAt: nowIso
      };

      const { orders } = await listOrders();
      const updated = [newOrder, ...orders];
      const saved = await saveOrders(updated);

      res.status(201).json({
        order: newOrder,
        storageMode: saved.mode
      });
      return;
    } catch (error) {
      res.status(400).json({ error: error.message || 'Erro ao registrar pedido.' });
      return;
    }
  }

  const session = getAuthenticatedSession(req);
  if (!session) {
    res.status(401).json({ error: 'Acesso não autorizado. Faça login administrativo.' });
    return;
  }

  if (req.method === 'GET') {
    try {
      const { mode, orders } = await listOrders();
      res.status(200).json({ storageMode: mode, orders });
      return;
    } catch (error) {
      res.status(500).json({ error: error.message || 'Falha ao consultar pedidos.' });
      return;
    }
  }

  if (req.method === 'PATCH') {
    try {
      const body = await readJsonBody(req);
      const orderId = sanitizeText(body.id, 64);
      const nextStatus = sanitizeText(body.status, 40);
      const internalNote =
        body.internalNote !== undefined ? sanitizeText(body.internalNote, 500) : undefined;
      const quotedTotal =
        body.knownTotal !== undefined ? Math.max(0, Number(body.knownTotal) || 0) : undefined;

      if (!orderId) {
        res.status(400).json({ error: 'ID do pedido é obrigatório.' });
        return;
      }

      if (nextStatus && !VALID_STATUSES.includes(nextStatus)) {
        res.status(400).json({ error: 'Status de pedido inválido.' });
        return;
      }

      const { orders } = await listOrders();
      const idx = orders.findIndex((o) => o.id === orderId || o.protocol === orderId);
      if (idx === -1) {
        res.status(404).json({ error: 'Pedido não encontrado.' });
        return;
      }

      const current = orders[idx];
      const updatedOrder = {
        ...current,
        status: nextStatus || current.status,
        internalNote: internalNote !== undefined ? internalNote : current.internalNote,
        knownTotal: quotedTotal !== undefined ? quotedTotal : current.knownTotal,
        hasQuoteItems: quotedTotal !== undefined ? false : current.hasQuoteItems,
        updatedAt: new Date().toISOString()
      };

      orders[idx] = updatedOrder;
      const saved = await saveOrders(orders);
      res.status(200).json({ order: updatedOrder, storageMode: saved.mode });
      return;
    } catch (error) {
      res.status(400).json({ error: error.message || 'Erro ao atualizar pedido.' });
      return;
    }
  }

  res.status(405).json({ error: 'Método não permitido.' });
};
