import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

// 1. Listar todos los proyectos (casas) con su última versión
router.get('/', async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        p.*,
        COALESCE(MAX(v.version_number), 0) AS latest_version
      FROM projects p
      LEFT JOIN plan_versions v ON v.project_id = p.id
      GROUP BY p.id
      ORDER BY p.updated_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Crear una nueva casa / proyecto (opcionalmente con versión 1 inicial)
router.post('/', async (req, res) => {
  const { name, description = '', width_m = 20.0, depth_m = 8.0, initial_plan_json = null } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'El nombre del proyecto es obligatorio' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const projRes = await client.query(
      `INSERT INTO projects (name, description, width_m, depth_m)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [name.trim(), description, width_m, depth_m]
    );
    const project = projRes.rows[0];

    let version = null;
    if (initial_plan_json) {
      const verRes = await client.query(
        `INSERT INTO plan_versions (project_id, version_number, notes, plan_json)
         VALUES ($1, 1, $2, $3) RETURNING *`,
        [project.id, 'Versión inicial v1', initial_plan_json]
      );
      version = verRes.rows[0];
    }

    await client.query('COMMIT');
    res.status(201).json({ project, version });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// 3. Listar historial de versiones de un proyecto
router.get('/:id/versions', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, project_id, version_number, notes, source_image_path, created_at
       FROM plan_versions
       WHERE project_id = $1
       ORDER BY version_number DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Obtener una versión específica completa (acepta id UUID o version_number entero)
router.get('/:id/versions/:versionParam', async (req, res) => {
  const { id, versionParam } = req.params;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(versionParam);
  const isInt = /^\d+$/.test(versionParam);

  try {
    let rows;
    if (isUuid) {
      ({ rows } = await pool.query(
        `SELECT * FROM plan_versions
         WHERE project_id = $1 AND id = $2::uuid`,
        [id, versionParam]
      ));
    } else if (isInt) {
      ({ rows } = await pool.query(
        `SELECT * FROM plan_versions
         WHERE project_id = $1 AND version_number = $2::int`,
        [id, Number(versionParam)]
      ));
    } else {
      return res.status(400).json({ error: 'Identificador de versión inválido' });
    }

    if (!rows.length) {
      return res.status(404).json({ error: 'Versión no encontrada' });
    }
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Guardar una nueva versión autoincremental (v1, v2, v3...)
router.post('/:id/versions', async (req, res) => {
  const { notes = '', plan_json, source_image_path = null } = req.body;
  if (!plan_json) {
    return res.status(400).json({ error: 'plan_json es obligatorio' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const nextVerRes = await client.query(
      `SELECT COALESCE(MAX(version_number), 0) + 1 AS next_ver
       FROM plan_versions WHERE project_id = $1`,
      [req.params.id]
    );
    const nextVersion = nextVerRes.rows[0].next_ver;

    const insertRes = await client.query(
      `INSERT INTO plan_versions (project_id, version_number, notes, source_image_path, plan_json)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [req.params.id, nextVersion, notes, source_image_path, plan_json]
    );

    await client.query(
      `UPDATE projects SET updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );

    await client.query('COMMIT');
    res.status(201).json(insertRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

export default router;
