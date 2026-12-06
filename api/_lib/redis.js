// api/_lib/redis.js
// Cliente REST mínimo para Upstash Redis (compatível com Vercel KV).

function getRedisConfig() {
  // A integração Vercel KV é a fonte de escrita deste projeto.
  // Variáveis vazias/whitespace são ignoradas; UPSTASH fica como fallback.
  const url = String(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').trim();
  const token = String(process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  return { url, token };
}

function hasRedis() {
  const { url, token } = getRedisConfig();
  return Boolean(url && token);
}

function getRedisSource() {
  if (String(process.env.KV_REST_API_URL || '').trim() && String(process.env.KV_REST_API_TOKEN || '').trim()) return 'kv';
  if (String(process.env.UPSTASH_REDIS_REST_URL || '').trim() && String(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()) return 'upstash';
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
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

module.exports = {
  hasRedis,
  getRedisSource,
  redisCommand,
  redisGet,
  redisSet,
  redisDel,
  redisIncr,
  redisExpire,
  rateLimit,
  getClientIp,
};
