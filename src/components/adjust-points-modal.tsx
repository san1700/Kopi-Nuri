"use client";

import { useState } from "react";
import { Loader2, Minus, Plus, Search } from "lucide-react";
import { findMemberForCashier } from "@/app/actions/transaction";
import { adjustMemberPoints } from "@/app/actions/adjust";
import { DetailRow, inputClass } from "@/components/ui/data-tools";
import { FormField } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary, useMountedOverlay } from "@/components/ui/overlay";
import { toast } from "sonner";

interface AdjustPointsModalProps {
  onClose: () => void;
  onSuccess: () => void;
  initialMember?: {
    id: string;
    code: string;
    name: string;
    balance: number;
  };
}

export function AdjustPointsModal({
  onClose,
  onSuccess,
  initialMember,
}: AdjustPointsModalProps) {
  const overlay = useMountedOverlay(onClose);

  // Member Search State
  const [memberQuery, setMemberQuery] = useState("");
  const [searchingMember, setSearchingMember] = useState(false);
  const [selectedMember, setSelectedMember] = useState<{
    id: string;
    code: string;
    name: string;
    phone: string;
    balance: number;
  } | null>(initialMember ? { ...initialMember, phone: "" } : null);

  // Adjustment Form State
  const [pointsType, setPointsType] = useState<"ADD" | "SUBTRACT">("ADD");
  const [pointsInput, setPointsInput] = useState<string>("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Cari member
  async function handleSearchMember() {
    if (!memberQuery.trim()) {
      toast.error("Ketik kode member atau nomor HP terlebih dahulu");
      return;
    }
    setSearchingMember(true);
    try {
      const res = await findMemberForCashier(memberQuery.trim());
      if (res.success && res.member) {
        setSelectedMember({
          id: res.member.id,
          code: res.member.code,
          name: res.member.name,
          phone: res.member.phone,
          balance: res.member.balance,
        });
        toast.success(`Member ditemukan: ${res.member.name}`);
      } else {
        toast.error(res.error || "Member tidak ditemukan");
        setSelectedMember(null);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal mencari member");
      setSelectedMember(null);
    } finally {
      setSearchingMember(false);
    }
  }

  const rawPoints = parseInt(pointsInput, 10) || 0;
  const deltaPoints = pointsType === "ADD" ? rawPoints : -rawPoints;
  const currentBalance = selectedMember?.balance ?? 0;
  const previewBalance = currentBalance + deltaPoints;
  const isNegativeBalance = previewBalance < 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember) {
      toast.error("Pilih member terlebih dahulu");
      return;
    }

    if (rawPoints <= 0) {
      toast.error("Nilai poin harus lebih besar dari 0");
      return;
    }

    if (!reason.trim() || reason.trim().length < 3) {
      toast.error("Alasan koreksi wajib diisi (minimal 3 karakter)");
      return;
    }

    if (isNegativeBalance) {
      toast.error(
        `Pengurangan poin ditolak: Saldo tidak boleh negatif (estimasi saldo: ${previewBalance})`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await adjustMemberPoints({
        memberId: selectedMember.id,
        points: deltaPoints,
        reason: reason.trim(),
      });

      if (res.success) {
        toast.success(
          `Koreksi poin berhasil disimpan! Saldo baru ${selectedMember.name}: ${res.newBalance} poin.`
        );
        onSuccess();
        overlay.onClose();
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan koreksi poin");
    } finally {
      setSubmitting(false);
    }
  }

  const poin = (n: number) => `${n.toLocaleString("id-ID")} poin`;

  return (
    <Overlay
      {...overlay}
      busy={submitting}
      title="Koreksi poin"
      description="Perubahan saldo langsung berlaku dan alasannya tercatat di log audit."
      footer={
        <>
          <button
            type="button"
            className={btnSecondary}
            disabled={submitting}
            onClick={overlay.onClose}
          >
            Batal
          </button>
          <button
            type="submit"
            form="form-koreksi"
            className={btnPrimary}
            disabled={
              submitting ||
              !selectedMember ||
              rawPoints <= 0 ||
              reason.trim().length < 3 ||
              isNegativeBalance
            }
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            Simpan koreksi
          </button>
        </>
      }
    >
      <form id="form-koreksi" onSubmit={handleSubmit} className="space-y-4">
        {!initialMember && (
          <FormField label="Cari member">
            <span className="flex gap-2">
              <input
                type="search"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSearchMember();
                  }
                }}
                placeholder="Kode member atau nomor HP"
                autoFocus
                className={inputClass}
              />
              <button
                type="button"
                onClick={handleSearchMember}
                disabled={searchingMember}
                className={`${btnSecondary} shrink-0`}
              >
                {searchingMember ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Search size={16} />
                )}
                Cari
              </button>
            </span>
          </FormField>
        )}

        {selectedMember && (
          <div className="flex items-center justify-between gap-3 rounded-[14px] bg-[var(--bg)] px-4 py-3">
            <div className="min-w-0">
              <b className="block truncate text-[14px]">{selectedMember.name}</b>
              <span className="text-[12.5px] text-[var(--mut)]">{selectedMember.code}</span>
            </div>
            <div className="shrink-0 text-right">
              <span className="block text-[12.5px] text-[var(--mut)]">Saldo</span>
              <b className="text-[14px] tabular-nums">{poin(currentBalance)}</b>
            </div>
          </div>
        )}

        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Jenis koreksi</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["ADD", "Tambah", Plus],
                ["SUBTRACT", "Kurangi", Minus],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={pointsType === value}
                onClick={() => setPointsType(value)}
                className={pointsType === value ? btnPrimary : btnSecondary}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
        </fieldset>

        <FormField label="Jumlah poin">
          <input
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={pointsInput}
            onChange={(e) => setPointsInput(e.target.value)}
            placeholder="50"
            required
            className={inputClass}
          />
        </FormField>

        <FormField label="Alasan" hint="Minimal 3 karakter">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Contoh: kompensasi pesanan terlambat"
            rows={3}
            required
            className={`${inputClass} py-2.5 leading-relaxed`}
          />
        </FormField>

        {selectedMember && rawPoints > 0 && (
          <div aria-live="polite">
            <dl className="divide-y divide-[var(--line)] rounded-[14px] bg-[var(--bg)] px-4">
              <DetailRow label="Koreksi">
                <span className="tabular-nums">
                  {deltaPoints > 0 ? "+" : ""}
                  {poin(deltaPoints)}
                </span>
              </DetailRow>
              <DetailRow label="Saldo setelah koreksi">
                <span
                  className={`tabular-nums ${isNegativeBalance ? "text-[var(--bad)]" : "text-[var(--brand)]"}`}
                >
                  {poin(previewBalance)}
                </span>
              </DetailRow>
            </dl>
            {isNegativeBalance && (
              <p className="mt-2 text-[13px] font-semibold text-[var(--bad)]">
                Saldo tidak boleh kurang dari 0. Paling banyak dikurangi {poin(currentBalance)}.
              </p>
            )}
          </div>
        )}
      </form>
    </Overlay>
  );
}
