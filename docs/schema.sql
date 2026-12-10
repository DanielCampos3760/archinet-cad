CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Casas / inmuebles / proyectos
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  description TEXT,
  width_m NUMERIC(6,2) NOT NULL DEFAULT 20.00,
  depth_m NUMERIC(6,2) NOT NULL DEFAULT 8.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Historial de versiones de cada plano
CREATE TABLE IF NOT EXISTS plan_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  notes VARCHAR(255),
  source_image_path TEXT,
  plan_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, version_number)
);

-- 3. Catálogo maestro de especificaciones de hardware (buscador)
CREATE TABLE IF NOT EXISTS device_catalog (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand VARCHAR(80) NOT NULL,
  model VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL,
  source_type VARCHAR(30) NOT NULL DEFAULT 'manual',
  specs_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand, model)
);

-- 4. Dispositivos instanciados en una versión concreta del plano
CREATE TABLE IF NOT EXISTS project_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id UUID NOT NULL REFERENCES plan_versions(id) ON DELETE CASCADE,
  catalog_id UUID REFERENCES device_catalog(id) ON DELETE SET NULL,
  instance_key VARCHAR(80) NOT NULL,
  custom_name VARCHAR(120) NOT NULL,
  pos_x NUMERIC(6,2) NOT NULL,
  pos_y NUMERIC(6,2) NOT NULL,
  rotation_deg NUMERIC(5,2) NOT NULL DEFAULT 0,
  notes TEXT
);

-- 5. Caché de dispositivos generados/consultados vía búsqueda con IA
CREATE TABLE IF NOT EXISTS hardware_catalog (
  id SERIAL PRIMARY KEY,
  brand VARCHAR(120) NOT NULL,
  model VARCHAR(160) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'smart_switch',
  source_url TEXT,
  specs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);