-- ============================================================================
-- DIALISYNC RS Happy Land - PostgreSQL Schema for Supabase
-- Target Project ID: mtiralodnbbptvtxhjoy
-- Jalankan SQL ini di Supabase SQL Editor (https://supabase.com/dashboard/project/mtiralodnbbptvtxhjoy/sql)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.employees (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  nickname TEXT,
  gender TEXT,
  role TEXT NOT NULL,
  nip TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'aktif',
  specialization TEXT DEFAULT '',
  skill_level TEXT,
  special_duty TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.schedules (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL,
  date TEXT NOT NULL,
  shift TEXT NOT NULL,
  note TEXT,
  is_custom_override BOOLEAN DEFAULT FALSE,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_schedules_date ON public.schedules (date);
CREATE INDEX IF NOT EXISTS idx_schedules_emp_date ON public.schedules (employee_id, date);

CREATE TABLE IF NOT EXISTS public.machines (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT,
  brand TEXT DEFAULT '',
  model TEXT DEFAULT '',
  zone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AKTIF',
  serial_number TEXT,
  last_maintenance TEXT,
  notes TEXT,
  bay TEXT,
  category TEXT,
  brand_model TEXT,
  operational_shift TEXT,
  status_pagi TEXT,
  status_siang TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.zones (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'reguler',
  order_num INTEGER NOT NULL DEFAULT 1,
  description TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.machine_assignments (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  shift TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  nurse_id TEXT,
  is_off BOOLEAN DEFAULT FALSE,
  off_reason TEXT,
  patient_name TEXT,
  medical_record_no TEXT,
  target_uf TEXT,
  dialyzer_type TEXT,
  notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_assignments_date_shift ON public.machine_assignments (date, shift);

CREATE TABLE IF NOT EXISTS public.special_tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  assigned_to_id TEXT NOT NULL,
  employee_id TEXT,
  assigned_by_name TEXT DEFAULT '',
  date TEXT NOT NULL,
  shift TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'pending',
  category TEXT NOT NULL,
  created_at TEXT,
  completed_at TEXT,
  completion_notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_special_tasks_date_shift ON public.special_tasks (date, shift);

CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY,
  hospital_name TEXT NOT NULL,
  room_name TEXT NOT NULL,
  head_nurse_name TEXT NOT NULL,
  head_nurse_phone TEXT NOT NULL,
  min_nurses_per_shift INTEGER NOT NULL DEFAULT 8,
  max_consecutive_work_days INTEGER NOT NULL DEFAULT 5,
  last_sync_timestamp BIGINT DEFAULT 0,
  last_sync_status TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security on all operational tables
-- Backend Express server connects via SUPABASE_SERVICE_ROLE_KEY.
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machine_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.special_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

-- Ensure service_role always has full privileges on public schema & all tables/sequences
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
