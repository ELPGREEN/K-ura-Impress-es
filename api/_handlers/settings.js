// api/settings.js — configurações públicas da loja (ativar/desativar seções)
const {
  getStaffSession,
  readJsonBody,
  sendJson,
  rejectCrossOrigin,
} = require('../_lib/auth');
const { hasRedis, redisGet, redisSet } = require('../_lib/redis');
const { recordAudit } = require('../_lib/audit');
const { hasCap } = require('../_lib/rbac');

const KEY = 'koura:store:settings:v1';
const DEFAULTS = {
  livrariaEnabled: false,
  brand: "Kōura Impressões",
  siteUrl: "https://kouradigital.com",
  whatsapp: "5511995425863",
  whatsappDisplay: "(11) 99542-5863",
  email: "",
  address: "R. Rangel Pestana, 177 - Centro, Itatiba - SP, 13250-250",
  hours: "Seg a sex, 8:30 às 18h · Sáb, 9h às 13h",
  instagram: "https://www.instagram.com/kouraimpressoes",
  pixKey: "",
  footerNote: "Documentos, impressão e serviços digitais com atendimento humano",
  defaultMessage: "Olá! Vim pelo site da Kōura Impressões e gostaria de atendimento.",
  newsPubEyebrow: "Transforme seu negócio na web",
  newsPubTitle: "Site que vende pelo WhatsApp",
  newsPubDescription: "Sites, lojas virtuais e landing pages com botão de WhatsApp, layout responsivo e publicação orientada pela equipe.",
  newsFeedEyebrow: "Avisos, ofertas e atualizações",
  newsFeedTitle: "Promoções e novidades da Kōura para você",
  newsFeedDescription: "Confira as ofertas, lançamentos e avisos publicados pela nossa equipe.",
  newsCatalogLabel: "Ver catálogo",
  newsGroupPromoTitle: "Promoções",
  newsGroupPromoDesc: "Condições especiais por tempo limitado.",
  newsGroupNewsTitle: "Novidades",
  newsGroupNewsDesc: "Novos serviços, melhorias e avisos da Kōura.",
  newsGroupAdTitle: "Destaques",
  newsGroupAdDesc: "Dicas e serviços em destaque.",
  newsShowFallback: true,
};

// Textos editáveis das faixas de /novidades (mesmas chaves de config.js).
const NEWS_TEXT_FIELDS = [
  ['newsPubEyebrow', 60], ['newsPubTitle', 140], ['newsPubDescription', 240],
  ['newsFeedEyebrow', 60], ['newsFeedTitle', 140], ['newsFeedDescription', 240],
  ['newsCatalogLabel', 60],
  ['newsGroupPromoTitle', 80], ['newsGroupPromoDesc', 160],
  ['newsGroupNewsTitle', 80], ['newsGroupNewsDesc', 160],
  ['newsGroupAdTitle', 80], ['newsGroupAdDesc', 160],
];

// Textos padrão antigos (antes da revisão de copy de /novidades).
// Se o valor guardado for exatamente o padrão antigo, vale o novo padrão;
// quem editar no painel tem valor diferente e mantém a própria escolha.
const LEGACY_NEWS_TEXTS = {
  newsPubEyebrow: ['Novidade · Criação digital web'],
  newsPubTitle: ['Seu negócio na internet, pronto para vender pelo WhatsApp'],
  newsFeedEyebrow: ['Fique por dentro', 'Mantenha seu cliente sempre informado'],
  newsFeedTitle: ['Propagandas, novidades e promoções', 'Promoções e novidades que seu cliente lê'],
  newsFeedDescription: ['Publicado pela equipe da Kōura. Atualize a página para ver as novidades mais recentes.'],
  newsGroupAdTitle: ['Propagandas'],
};

function cleanStr(v, max) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s) return '';
  return s.slice(0, max);
}
function cleanPhone(v) {
  if (typeof v !== 'string') return null;
  const digits = v.replace(/\D/g, '');
  if (!digits) return '';
  // aceita 55+DDD+numero ou só DDD+numero
  if (digits.length === 10 || digits.length === 11) return '55' + digits;
  if (digits.length === 12 || digits.length === 13) return digits;
  return null; // inválido: sinaliza erro
}

function normalizeSettings(data) {
  const src = (data && typeof data === 'object') ? data : {};
  const out = { ...DEFAULTS };
  // booleans
  if (typeof src.livrariaEnabled === 'boolean') out.livrariaEnabled = src.livrariaEnabled;
  if (typeof src.newsShowFallback === 'boolean') out.newsShowFallback = src.newsShowFallback;
  // arrays
  for (const key of ['livrariaHiddenCategories', 'livrariaFeaturedCategories']) {
    if (Array.isArray(src[key])) out[key] = [...new Set(src[key].map((v) => String(v || '').trim()).filter(Boolean))].slice(0, 50);
  }
  // strings
  const strFields = [
    ['brand', 80], ['siteUrl', 200], ['whatsappDisplay', 30], ['email', 120],
    ['address', 200], ['hours', 120], ['instagram', 200], ['pixKey', 120],
    ['footerNote', 200], ['defaultMessage', 300],
  ];
  [...strFields, ...NEWS_TEXT_FIELDS].forEach(([k, max]) => { if (typeof src[k] === 'string') out[k] = src[k].trim().slice(0, max); });
  if (typeof src.whatsapp === 'string') {
    const d = src.whatsapp.replace(/\D/g, '');
    if (d.length >= 10 && d.length <= 13) out.whatsapp = d.length <= 11 ? ('55' + d) : d;
  }
  for (const [key, legacy] of Object.entries(LEGACY_NEWS_TEXTS)) {
    if (legacy.includes(out[key])) out[key] = DEFAULTS[key];
  }
  return out;
}

