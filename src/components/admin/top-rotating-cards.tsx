"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crown,
  History,
  MapPin,
  Trophy,
  UserCheck,
} from "lucide-react";
import { LevelMemberBadge, PreviewSimToggle } from "@/components/ui/kopi-ui";
import {
  buildMemberDrilldownHref,
  getMemberInitials,
  type TopMemberItem,
} from "@/components/admin/top-members-card";
import {
  ActivitySemanticIcon,
  buildActivityHistoryHref,
  formatActivityTimeWib,
  mapActivityPresentation,
  type RecentActivityItem,
} from "@/components/admin/recent-activities-card";
import { OutletTierBadge } from "@/components/admin/outlet-ranking-cards";
import {
  getNextRotateIndex,
  MOCK_TOP_STORE_MANAGERS,
  type TopStoreManagerItem,
} from "@/lib/top-rotating-helpers";

const AUTO_ROTATE_INTERVAL_MS = 5000;
const RESUME_AFTER_TOUCH_MS = 6000;
const SWIPE_THRESHOLD_PX = 36;

function useAutoRotateIndex(total: number, paused: boolean) {
  const [index, setIndex] = useState(0);
  const [touchPaused, setTouchPaused] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safeIndex = total > 0 ? index % total : 0;

  useEffect(() => {
    if (paused || touchPaused || total <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      setIndex((curr) => getNextRotateIndex(curr, total, 1));
    }, AUTO_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [total, paused, touchPaused]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const pauseFromTouch = useCallback(() => {
    setTouchPaused(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      setTouchPaused(false);
    }, RESUME_AFTER_TOUCH_MS);
  }, []);

  const goPrev = useCallback(
    () => setIndex((curr) => getNextRotateIndex(curr, total, -1)),
    [total]
  );
  const goNext = useCallback(
    () => setIndex((curr) => getNextRotateIndex(curr, total, 1)),
    [total]
  );

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const touch = e.touches[0];
      touchStartRef.current = touch
        ? { x: touch.clientX, y: touch.clientY }
        : null;
      pauseFromTouch();
    },
    [pauseFromTouch]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      if (!start || total <= 1) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const diffX = start.x - touch.clientX;
      const diffY = start.y - touch.clientY;
      // Hanya picu geser slide bila gerakan horizontal dominan agar scroll vertikal tidak terganggu
      if (Math.abs(diffX) >= SWIPE_THRESHOLD_PX && Math.abs(diffX) > Math.abs(diffY)) {
        if (diffX > 0) goNext();
        else goPrev();
      }
    },
    [goNext, goPrev, total]
  );

  const onTouchCancel = useCallback(() => {
    touchStartRef.current = null;
  }, []);

  return {
    safeIndex,
    setIndex,
    goPrev,
    goNext,
    pauseFromTouch,
    touchHandlers: { onTouchStart, onTouchEnd, onTouchCancel },
  };
}

