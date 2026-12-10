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
  constructor({ getPlan, pushHistory, snapValue, onRender, onToast }) {
    this.getPlan = getPlan;
    this.pushHistory = pushHistory;
    this.snapValue = snapValue || ((v) => Math.round(v * 100) / 100);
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

  /**
   * Detecta trazos oscuros (muros/líneas en foto o croquis) y genera segmentos en metros.
   */
  extractWallsFromImage({ material = 'brick', replaceExisting = false } = {}) {
    const plan = this.getPlan();
    const u = normalizeUnderlay(plan?.underlay);
    if (!u || !u.dataUrl) {
      this.onToast('Primero sube una foto o plano de referencia');
      return 0;
    }

    const sourceImg = this.cachedSrc === u.dataUrl && this.cachedReady && this.cachedImg
      ? this.cachedImg
      : null;

    if (!sourceImg) {
      this.onToast('La imagen aún está cargando, intenta de nuevo en un segundo');
      return 0;
    }

    const off = document.createElement('canvas');
    const maxDim = 240;
    const ratio = (sourceImg.naturalWidth || 1) / Math.max(1, sourceImg.naturalHeight || 1);
    off.width = ratio >= 1 ? maxDim : Math.max(40, Math.round(maxDim * ratio));
    off.height = ratio >= 1 ? Math.max(40, Math.round(maxDim / ratio)) : maxDim;

    const octx = off.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, off.width, off.height);
    octx.drawImage(sourceImg, 0, 0, off.width, off.height);

    const { data } = octx.getImageData(0, 0, off.width, off.height);
    const cols = off.width;
    const rows = off.height;

    // Luminancia promedio para adaptar umbral a fotos con distinto brillo/contraste
    let lumSum = 0;
    for (let i = 0; i < data.length; i += 4) {
      lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const avgLum = lumSum / (cols * rows);
    const threshold = Math.max(55, Math.min(205, avgLum * 0.68));

    const isDark = (c, r) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return false;
      const idx = (r * cols + c) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      return lum < threshold;
    };

    const pxToWorld = (c, r) => {
      const nx = c / cols;
      const ny = r / rows;
      // ny=0 es arriba en imagen -> y = u.y + u.height; ny=1 es abajo -> y = u.y
      const wx = this.snapValue(u.x + nx * u.width);
      const wy = this.snapValue(u.y + (1 - ny) * u.height);
      return { x: wx, y: wy };
    };

    const rawSegments = [];
    const minRunPx = Math.max(4, Math.round(Math.min(cols, rows) * 0.04));

    // Corridas horizontales
    for (let r = 0; r < rows; r += 2) {
      let startC = null;
      for (let c = 0; c <= cols; c++) {
        const dark = c < cols && (isDark(c, r) || isDark(c, r + 1));
        if (dark && startC === null) {
          startC = c;
        } else if (!dark && startC !== null) {
          const runLen = c - startC;
          if (runLen >= minRunPx) {
            const p1 = pxToWorld(startC, r);
            const p2 = pxToWorld(c - 1, r);
            if (Math.hypot(p2.x - p1.x, p2.y - p1.y) >= 0.25) {
              rawSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
            }
          }
          startC = null;
        }
      }
    }

    // Corridas verticales
    for (let c = 0; c < cols; c += 2) {
      let startR = null;
      for (let r = 0; r <= rows; r++) {
        const dark = r < rows && (isDark(c, r) || isDark(c + 1, r));
        if (dark && startR === null) {
          startR = r;
        } else if (!dark && startR !== null) {
          const runLen = r - startR;
          if (runLen >= minRunPx) {
            const p1 = pxToWorld(c, startR);
            const p2 = pxToWorld(c, r - 1);
            if (Math.hypot(p2.x - p1.x, p2.y - p1.y) >= 0.25) {
              rawSegments.push({ x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y });
            }
          }
          startR = null;
        }
      }
    }

    // Deduplicar segmentos idénticos
    const uniqueMap = new Map();
    for (const seg of rawSegments) {
      const a = `${seg.x1.toFixed(2)},${seg.y1.toFixed(2)}`;
      const b = `${seg.x2.toFixed(2)},${seg.y2.toFixed(2)}`;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!uniqueMap.has(key)) uniqueMap.set(key, seg);
    }

    const generated = [...uniqueMap.values()].slice(0, 120).map((seg, idx) => ({
      id: `w_auto_${Date.now().toString(36)}_${idx}`,
      x1: seg.x1,
      y1: seg.y1,
      x2: seg.x2,
      y2: seg.y2,
      thickness: material === 'concrete' ? 0.18 : 0.15,
      exterior: material === 'concrete',
      material,
    }));

    if (generated.length === 0) {
      this.onToast('No se detectaron muros claros; ajusta opacidad/contraste o traza con Dibujar Muro');
      return 0;
    }

    this.pushHistory();
    if (replaceExisting) {
      plan.walls = generated;
    } else {
      plan.walls = [...(plan.walls || []), ...generated];
    }

    this.onRender?.();
    this.onToast(`${generated.length} muros generados desde la foto`);
    return generated.length;
  }

  loadFile(file, { autoBuild = false, material = 'brick', replaceExisting = false } = {}) {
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

        this.cachedSrc = dataUrl;
        this.cachedImg = probe;
        this.cachedReady = true;

        this.syncControls();
        this.onRender?.();
        this.onToast(`Foto "${file.name}" cargada`);

        if (autoBuild) {
          this.extractWallsFromImage({ material, replaceExisting });
        }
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
      if (!file) return;
      const autoBuild = Boolean(document.getElementById('chk-underlay-autobuild')?.checked);
      const material = document.getElementById('sel-wall-material')?.value || 'brick';
      const replaceExisting = Boolean(document.getElementById('chk-underlay-replace')?.checked);
      this.loadFile(file, { autoBuild, material, replaceExisting });
      e.target.value = '';
    });

    document.getElementById('btn-underlay-build-walls')?.addEventListener('click', () => {
      const material = document.getElementById('sel-wall-material')?.value || 'brick';
      const replaceExisting = Boolean(document.getElementById('chk-underlay-replace')?.checked);
      this.extractWallsFromImage({ material, replaceExisting });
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
