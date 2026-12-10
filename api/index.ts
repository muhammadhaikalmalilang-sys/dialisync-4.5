import 'dotenv/config';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type {
  UserAccount,
  ShiftSchedule,
  HDMachine,
  MachineZoneConfig,
  MachineAssignment,
  SpecialTask,
  AppSettings,
} from '../src/types';

const DEFAULT_ZONES: MachineZoneConfig[] = [
  { id: 'zone-a', name: 'Area A (Reguler)', type: 'reguler', order: 1, description: 'Deretan 12 Bed Sisi Timur (A01 s/d A12)' },
  { id: 'zone-b', name: 'Area B (Reguler)', type: 'reguler', order: 2, description: 'Blok Tengah Sisi B (B01 s/d B09)' },
  { id: 'zone-c', name: 'Area C (Reguler)', type: 'reguler', order: 3, description: 'Blok Tengah Sisi C (C01 s/d C08)' },
  { id: 'zone-d', name: 'Area D', type: 'reguler', order: 4, description: 'Sayap Barat Area D (D01 s/d D03)' },
  { id: 'zone-e', name: 'Area E', type: 'reguler', order: 5, description: 'Sayap Barat Area E (E01 s/d E02)' },
  { id: 'zone-f', name: 'Area F', type: 'reguler', order: 6, description: 'Sayap Barat Area F (F01 s/d F02)' },
  { id: 'zone-isolasi', name: 'Ruang Isolasi', type: 'isolasi', order: 7, description: 'Ruang Isolasi Tekanan Negatif (ISO 01 s/d ISO 04)' },
];

const INITIAL_SETTINGS: AppSettings = {
  id: 1,
  hospitalName: 'RSU Happy Land Medical Centre',
  roomName: 'Unit Hemodialisa (HD)',
  headNurseName: 'Siti Aminah, S.Kep., Ns',
  headNursePhone: '081234567801',
  minNursesPerShift: 8,
  maxConsecutiveWorkDays: 5,
  lastSyncTimestamp: 0,
  lastSyncStatus: 'Siap sinkronisasi ke Supabase',
};

function isRecapOrSummaryIdentifier(raw: any): boolean {
  if (raw === undefined || raw === null) return false;
  const str = String(raw).trim();
  if (!str) return false;
  const lower = str.toLowerCase();
  if (
    lower.includes('perbandingan') ||
    lower.includes('p : s') ||
    lower.includes('p:s') ||
    lower.includes('p / s') ||
    lower.includes('p/s') ||
    lower.includes('(p : s)') ||
    lower.includes('(p:s)') ||
    lower.includes('rasio') ||
    lower.includes('ratio')
  ) return true;
  if (
    lower.startsWith('rekap') ||
    lower === 'rekap' ||
    lower.startsWith('rekapitulasi') ||
    lower.includes('total shift') ||
    lower.includes('total dinas') ||
    lower.includes('total jam') ||
    lower.includes('grand total') ||
    lower.includes('jumlah shift') ||
    lower.includes('rata-rata') ||
    lower.includes('rata rata') ||
    lower.includes('average') ||
    lower.includes('ringkasan')
  ) return true;
  if (
    lower.startsWith('mengetahui') ||
    lower.startsWith('tanda tangan') ||
    lower === 'kepala ruangan' ||
    lower === 'kepala ruang' ||
    lower === 'direktur' ||
    lower === 'ttd'
  ) return true;
  if (lower.includes('emp-rekap') || lower.includes('emp-perbandingan')) return true;
  return false;
}

function isBedOrMachineIdentifier(raw: any): boolean {
  if (raw === undefined || raw === null) return false;
  const str = String(raw).trim();
  if (!str) return false;
  const lower = str.toLowerCase();
  if (
    lower.startsWith('bed') ||
    lower.startsWith('mesin') ||
    lower.startsWith('machine') ||
    lower.startsWith('mach-') ||
    lower.startsWith('tempat tidur') ||
    lower.startsWith('tt ') ||
    lower === 'tt' ||
    lower.startsWith('ruang bed') ||
    lower.startsWith('dialyzer')
  ) return true;
  if (/^[a-f]\s*[-_]?\s*\d{1,3}$/i.test(lower)) return true;
  if (/^(iso|isolasi)\s*[-_]?\s*\d{0,3}$/i.test(lower)) return true;
  if (/^(bed|mesin|tt)\s*[-_]?\s*[a-z0-9_-]+/i.test(lower)) return true;
  if (
    lower.includes('fresenius') ||
    lower.includes('surdial') ||
    lower.includes('nipro') ||
    lower.includes('toray') ||
    lower.includes('b.braun') ||
    lower.includes('bbraun') ||
    lower.includes('gambro') ||
    lower.includes('4008s') ||
    lower.includes('5008s')
  ) return true;
  return false;
}

