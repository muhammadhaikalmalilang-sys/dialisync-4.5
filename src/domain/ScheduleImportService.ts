import { Nurse, NurseRole, ShiftAssignment, ShiftType, Machine, SHIFT_TYPE_INFO, UserRole } from '../types';
import { FairSchedulerEngine } from './FairSchedulerEngine';
import {
  isRecapOrSummaryIdentifier,
  isBedOrMachineIdentifier,
  isInvalidNurseAccount,
} from '../utils/bedValidation';

// Dynamic loader for XLSX to keep initial mobile bundle ultra-lightweight
const getXLSX = async () => {
  return await import('xlsx');
};

export interface ImportPreviewItem {
  date: string;
  nurseId: number | string;
  employeeId?: string;
  staffRole?: UserRole;
  nurseName: string;
  nursePhone: string;
  shiftType: ShiftType;
  rawShiftCode: string;
  assignedMachineIds: (number | string)[];
  isLeader: boolean;
  notes: string;
  isMatched: boolean;
  warning?: string;
}

export interface ImportParseResult {
  isSuccess: boolean;
  message: string;
  monthString: string; // e.g. "2026-09"
  totalRows: number;
  detectedNursesCount: number;
  unmatchedNurses: string[];
  newNursesCreated?: Nurse[];
  daysCount: number;
  shiftCounts: {
    pagi: number;
    siang: number;
    libur: number;
    cuti: number;
    sakit: number;
    other: number;
  };
  assignments: ShiftAssignment[];
  previewList: ImportPreviewItem[];
}

export class ScheduleImportService {
  /**
   * Normalizes arbitrary string into recognized ShiftType.
   */
  static normalizeShiftCode(raw: string | number | undefined | null): ShiftType {
    if (raw === undefined || raw === null) return 'LIBUR';
    const str = String(raw).trim().toUpperCase();

    if (!str || str === '-' || str === '0') return 'LIBUR';

    // PAGI + SIANG (2 Shift / Full Day - check before PAGI or SIANG)
    if (
      str === 'P+S' ||
      str === 'P/S' ||
      str === 'PS' ||
      str === 'P & S' ||
      str === 'P&S' ||
      str === '2S' ||
      str === '2 SHIF' ||
      str === '2 SHIFT' ||
      str === 'PAGI_SIANG' ||
      str === 'PAGI+SIANG' ||
      str === 'PAGI & SIANG' ||
      str === 'PAGI SIANG' ||
      str === 'PAGI/SIANG' ||
      str === 'FULL' ||
      (str.includes('PAGI') && str.includes('SIANG'))
    ) {
      return 'pagi_siang';
    }

    // PAGI
    if (
      str === 'P' ||
      str === 'PAGI' ||
      str === 'P1' ||
      str === 'P2' ||
      str === 'MORNING' ||
      str === 'M' ||
      str.includes('PAGI')
    ) {
      return 'PAGI';
    }

    // SIANG / SORE
    if (
      str === 'S' ||
      str === 'SIANG' ||
      str === 'SORE' ||
      str === 'AFTERNOON' ||
      str === 'A' ||
      str === 'E' || // Evening
      str.includes('SIANG') ||
      str.includes('SORE')
    ) {
      return 'SIANG';
    }

    // CUTI
    if (
      str === 'C' ||
      str === 'CUTI' ||
      str === 'CT' ||
      str === 'LEAVE' ||
      str.includes('CUTI')
    ) {
      return 'CUTI';
    }

    // IZIN
    if (
      str === 'I' ||
      str === 'IZIN' ||
      str === 'IJIN' ||
      str.includes('IZIN') ||
      str.includes('IJIN')
    ) {
      return 'izin';
    }

    // SAKIT
    if (
      str === 'SKT' ||
      str === 'SAKIT' ||
      str === 'SICK' ||
      str.includes('SAKIT')
    ) {
      return 'SAKIT';
    }

    // LIBUR / OFF
    if (
      str === 'L' ||
      str === 'LIBUR' ||
      str === 'OFF' ||
      str === 'O' ||
      str === 'F' ||
      str === 'FREE' ||
      str.includes('LIBUR') ||
      str.includes('OFF')
    ) {
      return 'LIBUR';
    }

    return 'LIBUR';
  }

  private static readonly NON_NURSE_NAME_WORDS = new Set([
    'katim', 'pelaksana', 'perawat pelaksana', 'karu', 'kepala', 'kepala ruangan', 'kepala ruang',
    'pj', 'pj shift', 'pj sif', 'ketua tim', 'staff', 'staf',
    'dokter', 'dokter hd', 'dokter jaga', 'dokter ruangan', 'dpjp', 'role', 'peran', 'profesi',
    'perawat', 'nurse', 'ruangan', 'ruang', 'hemodialisa', 'hd', 'unit',
    'd3', 's1', 'ners', 'pns', 'kontrak', 'thl', 'honorer', 'gol', 'golongan',
    'jabatan', 'no', 'no.', 'nomor', 'nik', 'nip', 'sip', 'total', 'jumlah',
    'nama', 'nama staf', 'nama staff', 'nama perawat', 'nama dokter', 'nama karyawan', 'nama petugas', 'nama lengkap',
    'libur', 'cuti', 'sakit', 'izin', 'ijin', 'pagi', 'siang', 'off', 'hari', 'tanggal', 'tgl',
    'senin', 'selasa', 'rabu', 'kamis', 'jumat', 'sabtu', 'minggu',
    'mengetahui', 'direktur', 'ttd', 'tanda tangan', 'catatan', 'keterangan',
    'perbandingan', 'harian', 'rekap', 'rekapitulasi', 'rasio', 'ratio',
    'ringkasan', 'summary', 'persentase', 'rata-rata', 'rata', 'average',
    'statistik', 'ps', 'p:s', 'p/s', 'p+s'
  ]);

