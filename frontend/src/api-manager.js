const API_BASE = 'http://localhost:3001/api';

export class ProjectVersionManager {
  constructor({ getPlan, setPlan, getDefaultPlan, onToast }) {
    this.getPlan = getPlan;
    this.setPlan = setPlan;
    this.getDefaultPlan = getDefaultPlan;
    this.onToast = onToast;

    this.projects = [];
    this.versions = [];
    this.currentProjectId = null;
    this.currentVersionId = null;
  }

  async init() {
    this.selProject = document.getElementById('sel-project');
    this.selVersion = document.getElementById('sel-version');
    this.btnNewProject = document.getElementById('btn-new-project');
    this.btnSaveVersion = document.getElementById('btn-save-version');

    this.bindEvents();
    await this.loadProjects();
  }

  bindEvents() {
    this.selProject?.addEventListener('change', async (e) => {
      this.currentProjectId = e.target.value;
      await this.loadVersions(this.currentProjectId);
    });

    this.selVersion?.addEventListener('change', async (e) => {
      const verId = e.target.value;
      if (!verId) return;
      await this.loadVersionPlan(this.currentProjectId, verId);
    });

    this.btnNewProject?.addEventListener('click', async () => {
      const name = prompt('Nombre de la nueva casa / plano:');
      if (!name || !name.trim()) return;
      await this.createProject(name.trim());
    });

    this.btnSaveVersion?.addEventListener('click', async () => {
      if (!this.currentProjectId) return;
      await this.saveNewVersion();
    });
  }

  async safeFetch(url, options = {}) {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${txt || res.statusText}`);
    }
    return res.json();
  }

  async loadProjects(preferredProjectId = null) {
    if (!this.selProject) return;
    this.selProject.innerHTML = `<option value="">Cargando...</option>`;

    try {
      const data = await this.safeFetch(`${API_BASE}/projects`);
      this.projects = Array.isArray(data) ? data : (data.projects || []);

      if (!this.projects.length) {
        const created = await this.createProject('Casa Principal 20×8 m', true);
        if (created) return;
      }

      this.selProject.innerHTML = this.projects
        .map((p) => `<option value="${p.id}">${p.name || p.title || `Proyecto ${p.id}`}</option>`)
        .join('');

      const target =
        this.projects.find((p) => String(p.id) === String(preferredProjectId)) ||
        this.projects[0];

      this.currentProjectId = target.id;
      this.selProject.value = String(target.id);
      await this.loadVersions(this.currentProjectId);
    } catch (err) {
      console.error('Error cargando proyectos:', err);
      this.selProject.innerHTML = `<option value="local">Proyecto Local (sin DB)</option>`;
      this.renderLocalVersionFallback();
      this.onToast?.('No se pudo conectar a /api/projects; usando plano local');
    }
  }

  renderLocalVersionFallback() {
    if (!this.selVersion) return;
    this.selVersion.innerHTML = `<option value="v1_local">v1 (Local)</option>`;
    this.currentVersionId = 'v1_local';
    this.setPlan(this.getDefaultPlan());
  }

  async loadVersions(projectId, preferredVersionId = null) {
    if (!this.selVersion || !projectId) return;
    this.selVersion.innerHTML = `<option value="">Cargando...</option>`;

    try {
      const data = await this.safeFetch(`${API_BASE}/projects/${projectId}/versions`);
      const list = Array.isArray(data) ? data : (data.versions || []);

      this.versions = [...list].sort(
        (a, b) => (Number(a.version_number ?? a.number ?? 0) || 0) - (Number(b.version_number ?? b.number ?? 0) || 0)
      );

      if (!this.versions.length) {
        this.selVersion.innerHTML = `<option value="">Sin versiones</option>`;
        this.setPlan(this.getDefaultPlan());
        return;
      }

      this.selVersion.innerHTML = this.versions
        .map((v, idx) => {
          const num = v.version_number ?? v.number ?? (idx + 1);
          const note = v.notes ? ` — ${v.notes}` : '';
          return `<option value="${v.id}">v${num}${note}</option>`;
        })
        .join('');

      const targetVer =
        this.versions.find((v) => String(v.id) === String(preferredVersionId)) ||
        this.versions[this.versions.length - 1];

      this.currentVersionId = targetVer.id;
      this.selVersion.value = String(targetVer.id);
      await this.loadVersionPlan(projectId, targetVer.id, targetVer);
    } catch (err) {
      console.error('Error cargando versiones:', err);
      this.selVersion.innerHTML = `<option value="">Error al cargar</option>`;
      this.onToast?.('Error al cargar versiones del proyecto');
    }
  }

  async loadVersionPlan(projectId, versionId, cachedVersionObj = null) {
    try {
      let verObj = cachedVersionObj || this.versions.find((v) => String(v.id) === String(versionId));
      let planData =
        verObj?.plan_json ??
        verObj?.plan ??
        verObj?.plan_data ??
        verObj?.snapshot ??
        verObj?.snapshot_json ??
        verObj?.data;

      if (!planData) {
        const res = await this.safeFetch(`${API_BASE}/projects/${projectId}/versions/${versionId}`);
        verObj = res.version || res;
        planData =
          verObj?.plan_json ??
          verObj?.plan ??
          verObj?.plan_data ??
          verObj?.snapshot ??
          verObj?.snapshot_json ??
          verObj?.data;
      }

      if (typeof planData === 'string') {
        planData = JSON.parse(planData);
      }

      if (planData && Array.isArray(planData.walls)) {
        this.currentVersionId = versionId;
        this.setPlan(planData);
        const num = verObj?.version_number ?? verObj?.version ?? versionId;
        this.onToast?.(`Cargada versión v${num}`);
      } else {
        this.setPlan(this.getDefaultPlan());
        this.onToast?.('La versión no contenía muros; se cargó el plano base');
      }
    } catch (err) {
      console.error('Error cargando plano de versión:', err);
      this.onToast?.('No se pudo leer el JSON de esa versión');
    }
  }

  async createProject(name, silent = false) {
    try {
      const created = await this.safeFetch(`${API_BASE}/projects`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          initial_plan_json: this.getDefaultPlan(),
        }),
      });
      const proj = created.project || created;
      if (!silent) this.onToast?.(`Proyecto "${name}" creado`);
      await this.loadProjects(proj.id);
      return proj;
    } catch (err) {
      console.error('Error creando proyecto:', err);
      this.onToast?.('Error al crear proyecto en el servidor');
      return null;
    }
  }

  async saveNewVersion() {
    const notes = prompt('Nota de esta versión (opcional):', 'Ajuste de plano / red') ?? '';
    try {
      const res = await this.safeFetch(`${API_BASE}/projects/${this.currentProjectId}/versions`, {
        method: 'POST',
        body: JSON.stringify({
          notes: notes.trim(),
          plan_json: this.getPlan(),
        }),
      });
      const saved = res.version || res;
      const newId = saved.id;
      await this.loadVersions(this.currentProjectId, newId);
      this.onToast?.(`Guardada versión v${saved.version_number ?? ''}`);
    } catch (err) {
      console.error('Error guardando versión:', err);
      this.onToast?.('Error al guardar nueva versión');
    }
  }
}
