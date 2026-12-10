import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Upload,
  ClipboardList,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Info,
  Download,
  ArrowLeft,
  RefreshCw,
  Search,
  Check,
  ClipboardPaste,
  UserPlus,
  Users,
} from 'lucide-react';
import { ScheduleImportService, ImportParseResult } from '../domain/ScheduleImportService';
import { Nurse, Machine, ShiftAssignment, AppSettings, SHIFT_TYPE_INFO, UserRole } from '../types';
import { getTodayDateString } from '../utils/scheduler';

export type ImportSourceTab = 'FILE' | 'PASTE';

interface ImportScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMonth?: string;
  initialTab?: ImportSourceTab;
  nurses: Nurse[];
  machines: Machine[];
  settings?: AppSettings;
  onImportCompleted: (
    importedAssignments: ShiftAssignment[],
    targetMonth: string,
    replaceExisting?: boolean,
    newNurses?: Nurse[]
  ) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

const getRoleBadge = (staffRole?: UserRole, isLeader?: boolean) => {
  if (staffRole === 'dokter') {
    return { label: 'Dokter', cls: 'bg-blue-100 text-blue-800 border-blue-200' };
  }
  if (staffRole === 'kepala_ruangan') {
    return { label: 'Karu', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
  }
  if (staffRole === 'pj_shift' || staffRole === 'katim' || isLeader) {
    return { label: 'Katim', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
  }
  return { label: 'Perawat', cls: 'bg-teal-100 text-teal-800 border-teal-200' };
};

export const ImportScheduleModal: React.FC<ImportScheduleModalProps> = ({
  isOpen,
  onClose,
  defaultMonth,
  initialTab = 'PASTE',
  nurses,
  machines,
  settings: _settings,
  onImportCompleted,
  showToast = () => {},
}) => {
  const currentMonth = defaultMonth || getTodayDateString().substring(0, 7);
  const [activeTab, setActiveTab] = useState<ImportSourceTab>(initialTab);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [autoAllocateMachines, setAutoAllocateMachines] = useState<boolean>(true);
  const [replaceExisting, setReplaceExisting] = useState<boolean>(true);

  // File Upload State
  const [dragOver, setDragOver] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Direct Paste State (Google Sheets / Excel)
  const [pastedText, setPastedText] = useState<string>('');
  const [localNotice, setLocalNotice] = useState<{ message: string; type: 'error' | 'info' } | null>(null);

  // Parsing & Preview State
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [parseResult, setParseResult] = useState<ImportParseResult | null>(null);
  const [step, setStep] = useState<'SOURCE' | 'PREVIEW'>('SOURCE');

  // Preview filtering
  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'WARNINGS' | 'NEW_STAFF'>('ALL');
  const [previewSearch, setPreviewSearch] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setSelectedMonth(defaultMonth || getTodayDateString().substring(0, 7));
      setStep('SOURCE');
      setParseResult(null);
      setLocalNotice(null);
      setPreviewFilter('ALL');
      setPreviewSearch('');
    }
  }, [isOpen, initialTab, defaultMonth]);

  if (!isOpen) return null;

  const pastedLineCount = pastedText.trim()
    ? pastedText.trim().split(/\r?\n/).filter((l) => l.trim().length > 0).length
    : 0;

  // Handle File Input Selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  const processFile = async (file: File) => {
    setUploadedFileName(file.name);
    setLocalNotice(null);
    setIsLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = await ScheduleImportService.parseExcelFile(
        buffer,
        selectedMonth,
        nurses,
        machines,
        autoAllocateMachines
      );
      setParseResult(result);
      if (result.isSuccess) {
        setStep('PREVIEW');
      } else {
        setLocalNotice({ message: result.message, type: 'error' });
        showToast(result.message, 'error');
      }
    } catch (err: any) {
      const msg = err.message || 'Gagal memproses file impor.';
      setLocalNotice({ message: msg, type: 'error' });
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Direct Paste from Clipboard Button
  const handlePasteFromClipboard = async () => {
    setLocalNotice(null);
    try {
      if (!navigator.clipboard?.readText) {
        setLocalNotice({
          message: 'Klik di dalam kotak teks lalu tekan Ctrl+V (atau Cmd+V) untuk menempel dari Google Sheet.',
          type: 'info',
        });
        return;
      }
      const clipText = await navigator.clipboard.readText();
      if (!clipText.trim()) {
        setLocalNotice({
          message: 'Clipboard kosong. Salin (Ctrl+C) tabel jadwal dari Google Sheet terlebih dahulu.',
          type: 'error',
        });
        return;
      }
      setPastedText(clipText);
    } catch {
      setLocalNotice({
        message: 'Akses clipboard dibatasi browser. Klik kotak teks di bawah lalu tekan Ctrl+V (Cmd+V).',
        type: 'info',
      });
    }
  };

  // Handle Direct Paste Parsing
  const handleParsePasted = async () => {
    setLocalNotice(null);
    if (!pastedText.trim()) {
      const msg = 'Tempelkan salinan jadwal dari Google Sheet terlebih dahulu.';
      setLocalNotice({ message: msg, type: 'error' });
      showToast(msg, 'error');
      return;
    }
    setIsLoading(true);
    try {
      const result = await ScheduleImportService.parseCsvOrTsvText(
        pastedText,
        selectedMonth,
        nurses,
        machines,
        autoAllocateMachines
      );
      setParseResult(result);
      if (result.isSuccess) {
        setStep('PREVIEW');
      } else {
        setLocalNotice({ message: result.message, type: 'error' });
        showToast(result.message, 'error');
      }
    } catch (err: any) {
      const msg = err.message || 'Gagal memproses teks yang ditempel.';
      setLocalNotice({ message: msg, type: 'error' });
      showToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Download Sample Template
  const handleDownloadTemplate = async () => {
    try {
      await ScheduleImportService.downloadExcelTemplate(selectedMonth, nurses);
      showToast('Template Excel seluruh staff berhasil diunduh.', 'success');
    } catch (err: any) {
      showToast('Gagal membuat template Excel: ' + err.message, 'error');
    }
  };

  // Apply Import to Application State
  const handleApplyImport = () => {
    if (!parseResult || !parseResult.assignments.length) return;
    onImportCompleted(
      parseResult.assignments,
      parseResult.monthString || selectedMonth,
      replaceExisting,
      parseResult.newNursesCreated
    );
    showToast(
      `Sukses mengimpor ${parseResult.assignments.length} jadwal untuk ${parseResult.detectedNursesCount} staff (${parseResult.monthString})!`,
      'success'
    );
    onClose();
  };

  // Filter preview items
  const filteredPreview = (parseResult?.previewList || []).filter((item) => {
    if (previewFilter === 'WARNINGS' && !item.warning) return false;
    if (previewFilter === 'NEW_STAFF' && item.isMatched) return false;
    if (previewSearch.trim()) {
      const q = previewSearch.toLowerCase();
      return (
        item.nurseName.toLowerCase().includes(q) ||
        item.date.includes(q) ||
        item.rawShiftCode.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const newStaffList = parseResult?.newNursesCreated || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
      <div className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-2xl border border-emerald-200">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base sm:text-lg">
                Input Jadwal Seluruh Staff
              </h3>
              <p className="text-xs text-slate-500">
                Salin-tempel langsung dari Google Sheet (Perawat, Karu, Katim, &amp; Dokter) atau unggah file Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        {step === 'SOURCE' ? (
          <div className="p-6 overflow-y-auto space-y-5 text-xs">
            {/* Target Month & Options Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Target Bulan Jadwal:
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center sm:pt-5">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={autoAllocateMachines}
                    onChange={(e) => setAutoAllocateMachines(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                  />
                  <span>Alokasi Mesin Otomatis (Perawat)</span>
                </label>
              </div>

              <div className="flex items-center sm:pt-5">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={replaceExisting}
                    onChange={(e) => setReplaceExisting(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                  />
                  <span>Gantikan Seluruh Jadwal Bulan Ini</span>
                </label>
              </div>
            </div>

            {localNotice && (
              <div
                className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${
                  localNotice.type === 'error'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : 'bg-sky-50 border-sky-200 text-sky-900'
                }`}
              >
                {localNotice.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                )}
                <span className="font-medium">{localNotice.message}</span>
              </div>
            )}

            {/* Source Tab Selection */}
            <div className="space-y-3">
              <div className="flex border-b border-slate-200 gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('PASTE')}
                  className={`pb-2.5 text-xs font-bold transition flex items-center gap-1.5 border-b-2 cursor-pointer ${
                    activeTab === 'PASTE'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>Copy-Paste Google Sheet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('FILE')}
                  className={`pb-2.5 text-xs font-bold transition flex items-center gap-1.5 border-b-2 cursor-pointer ${
                    activeTab === 'FILE'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Upload className="w-4 h-4" />
                  <span>Unggah File (Excel / CSV)</span>
                </button>
              </div>

              {/* Tab 1: Copy Paste Google Sheet */}
              {activeTab === 'PASTE' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl text-emerald-950 space-y-1.5">
                    <div className="font-bold flex items-center gap-1.5 text-xs">
                      <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Cara Copy-Paste dari Google Sheet (Seluruh Staff):</span>
                    </div>
                    <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-emerald-900/90">
                      <li>
                        Blok tabel jadwal di Google Sheet (baris header tanggal <code className="px-1 bg-white rounded border border-emerald-200">1..31</code> dan seluruh baris staff), tekan <strong>Ctrl+C</strong>, lalu tempel (<strong>Ctrl+V</strong>) di bawah.
                      </li>
                      <li>
                        Mendukung seluruh jabatan: <strong>Kepala Ruangan, Katim/PJ, Perawat Pelaksana, &amp; Dokter</strong>. Kode shift: <code className="px-1 bg-white rounded">P</code> (Pagi), <code className="px-1 bg-white rounded">S</code> (Siang), <code className="px-1 bg-white rounded">P+S</code> (2 Shift), <code className="px-1 bg-white rounded">L</code>/<code className="px-1 bg-white rounded">OFF</code> (Libur), <code className="px-1 bg-white rounded">C</code> (Cuti), <code className="px-1 bg-white rounded">I</code> (Izin), <code className="px-1 bg-white rounded">Skt</code> (Sakit).
                      </li>
                      <li>
                        Staff yang belum ada di daftar karyawan akan otomatis didaftarkan saat impor diterapkan.
                      </li>
                    </ul>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {pastedLineCount > 0
                        ? `${pastedLineCount} baris terdeteksi siap dianalisis`
                        : 'Tempel data tabel di kotak di bawah ini'}
                    </span>
                    <div className="flex items-center gap-2">
                      {pastedText && (
                        <button
                          type="button"
                          onClick={() => {
                            setPastedText('');
                            setLocalNotice(null);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                        >
                          Bersihkan
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handlePasteFromClipboard}
                        className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-lg font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Tempel dari Clipboard</span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={9}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={`Contoh salinan dari Google Sheet (dipisahkan Tab):\nNo\tNama Staff\tJabatan\t1\t2\t3\t4\t...\n1\tNs. Twis Fertilianti\tKaru\tP\tP\tP\tP\t...\n2\tNs. Haikal, S.Kep\tKatim\tP\tS\tL\tP\t...\n3\tdr. Reza Rizki\tDokter\tP\tP\tP+S\tL\t...`}
                    className="w-full p-3.5 bg-slate-50 border border-slate-300 rounded-2xl font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 whitespace-pre overflow-x-auto"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleParsePasted}
                      disabled={isLoading || !pastedText.trim()}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                    >
                      {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{isLoading ? 'Menganalisis Data...' : 'Pratinjau & Analisis Jadwal'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 2: File Upload */}
              {activeTab === 'FILE' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3.5 bg-teal-50/70 border border-teal-200 rounded-2xl">
                    <div className="flex items-center gap-2.5">
                      <FileSpreadsheet className="w-4 h-4 text-teal-700 shrink-0" />
                      <span className="text-teal-900 font-medium text-xs">
                        Unduh template Excel matriks resmi unit HD (berisi seluruh staff aktif).
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="px-3 py-1.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Template .xlsx</span>
                    </button>
                  </div>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOver(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) processFile(f);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`p-8 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center text-center cursor-pointer transition ${
                      dragOver
                        ? 'border-emerald-500 bg-emerald-50'
                        : 'border-slate-300 hover:border-emerald-400 bg-slate-50/50'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.tsv"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="p-3 bg-emerald-100 text-emerald-700 rounded-full mb-2">
                      <Upload className="w-6 h-6" />
                    </div>
                    <h4 className="font-bold text-slate-800 text-sm">
                      {uploadedFileName || 'Klik atau tarik file jadwal ke sini'}
                    </h4>
                    <p className="text-slate-400 text-xs mt-1">
                      Mendukung format Microsoft Excel (.xlsx, .xls) dan CSV / TSV
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Step 2: PREVIEW */
          <div className="p-6 overflow-y-auto space-y-4 text-xs">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl">
                <span className="text-[10px] text-emerald-700 font-bold uppercase">Total Staff Terdeteksi</span>
                <p className="text-xl font-extrabold text-emerald-900 mt-0.5">
                  {parseResult?.detectedNursesCount || 0}
                </p>
              </div>
              <div className="p-3 bg-sky-50 border border-sky-200 rounded-2xl">
                <span className="text-[10px] text-sky-700 font-bold uppercase">Sif Pagi (P)</span>
                <p className="text-xl font-extrabold text-sky-900 mt-0.5">
                  {parseResult?.shiftCounts.pagi || 0}
                </p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl">
                <span className="text-[10px] text-amber-700 font-bold uppercase">Sif Siang (S)</span>
                <p className="text-xl font-extrabold text-amber-900 mt-0.5">
                  {parseResult?.shiftCounts.siang || 0}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                <span className="text-[10px] text-slate-700 font-bold uppercase">Libur / Cuti / Sakit</span>
                <p className="text-xl font-extrabold text-slate-900 mt-0.5">
                  {(parseResult?.shiftCounts.libur || 0) +
                    (parseResult?.shiftCounts.cuti || 0) +
                    (parseResult?.shiftCounts.sakit || 0)}
                </p>
              </div>
            </div>

            {/* Info Banner if New Staff Will Be Added */}
            {newStaffList.length > 0 && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl flex items-start gap-2.5">
                <UserPlus className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold text-indigo-950">
                    {newStaffList.length} staff baru akan otomatis ditambahkan ke daftar karyawan:
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {newStaffList.map((st) => {
                      const badge = getRoleBadge(st.staffRole);
                      return (
                        <span
                          key={st.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-indigo-200 text-indigo-900 rounded-md text-[10px] font-semibold"
                        >
                          <span>{st.name}</span>
                          <span className={`px-1 py-0.2 rounded text-[9px] font-bold border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Warning Message if Unmatched Nurses */}
            {parseResult?.unmatchedNurses && parseResult.unmatchedNurses.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold text-amber-900">
                    Ada {parseResult.unmatchedNurses.length} nama staff yang tidak cocok dengan database:
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {parseResult.unmatchedNurses.map((name) => (
                      <span key={name} className="px-2 py-0.5 bg-amber-200/80 text-amber-900 rounded-md text-[10px] font-semibold">
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 w-full sm:w-auto flex-wrap">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('ALL')}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                    previewFilter === 'ALL'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Sampel Pratinjau ({parseResult?.previewList?.length || 0})
                </button>
                {newStaffList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('NEW_STAFF')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                      previewFilter === 'NEW_STAFF'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Staff Baru ({newStaffList.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewFilter('WARNINGS')}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                    previewFilter === 'WARNINGS'
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Perlu Perhatian
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <input
                  type="text"
                  value={previewSearch}
                  onChange={(e) => setPreviewSearch(e.target.value)}
                  placeholder="Cari nama staff atau tanggal..."
                  className="w-full px-3 py-1.5 pl-8 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              </div>
            </div>

            {/* Table Preview */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 font-bold text-slate-700">
                  <tr>
                    <th className="p-2.5">Tanggal</th>
                    <th className="p-2.5">Nama Staff &amp; Peran</th>
                    <th className="p-2.5">Sif Dikenali</th>
                    <th className="p-2.5">Kode Asli</th>
                    <th className="p-2.5">Mesin HD</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPreview.slice(0, 120).map((item, idx) => {
                    const shiftInfo = SHIFT_TYPE_INFO[item.shiftType];
                    const roleBadge = getRoleBadge(item.staffRole, item.isLeader);
                    return (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 font-mono text-slate-600">{item.date}</td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-800">{item.nurseName}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${roleBadge.cls}`}>
                              {roleBadge.label}
                            </span>
                          </div>
                        </td>
                        <td className="p-2">
                          <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${shiftInfo?.badgeClass || 'bg-slate-200 text-slate-700'}`}>
                            {shiftInfo?.label || item.shiftType}
                          </span>
                        </td>
                        <td className="p-2 font-mono text-slate-400">{item.rawShiftCode}</td>
                        <td className="p-2 font-mono text-slate-600">
                          {item.staffRole === 'dokter'
                            ? '-'
                            : item.assignedMachineIds && item.assignedMachineIds.length > 0
                              ? item.assignedMachineIds.map((m) => `M#${m}`).join(', ')
                              : '-'}
                        </td>
                        <td className="p-2">
                          {item.warning ? (
                            <span className="text-amber-600 flex items-center gap-1 text-[11px]">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{item.warning}</span>
                            </span>
                          ) : !item.isMatched ? (
                            <span className="text-indigo-600 flex items-center gap-1 text-[11px] font-semibold">
                              <UserPlus className="w-3 h-3" />
                              <span>Staff Baru</span>
                            </span>
                          ) : (
                            <span className="text-emerald-600 flex items-center gap-1 text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Cocok</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
          {step === 'PREVIEW' ? (
            <>
              <button
                type="button"
                onClick={() => setStep('SOURCE')}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Ubah Sumber Data</span>
              </button>
              <button
                type="button"
                onClick={handleApplyImport}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Terapkan Impor ({parseResult?.assignments.length} Jadwal)</span>
              </button>
            </>
          ) : (
            <>
              <span className="text-[11px] text-slate-400">
                Tempel tabel jadwal Google Sheet atau unggah file untuk pratinjau sebelum disimpan.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs transition cursor-pointer"
              >
                Batal
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
