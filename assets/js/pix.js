/* Pix BR Code (EMV) — geração local, sem PSP/API externa. */
(function () {
  function ascii(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E]/g, ' ');
  }

  function emv(id, value) {
    const text = String(value == null ? '' : value);
    return id + String(text.length).padStart(2, '0') + text;
  }

  function crc16(text) {
    let crc = 0xFFFF;
    for (let i = 0; i < text.length; i += 1) {
      crc ^= text.charCodeAt(i) << 8;
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
        crc &= 0xFFFF;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function pixKey() {
    return (window.SITE_CONFIG && window.SITE_CONFIG.pixKey) ? String(window.SITE_CONFIG.pixKey).trim() : '';
  }

  function payload(options) {
    const opts = options || {};
    const key = String(opts.key || pixKey()).trim();
    if (!key) return '';
    const name = ascii(opts.name || 'KOURA IMPRESSOES').toUpperCase().slice(0, 25);
    const city = ascii(opts.city || 'SAO PAULO').toUpperCase().slice(0, 15);
    const amount = Number(opts.amount);
    const txid = String(opts.txid || '***').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***';
    const merchant = emv('00', 'br.gov.bcb.pix') + emv('01', key);
    let base = emv('00', '01')
      + emv('26', merchant)
      + emv('52', '0000')
      + emv('53', '986');
    if (Number.isFinite(amount) && amount > 0) base += emv('54', amount.toFixed(2));
    base += emv('58', 'BR') + emv('59', name) + emv('60', city) + emv('62', emv('05', txid)) + '6304';
    return base + crc16(base);
  }

  function qrSvg(text) {
    if (!text) return '';
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: 'QR Code Pix' });
  }

  window.KouraPix = {
    configured: Boolean(pixKey()),
    key: pixKey,
    payload,
    qrSvg,
    crc16,
  };
})();
