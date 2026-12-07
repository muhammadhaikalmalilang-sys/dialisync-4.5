import React, { useState, useEffect } from 'react';
import { AppSettings } from '../types';
import { X, Building2, UserCheck, ShieldCheck, ShieldAlert, Save, Sliders } from 'lucide-react';

interface UnitSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSaveSettings: (newSettings: AppSettings) => void;
  pinProtected?: boolean;
}

export const UnitSettingsModal: React.FC<UnitSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
  pinProtected = false,
}) => {
  const [hospitalName, setHospitalName] = useState(settings.hospitalName);
  const [roomName, setRoomName] = useState(settings.roomName);
  const [headNurseName, setHeadNurseName] = useState(settings.headNurseName);
  const [headNursePhone, setHeadNursePhone] = useState(settings.headNursePhone);
  const [minNursesPerShift, setMinNursesPerShift] = useState<number>(settings.minNursesPerShift || 4);
  const [maxConsecutiveWorkDays, setMaxConsecutiveWorkDays] = useState<number>(
    settings.maxConsecutiveWorkDays || 6
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHospitalName(settings.hospitalName);
      setRoomName(settings.roomName);
      setHeadNurseName(settings.headNurseName);
      setHeadNursePhone(settings.headNursePhone);
      setMinNursesPerShift(settings.minNursesPerShift || 4);
      setMaxConsecutiveWorkDays(settings.maxConsecutiveWorkDays || 6);
      setErrorMsg(null);
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHospital = hospitalName.trim();
    const cleanRoom = roomName.trim();
    const cleanHeadName = headNurseName.trim();
    const cleanHeadPhone = headNursePhone.trim();

    if (!cleanHospital || !cleanRoom || !cleanHeadName) {
      setErrorMsg('Nama rumah sakit, unit/ruangan, dan nama Kepala Ruangan wajib diisi.');
      return;
    }

    const parsedMinNurses = Math.max(1, Math.min(30, Number(minNursesPerShift) || 4));
    const parsedMaxDays = Math.max(1, Math.min(14, Number(maxConsecutiveWorkDays) || 6));

    onSaveSettings({
      ...settings,
      hospitalName: cleanHospital,
      roomName: cleanRoom,
      headNurseName: cleanHeadName,
      headNursePhone: cleanHeadPhone,
      minNursesPerShift: parsedMinNurses,
      maxConsecutiveWorkDays: parsedMaxDays,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden text-slate-800">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-500/20 border border-teal-400/40 flex items-center justify-center text-teal-300">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">Pengaturan Unit &amp; Keamanan</h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Konfigurasi identitas ruangan, Kepala Ruangan, dan aturan shift
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
            aria-label="Tutup modal pengaturan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* PIN Protection Status Banner */}
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              pinProtected
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            {pinProtected ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="font-bold">
                Kunci Akses PIN Server:{' '}
                <span className={pinProtected ? 'text-emerald-700' : 'text-amber-700'}>
                  {pinProtected ? 'Aktif' : 'Belum Diatur'}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-85">
                {pinProtected
                  ? 'Semua akses baca/tulis data dilindungi PIN pribadi melalui environment variable server (APP_ACCESS_PIN).'
                  : 'Tambahkan APP_ACCESS_PIN pada Environment Variables Vercel / .env lalu redeploy agar workspace ini meminta PIN sebelum terbuka.'}
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-teal-600" />
              <span>Identitas Rumah Sakit &amp; Ruangan</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Rumah Sakit</label>
                <input
                  type="text"
                  value={hospitalName}
                  onChange={(e) => setHospitalName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Unit / Ruangan</label>
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-teal-600" />
              <span>Kontak Kepala Ruangan (WhatsApp Rekap)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kepala Ruangan</label>
                <input
                  type="text"
                  value={headNurseName}
                  onChange={(e) => setHeadNurseName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">No. WhatsApp Karu</label>
                <input
                  type="tel"
                  value={headNursePhone}
                  onChange={(e) => setHeadNursePhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Parameter Penjadwalan Shift
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Minimal Perawat / Shift</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={minNursesPerShift}
                  onChange={(e) => setMinNursesPerShift(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Maks. Hari Kerja Berturut</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={maxConsecutiveWorkDays}
                  onChange={(e) => setMaxConsecutiveWorkDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Pengaturan</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
