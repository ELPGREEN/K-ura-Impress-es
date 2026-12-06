// api/_lib/store.js
const ORDERS_KEY = 'koura:orders:v2';

if (!globalThis.__KOURA_MEMORY_ORDERS__) {
  globalThis.__KOURA_MEMORY_ORDERS__ = [];
}

function hasKvConfig() {
  return Boolean(process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN);
}

async function kvRequest(commandArray) {
  const url = process.env.KV_REST_API_URL;
  const token = process.env.KV_REST_API_TOKEN;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(commandArray)
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Erro KV (${response.status}): ${errText}`);
  }

  const data = await response.json();
  return data.result;
}

async function listOrders() {
  if (!hasKvConfig()) {
    return {
      mode: 'memory-ephemeral',
      orders: [...globalThis.__KOURA_MEMORY_ORDERS__]
    };
  }

  const raw = await kvRequest(['GET', ORDERS_KEY]);
  if (!raw) {
    return { mode: 'kv-persistent', orders: [] };
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      mode: 'kv-persistent',
      orders: Array.isArray(parsed) ? parsed : []
    };
  } catch {
    return { mode: 'kv-persistent', orders: [] };
  }
}

async function saveOrders(orders) {
  const sorted = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (!hasKvConfig()) {
    globalThis.__KOURA_MEMORY_ORDERS__ = sorted;
    return { mode: 'memory-ephemeral', orders: sorted };
  }

  await kvRequest(['SET', ORDERS_KEY, JSON.stringify(sorted)]);
  return { mode: 'kv-persistent', orders: sorted };
}

module.exports = {
  hasKvConfig,
  listOrders,
  saveOrders
};