function RotateHeaderControls({
  currentIndex,
  total,
  onPrev,
  onNext,
  onSelectIndex,
  label,
}: {
  currentIndex: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onSelectIndex: (idx: number) => void;
  label: string;
}) {
  if (total <= 0) return null;

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <div className="hidden min-[1360px]:flex items-center gap-1 mr-0.5">
        {Array.from({ length: total }).map((_, idx) => {
          const active = idx === currentIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectIndex(idx)}
              aria-label={`${label} peringkat ${idx + 1}`}
              aria-pressed={active}
              className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                active
                  ? "w-3.5 bg-[var(--brand)]"
                  : "w-1.5 bg-[var(--line)] hover:bg-[var(--mut)]"
              }`}
            />
          );
        })}
      </div>

      <span className="text-[11px] font-semibold text-[var(--mut)] tabular-nums px-1.5 py-0.5 rounded-md bg-[var(--bg)] border border-[var(--line)]">
        {currentIndex + 1}/{total}
      </span>

      {total > 1 && (
        <div className="inline-flex items-center gap-1 lg:gap-0.5">
          <button
            type="button"
            onClick={onPrev}
            aria-label={`${label} sebelumnya`}
            className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 lg:w-6 lg:h-6 rounded-[9px] lg:rounded-[7px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] active:scale-95 text-[var(--mut)] hover:text-[var(--ink)] grid place-items-center transition-all cursor-pointer"
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label={`${label} berikutnya`}
            className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 lg:w-6 lg:h-6 rounded-[9px] lg:rounded-[7px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] active:scale-95 text-[var(--mut)] hover:text-[var(--ink)] grid place-items-center transition-all cursor-pointer"
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Kartu Spotlight 5 SM Teratas (Store Manager) dengan animasi geser horizontal halus & dukungan swipe HP.
 */
export function RotatingTopSmCard({
  managers,
  onSelectOutlet,
}: {
  managers: TopStoreManagerItem[];
  onSelectOutlet?: (brandId: string, branchId: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [previewMock, setPreviewMock] = useState(false);

  const sourceList: TopStoreManagerItem[] = previewMock
    ? [...MOCK_TOP_STORE_MANAGERS]
    : managers;

  const { safeIndex, setIndex, goPrev, goNext, pauseFromTouch, touchHandlers } =
    useAutoRotateIndex(sourceList.length, paused);

  const isInteractive = Boolean(onSelectOutlet && !previewMock);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 lg:py-3.5 min-w-0 flex flex-col justify-between gap-2.5 flex-1"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <UserCheck
            size={15}
            strokeWidth={1.85}
            className="text-[var(--brand)] shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-[13.5px] font-bold tracking-[-0.015em] text-[var(--ink)] truncate">
            5 SM Teratas
          </h2>
          <PreviewSimToggle
            active={previewMock}
            onToggle={() => {
              setPreviewMock((v) => !v);
              setIndex(0);
            }}
            ariaLabel="Aktifkan pratinjau simulasi 5 SM"
            title="Pratinjau simulasi 5 SM"
            compact
          />
        </div>

        <RotateHeaderControls
          currentIndex={safeIndex}
          total={sourceList.length}
          onPrev={() => {
            pauseFromTouch();
            goPrev();
          }}
          onNext={() => {
            pauseFromTouch();
            goNext();
          }}
          onSelectIndex={(idx) => {
            pauseFromTouch();
            setIndex(idx);
          }}
          label="5 SM Teratas"
        />
      </div>

      {sourceList.length === 0 ? (
        <div className="flex-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3 flex items-center justify-center text-center text-[12px] text-[var(--mut)]">
          Belum ada akun SM aktif pada filter ini.
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-[16px] flex-1 touch-pan-y"
          {...touchHandlers}
        >
          <div
            className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
          >
            {sourceList.map((sm, idx) => {
              const rank = idx + 1;
              const isFirst = rank === 1;
              const isVisible = idx === safeIndex;

              const slideInner = (
                <div className="flex flex-col justify-between gap-2.5 h-full min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    {isFirst ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold tabular-nums">
                        <Crown size={11} strokeWidth={2.2} aria-hidden="true" />
                        <span>#1</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center h-5 min-w-[26px] px-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] font-bold text-[var(--mut)] tabular-nums">
                        #{rank}
                      </span>
                    )}

                    <div className="flex items-center gap-1.5">
                      <OutletTierBadge tier={sm.tier} />
                      {isInteractive && (
                        <ArrowUpRight
                          size={14}
                          aria-hidden="true"
                          className={`shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                            isFirst ? "text-[#B8D2C0]" : "text-[var(--mut)]"
                          }`}
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-9 h-9 rounded-[11px] text-[12px] font-bold grid place-items-center shrink-0 tracking-tight ${
                        isFirst
                          ? "bg-[#E2F2E7] text-[#10331F]"
                          : "bg-[var(--mint)] text-[var(--brand)] border border-[#B8DEC4]"
                      }`}
                    >
                      {getMemberInitials(sm.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[14px] font-bold truncate ${
                          isFirst ? "text-white" : "text-[var(--ink)]"
                        }`}
                        title={sm.name}
                      >
                        {sm.name}
                      </div>
                      <div
                        className={`mt-0.5 flex items-center gap-1 text-[11.5px] min-w-0 ${
                          isFirst ? "text-[#D5EAD9]" : "text-[var(--mut)]"
                        }`}
                        title={sm.branchName}
                      >
                        <MapPin
                          size={11.5}
                          strokeWidth={1.8}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                        <span className="truncate">{sm.branchName}</span>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`flex items-center justify-between gap-2 pt-2 border-t text-[11.5px] tabular-nums ${
                      isFirst
                        ? "border-white/15 text-[#D5EAD9]"
                        : "border-[var(--line)] text-[var(--mut)]"
                    }`}
                  >
                    <span>
                      Skor{" "}
                      <strong
                        className={
                          isFirst
                            ? "text-white font-semibold"
                            : "text-[var(--ink)] font-semibold"
                        }
                      >
                        {sm.totalScore}/{sm.maxTotalScore}
                      </strong>
                    </span>
                    <span>
                      <strong
                        className={
                          isFirst
                            ? "text-white font-semibold"
                            : "text-[var(--ink)] font-semibold"
                        }
                      >
                        {sm.txCount.toLocaleString("id-ID")}
                      </strong>{" "}
                      tx
                    </span>
                  </div>
                </div>
              );

              const cardStyle = `group block h-full w-full min-w-0 rounded-[16px] border p-3.5 text-left transition-colors duration-300 ${
                isFirst
                  ? "bg-gradient-to-br from-[#0D3B22] to-[#174A2E] border-[#1E6B35] text-white"
                  : "bg-[#F8FAFC] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
              }`;

              return (
                <div
                  key={sm.id}
                  aria-hidden={!isVisible}
                  className="w-full min-w-0 shrink-0 h-full overflow-hidden"
                >
                  {isInteractive && onSelectOutlet ? (
                    <button
                      type="button"
                      tabIndex={isVisible ? 0 : -1}
                      onClick={() => onSelectOutlet(sm.brandId, sm.branchId)}
                      className={`${cardStyle} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]`}
                      aria-label={`Peringkat ${rank} SM ${sm.name}, Outlet ${sm.branchName}, Peringkat Outlet ${sm.tier}. Filter dashboard ke outlet ini.`}
                    >
                      {slideInner}
                    </button>
                  ) : (
                    <div className={cardStyle}>{slideInner}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Kartu Spotlight 5 Member Teratas dengan animasi geser horizontal halus & dukungan swipe HP.
 */
export function RotatingTopMemberCard({
  members,
}: {
  members: TopMemberItem[];
}) {
  const [paused, setPaused] = useState(false);

  const { safeIndex, setIndex, goPrev, goNext, pauseFromTouch, touchHandlers } =
    useAutoRotateIndex(members.length, paused);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 lg:py-3.5 min-w-0 flex flex-col justify-between gap-2.5 flex-1"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Trophy
            size={15}
            strokeWidth={1.85}
            className="text-[var(--brand)] shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-[13.5px] font-bold tracking-[-0.015em] text-[var(--ink)] truncate">
            5 Member Teratas
          </h2>
        </div>

        <RotateHeaderControls
          currentIndex={safeIndex}
          total={members.length}
          onPrev={() => {
            pauseFromTouch();
            goPrev();
          }}
          onNext={() => {
            pauseFromTouch();
            goNext();
          }}
          onSelectIndex={(idx) => {
            pauseFromTouch();
            setIndex(idx);
          }}
          label="5 Member Teratas"
        />
      </div>

      {members.length === 0 ? (
        <div className="flex-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3 flex items-center justify-center text-center text-[12px] text-[var(--mut)]">
          Belum ada peringkat member.
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-[16px] flex-1 touch-pan-y"
          {...touchHandlers}
        >
          <div
            className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
          >
            {members.map((m, idx) => {
              const rank = idx + 1;
              const isFirst = rank === 1;
              const isVisible = idx === safeIndex;

              return (
                <div
                  key={m.id}
                  aria-hidden={!isVisible}
                  className="w-full min-w-0 shrink-0 h-full overflow-hidden"
                >
                  <Link
                    href={buildMemberDrilldownHref(m)}
                    tabIndex={isVisible ? 0 : -1}
                    className={`group flex flex-col justify-between gap-2.5 h-full w-full min-w-0 rounded-[16px] border p-3.5 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                      isFirst
                        ? "bg-gradient-to-br from-[#0D3B22] to-[#174A2E] border-[#1E6B35] text-white"
                        : "bg-[#F8FAFC] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
                    }`}
                    aria-label={`Peringkat ${rank}: ${m.name}, Level Member ${m.level}, Outlet ${m.branchName || "-"}. Buka data member.`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      {isFirst ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold tabular-nums shrink-0">
                          <Crown size={11} strokeWidth={2.2} aria-hidden="true" />
                          <span>#1</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center h-5 min-w-[26px] px-2 rounded-full bg-[var(--card)] border border-[var(--line)] text-[11px] font-bold text-[var(--mut)] tabular-nums shrink-0">
                          #{rank}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5 shrink-0">
                        <LevelMemberBadge level={m.level} onDark={isFirst} />
                        <ArrowUpRight
                          size={14}
                          aria-hidden="true"
                          className={`shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                            isFirst
                              ? "text-[#B8D2C0] group-hover:text-white"
                              : "text-[var(--mut)] group-hover:text-[var(--brand)]"
                          }`}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-9 h-9 rounded-[11px] text-[12px] font-bold grid place-items-center shrink-0 tracking-tight ${
                          isFirst
                            ? "bg-[#E2F2E7] text-[#10331F]"
                            : "bg-[#174A2E] text-white"
                        }`}
                      >
                        {getMemberInitials(m.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[14px] font-bold truncate ${
                            isFirst
                              ? "text-white"
                              : "text-[var(--ink)] group-hover:text-[var(--brand)]"
                          }`}
                          title={m.name}
                        >
                          {m.name}
                        </div>
                        <div
                          className={`mt-0.5 flex items-center gap-1 text-[11.5px] min-w-0 ${
                            isFirst ? "text-[#D5EAD9]" : "text-[var(--mut)]"
                          }`}
                          title={m.branchName || "Outlet belum ditentukan"}
                        >
                          <MapPin
                            size={11.5}
                            strokeWidth={1.8}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {m.branchName || "Outlet belum ditentukan"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Kartu Spotlight 5 Aktivitas Terbaru untuk Dashboard SM dengan animasi geser horizontal halus & dukungan swipe HP.
 */
export function RotatingRecentActivityCard({
  activities,
}: {
  activities: RecentActivityItem[];
}) {
  const [paused, setPaused] = useState(false);

  const { safeIndex, setIndex, goPrev, goNext, pauseFromTouch, touchHandlers } =
    useAutoRotateIndex(activities.length, paused);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 lg:py-3.5 min-w-0 flex flex-col justify-between gap-2.5 flex-1"
      style={{ boxShadow: "var(--sh)" }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <History
            size={15}
            strokeWidth={1.85}
            className="text-[var(--brand)] shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-[13.5px] font-bold tracking-[-0.015em] text-[var(--ink)] truncate">
            5 Aktivitas Terbaru
          </h2>
        </div>

        <RotateHeaderControls
          currentIndex={safeIndex}
          total={activities.length}
          onPrev={() => {
            pauseFromTouch();
            goPrev();
          }}
          onNext={() => {
            pauseFromTouch();
            goNext();
          }}
          onSelectIndex={(idx) => {
            pauseFromTouch();
            setIndex(idx);
          }}
          label="5 Aktivitas Terbaru"
        />
      </div>

      {activities.length === 0 ? (
        <div className="flex-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3 flex items-center justify-center text-center text-[12px] text-[var(--mut)]">
          Belum ada aktivitas poin di outlet ini.
        </div>
      ) : (
        <div
          className="overflow-hidden rounded-[16px] flex-1 touch-pan-y"
          {...touchHandlers}
        >
          <div
            className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
          >
            {activities.map((act, idx) => {
              const isVisible = idx === safeIndex;
              const pres = mapActivityPresentation(act);
              const timeText = formatActivityTimeWib(act.createdAt);
              const href = buildActivityHistoryHref(act, { isGm: false });

              return (
                <div
                  key={act.id}
                  aria-hidden={!isVisible}
                  className="w-full min-w-0 shrink-0 h-full overflow-hidden"
                >
                  <Link
                    href={href}
                    tabIndex={isVisible ? 0 : -1}
                    className="group flex flex-col justify-between gap-2.5 h-full w-full min-w-0 rounded-[16px] border p-3.5 transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] bg-[#F8FAFC] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
                    aria-label={`${pres.typeLabel}: ${pres.title}, ${act.member.name}, ${pres.pointsText}. Buka riwayat poin.`}
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center px-2 py-[2px] rounded-full text-[11px] leading-4 font-semibold whitespace-nowrap shrink-0 ${pres.badgeClass}`}
                      >
                        {pres.typeLabel}
                      </span>

                      <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                        <span
                          className={`text-[12.5px] font-bold tabular-nums whitespace-nowrap ${
                            pres.isNegative
                              ? "text-[var(--bad)]"
                              : "text-[var(--brand)]"
                          }`}
                        >
                          {pres.pointsText}
                        </span>
                        <ArrowUpRight
                          size={14}
                          aria-hidden="true"
                          className="shrink-0 text-[var(--mut)] group-hover:text-[var(--brand)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-9 h-9 rounded-[11px] grid place-items-center shrink-0 ${pres.iconBgClass}`}
                      >
                        <ActivitySemanticIcon iconKind={pres.iconKind} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-[13.5px] font-bold text-[var(--ink)] truncate group-hover:text-[var(--brand)] transition-colors"
                          title={pres.title}
                        >
                          {pres.title}
                        </div>
                        <div
                          className="mt-0.5 text-[11.5px] text-[var(--mut)] truncate tabular-nums"
                          title={`${act.member.name} · ${timeText}`}
                        >
                          {act.member.name} · {timeText}
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
