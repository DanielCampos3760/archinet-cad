import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './db.js';
import projectsRouter from './routes/projects.js';
import catalogRouter from './routes/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'archinet-cad-api', db: 'connected' });
  } catch (err) {
    res.status(500).json({ ok: false, service: 'archinet-cad-api', error: err.message });
  }
});

app.use('/api/projects', projectsRouter);
app.use('/api/catalog', catalogRouter);

app.listen(PORT, () => {
  console.log(`ArchiNet CAD API escuchando en http://localhost:${PORT}`);
});
