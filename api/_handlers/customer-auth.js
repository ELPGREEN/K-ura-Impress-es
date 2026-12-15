// api/customer-auth.js - Cadastro/login/perfil do cliente
const crypto = require('crypto');
const {
  getCustomerSession,
  getCustomerSessionVerified,
  setCustomerCookie,
  clearCustomerCookie,
  hashPassword,
  verifyPassword,
  normalizeEmail,
  isValidEmail,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { redisGet, redisSet, rateLimit, getClientIp, hasRedis } = require('../_lib/redis');
const { normalizePhoneBR } = require('../_lib/phone');

function customerKey(email) {
  return `koura:customer:${normalizeEmail(email)}`;
}

function publicProfile(customer) {
  if (!customer) return null;
  return {
    email: customer.email,
    name: customer.name || '',
    whatsapp: customer.whatsapp || '',
    notes: customer.notes || '',
    profile: customer.profile || {},
    createdAt: customer.createdAt || null,
    updatedAt: customer.updatedAt || null,
  };
}

function cleanPhone(v) {
  return normalizePhoneBR(v);
}

function cleanName(v) {
  return String(v || '').trim().slice(0, 120);
}

function cleanNotes(v) {
  return String(v || '').trim().slice(0, 1000);
}

const UFS = new Set(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']);

function cleanCpf(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return null;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * (10 - i);
  let dv = (sum * 10) % 11;
  if (dv === 10) dv = 0;
  if (dv !== Number(d[9])) return null;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(d[i]) * (11 - i);
  dv = (sum * 10) % 11;
  if (dv === 10) dv = 0;
  return dv === Number(d[10]) ? d : null;
}

// Retorna null quando CPF/CEP/UF/nascimento preenchidos forem inválidos.
function cleanProfile(p) {
  const src = p && typeof p === 'object' ? p : {};
  const f = (v, max) => String(v || '').trim().slice(0, max);
  const cpf = cleanCpf(src.cpf);
  if (cpf === null) return null;
  const birthDate = f(src.birthDate, 10);
  if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || Number.isNaN(Date.parse(birthDate)) || birthDate > new Date().toISOString().slice(0, 10))) return null;
  const cepDigits = String(src.cep || '').replace(/\D/g, '');
  if (cepDigits && cepDigits.length !== 8) return null;
  const state = f(src.state, 2).toUpperCase();
  if (state && !UFS.has(state)) return null;
  return {
    cpf,
    birthDate,
    cep: cepDigits ? `${cepDigits.slice(0, 5)}-${cepDigits.slice(5)}` : '',
    street: f(src.street, 120),
    number: f(src.number, 20),
    complement: f(src.complement, 60),
    district: f(src.district, 80),
    city: f(src.city, 80),
    state,
    objective: f(src.objective, 300),
    summary: f(src.summary, 1200),
    experience: f(src.experience, 3000),
    education: f(src.education, 1200),
    skills: f(src.skills, 600),
  };
}

function makeRecoveryCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out.slice(0, 4) + '-' + out.slice(4);
}

