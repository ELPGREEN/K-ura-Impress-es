// api/livraria-page.js — entrega /livraria somente quando ativada no painel.
const fs = require('fs');
const path = require('path');
const { hasRedis, redisGet } = require('../_lib/redis');

const KEY = 'koura:store:settings:v1';

async function isEnabled() {
  if (!hasRedis()) return false;
  try {
    const raw = await redisGet(KEY);
    if (!raw) return false;
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Boolean(data && data.livrariaEnabled === true);
  } catch {
    return false;
  }
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  Object.entries(extraHeaders).forEach(([key, value]) => res.setHeader(key, value));
  res.end(html);
}

module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      res.statusCode = 405;
      res.end('Método não permitido.');
      return;
    }

    const enabled = await isEnabled();
    if (!enabled) {
      res.statusCode = 302;
      res.setHeader('Location', '/?livraria=off');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.end();
      return;
    }

    const file = path.join(process.cwd(), 'livraria-page.html');
    let html = '';
    try {
      html = fs.readFileSync(file, 'utf8');
    } catch (err) {
      console.error('livraria-page read error', err);
      sendHtml(res, 500, '<!doctype html><meta charset="utf-8"><title>Livraria</title><p>Não foi possível carregar a livraria. <a href="/">Voltar ao site</a>.</p>');
      return;
    }

    // Remove o noindex enquanto a página está ativa.
    html = html.replace(
      '<meta name="robots" content="noindex, follow" />',
      '<meta name="robots" content="index, follow, max-image-preview:large" />',
    );
    if (req.method === 'HEAD') {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.end();
      return;
    }
    sendHtml(res, 200, html);
  } catch (err) {
    console.error('livraria-page error', err);
    sendHtml(res, 500, '<!doctype html><meta charset="utf-8"><title>Livraria</title><p>Erro ao carregar a livraria. <a href="/">Voltar ao site</a>.</p>');
  }
};
