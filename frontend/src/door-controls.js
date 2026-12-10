export function normalizeDoor(raw = {}) {
  return {
    ...raw,
    type: raw.type || 'door',
    x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : 0,
    y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0,
    width: Math.max(0.3, Number(raw.width) || 0.9),
    angle: (((Number(raw.angle) || 0) % 360) + 360) % 360,
    flipX: Boolean(raw.flipX),
    flipSwing: Boolean(raw.flipSwing),
  };
}

export function rotateDoor90(door, delta = 90) {
  const d = normalizeDoor(door);
  return {
    ...d,
    angle: (((d.angle + Number(delta)) % 360) + 360) % 360,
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

export function renderDoorInspectorHTML(door) {
  const d = normalizeDoor(door);
  return `
    <div class="space-y-2 pt-1 border-t border-slate-700/70">
      <div class="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
        Orientación y Abatimiento
      </div>
      <div class="grid grid-cols-3 gap-1.5">
        <button type="button" data-door-action="rotate" class="py-1.5 px-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] font-medium transition">
          Rotar 90° (R)
        </button>
        <button type="button" data-door-action="side" class="py-1.5 px-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] font-medium transition">
          Bisagra (F)
        </button>
        <button type="button" data-door-action="swing" class="py-1.5 px-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 text-[11px] font-medium transition">
          Abatir (V)
        </button>
      </div>
      <div class="flex items-center justify-between text-[10px] font-mono text-slate-400 bg-slate-900/80 px-2 py-1 rounded">
        <span>Ángulo: ${d.angle}°</span>
        <span>Bisagra: ${d.flipX ? 'Der/Inv' : 'Izq/Base'}</span>
        <span>Abat.: ${d.flipSwing ? 'Inv' : 'Base'}</span>
      </div>
    </div>
  `;
}

export function bindDoorInspectorEvents({ container, getSelectedDoor, updateSelectedDoor }) {
  if (!container || typeof getSelectedDoor !== 'function' || typeof updateSelectedDoor !== 'function') {
    return;
  }

  container.querySelector('[data-door-action="rotate"]')?.addEventListener('click', () => {
    const current = getSelectedDoor();
    if (!current) return;
    updateSelectedDoor(rotateDoor90(current, 90));
  });

  container.querySelector('[data-door-action="side"]')?.addEventListener('click', () => {
    const current = getSelectedDoor();
    if (!current) return;
    updateSelectedDoor(toggleDoorSide(current));
  });

  container.querySelector('[data-door-action="swing"]')?.addEventListener('click', () => {
    const current = getSelectedDoor();
    if (!current) return;
    updateSelectedDoor(toggleDoorSwing(current));
  });
}