function isInvalidNurseAccount(emp: any): boolean {
  if (!emp) return true;
  const name = String(emp.name || '').trim();
  if (!name || name === '-' || name === '--' || name === '---' || name.replace(/[^a-zA-Z0-9]/g, '').length < 2) {
    return true;
  }
  const idStr = String(emp.id || '');
  let usernameStr = String(emp.username || '').trim();
  if (usernameStr.startsWith('@')) usernameStr = usernameStr.substring(1);
  const nipStr = String(emp.nip || '');
  if (
    isBedOrMachineIdentifier(name) ||
    isBedOrMachineIdentifier(usernameStr) ||
    isBedOrMachineIdentifier(idStr) ||
    isBedOrMachineIdentifier(nipStr)
  ) return true;
  if (
    isRecapOrSummaryIdentifier(name) ||
    isRecapOrSummaryIdentifier(usernameStr) ||
    isRecapOrSummaryIdentifier(idStr) ||
    isRecapOrSummaryIdentifier(nipStr)
  ) return true;
  if (idStr === 'emp-karu') return true;
  if (idStr.includes('1790191588620') || idStr.includes('1790218743659')) return true;
  if (usernameStr.includes('1790191588620') || usernameStr.includes('1790218743659')) return true;
  if (nipStr.includes('1790191588620') || nipStr.includes('1790218743659')) return true;
  if (/^nurse\d{10,}$/i.test(usernameStr) || /^nurse\d{10,}$/i.test(idStr)) {
    if (name === '-' || name === '--' || name.toLowerCase().startsWith('nurse') || name.replace(/[^a-zA-Z0-9]/g, '').length < 3) {
      return true;
    }
  }
  return false;
}

const DEFAULT_SUPABASE_PROJECT_ID = 'mtiralodnbbptvtxhjoy';
const DEFAULT_SUPABASE_URL = `https://${DEFAULT_SUPABASE_PROJECT_ID}.supabase.co`;

