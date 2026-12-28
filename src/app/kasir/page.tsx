"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Delete,
  Gift,
  History,
  Loader2,
  ScanLine,
  TicketCheck,
  Wallet,
} from "lucide-react";
import { ListSkeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { getCashierRules, getRecentServed } from "@/app/actions/cashier";
import {
  findMemberForCashier,
  submitCashierTransaction,
  type CashierMemberProfile,
} from "@/app/actions/transaction";
import {
  MemberCard,
  ScanBox,
  ShiftPicker,
  card,
  cardTitle,
  useShift,
} from "@/components/kasir/parts";
import { EmptyState, PageHeader } from "@/components/ui/kopi-ui";
import { ConfirmDialog, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import type { CashierRules, RecentServed } from "@/lib/cashier";
import { formatRupiah, formatTanggalPendek, formatWaktu, toWibDateString } from "@/lib/format";

const MAX_AMOUNT_DIGITS = 9;
const QUICK_AMOUNTS = [10_000, 20_000, 50_000, 100_000];

interface Done {
  memberName: string;
  memberCode: string;
  amount: number;
  points: number;
  balance: number;
}

function KasirContent() {
  const router = useRouter();
  const memberParam = useSearchParams().get("member");
  const [shift, setShift] = useShift();
  const [member, setMember] = useState<CashierMemberProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [confirmChange, setConfirmChange] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [rules, setRules] = useState<CashierRules | null>(null);
  const [recent, setRecent] = useState<RecentServed[] | null>(null);
  const [recentFailed, setRecentFailed] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  // Kunci tetap sama selama isian sama, jadi menekan ulang setelah koneksi putus
  // tidak mencatat transaksi dua kali
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const loadRecent = useCallback(() => {
    getRecentServed()
      .then((rows) => {
        setRecent(rows);
        setRecentFailed(false);
      })
      .catch(() => setRecentFailed(true));
  }, []);

  useEffect(() => {
    loadRecent();
    getCashierRules()
      .then(setRules)
      .catch(() => toast.error("Gagal memuat aturan poin. Poin tetap dihitung saat disimpan."));
  }, [loadRecent]);

  useEffect(() => {
    if (member) amountRef.current?.focus();
  }, [member]);

  const handleCode = useCallback(
    async (raw: string) => {
      const code = raw.trim().toUpperCase().replace(/\s+/g, "");
      if (/^(VCR|KN)-/.test(code)) {
        toast.info("Ini kode voucher. Membuka Scan Voucher.");
        router.push(`/kasir/voucher?code=${encodeURIComponent(code)}`);
        return true;
      }
      try {
        const res = await findMemberForCashier(raw);
        if (!res.success || !res.member) {
          setError(res.error || "Member tidak ditemukan");
          return false;
        }
        setError(null);
        setDone(null);
        setAmount(0);
        attempt.current = null;
        setMember(res.member);
        return true;
      } catch {
        setError("Gagal mencari member. Periksa koneksi, lalu coba lagi.");
        return false;
      }
    },
    [router]
  );

  const handledParam = useRef<string | null>(null);
  useEffect(() => {
    if (!memberParam || handledParam.current === memberParam) return;
    handledParam.current = memberParam;
    void handleCode(memberParam);
  }, [memberParam, handleCode]);

  function reset() {
    setMember(null);
    setDone(null);
    setAmount(0);
    setError(null);
    setConfirmChange(false);
    attempt.current = null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!member || submitting) return;
    if (amount <= 0) {
      amountRef.current?.focus();
      return;
    }

    const signature = `${member.id}|${amount}|${shift}`;
    if (attempt.current?.signature !== signature) {
      attempt.current = {
        signature,
        key: `tx-${member.id}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      };
    }

    setSubmitting(true);
    try {
      const res = await submitCashierTransaction({
        memberId: member.id,
        amount,
        shift,
        idempotencyKey: attempt.current.key,
      });
      attempt.current = null;
      setDone({
        memberName: member.name,
        memberCode: member.code,
        amount,
        points: res.pointsEarned,
        balance: member.balance + res.pointsEarned,
      });
      toast.success(`Transaksi ${formatRupiah(amount)} tercatat. +${res.pointsEarned} poin untuk ${member.name}.`);
      setMember(null);
      setAmount(0);
      loadRecent();
    } catch (err: unknown) {
      toast.error(
        err instanceof TypeError || !(err instanceof Error)
          ? "Koneksi terputus. Tekan Catat transaksi lagi; transaksi tidak akan tercatat dua kali."
          : err.message
      );
    } finally {
      setSubmitting(false);
    }
  }

  const points = rules ? Math.floor(amount / rules.earnUnit) * rules.earnPoints : null;
  const vouchers = member?.readyVouchers ?? [];
  const today = toWibDateString(new Date());

  return (
    <div>
      <PageHeader
        title="Kasir transaksi"
        subtitle="Scan member, isi total belanja, catat poin"
        actions={<ShiftPicker value={shift} onChange={setShift} />}
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
        <div className="min-w-0 space-y-4">
          {done ? (
            <section
              role="status"
              className="rounded-[20px] bg-[var(--mint)] px-5 py-8 text-center text-[var(--ink)]"
            >
              <CheckCircle2 size={40} className="mx-auto text-[var(--brand)]" />
              <h2 className="mt-3 text-[22px] font-bold tracking-[-0.02em]">
                +{done.points.toLocaleString("id-ID")} poin untuk {done.memberName}
              </h2>
              <p className="mt-1 text-[14px] text-[var(--mut)]">
                Belanja {formatRupiah(done.amount)}. Saldo sekarang{" "}
                {done.balance.toLocaleString("id-ID")} poin.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button type="button" autoFocus onClick={reset} className={btnPrimary}>
                  <ScanLine size={17} />
                  Layani member berikutnya
                </button>
                <Link
                  href={`/kasir/tukar?member=${encodeURIComponent(done.memberCode)}`}
                  className={btnSecondary}
                >
                  <Gift size={17} />
                  Tukar reward
                </Link>
              </div>
            </section>
          ) : member ? (
            <>
              <MemberCard
                member={member}
                onChange={() => (amount > 0 ? setConfirmChange(true) : reset())}
              >
                {vouchers.length > 0 && (
                  <div className="mt-4 rounded-[14px] bg-[var(--warnbg)] px-4 py-3">
                    <p className="text-[13px] font-semibold">
                      Voucher siap ditukar
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {vouchers.map((v) => (
                        <li key={v.voucherCode}>
                          <Link
                            href={`/kasir/voucher?code=${encodeURIComponent(v.voucherCode)}`}
                            className="inline-flex min-h-[32px] items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)] hover:underline"
                          >
                            <TicketCheck size={15} />
                            {v.rewardName}
                            <ArrowRight size={14} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </MemberCard>

              <form onSubmit={handleSubmit} className={card}>
                <label htmlFor="amount" className={cardTitle}>
                  Total belanja
                </label>
                <div className="mt-3 flex items-center gap-3 rounded-[16px] border-2 border-[var(--line)] bg-[var(--in)] px-4 focus-within:border-[var(--brand)]">
                  <span className="text-[20px] font-bold text-[var(--mut)]">Rp</span>
                  <input
                    ref={amountRef}
                    id="amount"
                    inputMode="numeric"
                    autoComplete="off"
                    readOnly={submitting}
                    value={amount ? amount.toLocaleString("id-ID") : ""}
                    onChange={(e) =>
                      setAmount(Number(e.target.value.replace(/\D/g, "").slice(0, MAX_AMOUNT_DIGITS)))
                    }
                    placeholder="0"
                    aria-describedby="amount-points"
                    className="min-h-[64px] w-full min-w-0 bg-transparent text-[30px] font-bold tracking-[-0.02em] tabular-nums text-[var(--ink)] outline-none"
                  />
                </div>
                <div role="group" aria-label="Tambah nominal cepat" className="mt-3 flex flex-wrap gap-2">
                  {QUICK_AMOUNTS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        setAmount((a) => Math.min(a + n, 10 ** MAX_AMOUNT_DIGITS - 1))
                      }
                      className="min-h-[40px] rounded-full bg-[var(--bg)] px-4 text-[13px] font-semibold text-[var(--ink)] cursor-pointer hover:bg-[var(--mint)]"
                    >
                      +{n / 1000} rb
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!amount || submitting}
                    onClick={() => {
                      setAmount(0);
                      amountRef.current?.focus();
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[var(--mut)] cursor-pointer hover:text-[var(--ink)] disabled:opacity-40"
                  >
                    <Delete size={16} />
                    Hapus
                  </button>
                </div>

                <div
                  id="amount-points"
                  aria-live="polite"
                  className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-[var(--line)] pt-4"
                >
                  <strong className="text-[24px] font-bold tracking-[-0.02em] tabular-nums text-[var(--brand)]">
                    {points === null ? "…" : `+${points.toLocaleString("id-ID")} poin`}
                  </strong>
                  <span className="text-[13px] text-[var(--mut)]">
                    {points
                      ? `Saldo ${member.balance.toLocaleString("id-ID")} menjadi ${(
                          member.balance + points
                        ).toLocaleString("id-ID")}`
                      : rules
                        ? `Setiap ${formatRupiah(rules.earnUnit)} mendapat ${rules.earnPoints} poin`
                        : ""}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || amount <= 0}
                  className={`${btnPrimary} mt-4 min-h-[52px] w-full text-[15px]`}
                >
                  {submitting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={18} />
                  )}
                  Catat transaksi
                </button>
              </form>
            </>
          ) : (
            <ScanBox
              title="Scan QR member atau voucher"
              placeholder="Scan QR, atau ketik nama / no. HP / kode"
              searchNames
              onCode={handleCode}
              error={error}
              onError={setError}
            />
          )}
        </div>

        <section className={card}>
          <h2 className={cardTitle}>Baru dilayani</h2>
          {recentFailed && !recent ? (
            <p className="mt-3 text-[13px] text-[var(--mut)]">
              Gagal memuat daftar.{" "}
              <button
                type="button"
                onClick={loadRecent}
                className="font-semibold text-[var(--brand)] underline cursor-pointer"
              >
                Coba lagi
              </button>
            </p>
          ) : !recent ? (
            <ListSkeleton />
          ) : recent.length === 0 ? (
            <EmptyState
              icon={<History size={24} />}
              title="Belum ada transaksi"
              description="Transaksi dan penukaran terakhir di outlet ini muncul di sini."
            />
          ) : (
            <ul className="mt-2 divide-y divide-[var(--line)]">
              {recent.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2.5">
                  <span className="shrink-0 text-[var(--brand)]" aria-hidden="true">
                    {r.kind === "EARN" ? <Wallet size={18} /> : <Gift size={18} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px]">{r.memberName}</b>
                    <span className="block truncate text-[12px] text-[var(--mut)]">
                      {r.detail} ·{" "}
                      {toWibDateString(r.at) === today
                        ? formatWaktu(r.at)
                        : formatTanggalPendek(r.at)}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 text-[13.5px] font-bold tabular-nums ${
                      r.points < 0 ? "text-[var(--bad)]" : "text-[var(--brand)]"
                    }`}
                  >
                    {r.points > 0 ? "+" : ""}
                    {r.points.toLocaleString("id-ID")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmChange}
        onClose={() => setConfirmChange(false)}
        onConfirm={() => {
          reset();
          toast.info("Transaksi dibatalkan. Silakan scan member lain.");
        }}
        title="Ganti member?"
        description={`Nominal ${formatRupiah(amount)} untuk ${member?.name ?? "member ini"} belum dicatat dan akan dihapus.`}
        confirmLabel="Ya, ganti"
        danger
      />
    </div>
  );
}

export default function KasirPage() {
  return (
    <Suspense fallback={null}>
      <KasirContent />
    </Suspense>
  );
}