async function readCustomer(email) {
  const raw = await redisGet(customerKey(email));
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

async function writeCustomer(customer) {
  await redisSet(customerKey(customer.email), JSON.stringify(customer));
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) {
      return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });
    }

    if (req.method === 'GET') {
      const session = await getCustomerSessionVerified(req);
      if (!session || !session.email) return sendJson(res, 200, { authenticated: false });
      const customer = await readCustomer(session.email);
      if (!customer) {
        clearCustomerCookie(res);
        return sendJson(res, 200, { authenticated: false });
      }
      return sendJson(res, 200, { authenticated: true, customer: publicProfile(customer) });
    }

    if (req.method === 'POST') {
    if (rejectCrossOrigin(req, res)) return;
      const body = await readJsonBody(req);
      const action = String(body.action || 'login');

      if (action === 'logout') {
        clearCustomerCookie(res);
        return sendJson(res, 200, { ok: true });
      }

      if (action === 'logout_all') {
        const sessionAll = await getCustomerSessionVerified(req);
        if (!sessionAll || !sessionAll.email) return sendJson(res, 401, { error: 'Faça login para continuar.' });
        const cust = await readCustomer(sessionAll.email);
        if (cust) {
          cust.sessionVersion = Number(cust.sessionVersion || 0) + 1;
          cust.updatedAt = new Date().toISOString();
          await writeCustomer(cust);
        }
        clearCustomerCookie(res);
        return sendJson(res, 200, { ok: true });
      }

      const ip = getClientIp(req);

      if (action === 'register') {
        const rl = await rateLimit(`customer-register:${ip}`, 10, 60 * 60);
        if (!rl.ok) {
          res.setHeader('Retry-After', String(rl.reset || 3600));
          return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde um pouco.' });
        }

        const email = normalizeEmail(body.email);
        const password = String(body.password || '');
        const name = cleanName(body.name);
        const whatsapp = cleanPhone(body.whatsapp);

        if (!name || name.length < 2) return sendJson(res, 400, { error: 'Informe seu nome completo.' });
        if (!isValidEmail(email)) return sendJson(res, 400, { error: 'E-mail inválido.' });
        if (password.length < 8) return sendJson(res, 400, { error: 'A senha deve ter pelo menos 8 caracteres.' });
        if (whatsapp && whatsapp.length < 10) return sendJson(res, 400, { error: 'WhatsApp inválido (inclua DDD).' });
        const profile = body.profile !== undefined ? cleanProfile(body.profile) : undefined;
        if (profile === null) return sendJson(res, 400, { error: 'Confira CPF, data de nascimento, CEP e UF informados.' });

        const existing = await readCustomer(email);
        if (existing && existing.passwordHash) return sendJson(res, 409, { error: 'Já existe uma conta com este e-mail.' });

        const recoveryCode = makeRecoveryCode();
        const now = new Date().toISOString();
        const customer = existing
          ? { ...existing, name, whatsapp, passwordHash: hashPassword(password), recoveryHash: hashPassword(recoveryCode), ...(profile ? { profile } : {}), updatedAt: now }
          : {
              email,
              name,
              whatsapp,
              notes: '',
              profile: profile || {},
              passwordHash: hashPassword(password),
              recoveryHash: hashPassword(recoveryCode),
              createdAt: now,
              updatedAt: now,
            };
        await writeCustomer(customer);
        setCustomerCookie(res, { email, name, v: Number(customer.sessionVersion || 0) });
        return sendJson(res, 201, { ok: true, customer: publicProfile(customer), recoveryCode });
      }

      if (action === 'login') {
        const rl = await rateLimit(`customer-login:${ip}`, 15, 60 * 15);
        if (!rl.ok) {
          res.setHeader('Retry-After', String(rl.reset || 900));
          return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
        }

        const email = normalizeEmail(body.email);
        const password = String(body.password || '');
        if (!isValidEmail(email) || !password) {
          return sendJson(res, 400, { error: 'Informe e-mail e senha.' });
        }

        const customer = await readCustomer(email);
        if (!customer || !verifyPassword(password, customer.passwordHash)) {
          return sendJson(res, 401, { error: 'E-mail ou senha incorretos.' });
        }

        setCustomerCookie(res, { email: customer.email, name: customer.name || '', v: Number(customer.sessionVersion || 0) });
        return sendJson(res, 200, { ok: true, customer: publicProfile(customer) });
      }

      if (action === 'recover') {
        const rl = await rateLimit(`customer-recover:${ip}`, 10, 60 * 15);
        if (!rl.ok) {
          res.setHeader('Retry-After', String(rl.reset || 900));
          return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde alguns minutos.' });
        }

        const email = normalizeEmail(body.email);
        const code = String(body.code || '').trim().toUpperCase();
        const newPassword = String(body.newPassword || '');
        if (!isValidEmail(email) || !code) return sendJson(res, 400, { error: 'Informe e-mail e código de recuperação.' });
        if (newPassword.length < 8) return sendJson(res, 400, { error: 'A nova senha deve ter pelo menos 8 caracteres.' });

        const customer = await readCustomer(email);
        if (!customer || !customer.recoveryHash || !verifyPassword(code, customer.recoveryHash)) {
          return sendJson(res, 401, { error: 'E-mail ou código de recuperação inválidos.' });
        }

        const newCode = makeRecoveryCode();
        customer.passwordHash = hashPassword(newPassword);
        customer.recoveryHash = hashPassword(newCode);
        customer.updatedAt = new Date().toISOString();
        await writeCustomer(customer);
        setCustomerCookie(res, { email: customer.email, name: customer.name || '', v: Number(customer.sessionVersion || 0) });
        return sendJson(res, 200, { ok: true, customer: publicProfile(customer), recoveryCode: newCode });
      }

      if (action === 'regen_code') {
        const session = await getCustomerSessionVerified(req);
        if (!session || !session.email) return sendJson(res, 401, { error: 'Faça login para continuar.' });
        const customer = await readCustomer(session.email);
        if (!customer) return sendJson(res, 404, { error: 'Conta não encontrada.' });
        const newCode = makeRecoveryCode();
        customer.recoveryHash = hashPassword(newCode);
        customer.updatedAt = new Date().toISOString();
        await writeCustomer(customer);
        return sendJson(res, 200, { ok: true, recoveryCode: newCode });
      }

      if (action === 'update') {
        const session = await getCustomerSessionVerified(req);
        if (!session || !session.email) return sendJson(res, 401, { error: 'Faça login para continuar.' });

        const customer = await readCustomer(session.email);
        if (!customer) return sendJson(res, 404, { error: 'Conta não encontrada.' });

        const name = body.name !== undefined ? cleanName(body.name) : customer.name;
        const whatsapp = body.whatsapp !== undefined ? cleanPhone(body.whatsapp) : customer.whatsapp;
        const notes = body.notes !== undefined ? cleanNotes(body.notes) : customer.notes;

        if (!name || name.length < 2) return sendJson(res, 400, { error: 'Nome inválido.' });
        if (whatsapp && whatsapp.length < 10) return sendJson(res, 400, { error: 'WhatsApp inválido (inclua DDD).' });

        // Troca de senha opcional
        if (body.newPassword) {
          const newPassword = String(body.newPassword || '');
          const currentPassword = String(body.currentPassword || '');
          if (newPassword.length < 8) return sendJson(res, 400, { error: 'A nova senha deve ter pelo menos 8 caracteres.' });
          if (!verifyPassword(currentPassword, customer.passwordHash)) {
            return sendJson(res, 401, { error: 'Senha atual incorreta.' });
          }
          customer.passwordHash = hashPassword(newPassword);
          customer.sessionVersion = Number(customer.sessionVersion || 0) + 1;
        }

        customer.name = name;
        customer.whatsapp = whatsapp;
        customer.notes = notes;
        if (body.profile !== undefined) {
          const clean = cleanProfile(body.profile);
          if (!clean) return sendJson(res, 400, { error: 'Confira CPF, data de nascimento, CEP e UF informados.' });
          customer.profile = clean;
        }
        customer.updatedAt = new Date().toISOString();
        await writeCustomer(customer);
        setCustomerCookie(res, { email: customer.email, name: customer.name, v: Number(customer.sessionVersion || 0) });
        return sendJson(res, 200, { ok: true, customer: publicProfile(customer) });
      }

      return sendJson(res, 400, { error: 'Ação inválida.' });
    }

    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('api/customer-auth error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
