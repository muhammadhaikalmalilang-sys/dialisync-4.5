import React from 'react';
import {
  UserAccount,
  ShiftSchedule,
  HDMachine,
  MachineAssignment,
  AppSettings,
  SpecialTask,
  SyncStatus,
} from '../types';
import {
  Activity,
  LogOut,
  Users,
  Calendar,
  Layers,
  Lock,
} from 'lucide-react';
import { HeaderUtilityBar } from './HeaderUtilityBar';

interface NavbarProps {
  currentUser: UserAccount;
  allEmployees: UserAccount[];
  activeTab: 'dashboard' | 'jadwal' | 'mesin' | 'tugas' | 'karyawan';
  setActiveTab: (tab: 'dashboard' | 'jadwal' | 'mesin' | 'tugas' | 'karyawan') => void;
  onLogout?: () => void;
  syncStatus?: SyncStatus;
  settings?: AppSettings;
  schedules?: ShiftSchedule[];
  machines?: HDMachine[];
  machineAssignments?: MachineAssignment[];
  specialTasks?: SpecialTask[];
  operationalDate?: string;
  onDateChange?: (date: string) => void;
  onUpdateSettings?: (settings: AppSettings) => void;
  pinProtected?: boolean;
  onLockWorkspace?: () => void;
  onRefreshData?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  allEmployees,
  activeTab,
  setActiveTab,
  onLogout,
  syncStatus = 'connected',
  settings,
  schedules = [],
  machines = [],
  machineAssignments = [],
  specialTasks = [],
  operationalDate,
  onDateChange,
  onUpdateSettings,
  pinProtected = false,
  onLockWorkspace,
  onRefreshData,
}) => {
  return (
    <>
      <header className="bg-slate-900/98 text-white border-b border-slate-800 sticky top-0 z-40 shadow-md backdrop-blur-md">
        <div className="max-w-[1680px] mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex justify-between h-13 sm:h-16 items-center gap-2 sm:gap-4">
            {/* Logo & Title */}
            <div className="flex items-center space-x-2.5 sm:space-x-3.5 shrink-0 min-w-0">
              <div className="h-8 sm:h-10 px-1.5 sm:px-2 py-1 bg-white rounded-xl shadow-xs flex items-center justify-center border border-slate-200/20 shrink-0">
                <img
                  src="/logo_rshl.png"
                  onError={(e) => {
                    e.currentTarget.src = 'https://rshappyland.com/dist/img/logo/logo_happyland.png';
                  }}
                  alt="Logo RSHL Rumah Sakit Happy Land"
                  className="h-full w-auto max-h-5 sm:max-h-7 object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <h1 id="app-header-title" className="text-sm sm:text-lg md:text-xl font-black tracking-wider text-white leading-none">
                    DIALISYNC
                  </h1>
                </div>
                <span className="hidden sm:block text-[11px] text-slate-400 font-medium tracking-wide mt-0.5 truncate">
                  {settings?.hospitalName || 'RS Happy Land Medical Centre'}
                </span>
              </div>
            </div>

            {/* Centered Segmented Nav Tabs (Desktop) */}
            <nav className="hidden lg:flex items-center bg-slate-950/70 p-1 rounded-xl border border-slate-800/80 shadow-inner space-x-1">
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-all flex items-center space-x-2 shrink-0 cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-teal-500/25 text-teal-300 border border-teal-400/50 shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Activity className="w-4 h-4" />
                <span>Dashboard</span>
              </button>

              <button
                onClick={() => setActiveTab('jadwal')}
                className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-all flex items-center space-x-2 shrink-0 cursor-pointer ${
                  activeTab === 'jadwal'
                    ? 'bg-teal-500/25 text-teal-300 border border-teal-400/50 shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Calendar className="w-4 h-4" />
                <span>Jadwal Shift</span>
              </button>

              <button
                onClick={() => setActiveTab('mesin')}
                className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-all flex items-center space-x-2 shrink-0 cursor-pointer ${
                  activeTab === 'mesin'
                    ? 'bg-teal-500/25 text-teal-300 border border-teal-400/50 shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>Pembagian Mesin</span>
              </button>

              <button
                onClick={() => setActiveTab('tugas')}
                className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-all flex items-center space-x-2 shrink-0 cursor-pointer ${
                  activeTab === 'tugas'
                    ? 'bg-teal-500/25 text-teal-300 border border-teal-400/50 shadow-xs'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Activity className="w-4 h-4" />
                <span>Tugas Khusus</span>
              </button>

              {currentUser.role === 'admin' && (
                <button
                  onClick={() => setActiveTab('karyawan')}
                  className={`h-9 px-3.5 rounded-lg text-xs sm:text-[13px] font-semibold transition-all flex items-center space-x-2 shrink-0 cursor-pointer ${
                    activeTab === 'karyawan'
                      ? 'bg-purple-500/25 text-purple-300 border border-purple-400/50 shadow-xs'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Data Karyawan</span>
                </button>
              )}
            </nav>

            {/* User Profile & Sync Indicator */}
            <div className="flex items-center space-x-2 sm:space-x-2.5">
              {/* Compact mobile sync dot */}
              <div
                className="lg:hidden flex items-center gap-1.5 px-2 h-8 rounded-lg bg-slate-800/80 border border-slate-700/70 text-[10px] font-semibold text-slate-300"
                title={syncStatus === 'connected' ? 'Supabase Cloud Aktif' : syncStatus === 'error' ? 'Koneksi Supabase Terputus' : 'Menyinkronkan Supabase...'}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    syncStatus === 'connected'
                      ? 'bg-emerald-400'
                      : syncStatus === 'error'
                      ? 'bg-rose-400'
                      : 'bg-amber-400 animate-pulse'
                  }`}
                />
                <span className="hidden min-[380px]:inline">
                  {syncStatus === 'connected' ? 'Cloud' : syncStatus === 'error' ? 'Offline' : 'Sync'}
                </span>
              </div>

              {onLockWorkspace && (
                <button
                  type="button"
                  onClick={onLockWorkspace}
                  className="w-8 h-8 sm:w-9.5 sm:h-9.5 rounded-xl bg-slate-800/90 hover:bg-amber-950/60 border border-slate-700/80 hover:border-amber-600/60 text-slate-300 hover:text-amber-300 transition-all flex items-center justify-center shrink-0 cursor-pointer shadow-xs active:scale-95"
                  title="Kunci Workspace (PIN)"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}

              {onLogout && (
                <button
                  onClick={onLogout}
                  className="w-8 h-8 sm:w-9.5 sm:h-9.5 rounded-xl bg-slate-800/90 hover:bg-rose-950/60 border border-slate-700/80 hover:border-rose-700/60 text-slate-300 hover:text-rose-300 transition-all flex items-center justify-center shrink-0 cursor-pointer shadow-xs active:scale-95"
                  title="Keluar dari akun (Logout)"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Utility Bar: Scrolls naturally on mobile to save viewport space; sticky below header on desktop */}
      {settings && (
        <div className="lg:sticky lg:top-16 lg:z-30">
          <HeaderUtilityBar
            schedules={schedules}
            employees={allEmployees}
            machines={machines}
            machineAssignments={machineAssignments}
            specialTasks={specialTasks}
            settings={settings}
            operationalDate={operationalDate}
            onDateChange={onDateChange}
            onUpdateSettings={onUpdateSettings}
            pinProtected={pinProtected}
            syncStatus={syncStatus}
            onRefreshData={onRefreshData}
          />
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (Mobile & Tablet < lg) */}
      <nav
        aria-label="Navigasi utama mobile"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 shadow-[0_-4px_24px_rgba(0,0,0,0.22)] px-1 py-1 grid ${
          currentUser.role === 'admin' ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer active:scale-95 ${
            activeTab === 'dashboard'
              ? 'text-teal-300 bg-teal-500/15'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight">Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('jadwal')}
          className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer active:scale-95 ${
            activeTab === 'jadwal'
              ? 'text-teal-300 bg-teal-500/15'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight">Jadwal</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('mesin')}
          className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer active:scale-95 ${
            activeTab === 'mesin'
              ? 'text-teal-300 bg-teal-500/15'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight">Mesin</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tugas')}
          className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer active:scale-95 ${
            activeTab === 'tugas'
              ? 'text-teal-300 bg-teal-500/15'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-bold leading-tight">Tugas</span>
        </button>

        {currentUser.role === 'admin' && (
          <button
            type="button"
            onClick={() => setActiveTab('karyawan')}
            className={`min-h-[50px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition cursor-pointer active:scale-95 ${
              activeTab === 'karyawan'
                ? 'text-purple-300 bg-purple-500/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="text-[10px] font-bold leading-tight">Karyawan</span>
          </button>
        )}
      </nav>
    </>
  );
};
