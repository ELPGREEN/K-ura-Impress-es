// api/_lib/redis.js
// Cliente REST mínimo para Upstash Redis (compatível com Vercel KV).

function getRedisConfig() {
  // Banco "Koura" (Upstash). UPSTASH_* é a fonte oficial; KV_REST_API_* fica como fallback.
  const url = String(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  return { url, token };
}

function hasRedis() {
  const { url, token } = getRedisConfig();
  return Boolean(url && token);
}

function getRedisSource() {
  if (String(process.env.UPSTASH_REDIS_REST_URL || '').trim() && String(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()) return 'upstash';
  if (String(process.env.KV_REST_API_URL || '').trim() && String(process.env.KV_REST_API_TOKEN || '').trim()) return 'kv';
  return null;
}

async function redisCommand(command) {
  const { url, token } = getRedisConfig();
  if (!url || !token) {
    throw new Error('Upstash Redis não configurado (defina UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN).');
  }

  const res = await fetch(`${url}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro Redis (${res.status})`);
  }
  if (data.error) {
    throw new Error(data.error);
  }
  return data.result;
}

async function redisGet(key) {
  return redisCommand(['GET', key]);
}

async function redisSet(key, value) {
  return redisCommand(['SET', key, value]);
}

async function redisDel(key) {
  return redisCommand(['DEL', key]);
}

// Remoção assíncrona de memória (recomendada para chaves grandes).
async function redisUnlink(key) {
  return redisCommand(['UNLINK', key]);
}

async function redisIncr(key) {
  return redisCommand(['INCR', key]);
}

async function redisExpire(key, seconds) {
  return redisCommand(['EXPIRE', key, seconds]);
}

// Rate limit distribuído: máx. `limit` hits por janela de `windowSeconds`.
async function rateLimit(identifier, limit, windowSeconds) {
  if (!hasRedis()) {
    // Sem Redis configurado, não bloqueia (ambiente local/dev).
    return { ok: true, remaining: limit, reset: windowSeconds };
  }
  const key = `koura:ratelimit:${identifier}`;
  const count = Number(await redisIncr(key));
  if (count === 1) {
    await redisExpire(key, windowSeconds);
  }
  const remaining = Math.max(0, limit - count);
  return { ok: count <= limit, remaining, reset: windowSeconds };
}

function getClientIp(req) {
  const fwd = req && req.headers && req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

module.exports = {
  hasRedis,
  getRedisSource,
  redisCommand,
  redisGet,
  redisSet,
  redisDel,
  redisUnlink,
  redisIncr,
  redisExpire,
  rateLimit,
  getClientIp,
};