function resolveSupabaseUrl(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/^['"]|['"]$/g, '');
  if (!cleaned) return DEFAULT_SUPABASE_URL;

  let candidate = cleaned;
  if (/^[a-z0-9]{15,30}$/i.test(cleaned)) {
    candidate = `https://${cleaned}.supabase.co`;
  } else if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(cleaned)) {
    candidate = `https://${cleaned}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Fallback below
  }

  console.warn(`[DIALISYNC] SUPABASE_URL tidak valid (${cleaned.slice(0, 24)}...), menggunakan default ${DEFAULT_SUPABASE_URL}`);
  return DEFAULT_SUPABASE_URL;
}

let cachedExportPath: string | null | undefined = undefined;
let cachedExportCounts: any | null | undefined = undefined;

function resolveExportPath(): string | null {
  if (cachedExportPath !== undefined) return cachedExportPath;
  const candidates = [
    path.join(process.cwd(), 'supabase', 'firestore-export.json'),
    path.join(process.cwd(), '..', 'supabase', 'firestore-export.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        cachedExportPath = p;
        return p;
      }
    } catch {
      // ignore
    }
  }
  cachedExportPath = null;
  return null;
}

function getCachedExportCounts(): any | null {
  if (cachedExportCounts !== undefined) return cachedExportCounts;
  const exportPath = resolveExportPath();
  if (!exportPath) {
    cachedExportCounts = null;
    return null;
  }
  try {
    cachedExportCounts = JSON.parse(fs.readFileSync(exportPath, 'utf8')).counts || null;
  } catch {
    cachedExportCounts = null;
  }
  return cachedExportCounts;
}

export const SUPABASE_URL = resolveSupabaseUrl(process.env.SUPABASE_URL);

function deriveSupabaseProjectId(urlStr: string): string {
  try {
    const hostname = new URL(urlStr).hostname;
    const match = hostname.match(/^([a-z0-9-]+)\.supabase\./i);
    if (match?.[1]) return match[1];
  } catch {
    // Fallback below
  }
  return DEFAULT_SUPABASE_PROJECT_ID;
}

const SUPABASE_PROJECT_ID = deriveSupabaseProjectId(SUPABASE_URL);
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^['"]|['"]$/g, '');
const APP_ACCESS_PIN = (process.env.APP_ACCESS_PIN || '').trim();
const SESSION_SIGNING_KEY =
  (process.env.SESSION_SECRET || '').trim() ||
  (SUPABASE_SERVICE_ROLE_KEY
    ? crypto.createHmac('sha256', 'dialisync-session-v1').update(SUPABASE_SERVICE_ROLE_KEY).digest('hex')
    : crypto.randomBytes(32).toString('hex'));

function verifyPinConstantTime(candidate: string, expected: string): boolean {
  if (!expected) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function issueAccessToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ iat: Date.now(), exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAccessToken(token?: string): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed?.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function createSupabaseFetch(apiKey: string): typeof fetch | undefined {
  if (!apiKey.startsWith('sb_secret_') && !apiKey.startsWith('sb_publishable_')) {
    return undefined;
  }
  return (input, init) => {
    const headers = new Headers(init?.headers);
    const auth = headers.get('Authorization');
    if (auth === `Bearer ${apiKey}`) {
      headers.delete('Authorization');
    }
    return fetch(input, { ...init, headers });
  };
}

let supabase: SupabaseClient | null = null;
if (SUPABASE_SERVICE_ROLE_KEY) {
  try {
    const customFetch = createSupabaseFetch(SUPABASE_SERVICE_ROLE_KEY);
    supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      ...(customFetch ? { global: { fetch: customFetch } } : {}),
    });
  } catch (err) {
    console.error('[DIALISYNC] Gagal menginisialisasi Supabase client:', err);
    supabase = null;
  }
}

function requireSupabase(res: Response): SupabaseClient | null {
  if (!supabase) {
    res.status(503).json({
      error: 'Koneksi Supabase belum aktif. Atur SUPABASE_SERVICE_ROLE_KEY di Environment Variables / Secrets.',
      supabaseConfigured: false,
      projectId: SUPABASE_PROJECT_ID,
    });
    return null;
  }
  return supabase;
}

function classifySupabaseError(err: any): {
  status: number;
  message: string;
  isSchemaMissing: boolean;
  isPermissionError: boolean;
  isAuthError: boolean;
} {
  const code = String(err?.code || '');
  const rawMsg = String(err?.message || '').trim();
  const details = String(err?.details || '').trim();
  const hint = String(err?.hint || '').trim();
  const combined = `${code} ${rawMsg} ${details} ${hint}`.toLowerCase();

  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    combined.includes('does not exist') ||
    combined.includes('schema cache') ||
    combined.includes('could not find the table')
  ) {
    return {
      status: 503,
      message: `Tabel Supabase belum dibuat. Jalankan isi file supabase/schema.sql di SQL Editor project ${SUPABASE_PROJECT_ID}, lalu klik Muat Ulang.`,
      isSchemaMissing: true,
      isPermissionError: false,
      isAuthError: false,
    };
  }

  if (
    code === '42501' ||
    combined.includes('permission denied') ||
    combined.includes('insufficient_privilege')
  ) {
    return {
      status: 503,
      message: `Izin akses tabel Supabase untuk role service_role belum aktif (${code || '42501'}: ${rawMsg || 'permission denied'}). Jalankan perintah SQL GRANT pada supabase/schema.sql di SQL Editor project ${SUPABASE_PROJECT_ID}, lalu klik Muat Ulang.`,
      isSchemaMissing: false,
      isPermissionError: true,
      isAuthError: false,
    };
  }

  if (
    combined.includes('invalid api key') ||
    combined.includes('invalid jwt') ||
    combined.includes('jws') ||
    combined.includes('unauthorized')
  ) {
    return {
      status: 503,
      message: `Kunci SUPABASE_SERVICE_ROLE_KEY tidak valid untuk project ${SUPABASE_PROJECT_ID}. Periksa kembali secret service_role di Environment Variables.`,
      isSchemaMissing: false,
      isPermissionError: false,
      isAuthError: true,
    };
  }

  const fallbackMsg =
    rawMsg ||
    details ||
    hint ||
    (code ? `Supabase error (${code})` : `Gagal terhubung ke Supabase (${SUPABASE_URL}). Pastikan tabel supabase/schema.sql sudah dibuat dan SUPABASE_SERVICE_ROLE_KEY valid.`);

  return {
    status: 500,
    message: fallbackMsg,
    isSchemaMissing: false,
    isPermissionError: false,
    isAuthError: false,
  };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function fetchAllRows<T = any>(
  client: SupabaseClient,
  table: string,
  orderCol?: string,
  selectCols: string = '*',
  applyFilter?: (query: any) => any
): Promise<T[]> {
  const pageSize = 1000;
  const all: T[] = [];
  let from = 0;

  while (true) {
    let query: any = client.from(table).select(selectCols).range(from, from + pageSize - 1);
    if (applyFilter) {
      query = applyFilter(query);
    }
    if (orderCol) {
      query = query.order(orderCol, { ascending: true });
      if (orderCol !== 'id') {
        query = query.order('id', { ascending: true });
      }
    }

    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;

    all.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return all;
}

function sendJsonMaybeGzip(req: Request, res: Response, payload: unknown) {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('gzip')) {
    const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    zlib.gzip(jsonBuf, { level: 6 }, (gzErr, gzBuf) => {
      if (res.headersSent || res.writableEnded) return;
      if (gzErr) {
        return res.json(payload);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.status(200).send(gzBuf);
    });
    return;
  }
  return res.json(payload);
}

function mapEmployeeRowToClient(row: any): UserAccount {
  return {
    id: row.id,
    username: row.username,
    password: '',
    name: row.name,
    nickname: row.nickname ?? undefined,
    gender: row.gender ?? undefined,
    role: row.role,
    nip: row.nip ?? '',
    phone: row.phone ?? '',
    email: row.email ?? '',
    status: row.status ?? 'aktif',
    specialization: row.specialization ?? '',
    skillLevel: row.skill_level ?? undefined,
    specialDuty: row.special_duty ?? undefined,
    isActive: row.is_active ?? row.status !== 'nonaktif',
    createdAt: row.created_at ?? '',
  };
}

function mapScheduleRow(row: any): ShiftSchedule {
  return {
    id: row.id,
    employeeId: row.employee_id,
    date: row.date,
    shift: row.shift,
    note: row.note ?? undefined,
    isCustomOverride: Boolean(row.is_custom_override),
  };
}

function mapMachineRow(row: any): HDMachine {
  return {
    id: row.id,
    code: row.code,
    name: row.name ?? undefined,
    brand: row.brand ?? '',
    model: row.model ?? '',
    zone: row.zone,
    status: row.status,
    serialNumber: row.serial_number ?? undefined,
    lastMaintenance: row.last_maintenance ?? undefined,
    notes: row.notes ?? undefined,
    bay: row.bay ?? undefined,
    category: row.category ?? undefined,
    brandModel: row.brand_model ?? undefined,
    operationalShift: row.operational_shift ?? undefined,
    statusPagi: row.status_pagi ?? undefined,
    statusSiang: row.status_siang ?? undefined,
  };
}

function mapZoneRow(row: any): MachineZoneConfig {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    order: row.order_num,
    description: row.description ?? undefined,
  };
}

function mapAssignmentRow(row: any): MachineAssignment {
  return {
    id: row.id,
    date: row.date,
    shift: row.shift,
    machineId: row.machine_id,
    nurseId: row.nurse_id ?? undefined,
    isOff: Boolean(row.is_off),
    offReason: row.off_reason ?? undefined,
    patientName: row.patient_name ?? undefined,
    medicalRecordNo: row.medical_record_no ?? undefined,
    targetUF: row.target_uf ?? undefined,
    dialyzerType: row.dialyzer_type ?? undefined,
    notes: row.notes ?? undefined,
  };
}

function mapSpecialTaskRow(row: any): SpecialTask {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    assignedToId: row.assigned_to_id,
    employeeId: row.employee_id ?? undefined,
    assignedByName: row.assigned_by_name ?? '',
    date: row.date,
    shift: row.shift,
    priority: row.priority,
    status: row.status,
    category: row.category,
    createdAt: row.created_at ?? '',
    completedAt: row.completed_at ?? undefined,
    completionNotes: row.completion_notes ?? undefined,
  };
}

function mapSettingsRow(row: any): AppSettings {
  return {
    id: row.id,
    hospitalName: row.hospital_name,
    roomName: row.room_name,
    headNurseName: row.head_nurse_name,
    headNursePhone: row.head_nurse_phone,
    minNursesPerShift: row.min_nurses_per_shift,
    maxConsecutiveWorkDays: row.max_consecutive_work_days,
    lastSyncTimestamp: row.last_sync_timestamp ? Number(row.last_sync_timestamp) : 0,
    lastSyncStatus: row.last_sync_status ?? undefined,
  };
}

async function upsertBatch(client: SupabaseClient, table: string, rows: any[]) {
  if (rows.length === 0) return;
  const chunks = chunkArray(rows, 500);
  await Promise.all(
    chunks.map(async (batch) => {
      const { error } = await client.from(table).upsert(batch, { onConflict: 'id' });
      if (error) throw error;
    })
  );
}

async function deleteByIds(client: SupabaseClient, table: string, ids: string[]) {
  if (ids.length === 0) return;
  const chunks = chunkArray(ids, 500);
  await Promise.all(
    chunks.map(async (batch) => {
      const { error } = await client.from(table).delete().in('id', batch);
      if (error) throw error;
    })
  );
}

async function seedFromExportOrInitial(client: SupabaseClient, force = false): Promise<{ seeded: boolean; counts?: any }> {
  const { count, error: countErr } = await client.from('employees').select('id', { count: 'exact' }).limit(1);
  if (countErr) throw countErr;
  if (!force && (count || 0) > 0) {
    return { seeded: false };
  }

  const exportPath = resolveExportPath();
  let dataset: any;

  if (exportPath) {
    dataset = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
  } else {
    dataset = {
      employees: [],
      schedules: [],
      machines: [],
      zones: DEFAULT_ZONES,
      machineAssignments: [],
      specialTasks: [],
      settings: INITIAL_SETTINGS,
    };
  }

  if (force) {
    for (const table of ['special_tasks', 'machine_assignments', 'schedules', 'machines', 'zones', 'employees']) {
      const { error: delErr } = await client.from(table).delete().neq('id', '__none__');
      if (delErr) throw delErr;
    }
  }

  const employeeRows = (dataset.employees || [])
    .filter((e: any) => e && e.role !== 'admin')
    .map((e: any) => ({
      id: e.id,
      username: (e.username || `staff_${String(e.id || Date.now()).toLowerCase()}`).trim().toLowerCase(),
      password_hash: 'NO_LOGIN_ACCOUNT',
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

  const zoneRows = (dataset.zones || DEFAULT_ZONES).map((z: any) => ({
    id: z.id,
    name: z.name,
    type: z.type ?? 'reguler',
    order_num: z.order ?? 1,
    description: z.description ?? null,
  }));

  const machineRows = (dataset.machines || []).map((m: any) => ({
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

  const scheduleRows = (dataset.schedules || []).map((s: any) => ({
    id: s.id,
    employee_id: s.employeeId,
    date: s.date,
    shift: s.shift,
    note: s.note ?? null,
    is_custom_override: Boolean(s.isCustomOverride),
  }));

  const assignmentRows = (dataset.machineAssignments || []).map((a: any) => ({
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

  const taskRows = (dataset.specialTasks || []).map((t: any) => ({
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

  const st = dataset.settings || INITIAL_SETTINGS;
  const settingsRow = {
    id: st.id || 1,
    hospital_name: st.hospitalName || INITIAL_SETTINGS.hospitalName,
    room_name: st.roomName || INITIAL_SETTINGS.roomName,
    head_nurse_name: st.headNurseName || INITIAL_SETTINGS.headNurseName,
    head_nurse_phone: st.headNursePhone || INITIAL_SETTINGS.headNursePhone,
    min_nurses_per_shift: st.minNursesPerShift || 8,
    max_consecutive_work_days: st.maxConsecutiveWorkDays || 5,
    last_sync_timestamp: Date.now(),
    last_sync_status: 'Data termigrasi ke Supabase',
  };

  await upsertBatch(client, 'employees', employeeRows);
  await upsertBatch(client, 'zones', zoneRows);
  await upsertBatch(client, 'machines', machineRows);
  await upsertBatch(client, 'schedules', scheduleRows);
  await upsertBatch(client, 'machine_assignments', assignmentRows);
  await upsertBatch(client, 'special_tasks', taskRows);
  await upsertBatch(client, 'app_settings', [settingsRow]);

  return {
    seeded: true,
    counts: {
      employees: employeeRows.length,
      zones: zoneRows.length,
      machines: machineRows.length,
      schedules: scheduleRows.length,
      machineAssignments: assignmentRows.length,
      specialTasks: taskRows.length,
    },
  };
}

export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Verify access PIN when APP_ACCESS_PIN is configured on the server
  app.post('/api/auth/verify', (req, res) => {
    if (!APP_ACCESS_PIN) {
      return res.json({ ok: true, pinRequired: false, token: issueAccessToken() });
    }
    const candidate = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!candidate || !verifyPinConstantTime(candidate, APP_ACCESS_PIN)) {
      return res.status(401).json({ error: 'PIN akses tidak sesuai.', pinRequired: true });
    }
    return res.json({ ok: true, pinRequired: true, token: issueAccessToken() });
  });

  // Protect operational API endpoints when APP_ACCESS_PIN is set
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path === '/auth/verify') {
      return next();
    }
    if (!APP_ACCESS_PIN) {
      return next();
    }
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!verifyAccessToken(token)) {
      return res.status(401).json({ error: 'PIN akses diperlukan.', pinRequired: true });
    }
    return next();
  });

  // Health & migration readiness check (never leaks secrets or parses heavy export files)
  app.get('/api/health', async (_req, res) => {
    const pinRequired = Boolean(APP_ACCESS_PIN);

    if (!supabase) {
      return res.json({
        ok: true,
        supabaseConfigured: false,
        schemaReady: false,
        pinRequired,
        projectId: SUPABASE_PROJECT_ID,
        supabaseUrl: SUPABASE_URL,
        exportCounts: null,
      });
    }

    try {
      const { data, error } = await supabase.from('employees').select('id').limit(1);
      if (error) {
        const classified = classifySupabaseError(error);
        return res.json({
          ok: true,
          supabaseConfigured: true,
          schemaReady: false,
          pinRequired,
          authError: classified.isAuthError,
          permissionError: classified.isPermissionError,
          schemaMissing: classified.isSchemaMissing,
          projectId: SUPABASE_PROJECT_ID,
          supabaseUrl: SUPABASE_URL,
          schemaError: classified.message,
          exportCounts: null,
        });
      }
      return res.json({
        ok: true,
        supabaseConfigured: true,
        schemaReady: true,
        pinRequired,
        projectId: SUPABASE_PROJECT_ID,
        supabaseUrl: SUPABASE_URL,
        employeeCount: data?.length || 0,
        exportCounts: null,
      });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.json({
        ok: true,
        supabaseConfigured: true,
        schemaReady: false,
        pinRequired,
        authError: classified.isAuthError,
        permissionError: classified.isPermissionError,
        schemaMissing: classified.isSchemaMissing,
        projectId: SUPABASE_PROJECT_ID,
        supabaseUrl: SUPABASE_URL,
        schemaError: classified.message,
        exportCounts: null,
      });
    }
  });

  // Full or windowed dataset bootstrap from Supabase (parallelized & gzip-compressed)
  app.get('/api/bootstrap', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;

    const rawFrom = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const rawTo = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : 'full';
    const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    const hasWindow = isDate(rawFrom) && isDate(rawTo) && rawFrom <= rawTo;

    try {
      // Background archive mode: fetch only historical/future rows outside [rawFrom, rawTo]
      if (scope === 'archive' && hasWindow) {
        const outsideWindowFilter = (q: any) => q.or(`date.lt.${rawFrom},date.gt.${rawTo}`);
        const [schRows, assignRows, taskRows] = await Promise.all([
          fetchAllRows(
            client,
            'schedules',
            'date',
            'id,employee_id,date,shift,note,is_custom_override',
            outsideWindowFilter
          ),
          fetchAllRows(
            client,
            'machine_assignments',
            'date',
            'id,date,shift,machine_id,nurse_id,is_off,off_reason,patient_name,medical_record_no,target_uf,dialyzer_type,notes',
            outsideWindowFilter
          ),
          fetchAllRows(
            client,
            'special_tasks',
            'date',
            'id,title,description,assigned_to_id,employee_id,assigned_by_name,date,shift,priority,status,category,created_at,completed_at,completion_notes',
            outsideWindowFilter
          ),
        ]);

        const archivePayload = {
          schedules: schRows
            .map(mapScheduleRow)
            .filter((s) => s.employeeId && !isInvalidNurseAccount({ id: s.employeeId, name: s.employeeId }) && !isRecapOrSummaryIdentifier(s.employeeId)),
          machineAssignments: assignRows
            .map(mapAssignmentRow)
            .filter((a) => (a.nurseId || a.isOff) && (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId))),
          specialTasks: taskRows
            .map(mapSpecialTaskRow)
            .filter((t) => t.assignedToId && !isRecapOrSummaryIdentifier(t.assignedToId)),
        };

        return sendJsonMaybeGzip(req, res, archivePayload);
      }

      const dateFilter = hasWindow ? (q: any) => q.gte('date', rawFrom).lte('date', rawTo) : undefined;

      const fetchBootstrapTables = (filterFn?: (q: any) => any) =>
        Promise.all([
          fetchAllRows(
            client,
            'employees',
            'id',
            'id,username,name,nickname,gender,role,nip,phone,email,status,specialization,skill_level,special_duty,is_active,created_at'
          ),
          fetchAllRows(
            client,
            'schedules',
            'date',
            'id,employee_id,date,shift,note,is_custom_override',
            filterFn
          ),
          fetchAllRows(
            client,
            'machines',
            'code',
            'id,code,name,brand,model,zone,status,serial_number,last_maintenance,notes,bay,category,brand_model,operational_shift,status_pagi,status_siang'
          ),
          fetchAllRows(client, 'zones', 'order_num', 'id,name,type,order_num,description'),
          fetchAllRows(
            client,
            'machine_assignments',
            'date',
            'id,date,shift,machine_id,nurse_id,is_off,off_reason,patient_name,medical_record_no,target_uf,dialyzer_type,notes',
            filterFn
          ),
          fetchAllRows(
            client,
            'special_tasks',
            'date',
            'id,title,description,assigned_to_id,employee_id,assigned_by_name,date,shift,priority,status,category,created_at,completed_at,completion_notes',
            filterFn
          ),
          fetchAllRows(
            client,
            'app_settings',
            'id',
            'id,hospital_name,room_name,head_nurse_name,head_nurse_phone,min_nurses_per_shift,max_consecutive_work_days,last_sync_timestamp,last_sync_status'
          ),
        ]);

      let [empRows, schRows, machRows, zoneRows, assignRows, taskRows, settingRows] =
        await fetchBootstrapTables(dateFilter);

      if (empRows.length === 0) {
        const seedRes = await seedFromExportOrInitial(client, false);
        if (seedRes.seeded) {
          [empRows, schRows, machRows, zoneRows, assignRows, taskRows, settingRows] =
            await fetchBootstrapTables(dateFilter);
        }
      }

      // Clean out legacy admin login accounts from Supabase while preserving all doctors & nurses
      const hasLegacyAdminRows = empRows.some((r: any) => r.role === 'admin');
      if (hasLegacyAdminRows) {
        const nonAdminRows = empRows.filter((r: any) => r.role !== 'admin');
        if (nonAdminRows.length > 0) {
          await client.from('employees').delete().eq('role', 'admin');
          empRows = nonAdminRows;
        }
      }

      const employees = empRows
        .map(mapEmployeeRowToClient)
        .filter((e) => e.role !== 'admin' && !isInvalidNurseAccount(e) && !isRecapOrSummaryIdentifier(e.name));
      const schedules = schRows
        .map(mapScheduleRow)
        .filter((s) => s.employeeId && !isInvalidNurseAccount({ id: s.employeeId, name: s.employeeId }) && !isRecapOrSummaryIdentifier(s.employeeId));
      const machines = machRows.map(mapMachineRow);
      const zones = zoneRows.map(mapZoneRow);
      const machineAssignments = assignRows
        .map(mapAssignmentRow)
        .filter((a) => (a.nurseId || a.isOff) && (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId)));
      const specialTasks = taskRows
        .map(mapSpecialTaskRow)
        .filter((t) => t.assignedToId && !isRecapOrSummaryIdentifier(t.assignedToId));
      const settings = settingRows[0] ? mapSettingsRow(settingRows[0]) : INITIAL_SETTINGS;

      const payload = {
        employees,
        schedules,
        machines,
        zones,
        machineAssignments,
        specialTasks,
        settings,
        meta: {
          pinRequired: Boolean(APP_ACCESS_PIN),
          projectId: SUPABASE_PROJECT_ID,
          windowed: hasWindow,
          ...(hasWindow ? { from: rawFrom, to: rawTo } : {}),
        },
      };

      return sendJsonMaybeGzip(req, res, payload);
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      console.warn('Bootstrap error:', classified.message);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync employees
  app.put('/api/employees', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;

    const list = Array.isArray(req.body?.employees) ? (req.body.employees as UserAccount[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload employees tidak valid.' });

    try {
      const existingRows = await fetchAllRows(client, 'employees', 'id', 'id,password_hash');
      const existingHashMap = new Map<string, string>(
        existingRows.map((r: any) => [r.id, r.password_hash])
      );

      const usedUsernames = new Set<string>();
      const rows = list
        .filter((e) => e && e.id && e.role !== 'admin' && !isInvalidNurseAccount(e))
        .map((e, idx) => {
          const baseSlug = (
            e.username?.trim().toLowerCase() ||
            String(e.name || e.id)
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '') ||
            `karyawan_${idx + 1}`
          );
          let uniqueUsername = baseSlug;
          let suffix = 1;
          while (usedUsernames.has(uniqueUsername)) {
            uniqueUsername = `${baseSlug}_${suffix++}`;
          }
          usedUsernames.add(uniqueUsername);

          return {
            id: e.id,
            username: uniqueUsername,
            password_hash: existingHashMap.get(e.id) || 'NO_LOGIN_ACCOUNT',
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
            created_at: e.createdAt ?? new Date().toISOString().slice(0, 10),
            updated_at: new Date().toISOString(),
          };
        });

      await upsertBatch(client, 'employees', rows);

      const incomingIds = new Set(rows.map((r) => r.id));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));
      await deleteByIds(client, 'employees', toDelete);

      return res.json({ ok: true, count: rows.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  app.delete('/api/employees/:id', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'ID karyawan tidak valid.' });
    }
    try {
      const results = await Promise.all([
        client.from('employees').delete().eq('id', id),
        client.from('schedules').delete().eq('employee_id', id),
        client.from('machine_assignments').update({ nurse_id: null }).eq('nurse_id', id),
        client.from('special_tasks').delete().eq('assigned_to_id', id),
      ]);
      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;
      return res.json({ ok: true });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync schedules
  app.put('/api/schedules', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const list = Array.isArray(req.body?.schedules) ? (req.body.schedules as ShiftSchedule[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload schedules tidak valid.' });

    try {
      const existingRows = await fetchAllRows(
        client,
        'schedules',
        'id',
        'id,employee_id,date,shift,note,is_custom_override'
      );
      const existingMap = new Map<string, any>(existingRows.map((r: any) => [r.id, r]));

      const cleanList = list.filter(
        (s) => s && s.id && s.employeeId && !isRecapOrSummaryIdentifier(s.employeeId)
      );
      const incomingIds = new Set(cleanList.map((s) => s.id));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));

      const changedRows = cleanList
        .filter((s) => {
          const prev = existingMap.get(s.id);
          return (
            !prev ||
            prev.employee_id !== s.employeeId ||
            prev.date !== s.date ||
            prev.shift !== s.shift ||
            (prev.note ?? null) !== (s.note ?? null) ||
            Boolean(prev.is_custom_override) !== Boolean(s.isCustomOverride)
          );
        })
        .map((s) => ({
          id: s.id,
          employee_id: s.employeeId,
          date: s.date,
          shift: s.shift,
          note: s.note ?? null,
          is_custom_override: Boolean(s.isCustomOverride),
          updated_at: new Date().toISOString(),
        }));

      await Promise.all([
        deleteByIds(client, 'schedules', toDelete),
        upsertBatch(client, 'schedules', changedRows),
      ]);
      return res.json({ ok: true, updated: changedRows.length, deleted: toDelete.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Incremental delta sync for schedules (fast, no full-table read/overwrite)
  app.patch('/api/schedules', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const upsertList = Array.isArray(req.body?.upsert) ? (req.body.upsert as ShiftSchedule[]) : [];
    const deleteIds = Array.isArray(req.body?.deleteIds)
      ? (req.body.deleteIds as unknown[]).filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];

    try {
      const rows = upsertList
        .filter((s) => s && s.id && s.employeeId && s.date && !isRecapOrSummaryIdentifier(s.employeeId))
        .map((s) => ({
          id: s.id,
          employee_id: s.employeeId,
          date: s.date,
          shift: s.shift,
          note: s.note ?? null,
          is_custom_override: Boolean(s.isCustomOverride),
          updated_at: new Date().toISOString(),
        }));

      await Promise.all([
        deleteByIds(client, 'schedules', deleteIds),
        upsertBatch(client, 'schedules', rows),
      ]);
      return res.json({ ok: true, updated: rows.length, deleted: deleteIds.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync machines
  app.put('/api/machines', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const list = Array.isArray(req.body?.machines) ? (req.body.machines as HDMachine[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload machines tidak valid.' });

    try {
      const existingRows = await fetchAllRows(client, 'machines', 'id', 'id');
      const rows = list
        .filter((m) => m && m.id && m.code)
        .map((m) => ({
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
          updated_at: new Date().toISOString(),
        }));

      const incomingIds = new Set(rows.map((r) => r.id));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));
      await Promise.all([
        upsertBatch(client, 'machines', rows),
        deleteByIds(client, 'machines', toDelete),
      ]);
      return res.json({ ok: true, count: rows.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync zones
  app.put('/api/zones', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const list = Array.isArray(req.body?.zones) ? (req.body.zones as MachineZoneConfig[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload zones tidak valid.' });

    try {
      const existingRows = await fetchAllRows(client, 'zones', 'id', 'id');
      const rows = list.map((z) => ({
        id: z.id,
        name: z.name,
        type: z.type ?? 'reguler',
        order_num: z.order ?? 1,
        description: z.description ?? null,
        updated_at: new Date().toISOString(),
      }));
      const incomingIds = new Set(rows.map((r) => r.id));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));
      await Promise.all([
        upsertBatch(client, 'zones', rows),
        deleteByIds(client, 'zones', toDelete),
      ]);
      return res.json({ ok: true, count: rows.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync machine assignments
  app.put('/api/machine-assignments', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const list = Array.isArray(req.body?.assignments) ? (req.body.assignments as MachineAssignment[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload assignments tidak valid.' });

    try {
      const existingRows = await fetchAllRows(
        client,
        'machine_assignments',
        'id',
        'id,date,shift,machine_id,nurse_id,is_off,off_reason,patient_name,target_uf,dialyzer_type,notes'
      );
      const existingMap = new Map<string, any>(existingRows.map((r: any) => [r.id, r]));

      const cleanList = list.filter(
        (a) => a && (a.nurseId || a.isOff) && (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId))
      );
      const incomingIds = new Set(cleanList.map((a) => a.id || `${a.date}_${a.shift}_${a.machineId}`));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));

      const changedRows = cleanList
        .filter((a) => {
          const id = a.id || `${a.date}_${a.shift}_${a.machineId}`;
          const prev = existingMap.get(id);
          return (
            !prev ||
            prev.date !== a.date ||
            prev.shift !== a.shift ||
            prev.machine_id !== a.machineId ||
            (prev.nurse_id ?? null) !== (a.nurseId ?? null) ||
            Boolean(prev.is_off) !== Boolean(a.isOff) ||
            (prev.off_reason ?? null) !== (a.offReason ?? null) ||
            (prev.patient_name ?? null) !== (a.patientName ?? null) ||
            (prev.target_uf ?? null) !== (a.targetUF ?? null) ||
            (prev.dialyzer_type ?? null) !== (a.dialyzerType ?? null) ||
            (prev.notes ?? null) !== (a.notes ?? null)
          );
        })
        .map((a) => ({
          id: a.id || `${a.date}_${a.shift}_${a.machineId}`,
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
          updated_at: new Date().toISOString(),
        }));

      await Promise.all([
        deleteByIds(client, 'machine_assignments', toDelete),
        upsertBatch(client, 'machine_assignments', changedRows),
      ]);
      return res.json({ ok: true, updated: changedRows.length, deleted: toDelete.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Incremental delta sync for machine assignments
  app.patch('/api/machine-assignments', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const upsertList = Array.isArray(req.body?.upsert) ? (req.body.upsert as MachineAssignment[]) : [];
    const deleteIds = Array.isArray(req.body?.deleteIds)
      ? (req.body.deleteIds as unknown[]).filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];

    try {
      const rows = upsertList
        .filter((a) => a && a.date && a.shift && a.machineId && (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId)))
        .map((a) => ({
          id: a.id || `${a.date}_${a.shift}_${a.machineId}`,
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
          updated_at: new Date().toISOString(),
        }));

      await Promise.all([
        deleteByIds(client, 'machine_assignments', deleteIds),
        upsertBatch(client, 'machine_assignments', rows),
      ]);
      return res.json({ ok: true, updated: rows.length, deleted: deleteIds.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Sync special tasks
  app.put('/api/special-tasks', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const list = Array.isArray(req.body?.tasks) ? (req.body.tasks as SpecialTask[]) : null;
    if (!list) return res.status(400).json({ error: 'Payload tasks tidak valid.' });

    try {
      const existingRows = await fetchAllRows(
        client,
        'special_tasks',
        'id',
        'id,status,assigned_to_id,date,shift,category,title,description,completed_at,completion_notes'
      );
      const existingMap = new Map<string, any>(existingRows.map((r: any) => [r.id, r]));
      const cleanList = list.filter((t) => t && t.id && t.assignedToId);

      const changedRows = cleanList
        .filter((t) => {
          const prev = existingMap.get(t.id);
          return (
            !prev ||
            prev.status !== t.status ||
            prev.assigned_to_id !== t.assignedToId ||
            prev.date !== t.date ||
            prev.shift !== t.shift ||
            prev.category !== t.category ||
            prev.title !== t.title ||
            prev.description !== t.description ||
            (prev.completed_at ?? null) !== (t.completedAt ?? null) ||
            (prev.completion_notes ?? null) !== (t.completionNotes ?? null)
          );
        });

      const incomingIds = new Set(cleanList.map((t) => t.id));
      const toDelete = existingRows.map((r: any) => r.id).filter((id: string) => !incomingIds.has(id));
      await deleteByIds(client, 'special_tasks', toDelete);

      const upsertPayload = changedRows
        .map((t) => ({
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
          created_at: t.createdAt ?? '',
          completed_at: t.completedAt ?? null,
          completion_notes: t.completionNotes ?? null,
          updated_at: new Date().toISOString(),
        }));

      await upsertBatch(client, 'special_tasks', upsertPayload);
      return res.json({ ok: true, updated: upsertPayload.length, deleted: toDelete.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Incremental delta sync for special tasks
  app.patch('/api/special-tasks', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const upsertList = Array.isArray(req.body?.upsert) ? (req.body.upsert as SpecialTask[]) : [];
    const deleteIds = Array.isArray(req.body?.deleteIds)
      ? (req.body.deleteIds as unknown[]).filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];

    try {
      const rows = upsertList
        .filter((t) => t && t.id && t.assignedToId)
        .map((t) => ({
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
          created_at: t.createdAt ?? '',
          completed_at: t.completedAt ?? null,
          completion_notes: t.completionNotes ?? null,
          updated_at: new Date().toISOString(),
        }));

      await Promise.all([
        deleteByIds(client, 'special_tasks', deleteIds),
        upsertBatch(client, 'special_tasks', rows),
      ]);
      return res.json({ ok: true, updated: rows.length, deleted: deleteIds.length });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Update app settings
  app.put('/api/settings', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    const s = req.body?.settings as AppSettings | undefined;
    if (!s || !s.hospitalName) return res.status(400).json({ error: 'Payload settings tidak valid.' });

    try {
      const { error } = await client.from('app_settings').upsert({
        id: s.id || 1,
        hospital_name: s.hospitalName,
        room_name: s.roomName,
        head_nurse_name: s.headNurseName,
        head_nurse_phone: s.headNursePhone,
        min_nurses_per_shift: s.minNursesPerShift || 8,
        max_consecutive_work_days: s.maxConsecutiveWorkDays || 5,
        last_sync_timestamp: Date.now(),
        last_sync_status: s.lastSyncStatus || 'Tersimpan di Supabase',
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      return res.json({ ok: true });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Reset / Re-migrate dataset to Supabase (requires explicit confirmation header)
  app.post('/api/reset', async (req, res) => {
    const client = requireSupabase(res);
    if (!client) return;
    if (req.headers['x-confirm-reset'] !== 'RESET_CONFIRMED') {
      return res.status(403).json({ error: 'Konfirmasi reset diperlukan untuk mencegah penghapusan data.' });
    }
    try {
      const result = await seedFromExportOrInitial(client, true);
      return res.json({ ok: true, ...result });
    } catch (err: any) {
      const classified = classifySupabaseError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Explicit 404 JSON for unknown /api/* paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Global error handler returning structured JSON instead of crashing
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const classified = classifySupabaseError(err);
    res.status(classified.status).json({ error: classified.message || 'Terjadi kesalahan pada server API.' });
  });

  return app;
}

const app = createApiApp();

export default app;
