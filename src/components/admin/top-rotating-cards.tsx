"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Crown,
  FlaskConical,
  MapPin,
  Trophy,
  UserCheck,
} from "lucide-react";
import { StatusPill } from "@/components/ui/kopi-ui";
import {
  buildMemberDrilldownHref,
  getMemberInitials,
  type TopMemberItem,
} from "@/components/admin/top-members-card";
import { OutletTierBadge } from "@/components/admin/outlet-ranking-cards";
import {
  getNextRotateIndex,
  MOCK_TOP_STORE_MANAGERS,
  type TopStoreManagerItem,
} from "@/lib/top-rotating-helpers";

const AUTO_ROTATE_INTERVAL_MS = 5000;

function useAutoRotateIndex(total: number, paused: boolean) {
  const [index, setIndex] = useState(0);
  const safeIndex = total > 0 ? index % total : 0;

  useEffect(() => {
    if (paused || total <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setIndex((curr) => getNextRotateIndex(curr, total, 1));
    }, AUTO_ROTATE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [total, paused]);

  const goPrev = () => setIndex((curr) => getNextRotateIndex(curr, total, -1));
  const goNext = () => setIndex((curr) => getNextRotateIndex(curr, total, 1));

  return { safeIndex, setIndex, goPrev, goNext };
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
        <div className="inline-flex items-center gap-0.5">
          <button
            type="button"
            onClick={onPrev}
            aria-label={`${label} sebelumnya`}
            className="w-6 h-6 rounded-[7px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--mut)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer"
          >
            <ChevronLeft size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label={`${label} berikutnya`}
            className="w-6 h-6 rounded-[7px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--in)] text-[var(--mut)] hover:text-[var(--ink)] grid place-items-center transition-colors cursor-pointer"
          >
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

function LevelMemberDarkPill({ level }: { level: string }) {
  const darkClasses =
    level === "Platinum"
      ? "bg-[#DDF3E4] text-[#0E4A22] border-[#9FD5AE]"
      : level === "Gold"
      ? "bg-[#F6F3D4] text-[#5C5208] border-[#DFD893]"
      : "bg-[#F3F5F1] text-[#12261A] border-[#DCE4DC]";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold leading-4 whitespace-nowrap ${darkClasses}`}
    >
      {level}
    </span>
  );
}

/**
 * Kartu Spotlight Top 5 SM (Store Manager) dengan animasi geser horizontal halus & pause on hover.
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

  const { safeIndex, setIndex, goPrev, goNext } = useAutoRotateIndex(
    sourceList.length,
    paused
  );

  const isInteractive = Boolean(onSelectOutlet && !previewMock);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-4 py-3.5 min-w-0 flex flex-col justify-between gap-2.5 flex-1"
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
            Top 5 SM
          </h2>
          <button
            type="button"
            aria-pressed={previewMock}
            onClick={() => {
              setPreviewMock((v) => !v);
              setIndex(0);
            }}
            title="Preview simulasi 5 SM"
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10.5px] font-semibold transition-colors cursor-pointer shrink-0 ${
              previewMock
                ? "bg-[var(--warnbg)] text-[var(--warn)] border-[#8E8A22]/60"
                : "bg-[var(--bg)] text-[var(--mut)] border-[var(--line)] hover:text-[var(--ink)]"
            }`}
          >
            <FlaskConical size={10} aria-hidden="true" />
            <span>{previewMock ? "Simulasi" : "Preview"}</span>
          </button>
        </div>

        <RotateHeaderControls
          currentIndex={safeIndex}
          total={sourceList.length}
          onPrev={goPrev}
          onNext={goNext}
          onSelectIndex={setIndex}
          label="Top 5 SM"
        />
      </div>

      {sourceList.length === 0 ? (
        <div className="flex-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3 flex items-center justify-center text-center text-[12px] text-[var(--mut)]">
          Belum ada akun SM aktif pada filter ini.
        </div>
      ) : (
        <div className="overflow-hidden rounded-[16px] flex-1">
          <div
            className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
          >
            {sourceList.map((sm, idx) => {
              const rank = idx + 1;
              const isFirst = rank === 1;
              const isVisible = idx === safeIndex;

              const slideInner = (
                <div className="flex flex-col justify-between gap-2.5 h-full">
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

              const cardStyle = `group h-full w-full rounded-[16px] border p-3.5 text-left transition-[opacity,transform,border-color,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isVisible ? "opacity-100 scale-100" : "opacity-60 scale-[0.98]"
              } ${
                isFirst
                  ? "bg-gradient-to-br from-[#0D3B22] to-[#174A2E] border-[#1E6B35] text-white"
                  : "bg-[#F8FAFC] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
              }`;

              return (
                <div
                  key={sm.id}
                  aria-hidden={!isVisible}
                  className="w-full shrink-0 h-full"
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
 * Kartu Spotlight Top 5 Member dengan animasi geser horizontal halus & pause on hover.
 */
export function RotatingTopMemberCard({
  members,
}: {
  members: TopMemberItem[];
}) {
  const [paused, setPaused] = useState(false);

  const { safeIndex, setIndex, goPrev, goNext } = useAutoRotateIndex(
    members.length,
    paused
  );

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-4 py-3.5 min-w-0 flex flex-col justify-between gap-2.5 flex-1"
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
            Top 5 Member
          </h2>
        </div>

        <RotateHeaderControls
          currentIndex={safeIndex}
          total={members.length}
          onPrev={goPrev}
          onNext={goNext}
          onSelectIndex={setIndex}
          label="Top 5 Member"
        />
      </div>

      {members.length === 0 ? (
        <div className="flex-1 rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3 flex items-center justify-center text-center text-[12px] text-[var(--mut)]">
          Belum ada peringkat member.
        </div>
      ) : (
        <div className="overflow-hidden rounded-[16px] flex-1">
          <div
            className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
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
                  className="w-full shrink-0 h-full"
                >
                  <Link
                    href={buildMemberDrilldownHref(m)}
                    tabIndex={isVisible ? 0 : -1}
                    className={`group flex flex-col justify-between gap-2.5 h-full w-full rounded-[16px] border p-3.5 transition-[opacity,transform,border-color,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                      isVisible ? "opacity-100 scale-100" : "opacity-60 scale-[0.98]"
                    } ${
                      isFirst
                        ? "bg-gradient-to-br from-[#0D3B22] to-[#174A2E] border-[#1E6B35] text-white"
                        : "bg-[#F8FAFC] border-[#DCE4DC] hover:bg-[var(--card)] hover:border-[var(--brand)]"
                    }`}
                    aria-label={`Peringkat ${rank}: ${m.name}, Level Member ${m.level}, Outlet ${m.branchName || "-"}. Buka data member.`}
                  >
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
                        {isFirst ? (
                          <LevelMemberDarkPill level={m.level} />
                        ) : (
                          <StatusPill
                            variant={
                              m.level === "Platinum"
                                ? "success"
                                : m.level === "Gold"
                                ? "warn"
                                : "neutral"
                            }
                          >
                            {m.level}
                          </StatusPill>
                        )}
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