async function readSettings() {
  const raw = await redisGet(KEY);
  if (!raw) return { ...DEFAULTS };
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return normalizeSettings(data);
  } catch {
    return { ...DEFAULTS };
  }
}

module.exports = async function handler(req, res) {
  try {
    if (!hasRedis()) return sendJson(res, 503, { error: 'Armazenamento (Upstash Redis) não configurado.' });

    if (req.method === 'GET') {
      const settings = await readSettings();
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { ok: true, settings });
    }

    if (req.method !== 'PUT' && req.method !== 'PATCH') {
      res.setHeader('Allow', 'GET, PUT, PATCH');
      return sendJson(res, 405, { error: 'Método não permitido.' });
    }
    if (rejectCrossOrigin(req, res)) return;

    const staff = await getStaffSession(req);
    if (!staff) return sendJson(res, 401, { error: 'Acesso restrito à equipe.' });
    if (!hasCap(staff, '*')) return sendJson(res, 403, { error: 'Somente o administrador pode alterar a loja.' });

    const body = await readJsonBody(req);
    const before = await readSettings();
    const settings = { ...before };
    let changed = false;

    if (typeof body.livrariaEnabled === 'boolean') {
      settings.livrariaEnabled = body.livrariaEnabled;
      changed = true;
    }
    if (typeof body.newsShowFallback === 'boolean') {
      settings.newsShowFallback = body.newsShowFallback;
      changed = true;
    }

    for (const key of ['livrariaHiddenCategories', 'livrariaFeaturedCategories']) {
      if (body[key] === undefined) continue;
      if (!Array.isArray(body[key])) {
        return sendJson(res, 400, { error: `${key} deve ser uma lista de categorias.` });
      }
      settings[key] = [...new Set(
        body[key]
          .map((value) => String(value || '').trim())
          .filter((value) => value && value.length <= 40)
      )].slice(0, 50);
      changed = true;
    }

    // Campos de contato/site (texto)
    const textMap = [
      ['brand', 80], ['whatsappDisplay', 30], ['email', 120], ['address', 200],
      ['hours', 120], ['instagram', 200], ['pixKey', 120], ['footerNote', 200], ['defaultMessage', 300],
      ...NEWS_TEXT_FIELDS,
    ];
    for (const [k, max] of textMap) {
      if (body[k] === undefined) continue;
      if (typeof body[k] !== 'string') return sendJson(res, 400, { error: `${k} inválido.` });
      settings[k] = body[k].trim().slice(0, max);
      changed = true;
    }
    if (body.whatsapp !== undefined) {
      if (typeof body.whatsapp !== 'string') return sendJson(res, 400, { error: 'WhatsApp inválido.' });
      const digits = body.whatsapp.replace(/\D/g, '');
      if (digits && (digits.length < 10 || digits.length > 13)) {
        return sendJson(res, 400, { error: 'WhatsApp inválido. Use DDD + número (ex.: 11999998888).' });
      }
      if (digits) settings.whatsapp = digits.length <= 11 ? ('55' + digits) : digits;
      else settings.whatsapp = '';
      changed = true;
    }
    if (body.siteUrl !== undefined) {
      if (typeof body.siteUrl !== 'string') return sendJson(res, 400, { error: 'URL do site inválida.' });
      const v = body.siteUrl.trim().slice(0, 200);
      if (v && !/^https?:\/\//i.test(v)) return sendJson(res, 400, { error: 'URL do site deve começar com https://.' });
      settings.siteUrl = v.replace(/\/+$/, '');
      changed = true;
    }

    if (!changed) {
      return sendJson(res, 400, { error: 'Nenhuma alteração informada.' });
    }

    await redisSet(KEY, JSON.stringify(settings));
    const touched = Object.keys(body || {}).filter((k) => body[k] !== undefined);
    const summary = touched.length === 1 && touched[0] === 'livrariaEnabled'
      ? (settings.livrariaEnabled ? 'Livraria ativada na loja.' : 'Livraria ocultada da loja.')
      : 'Configurações do site atualizadas.';
    await recordAudit(req, {
      actor: 'staff',
      actorEmail: staff.email,
      action: 'store.settings.update',
      entity: 'settings',
      entityId: 'store',
      summary,
      before,
      after: settings,
    });

    return sendJson(res, 200, { ok: true, settings });
  } catch (err) {
    console.error('api/settings error', err);
    return sendJson(res, 500, { error: 'Erro interno.' });
  }
};
