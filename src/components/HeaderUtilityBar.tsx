import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MessageCircle,
  Users,
  Stethoscope,
  Download,
  RefreshCw,
  Settings,
} from 'lucide-react';
import {
  ShiftSchedule,
  HDMachine,
  MachineAssignment,
  UserAccount,
  AppSettings,
  SpecialTask,
  SyncStatus,
} from '../types';
import { exportMonthToExcel } from '../utils/excelExport';
import { WhatsAppShareModal } from './WhatsAppShareModal';
import { NurseReminderModal } from './NurseReminderModal';
import { UnitSettingsModal } from './UnitSettingsModal';

interface HeaderUtilityBarProps {
  schedules: ShiftSchedule[];
  employees: UserAccount[];
  machines: HDMachine[];
  machineAssignments: MachineAssignment[];
  specialTasks?: SpecialTask[];
  settings: AppSettings;
  operationalDate?: string;
  onDateChange?: (date: string) => void;
  onUpdateSettings?: (settings: AppSettings) => void;
  pinProtected?: boolean;
  syncStatus?: SyncStatus;
  onRefreshData?: () => void;
}

export const HeaderUtilityBar: React.FC<HeaderUtilityBarProps> = ({
  schedules,
  employees,
  machines,
  machineAssignments,
  specialTasks = [],
  settings,
  operationalDate,
  onDateChange,
  onUpdateSettings,
  pinProtected = false,
  syncStatus = 'connected',
  onRefreshData,
}) => {
  const defaultMonth = operationalDate
    ? operationalDate.substring(0, 7)
    : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [showWhatsAppMenu, setShowWhatsAppMenu] = useState<boolean>(false);
  const [showHeadNurseModal, setShowHeadNurseModal] = useState<boolean>(false);
  const [showNurseReminderModal, setShowNurseReminderModal] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [selectedWhatsAppDate, setSelectedWhatsAppDate] = useState<string>(
    operationalDate ||
      `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
  );

  // Sync header month & WhatsApp modal date whenever operationalDate changes from any view
  useEffect(() => {
    if (operationalDate && operationalDate.length >= 7) {
      const monthFromOp = operationalDate.substring(0, 7);
      setSelectedMonth((prev) => (prev === monthFromOp ? prev : monthFromOp));
      setSelectedWhatsAppDate((prev) => (prev === operationalDate ? prev : operationalDate));
    }
  }, [operationalDate]);

  useEffect(() => {
    const handleMonthEvt = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail?.monthPrefix && detail.monthPrefix !== selectedMonth) {
        setSelectedMonth(detail.monthPrefix);
      }
    };
    window.addEventListener('hd_month_changed', handleMonthEvt);
    return () => window.removeEventListener('hd_month_changed', handleMonthEvt);
  }, [selectedMonth]);

  const changeSelectedMonth = (newMonth: string) => {
    if (!newMonth || !/^\d{4}-\d{2}$/.test(newMonth)) return;
    setSelectedMonth(newMonth);
    window.dispatchEvent(new CustomEvent('hd_month_changed', { detail: { monthPrefix: newMonth } }));
    if (onDateChange && (!operationalDate || !operationalDate.startsWith(newMonth))) {
      const now = new Date();
      const todayMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const todayDate = `${todayMonth}-${String(now.getDate()).padStart(2, '0')}`;
      onDateChange(newMonth === todayMonth ? todayDate : `${newMonth}-01`);
    }
  };

  const handlePrevMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    changeSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    changeSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    const todayMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const todayDate = `${todayMonth}-${String(now.getDate()).padStart(2, '0')}`;
    setSelectedMonth(todayMonth);
    window.dispatchEvent(new CustomEvent('hd_month_changed', { detail: { monthPrefix: todayMonth } }));
    if (onDateChange) {
      onDateChange(todayDate);
    }
  };

  const displayMonthName = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    if (!y || !m) return selectedMonth;
    return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
    });
  }, [selectedMonth]);

  const displayShortMonthName = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    if (!y || !m) return selectedMonth;
    return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
      month: 'short',
      year: 'numeric',
    });
  }, [selectedMonth]);

  const currentMonthSchedulesCount = useMemo(
    () => schedules.filter((s) => s.date && s.date.startsWith(selectedMonth)).length,
    [schedules, selectedMonth]
  );

  const handleExportExcel = () => {
    exportMonthToExcel(
      selectedMonth,
      schedules,
      employees,
      machines,
      machineAssignments,
      settings.hospitalName
    );
  };

  return (
    <div className="w-full bg-slate-950/90 text-white border-b border-slate-800/80 backdrop-blur-md px-3 sm:px-6 lg:px-8 py-1.5 sm:py-2 transition-all">
      <div className="max-w-[1680px] mx-auto flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Month Selector */}
        <div className="flex items-center space-x-2 sm:space-x-3 min-w-0">
          <div className="flex items-center space-x-0.5 sm:space-x-1 bg-slate-900/95 border border-slate-700/80 p-0.5 sm:p-1 rounded-xl shrink-0 h-9 shadow-inner">
            <button
              onClick={handlePrevMonth}
              className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Pindah ke Bulan Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="relative flex items-center space-x-1.5 px-1.5 sm:px-2">
              <Calendar className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span className="sm:hidden text-xs font-bold text-slate-100 tracking-wide select-none whitespace-nowrap">
                {displayShortMonthName}
              </span>
              <span className="hidden sm:inline text-[13px] font-bold text-slate-100 tracking-wide select-none whitespace-nowrap">
                {displayMonthName}
              </span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => changeSelectedMonth(e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                title="Pilih bulan jadwal dari kalender"
              />
            </div>

            <button
              onClick={handleNextMonth}
              className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Pindah ke Bulan Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              onClick={handleCurrentMonth}
              className="px-2 py-0.5 text-[11px] font-bold bg-teal-950 hover:bg-teal-900 text-teal-300 rounded-lg border border-teal-800/60 transition-colors cursor-pointer ml-1 hidden sm:inline"
              title="Lompat ke Bulan Ini"
            >
              Hari Ini
            </button>
          </div>

          <div className="hidden md:flex items-center space-x-1.5 text-xs text-slate-400 font-medium">
            <span>·</span>
            <span className="text-teal-300 font-semibold">{currentMonthSchedulesCount}</span>
            <span>jadwal shift dinas</span>
          </div>
        </div>

        {/* Right: Supabase Status, Refresh, WhatsApp & Excel Export */}
        <div className="flex items-center space-x-1.5 sm:space-x-3 ml-auto shrink-0">
          <div className="hidden lg:flex items-center space-x-1.5 text-xs font-medium">
            {syncStatus === 'connected' ? (
              <span className="flex items-center space-x-1.5 text-emerald-400">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-2xs"></span>
                <span>Supabase Cloud Aktif</span>
              </span>
            ) : syncStatus === 'connecting' || syncStatus === 'syncing' ? (
              <span className="flex items-center space-x-1.5 text-amber-400">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                <span>{syncStatus === 'syncing' ? 'Menyimpan...' : 'Memuat Supabase...'}</span>
              </span>
            ) : (
              <span className="flex items-center space-x-1.5 text-rose-400">
                <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                <span>Koneksi Supabase Terputus</span>
              </span>
            )}
          </div>

          {onRefreshData && (
            <button
              onClick={onRefreshData}
              className="h-9 min-w-[36px] px-2 sm:px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer"
              title="Muat ulang data terbaru dari Supabase"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'connecting' ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Muat Ulang</span>
            </button>
          )}

          {onUpdateSettings && (
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="h-9 min-w-[36px] px-2 sm:px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer"
              title="Pengaturan Unit & Keamanan"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Pengaturan</span>
            </button>
          )}

          <button
            onClick={handleExportExcel}
            className="h-9 min-w-[36px] px-2 sm:px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-teal-300 hover:text-teal-200 text-xs font-semibold flex items-center justify-center space-x-1.5 transition cursor-pointer"
            title="Ekspor jadwal bulan ini ke Excel (.xlsx)"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Ekspor Excel</span>
          </button>

          {/* Unified WhatsApp Menu */}
          <div className="relative">
            <button
              id="btn-header-whatsapp-menu"
              onClick={() => setShowWhatsAppMenu(!showWhatsAppMenu)}
              className={`h-9 px-2.5 sm:px-3.5 rounded-xl font-semibold text-xs sm:text-[13px] shadow-xs flex items-center space-x-1.5 sm:space-x-2 transition-all active:scale-95 cursor-pointer border shrink-0 ${
                showWhatsAppMenu
                  ? 'bg-emerald-600 text-white border-emerald-400 shadow-md ring-2 ring-emerald-500/20'
                  : 'bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-200 border-emerald-700/60 hover:border-emerald-500'
              }`}
              title="Kirim Pesan & Ringkasan WhatsApp"
            >
              <MessageCircle className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="sm:hidden tracking-wide">WA</span>
              <span className="hidden sm:inline tracking-wide">WhatsApp</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-emerald-300 transition-transform duration-150 shrink-0 ${
                  showWhatsAppMenu ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showWhatsAppMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowWhatsAppMenu(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-sm bg-slate-900/98 border border-emerald-600/50 rounded-2xl shadow-2xl z-50 text-white py-2.5 backdrop-blur-xl">
                  <div className="px-3.5 py-1.5 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className="w-6 h-6 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center font-bold text-xs">
                        <MessageCircle className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                        Menu WhatsApp
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-400">Unit Hemodialisa</span>
                  </div>

                  <div className="px-2 py-2 space-y-1">
                    <button
                      onClick={() => {
                        setShowWhatsAppMenu(false);
                        setShowHeadNurseModal(true);
                      }}
                      className="w-full px-3 py-2.5 text-left rounded-xl hover:bg-slate-800 flex items-start gap-3 transition cursor-pointer group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-emerald-950 border border-emerald-600/50 flex items-center justify-center shrink-0 group-hover:border-emerald-400 group-hover:bg-emerald-900 transition mt-0.5">
                        <Users className="w-4 h-4 text-emerald-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-200 group-hover:text-emerald-300">
                          Kirim Ringkasan Jadwal ke WhatsApp Kepala Ruang
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                          Rekap resmi jadwal dinas, daftar dokter jaga &amp; alokasi mesin perawat harian ke Karu.
                        </div>
                      </div>
                    </button>

                    <button
                      onClick={() => {
                        setShowWhatsAppMenu(false);
                        setShowNurseReminderModal(true);
                      }}
                      className="w-full px-3 py-2.5 text-left rounded-xl hover:bg-slate-800 flex items-start gap-3 transition cursor-pointer group"
                    >
                      <div className="w-9 h-9 rounded-xl bg-teal-950 border border-teal-600/50 flex items-center justify-center shrink-0 group-hover:border-teal-400 group-hover:bg-teal-900 transition mt-0.5">
                        <Stethoscope className="w-4 h-4 text-teal-300" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-200 group-hover:text-teal-300">
                          Kirim Pengingat Jadwal via WhatsApp
                        </div>
                        <div className="text-[11px] text-teal-400 font-semibold mt-0.5">
                          (Untuk masing-masing perawat)
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                          Pilih staf perawat untuk mengirimkan pesan WhatsApp personalisasi shif &amp; alokasi mesin HD.
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showHeadNurseModal && (
        <WhatsAppShareModal
          isOpen={showHeadNurseModal}
          onClose={() => setShowHeadNurseModal(false)}
          selectedDate={selectedWhatsAppDate}
          onDateChange={setSelectedWhatsAppDate}
          employees={employees}
          schedules={schedules}
          machines={machines}
          machineAssignments={machineAssignments}
          specialTasks={specialTasks}
          settings={settings}
        />
      )}

      {showNurseReminderModal && (
        <NurseReminderModal
          isOpen={showNurseReminderModal}
          onClose={() => setShowNurseReminderModal(false)}
          selectedDate={selectedWhatsAppDate}
          onDateChange={setSelectedWhatsAppDate}
          employees={employees}
          schedules={schedules}
          machines={machines}
          machineAssignments={machineAssignments}
          specialTasks={specialTasks}
        />
      )}

      {onUpdateSettings && (
        <UnitSettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
          settings={settings}
          onSaveSettings={onUpdateSettings}
          pinProtected={pinProtected}
        />
      )}
    </div>
  );
};
