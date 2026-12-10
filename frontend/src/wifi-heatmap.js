export const WALL_MATERIALS = {
  concrete: { label: 'Concreto Armado / Carga', loss24G: 12, loss5G: 18, color: '#f8fafc', defaultThickness: 0.18 },
  brick: { label: 'Ladrillo / Block', loss24G: 8, loss5G: 12, color: '#cbd5e1', defaultThickness: 0.15 },
  drywall: { label: 'Tablaroca / Yeso', loss24G: 2.5, loss5G: 4.5, color: '#94a3b8', defaultThickness: 0.12 },
  glass: { label: 'Vidrio Templado / Cancel', loss24G: 2.0, loss5G: 3.5, color: '#38bdf8', defaultThickness: 0.08 },
  wood: { label: 'Madera / Celosía', loss24G: 2.5, loss5G: 4.0, color: '#d97706', defaultThickness: 0.10 },
};

function segmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) return false;
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class SmartWifiHeatmapTool {
  constructor() {
    this.band = '5ghz';
    this.cellSizeM = 0.25;
  }

  inferRole(dev) {
    const n = (dev.name || '').toLowerCase();
    if (dev.type === 'modem' || /m[oó]dem|infinitum|ont|router|telmex/.test(n)) return 'modem';
    if (dev.type === 'echo_hub' || /echo\s*hub/.test(n)) return 'echo_hub';
    if (dev.type === 'echo_dot' || /echo/.test(n)) return 'echo_dot';
    if (dev.type === 'smart_switch' || /cuby|switch|relay/.test(n)) return 'smart_switch';
    return dev.type || 'deco';
  }

  getDefaultNetwork(dev) {
    if (dev.wifiNetwork && dev.wifiNetwork.trim()) return dev.wifiNetwork.trim();
    return this.inferRole(dev) === 'modem' ? 'Red Infinitum' : 'Red Mesh Deco';
  }

  computeRssiAtPoint(px, py, emitters, walls, band = '5ghz') {
    if (!emitters.length) return -95;
    let bestRssi = -95;

    for (const dev of emitters) {
      const dist = Math.max(0.35, Math.hypot(px - dev.x, py - dev.y));
      const txPower =
        band === '2.4ghz'
          ? dev.specsSnapshot?.tx_power_dbm?.['2.4'] ?? 20
          : dev.specsSnapshot?.tx_power_dbm?.['5'] ?? 23;

      const freqLoss = band === '2.4ghz' ? 40.0 : 46.4;
      const pathLoss = freqLoss + 22 * Math.log10(dist);

      let wallLoss = 0;
      for (const w of walls) {
        if (segmentsIntersect(dev.x, dev.y, px, py, w.x1, w.y1, w.x2, w.y2)) {
          const matKey = w.material || (w.exterior ? 'concrete' : 'brick');
          const mat = WALL_MATERIALS[matKey] || WALL_MATERIALS.brick;
          wallLoss += band === '2.4ghz' ? mat.loss24G : mat.loss5G;
        }
      }

      const rssi = txPower - pathLoss - wallLoss;
      if (rssi > bestRssi) bestRssi = rssi;
    }

    return bestRssi;
  }

  rssiToColor(rssi) {
    if (rssi >= -55) return 'rgba(16, 185, 129, 0.62)';
    if (rssi >= -67) return 'rgba(52, 211, 153, 0.54)';
    if (rssi >= -75) return 'rgba(250, 204, 21, 0.52)';
    if (rssi >= -83) return 'rgba(249, 115, 22, 0.50)';
    return 'rgba(239, 68, 68, 0.42)';
  }

  renderSheet(ctx, canvasWidth, canvasHeight, plan, worldToScreen, zoom, enabledDeviceIds = null) {
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    const pTopLeft = worldToScreen(0, plan.depth);
    const pBotRight = worldToScreen(plan.width, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(pTopLeft.x, pTopLeft.y, pBotRight.x - pTopLeft.x, pBotRight.y - pTopLeft.y);

    const emitters = (plan.devices || []).filter((d) => {
      if (enabledDeviceIds && !enabledDeviceIds.has(d.id)) return false;
      const role = this.inferRole(d);
      return role === 'modem' || role === 'deco';
    });

    const step = this.cellSizeM;
    const cols = Math.ceil(plan.width / step);
    const rows = Math.ceil(plan.depth / step);
    let goodCells = 0;
    let fairCells = 0;
    let deadCells = 0;

    for (let ix = 0; ix < cols; ix++) {
      for (let iy = 0; iy < rows; iy++) {
        const wx = ix * step + step / 2;
        const wy = iy * step + step / 2;
        const rssi = this.computeRssiAtPoint(wx, wy, emitters, plan.walls || [], this.band);

        if (rssi >= -67) goodCells++;
        else if (rssi >= -78) fairCells++;
        else deadCells++;

        const scrA = worldToScreen(ix * step, (iy + 1) * step);
        const scrB = worldToScreen((ix + 1) * step, iy * step);
        ctx.fillStyle = this.rssiToColor(rssi);
        ctx.fillRect(scrA.x, scrA.y, scrB.x - scrA.x + 0.6, scrB.y - scrA.y + 0.6);
      }
    }

    (plan.furniture || []).forEach((item) => {
      const pos = worldToScreen(item.x, item.y);
      const pw = item.w * zoom;
      const ph = item.h * zoom;
      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.rotate((-item.angle * Math.PI) / 180);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
      ctx.restore();
    });

    (plan.walls || []).forEach((w) => {
      const a = worldToScreen(w.x1, w.y1);
      const b = worldToScreen(w.x2, w.y2);
      const matKey = w.material || (w.exterior ? 'concrete' : 'brick');
      const mat = WALL_MATERIALS[matKey] || WALL_MATERIALS.brick;
      ctx.strokeStyle = mat.color;
      ctx.lineWidth = Math.max(4, (w.thickness || 0.15) * zoom);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });

    (plan.devices || []).forEach((dev) => {
      const isActive = !enabledDeviceIds || enabledDeviceIds.has(dev.id);
      const role = this.inferRole(dev);
      const p = worldToScreen(dev.x, dev.y);

      ctx.save();
      ctx.globalAlpha = isActive ? 1.0 : 0.35;
      ctx.fillStyle = role === 'modem' ? '#06b6d4' : '#0284c7';
      ctx.strokeStyle = isActive ? '#ffffff' : '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(role === 'modem' ? 'M' : 'D', p.x, p.y);

      const netLabel = this.getDefaultNetwork(dev);
      const badgeText = `${dev.name} [${netLabel}]`;
      ctx.font = '600 10px "Inter", sans-serif';
      const tw = ctx.measureText(badgeText).width + 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.beginPath();
      ctx.roundRect(p.x - tw / 2, p.y - 29, tw, 16, 4);
      ctx.fill();
      ctx.fillStyle = isActive ? '#e0f2fe' : '#94a3b8';
      ctx.fillText(badgeText, p.x, p.y - 21);
      ctx.restore();
    });

    const total = Math.max(1, goodCells + fairCells + deadCells);
    return {
      stats: {
        goodPct: Math.round((goodCells / total) * 100),
        fairPct: Math.round((fairCells / total) * 100),
        deadPct: Math.round((deadCells / total) * 100),
      },
    };
  }
}
