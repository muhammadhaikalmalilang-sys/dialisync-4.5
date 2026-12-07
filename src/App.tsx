/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  UserAccount,
  ShiftSchedule,
  HDMachine,
  MachineAssignment,
  SpecialTask,
  MachineZoneConfig,
  AppSettings,
  SyncStatus,
} from './types';
import { INITIAL_SETTINGS } from './data/initialData';
import { isInvalidNurseAccount, isRecapOrSummaryIdentifier } from './utils/bedValidation';
import { getTodayDateString, getDoctorNickname } from './utils/scheduler';
import { supabaseApi, HealthResponse, ApiAuthError, setApiAccessToken } from './services/supabaseApi';
import { Navbar } from './components/Navbar';
import { Activity, ShieldCheck, RefreshCw, HeartPulse, Database, Copy, Check, Lock, KeyRound } from 'lucide-react';

function computeRecordDelta<T extends { id: string }>(
  prev: T[],
  next: T[]
): { upsert: T[]; deleteIds: string[] } {
  const prevMap = new Map<string, T>();
  for (const item of prev) {
    if (item && item.id) prevMap.set(item.id, item);
  }
  const nextMap = new Map<string, T>();
  for (const item of next) {
    if (item && item.id) nextMap.set(item.id, item);
  }

  const upsert: T[] = [];
  for (const [id, item] of nextMap.entries()) {
    const oldItem = prevMap.get(id);
    if (!oldItem || JSON.stringify(oldItem) !== JSON.stringify(item)) {
      upsert.push(item);
    }
  }

  const deleteIds: string[] = [];
  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) {
      deleteIds.push(id);
    }
  }

  return { upsert, deleteIds };
}

const DashboardView = React.lazy(() => import('./components/DashboardView').then((m) => ({ default: m.DashboardView })));
const ScheduleView = React.lazy(() => import('./components/ScheduleView').then((m) => ({ default: m.ScheduleView })));
const MachineView = React.lazy(() => import('./components/MachineView').then((m) => ({ default: m.MachineView })));
const SpecialTasksView = React.lazy(() => import('./components/SpecialTasksView').then((m) => ({ default: m.SpecialTasksView })));
const EmployeeManagementView = React.lazy(() => import('./components/EmployeeManagementView').then((m) => ({ default: m.EmployeeManagementView })));

const DEFAULT_WORKSPACE_USER: UserAccount = {
  id: 'emp-admin',
  username: 'admin',
  password: '',
  name: 'Administrator Unit HD',
  nickname: 'Admin HD',
  role: 'admin',
  nip: '-',
  phone: '-',
  email: '-',
  status: 'aktif',
  specialization: 'Unit Hemodialisa RS Happy Land',
  isActive: true,
  createdAt: '2026-01-01',
};

