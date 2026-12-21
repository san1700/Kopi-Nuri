"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  getMemberHome,
  updateMemberProfile,
  logoutMember,
} from "@/app/actions/member-portal";
import { BottomNav } from "@/components/member/bottom-nav";
import { toast } from "sonner";
import {
  Loader2,
  LogOut,
  User,
  MessageCircle,
  Lock,
} from "lucide-react";

type MemberSegmentValue = "MAHASISWA" | "PELAJAR" | "PEKERJA" | "UMUM";

const SEGMENT_OPTIONS: { value: MemberSegmentValue; label: string }[] = [
  { value: "MAHASISWA", label: "Mahasiswa" },
  { value: "PELAJAR", label: "Pelajar" },
  { value: "PEKERJA", label: "Pekerja" },
  { value: "UMUM", label: "Umum" },
];

interface ProfileData {
  member: {
    id: string;
    name: string;
    memberCode: string;
    phone: string;
    email: string | null;
    segment: MemberSegmentValue | null;
    waOptIn: boolean;
    createdAt: string | Date;
    source: string;
  };
}

function formatDate(d: string | Date) {
  return new Date(d).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function ProfilPage() {
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // Profile form state
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [segment, setSegment] = useState<MemberSegmentValue | "">("");
  const [waOptIn, setWaOptIn] = useState(true);

  useEffect(() => {
    getMemberHome().then((result) => {
      if (result.success && result.data) {
        const m = (result.data as { member: ProfileData["member"] }).member;
        setData({ member: m });
        setName(m.name);
        setPhone(m.phone);
        setSegment(m.segment ?? "");
        setWaOptIn(m.waOptIn);
      }
      setLoading(false);
    });
  }, []);

  function handleSaveProfile() {
    if (!name.trim() || name.trim().length < 2) {
      toast.error("Nama minimal 2 karakter");
      return;
    }
    const digits = phone.replace(/\D/g, "");
    if (!digits || digits.length < 8) {
      toast.error("Nomor WhatsApp minimal 8 digit");
      return;
    }
    if (!segment) {
      toast.error("Status wajib dipilih");
      return;
    }
    startTransition(async () => {
      const fd = new FormData();
      fd.set("name", name.trim());
      fd.set("phone", phone.trim());
      fd.set("segment", segment);
      fd.set("waOptIn", waOptIn ? "true" : "false");

      const result = await updateMemberProfile(fd);
      if (result.success) {
        toast.success("Profil berhasil diperbarui");
        const refreshed = await getMemberHome();
        if (refreshed.success && refreshed.data) {
          const m = (refreshed.data as { member: ProfileData["member"] }).member;
          setData({ member: m });
          setName(m.name);
          setPhone(m.phone);
          setSegment(m.segment ?? "");
          setWaOptIn(m.waOptIn);
        }
      } else {
        toast.error(result.error || "Gagal memperbarui profil");
      }
    });
  }

  function handleLogout() {
    startTransition(async () => {
      await logoutMember();
      if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAR_MEMBER_CACHE" });
      }
      if (typeof caches !== "undefined") {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(keys.map((k) => caches.delete(k))).catch(() => {});
      }
      router.push("/member/login");
    });
  }

  if (loading) {
    return (
      <>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh] gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--brand)]" />
          <span className="text-[12.5px] text-[var(--mut)]">Memuat profil...</span>
        </div>
        <BottomNav />
      </>
    );
  }

  return (
    <>
      <div
        className="flex flex-col min-h-screen"
        style={{
          paddingBottom: "calc(6.5rem + env(safe-area-inset-bottom, 1rem))",
        }}
      >
        {/* Sticky Header */}
        <header className="sticky top-0 bg-[var(--bg)]/95 backdrop-blur-md z-20 px-4 pt-4 pb-3 border-b border-[var(--line)]">
          <h1 className="text-[18px] font-extrabold text-[var(--ink)] tracking-tight">
            Profil Member
          </h1>
          {data && (
            <p className="text-[11.5px] text-[var(--mut)] mt-0.5">
              {data.member.memberCode} · Bergabung {formatDate(data.member.createdAt)}
            </p>
          )}
        </header>

        <div className="px-4 pt-3.5 space-y-3.5">
          {/* Info Akun Section */}
          <section className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 min-[360px]:p-4.5 shadow-xs">
            <div className="flex items-center gap-2 mb-3.5">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center">
                <User className="w-4 h-4 stroke-[2.2]" />
              </div>
              <h2 className="text-[13.5px] font-extrabold text-[var(--ink)]">
                Informasi Akun
              </h2>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11.5px] font-bold text-[var(--ink)] mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-[var(--ink)] mb-1">
                  <Lock className="w-3.5 h-3.5 text-[var(--mut)]" />
                  Email Google
                </label>
                <input
                  type="email"
                  value={data?.member.email ?? "-"}
                  readOnly
                  disabled
                  className="w-full border border-[var(--line)] bg-[var(--line)]/30 text-[var(--mut)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] cursor-not-allowed"
                />
                <p className="text-[11px] text-[var(--mut)] mt-1">
                  Email Google terkunci sebagai identitas masuk.
                </p>
              </div>

              <div>
                <label className="block text-[11.5px] font-bold text-[var(--ink)] mb-1">
                  Nomor WhatsApp
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] focus:outline-none focus:border-[var(--brand)]"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-bold text-[var(--ink)] mb-1">
                  Status
                </label>
                <select
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as MemberSegmentValue)}
                  className="w-full border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[13.5px] focus:outline-none focus:border-[var(--brand)]"
                >
                  <option value="" disabled>
                    Pilih status...
                  </option>
                  {SEGMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={isPending}
                className="w-full min-h-[44px] bg-[var(--btn)] text-white rounded-[12px] py-2.5 text-[13px] font-bold flex items-center justify-center gap-2 shadow-xs hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-50 mt-1 cursor-pointer"
              >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Profil
              </button>
            </div>
          </section>

          {/* WhatsApp Notification Toggle */}
          <section className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 min-[360px]:p-4.5 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-[10px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center">
                <MessageCircle className="w-4 h-4 stroke-[2.2]" />
              </div>
              <h2 className="text-[13.5px] font-extrabold text-[var(--ink)]">
                Notifikasi WhatsApp
              </h2>
            </div>
            <label className="flex items-center justify-between cursor-pointer py-1.5 min-h-[44px]">
              <span className="text-[12.5px] text-[var(--ink)] font-medium leading-snug pr-4">
                Terima info poin, voucher reward, dan promo spesial via WhatsApp
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={waOptIn}
                onClick={() => setWaOptIn(!waOptIn)}
                className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 cursor-pointer ${
                  waOptIn ? "bg-[var(--brand)]" : "bg-[var(--line)]"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow-xs transition-transform ${
                    waOptIn ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </label>
            {waOptIn !== data?.member.waOptIn && (
              <button
                type="button"
                onClick={handleSaveProfile}
                disabled={isPending}
                className="w-full min-h-[44px] mt-3 bg-[var(--btn)] text-white rounded-[12px] py-2 text-[12.5px] font-bold shadow-xs cursor-pointer"
              >
                Simpan Preferensi
              </button>
            )}
          </section>

          {/* Tombol Logout */}
          <button
            type="button"
            onClick={handleLogout}
            disabled={isPending}
            className="w-full min-h-[44px] py-3 bg-[var(--badbg)] text-[var(--bad)] border border-[var(--bad)]/20 rounded-[14px] text-[13px] font-bold flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun Member
          </button>

          <p className="text-center text-[11.5px] text-[var(--mut)] pt-1">
            <Link
              href="/member/kebijakan"
              className="inline-flex items-center justify-center min-h-[40px] px-2 hover:text-[var(--brand)] underline"
            >
              Syarat &amp; Ketentuan dan Kebijakan Privasi
            </Link>
          </p>
        </div>
      </div>

      <BottomNav />
    </>
  );
}
