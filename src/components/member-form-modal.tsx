"use client";

import { useState } from "react";
import { X, UserPlus, Save, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createMember, updateMember, MemberFormData } from "@/app/actions/member";
import { normalizePhone } from "@/lib/phone";

interface MemberFormModalProps {
  initialData?: {
    id: string;
    name: string;
    phone: string;
    email?: string | null;
    waOptIn?: boolean;
  } | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function MemberFormModal({ initialData, onClose, onSuccess }: MemberFormModalProps) {
  const isEditing = !!initialData?.id;
  const [name, setName] = useState(initialData?.name || "");
  const [phone, setPhone] = useState(initialData?.phone || "");
  const [email, setEmail] = useState(initialData?.email || "");
  const [waOptIn, setWaOptIn] = useState(initialData?.waOptIn ?? false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const data: MemberFormData = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        waOptIn,
      };

      if (isEditing && initialData?.id) {
        await updateMember(initialData.id, data);
        toast.success(`Data member ${name} berhasil diperbarui`);
      } else {
        const res = await createMember(data);
        toast.success(`Member baru ${res.member.name} (${res.member.code}) berhasil didaftarkan + 10 Poin Bonus!`);
      }

      onSuccess();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan data";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 min-[380px]:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-100 max-h-[92dvh] overflow-y-auto">
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-2 px-4 min-[380px]:px-6 py-3.5 border-b border-gray-100 sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2 min-w-0">
            <UserPlus className="text-kopi-green shrink-0" size={20} />
            <h2 className="font-semibold text-gray-900 truncate">
              {isEditing ? "Edit Data Member" : "Tambah Member Baru"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form member"
            className="w-10 h-10 min-w-[40px] min-h-[40px] flex items-center justify-center text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 min-[380px]:p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-kopi-coral bg-red-50 rounded-lg border border-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
              Nama Lengkap <span className="text-kopi-coral">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              required
              autoFocus
              className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-900 text-sm focus:ring-2 focus:ring-kopi-green focus:border-transparent transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
              Nomor WhatsApp / HP <span className="text-kopi-coral">*</span>
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Contoh: 081234567890 atau 628..."
              required
              className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-900 text-sm focus:ring-2 focus:ring-kopi-green focus:border-transparent transition-colors"
            />
            {phone && (
              <p className="text-[11px] text-gray-500 mt-1">
                Format tersimpan: <span className="font-mono font-medium">{normalizePhone(phone)}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
              Email Google (Wajib) <span className="text-kopi-coral">*</span>
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contoh@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-900 text-sm focus:ring-2 focus:ring-kopi-green focus:border-transparent transition-colors"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Wajib diisi agar member dapat langsung masuk ke portal menggunakan akun Google ini.
            </p>
          </div>

          <div className="pt-2">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={waOptIn}
                onChange={(e) => setWaOptIn(e.target.checked)}
                className="mt-1 h-4 w-4 rounded-sm border-gray-300 text-kopi-green focus:ring-kopi-green shrink-0"
              />
              <span className="text-xs text-gray-600 leading-tight">
                Member bersedia menerima pesan WhatsApp (pengingat poin &amp; ajakan kembali ngopi dari Kopi Nuri).
              </span>
            </label>
          </div>

          {!isEditing && (
            <div className="p-3 bg-kopi-green/5 rounded-lg text-xs text-kopi-green">
              🎁 Member baru otomatis mendapatkan <strong>10 Poin Bonus Pendaftaran</strong>.
            </div>
          )}

          {/* Tombol Aksi */}
          <div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="min-h-[42px] flex items-center gap-2 px-5 py-2 bg-kopi-green hover:bg-kopi-green/90 text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Save size={16} />
                  {isEditing ? "Simpan Perubahan" : "Daftarkan Member"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

