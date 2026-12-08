// api/_lib/token-crypto.js
// Criptografia simétrica (AES-256-GCM) para tokens OAuth em repouso.
// A chave vem de MP_TOKEN_ENCRYPTION_KEY (recomendado) ou, como fallback,
// de AUTH_SECRET. Nunca grave tokens em texto puro no Redis.
const crypto = require('crypto');

const VERSION = 'v1';
const MIN_SECRET_LENGTH = 16;

function keyMaterial() {
  const raw = String(
    process.env.MERCADOPAGO_TOKEN_ENCRYPTION_KEY ||
    process.env.MP_TOKEN_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    ''
  ).trim();
  if (raw.length < MIN_SECRET_LENGTH) return null;
  // Deriva 32 bytes determinísticos a partir do segredo informado.
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function isConfigured() {
  return Boolean(keyMaterial());
}

function encrypt(plainText) {
  const key = keyMaterial();
  if (!key) {
    throw new Error(
      'MP_TOKEN_ENCRYPTION_KEY não configurada. Defina uma chave com 32+ caracteres.'
    );
  }
  const value = String(plainText == null ? '' : plainText);
  if (!value) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(value, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}

function decrypt(payload) {
  const key = keyMaterial();
  if (!key) {
    throw new Error(
      'MP_TOKEN_ENCRYPTION_KEY não configurada. Defina uma chave com 32+ caracteres.'
    );
  }
  const raw = String(payload || '');
  if (!raw) return '';
  const parts = raw.split('.');
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Token criptografado em formato inválido.');
  }
  const [, ivB64, tagB64, cipherB64] = parts;
  let iv;
  let tag;
  let ciphertext;
  try {
    iv = Buffer.from(ivB64, 'base64url');
    tag = Buffer.from(tagB64, 'base64url');
    ciphertext = Buffer.from(cipherB64, 'base64url');
  } catch {
    throw new Error('Token criptografado em formato inválido.');
  }
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Token criptografado em formato inválido.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('Não foi possível descriptografar o token (chave alterada?).');
  }
}

module.exports = {
  isConfigured,
  encrypt,
  decrypt,
};
