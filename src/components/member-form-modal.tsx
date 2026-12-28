"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createMember, updateMember, MemberFormData } from "@/app/actions/member";
import { inputClass } from "@/components/ui/data-tools";
import { FormField } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary, useMountedOverlay } from "@/components/ui/overlay";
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
  const overlay = useMountedOverlay(onClose);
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
      overlay.onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan data";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Overlay
      {...overlay}
      busy={loading}
      title={isEditing ? "Ubah data member" : "Tambah member"}
      description={
        isEditing ? undefined : "Member baru langsung mendapat bonus pendaftaran 10 poin."
      }
      footer={
        <>
          <button
            type="button"
            className={btnSecondary}
            disabled={loading}
            onClick={overlay.onClose}
          >
            Batal
          </button>
          <button type="submit" form="form-member" className={btnPrimary} disabled={loading}>
            {loading && <Loader2 size={16} className="animate-spin" />}
            {isEditing ? "Simpan perubahan" : "Daftarkan member"}
          </button>
        </>
      }
    >
      <form id="form-member" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-[12px] bg-[var(--badbg)] px-3.5 py-2.5 text-[13px] font-semibold text-[var(--bad)]"
          >
            {error}
          </p>
        )}
        <FormField label="Nama lengkap">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Budi Santoso"
            required
            autoFocus
            className={inputClass}
          />
        </FormField>
        <FormField label="Nomor WhatsApp">
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="081234567890"
            required
            className={inputClass}
          />
          {phone && (
            <small className="text-[12px] font-normal text-[var(--mut)]">
              Disimpan sebagai <span className="tabular-nums">{normalizePhone(phone)}</span>
            </small>
          )}
        </FormField>
        <FormField label="Email Google" hint="Dipakai member untuk masuk ke portal.">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="contoh@gmail.com"
            className={inputClass}
          />
        </FormField>
        <label className="flex cursor-pointer items-start gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-3">
          <input
            type="checkbox"
            checked={waOptIn}
            onChange={(e) => setWaOptIn(e.target.checked)}
            className="mt-0.5 size-[18px] shrink-0 accent-[var(--brand)]"
          />
          <span>
            <b className="block text-[13.5px]">Bersedia menerima pesan WhatsApp</b>
            <span className="text-[12.5px] text-[var(--mut)]">
              Pengingat poin dan ajakan kembali dari outlet.
            </span>
          </span>
        </label>
      </form>
    </Overlay>
  );
}
