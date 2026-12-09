// api/_lib/phone.js — normalização de telefones brasileiros.
// Aceita números antigos de 8 dígitos (móvel começando com 9) e insere o nono dígito.
function digits(v) {
  return String(v == null ? '' : v).replace(/\D/g, '').slice(0, 20);
}

function normalizePhoneBR(v) {
  const raw = digits(v);
  if (!raw) return '';
  let prefix = '';
  let local = raw;
  if (local.startsWith('55') && (local.length === 12 || local.length === 13)) {
    prefix = '55';
    local = local.slice(2);
  }
  if (local.length === 10 && local.charAt(2) === '9') {
    local = local.slice(0, 2) + '9' + local.slice(2);
  }
  return prefix + local;
}

// Telefone local (DDD + número), sem o código do país.
function localPhoneBR(v) {
  const normalized = normalizePhoneBR(v);
  if (normalized.startsWith('55') && normalized.length > 11) return normalized.slice(2);
  return normalized;
}

module.exports = { digits, normalizePhoneBR, localPhoneBR };
