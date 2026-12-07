import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const DEFAULT_SUPABASE_URL = 'https://mtiralodnbbptvtxhjoy.supabase.co';
function resolveSupabaseUrl(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^['"]|['"]$/g, '');
  if (!cleaned) return DEFAULT_SUPABASE_URL;
  let candidate = cleaned;
  if (/^[a-z0-9]{15,30}$/i.test(cleaned)) candidate = `https://${cleaned}.supabase.co`;
  else if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(cleaned)) candidate = `https://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.origin;
  } catch {}
  return DEFAULT_SUPABASE_URL;
}

const SUPABASE_URL = resolveSupabaseUrl(process.env.SUPABASE_URL);
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^['"]|['"]$/g, '');

if (!SUPABASE_SERVICE_ROLE_KEY) {
  console.error('ERROR: SUPABASE_SERVICE_ROLE_KEY belum diatur di environment variables.');
  console.error('Atur SUPABASE_SERVICE_ROLE_KEY terlebih dahulu lalu jalankan ulang: npm run migrate:supabase');
  process.exit(1);
}

function createSupabaseFetch(apiKey: string): typeof fetch | undefined {
  if (!apiKey.startsWith('sb_secret_') && !apiKey.startsWith('sb_publishable_')) {
    return undefined;
  }
  return (input, init) => {
    const headers = new Headers(init?.headers);
    if (headers.get('Authorization') === `Bearer ${apiKey}`) {
      headers.delete('Authorization');
    }
    return fetch(input, { ...init, headers });
  };
}

const customFetch = createSupabaseFetch(SUPABASE_SERVICE_ROLE_KEY);
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  ...(customFetch ? { global: { fetch: customFetch } } : {}),
});

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function upsertInBatches(table: string, rows: any[], batchSize = 400) {
  if (rows.length === 0) return;
  const batches = chunkArray(rows, batchSize);
  for (let i = 0; i < batches.length; i++) {
    const { error } = await supabase.from(table).upsert(batches[i], { onConflict: 'id' });
    if (error) {
      throw new Error(`Gagal upsert ke tabel ${table} (batch ${i + 1}/${batches.length}): ${error.message}`);
    }
  }
  console.log(`[OK] ${table}: ${rows.length} baris berhasil dimigrasi.`);
}

async function main() {
  const exportPath = path.join(process.cwd(), 'supabase', 'firestore-export.json');
  if (!fs.existsSync(exportPath)) {
    throw new Error(`File migrasi tidak ditemukan di ${exportPath}`);
  }

  const raw = JSON.parse(fs.readFileSync(exportPath, 'utf8'));

  console.log(`Memulai migrasi penuh ke Supabase (${SUPABASE_URL})...`);

  const employeeRows = (raw.employees || []).map((e: any) => ({
    id: e.id,
    username: e.username,
    password_hash: e.passwordHash,
    name: e.name,
    nickname: e.nickname ?? null,
    gender: e.gender ?? null,
    role: e.role,
    nip: e.nip ?? '',
    phone: e.phone ?? '',
    email: e.email ?? '',
    status: e.status ?? 'aktif',
    specialization: e.specialization ?? '',
    skill_level: e.skillLevel ?? null,
    special_duty: e.specialDuty ?? null,
    is_active: e.isActive ?? e.status !== 'nonaktif',
    created_at: e.createdAt ?? null,
  }));

  const zoneRows = (raw.zones || []).map((z: any) => ({
    id: z.id,
    name: z.name,
    type: z.type ?? 'reguler',
    order_num: z.order ?? 1,
    description: z.description ?? null,
  }));

  const machineRows = (raw.machines || []).map((m: any) => ({
    id: m.id,
    code: m.code,
    name: m.name ?? null,
    brand: m.brand ?? '',
    model: m.model ?? '',
    zone: m.zone,
    status: m.status ?? 'AKTIF',
    serial_number: m.serialNumber ?? null,
    last_maintenance: m.lastMaintenance ?? null,
    notes: m.notes ?? null,
    bay: m.bay ?? null,
    category: m.category ?? null,
    brand_model: m.brandModel ?? null,
    operational_shift: m.operationalShift ?? null,
    status_pagi: m.statusPagi ?? null,
    status_siang: m.statusSiang ?? null,
  }));

  const scheduleRows = (raw.schedules || []).map((s: any) => ({
    id: s.id,
    employee_id: s.employeeId,
    date: s.date,
    shift: s.shift,
    note: s.note ?? null,
    is_custom_override: Boolean(s.isCustomOverride),
  }));

  const assignmentRows = (raw.machineAssignments || []).map((a: any) => ({
    id: a.id,
    date: a.date,
    shift: a.shift,
    machine_id: a.machineId,
    nurse_id: a.nurseId ?? null,
    is_off: Boolean(a.isOff),
    off_reason: a.offReason ?? null,
    patient_name: a.patientName ?? null,
    medical_record_no: a.medicalRecordNo ?? null,
    target_uf: a.targetUF ?? null,
    dialyzer_type: a.dialyzerType ?? null,
    notes: a.notes ?? null,
  }));

  const taskRows = (raw.specialTasks || []).map((t: any) => ({
    id: t.id,
    title: t.title,
    description: t.description ?? '',
    assigned_to_id: t.assignedToId,
    employee_id: t.employeeId ?? null,
    assigned_by_name: t.assignedByName ?? '',
    date: t.date,
    shift: t.shift,
    priority: t.priority ?? 'normal',
    status: t.status ?? 'pending',
    category: t.category,
    created_at: t.createdAt ?? null,
    completed_at: t.completedAt ?? null,
    completion_notes: t.completionNotes ?? null,
  }));

  const settings = raw.settings || {};
  const settingsRow = {
    id: settings.id || 1,
    hospital_name: settings.hospitalName || 'RS Happy Land Medical Centre',
    room_name: settings.roomName || 'Ruang Dialisis Gedung Timur Lt.3',
    head_nurse_name: settings.headNurseName || 'TWIS FERTILIANTI PW',
    head_nurse_phone: settings.headNursePhone || '081234567801',
    min_nurses_per_shift: settings.minNursesPerShift || 8,
    max_consecutive_work_days: settings.maxConsecutiveWorkDays || 5,
    last_sync_timestamp: Date.now(),
    last_sync_status: 'Migrasi penuh ke Supabase selesai',
  };

  await upsertInBatches('employees', employeeRows);
  await upsertInBatches('zones', zoneRows);
  await upsertInBatches('machines', machineRows);
  await upsertInBatches('schedules', scheduleRows);
  await upsertInBatches('machine_assignments', assignmentRows);
  await upsertInBatches('special_tasks', taskRows);
  await upsertInBatches('app_settings', [settingsRow]);

  console.log('Migrasi seluruh data ke Supabase selesai!');
}

main().catch((err) => {
  console.error('Migrasi gagal:', err.message || err);
  process.exit(1);
});
