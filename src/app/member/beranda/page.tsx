"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Coins, Gift, MessageCircle, Ticket, Trophy } from "lucide-react";
import { toast } from "sonner";
import {
  getMemberHome,
  getMemberRewardCatalog,
  pollMemberBalance,
} from "@/app/actions/member-portal";
import { LedgerRow, LoadFailed, memberCard, type LedgerType } from "@/components/member/parts";
import { RedeemFlow, RewardRow } from "@/components/member/redeem-flow";
import { useCached } from "@/components/member/use-cached";
import { notchCardClass, notchHeaderClass } from "@/components/ui/data-tools";
import { LevelMemberBadge, StatusPill } from "@/components/ui/kopi-ui";
import { Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";
import {
  rewardBlock,
  sortByReady,
  type MemberReward,
  type MemberRewardCatalog,
} from "@/lib/member-reward";

interface HomeData {
  brand?: {
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
  } | null;
  branch?: { name: string } | null;
  member: { memberCode: string; name: string };
  balance: number;
  levelInfo: {
    level: string;
    nextLevel: string | null;
    pointsToNextLevel: number;
    progressPercent: number;
  };
  qrDataUrl: string;
  topMembers?: { rank: number; name: string }[];
  recentLedger: {
    id: string;
    type: LedgerType;
    points: number;
    note: string | null;
    createdAt: string | Date;
  }[];
}

const cleanName = (name: string) => name.replace(/_/g, " ").trim() || name;

function useCountUp(target: number, duration = 800) {
  const [current, setCurrent] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const start = Date.now();
    const from = currentRef.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = requestAnimationFrame(function tick() {
      const progress = still ? 1 : Math.min((Date.now() - start) / duration, 1);
      const next = Math.round(from + (1 - Math.pow(1 - progress, 3)) * (target - from));
      currentRef.current = next;
      setCurrent(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return current;
}

export default function BerandaPage() {
  const [data, setData] = useCached<HomeData | null>("beranda", null);
  const [catalog, setCatalog] = useCached<MemberRewardCatalog | null>("reward", null);
  const [status, setStatus] = useState<"loading" | "ready" | "expired" | "failed">("loading");
  const [qrOpen, setQrOpen] = useState(false);
  const [picked, setPicked] = useState<MemberReward | null>(null);
  const prevBalance = useRef<number | null>(null);
  const balance = useCountUp(data?.balance ?? 0);

  const load = useCallback(async () => {
    try {
      const [home, rewards] = await Promise.all([getMemberHome(), getMemberRewardCatalog()]);
      if (!home.success || !home.data) {
        setStatus("expired");
        return;
      }
      prevBalance.current = home.data.balance;
      setData(home.data);
      setCatalog(rewards.data);
      setStatus("ready");
    } catch {
      setStatus((prev) => (prev === "ready" ? prev : "failed"));
    }
  }, [setData, setCatalog]);

  useEffect(() => {
    const id = setTimeout(load);
    return () => clearTimeout(id);
  }, [load]);

  // Cek poin baru tiap 12 detik selama tab terlihat
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible" || prevBalance.current === null) return;
      const result = await pollMemberBalance().catch(() => null);
      if (!result?.success) return;
      const delta = result.balance - prevBalance.current;
      if (delta > 0) toast.success(`Kamu dapat +${delta.toLocaleString("id-ID")} poin!`);
      if (delta !== 0) await load();
    }, 12000);
    return () => clearInterval(id);
  }, [load]);

  if (status === "failed" || status === "expired") {
    return (
      <div className="grid flex-1 place-items-center p-6">
        {status === "failed" ? (
          <LoadFailed onRetry={load} />
        ) : (
          <div className="text-center">
            <p className="mb-4 text-[15px]">Sesi masuk sudah berakhir.</p>
            <Link href="/member/login" className={btnPrimary}>
              Masuk kembali
            </Link>
          </div>
        )}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="px-4 pt-5">
        <div className="mb-3.5 h-[52px] w-2/3 animate-pulse rounded-[12px] bg-[var(--line)] motion-reduce:animate-none" />
        <div className="h-[212px] animate-pulse rounded-[20px] bg-[var(--line)] motion-reduce:animate-none" />
        <div className={`${memberCard} mt-6`}>
          <ListSkeleton rows={4} />
        </div>
      </div>
    );
  }

  const { member, levelInfo, qrDataUrl, topMembers = [], recentLedger, brand, branch } = data;
  const brandName = brand?.name || "Kopi Nuri Indonesia";
  const brandLogo = brand ? brand.logoUrl : "/logo.png";
  const isKopiNuri =
    !brand || brand.slug === "kopi-nuri-indonesia" || brand.logoUrl === "/logo.png";
  const name = cleanName(member.name);
  const rewards = catalog
    ? sortByReady(catalog.rewards.filter((r) => r.isRedeemableAlone), catalog)
    : [];
  const ready = catalog ? rewards.filter((r) => !rewardBlock(r, catalog)).length : 0;
  const vouchers = catalog?.unusedVoucherCount ?? 0;

  return (
    <div className="content-enter flex-1 px-4 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
      <header className="mb-3.5 flex items-center gap-3">
        {brandLogo ? (
          <Image
            src={brandLogo}
            alt={brandName}
            width={52}
            height={52}
            priority
            className="size-[52px] shrink-0 rounded-[12px] bg-white object-contain"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-[52px] shrink-0 place-items-center rounded-[12px] text-[18px] font-bold text-white"
            style={{ backgroundColor: brand?.primaryColor || "#334155" }}
          >
            {brandName.slice(0, 2).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[23px] font-bold leading-tight tracking-[-0.02em]">
            Halo, {name.split(" ")[0]}
          </h1>
          <p className="truncate text-[13px] text-[var(--mut)]">{branch?.name || brandName}</p>
        </div>
        <Link href="/member/chat" className={`${btnSecondary} px-3.5`}>
          <MessageCircle size={18} aria-hidden="true" />
          <span className="max-[359px]:sr-only">Tanya</span>
        </Link>
      </header>

      <section
        aria-label="Kartu Member"
        className={`notch-card notch-card-hero p-4 text-white sm:p-5 ${
          isKopiNuri ? "" : "[--notch-fill:#1c1917]! [--notch-line:#44403c]!"
        }`}
      >
        <span aria-hidden="true" className="notch-corner">
          <Coins size={18} />
        </span>
        <div className={`flex items-center gap-2.5 ${notchHeaderClass}`}>
          <LevelMemberBadge level={levelInfo.level} onDark />
          <span className="font-mono text-[13px] text-white/80 select-all">
            {member.memberCode}
          </span>
        </div>
        <div className="mt-5 mb-3.5 flex items-end justify-between gap-3">
          <p className="min-w-0">
            <strong className="text-[44px] font-bold leading-none tracking-[-0.03em] tabular-nums">
              {balance.toLocaleString("id-ID")}
            </strong>{" "}
            poin
          </p>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            aria-label="Perbesar QR Member"
            className="shrink-0 rounded-[12px] bg-white p-1.5 cursor-pointer"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrDataUrl} alt="" className="size-[76px] object-contain" />
          </button>
        </div>
        <div
          role="progressbar"
          aria-label="Kemajuan level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(levelInfo.progressPercent, 100)}
          className="h-2 overflow-hidden rounded-full bg-white/15"
        >
          <div
            className="h-full rounded-full bg-[#D3DC6A] transition-[width] duration-700 motion-reduce:transition-none"
            style={{ width: `${Math.min(levelInfo.progressPercent, 100)}%` }}
          />
        </div>
        <p className="mt-2 text-[14px] text-white/85">
          {levelInfo.nextLevel ? (
            <>
              <b className="text-white">
                {levelInfo.pointsToNextLevel.toLocaleString("id-ID")} poin lagi
              </b>{" "}
              ke {levelInfo.nextLevel}
            </>
          ) : (
            "Kamu sudah di level tertinggi"
          )}
        </p>
      </section>

      {topMembers.length > 0 && (
        <TopMemberSlides members={topMembers} brandName={brandName} ownName={name} />
      )}

      {vouchers > 0 && (
        <Link
          href="/member/voucher"
          className="mt-3 flex min-h-[48px] items-center gap-3 rounded-[12px] bg-[var(--sand)] px-3.5 text-[15px] font-semibold"
        >
          <Ticket size={20} aria-hidden="true" />
          <span className="flex-1">{vouchers} voucher siap ditukar</span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
      )}

      {catalog && rewards.length > 0 && (
        <section className={`${notchCardClass} mt-3`}>
          <span aria-hidden="true" className="notch-corner">
            <Gift size={18} />
          </span>
          <div className={notchHeaderClass}>
            <h2 className="text-[18px] font-bold tracking-[-0.02em]">Reward untukmu</h2>
            <p className="text-[14px] text-[var(--mut)]">
              {ready > 0
                ? `${ready} reward bisa kamu ambil sekarang`
                : `${rewardBlock(rewards[0], catalog)} untuk ${rewards[0].name}`}
            </p>
          </div>
          <ul className="mt-2 divide-y divide-[var(--line)]">
            {rewards.slice(0, 3).map((reward) => (
              <RewardRow
                key={reward.id}
                reward={reward}
                catalog={catalog}
                onPick={setPicked}
              />
            ))}
          </ul>
          <Link href="/member/reward" className={`${btnSecondary} mt-2 w-full`}>
            Lihat semua reward
          </Link>
        </section>
      )}

      <section className={`${notchCardClass} mt-3 pb-1!`}>
        <Link
          href="/member/riwayat"
          aria-label="Lihat semua riwayat poin"
          title="Lihat semua riwayat poin"
          className="notch-corner"
        >
          <ArrowUpRight size={18} aria-hidden="true" />
        </Link>
        <h2 className={`${notchHeaderClass} text-[18px] font-bold tracking-[-0.02em]`}>
          Poin terakhir
        </h2>
        <div className="mt-2">
          {recentLedger.length === 0 ? (
            <p className="py-5 text-center text-[14px] text-[var(--mut)]">
              Belum ada poin masuk. Tunjukkan QR saat membayar.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {recentLedger.map((item) => (
                <LedgerRow
                  key={item.id}
                  type={item.type}
                  points={item.points}
                  title={item.note || undefined}
                  createdAt={item.createdAt}
                />
              ))}
            </ul>
          )}
        </div>
      </section>

      <Overlay open={qrOpen} onClose={() => setQrOpen(false)} title="Kartu Member">
        <div className="flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt={`QR Member ${brandName}`}
            className="size-56 rounded-[16px] border border-[var(--line)] bg-white object-contain p-2 min-[380px]:size-64"
          />
          <p className="mt-3 font-mono text-[18px] font-bold select-all">{member.memberCode}</p>
          <p className="mt-1 text-[16px] font-bold">{name}</p>
          <p className="mt-1 text-[14px] text-[var(--mut)]">
            Tunjukkan ke kasir untuk mendapat dan menukar poin.
          </p>
        </div>
      </Overlay>

      {catalog && (
        <RedeemFlow
          reward={picked}
          catalog={catalog}
          onClose={() => setPicked(null)}
          onCreated={load}
        />
      )}
    </div>
  );
}

const SLIDE_MS = 3500;

/** Member teratas, satu per satu: yang lama keluar ke kiri, yang baru masuk dari kanan. */
function TopMemberSlides({
  members,
  brandName,
  ownName,
}: {
  members: { rank: number; name: string }[];
  brandName: string;
  ownName: string;
}) {
  const [step, setStep] = useState(0);
  const many = members.length > 1;
  const current = step % members.length;
  const previous = step > 0 && many ? (step - 1) % members.length : -1;

  useEffect(() => {
    if (!many) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setStep((n) => n + 1);
    }, SLIDE_MS);
    return () => clearInterval(id);
  }, [many]);

  return (
    <section className={`${notchCardClass} mt-3`}>
      <span aria-hidden="true" className="notch-corner">
        <Trophy size={18} />
      </span>
      <div className={notchHeaderClass}>
        <h2 className="text-[18px] font-bold tracking-[-0.02em]">Member teratas</h2>
        <p className="truncate text-[14px] text-[var(--mut)]">{brandName}</p>
      </div>
      <ol className="mt-3 grid overflow-hidden">
        {members.map((top, i) => (
          <li
            key={top.rank}
            className={`col-start-1 row-start-1 flex min-w-0 items-center gap-3 ${
              i === current
                ? step > 0
                  ? "slide-in"
                  : ""
                : i === previous
                  ? "slide-out"
                  : "invisible"
            }`}
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--mint)] text-[18px] font-bold text-[var(--brand)] tabular-nums">
              {top.rank}
            </span>
            <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">
              {cleanName(top.name)}
            </span>
            {cleanName(top.name).toLowerCase() === ownName.toLowerCase() && (
              <StatusPill variant="success">Kamu</StatusPill>
            )}
          </li>
        ))}
      </ol>
      {many && (
        <div aria-hidden="true" className="mt-3 flex justify-center gap-1.5">
          {members.map((top, i) => (
            <span
              key={top.rank}
              className={`h-1.5 rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                i === current ? "w-5 bg-[var(--brand)]" : "w-1.5 bg-[var(--line)]"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
