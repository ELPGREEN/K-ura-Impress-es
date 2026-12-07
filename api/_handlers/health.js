// api/health.js - Monitor de banco (Upstash Redis) para o painel admin
const { hasRedis, getRedisSource, redisCommand } = require('../_lib/redis');
const { getStaffSession, sendJson } = require('../_lib/auth');

module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }

    const admin = await getStaffSession(req);
    const configured = hasRedis();

    let redisOk = false;
    let latencyMs = null;
    if (configured) {
      const started = Date.now();
      try {
        const pong = await redisCommand(['PING']);
        redisOk = String(pong).toUpperCase() === 'PONG';
      } catch (err) {
        console.error('api/health redis error', err);
        redisOk = false;
      }
      latencyMs = Date.now() - started;
    }

    return sendJson(res, 200, {
      ok: redisOk,
      redis: { configured, connected: redisOk, latencyMs, source: getRedisSource() },
      adminProtected: Boolean(process.env.ADMIN_PASSWORD),
      authenticated: Boolean(admin),
      time: new Date().toISOString(),
    });
  } catch (err) {
    console.error('api/health error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
