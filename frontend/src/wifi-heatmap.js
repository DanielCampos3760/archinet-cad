export const WALL_MATERIALS = {
  concrete: {
    label: 'Concreto Armado / Carga',
    loss5G: 18.0,
    loss24G: 12.0,
    color: '#94a3b8',
    defaultThickness: 0.18,
  },
  brick: {
    label: 'Ladrillo / Block',
    loss5G: 12.0,
    loss24G: 8.0,
    color: '#e2e8f0',
    defaultThickness: 0.15,
  },
  drywall: {
    label: 'Tablaroca / Yeso',
    loss5G: 4.5,
    loss24G: 3.0,
    color: '#cbd5e1',
    defaultThickness: 0.12,
  },
  glass: {
    label: 'Vidrio Templado / Cancel',
    loss5G: 3.5,
    loss24G: 2.0,
    color: '#38bdf8',
    defaultThickness: 0.06,
  },
  wood: {
    label: 'Madera / Celosía',
    loss5G: 4.0,
    loss24G: 2.5,
    color: '#d97706',
    defaultThickness: 0.08,
  },
};

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

export class SmartWifiHeatmapTool {
  constructor() {
    this.band = '5ghz';
    this.txPowerDbm = 20;
    this.stepMeters = 0.25;
  }

  inferRole(dev) {
    const raw = String(dev?.type || '').toLowerCase();
    const name = String(dev?.name || '').toLowerCase();
    if (
      raw === 'modem' ||
      raw === 'ont' ||
      name.includes('módem') ||
      name.includes('modem') ||
      name.includes('ont') ||
      name.includes('infinitum')
    ) {
      return 'modem';
    }
    if (
      raw === 'deco' ||
      raw === 'ap' ||
      raw === 'mesh' ||
      name.includes('deco') ||
      name.includes('mesh') ||
      name.includes('be22') ||
      name.includes('be63')
    ) {
      return 'deco';
    }
    if (raw === 'echo_hub' || name.includes('echo hub')) return 'echo_hub';
    if (raw === 'echo_dot' || name.includes('echo')) return 'echo_dot';
    if (raw === 'smart_switch' || raw === 'sensor') return 'smart_switch';
    return 'deco';
  }

  getDefaultNetwork(dev) {
    if (dev?.wifiNetwork && String(dev.wifiNetwork).trim()) {
      return String(dev.wifiNetwork).trim();
    }
    return this.inferRole(dev) === 'modem' ? 'Red Infinitum' : 'Red Mesh Deco';
  }

  getWallLossDb(wall) {
    const matKey = wall?.material || (wall?.exterior ? 'concrete' : 'brick');
    const mat = WALL_MATERIALS[matKey] || WALL_MATERIALS.brick;
    return this.band === '2.4ghz' ? mat.loss24G : mat.loss5G;
  }

  estimateDbmAtPoint(px, py, dev, walls = []) {
    const dist = Math.max(0.35, Math.hypot(px - dev.x, py - dev.y));
    const freqFactor = this.band === '2.4ghz' ? 34.5 : 41.5;
    const freeSpaceLoss = freqFactor + 20 * Math.log10(dist);

    let wallLoss = 0;
    for (const w of walls) {
      if (segmentsIntersect(dev.x, dev.y, px, py, w.x1, w.y1, w.x2, w.y2)) {
        wallLoss += this.getWallLossDb(w);
      }
    }

    const radiusBoost = dev.wifiRadius ? Math.max(-4, Math.min(6, (dev.wifiRadius - 5.5) * 1.1)) : 0;
    return this.txPowerDbm + radiusBoost - freeSpaceLoss - wallLoss;
  }

  dbmToColor(dbm, alpha = 0.42) {
    if (dbm >= -55) return `rgba(16, 185, 129, ${alpha})`;
    if (dbm >= -67) return `rgba(132, 204, 22, ${alpha})`;
    if (dbm >= -75) return `rgba(245, 158, 11, ${alpha})`;
    if (dbm >= -82) return `rgba(249, 115, 22, ${alpha})`;
    return `rgba(244, 63, 94, ${alpha * 0.65})`;
  }

  renderSheet(ctx, width, height, plan, worldToScreen, zoom, enabledDeviceIds = null) {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const p0 = worldToScreen(0, plan.depth);
    const p1 = worldToScreen(plan.width, 0);
    const planLeft = p0.x;
    const planTop = p0.y;
    const planW = p1.x - p0.x;
    const planH = p1.y - p0.y;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(planLeft, planTop, planW, planH);

    const activeDevices = (plan.devices || []).filter((d) => {
      const role = this.inferRole(d);
      if (role !== 'modem' && role !== 'deco') return false;
      if (enabledDeviceIds && !enabledDeviceIds.has(d.id)) return false;
      return true;
    });

    const step = this.stepMeters;
    const cellPxW = Math.max(4, step * zoom + 0.5);
    const cellPxH = Math.max(4, step * zoom + 0.5);

    let totalCells = 0;
    let goodCells = 0;
    let fairCells = 0;
    let deadCells = 0;

    if (activeDevices.length > 0) {
      for (let x = 0; x < plan.width; x += step) {
        for (let y = 0; y < plan.depth; y += step) {
          const cx = x + step / 2;
          const cy = y + step / 2;

          let bestDbm = -120;
          for (const dev of activeDevices) {
            const dbm = this.estimateDbmAtPoint(cx, cy, dev, plan.walls || []);
            if (dbm > bestDbm) bestDbm = dbm;
          }

          totalCells++;
          if (bestDbm >= -67) goodCells++;
          else if (bestDbm >= -78) fairCells++;
          else deadCells++;

          const sp = worldToScreen(x, y + step);
          ctx.fillStyle = this.dbmToColor(bestDbm, 0.44);
          ctx.fillRect(sp.x, sp.y, cellPxW, cellPxH);
        }
      }
    }

    // Muros sobre el mapa de calor
    (plan.walls || []).forEach((wall) => {
      const a = worldToScreen(wall.x1, wall.y1);
      const b = worldToScreen(wall.x2, wall.y2);
      const matKey = wall.material || (wall.exterior ? 'concrete' : 'brick');
      const mat = WALL_MATERIALS[matKey] || WALL_MATERIALS.brick;

      ctx.save();
      ctx.lineCap = 'square';
      ctx.strokeStyle = mat.color;
      ctx.lineWidth = Math.max(3.5, (wall.thickness || 0.15) * zoom);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    });

    // Etiquetas de espacios
    (plan.labels || []).forEach((lbl) => {
      const pos = worldToScreen(lbl.x, lbl.y);
      ctx.save();
      ctx.font = '700 10px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.fillText(lbl.text, pos.x, pos.y);
      ctx.restore();
    });

    // Nodos Wi-Fi activos
    activeDevices.forEach((dev) => {
      const pos = worldToScreen(dev.x, dev.y);
      ctx.save();
      ctx.fillStyle = this.inferRole(dev) === 'modem' ? '#06b6d4' : '#0284c7';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 11px "Inter", sans-serif';
      const label = `${dev.name} (${this.getDefaultNetwork(dev)})`;
      const tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.beginPath();
      ctx.roundRect(pos.x - tw / 2, pos.y - 28, tw, 16, 4);
      ctx.fill();

      ctx.fillStyle = '#e0f2fe';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pos.x, pos.y - 20);
      ctx.restore();
    });

    const pct = (n) => (totalCells > 0 ? Math.round((n / totalCells) * 100) : 0);
    return {
      stats: {
        goodPct: pct(goodCells),
        fairPct: pct(fairCells),
        deadPct: pct(deadCells),
      },
    };
  }
}
