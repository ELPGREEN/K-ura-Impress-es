// api/_lib/telegram.js
// Notificações simples via Bot API. Falha de Telegram nunca derruba pagamento.
function token() {
  return String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

function apiBase() {
  return String(process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
}

function isConfigured() {
  return Boolean(token());
}

async function sendMessage(chatId, text) {
  const id = String(chatId || '').trim();
  const bot = token();
  if (!id || !bot) return { ok: false, skipped: true };
  try {
    const res = await fetch(`${apiBase()}/bot${bot}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: id,
        text: String(text || '').slice(0, 4000),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return { ok: false, error: data.description || `Telegram ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message };
  }
}

module.exports = { isConfigured, sendMessage };
