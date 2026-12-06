/* Currículos prontos — cor de destaque e foto (localStorage) */
(function () {
  const ACCENT_KEY = 'koura-cv-accent';
  const PHOTO_KEY = 'koura-cv-photo';
  const DEFAULT_ACCENT = '#0b1b33';

  const root = document.documentElement;
  const photoImg = document.getElementById('cvPhotoImg');
  const colorInput = document.getElementById('cvAccent');
  const fileInput = document.getElementById('cvPhoto');
  const removeBtn = document.getElementById('cvPhotoRemove');
  const swatches = Array.from(document.querySelectorAll('[data-accent]'));

  function applyAccent(hex) {
    root.style.setProperty('--cv-accent', hex || DEFAULT_ACCENT);
    if (colorInput) colorInput.value = hex || DEFAULT_ACCENT;
    swatches.forEach((b) => {
      b.classList.toggle('is-active', String(b.dataset.accent).toLowerCase() === String(hex).toLowerCase());
    });
    try { localStorage.setItem(ACCENT_KEY, hex); } catch (e) { /* ignore */ }
  }

  function applyPhoto(dataUrl) {
    if (!photoImg) return;
    if (dataUrl) {
      photoImg.src = dataUrl;
      photoImg.hidden = false;
      if (removeBtn) removeBtn.hidden = false;
    } else {
      photoImg.removeAttribute('src');
      photoImg.hidden = true;
      if (removeBtn) removeBtn.hidden = true;
    }
    try {
      if (dataUrl) localStorage.setItem(PHOTO_KEY, dataUrl);
      else localStorage.removeItem(PHOTO_KEY);
    } catch (e) { /* ignore */ }
  }

  function readPhoto(file) {
    if (!file || file.type.indexOf('image/') !== 0) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 600;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        applyPhoto(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  swatches.forEach((b) => b.addEventListener('click', () => applyAccent(b.dataset.accent)));
  if (colorInput) colorInput.addEventListener('input', () => applyAccent(colorInput.value));
  if (fileInput) fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    if (f) readPhoto(f);
    fileInput.value = '';
  });
  if (removeBtn) removeBtn.addEventListener('click', () => applyPhoto(''));

  // restaura preferências salvas
  try {
    const savedAccent = localStorage.getItem(ACCENT_KEY) || DEFAULT_ACCENT;
    applyAccent(savedAccent);
    const savedPhoto = localStorage.getItem(PHOTO_KEY);
    if (savedPhoto) applyPhoto(savedPhoto);
  } catch (e) {
    applyAccent(DEFAULT_ACCENT);
  }
})();