const ClinicalViewSkeleton: React.FC = () => (
  <div className="w-full space-y-4 animate-pulse">
    <div className="h-28 bg-white/80 rounded-2xl border border-slate-200/80 p-5 flex items-center justify-between shadow-xs">
      <div className="space-y-2.5">
        <div className="h-4 w-44 bg-slate-200 rounded-md"></div>
        <div className="h-6 w-72 bg-slate-200 rounded-lg"></div>
        <div className="h-3.5 w-96 bg-slate-200 rounded-md"></div>
      </div>
      <div className="w-12 h-12 bg-teal-100/60 rounded-xl flex items-center justify-center">
        <Activity className="w-6 h-6 text-teal-500 animate-spin" />
      </div>
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="h-36 bg-white/80 rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
        <div className="h-4 w-28 bg-slate-200 rounded"></div>
        <div className="h-8 w-20 bg-slate-200 rounded-lg"></div>
        <div className="h-10 w-full bg-slate-100 rounded-xl"></div>
      </div>
      <div className="h-36 bg-white/80 rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
        <div className="h-4 w-28 bg-slate-200 rounded"></div>
        <div className="h-8 w-20 bg-slate-200 rounded-lg"></div>
        <div className="h-10 w-full bg-slate-100 rounded-xl"></div>
      </div>
      <div className="h-36 bg-white/80 rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-xs">
        <div className="h-4 w-28 bg-slate-200 rounded"></div>
        <div className="h-8 w-20 bg-slate-200 rounded-lg"></div>
        <div className="h-10 w-full bg-slate-100 rounded-xl"></div>
      </div>
    </div>
    <div className="h-72 bg-white/80 rounded-2xl border border-slate-200/80 p-5 space-y-4 shadow-xs">
      <div className="h-5 w-48 bg-slate-200 rounded"></div>
      <div className="space-y-2.5">
        <div className="h-9 w-full bg-slate-100 rounded-lg"></div>
        <div className="h-9 w-full bg-slate-100 rounded-lg"></div>
        <div className="h-9 w-full bg-slate-100 rounded-lg"></div>
        <div className="h-9 w-full bg-slate-100 rounded-lg"></div>
      </div>
    </div>
  </div>
);

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserAccount>(DEFAULT_WORKSPACE_USER);
  const [employees, setEmployees] = useState<UserAccount[]>([]);
  const [schedules, setSchedules] = useState<ShiftSchedule[]>([]);
  const [machines, setMachines] = useState<HDMachine[]>([]);
  const [zones, setZones] = useState<MachineZoneConfig[]>([]);
  const [machineAssignments, setMachineAssignments] = useState<MachineAssignment[]>([]);
  const [specialTasks, setSpecialTasks] = useState<SpecialTask[]>([]);
  const [settings, setSettings] = useState<AppSettings>(INITIAL_SETTINGS);
  const [operationalDate, setOperationalDate] = useState<string>(() => getTodayDateString());
  const [activeTab, setActiveTab] = useState<'dashboard' | 'jadwal' | 'mesin' | 'tugas' | 'karyawan'>('dashboard');
  const [systemToast, setSystemToast] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const [isPinRequired, setIsPinRequired] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState<boolean>(false);

  const prevSchedulesRef = useRef<ShiftSchedule[]>([]);
  const prevAssignmentsRef = useRef<MachineAssignment[]>([]);
  const prevTasksRef = useRef<SpecialTask[]>([]);

  const showToast = (msg: string) => {
    setSystemToast(msg);
    setTimeout(() => setSystemToast(null), 4000);
  };

  const cleanEmployeesList = (data: UserAccount[]): UserAccount[] => {
    const seen = new Set<string>();
    const unique: UserAccount[] = [];
    for (const item of data) {
      if (item && item.id && item.role !== 'admin' && !isInvalidNurseAccount(item) && !seen.has(item.id)) {
        seen.add(item.id);
        const cleaned = { ...item, password: '' };
        if (cleaned.role === 'dokter' || (cleaned.name && /^(dr\.|dr\s)/i.test(cleaned.name.trim()))) {
          cleaned.nickname = getDoctorNickname(cleaned);
        }
        unique.push(cleaned);
      }
    }
    return unique;
  };

  const initializeWorkspace = useCallback(async () => {
    setIsLoadingData(true);
    setSyncStatus('connecting');
    setBootstrapError(null);
    try {
      const [bootstrapRes, healthRes] = await Promise.allSettled([
        supabaseApi.getBootstrap(),
        supabaseApi.getHealth(),
      ]);

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value);
      }

      if (bootstrapRes.status === 'rejected') {
        throw bootstrapRes.reason;
      }

      const data = bootstrapRes.value;
      const uniqueEmps = cleanEmployeesList(data.employees || []);
      const filteredSchedules = (data.schedules || []).filter(
        (s) =>
          s &&
          s.employeeId &&
          !isInvalidNurseAccount({ id: s.employeeId, name: s.employeeId }) &&
          !isRecapOrSummaryIdentifier(s.employeeId)
      );
      const filteredAssignments = (data.machineAssignments || []).filter(
        (a) =>
          a &&
          (a.nurseId || a.isOff) &&
          (!a.nurseId || !isInvalidNurseAccount({ id: a.nurseId, name: a.nurseId })) &&
          (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId))
      );
      const filteredTasks = (data.specialTasks || []).filter(
        (t) =>
          t &&
          t.assignedToId &&
          !isInvalidNurseAccount({ id: t.assignedToId, name: t.assignedToId }) &&
          !isRecapOrSummaryIdentifier(t.assignedToId)
      );

      setEmployees(uniqueEmps);
      setSchedules(filteredSchedules);
      prevSchedulesRef.current = filteredSchedules;
      setMachines(data.machines || []);
      setZones(data.zones || []);
      setMachineAssignments(filteredAssignments);
      prevAssignmentsRef.current = filteredAssignments;
      setSpecialTasks(filteredTasks);
      prevTasksRef.current = filteredTasks;
      if (data.settings) {
        setSettings(data.settings);
      }
      if (healthRes.status !== 'fulfilled') {
        setHealth({
          ok: true,
          supabaseConfigured: true,
          schemaReady: true,
          pinRequired: false,
          projectId: '',
          supabaseUrl: '',
          employeeCount: uniqueEmps.length,
        });
      }
      setIsPinRequired(false);
      setSyncStatus('connected');
    } catch (err: any) {
      if (err instanceof ApiAuthError && err.pinRequired) {
        setIsPinRequired(true);
        setSyncStatus('connecting');
        setBootstrapError(null);
      } else {
        console.warn('[Supabase] Bootstrap info:', err?.message || err);
        setSyncStatus('error');
        setBootstrapError(err?.message || 'Gagal memuat data dari Supabase.');
        try {
          const h = await supabaseApi.getHealth();
          setHealth(h);
        } catch {
          setHealth(null);
        }
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    initializeWorkspace();
  }, [initializeWorkspace]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pinInput.trim();
    if (!trimmed) {
      setPinError('Masukkan PIN akses terlebih dahulu.');
      return;
    }
    setIsVerifyingPin(true);
    setPinError(null);
    try {
      await supabaseApi.verifyAccessPin(trimmed);
      setPinInput('');
      setIsPinRequired(false);
      await initializeWorkspace();
    } catch (err: any) {
      setPinError(err?.message || 'PIN akses tidak sesuai.');
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const handleLockWorkspace = () => {
    setApiAccessToken(null);
    setPinInput('');
    setPinError(null);
    setIsPinRequired(true);
  };

  const handleSyncError = (e: any, fallbackMessage: string) => {
    if (e instanceof ApiAuthError && e.pinRequired) {
      setIsPinRequired(true);
      setSyncStatus('connecting');
      showToast('Sesi PIN diperlukan. Silakan masukkan PIN akses kembali.');
      return;
    }
    setSyncStatus('error');
    showToast(e?.message || fallbackMessage);
  };

  const handleUpdateSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    setSyncStatus('syncing');
    supabaseApi
      .saveSettings(newSettings)
      .then(() => {
        setSyncStatus('connected');
        showToast('Pengaturan unit berhasil disimpan.');
      })
      .catch((e) => handleSyncError(e, 'Gagal menyimpan pengaturan ke Supabase.'));
  };

  const handleUpdateSchedule = (newSchedules: ShiftSchedule[]) => {
    const delta = computeRecordDelta(prevSchedulesRef.current, newSchedules);
    setSchedules(newSchedules);
    prevSchedulesRef.current = newSchedules;

    if (delta.upsert.length === 0 && delta.deleteIds.length === 0) {
      setSyncStatus('connected');
      return;
    }

    setSyncStatus('syncing');
    supabaseApi
      .patchSchedules(delta)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan jadwal ke Supabase.'));
  };

  const handleUpdateMachines = (newMachines: HDMachine[]) => {
    setMachines(newMachines);
    setSyncStatus('syncing');
    supabaseApi
      .saveMachines(newMachines)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan data mesin ke Supabase.'));
  };

  const handleUpdateZones = (newZones: MachineZoneConfig[]) => {
    setZones(newZones);
    setSyncStatus('syncing');
    supabaseApi
      .saveZones(newZones)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan data zona ke Supabase.'));
  };

  const handleUpdateAssignments = (newAssignments: MachineAssignment[]) => {
    const delta = computeRecordDelta(prevAssignmentsRef.current, newAssignments);
    setMachineAssignments(newAssignments);
    prevAssignmentsRef.current = newAssignments;

    if (delta.upsert.length === 0 && delta.deleteIds.length === 0) {
      setSyncStatus('connected');
      return;
    }

    setSyncStatus('syncing');
    supabaseApi
      .patchMachineAssignments(delta)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan alokasi mesin ke Supabase.'));
  };

  const handleUpdateTasks = (newTasks: SpecialTask[]) => {
    const delta = computeRecordDelta(prevTasksRef.current, newTasks);
    setSpecialTasks(newTasks);
    prevTasksRef.current = newTasks;

    if (delta.upsert.length === 0 && delta.deleteIds.length === 0) {
      setSyncStatus('connected');
      return;
    }

    setSyncStatus('syncing');
    supabaseApi
      .patchSpecialTasks(delta)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan tugas khusus ke Supabase.'));
  };

  const handleUpdateEmployees = (newEmployees: UserAccount[]) => {
    const unique = cleanEmployeesList(newEmployees);
    setEmployees(unique);
    setSyncStatus('syncing');
    supabaseApi
      .saveEmployees(unique)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menyimpan data karyawan ke Supabase.'));
  };

  const handleDeleteEmployee = (employeeId: string) => {
    const updatedEmployees = employees.filter((e) => e.id !== employeeId);
    const updatedSchedules = schedules.filter((s) => s.employeeId !== employeeId);
    const updatedAssignments = machineAssignments.map((a) =>
      a.nurseId === employeeId ? { ...a, nurseId: undefined } : a
    );
    const updatedTasks = specialTasks.filter((t) => t.assignedToId !== employeeId);

    setEmployees(updatedEmployees);
    setSchedules(updatedSchedules);
    prevSchedulesRef.current = updatedSchedules;
    setMachineAssignments(updatedAssignments);
    prevAssignmentsRef.current = updatedAssignments;
    setSpecialTasks(updatedTasks);
    prevTasksRef.current = updatedTasks;

    setSyncStatus('syncing');
    supabaseApi
      .deleteEmployee(employeeId)
      .then(() => setSyncStatus('connected'))
      .catch((e) => handleSyncError(e, 'Gagal menghapus karyawan di Supabase.'));
  };

  if (isPinRequired) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 font-sans">
        <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 text-white space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-teal-500/15 border border-teal-400/40 flex items-center justify-center text-teal-300">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-black tracking-wider text-white">DIALISYNC</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {settings.hospitalName || 'RS Happy Land Medical Centre'}
              </p>
            </div>
          </div>

          <form onSubmit={handlePinSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="workspace-pin-input" className="block text-xs font-semibold text-slate-300 mb-1.5">
                Masukkan PIN Akses Workspace
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="workspace-pin-input"
                  type="password"
                  autoComplete="current-password"
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    if (pinError) setPinError(null);
                  }}
                  placeholder="PIN akses pribadi..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                  autoFocus
                />
              </div>
              {pinError && (
                <p className="mt-1.5 text-xs text-rose-400 font-medium">{pinError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isVerifyingPin}
              className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-bold tracking-wide transition shadow-md cursor-pointer"
            >
              {isVerifyingPin ? 'Memverifikasi PIN...' : 'Buka Workspace'}
            </button>
          </form>

          <p className="text-[11px] text-center text-slate-500 leading-relaxed">
            Akses dilindungi PIN server pribadi. Pastikan konfigurasi APP_ACCESS_PIN sesuai.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans">
      <Navbar
        currentUser={currentUser}
        allEmployees={employees}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        syncStatus={syncStatus}
        settings={settings}
        schedules={schedules}
        machines={machines}
        machineAssignments={machineAssignments}
        specialTasks={specialTasks}
        operationalDate={operationalDate}
        onDateChange={setOperationalDate}
        onUpdateSettings={handleUpdateSettings}
        pinProtected={Boolean(health?.pinRequired)}
        onLockWorkspace={health?.pinRequired ? handleLockWorkspace : undefined}
        onRefreshData={initializeWorkspace}
      />

      <main className="flex-1 max-w-[1680px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6 pb-8">
        {(bootstrapError || (health && (!health.supabaseConfigured || !health.schemaReady))) && (
          <div className="mb-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col gap-3 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Database className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {!health
                      ? 'Server API (/api/health) Gagal Merespons'
                      : health.permissionError
                        ? 'Izin Akses Tabel Supabase (service_role) Belum Aktif'
                        : health.authError
                          ? 'Konfigurasi Kunci Supabase Perlu Diperiksa'
                          : !health.supabaseConfigured
                            ? 'Menunggu Konfigurasi SUPABASE_SERVICE_ROLE_KEY'
                            : 'Tabel Database Supabase Belum Siap'}
                  </div>
                  <div className="text-amber-800 mt-0.5 leading-relaxed">
                    {bootstrapError
                      ? !health
                        ? `${bootstrapError} — Periksa Logs fungsi serverless /api/index di Vercel Dashboard dan pastikan Environment Variables (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) sudah diatur lalu Redeploy.`
                        : bootstrapError
                      : health?.schemaError ||
                        'Atur SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Environment Variables, serta jalankan supabase/schema.sql di Supabase SQL Editor.'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={initializeWorkspace}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0 flex items-center gap-1.5 self-start cursor-pointer transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang</span>
              </button>
            </div>

            {health?.permissionError && (
              <div className="bg-white/90 border border-amber-200/80 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-950">
                    Jalankan SQL berikut di Supabase SQL Editor ({health.projectId}):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const sqlText =
                        'GRANT USAGE ON SCHEMA public TO service_role;\nGRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;\nGRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;';
                      navigator.clipboard?.writeText(sqlText).then(() => {
                        setCopiedSql(true);
                        setTimeout(() => setCopiedSql(false), 2500);
                      }).catch(() => {});
                    }}
                    className="px-2.5 py-1 rounded-md bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold text-[11px] flex items-center gap-1 cursor-pointer transition"
                  >
                    {copiedSql ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSql ? 'Tersalin' : 'Salin SQL'}</span>
                  </button>
                </div>
                <pre className="font-mono text-[11px] text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2.5 overflow-x-auto select-all">
{`GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;`}
                </pre>
              </div>
            )}
          </div>
        )}

        {isLoadingData && employees.length === 0 ? (
          <ClinicalViewSkeleton />
        ) : (
          <React.Suspense fallback={<ClinicalViewSkeleton />}>
            {activeTab === 'dashboard' && (
              <DashboardView
                currentUser={currentUser}
                employees={employees}
                schedules={schedules}
                machines={machines}
                machineAssignments={machineAssignments}
                specialTasks={specialTasks}
                activeDate={operationalDate}
                onDateChange={setOperationalDate}
                onNavigate={(tab) => setActiveTab(tab)}
                onUpdateSchedule={handleUpdateSchedule}
                onUpdateEmployees={handleUpdateEmployees}
                onUpdateTaskStatus={(taskId, status) => {
                  const updated = specialTasks.map((t) =>
                    t.id === taskId
                      ? {
                          ...t,
                          status,
                          completedAt: status === 'completed' ? new Date().toISOString().substring(0, 16) : undefined,
                        }
                      : t
                  );
                  handleUpdateTasks(updated);
                }}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
              />
            )}

            {activeTab === 'jadwal' && (
              <ScheduleView
                currentUser={currentUser}
                employees={employees}
                schedules={schedules}
                specialTasks={specialTasks}
                onUpdateSchedule={handleUpdateSchedule}
                onUpdateEmployees={handleUpdateEmployees}
                machines={machines}
                machineAssignments={machineAssignments}
                onUpdateMachineAssignments={handleUpdateAssignments}
                onUpdateSpecialTasks={handleUpdateTasks}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                activeDate={operationalDate}
                onDateChange={setOperationalDate}
              />
            )}

            {activeTab === 'mesin' && (
              <MachineView
                currentUser={currentUser}
                employees={employees}
                machines={machines}
                zones={zones}
                machineAssignments={machineAssignments}
                schedules={schedules}
                specialTasks={specialTasks}
                activeDate={operationalDate}
                onDateChange={setOperationalDate}
                onUpdateMachines={handleUpdateMachines}
                onUpdateZones={handleUpdateZones}
                onUpdateAssignments={handleUpdateAssignments}
              />
            )}

            {activeTab === 'tugas' && (
              <SpecialTasksView
                currentUser={currentUser}
                employees={employees}
                schedules={schedules}
                specialTasks={specialTasks}
                settings={settings}
                activeDate={operationalDate}
                onDateChange={setOperationalDate}
                onUpdateTasks={handleUpdateTasks}
                onUpdateSchedule={handleUpdateSchedule}
                onNavigate={(tab) => setActiveTab(tab as any)}
              />
            )}

            {activeTab === 'karyawan' && currentUser.role === 'admin' && (
              <EmployeeManagementView
                currentUser={currentUser}
                employees={employees}
                schedules={schedules}
                machines={machines}
                machineAssignments={machineAssignments}
                specialTasks={specialTasks}
                settings={settings}
                onUpdateEmployees={handleUpdateEmployees}
                onDeleteEmployee={handleDeleteEmployee}
                onUpdateSchedule={handleUpdateSchedule}
                onUpdateSettings={handleUpdateSettings}
              />
            )}
          </React.Suspense>
        )}
      </main>

      {systemToast && (
        <div className="fixed bottom-20 lg:bottom-6 left-3 right-3 sm:left-auto sm:right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl border border-slate-800 flex items-center space-x-2 animate-fade-in">
          <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
          <span>{systemToast}</span>
        </div>
      )}

      <footer className="bg-white border-t border-slate-200 mt-auto pt-4 pb-22 lg:py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
            <HeartPulse className="w-4 h-4 text-teal-600 shrink-0" />
            <span>{settings.roomName || 'Unit Hemodialisa'}</span>
            <span className="text-slate-300 hidden sm:inline">|</span>
            <span className="font-semibold text-slate-700">Aturan: Minggu Libur Rutin</span>
          </div>

          <div className="flex items-center space-x-3">
            <span>Workspace Pribadi • Supabase Cloud</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
