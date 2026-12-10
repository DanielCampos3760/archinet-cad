# ArchiNet CAD

Editor arquitectónico 2D y planeación de red doméstica / Smart Home, evolucionando desde un prototipo en HTML5 Canvas hacia una plataforma multi-proyecto con PostgreSQL, control de versiones, catálogo de especificaciones de hardware, precarga desde foto de plano y mapa de calor RF.

## Estructura
- `frontend/index.html`: Interfaz CAD actual con soporte de muros, vanos, mobiliario, red/cableado y exportación DXF/SVG/PNG/JSON.
- `backend/`: API REST (Node.js + Express + PostgreSQL).
- `docs/`: Esquema de base de datos (`schema.sql`) y contrato canónico del plano (`plan-schema.json`).
- `storage/`: Almacenamiento local para fotos de referencia y respaldos de versiones.

## Primeros pasos
1. Copia `.env.example` a `.env` y configura `DATABASE_URL`.
2. Aplica `docs/schema.sql` en tu base de datos PostgreSQL.
3. Instala dependencias en `backend/` con `npm install`.