  /**
   * Normalizes nurse names for matching:
   * Strips professional medical titles, academic degrees, suffixes, punctuation, and extra whitespace.
   */
  static normalizeNurseNameForMatching(name: string): string {
    if (!name) return '';
    if (isRecapOrSummaryIdentifier(name)) return '';
    return name
      .toLowerCase()
      // Remove prefixes: Ns., Ners, Dr., Hj., H., Br., Sr., etc.
      .replace(/\b(ns\.|ners|dr\.|dra\.|drs\.|hj\.|h\.|br\.|sr\.|prof\.)\s*/gi, '')
      // Remove post-nominal degrees / suffixes
      .replace(/,\s*(s\.kep|ners|ns|a\.md\.kep|amk|s\.tr\.kep|s\.st|m\.kep|s\.psi|skep|amd|amd\.kep|s\.kom|se|mm|mh).*$/gi, '')
      .replace(/\b(s\.kep|ners|ns|a\.md\.kep|amk|s\.tr\.kep|s\.st|m\.kep|s\.psi|skep|amd|amd\.kep)\b/gi, '')
      // Remove parenthesized content
      .replace(/\([^)]*\)/g, ' ')
      // Clean non-alphanumeric except space
      .replace(/[^a-z0-9\s]/gi, ' ')
      // Collapse whitespace
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Matches a raw staff name or NIP to existing Nurse/Staff record.
   * Employs multi-stage matching: exact, NIP, normalized title-stripped, token-based, and fuzzy scoring.
   */
  static matchNurse(rawName: string, nurses: Nurse[]): Nurse | null {
    if (!rawName) return null;
    const rawTrimmed = rawName.trim();
    if (!rawTrimmed) return null;

    // Reject known non-nurse keywords
    if (this.NON_NURSE_NAME_WORDS.has(rawTrimmed.toLowerCase())) {
      return null;
    }

    // Prefer matching doctors with doctors and nurses with nurses when name explicitly indicates doctor
    const looksLikeDoctor = /^(dr\.?|drg\.?)\s+/i.test(rawTrimmed);
    if (looksLikeDoctor) {
      const doctorSubset = nurses.filter((n) => n.staffRole === 'dokter');
      if (doctorSubset.length > 0 && doctorSubset.length < nurses.length) {
        const docMatch = this.matchNurse(rawName, doctorSubset);
        if (docMatch) return docMatch;
      }
    }

    // 1. Exact raw match
    const exact = nurses.find(
      (n) => n.name.trim().toLowerCase() === rawTrimmed.toLowerCase()
    );
    if (exact) return exact;

    // 2. NIP match
    const byNip = nurses.find((n) => n.nip && n.nip.trim() === rawTrimmed);
    if (byNip) return byNip;

    // 3. Clean normalized match (strips Ns., S.Kep, etc.)
    const normRaw = this.normalizeNurseNameForMatching(rawTrimmed);
    if (!normRaw) return null;

    const exactNorm = nurses.find(
      (n) => this.normalizeNurseNameForMatching(n.name) === normRaw
    );
    if (exactNorm) return exactNorm;

    // 4. Token-based word matching with priority for distinctive words
    const rawWords = normRaw.split(' ').filter((w) => w.length > 0);
    let bestNurse: Nurse | null = null;
    let bestScore = 0;

    for (const nurse of nurses) {
      const nurseNorm = this.normalizeNurseNameForMatching(nurse.name);
      if (nurseNorm === normRaw) return nurse;

      const nurseWords = nurseNorm.split(' ').filter((w) => w.length > 0);

      // Distinctive words (length >= 4) e.g., "haikal", "malilang", "novialita", "wulandari", "puspita", "khoirudin", "brillisanto"
      const rawDistinctive = rawWords.filter((w) => w.length >= 4);
      const nurseDistinctive = nurseWords.filter((w) => w.length >= 4);

      // If both have distinctive words, do NOT match if there is a conflict (e.g. "Ayu Wulandari" vs "Ayu Puspita")
      if (rawDistinctive.length > 0 && nurseDistinctive.length > 0) {
        const hasCommonDistinctive = rawDistinctive.some((rw) => nurseDistinctive.includes(rw));
        if (!hasCommonDistinctive) continue;
      }

      let matchCount = 0;
      let initialCount = 0;

      for (const rw of rawWords) {
        if (nurseWords.includes(rw)) {
          matchCount += 1;
        } else if (rw.length === 1) {
          // single letter initial e.g. "m" for "muhammad" or "p" for "puspita"
          if (nurseWords.some((nw) => nw === rw || nw.startsWith(rw))) {
            initialCount += 0.5;
          }
        } else {
          // prefix match
          if (nurseWords.some((nw) => nw.startsWith(rw) || rw.startsWith(nw))) {
            matchCount += 0.8;
          }
        }
      }

      const totalWords = Math.max(rawWords.length, nurseWords.length) || 1;
      const score = (matchCount * 2 + initialCount) / totalWords;

      if (score > bestScore && score >= 1.0) {
        bestScore = score;
        bestNurse = nurse;
      }
    }

    if (bestNurse) return bestNurse;

    // 5. Substring / Includes fallback if string is distinctive enough
    for (const nurse of nurses) {
      const nurseNorm = this.normalizeNurseNameForMatching(nurse.name);
      if (
        (nurseNorm.length >= 5 && normRaw.includes(nurseNorm)) ||
        (normRaw.length >= 5 && nurseNorm.includes(normRaw))
      ) {
        return nurse;
      }
    }

    return null;
  }

