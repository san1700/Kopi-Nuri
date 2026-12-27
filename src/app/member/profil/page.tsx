"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, LogOut, MessageCircle, Moon, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { getMemberHome, updateMemberProfile } from "@/app/actions/member-portal";
import {
  Field,
  FormAlert,
  SEGMENTS,
  type Segment,
  Switch,
  inputClass,
} from "@/components/member/form-parts";
import { LoadFailed, MemberPage, memberCard } from "@/components/member/parts";
import { signOutMember } from "@/components/member/sign-out";
import { useCached } from "@/components/member/use-cached";
import { setTheme, useTheme } from "@/components/ui/appearance";
import { DetailRow, notchCardClass, notchHeaderClass } from "@/components/ui/data-tools";
import { LeaveGuard } from "@/components/ui/leave-guard";
import { ConfirmDialog, btnPrimary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";
import { formatTanggal, getMemberInitials } from "@/lib/format";

interface Profile {
  name: string;
  memberCode: string;
  phone: string;
  email: string | null;
  segment: Segment | null;
  waOptIn: boolean;
  createdAt: string | Date;
}
type Draft = { name: string; phone: string; segment: Segment | ""; waOptIn: boolean };

const draftOf = (p: Profile): Draft => ({
  name: p.name,
  phone: p.phone,
  segment: p.segment ?? "",
  waOptIn: p.waOptIn,
});

const CHANGE_LABELS: Record<keyof Draft, string> = {
  name: "Nama",
  phone: "Nomor WhatsApp",
  segment: "Status",
  waOptIn: "Info lewat WhatsApp",
};

function show(key: keyof Draft, draft: Draft): string {
  if (key === "segment") return draft.segment ? SEGMENTS[draft.segment] : "Belum diisi";
  if (key === "waOptIn") return draft.waOptIn ? "Aktif" : "Mati";
  return draft[key].trim();
}

function save(draft: Draft) {
  const fd = new FormData();
  fd.set("name", draft.name.trim());
  fd.set("phone", draft.phone.trim());
  fd.set("segment", draft.segment);
  fd.set("waOptIn", String(draft.waOptIn));
  return updateMemberProfile(fd).catch(() => ({
    success: false as const,
    error: "Profil belum tersimpan. Periksa koneksi, lalu coba lagi.",
  }));
}

export default function ProfilPage() {
  const [profile, setProfile] = useCached<Profile | null>("profil", null);
  const [outlet, setOutlet] = useCached("outlet", "");
  const [failed, setFailed] = useState(false);
  // null berarti belum ada yang diubah, jadi isian mengikuti data tersimpan
  const [edited, setEdited] = useState<Draft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const dark = useTheme() === "dark";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await getMemberHome().catch(() => null);
    if (result?.data) {
      setProfile(result.data.member);
      setOutlet(result.data.branch?.name ?? "-");
    }
    setFailed(!result?.data);
  }, [setProfile, setOutlet]);

  useEffect(() => {
    const id = setTimeout(load);
    return () => clearTimeout(id);
  }, [load]);

  if (!profile) {
    return (
      <MemberPage title="Profil">
        <div className={memberCard}>
          {failed ? <LoadFailed onRetry={load} /> : <ListSkeleton rows={6} />}
        </div>
      </MemberPage>
    );
  }

  const saved = draftOf(profile);
  const draft = edited ?? saved;
  const changes = (Object.keys(CHANGE_LABELS) as Array<keyof Draft>).filter(
    (key) => show(key, draft) !== show(key, saved)
  );
  const dirty = changes.length > 0;

  function edit(change: Partial<Draft>) {
    setError("");
    setEdited({ ...draft, ...change });
  }

  function review(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !dirty) return;
    const problem =
      draft.name.trim().length < 2
        ? "Nama minimal 2 karakter."
        : draft.phone.replace(/\D/g, "").length < 8
          ? "Nomor WhatsApp minimal 8 digit."
          : !draft.segment
            ? "Pilih status kamu."
            : "";
    setError(problem);
    if (problem) window.scrollTo({ top: 0, behavior: "smooth" });
    else setConfirming(true);
  }

  async function submit() {
    setBusy(true);
    const result = await save(draft);
    if (result.success) {
      await load();
      setEdited(null);
      toast.success("Profil disimpan");
    } else {
      setError(result.error || "Profil gagal disimpan.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setConfirming(false);
    setBusy(false);
  }

  async function logout() {
    setBusy(true);
    try {
      await signOutMember(() => setEdited(null));
    } catch {
      toast.error("Belum bisa keluar. Periksa koneksi, lalu coba lagi.");
      setBusy(false);
    }
  }

  const menuClass =
    "flex min-h-[52px] w-full items-center gap-3 text-left text-[15px] font-semibold cursor-pointer hover:text-[var(--brand)]";

  return (
    <MemberPage
      title="Profil"
      action={
        <button
          type="submit"
          form="profil-form"
          disabled={busy || !dirty}
          className={`${btnPrimary} shrink-0`}
        >
          Simpan
        </button>
      }
    >
      <section className={`${notchCardClass} content-enter pb-1!`}>
        <span aria-hidden="true" className="notch-corner">
          <UserRound size={18} />
        </span>
        <div className={`mb-4 flex items-center gap-3 ${notchHeaderClass}`}>
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--sand)] text-[14px] font-bold"
          >
            {getMemberInitials(profile.name)}
          </span>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold leading-snug break-words">{profile.name}</h2>
            <p className="font-mono text-[13px] text-[var(--mut)] select-all">
              {profile.memberCode}
            </p>
          </div>
        </div>
        <form id="profil-form" onSubmit={review} noValidate>
          <FormAlert>{error}</FormAlert>
          <Field label="Nama lengkap">
            <input
              className={inputClass}
              value={draft.name}
              autoComplete="name"
              onChange={(e) => edit({ name: e.target.value })}
            />
          </Field>
          <Field label="Nomor WhatsApp" hint="Dipakai kasir untuk mencari kartumu.">
            <input
              type="tel"
              className={inputClass}
              value={draft.phone}
              autoComplete="tel"
              placeholder="081234567890"
              onChange={(e) => edit({ phone: e.target.value })}
            />
          </Field>
          <Field label="Status">
            <select
              className={inputClass}
              value={draft.segment}
              onChange={(e) => edit({ segment: e.target.value as Segment })}
            >
              <option value="" disabled>
                Pilih status
              </option>
              {Object.entries(SEGMENTS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex min-h-[44px] items-center justify-between gap-4">
            <span id="wa-label" className="text-[14px] font-semibold">
              Info poin dan promo lewat WhatsApp
            </span>
            <Switch
              labelledBy="wa-label"
              checked={draft.waOptIn}
              onChange={(waOptIn) => edit({ waOptIn })}
            />
          </div>
        </form>
        <dl className="mt-3 divide-y divide-[var(--line)] border-t border-[var(--line)] text-[15px]">
          <DetailRow label="Akun Google">{profile.email ?? "-"}</DetailRow>
          <DetailRow label="Outlet">{outlet}</DetailRow>
          <DetailRow label="Member sejak">{formatTanggal(profile.createdAt)}</DetailRow>
        </dl>
      </section>

      <ul className={`${memberCard} mt-3 divide-y divide-[var(--line)]`}>
        <li className="flex min-h-[52px] items-center gap-3 text-[15px] font-semibold">
          <Moon size={20} aria-hidden="true" />
          <span id="theme-label" className="flex-1">
            Tema gelap
          </span>
          <Switch
            labelledBy="theme-label"
            checked={dark}
            onChange={(on) => setTheme(on ? "dark" : "light")}
          />
        </li>
        <li>
          <Link href="/member/chat" className={menuClass}>
            <MessageCircle size={20} aria-hidden="true" />
            <span className="flex-1">Tanya dan beri masukan</span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <Link href="/member/kebijakan" className={menuClass}>
            <ShieldCheck size={20} aria-hidden="true" />
            <span className="flex-1">Syarat dan privasi</span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <button type="button" className={menuClass} onClick={() => setLeaving(true)}>
            <LogOut size={20} aria-hidden="true" />
            Keluar
          </button>
        </li>
      </ul>

      <LeaveGuard dirty={dirty} />

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={submit}
        busy={busy}
        title="Simpan perubahan profil?"
        confirmLabel="Ya, simpan"
      >
        <dl className="divide-y divide-[var(--line)] text-[15px]">
          {changes.map((key) => (
            <DetailRow key={key} label={CHANGE_LABELS[key]}>
              {show(key, draft)}
            </DetailRow>
          ))}
        </dl>
      </ConfirmDialog>

      <ConfirmDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        onConfirm={logout}
        busy={busy}
        title="Keluar dari akun?"
        description="Poin dan voucher tetap aman. Masuk lagi kapan saja dengan akun Google yang sama."
        confirmLabel="Keluar"
      />
    </MemberPage>
  );
}
