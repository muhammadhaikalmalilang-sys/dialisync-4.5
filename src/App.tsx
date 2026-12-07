/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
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
import { supabaseApi, HealthResponse } from './services/supabaseApi';
import { Navbar } from './components/Navbar';
import { Activity, ShieldCheck, RefreshCw, HeartPulse, AlertTriangle, X, Database, Copy, Check } from 'lucide-react';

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
  const [showResetConfirmModal, setShowResetConfirmModal] = useState<boolean>(false);
  const [resetConfirmText, setResetConfirmText] = useState<string>('');
  const [systemToast, setSystemToast] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(true);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);

  const showToast = (msg: string) => {
    setSystemToast(msg);
    setTimeout(() => setSystemToast(null), 4000);
  };

  const cleanEmployeesList = (data: UserAccount[]): UserAccount[] => {
    const seen = new Set<string>();
    const unique: UserAccount[] = [];
    for (const item of data) {
      if (item && item.id && !isInvalidNurseAccount(item) && !seen.has(item.id)) {
        seen.add(item.id);
        const cleaned = { ...item };
        if (cleaned.role === 'dokter' || (cleaned.name && /^(dr\.|dr\s)/i.test(cleaned.name.trim()))) {
          cleaned.nickname = getDoctorNickname(cleaned);
        }
        unique.push(cleaned);
      }
    }
    return unique;
  };

  const loadBootstrapData = useCallback(async () => {
    setIsLoadingData(true);
    setSyncStatus('connecting');
    setBootstrapError(null);
    try {
      const data = await supabaseApi.getBootstrap();
      const uniqueEmps = cleanEmployeesList(data.employees || []);
      setEmployees(uniqueEmps);
      const adminUser = uniqueEmps.find((e) => e.role === 'admin' && e.status !== 'nonaktif');
      if (adminUser) {
        setCurrentUser({ ...adminUser, password: '' });
      }
      setSchedules(
        (data.schedules || []).filter(
          (s) =>
            s &&
            s.employeeId &&
            !isInvalidNurseAccount({ id: s.employeeId, name: s.employeeId }) &&
            !isRecapOrSummaryIdentifier(s.employeeId)
        )
      );
      setMachines(data.machines || []);
      setZones(data.zones || []);
      setMachineAssignments(
        (data.machineAssignments || []).filter(
          (a) =>
            a &&
            (a.nurseId || a.isOff) &&
            (!a.nurseId || !isInvalidNurseAccount({ id: a.nurseId, name: a.nurseId })) &&
            (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId))
        )
      );
      setSpecialTasks(
        (data.specialTasks || []).filter(
          (t) =>
            t &&
            t.assignedToId &&
            !isInvalidNurseAccount({ id: t.assignedToId, name: t.assignedToId }) &&
            !isRecapOrSummaryIdentifier(t.assignedToId)
        )
      );
      if (data.settings) {
        setSettings(data.settings);
      }
      setSyncStatus('connected');
    } catch (err: any) {
      console.warn('[Supabase] Bootstrap info:', err?.message || err);
      setSyncStatus('error');
      setBootstrapError(err?.message || 'Gagal memuat data dari Supabase.');
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  const initializeWorkspace = useCallback(async () => {
    setIsLoadingData(true);
    setSyncStatus('connecting');
    setBootstrapError(null);
    try {
      const data = await supabaseApi.getBootstrap();
      const uniqueEmps = cleanEmployeesList(data.employees || []);
      setEmployees(uniqueEmps);
      const adminUser = uniqueEmps.find((e) => e.role === 'admin' && e.status !== 'nonaktif');
      if (adminUser) {
        setCurrentUser({ ...adminUser, password: '' });
      }
      setSchedules(
        (data.schedules || []).filter(
          (s) =>
            s &&
            s.employeeId &&
            !isInvalidNurseAccount({ id: s.employeeId, name: s.employeeId }) &&
            !isRecapOrSummaryIdentifier(s.employeeId)
        )
      );
      setMachines(data.machines || []);
      setZones(data.zones || []);
      setMachineAssignments(
        (data.machineAssignments || []).filter(
          (a) =>
            a &&
            (a.nurseId || a.isOff) &&
            (!a.nurseId || !isInvalidNurseAccount({ id: a.nurseId, name: a.nurseId })) &&
            (!a.nurseId || !isRecapOrSummaryIdentifier(a.nurseId))
        )
      );
      setSpecialTasks(
        (data.specialTasks || []).filter(
          (t) =>
            t &&
            t.assignedToId &&
            !isInvalidNurseAccount({ id: t.assignedToId, name: t.assignedToId }) &&
            !isRecapOrSummaryIdentifier(t.assignedToId)
        )
      );
      if (data.settings) {
        setSettings(data.settings);
      }
      setHealth({
        ok: true,
        supabaseConfigured: true,
        schemaReady: true,
        projectId: 'mtiralodnbbptvtxhjoy',
        supabaseUrl: '',
        employeeCount: uniqueEmps.length,
      });
      setSyncStatus('connected');
    } catch (err: any) {
      console.warn('[Supabase] Bootstrap info:', err?.message || err);
      setSyncStatus('error');
      setBootstrapError(err?.message || 'Gagal memuat data dari Supabase.');
      try {
        const h = await supabaseApi.getHealth();
        setHealth(h);
      } catch {
        setHealth(null);
      }
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    initializeWorkspace();
  }, [initializeWorkspace]);

  const handleUpdateSettings = (newSettings: AppSettings) => {
    setSettings(newSettings);
    setSyncStatus('syncing');
    supabaseApi
      .saveSettings(newSettings)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan pengaturan ke Supabase.');
      });
  };

  const handleUpdateSchedule = (newSchedules: ShiftSchedule[]) => {
    setSchedules(newSchedules);
    setSyncStatus('syncing');
    supabaseApi
      .saveSchedules(newSchedules)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan jadwal ke Supabase.');
      });
  };

  const handleUpdateMachines = (newMachines: HDMachine[]) => {
    setMachines(newMachines);
    setSyncStatus('syncing');
    supabaseApi
      .saveMachines(newMachines)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan data mesin ke Supabase.');
      });
  };

  const handleUpdateZones = (newZones: MachineZoneConfig[]) => {
    setZones(newZones);
    setSyncStatus('syncing');
    supabaseApi
      .saveZones(newZones)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan data zona ke Supabase.');
      });
  };

  const handleUpdateAssignments = (newAssignments: MachineAssignment[]) => {
    setMachineAssignments(newAssignments);
    setSyncStatus('syncing');
    supabaseApi
      .saveMachineAssignments(newAssignments)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan alokasi mesin ke Supabase.');
      });
  };

  const handleUpdateTasks = (newTasks: SpecialTask[]) => {
    setSpecialTasks(newTasks);
    setSyncStatus('syncing');
    supabaseApi
      .saveSpecialTasks(newTasks)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan tugas khusus ke Supabase.');
      });
  };

  const handleUpdateEmployees = (newEmployees: UserAccount[]) => {
    const unique = cleanEmployeesList(newEmployees);
    setEmployees(unique);
    if (currentUser) {
      const updatedCurrent = unique.find((e) => e.id === currentUser.id);
      if (updatedCurrent) {
        setCurrentUser({ ...updatedCurrent, password: '' });
      }
    }
    setSyncStatus('syncing');
    supabaseApi
      .saveEmployees(unique)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menyimpan data karyawan ke Supabase.');
      });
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
    setMachineAssignments(updatedAssignments);
    setSpecialTasks(updatedTasks);

    setSyncStatus('syncing');
    supabaseApi
      .deleteEmployee(employeeId)
      .then(() => setSyncStatus('connected'))
      .catch((e) => {
        setSyncStatus('error');
        showToast(e?.message || 'Gagal menghapus karyawan di Supabase.');
      });
  };

  const handleExecuteResetData = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    setSyncStatus('syncing');
    try {
      await supabaseApi.resetAllData();
      await loadBootstrapData();
      setShowResetConfirmModal(false);
      setResetConfirmText('');
      showToast('Seluruh data berhasil disinkronkan & direset di Supabase.');
    } catch (err: any) {
      setSyncStatus('error');
      showToast(err?.message || 'Gagal mereset data di Supabase.');
    }
  };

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

      {showResetConfirmModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Reset Seluruh Data Supabase</span>
              </h3>
              <button
                onClick={() => {
                  setShowResetConfirmModal(false);
                  setResetConfirmText('');
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="py-3 text-xs text-slate-600 space-y-2.5">
              <p>
                Apakah Anda yakin ingin mengembalikan seluruh data di Supabase ke dataset migrasi awal unit hemodialisa?
              </p>
              <p className="text-[11px] text-rose-600 font-semibold">
                Perubahan jadwal, penugasan khusus, dan data karyawan terbaru akan ditimpa ulang dengan dataset awal.
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ketik <span className="font-mono font-bold text-rose-700">RESET</span> untuk mengonfirmasi:
                </label>
                <input
                  type="text"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="Ketik RESET..."
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500 font-mono"
                />
              </div>
            </div>
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowResetConfirmModal(false);
                  setResetConfirmText('');
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={handleExecuteResetData}
                className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition shadow-xs"
              >
                Ya, Reset Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="bg-white border-t border-slate-200 mt-auto pt-4 pb-22 lg:py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
            <HeartPulse className="w-4 h-4 text-teal-600 shrink-0" />
            <span>Unit Hemodialisa</span>
            <span className="text-slate-300 hidden sm:inline">|</span>
            <span className="font-semibold text-slate-700">Aturan: Minggu Libur Rutin</span>
          </div>

          <div className="flex items-center space-x-3">
            {currentUser.role === 'admin' && (
              <>
                <button
                  onClick={() => {
                    setResetConfirmText('');
                    setShowResetConfirmModal(true);
                  }}
                  className="text-[11px] text-slate-400 hover:text-rose-600 flex items-center space-x-1 transition cursor-pointer"
                  title="Reset data Supabase ke konfigurasi awal"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset Data Awal</span>
                </button>
                <span className="text-slate-300">•</span>
              </>
            )}
            <span>Workspace Pribadi • Supabase Cloud</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
