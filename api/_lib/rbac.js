// api/_lib/rbac.js — papéis e permissões do painel interno.
const ROLES = ['admin', 'finance', 'production', 'support'];

const ROLE_LABELS = {
  admin: 'Administrador',
  finance: 'Financeiro',
  production: 'Produção/Arte',
  support: 'Atendimento',
};

const ROLE_CAPS = {
  // Admin enxerga tudo (inclusive Equipe e Auditoria).
  admin: ['*'],
  finance: ['orders:read', 'finance:read', 'finance:write', 'customers:read'],
  production: ['orders:read', 'orders:write', 'catalog:read', 'catalog:write', 'affiliates:read', 'affiliates:write', 'customers:read', 'docs'],
  support: ['orders:read', 'orders:write', 'customers:read', 'customers:write'],
};

const FINANCE_FIELDS = [
  'serviceValue', 'officialFee', 'paidAmount', 'paymentStatus',
  'paymentMethod', 'paymentMode', 'finalPrice', 'amount', 'payments', 'financeAudit',
  'supplierRealCost',
];

const OPERATION_FIELDS = [
  'status', 'stage', 'items', 'customerName', 'whatsapp', 'email',
  'expectedAt', 'trackingCode', 'trackingUrl', 'deliverable', 'archived',
  'notification', 'adminNote', 'internalNote', 'lastWhatsAppAction',
  'deliveryMethod', 'deliveryNotes', 'paymentPreference', 'reason',
  'supplierStatus', 'supplierOrderRef',
];

function normalizeRole(role) {
  const r = String(role || '').toLowerCase();
  return ROLES.includes(r) ? r : 'support';
}

function capsFor(role) {
  return ROLE_CAPS[normalizeRole(role)] || ROLE_CAPS.support;
}

function hasCap(session, cap) {
  if (!session) return false;
  const caps = session.capabilities || capsFor(session.role);
  if (caps.includes('*')) return true;
  return caps.includes(cap);
}

// Campos financeiros exigem finance:write, mesmo em papéis com orders:write.
function touchesFinance(body) {
  if (!body || typeof body !== 'object') return false;
  return FINANCE_FIELDS.some((field) => body[field] !== undefined);
}

function touchesOperations(body) {
  if (!body || typeof body !== 'object') return false;
  return OPERATION_FIELDS.some((field) => body[field] !== undefined);
}

async function authorize(req, res, cap) {
  const { getStaffSession, sendJson } = require('./auth');
  const { recordAudit } = require('./audit');
  const staff = await getStaffSession(req);
  if (!staff) {
    sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
    return null;
  }
  if (!hasCap(staff, cap)) {
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      role: staff.role,
      action: 'access_denied',
      entity: 'auth',
      entityId: cap,
      summary: `Acesso negado à permissão ${cap}.`,
      meta: { path: req.url, method: req.method, cap },
    });
    sendJson(res, 403, { error: 'Seu perfil não tem permissão para esta ação.' });
    return null;
  }
  return staff;
}

module.exports = {
  ROLES,
  ROLE_LABELS,
  ROLE_CAPS,
  FINANCE_FIELDS,
  OPERATION_FIELDS,
  normalizeRole,
  capsFor,
  hasCap,
  touchesFinance,
  touchesOperations,
  authorize,
};
