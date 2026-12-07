import React, { useState } from 'react';
import { 
  UserAccount, 
  ShiftSchedule, 
  HDMachine, 
  MachineAssignment, 
  SpecialTask,
  SPECIAL_TASK_DEFINITIONS,
  ShiftType,
  AppSettings
} from '../types';
import { 
  getEffectiveShiftForEmployee, 
  getMachineSortOrder, 
  getNurseNickname,
  getDoctorNickname,
  sortNursesByShiftScheduleOrder,
  sortNursesByMachineAllocationOrder,
  getTodayDateString,
  getDoctorsForDateAndShift,
  assignDoctorToShift,
  getActiveDoctors,
  getDoctorScheduleForDate
} from '../utils/scheduler';
import { isInvalidNurseAccount } from '../utils/bedValidation';
import { EmployeeWhatsAppModal } from './EmployeeWhatsAppModal';
import { 
  Calendar, 
  Layers,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Activity,
  AlertTriangle,
  ArrowRight,
  Stethoscope,
  Phone,
  Clock,
  UserCheck,
  Palmtree
} from 'lucide-react';

interface DashboardViewProps {
  currentUser: UserAccount;
  employees: UserAccount[];
  schedules: ShiftSchedule[];
  machines: HDMachine[];
  machineAssignments: MachineAssignment[];
  specialTasks: SpecialTask[];
  activeDate?: string;
  onDateChange?: (date: string) => void;
  onNavigate: (tab: 'jadwal' | 'mesin' | 'tugas' | 'karyawan') => void;
  onUpdateTaskStatus: (taskId: string, status: 'pending' | 'in_progress' | 'completed') => void;
  onUpdateSchedule?: (updatedSchedules: ShiftSchedule[]) => void;
  onUpdateEmployees?: (updatedEmployees: UserAccount[]) => void;
  settings?: AppSettings;
  onUpdateSettings?: (s: AppSettings) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  employees,
  schedules,
  machines,
  machineAssignments,
  specialTasks,
  activeDate,
  onDateChange,
  onNavigate,
  onUpdateSchedule,
  onUpdateEmployees,
  settings,
  onUpdateSettings,
}) => {
  // Operational Date Selector (defaults to today's active date)
  const [selectedDate, setSelectedDate] = useState<string>(() => activeDate || getTodayDateString());
  const [selectedEmployeeForWA, setSelectedEmployeeForWA] = useState<UserAccount | null>(null);
  const [selectedShiftForWA, setSelectedShiftForWA] = useState<ShiftType | undefined>(undefined);

  React.useEffect(() => {
    if (activeDate && activeDate !== selectedDate) {
      setSelectedDate(activeDate);
    }
  }, [activeDate]);

  const updateDate = (newDate: string) => {
    setSelectedDate(newDate);
    onDateChange?.(newDate);
  };

  // Date manipulation helpers
  const handlePrevDate = () => {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() - 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    updateDate(`${yyyy}-${mm}-${dd}`);
  };

  const handleNextDate = () => {
    const d = new Date(selectedDate + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    updateDate(`${yyyy}-${mm}-${dd}`);
  };

  const dateObj = new Date(selectedDate + 'T00:00:00');
  const isSunday = dateObj.getDay() === 0;
  const formattedDateLong = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dateObj);

  // Active perawat, PJ Shift, and kepala ruang
  const activeNurses = employees.filter(
    (e) => (e.role === 'perawat' || e.role === 'pj_shift') && e.status === 'aktif'
  );
  const kepalaRuang = employees.find((e) => e.role === 'kepala_ruangan' && e.status === 'aktif');

  // Active doctors & on-duty doctor calculations for the selected date
  const activeDoctors = React.useMemo(() => getActiveDoctors(employees), [employees]);

  // Single source of truth for doctor duty on selected date (guaranteed 100% synchronized with Jadwal Shift)
  const {
    doctorPagi: resolvedDoctorPagi,
    doctorSiang: resolvedDoctorSiang,
  } = getDoctorsForDateAndShift(selectedDate, activeDoctors, schedules);

  // Doctors on duty for Pagi & Siang
  const pagiDoctors = React.useMemo(() => {
    return activeDoctors.filter((doc) => {
      const sch = getDoctorScheduleForDate(selectedDate, doc, schedules);
      if (!sch) return false;
      const raw = String(sch.shift || '').trim().toLowerCase();
      return raw === 'pagi' || raw === 'p' || raw === 'pagi_siang' || (raw.includes('pagi') && raw.includes('siang'));
    });
  }, [activeDoctors, selectedDate, schedules]);

  const siangDoctors = React.useMemo(() => {
    return activeDoctors.filter((doc) => {
      const sch = getDoctorScheduleForDate(selectedDate, doc, schedules);
      if (!sch) return false;
      const raw = String(sch.shift || '').trim().toLowerCase();
      return raw === 'siang' || raw === 's' || raw === 'pagi_siang' || (raw.includes('pagi') && raw.includes('siang'));
    });
  }, [activeDoctors, selectedDate, schedules]);

  const doctorPagi = resolvedDoctorPagi || pagiDoctors[0] || undefined;
  const doctorSiang = resolvedDoctorSiang || siangDoctors[0] || undefined;

  const canManage =
    currentUser.role === 'admin' ||
    currentUser.role === 'kepala_ruangan' ||
    currentUser.role === 'pj_shift';

  const handleAssignDoctor = (shift: 'pagi' | 'siang', doctorId: string) => {
    if (!onUpdateSchedule) return;
    const newSchedules = assignDoctorToShift(schedules, selectedDate, shift, doctorId, activeDoctors);
    onUpdateSchedule(newSchedules);
  };

  // Cek apakah Kepala Ruang memiliki alokasi mesin aktif pada Shif Pagi
  const karuHasPagiMachines = kepalaRuang ? machineAssignments.some(
    (a) => a.date === selectedDate && a.shift === 'pagi' && a.nurseId === kepalaRuang.id && !a.isOff
  ) : false;

  // Staf klinis per shif (Perawat, PJ Shift, dan Karu jika memegang alokasi mesin)
  const clinicalStaff = employees.filter(
    (e) => (e.role === 'perawat' || e.role === 'pj_shift' || e.role === 'kepala_ruangan') && e.status === 'aktif' && !isInvalidNurseAccount(e)
  );

  const rawPagiNurses = clinicalStaff.filter((n) => {
    const eff = getEffectiveShiftForEmployee(n, selectedDate, schedules, employees);
    if (eff === 'pagi') {
      if (n.role === 'kepala_ruangan') {
        return karuHasPagiMachines;
      }
      return true;
    }
    return machineAssignments.some(
      (a) => a.date === selectedDate && a.shift === 'pagi' && a.nurseId === n.id && !a.isOff
    );
  });

  const rawSiangNurses = clinicalStaff.filter((n) => {
    const eff = getEffectiveShiftForEmployee(n, selectedDate, schedules, employees);
    if (eff === 'siang') {
      if (n.role === 'kepala_ruangan') {
        return machineAssignments.some(
          (a) => a.date === selectedDate && a.shift === 'siang' && a.nurseId === n.id && !a.isOff
        );
      }
      return true;
    }
    return machineAssignments.some(
      (a) => a.date === selectedDate && a.shift === 'siang' && a.nurseId === n.id && !a.isOff
    );
  });

  // Urutan BUKAN berdasarkan hierarki perawat tapi BERDASARKAN URUTAN ALOKASI MESIN:
  const pagiNurses = sortNursesByMachineAllocationOrder(
    rawPagiNurses,
    machineAssignments,
    machines,
    selectedDate,
    'pagi'
  );
  const siangNurses = sortNursesByMachineAllocationOrder(
    rawSiangNurses,
    machineAssignments,
    machines,
    selectedDate,
    'siang'
  );

  // Perawat / Staf yang libur/off pada tanggal yang dipilih
  const offNurses = clinicalStaff.filter((n) => {
    if (isSunday) return true;
    const isWorkingPagi = rawPagiNurses.some((p) => p.id === n.id);
    const isWorkingSiang = rawSiangNurses.some((s) => s.id === n.id);
    if (isWorkingPagi || isWorkingSiang) return false;
    const eff = getEffectiveShiftForEmployee(n, selectedDate, schedules, employees);
    return eff === 'libur' || eff === 'cuti' || eff === 'izin' || eff === 'sakit' || !eff;
  });

  // Machine calculations per shift:
  // Status mesin aktif pada dashboard HD mengikuti mesin yang aktif pada pembagian mesin (terplot ke perawat & tidak berstatus OFF)
  const totalRegisteredMachines = machines.length;

  // Shift Pagi machines (aktif dari pembagian mesin)
  const activeAssignmentsPagi = machineAssignments.filter(
    (a) => a.date === selectedDate && a.shift === 'pagi' && !a.isOff && Boolean(a.nurseId)
  );
  const activeMachineIdsPagi = new Set(activeAssignmentsPagi.map((a) => a.machineId));
  const activeCountPagi = activeMachineIdsPagi.size;
  const offCountPagi = totalRegisteredMachines - activeCountPagi;

  // Shift Siang machines (aktif dari pembagian mesin)
  const activeAssignmentsSiang = machineAssignments.filter(
    (a) => a.date === selectedDate && a.shift === 'siang' && !a.isOff && Boolean(a.nurseId)
  );
  const activeMachineIdsSiang = new Set(activeAssignmentsSiang.map((a) => a.machineId));
  const activeCountSiang = activeMachineIdsSiang.size;
  const offCountSiang = totalRegisteredMachines - activeCountSiang;

  // Helper to render special tasks for a specific nurse on a shift
  const renderSpecialTasks = (nurseId: string, shift: 'pagi' | 'siang') => {
    const tasks = specialTasks.filter(
      (t) => t.assignedToId === nurseId && t.date === selectedDate && t.shift === shift
    );

    if (tasks.length === 0) {
      return (
        <span className="text-slate-400 text-xs italic">
          Pelaksana HD
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-1.5 items-center">
        {tasks.map((task) => {
          const def = SPECIAL_TASK_DEFINITIONS[task.category];
          if (!def) {
            return (
              <span
                key={task.id}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200"
              >
                {task.title}
              </span>
            );
          }
          return (
            <span
              key={task.id}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${def.badgeBg} text-white shadow-2xs inline-flex items-center space-x-1`}
              title={`${def.name}: ${def.description}`}
            >
              <span>{def.shortCode}</span>
              <span>•</span>
              <span>{def.name}</span>
            </span>
          );
        })}
      </div>
    );
  };

  // Helper to render machine assignments for a specific nurse on a shift
  const renderMachineAllocation = (nurseId: string, shift: 'pagi' | 'siang') => {
    const assignments = machineAssignments
      .filter((a) => a.date === selectedDate && a.shift === shift && a.nurseId === nurseId && !a.isOff)
      .sort((a, b) => {
        const machA = machines.find((m) => m.id === a.machineId);
        const machB = machines.find((m) => m.id === b.machineId);
        return getMachineSortOrder(machA?.code || '') - getMachineSortOrder(machB?.code || '');
      });

    if (assignments.length === 0) {
      return (
        <span className="text-slate-400 text-xs italic">
          Belum diplot
        </span>
      );
    }

    return (
      <div className="flex flex-wrap gap-1.5 items-center">
        {assignments.map((asgn) => {
          const mach = machines.find((m) => m.id === asgn.machineId);
          const isIso = mach?.zone.toLowerCase().includes('isolasi');
          return (
            <span
              key={asgn.id}
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border inline-flex items-center space-x-1 ${
                isIso
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-teal-50 text-teal-800 border-teal-200'
              }`}
              title={mach ? `${mach.code} (${mach.zone}) - Model: ${mach.model}` : asgn.machineId}
            >
              <span>{mach ? mach.code : asgn.machineId}</span>
              {isIso && <span className="text-[10px] text-rose-600 font-extrabold">(Iso)</span>}
              {asgn.patientName && (
                <span className="text-[10px] text-slate-500 font-normal">
                  ({asgn.patientName})
                </span>
              )}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Banner with Operational Status */}
      <div className="bg-slate-900 rounded-2xl p-3.5 sm:p-6 text-white shadow-md border border-slate-800 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-4">
          <div>
            <div className="flex items-center space-x-2 text-teal-400 text-[10px] sm:text-xs font-bold uppercase tracking-wider mb-1">
              <span className="flex h-2 w-2 relative shrink-0">
                <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-400"></span>
              </span>
              <span className="truncate">Unit Hemodialisa · {formattedDateLong}</span>
            </div>
            <h2 className="text-base sm:text-2xl font-extrabold tracking-tight">
              Selamat Bertugas, {currentUser.name}
            </h2>
            <p className="hidden sm:block text-slate-300 text-xs sm:text-sm mt-1 max-w-2xl leading-relaxed">
              Pantau daftar perawat dinas per shif, dokter jaga HD, rangkuman tugas khusus, alokasi pasien, dan ketersediaan mesin HD aktif secara real-time.
            </p>
          </div>
        </div>
      </div>

      {/* Operational Date Selector & Quick Shift Metrics Strip */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4">
        {/* Date Selector */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 w-full lg:w-auto">
          <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto">
            <div className="flex items-center space-x-1 sm:space-x-1.5 bg-slate-100 px-1.5 rounded-xl border border-slate-200 h-9.5 flex-1 sm:flex-initial justify-between sm:justify-start">
              <button
                onClick={handlePrevDate}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 transition cursor-pointer flex items-center justify-center shrink-0"
                title="Hari Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center space-x-1 px-1">
                <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 shrink-0" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => updateDate(e.target.value)}
                  className="px-1 py-1 text-xs font-bold text-slate-800 bg-transparent focus:outline-hidden cursor-pointer"
                />
              </div>
              <button
                onClick={handleNextDate}
                className="p-1.5 hover:bg-white rounded-lg text-slate-600 transition cursor-pointer flex items-center justify-center shrink-0"
                title="Hari Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={() => {
                updateDate(getTodayDateString());
              }}
              className="px-3 h-9.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer flex items-center justify-center shrink-0"
            >
              Hari Ini
            </button>
          </div>

          <div className="flex flex-col sm:ml-1">
            <span className="hidden sm:inline text-sm font-bold text-slate-900">{formattedDateLong}</span>
            {isSunday ? (
              <span className="text-[11px] font-bold text-rose-600 flex items-center space-x-1">
                <AlertTriangle className="w-3 h-3 text-rose-500 shrink-0" />
                <span>Hari Minggu - Libur Rutin Seluruh Staf HD</span>
              </span>
            ) : (
              <span className="hidden sm:inline text-[11px] text-slate-500 font-medium">
                Operasional Unit Hemodialisa (Shif Pagi &amp; Siang)
              </span>
            )}
          </div>
        </div>

        {/* Machine Status Summary Strip */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
          {/* Shift Pagi Active Counter */}
          <div className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center space-x-2 sm:space-x-2.5 text-xs shadow-2xs">
            <div className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0">
              <Sun className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <span className="text-[9px] sm:text-[10px] text-emerald-800 font-bold uppercase tracking-wider block truncate">
                Mesin Pagi
              </span>
              <span className="font-black text-emerald-950 text-xs sm:text-sm">
                {activeCountPagi} <span className="text-[10px] sm:text-xs font-medium text-emerald-700">/ {totalRegisteredMachines}</span>
              </span>
            </div>
          </div>

          {/* Shift Siang Active Counter */}
          <div className="px-2.5 sm:px-3.5 py-2 rounded-xl bg-pink-50/70 border border-pink-200 flex items-center space-x-2 sm:space-x-2.5 text-xs shadow-2xs">
            <div className="p-1.5 rounded-lg bg-pink-600 text-white shrink-0">
              <Moon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <span className="text-[9px] sm:text-[10px] text-pink-800 font-bold uppercase tracking-wider block truncate">
                Mesin Siang
              </span>
              <span className="font-black text-pink-950 text-xs sm:text-sm">
                {activeCountSiang} <span className="text-[10px] sm:text-xs font-medium text-pink-700">/ {totalRegisteredMachines}</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* DOKTER JAGA HEMODIALISA (1 DOKTER PER SHIF - MUDAH DIINPUT & DIGANTI) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Header Card Dokter Jaga */}
        <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-sky-800 p-3 sm:p-4 text-white flex items-center justify-between gap-2.5">
          <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
            <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 text-white backdrop-blur-xs shrink-0">
              <Stethoscope className="w-4 h-4 sm:w-5 sm:h-5 text-sky-200" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">Dokter Jaga HD</h3>
                <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-md bg-white/20 font-bold text-sky-100">
                  1 Dokter / Shif
                </span>
                <span className="hidden md:inline-block text-xs px-2 py-0.5 rounded-md bg-sky-950/40 font-semibold text-sky-200">
                  {isSunday ? 'Hari Minggu' : formattedDateLong}
                </span>
              </div>
              <p className="hidden sm:block text-xs text-sky-100/90 mt-0.5">
                {isSunday
                  ? 'Unit Hemodialisa Tutup Rutin Hari Minggu'
                  : 'Dapat ditugaskan 1 dokter per shif, atau 1 dokter melaksanakan 2 shif (Pagi & Siang) sekaligus.'}
              </p>
            </div>
          </div>

          <div className="flex items-center shrink-0">
            <button
              onClick={() => onNavigate('jadwal')}
              className="px-2.5 sm:px-3 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer backdrop-blur-xs min-h-[34px]"
              title="Buka Manajemen Jadwal Dokter & Perawat"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-200 shrink-0" />
              <span className="sm:hidden">Jadwal</span>
              <span className="hidden sm:inline">Kelola di Jadwal</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* Konten Dokter Jaga per Shif */}
        <div className="p-3 sm:p-4">
          {isSunday ? (
            <div className="py-6 px-4 text-center rounded-xl bg-amber-50/70 border border-amber-200">
              <div className="flex flex-col items-center justify-center space-y-1">
                <AlertTriangle className="w-6 h-6 text-amber-600 mb-1" />
                <span className="font-bold text-slate-800 text-sm">Unit Hemodialisa Tutup Rutin Hari Minggu</span>
                <span className="text-xs text-slate-500">
                  Pelayanan hemodialisa rutin libur pada hari Minggu dan seluruh dokter lepas dinas.
                </span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {doctorPagi && doctorSiang && doctorPagi.id === doctorSiang.id && (
                <div className="md:col-span-2 p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-xs text-indigo-900 shadow-2xs">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white font-extrabold text-[10px]">
                      2 SHIF SEKALIGUS
                    </span>
                    <span className="font-bold">
                      {doctorPagi.name} bertugas 2 shif penuh hari ini (Shif Pagi dan Siang).
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-indigo-700">07:00 - 20:30 WIB</span>
                </div>
              )}
              {/* Shif Pagi (07:00 - 14:00) */}
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col justify-between space-y-3 transition hover:border-emerald-300">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-emerald-200/70">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                        <Sun className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-extrabold text-emerald-950 uppercase tracking-wide">
                          Dokter Jaga Shif Pagi
                        </h4>
                        <span className="text-[11px] text-emerald-700 font-medium">07:00 - 14:00 WIB</span>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold border border-emerald-300">
                      1 Dokter
                    </span>
                  </div>

                  {/* Info Dokter Pagi */}
                  <div className="mt-3 flex items-start space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs">
                      dr
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight">
                        {doctorPagi ? doctorPagi.name : (
                          <span className="text-slate-400 italic">Belum ditentukan</span>
                        )}
                      </div>
                      <div className="text-xs text-emerald-800 font-semibold mt-0.5">
                        {doctorPagi?.specialization || 'Dokter Penanggung Jawab Pelayanan HD (DPJP)'}
                      </div>
                      {doctorPagi && (
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          {doctorPagi.nip && (
                            <span className="text-[10px] text-slate-500 font-mono">
                              NIP: {doctorPagi.nip}
                            </span>
                          )}
                          {doctorPagi.phone && (
                            <span className="inline-flex items-center space-x-1 text-[11px] text-emerald-800 font-mono font-medium">
                              <Phone className="w-3 h-3 text-emerald-600" />
                              <span>{doctorPagi.phone}</span>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeForWA(doctorPagi);
                              setSelectedShiftForWA('pagi');
                            }}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs transition cursor-pointer"
                            title={`Kirim WA Jadwal Dokter ${doctorPagi.name}`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Kirim WA Jadwal</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Dropdown Selector for Morning Doctor */}
                {canManage && (
                  <div className="pt-2 border-t border-emerald-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600 shrink-0">
                      Ubah Dokter Pagi:
                    </label>
                    <select
                      value={doctorPagi?.id || ''}
                      onChange={(e) => handleAssignDoctor('pagi', e.target.value)}
                      className="w-full sm:w-auto flex-1 max-w-xs text-xs font-bold px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="">-- Kosongkan / Lepas Jaga --</option>
                      {activeDoctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.name} ({getDoctorNickname(doc)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Shif Siang (13:00 - 20:00) */}
              <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 flex flex-col justify-between space-y-3 transition hover:border-sky-300">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-sky-200/70">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs">
                        <Moon className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-extrabold text-sky-950 uppercase tracking-wide">
                          Dokter Jaga Shif Siang
                        </h4>
                        <span className="text-[11px] text-sky-700 font-medium">13:00 - 20:00 WIB</span>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold border border-sky-300">
                      1 Dokter
                    </span>
                  </div>

                  {/* Info Dokter Siang */}
                  <div className="mt-3 flex items-start space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-600 text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs">
                      dr
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-extrabold text-slate-900 text-sm sm:text-base leading-tight">
                        {doctorSiang ? doctorSiang.name : (
                          <span className="text-slate-400 italic">Belum ditentukan</span>
                        )}
                      </div>
                      <div className="text-xs text-sky-800 font-semibold mt-0.5">
                        {doctorSiang?.specialization || 'Dokter Jaga Hemodialisa (Siang)'}
                      </div>
                      {doctorSiang && (
                        <div className="flex items-center gap-2 mt-2 flex-wrap">
                          {doctorSiang.nip && (
                            <span className="text-[10px] text-slate-500 font-mono">
                              NIP: {doctorSiang.nip}
                            </span>
                          )}
                          {doctorSiang.phone && (
                            <span className="inline-flex items-center space-x-1 text-[11px] text-sky-800 font-mono font-medium">
                              <Phone className="w-3 h-3 text-sky-600" />
                              <span>{doctorSiang.phone}</span>
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployeeForWA(doctorSiang);
                              setSelectedShiftForWA('siang');
                            }}
                            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] shadow-xs transition cursor-pointer"
                            title={`Kirim WA Jadwal Dokter ${doctorSiang.name}`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Kirim WA Jadwal</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Quick Dropdown Selector for Afternoon Doctor */}
                {canManage && (
                  <div className="pt-2 border-t border-sky-200/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-slate-600 shrink-0">
                      Ubah Dokter Siang:
                    </label>
                    <select
                      value={doctorSiang?.id || ''}
                      onChange={(e) => handleAssignDoctor('siang', e.target.value)}
                      className="w-full sm:w-auto flex-1 max-w-xs text-xs font-bold px-2.5 py-1.5 rounded-lg border border-sky-300 bg-white text-slate-800 shadow-2xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="">-- Kosongkan / Lepas Jaga --</option>
                      {activeDoctors.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.name} ({getDoctorNickname(doc)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SEPARATE TABLES (KIRI & KANAN) FOR SHIFT PAGI & SHIFT SIANG */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* KOLOM KIRI: SHIFT PAGI */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          {/* Header Card Shift Pagi */}
          <div className="bg-gradient-to-r from-emerald-700 to-teal-800 p-3.5 sm:p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center space-x-2.5 sm:space-x-3">
              <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 text-white backdrop-blur-xs shrink-0">
                <Sun className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <h3 className="font-extrabold text-sm sm:text-base tracking-tight">Shif Pagi</h3>
                  <span className="text-[11px] sm:text-xs px-2 py-0.5 rounded-md bg-white/20 font-semibold text-emerald-100">
                    07:00 - 14:00
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-emerald-100/90 mt-0.5 truncate">
                  Dokter: <span className="font-bold text-white">{pagiDoctors.length > 0 ? pagiDoctors.map((d) => getDoctorNickname(d)).join(', ') : (doctorPagi ? getDoctorNickname(doctorPagi) : '-')}</span> · {pagiNurses.length + (kepalaRuang && !isSunday && !karuHasPagiMachines ? 1 : 0)} Perawat
                </p>
              </div>
            </div>

            {/* Badge Kesiapan Mesin Shif Pagi */}
            <div className="bg-emerald-950/40 border border-emerald-400/30 px-2.5 sm:px-3 py-1.5 rounded-xl flex items-center justify-between sm:justify-start space-x-2">
              <div className="flex items-center space-x-1.5">
                <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 shrink-0" />
                <span className="sm:hidden text-[10px] font-bold text-emerald-200 uppercase">Mesin Aktif</span>
              </div>
              <div className="text-right sm:text-left">
                <div className="hidden sm:block text-[10px] font-bold text-emerald-300 uppercase tracking-wider">
                  Mesin Aktif Shif Pagi
                </div>
                <div className="text-xs font-extrabold text-white">
                  {activeCountPagi} Aktif {offCountPagi > 0 && <span className="text-[11px] text-emerald-300 font-normal">({offCountPagi} OFF)</span>}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Stacked List & Desktop Table of Shift Pagi Nurses */}
          <div className="p-3 sm:p-4 flex-1 flex flex-col">
            {/* Mobile Compact List (< sm) - Zero Horizontal Scroll */}
            <div className="sm:hidden rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {kepalaRuang && !isSunday && !karuHasPagiMachines && (
                <div className="p-3 bg-teal-50/40 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-teal-950 text-sm flex items-center gap-1.5">
                        <span className="text-teal-700 text-xs">★</span>
                        <span>{getNurseNickname(kepalaRuang)}</span>
                      </div>
                      <span className="text-[11px] text-slate-500">Supervisi Operasional HD</span>
                    </div>
                    <div className="shrink-0">{renderMachineAllocation(kepalaRuang.id, 'pagi')}</div>
                  </div>
                  <div>{renderSpecialTasks(kepalaRuang.id, 'pagi')}</div>
                </div>
              )}

              {pagiNurses.length > 0 ? (
                pagiNurses.map((nurse, idx) => (
                  <div key={nurse.id} className="p-3 bg-white space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-slate-400 w-4 shrink-0">{idx + 1}.</span>
                        <span className="font-bold text-slate-900 text-sm truncate" title={nurse.name}>
                          {getNurseNickname(nurse)}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">{renderMachineAllocation(nurse.id, 'pagi')}</div>
                    </div>
                    <div className="pl-6">{renderSpecialTasks(nurse.id, 'pagi')}</div>
                  </div>
                ))
              ) : (
                <div className="py-6 px-4 text-center text-slate-400">
                  <p className="text-xs font-semibold text-slate-600">
                    Tidak ada perawat pelaksana di Shif Pagi.
                  </p>
                  <button
                    onClick={() => onNavigate('jadwal')}
                    className="mt-2 text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Atur pada Matrik Jadwal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Desktop Table (sm+) */}
            <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 w-10 text-center">No</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Nama Perawat</th>
                    <th className="py-2.5 px-3 min-w-[150px]">Rangkuman Tugas Khusus</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Alokasi Mesin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {/* Kepala Ruang (Supervisi Shif Pagi - Ditampilkan tersendiri jika murni supervisi tanpa alokasi mesin) */}
                  {kepalaRuang && !isSunday && !karuHasPagiMachines && (
                    <tr className="bg-teal-50/40 hover:bg-teal-50/70 transition">
                      <td className="py-2.5 px-3 text-center text-teal-800 font-bold">
                        ★
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-teal-950 text-sm" title={kepalaRuang.name}>
                            {getNurseNickname(kepalaRuang)}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 block">Supervisi Unit HD</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col gap-1">
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-teal-800 text-white inline-block w-max">
                            Supervisi Operasional HD
                          </span>
                          {renderSpecialTasks(kepalaRuang.id, 'pagi')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        {renderMachineAllocation(kepalaRuang.id, 'pagi')}
                      </td>
                    </tr>
                  )}

                  {/* Regular Shift Pagi Nurses */}
                  {pagiNurses.length > 0 ? (
                    pagiNurses.map((nurse, idx) => (
                      <tr key={nurse.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-3 text-center text-slate-500 font-medium">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 text-sm" title={nurse.name}>
                              {getNurseNickname(nurse)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {renderSpecialTasks(nurse.id, 'pagi')}
                        </td>
                        <td className="py-2.5 px-3">
                          {renderMachineAllocation(nurse.id, 'pagi')}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        <p className="text-xs font-semibold text-slate-600">
                          Tidak ada perawat pelaksana yang bertugas di Shif Pagi.
                        </p>
                        <button
                          onClick={() => onNavigate('jadwal')}
                          className="mt-2 text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center space-x-1 cursor-pointer"
                        >
                          <span>Atur pada Matrik Jadwal</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Shift Pagi Footer Actions */}
            <div className="mt-3 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Total: <strong>{pagiNurses.length + (kepalaRuang && !isSunday && !karuHasPagiMachines ? 1 : 0)}</strong> Perawat</span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => onNavigate('tugas')}
                  className="text-teal-700 hover:text-teal-800 font-bold hover:underline cursor-pointer"
                >
                  Edit Tugas
                </button>
                <span>•</span>
                <button
                  onClick={() => onNavigate('mesin')}
                  className="text-teal-700 hover:text-teal-800 font-bold hover:underline cursor-pointer"
                >
                  Plotting Mesin
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* KOLOM KANAN: SHIFT SIANG */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          {/* Header Card Shift Siang */}
          <div className="bg-gradient-to-r from-pink-700 to-rose-800 p-3.5 sm:p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center space-x-2.5 sm:space-x-3">
              <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 text-white backdrop-blur-xs shrink-0">
                <Moon className="w-4 h-4 sm:w-5 sm:h-5 text-pink-200" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                  <h3 className="font-extrabold text-sm sm:text-base tracking-tight">Shif Siang</h3>
                  <span className="text-[11px] sm:text-xs px-2 py-0.5 rounded-md bg-white/20 font-semibold text-pink-100">
                    13:00 - 20:00
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-pink-100/90 mt-0.5 truncate">
                  Dokter: <span className="font-bold text-white">{siangDoctors.length > 0 ? siangDoctors.map((d) => getDoctorNickname(d)).join(', ') : (doctorSiang ? getDoctorNickname(doctorSiang) : '-')}</span> · {siangNurses.length} Perawat
                </p>
              </div>
            </div>

            {/* Badge Kesiapan Mesin Shif Siang */}
            <div className="bg-rose-950/40 border border-rose-400/30 px-2.5 sm:px-3 py-1.5 rounded-xl flex items-center justify-between sm:justify-start space-x-2">
              <div className="flex items-center space-x-1.5">
                <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-pink-300 shrink-0" />
                <span className="sm:hidden text-[10px] font-bold text-pink-200 uppercase">Mesin Aktif</span>
              </div>
              <div className="text-right sm:text-left">
                <div className="hidden sm:block text-[10px] font-bold text-pink-300 uppercase tracking-wider">
                  Mesin Aktif Shif Siang
                </div>
                <div className="text-xs font-extrabold text-white">
                  {activeCountSiang} Aktif {offCountSiang > 0 && <span className="text-[11px] text-pink-300 font-normal">({offCountSiang} OFF)</span>}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Stacked List & Desktop Table of Shift Siang Nurses */}
          <div className="p-3 sm:p-4 flex-1 flex flex-col">
            {/* Mobile Compact List (< sm) - Zero Horizontal Scroll */}
            <div className="sm:hidden rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
              {siangNurses.length > 0 ? (
                siangNurses.map((nurse, idx) => (
                  <div key={nurse.id} className="p-3 bg-white space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-bold text-slate-400 w-4 shrink-0">{idx + 1}.</span>
                        <span className="font-bold text-slate-900 text-sm truncate" title={nurse.name}>
                          {getNurseNickname(nurse)}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">{renderMachineAllocation(nurse.id, 'siang')}</div>
                    </div>
                    <div className="pl-6">{renderSpecialTasks(nurse.id, 'siang')}</div>
                  </div>
                ))
              ) : (
                <div className="py-6 px-4 text-center text-slate-400">
                  <p className="text-xs font-semibold text-slate-600">
                    Tidak ada perawat pelaksana di Shif Siang.
                  </p>
                  <button
                    onClick={() => onNavigate('jadwal')}
                    className="mt-2 text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Atur pada Matrik Jadwal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Desktop Table (sm+) */}
            <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 flex-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 w-10 text-center">No</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Nama Perawat</th>
                    <th className="py-2.5 px-3 min-w-[150px]">Rangkuman Tugas Khusus</th>
                    <th className="py-2.5 px-3 min-w-[130px]">Alokasi Mesin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {siangNurses.length > 0 ? (
                    siangNurses.map((nurse, idx) => (
                      <tr key={nurse.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-3 text-center text-slate-500 font-medium">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-900 text-sm block" title={nurse.name}>
                              {getNurseNickname(nurse)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {renderSpecialTasks(nurse.id, 'siang')}
                        </td>
                        <td className="py-2.5 px-3">
                          {renderMachineAllocation(nurse.id, 'siang')}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        <p className="text-xs font-semibold text-slate-600">
                          Tidak ada perawat pelaksana yang bertugas di Shif Siang.
                        </p>
                        <button
                          onClick={() => onNavigate('jadwal')}
                          className="mt-2 text-xs font-bold text-teal-700 hover:text-teal-800 inline-flex items-center space-x-1 cursor-pointer"
                        >
                          <span>Atur pada Matrik Jadwal</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Shift Siang Footer Actions */}
            <div className="mt-3 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Total: <strong>{siangNurses.length}</strong> Perawat</span>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => onNavigate('tugas')}
                  className="text-teal-700 hover:text-teal-800 font-bold hover:underline cursor-pointer"
                >
                  Edit Tugas
                </button>
                <span>•</span>
                <button
                  onClick={() => onNavigate('mesin')}
                  className="text-teal-700 hover:text-teal-800 font-bold hover:underline cursor-pointer"
                >
                  Plotting Mesin
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION PERAWAT / STAF LIBUR HARI INI */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="bg-gradient-to-r from-amber-700 via-amber-800 to-slate-800 p-3 sm:p-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center space-x-2.5 sm:space-x-3">
            <div className="p-2 sm:p-2.5 rounded-xl bg-white/15 text-white backdrop-blur-xs shrink-0">
              <Palmtree className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">
                  Staf Libur / Lepas Jaga ({offNurses.length})
                </h3>
                <span className="text-[10px] sm:text-[11px] px-2 py-0.5 rounded-md bg-white/20 font-bold text-amber-200">
                  {isSunday ? 'Libur Rutin Minggu' : 'Lepas Jaga'}
                </span>
              </div>
              <p className="hidden sm:block text-xs text-amber-100/90 mt-0.5">
                {isSunday 
                  ? 'Unit Hemodialisa tutup rutin setiap hari Minggu. Seluruh staf libur dinas rutin (Kecuali perawat on-call / CITO).' 
                  : 'Daftar perawat pelaksana yang sedang lepas dinas, libur, atau cuti pada tanggal ini.'}
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-block text-xs px-2.5 py-1 rounded-lg bg-amber-950/40 text-amber-200 font-semibold border border-amber-500/30 self-start sm:self-auto">
            {formattedDateLong}
          </span>
        </div>

        <div className="p-3 sm:p-4">
          {offNurses.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
              {offNurses.map((staff) => {
                const eff = getEffectiveShiftForEmployee(staff, selectedDate, schedules, employees);
                const tasks = specialTasks.filter((t) => t.date === selectedDate && (t.employeeId === staff.id || t.assignedToId === staff.id));
                const taskNames = tasks.map((t) => SPECIAL_TASK_DEFINITIONS[t.category]?.name || t.category);
                const isCito = tasks.some((t) => t.category === 'cito') || taskNames.some((t) => t.toLowerCase().includes('cito'));

                return (
                  <div 
                    key={staff.id} 
                    className={`p-3 rounded-xl border flex flex-col justify-between space-y-2 transition ${
                      isCito 
                        ? 'bg-rose-50/70 border-rose-300 hover:border-rose-400 shadow-2xs' 
                        : 'bg-slate-50/80 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-extrabold text-slate-900 text-sm">
                          {getNurseNickname(staff)}
                        </h4>
                        <span className="text-[10px] text-slate-500 font-semibold block">
                          {staff.role === 'kepala_ruangan' ? 'Kepala Ruangan' : staff.role === 'pj_shift' ? 'PJ Shif' : 'Perawat Pelaksana'}
                        </span>
                      </div>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        eff === 'cuti' 
                          ? 'bg-purple-100 text-purple-800 border border-purple-300' 
                          : 'bg-amber-100 text-amber-800 border border-amber-300'
                      }`}>
                        {eff === 'cuti' ? 'CUTI' : 'LIBUR'}
                      </span>
                    </div>

                    {/* Special task badge if any */}
                    {taskNames.length > 0 && (
                      <div className="flex items-center space-x-1 flex-wrap gap-1">
                        <span className="text-[10px] font-bold text-slate-600">Tugas:</span>
                        {taskNames.map((tn, i) => (
                          <span 
                            key={i} 
                            className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                              isCito 
                                ? 'bg-rose-600 text-white shadow-2xs animate-pulse' 
                                : 'bg-indigo-100 text-indigo-900 border border-indigo-200'
                            }`}
                          >
                            🏷️ {tn}
                          </span>
                        ))}
                      </div>
                    )}

                    {staff.phone && (
                      <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between">
                        <span className="text-[10px] text-slate-500 font-mono">
                          {staff.phone}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic text-center py-4">
              Seluruh staf aktif bertugas dinas pada tanggal ini.
            </p>
          )}
        </div>
      </div>

      {/* Personal Doctor WhatsApp Modal */}
      {selectedEmployeeForWA && (
        <EmployeeWhatsAppModal
          isOpen={!!selectedEmployeeForWA}
          onClose={() => {
            setSelectedEmployeeForWA(null);
            setSelectedShiftForWA(undefined);
          }}
          employee={selectedEmployeeForWA}
          selectedDate={selectedDate}
          initialShift={selectedShiftForWA}
          employees={employees}
          schedules={schedules}
          machines={machines}
          machineAssignments={machineAssignments}
          specialTasks={specialTasks}
        />
      )}
    </div>
  );
};

