import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { pool } from './db.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'archinet-cad-api', db: 'connected' });
  } catch (err) {
    res.status(500).json({ ok: false, service: 'archinet-cad-api', error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`ArchiNet CAD API escuchando en http://localhost:${PORT}`);
});
