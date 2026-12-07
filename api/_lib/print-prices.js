// api/_lib/print-prices.js
const { redisGet, redisSet, redisUnlink, hasRedis } = require('./redis');

const KEY = 'koura:print-prices:v1';

const DEFAULT_PRICES = {
  paper: {
    'a4-75': { bw: 0.50, color: 1.50 },
    'a4-90': { bw: 0.70, color: 1.90 },
    'a4-couche': { bw: 1.20, color: 2.80 },
    'a3-75': { bw: 1.00, color: 3.00 },
    'a3-couche': { bw: 2.00, color: 5.00 },
  },
  sidesDouble: 1.7,
  finish: { none: 0, grampo: 3.00, espiral: 8.00, capa: 12.00, plastificar: 4.50 },
  quantity: { '50': 0.95, '100': 0.90, '250': 0.85, '500': 0.80 },
  minimum: 5.00,
};

const PAPER_KEYS = Object.keys(DEFAULT_PRICES.paper);
const FINISH_KEYS = Object.keys(DEFAULT_PRICES.finish);
const QTY_KEYS = Object.keys(DEFAULT_PRICES.quantity);

const PAPER_LABELS = {
  'a4-75': 'A4 sulfite 75g',
  'a4-90': 'A4 sulfite 90g',
  'a4-couche': 'A4 couché 170g',
  'a3-75': 'A3 sulfite 75g',
  'a3-couche': 'A3 couché 170g',
};
const FINISH_LABELS = {
  none: 'Sem acabamento',
  grampo: 'Grampo',
  espiral: 'Espiral',
  capa: 'Capa + espiral',
  plastificar: 'Plastificação',
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function num(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return Math.round(n * 100) / 100;
}

function normalize(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = clone(DEFAULT_PRICES);
  PAPER_KEYS.forEach((key) => {
    const paper = src.paper && src.paper[key];
    if (paper) {
      out.paper[key].bw = num(paper.bw, out.paper[key].bw, 0, 1000);
      out.paper[key].color = num(paper.color, out.paper[key].color, 0, 1000);
    }
  });
  out.sidesDouble = num(src.sidesDouble, out.sidesDouble, 1, 3);
  FINISH_KEYS.forEach((key) => {
    if (src.finish && src.finish[key] !== undefined) {
      out.finish[key] = num(src.finish[key], out.finish[key], 0, 1000);
    }
  });
  QTY_KEYS.forEach((key) => {
    if (src.quantity && src.quantity[key] !== undefined) {
      out.quantity[key] = num(src.quantity[key], out.quantity[key], 0.1, 1);
    }
  });
  out.minimum = num(src.minimum, out.minimum, 0, 1000);
  return out;
}


function calculateQuote(input, prices = DEFAULT_PRICES) {
  const src = input && typeof input === 'object' ? input : {};
  const paperKey = PAPER_KEYS.includes(src.paper) ? src.paper : 'a4-75';
  const color = src.color === 'color';
  const double = src.sides === 'double';
  const finishKey = FINISH_KEYS.includes(src.finish) ? src.finish : 'none';
  const pages = Math.max(1, Math.min(999, Number(src.pages) || 1));
  const copies = Math.max(1, Math.min(999, Number(src.copies) || 1));
  const printed = pages * copies;
  const paper = prices.paper[paperKey];
  const unit = color ? paper.color : paper.bw;
  const sidesFactor = double ? Number(prices.sidesDouble) || 1.7 : 1;
  const printing = printed * unit * sidesFactor;
  let factor = 1;
  Object.keys(prices.quantity).forEach((threshold) => {
    if (printed >= Number(threshold)) factor = Math.min(factor, Number(prices.quantity[threshold]));
  });
  const discount = printing * (1 - factor);
  const finishPrice = Number(prices.finish[finishKey]) || 0;
  const finishCost = finishKey === 'plastificar' ? printed * finishPrice : copies * finishPrice;
  const total = Math.max(Number(prices.minimum) || 0, printing * factor + finishCost);
  return {
    paperKey,
    paperLabel: PAPER_LABELS[paperKey],
    color,
    sides: double ? 'double' : 'single',
    sidesLabel: double ? 'Frente e verso' : 'Somente frente',
    finishKey,
    finishLabel: FINISH_LABELS[finishKey],
    pages,
    copies,
    printed,
    unit,
    printing,
    factor,
    discount,
    finishCost,
    total: Math.round(total * 100) / 100,
    perPage: Math.round((total / printed) * 100) / 100,
    perCopy: Math.round((total / copies) * 100) / 100,
  };
}

async function getPrices() {
  if (!hasRedis()) return { prices: clone(DEFAULT_PRICES), custom: false };
  try {
    const raw = await redisGet(KEY);
    if (!raw) return { prices: clone(DEFAULT_PRICES), custom: false };
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return { prices: normalize(parsed), custom: true };
  } catch (err) {
    console.error('print prices read error', err);
    return { prices: clone(DEFAULT_PRICES), custom: false };
  }
}

async function savePrices(input) {
  const prices = normalize(input);
  await redisSet(KEY, JSON.stringify(prices));
  return prices;
}

async function resetPrices() {
  await redisUnlink(KEY);
}

module.exports = {
  KEY,
  DEFAULT_PRICES,
  PAPER_KEYS,
  FINISH_KEYS,
  QTY_KEYS,
  clone,
  normalize,
  getPrices,
  savePrices,
  resetPrices,
  calculateQuote,
  PAPER_LABELS,
  FINISH_LABELS,
};
