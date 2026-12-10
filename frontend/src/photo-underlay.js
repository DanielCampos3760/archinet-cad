export function normalizeUnderlay(raw) {
  if (!raw || !raw.dataUrl) return null;
  return {
    dataUrl: String(raw.dataUrl),
    name: String(raw.name || 'Plano de referencia'),
    x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : 0,
    y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0,
    width: Math.max(0.5, Number(raw.width) || 20.0),
    height: Math.max(0.5, Number(raw.height) || 8.0),
    opacity: Math.max(0.05, Math.min(1, Number(raw.opacity ?? 0.42))),
    rotation: Number(raw.rotation) || 0,
    visible: raw.visible !== false,
    locked: Boolean(raw.locked),
    aspectRatio: Number(raw.aspectRatio) || 2.5,
  };
}

export class PhotoUnderlayManager {
  constructor({ getPlan, pushHistory, onRender, onToast }) {
    this.getPlan = getPlan;
    this.pushHistory = pushHistory;
    this.onRender = onRender;
    this.onToast = onToast || (() => {});
    this.cachedSrc = null;
    this.cachedImg = null;
    this.cachedReady = false;
  }

  ensureImageLoaded(dataUrl) {
    if (!dataUrl) {
      this.cachedSrc = null;
      this.cachedImg = null;
      this.cachedReady = false;
      return;
    }
    if (this.cachedSrc === dataUrl) return;

    this.cachedSrc = dataUrl;
    this.cachedReady = false;
    const img = new Image();
    img.onload = () => {
      if (this.cachedSrc === dataUrl) {
        this.cachedReady = true;
        this.onRender?.();
      }
    };
    img.src = dataUrl;
    this.cachedImg = img;
  }

  draw(ctx, plan, worldToScreen, zoom) {
    const u = normalizeUnderlay(plan?.underlay);
    if (!u || !u.visible) return;

    this.ensureImageLoaded(u.dataUrl);
    if (!this.cachedReady || !this.cachedImg) return;

    const topLeft = worldToScreen(u.x, u.y + u.height);
    const pw = u.width * zoom;
    const ph = u.height * zoom;
    const cx = topLeft.x + pw / 2;
    const cy = topLeft.y + ph / 2;

    ctx.save();
    ctx.globalAlpha = u.opacity;
    ctx.translate(cx, cy);
    ctx.rotate((-u.rotation * Math.PI) / 180);
    ctx.drawImage(this.cachedImg, -pw / 2, -ph / 2, pw, ph);
    ctx.restore();
  }

  loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.onToast('Selecciona un archivo de imagen válido (JPG, PNG, WebP)');
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl !== 'string') return;

      const probe = new Image();
      probe.onload = () => {
        const plan = this.getPlan();
        if (!plan) return;

        const natW = probe.naturalWidth || 1000;
        const natH = probe.naturalHeight || 500;
        const aspect = natW / natH;

        const targetW = plan.width || 20.0;
        const fittedH = Math.round((targetW / aspect) * 100) / 100;

        this.pushHistory();
        plan.underlay = normalizeUnderlay({
          dataUrl,
          name: file.name,
          x: 0,
          y: 0,
          width: targetW,
          height: fittedH,
          opacity: 0.42,
          rotation: 0,
          visible: true,
          locked: false,
          aspectRatio: aspect,
        });

        this.syncControls();
        this.onRender?.();
        this.onToast(`Foto "${file.name}" precargada para calcar`);
      };
      probe.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  syncControls() {
    const plan = this.getPlan();
    const u = normalizeUnderlay(plan?.underlay);
    const emptyBox = document.getElementById('underlay-empty-state');
    const activeBox = document.getElementById('underlay-controls');
    if (!emptyBox || !activeBox) return;

    if (!u) {
      emptyBox.classList.remove('hidden');
      activeBox.classList.add('hidden');
      return;
    }

    emptyBox.classList.add('hidden');
    activeBox.classList.remove('hidden');

    document.getElementById('lbl-underlay-name').textContent = u.name;
    document.getElementById('chk-underlay-visible').checked = u.visible;
    document.getElementById('chk-underlay-locked').checked = u.locked;
    document.getElementById('rng-underlay-opacity').value = String(Math.round(u.opacity * 100));
    document.getElementById('lbl-underlay-opacity').textContent = `${Math.round(u.opacity * 100)}%`;
    document.getElementById('inp-underlay-w').value = u.width.toFixed(2);
    document.getElementById('inp-underlay-h').value = u.height.toFixed(2);
    document.getElementById('inp-underlay-x').value = u.x.toFixed(2);
    document.getElementById('inp-underlay-y').value = u.y.toFixed(2);
  }

  bindUI() {
    const inpFile = document.getElementById('inp-underlay-file');
    inpFile?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) this.loadFile(file);
      e.target.value = '';
    });

    document.getElementById('chk-underlay-visible')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      u.visible = e.target.checked;
      this.onRender?.();
    });

    document.getElementById('chk-underlay-locked')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      u.locked = e.target.checked;
      this.onToast(u.locked ? 'Imagen de fondo bloqueada' : 'Imagen de fondo desbloqueada');
    });

    document.getElementById('rng-underlay-opacity')?.addEventListener('input', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      const pct = Number(e.target.value) || 40;
      u.opacity = pct / 100;
      document.getElementById('lbl-underlay-opacity').textContent = `${pct}%`;
      this.onRender?.();
    });

    document.getElementById('inp-underlay-w')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      this.pushHistory();
      const newW = Math.max(0.5, parseFloat(e.target.value) || u.width);
      u.width = newW;
      if (document.getElementById('chk-underlay-ratio')?.checked && u.aspectRatio) {
        u.height = Math.round((newW / u.aspectRatio) * 100) / 100;
      }
      this.syncControls();
      this.onRender?.();
    });

    document.getElementById('inp-underlay-h')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      this.pushHistory();
      const newH = Math.max(0.5, parseFloat(e.target.value) || u.height);
      u.height = newH;
      if (document.getElementById('chk-underlay-ratio')?.checked && u.aspectRatio) {
        u.width = Math.round(newH * u.aspectRatio * 100) / 100;
      }
      this.syncControls();
      this.onRender?.();
    });

    document.getElementById('inp-underlay-x')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      this.pushHistory();
      u.x = parseFloat(e.target.value) || 0;
      this.onRender?.();
    });

    document.getElementById('inp-underlay-y')?.addEventListener('change', (e) => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      this.pushHistory();
      u.y = parseFloat(e.target.value) || 0;
      this.onRender?.();
    });

    document.getElementById('btn-underlay-fit-terrain')?.addEventListener('click', () => {
      const plan = this.getPlan();
      const u = plan?.underlay;
      if (!u) return;
      this.pushHistory();
      u.x = 0;
      u.y = 0;
      u.width = plan.width;
      u.height = plan.depth;
      this.syncControls();
      this.onRender?.();
      this.onToast(`Imagen ajustada a ${plan.width}m × ${plan.depth}m`);
    });

    document.getElementById('btn-underlay-rotate')?.addEventListener('click', () => {
      const u = this.getPlan()?.underlay;
      if (!u) return;
      this.pushHistory();
      u.rotation = ((u.rotation || 0) + 90) % 360;
      const prevW = u.width;
      u.width = u.height;
      u.height = prevW;
      if (u.aspectRatio) u.aspectRatio = 1 / u.aspectRatio;
      this.syncControls();
      this.onRender?.();
    });

    document.getElementById('btn-underlay-remove')?.addEventListener('click', () => {
      const plan = this.getPlan();
      if (!plan?.underlay) return;
      this.pushHistory();
      plan.underlay = null;
      this.syncControls();
      this.onRender?.();
      this.onToast('Foto de referencia eliminada');
    });
  }
}