  /**
   * Parses an ArrayBuffer (from Excel .xlsx, .xls, .csv) into structured Schedule.
   */
  static async parseExcelFile(
    fileBuffer: ArrayBuffer,
    targetMonth: string, // e.g. "2026-09"
    nurses: Nurse[],
    machines: Machine[],
    autoAllocateMachines: boolean = true
  ): Promise<ImportParseResult> {
    try {
      const XLSX = await getXLSX();
      const workbook = XLSX.read(fileBuffer, { type: 'array' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        return {
          isSuccess: false,
          message: 'File Excel tidak memiliki lembar kerja (Sheet) yang valid.',
          monthString: targetMonth,
          totalRows: 0,
          detectedNursesCount: 0,
          unmatchedNurses: [],
          daysCount: 0,
          shiftCounts: { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 },
          assignments: [],
          previewList: [],
        };
      }

      const worksheet = workbook.Sheets[sheetName];
      const rawRows: (string | number | undefined | null)[][] = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: '',
      });

      return this.parseRawMatrixOrList(rawRows, targetMonth, nurses, machines, autoAllocateMachines);
    } catch (e: unknown) {
      const errorMsg = e instanceof Error ? e.message : String(e);
      return {
        isSuccess: false,
        message: `Gagal membaca file Excel: ${errorMsg}`,
        monthString: targetMonth,
        totalRows: 0,
        detectedNursesCount: 0,
        unmatchedNurses: [],
        daysCount: 0,
        shiftCounts: { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 },
        assignments: [],
        previewList: [],
      };
    }
  }

  /**
   * Parses Raw 2D Array Matrix (from Excel, CSV, TSV, or Google Sheets).
   */
  static parseRawMatrixOrList(
    rows: (string | number | undefined | null)[][],
    targetMonth: string,
    nurses: Nurse[],
    machines: Machine[],
    autoAllocateMachines: boolean = true
  ): ImportParseResult {
    if (!rows || rows.length === 0) {
      return {
        isSuccess: false,
        message: 'Data kosong atau tidak dapat dibaca.',
        monthString: targetMonth,
        totalRows: 0,
        detectedNursesCount: 0,
        unmatchedNurses: [],
        newNursesCreated: [],
        daysCount: 0,
        shiftCounts: { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 },
        assignments: [],
        previewList: [],
      };
    }

    // Filter out completely blank rows
    const validRows = rows.filter((r) => r && r.some((cell) => cell !== '' && cell !== null && cell !== undefined));

    // Determine whether this is List Format (columns: Tanggal, Nama, Shift) or Matrix Format (Rows: Nurses, Cols: Days 1..31)
    const isListFormat = this.detectIfListFormat(validRows);

    if (isListFormat) {
      return this.parseListFormat(validRows, targetMonth, nurses, machines, autoAllocateMachines);
    } else {
      return this.parseMatrixFormat(validRows, targetMonth, nurses, machines, autoAllocateMachines);
    }
  }

  /**
   * Helper to detect if tabular data is in flat List format (Tanggal | Nama | Shift).
   */
  private static detectIfListFormat(rows: (string | number | undefined | null)[][]): boolean {
    const firstFew = rows.slice(0, 5);
    for (const row of firstFew) {
      const strRow = row.map((c) => String(c).toLowerCase()).join(' ');
      if (
        (strRow.includes('tanggal') || strRow.includes('date')) &&
        (strRow.includes('nama') || strRow.includes('perawat') || strRow.includes('nurse')) &&
        (strRow.includes('sif') || strRow.includes('shift') || strRow.includes('kode'))
      ) {
        return true;
      }
    }
    return false;
  }

  /**
   * Detects staff role from leading role/jabatan cells or name prefixes (dr., Karu, Katim, Perawat).
   */
  private static detectRowRole(
    row: (string | number | undefined | null)[],
    rawName: string = ''
  ): { nurseRole: NurseRole; staffRole: UserRole } {
    const leadingTexts = row.slice(0, 6).map((c) => String(c || '').trim().toUpperCase());

    const isDoctorCell = leadingTexts.some(
      (val) =>
        val === 'DOKTER' ||
        val === 'DOKTER HD' ||
        val === 'DOKTER JAGA' ||
        val === 'DOKTER RUANGAN' ||
        val === 'DPJP' ||
        val === 'DR'
    );
    const isDoctorName = /^(dr\.?|drg\.?)\s+/i.test(rawName.trim());
    if (isDoctorCell || isDoctorName) {
      return { nurseRole: 'PELAKSANA', staffRole: 'dokter' };
    }

    const isKaruCell = leadingTexts.some(
      (val) => val === 'KARU' || val === 'KEPALA RUANGAN' || val === 'KEPALA RUANG'
    );
    if (isKaruCell) {
      return { nurseRole: 'KARU', staffRole: 'kepala_ruangan' };
    }

    const isKatimCell = leadingTexts.some(
      (val) => val === 'KATIM' || val === 'PJ' || val === 'PJ SHIFT' || val === 'PJ SIF' || val === 'KETUA TIM'
    );
    if (isKatimCell) {
      return { nurseRole: 'KATIM', staffRole: 'pj_shift' };
    }

    return { nurseRole: 'PELAKSANA', staffRole: 'perawat' };
  }

  /**
   * Extracts day-of-month (1..daysInMonth) from header cell values like "1", "01", "1/12", "2026-12-01", "Tgl 1", "1 Des".
   */
  private static parseDayHeaderCell(val: string | number | undefined | null, daysInMonth: number): number | null {
    if (val === undefined || val === null) return null;
    const str = String(val).trim();
    if (!str) return null;

    // Pure integer "1".."31"
    if (/^\d{1,2}$/.test(str)) {
      const num = parseInt(str, 10);
      return num >= 1 && num <= daysInMonth ? num : null;
    }

    // "Tgl 1" / "H1"
    const tglMatch = str.match(/^(?:tgl|tanggal|hari|h)\s*[-.:]?\s*(\d{1,2})$/i);
    if (tglMatch) {
      const num = parseInt(tglMatch[1], 10);
      return num >= 1 && num <= daysInMonth ? num : null;
    }

    // "YYYY-MM-DD"
    const isoMatch = str.match(/^\d{4}[-/]\d{1,2}[-/](\d{1,2})$/);
    if (isoMatch) {
      const num = parseInt(isoMatch[1], 10);
      return num >= 1 && num <= daysInMonth ? num : null;
    }

    // "DD/MM" or "DD/MM/YYYY" or "DD-MM" or "DD-MM-YYYY"
    const dmyMatch = str.match(/^(\d{1,2})[-/]\d{1,2}(?:[-/]\d{2,4})?$/);
    if (dmyMatch) {
      const num = parseInt(dmyMatch[1], 10);
      return num >= 1 && num <= daysInMonth ? num : null;
    }

    // "1 Des", "01 Dec", "1-Dec"
    const monthNameMatch = str.match(/^(\d{1,2})[-\s]+[a-zA-Z]{3,}$/);
    if (monthNameMatch) {
      const num = parseInt(monthNameMatch[1], 10);
      return num >= 1 && num <= daysInMonth ? num : null;
    }

    return null;
  }

  /**
   * Checks whether a cell looks like a valid schedule shift token (used when detecting columns without header).
   */
  private static isLikelyShiftCell(val: string | number | undefined | null): boolean {
    if (val === undefined || val === null) return false;
    const str = String(val).trim().toUpperCase();
    if (!str) return false;
    return [
      'P', 'S', 'L', 'C', 'I', 'O', 'F', 'M', 'A', 'E', 'OFF', 'SKT', 'CT',
      'P+S', 'P/S', 'PS', 'P&S', '2S', 'PAGI', 'SIANG', 'SORE', 'LIBUR',
      'CUTI', 'SAKIT', 'IZIN', 'IJIN', 'P1', 'P2', '-'
    ].includes(str);
  }

  /**
   * Parses standard Hospital Schedule Matrix format.
   * Row: [ "Nama Staff", "Jabatan", "1", "2", "3", ... "31" ]
   */
  private static parseMatrixFormat(
    rows: (string | number | undefined | null)[][],
    targetMonth: string,
    nurses: Nurse[],
    machines: Machine[],
    autoAllocateMachines: boolean
  ): ImportParseResult {
    const [yearStr, monthStr] = targetMonth.split('-');
    const year = parseInt(yearStr, 10) || new Date().getFullYear();
    const month = parseInt(monthStr, 10) || (new Date().getMonth() + 1);
    const daysInMonth = new Date(year, month, 0).getDate();

    // Find header row containing day numbers (1..28/31) or date headers
    let headerRowIdx = -1;
    let dayColMap: { colIdx: number; day: number }[] = [];

    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      const row = rows[r];
      const cols: { colIdx: number; day: number }[] = [];
      const seenDays = new Set<number>();

      for (let c = 0; c < row.length; c++) {
        const dayNum = this.parseDayHeaderCell(row[c], daysInMonth);
        if (dayNum !== null && !seenDays.has(dayNum)) {
          seenDays.add(dayNum);
          cols.push({ colIdx: c, day: dayNum });
        }
      }

      // If we found at least 10 days in this header row, this is the day-header row!
      if (cols.length >= 10) {
        headerRowIdx = r;
        dayColMap = cols.sort((a, b) => a.day - b.day);
        break;
      }
    }

    // Fallback when user copy-pastes rows WITHOUT copying the date header row:
    // Auto-detect firstDayCol and start reading from row 0 (do NOT skip row 0!)
    let dataStartRowIdx = headerRowIdx + 1;
    if (headerRowIdx === -1) {
      dataStartRowIdx = 0;

      // Probe columns 1..6 across sample rows to find where shift codes start
      const sampleRows = rows.slice(0, Math.min(rows.length, 15));
      const maxCols = Math.max(...sampleRows.map((r) => r.length), 0);
      let detectedStartCol = -1;

      for (let c = 1; c < Math.min(maxCols, 7); c++) {
        let shiftHits = 0;
        let checked = 0;
        for (const r of sampleRows) {
          for (let offset = 0; offset < 7 && c + offset < r.length; offset++) {
            const cell = String(r[c + offset] || '').trim();
            if (cell !== '') {
              checked++;
              if (this.isLikelyShiftCell(cell)) {
                shiftHits++;
              }
            }
          }
        }
        // Check that column c itself contains shift codes (not names or role labels)
        const colHasShifts = sampleRows.some((r) => this.isLikelyShiftCell(r[c]));
        if (colHasShifts && checked > 0 && shiftHits / checked >= 0.65) {
          detectedStartCol = c;
          break;
        }
      }

      if (detectedStartCol === -1) {
        detectedStartCol = maxCols >= daysInMonth + 2 ? 2 : 1;
      }

      dayColMap = [];
      for (let d = 1; d <= daysInMonth; d++) {
        dayColMap.push({ colIdx: detectedStartCol + (d - 1), day: d });
      }
    }

    // Intelligently detect which column holds Staff Names:
    const maxNameScanCol = Math.min(dayColMap[0]?.colIdx ?? 5, 6);
    let detectedNameColIdx = -1;
    for (let r = 0; r <= Math.max(headerRowIdx, 4); r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = 0; c < Math.min(row.length, Math.max(maxNameScanCol, 2)); c++) {
        const cell = String(row[c] || '').trim().toLowerCase();
        if (
          cell === 'nama' ||
          cell === 'nama perawat' ||
          cell === 'nama dokter' ||
          cell === 'nama petugas' ||
          cell === 'nama staf' ||
          cell === 'nama staff' ||
          cell === 'nurse' ||
          cell === 'nama lengkap' ||
          cell === 'nama karyawan' ||
          cell.includes('nama')
        ) {
          detectedNameColIdx = c;
          break;
        }
      }
      if (detectedNameColIdx !== -1) break;
    }

    // 2. If no explicit header label, probe columns before dayColMap[0] to find which column
    // matches the most registered staff in `nurses`
    if (detectedNameColIdx === -1) {
      let maxMatches = 0;
      let bestCol = maxNameScanCol > 1 ? 1 : 0;
      for (let c = 0; c < Math.max(maxNameScanCol, 2); c++) {
        let matchCount = 0;
        for (let r = dataStartRowIdx; r < rows.length; r++) {
          const cell = String(rows[r]?.[c] || '').trim();
          if (cell && this.matchNurse(cell, nurses)) {
            matchCount++;
          }
        }
        if (matchCount > maxMatches) {
          maxMatches = matchCount;
          bestCol = c;
        }
      }
      // If column 0 has mostly numbers (No 1,2,3) and column 1 has names, prefer column 1
      if (maxMatches === 0 && maxNameScanCol >= 2) {
        const col0Numeric = rows.slice(dataStartRowIdx, dataStartRowIdx + 5).filter((r) => !isNaN(Number(String(r?.[0] || '').trim()))).length;
        bestCol = col0Numeric >= 2 ? 1 : 0;
      }
      detectedNameColIdx = bestCol;
    }

    const assignments: ShiftAssignment[] = [];
    const previewList: ImportPreviewItem[] = [];
    const unmatchedNurses: Set<string> = new Set();
    const matchedNurseIds: Set<number> = new Set();
    const workingNurses = [...nurses];
    const newNursesCreated: Nurse[] = [];
    let nextNurseId = (workingNurses.length > 0 ? Math.max(...workingNurses.map((n) => n.id)) : 0) + 1;

    const shiftCounts = { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 };

    // Process data rows
    for (let r = dataStartRowIdx; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length === 0) continue;

      const scanLimit = Math.max(maxNameScanCol, 4);
      const rowPrefixText = row.slice(0, scanLimit).map((c) => String(c || '').trim().toLowerCase()).join(' ');
      const hasAnyShiftInDays = dayColMap.some(({ colIdx }) => this.isLikelyShiftCell(row[colIdx]));

      // Skip summary, footer, signature, recap, or ratio rows
      // Note: Do NOT skip a valid staff row just because Jabatan column says "Kepala Ruangan"
      const isSignatureFooter =
        rowPrefixText.includes('mengetahui') ||
        rowPrefixText.includes('tanda tangan') ||
        rowPrefixText.includes('direktur') ||
        (rowPrefixText.includes('kepala ruangan') && !hasAnyShiftInDays);

      if (
        isSignatureFooter ||
        rowPrefixText.includes('total') ||
        rowPrefixText.includes('jumlah') ||
        rowPrefixText.includes('rekap') ||
        rowPrefixText.includes('perbandingan') ||
        rowPrefixText.includes('p : s') ||
        rowPrefixText.includes('p:s') ||
        rowPrefixText.includes('p/s') ||
        rowPrefixText.includes('rasio') ||
        rowPrefixText.includes('ratio') ||
        rowPrefixText.includes('rata-rata') ||
        rowPrefixText.includes('average') ||
        rowPrefixText.includes('statistik') ||
        rowPrefixText.includes('ringkasan') ||
        rowPrefixText.includes('summary') ||
        row.slice(0, scanLimit).some((c) => isRecapOrSummaryIdentifier(c) || isBedOrMachineIdentifier(c))
      ) {
        continue;
      }

      // Find staff name accurately:
      // Priority A: Check if any leading cell matches an existing registered staff member
      let matchedNurse: Nurse | null = null;
      let rawName = '';

      for (let c = 0; c < Math.min(row.length, Math.max(scanLimit, 3)); c++) {
        const cell = String(row[c] || '').trim();
        if (
          !cell ||
          this.NON_NURSE_NAME_WORDS.has(cell.toLowerCase()) ||
          isRecapOrSummaryIdentifier(cell) ||
          isBedOrMachineIdentifier(cell) ||
          !isNaN(Number(cell))
        ) {
          continue;
        }
        const candidateMatch = this.matchNurse(cell, workingNurses);
        if (candidateMatch) {
          matchedNurse = candidateMatch;
          rawName = cell;
          break;
        }
      }

      // Priority B: If no existing staff was matched, check the detected name column
      if (!matchedNurse) {
        const colCell = String(row[detectedNameColIdx] || '').trim();
        if (
          colCell &&
          !this.NON_NURSE_NAME_WORDS.has(colCell.toLowerCase()) &&
          !isRecapOrSummaryIdentifier(colCell) &&
          !isBedOrMachineIdentifier(colCell) &&
          isNaN(Number(colCell)) &&
          colCell.length >= 2
        ) {
          rawName = colCell;
        } else {
          // Scan leading cols for any plausible person name
          for (let c = 0; c < Math.min(row.length, Math.max(scanLimit, 3)); c++) {
            const cell = String(row[c] || '').trim();
            if (
              cell &&
              !this.NON_NURSE_NAME_WORDS.has(cell.toLowerCase()) &&
              !isRecapOrSummaryIdentifier(cell) &&
              !isBedOrMachineIdentifier(cell) &&
              isNaN(Number(cell)) &&
              cell.length >= 3
            ) {
              rawName = cell;
              break;
            }
          }
        }

        if (
          !rawName ||
          rawName === '-' ||
          rawName === '--' ||
          rawName === '---' ||
          rawName.replace(/[^a-zA-Z]/g, '').length < 2 ||
          isRecapOrSummaryIdentifier(rawName) ||
          isBedOrMachineIdentifier(rawName) ||
          isInvalidNurseAccount({ name: rawName, id: '' })
        ) {
          continue;
        }

        matchedNurse = this.matchNurse(rawName, workingNurses);
      }

      const detectedRole = this.detectRowRole(row, rawName || matchedNurse?.name || '');

      // If still not matched, register new staff entry cleanly (including Doctors, Karu, Katim, Pelaksana)
      if (!matchedNurse) {
        if (
          isRecapOrSummaryIdentifier(rawName) ||
          isBedOrMachineIdentifier(rawName) ||
          isInvalidNurseAccount({ name: rawName, id: '' })
        ) {
          continue;
        }
        const assignedTempId = nextNurseId++;
        matchedNurse = {
          id: assignedTempId,
          staffRole: detectedRole.staffRole,
          name: rawName,
          nip: '',
          phone: '',
          role: detectedRole.nurseRole,
          isActive: true,
          defaultOffDay: null,
          skillLevel: 'Senior',
          specialDuty: null,
        };
        workingNurses.push(matchedNurse);
        newNursesCreated.push(matchedNurse);
      } else if (
        matchedNurse.staffRole !== 'dokter' &&
        detectedRole.nurseRole === 'KATIM' &&
        matchedNurse.role !== 'KATIM' &&
        matchedNurse.role !== 'KARU'
      ) {
        matchedNurse.role = 'KATIM';
      }

      matchedNurseIds.add(matchedNurse.id);

      const effectiveStaffRole: UserRole =
        matchedNurse.staffRole ||
        (matchedNurse.role === 'KARU'
          ? 'kepala_ruangan'
          : matchedNurse.role === 'KATIM'
            ? 'pj_shift'
            : 'perawat');

      // Process each day column
      dayColMap.forEach(({ colIdx, day }) => {
        if (day > daysInMonth) return;
        const cellVal = row[colIdx];
        const rawCode = cellVal !== undefined && cellVal !== null ? String(cellVal).trim() : '';
        const shiftType = this.normalizeShiftCode(rawCode);

        // Update counts
        if (shiftType === 'pagi_siang') {
          shiftCounts.pagi++;
          shiftCounts.siang++;
        } else if (shiftType === 'PAGI') {
          shiftCounts.pagi++;
        } else if (shiftType === 'SIANG') {
          shiftCounts.siang++;
        } else if (shiftType === 'LIBUR') {
          shiftCounts.libur++;
        } else if (shiftType === 'CUTI') {
          shiftCounts.cuti++;
        } else if (shiftType === 'SAKIT' || shiftType === 'izin') {
          shiftCounts.sakit++;
        } else {
          shiftCounts.other++;
        }

        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const assignmentId = `asg-${dateStr}-${matchedNurse!.id}`;

        const assignment: ShiftAssignment = {
          id: assignmentId,
          date: dateStr,
          shiftType,
          nurseId: matchedNurse!.id,
          employeeId: matchedNurse!.employeeId,
          staffRole: effectiveStaffRole,
          nurseName: matchedNurse!.name,
          nursePhone: matchedNurse!.phone || '',
          assignedMachineIds: [],
          isLeader: matchedNurse!.role === 'KATIM' || matchedNurse!.role === 'KARU',
          isWhatsAppSent: false,
          notes: rawCode && rawCode !== SHIFT_TYPE_INFO[shiftType]?.code ? `Import: ${rawCode}` : '',
          specialDuty: matchedNurse!.specialDuty || null,
        };

        assignments.push(assignment);

        // Add to preview (sample up to 120 items for clear all-staff visibility)
        if (previewList.length < 120) {
          previewList.push({
            date: dateStr,
            nurseId: matchedNurse!.id,
            employeeId: matchedNurse!.employeeId,
            staffRole: effectiveStaffRole,
            nurseName: matchedNurse!.name,
            nursePhone: matchedNurse!.phone,
            shiftType,
            rawShiftCode: rawCode || '-',
            assignedMachineIds: [],
            isLeader: assignment.isLeader,
            notes: assignment.notes,
            isMatched: !newNursesCreated.some((nn) => nn.id === matchedNurse!.id),
          });
        }
      });
    }

    if (assignments.length === 0) {
      return {
        isSuccess: false,
        message: 'Tidak ditemukan data staff atau jadwal yang cocok. Pastikan kolom nama staff dan kode shift (P, S, L, C, Skt, P+S) terbaca dengan benar.',
        monthString: targetMonth,
        totalRows: rows.length,
        detectedNursesCount: matchedNurseIds.size,
        unmatchedNurses: Array.from(unmatchedNurses),
        newNursesCreated: [],
        daysCount: dayColMap.length,
        shiftCounts,
        assignments: [],
        previewList: [],
      };
    }

    // If auto allocation is enabled, allocate fair machines across the month ONLY for nursing staff (exclude doctors)
    let finalAssignments = assignments;
    if (autoAllocateMachines) {
      const doctorAssignments = assignments.filter((a) => a.staffRole === 'dokter');
      const nurseAssignments = assignments.filter((a) => a.staffRole !== 'dokter');
      const nonDoctorNurses = workingNurses.filter((n) => n.staffRole !== 'dokter');

      const allocatedNurseAssignments =
        nurseAssignments.length > 0
          ? FairSchedulerEngine.reallocateMonthlyMachinesPreservingShifts(
              targetMonth,
              nurseAssignments,
              nonDoctorNurses,
              machines,
              { rotateBays: true, consecutiveIsolationProtection: true }
            )
          : [];

      finalAssignments = [...allocatedNurseAssignments, ...doctorAssignments];
    }

    return {
      isSuccess: true,
      message: `Berhasil memproses jadwal untuk ${matchedNurseIds.size} staff (${assignments.length} entri shift).${
        newNursesCreated.length > 0 ? ` Termasuk ${newNursesCreated.length} staff baru akan ditambahkan.` : ''
      }`,
      monthString: targetMonth,
      totalRows: rows.length,
      detectedNursesCount: matchedNurseIds.size,
      unmatchedNurses: Array.from(unmatchedNurses),
      newNursesCreated,
      daysCount: dayColMap.length,
      shiftCounts,
      assignments: finalAssignments,
      previewList: previewList.map((p) => {
        const full = finalAssignments.find((a) => a.date === p.date && a.nurseId === p.nurseId);
        return {
          ...p,
          assignedMachineIds: full?.assignedMachineIds || [],
        };
      }),
    };
  }

  /**
   * Parses flat List format:
   * Columns: Tanggal, Nama Perawat, Sif, [Alokasi Mesin], [Catatan]
   */
  private static parseListFormat(
    rows: (string | number | undefined | null)[][],
    targetMonth: string,
    nurses: Nurse[],
    machines: Machine[],
    autoAllocateMachines: boolean
  ): ImportParseResult {
    let headerIdx = 0;
    let colDate = -1;
    let colName = -1;
    let colShift = -1;
    let colMachines = -1;
    let colNotes = -1;

    for (let r = 0; r < Math.min(rows.length, 5); r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const text = String(row[c] || '').toLowerCase().trim();
        if (text.includes('tanggal') || text.includes('date')) colDate = c;
        else if (text.includes('nama') || text.includes('perawat') || text.includes('nurse')) colName = c;
        else if (text.includes('sif') || text.includes('shift') || text.includes('kode')) colShift = c;
        else if (text.includes('mesin') || text.includes('machine')) colMachines = c;
        else if (text.includes('catatan') || text.includes('notes')) colNotes = c;
      }
      if (colDate !== -1 && colName !== -1 && colShift !== -1) {
        headerIdx = r;
        break;
      }
    }

    // Default fallback columns
    if (colDate === -1) colDate = 0;
    if (colName === -1) colName = 1;
    if (colShift === -1) colShift = 2;

    const assignments: ShiftAssignment[] = [];
    const previewList: ImportPreviewItem[] = [];
    const unmatchedNurses: Set<string> = new Set();
    const matchedNurseIds: Set<number> = new Set();
    const workingNurses = [...nurses];
    const newNursesCreated: Nurse[] = [];
    let nextNurseId = (workingNurses.length > 0 ? Math.max(...workingNurses.map((n) => n.id)) : 0) + 1;
    const shiftCounts = { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 };

    for (let r = headerIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length <= Math.max(colDate, colName, colShift)) continue;

      const rawDate = String(row[colDate] || '').trim();
      const rawName = String(row[colName] || '').trim();
      const rawShift = String(row[colShift] || '').trim();
      const rawMachines = colMachines !== -1 ? String(row[colMachines] || '').trim() : '';
      const rawNotes = colNotes !== -1 ? String(row[colNotes] || '').trim() : '';

      if (
        !rawDate ||
        !rawName ||
        isRecapOrSummaryIdentifier(rawName) ||
        isBedOrMachineIdentifier(rawName) ||
        isInvalidNurseAccount({ name: rawName, id: '' })
      ) continue;

      // Normalize date to YYYY-MM-DD
      const normalizedDate = this.normalizeDateString(rawDate, targetMonth);
      if (!normalizedDate) continue;

      let matchedNurse = this.matchNurse(rawName, workingNurses);
      if (!matchedNurse) {
        if (
          isRecapOrSummaryIdentifier(rawName) ||
          isBedOrMachineIdentifier(rawName) ||
          isInvalidNurseAccount({ name: rawName, id: '' })
        ) {
          continue;
        }
        matchedNurse = {
          id: nextNurseId++,
          name: rawName,
          nip: '',
          phone: '',
          role: 'PELAKSANA',
          isActive: true,
          defaultOffDay: null,
          skillLevel: 'Senior',
          specialDuty: null,
        };
        workingNurses.push(matchedNurse);
        newNursesCreated.push(matchedNurse);
      }

      matchedNurseIds.add(matchedNurse.id);
      const shiftType = this.normalizeShiftCode(rawShift);

      if (shiftType === 'PAGI') shiftCounts.pagi++;
      else if (shiftType === 'SIANG') shiftCounts.siang++;
      else if (shiftType === 'LIBUR') shiftCounts.libur++;
      else if (shiftType === 'CUTI') shiftCounts.cuti++;
      else if (shiftType === 'SAKIT') shiftCounts.sakit++;
      else shiftCounts.other++;

      // Parse machine IDs if explicitly provided (e.g. "A01, A02", "C01", "B05", "M-01")
      const parsedMachineIds: number[] = [];
      if (rawMachines) {
        const parts = rawMachines.split(/[;,|\t ]+/).map((s) => s.trim()).filter(Boolean);
        parts.forEach((p) => {
          const cleanP = p.toUpperCase().replace(/[^A-Z0-9]/g, '');
          const matchedByCode = machines.find(
            (m) =>
              m.code.toUpperCase().replace(/[^A-Z0-9]/g, '') === cleanP ||
              m.name.toUpperCase().replace(/[^A-Z0-9]/g, '') === cleanP
          );
          if (matchedByCode) {
            if (!parsedMachineIds.includes(matchedByCode.id)) {
              parsedMachineIds.push(matchedByCode.id);
            }
            return;
          }

          const mNum = parseInt(p.replace(/[^0-9]/g, ''), 10);
          if (!isNaN(mNum)) {
            const matchedById = machines.find((m) => m.id === mNum);
            if (matchedById && !parsedMachineIds.includes(matchedById.id)) {
              parsedMachineIds.push(matchedById.id);
            }
          }
        });
      }

      const assignmentId = `asg-${normalizedDate}-${matchedNurse.id}`;
      const assignment: ShiftAssignment = {
        id: assignmentId,
        date: normalizedDate,
        shiftType,
        nurseId: matchedNurse.id,
        nurseName: matchedNurse.name,
        nursePhone: matchedNurse.phone || '',
        assignedMachineIds: parsedMachineIds,
        isLeader: matchedNurse.role === 'KATIM' || matchedNurse.role === 'KARU',
        isWhatsAppSent: false,
        notes: rawNotes,
        specialDuty: matchedNurse.specialDuty || null,
      };

      assignments.push(assignment);

      if (previewList.length < 60) {
        previewList.push({
          date: normalizedDate,
          nurseId: matchedNurse.id,
          nurseName: matchedNurse.name,
          nursePhone: matchedNurse.phone,
          shiftType,
          rawShiftCode: rawShift,
          assignedMachineIds: parsedMachineIds,
          isLeader: assignment.isLeader,
          notes: rawNotes,
          isMatched: true,
        });
      }
    }

    let finalAssignments = assignments;
    if (autoAllocateMachines && assignments.some((a) => a.assignedMachineIds.length === 0)) {
      finalAssignments = FairSchedulerEngine.reallocateMonthlyMachinesPreservingShifts(
        targetMonth,
        assignments,
        workingNurses,
        machines,
        { rotateBays: true, consecutiveIsolationProtection: true }
      );
    }

    return {
      isSuccess: assignments.length > 0,
      message:
        assignments.length > 0
          ? `Berhasil mengimpor ${assignments.length} baris jadwal untuk ${matchedNurseIds.size} perawat.${
              newNursesCreated.length > 0 ? ` Termasuk ${newNursesCreated.length} perawat baru didaftarkan.` : ''
            }`
          : 'Gagal mengimpor daftar jadwal.',
      monthString: targetMonth,
      totalRows: rows.length,
      detectedNursesCount: matchedNurseIds.size,
      unmatchedNurses: Array.from(unmatchedNurses),
      newNursesCreated,
      daysCount: new Set(assignments.map((a) => a.date)).size,
      shiftCounts,
      assignments: finalAssignments,
      previewList,
    };
  }

  /**
   * Normalizes various date inputs into YYYY-MM-DD.
   */
  private static normalizeDateString(rawDate: string, targetMonth: string): string | null {
    if (!rawDate) return null;
    const clean = rawDate.trim();

    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return clean;
    }

    // DD/MM/YYYY or DD-MM-YYYY
    const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (dmy) {
      const d = dmy[1].padStart(2, '0');
      const m = dmy[2].padStart(2, '0');
      const y = dmy[3];
      return `${y}-${m}-${d}`;
    }

    // Just Day number "1" .. "31"
    const justDay = parseInt(clean, 10);
    if (!isNaN(justDay) && justDay >= 1 && justDay <= 31) {
      const [yearStr, monthStr] = targetMonth.split('-');
      return `${yearStr}-${monthStr}-${String(justDay).padStart(2, '0')}`;
    }

    // Standard JavaScript parseable
    const parsed = new Date(clean);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }

    return null;
  }

  /**
   * Parses delimited text (TSV from Google Sheets / Excel clipboard, CSV, or Semicolon CSV)
   * while preserving quotes, commas inside titles, and trailing empty cells.
   */
  private static parseDelimitedText(text: string, delimiter: string): string[][] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentCell = '';
    let inQuotes = false;

    const cleanText = text.replace(/^\uFEFF/, ''); // Strip UTF-8 BOM if present

    for (let i = 0; i < cleanText.length; i++) {
      const ch = cleanText[i];
      const next = cleanText[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          currentCell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          currentCell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(currentCell.trim());
          currentCell = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(currentCell.trim());
          rows.push(currentRow);
          currentRow = [];
          currentCell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          currentRow.push(currentCell.trim());
          rows.push(currentRow);
          currentRow = [];
          currentCell = '';
        } else {
          currentCell += ch;
        }
      }
    }

    if (currentCell.length > 0 || currentRow.length > 0) {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
    }

    return rows;
  }

  /**
   * Parses Raw CSV / TSV text (e.g. pasted directly from Google Sheets or Excel clipboard).
   */
  static async parseCsvOrTsvText(
    text: string,
    targetMonth: string,
    nurses: Nurse[],
    machines: Machine[],
    autoAllocateMachines: boolean = true
  ): Promise<ImportParseResult> {
    if (!text || !text.trim()) {
      return {
        isSuccess: false,
        message: 'Teks salinan jadwal masih kosong.',
        monthString: targetMonth,
        totalRows: 0,
        detectedNursesCount: 0,
        unmatchedNurses: [],
        daysCount: 0,
        shiftCounts: { pagi: 0, siang: 0, libur: 0, cuti: 0, sakit: 0, other: 0 },
        assignments: [],
        previewList: [],
      };
    }

    // Determine delimiter (Google Sheets / Excel copy-paste always uses Tab '\t')
    const sampleLines = text.split(/\r?\n/).slice(0, 5).join('\n');
    let delimiter = ',';
    if (sampleLines.includes('\t')) delimiter = '\t';
    else if (sampleLines.includes(';') && !sampleLines.includes(',')) delimiter = ';';

    const rawRows = this.parseDelimitedText(text, delimiter);

    return this.parseRawMatrixOrList(rawRows, targetMonth, nurses, machines, autoAllocateMachines);
  }

  /**
   * Generates a downloadable Excel (.xlsx) Template for Monthly Schedule.
   */
  static async downloadExcelTemplate(monthStr: string, nurses: Nurse[]): Promise<void> {
    const XLSX = await getXLSX();
    const activeNurses = nurses.filter((n) => n.isActive);
    const parts = monthStr.split('-');
    const year = parseInt(parts[0], 10) || new Date().getFullYear();
    const month = parseInt(parts[1], 10) || (new Date().getMonth() + 1);
    const daysInMonth = new Date(year, month, 0).getDate();

    // 1. Headers
    const headers = ['No', 'Nama Staff', 'NIP', 'Peran'];
    for (let d = 1; d <= daysInMonth; d++) {
      headers.push(String(d));
    }

    // 2. Rows with prefilled staff list
    const dataRows: (string | number)[][] = [headers];

    activeNurses.forEach((nurse, idx) => {
      const roleLabel =
        nurse.staffRole === 'dokter'
          ? 'Dokter'
          : nurse.role === 'KARU'
            ? 'Karu'
            : nurse.role === 'KATIM'
              ? 'Katim'
              : 'Pelaksana';
      const row: (string | number)[] = [
        idx + 1,
        nurse.name,
        nurse.nip || '-',
        roleLabel,
      ];

      // Sample mock rotation (P, S, L, P, S, L)
      for (let d = 1; d <= daysInMonth; d++) {
        const sampleCode = d % 3 === 1 ? 'P' : d % 3 === 2 ? 'S' : 'L';
        row.push(sampleCode);
      }
      dataRows.push(row);
    });

    // 3. Create Workbook & Worksheet
    const worksheet = XLSX.utils.aoa_to_sheet(dataRows);
    
    // Set column widths
    const colWidths = [
      { wch: 5 },  // No
      { wch: 25 }, // Nama
      { wch: 18 }, // NIP
      { wch: 14 }, // Peran
    ];
    for (let d = 1; d <= daysInMonth; d++) {
      colWidths.push({ wch: 4 });
    }
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, `Jadwal HD ${monthStr}`);

    // 4. Download file
    XLSX.writeFile(workbook, `Template_Jadwal_HD_${monthStr}.xlsx`);
  }
}
