export function normalizeDoor(door) {
  const rawAngle = Number(door?.angle ?? door?.rotation ?? 0);
  const angle = (((rawAngle % 360) + 360) % 360);
  return {
    ...door,
    x: Number(door?.x ?? 0),
    y: Number(door?.y ?? 0),
    width: Number(door?.width ?? door?.w ?? door?.length ?? 0.9),
    thickness: Number(door?.thickness ?? 0.08),
    angle,
    flipX: Boolean(door?.flipX ?? door?.mirror ?? false),
    flipSwing: Boolean(door?.flipSwing ?? door?.invertSwing ?? false),
  };
}

export function rotateDoor90(door, delta = 90) {
  const d = normalizeDoor(door);
  return {
    ...d,
    angle: (((d.angle + delta) % 360) + 360) % 360,
  };
}

export function toggleDoorSide(door) {
  const d = normalizeDoor(door);
  return {
    ...d,
    flipX: !d.flipX,
  };
}

export function toggleDoorSwing(door) {
  const d = normalizeDoor(door);
  return {
    ...d,
    flipSwing: !d.flipSwing,
  };
}

export function drawDoor(ctx, door, worldToScreen, zoom, isSelected = false) {
  const d = normalizeDoor(door);
  const center = worldToScreen(d.x, d.y);
  const spanPx = Math.max(14, d.width * zoom);
  const leafPx = spanPx * 0.92;
  const thickPx = Math.max(3, d.thickness * zoom);

  const sx = d.flipX ? -1 : 1;
  const sy = d.flipSwing ? -1 : 1;

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate((d.angle * Math.PI) / 180);
  ctx.scale(sx, sy);

  const hingeX = -spanPx / 2;
  const endX = spanPx / 2;

  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(hingeX - 4, -leafPx - 4, spanPx + 8, leafPx + thickPx + 8);
    ctx.restore();
  }

  // Jamba / línea de vano
  ctx.strokeStyle = isSelected ? '#38bdf8' : '#facc15';
  ctx.lineWidth = Math.max(2.5, thickPx * 0.45);
  ctx.beginPath();
  ctx.moveTo(hingeX, 0);
  ctx.lineTo(endX, 0);
  ctx.stroke();

  // Hoja de puerta abierta (90 grados desde la bisagra)
  ctx.strokeStyle = isSelected ? '#7dd3fc' : '#eab308';
  ctx.lineWidth = Math.max(3, thickPx * 0.5);
  ctx.beginPath();
  ctx.moveTo(hingeX, 0);
  ctx.lineTo(hingeX, -leafPx);
  ctx.stroke();

  // Bisagra visible
  ctx.fillStyle = isSelected ? '#38bdf8' : '#fef08a';
  ctx.beginPath();
  ctx.arc(hingeX, 0, Math.max(3.5, thickPx * 0.45), 0, Math.PI * 2);
  ctx.fill();

  // Arco punteado de abatimiento
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = isSelected ? 'rgba(125, 211, 252, 0.85)' : 'rgba(250, 204, 21, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(hingeX, 0, leafPx, -Math.PI / 2, 0, false);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function renderDoorInspectorHTML(door) {
  const d = normalizeDoor(door);
  return `
    <div id="door-orientation-controls" class="mt-3 pt-3 border-t border-slate-700/80 space-y-2">
      <div class="flex items-center justify-between text-[11px]">
        <span class="font-semibold text-slate-200">Orientación de Puerta</span>
        <span class="font-mono text-cyan-300">${d.angle}° · ${d.flipX ? 'Inv. Lado' : 'Lado A'} · ${d.flipSwing ? 'Inv. Giro' : 'Giro A'}</span>
      </div>
      <div class="grid grid-cols-3 gap-1.5">
        <button type="button" id="btn-door-rotate-90" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-600 border border-slate-600 text-[11px] font-medium text-white transition">
          Girar 90°
        </button>
        <button type="button" id="btn-door-flip-side" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-600 border border-slate-600 text-[11px] font-medium text-white transition">
          Inv. Lado
        </button>
        <button type="button" id="btn-door-flip-swing" class="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-sky-600 border border-slate-600 text-[11px] font-medium text-white transition">
          Inv. Abatir
        </button>
      </div>
      <div class="text-[10px] text-slate-400 font-mono">
        Atajos: [R] Girar 90° · [F] Lado · [V] Abatimiento
      </div>
    </div>
  `;
}

export function bindDoorInspectorEvents({
  container,
  getSelectedDoor,
  updateSelectedDoor,
}) {
  if (!container) return;

  const applyUpdate = (updater) => {
    const current = getSelectedDoor();
    if (!current) return;
    const next = updater(current);
    updateSelectedDoor(next);
  };

  container.querySelector('#btn-door-rotate-90')?.addEventListener('click', () => {
    applyUpdate((d) => rotateDoor90(d, 90));
  });

  container.querySelector('#btn-door-flip-side')?.addEventListener('click', () => {
    applyUpdate((d) => toggleDoorSide(d));
  });

  container.querySelector('#btn-door-flip-swing')?.addEventListener('click', () => {
    applyUpdate((d) => toggleDoorSwing(d));
  });
}

export function attachDoorKeyboardShortcuts({
  getSelectedDoor,
  updateSelectedDoor,
}) {
  const onKeyDown = (e) => {
    const tag = document.activeElement?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const current = getSelectedDoor();
    if (!current) return;

    const key = e.key.toLowerCase();
    if (key === 'r') {
      e.preventDefault();
      updateSelectedDoor(rotateDoor90(current, e.shiftKey ? -90 : 90));
    } else if (key === 'f') {
      e.preventDefault();
      updateSelectedDoor(toggleDoorSide(current));
    } else if (key === 'v') {
      e.preventDefault();
      updateSelectedDoor(toggleDoorSwing(current));
    }
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
