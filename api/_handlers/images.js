// api/images.js — upload/servidor de imagens do catálogo e novidades
const crypto = require('crypto');
const {
  getStaffSession,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { hasCap } = require('../_lib/rbac');
const { redisGet, redisSet, redisDel, hasRedis, rateLimit, getClientIp } = require('../_lib/redis');
const { recordAudit } = require('../_lib/audit');

const KEY_PREFIX = 'koura:image:';
const MAX_BYTES = 700 * 1024;
const ALLOWED = {
  'image/jpeg': (buf) => buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF,
  'image/png': (buf) => buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47,
  'image/webp': (buf) => buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP',
};

function parseDataUrl(value) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(value || ''));
  if (!match) return null;
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET' || req.method === 'HEAD') {
      const id = String((req.query && req.query.id) || '').replace(/[^a-f0-9]/gi, '').slice(0, 40);
      if (!id) return sendJson(res, 400, { error: 'ID da imagem ausente.' });
      const raw = await redisGet(KEY_PREFIX + id);
      if (!raw) return sendJson(res, 404, { error: 'Imagem não encontrada.' });
      let data = null;
      try { data = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { data = null; }
      if (!data || !data.mime || !data.data) return sendJson(res, 404, { error: 'Imagem inválida.' });
      const buffer = Buffer.from(data.data, 'base64');
      res.statusCode = 200;
      res.setHeader('Content-Type', data.mime);
      res.setHeader('Content-Length', String(buffer.length));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'inline; filename="koura-image"');
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(buffer);
      return;
    }

    if (req.method === 'DELETE') {
      if (rejectCrossOrigin(req, res)) return;
      const staff = await getStaffSession(req);
      if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
      if (!hasCap(staff, 'catalog:write') && !hasCap(staff, 'news:write')) {
        return sendJson(res, 403, { error: 'Seu perfil não pode remover imagens.' });
      }
      const id = String((req.query && req.query.id) || '').replace(/[^a-f0-9]/gi, '').slice(0, 40);
      if (!id) return sendJson(res, 400, { error: 'ID da imagem ausente.' });
      const raw = await redisGet(KEY_PREFIX + id);
      if (!raw) return sendJson(res, 404, { error: 'Imagem não encontrada.' });
      await redisDel(KEY_PREFIX + id);
      await recordAudit(req, {
        actor: 'staff',
        actorEmail: staff.email,
        action: 'image.delete',
        entity: 'image',
        entityId: id,
        summary: 'Imagem removida do armazenamento.',
        before: { id },
      });
      return sendJson(res, 200, { ok: true, id, deleted: true });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, HEAD, POST, DELETE');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (rejectCrossOrigin(req, res)) return;

    const staff = await getStaffSession(req);
    if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
    if (!hasCap(staff, 'catalog:write') && !hasCap(staff, 'news:write')) {
      return sendJson(res, 403, { error: 'Seu perfil não pode enviar imagens.' });
    }

    const ip = getClientIp(req);
    const rl = await rateLimit(`image-upload:${ip}`, 30, 60 * 15);
    if (!rl.ok) {
      res.setHeader('Retry-After', String(rl.reset || 900));
      return sendJson(res, 429, { error: 'Muitos envios. Aguarde alguns minutos.' });
    }

    const body = await readJsonBody(req);
    const parsed = parseDataUrl(body.dataUrl);
    if (!parsed) return sendJson(res, 400, { error: 'Envie uma imagem JPG, PNG ou WebP.' });
    if (parsed.buffer.length > MAX_BYTES) {
      return sendJson(res, 413, { error: 'Imagem muito grande. O limite é 700 KB após a compressão.' });
    }
    if (!ALLOWED[parsed.mime] || !ALLOWED[parsed.mime](parsed.buffer)) {
      return sendJson(res, 400, { error: 'O conteúdo do arquivo não corresponde ao formato informado.' });
    }

    const id = crypto.randomBytes(12).toString('hex');
    const payload = {
      mime: parsed.mime,
      data: parsed.buffer.toString('base64'),
      bytes: parsed.buffer.length,
      name: String(body.name || 'imagem').slice(0, 120),
      createdAt: new Date().toISOString(),
      createdBy: staff.email,
    };
    await redisSet(KEY_PREFIX + id, JSON.stringify(payload));
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      action: 'image.upload',
      entity: 'image',
      entityId: id,
      summary: `Imagem enviada (${Math.round(parsed.buffer.length / 1024)} KB, ${parsed.mime}).`,
      after: { id, mime: parsed.mime, bytes: parsed.buffer.length, name: payload.name },
    });
    return sendJson(res, 201, { ok: true, id, url: `/api/images?id=${id}`, bytes: parsed.buffer.length });
  } catch (err) {
    console.error('api/images error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
