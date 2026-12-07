// api/_lib/users.js — cadastro de usuários internos (equipe) no Redis.
const { redisGet, redisSet, redisUnlink, redisCommand, hasRedis } = require('./redis');
const { normalizeEmail, isValidEmail, hashPassword } = require('./auth');
const { normalizeRole, capsFor } = require('./rbac');

const USER_PREFIX = 'koura:admin:user:';
const MAX_USERS = 50;

function parseUser(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

function ownerEmail() {
  return normalizeEmail(process.env.ADMIN_EMAIL || 'adm@koura.com');
}

function ownerUser() {
  return {
    email: ownerEmail(),
    name: 'Administrador',
    role: 'admin',
    active: true,
    owner: true,
    createdAt: null,
    updatedAt: null,
    lastLoginAt: null,
    sessionVersion: 0,
  };
}

async function listKeys() {
  let cursor = '0';
  const keys = [];
  do {
    const page = await redisCommand(['SCAN', cursor, 'MATCH', `${USER_PREFIX}*`, 'COUNT', '100']);
    cursor = String(page[0]);
    (page[1] || []).forEach((key) => {
      if (keys.length < MAX_USERS) keys.push(key);
    });
  } while (cursor !== '0' && keys.length < MAX_USERS);
  return keys;
}

async function listUsers() {
  if (!hasRedis()) return [ownerUser()];
  const keys = await listKeys();
  const users = [];
  for (const key of keys) {
    const user = parseUser(await redisGet(key));
    if (user && user.email) users.push(user);
  }
  const owner = ownerEmail();
  const withoutOwner = users.filter((u) => normalizeEmail(u.email) !== owner);
  withoutOwner.sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email), 'pt-BR'));
  return [ownerUser(), ...withoutOwner];
}

async function getUser(email) {
  if (!hasRedis()) return null;
  const key = normalizeEmail(email);
  if (!isValidEmail(key) || key === ownerEmail()) return null;
  return parseUser(await redisGet(USER_PREFIX + key));
}

async function saveUser(user) {
  const email = normalizeEmail(user && user.email);
  if (!isValidEmail(email) || email === ownerEmail()) return null;
  await redisSet(USER_PREFIX + email, JSON.stringify({ ...user, email }));
  return user;
}

async function deleteUser(email) {
  const key = normalizeEmail(email);
  if (!isValidEmail(key) || key === ownerEmail()) return false;
  await redisUnlink(USER_PREFIX + key);
  return true;
}

function publicUser(user) {
  if (!user) return null;
  return {
    email: user.email,
    name: user.name || '',
    role: normalizeRole(user.role),
    active: user.active !== false,
    owner: Boolean(user.owner),
    createdAt: user.createdAt || null,
    updatedAt: user.updatedAt || null,
    lastLoginAt: user.lastLoginAt || null,
    capabilities: capsFor(user.role),
  };
}

function makeUser({ email, name, role, password, createdBy }) {
  const now = new Date().toISOString();
  return {
    email: normalizeEmail(email),
    name: String(name || '').trim().slice(0, 120),
    role: normalizeRole(role),
    active: true,
    passwordHash: hashPassword(password),
    createdAt: now,
    updatedAt: now,
    createdBy: String(createdBy || '').slice(0, 160),
    lastLoginAt: null,
    sessionVersion: 0,
  };
}

function validateNewUser({ email, name, role, password }) {
  if (!isValidEmail(normalizeEmail(email))) return 'E-mail inválido.';
  if (normalizeEmail(email) === ownerEmail()) return 'Este e-mail já é o administrador principal.';
  if (String(name || '').trim().length < 2) return 'Informe o nome do usuário.';
  if (!['admin', 'finance', 'production', 'support'].includes(normalizeRole(role))) return 'Papel inválido.';
  if (String(password || '').length < 8) return 'A senha deve ter ao menos 8 caracteres.';
  return '';
}

module.exports = {
  USER_PREFIX,
  listUsers,
  getUser,
  saveUser,
  deleteUser,
  publicUser,
  makeUser,
  validateNewUser,
  ownerEmail,
  ownerUser,
};
