"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Crown, Trophy } from "lucide-react";

export interface MemberTopEntry {
  rank: number;
  name: string;
}

interface MemberTopMembersCardProps {
  topMembers: MemberTopEntry[];
  brandName: string;
  currentMemberName: string;
  isKopiNuri?: boolean;
}

const AUTO_SLIDE_INTERVAL_MS = 3600;
const RESUME_AFTER_INTERACTION_MS = 5000;
const SWIPE_THRESHOLD_PX = 36;

function cleanDisplayName(rawName: string): string {
  return rawName.replace(/_/g, " ").trim() || rawName;
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) {
    return "bg-[#FEF3C7] text-[#78350F] border-[#D97706]/40";
  }
  if (rank === 2) {
    return "bg-[#E6ECE7] text-[#1E3024] border-[#BDC9C0]";
  }
  if (rank === 3) {
    return "bg-[#FBEAD8] text-[#7C3A16] border-[#E4BA95]";
  }
  return "bg-[var(--card)] text-[#495B4F] border-[var(--line)]";
}

export function MemberTopMembersCard({
  topMembers,
  brandName,
  currentMemberName,
  isKopiNuri = true,
}: MemberTopMembersCardProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const total = topMembers.length;
  const safeIndex = total > 0 ? activeIndex % total : 0;
  const normalizedCurrent = cleanDisplayName(currentMemberName).toLowerCase();

  const pauseTemporarily = useCallback(() => {
    setIsPaused(true);
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => {
      setIsPaused(false);
    }, RESUME_AFTER_INTERACTION_MS);
  }, []);

  const goToIndex = useCallback(
    (nextIndex: number) => {
      if (total <= 0) return;
      setActiveIndex(((nextIndex % total) + total) % total);
    },
    [total]
  );

  // Sinkronkan prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Pantau visibilitas di viewport agar auto-slide berhenti saat di luar layar
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInView(entry?.isIntersecting ?? true);
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Auto-slide halus berurutan #1 -> #5
  useEffect(() => {
    if (total <= 1 || isPaused || !isInView || prefersReducedMotion) {
      return;
    }

    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setActiveIndex((prev) => (prev + 1) % total);
    }, AUTO_SLIDE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isInView, isPaused, prefersReducedMotion, total]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const handleStep = (delta: number) => {
    pauseTemporarily();
    goToIndex(safeIndex + delta);
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Pengumuman Top 5 Member"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      className="mx-4 mt-3.5 bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4.5 shadow-[var(--sh)]"
    >
      {/* Header Ringkas */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-[10px] bg-[var(--in)] border border-[var(--line)] text-[var(--brand)] flex items-center justify-center flex-shrink-0">
            <Trophy className="w-4 h-4 stroke-[2.15]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] min-[360px]:text-[13.5px] font-bold text-[var(--ink)] leading-tight truncate">
              Top 5 Member Teratas
            </h3>
            <p className="text-[11px] text-[var(--mut)] mt-0.5 truncate">
              {brandName}
            </p>
          </div>
        </div>

        {total > 1 && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label="Peringkat sebelumnya"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-semibold text-[var(--mut)] tabular-nums min-w-[26px] text-center">
              {safeIndex + 1}/{total}
            </span>
            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label="Peringkat berikutnya"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-[var(--line)] text-[var(--mut)] hover:text-[var(--ink)] hover:bg-[var(--in)] active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {total === 0 ? (
        <div className="py-4 text-center rounded-[14px] bg-[var(--in)]/60 text-[var(--mut)] text-[12.5px]">
          Belum ada peringkat member saat ini
        </div>
      ) : (
        <>
          {/* Carousel 1 Slide Penuh Bergeser Smooth */}
          <div
            className="overflow-hidden rounded-[14px]"
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
              pauseTemporarily();
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
              const diff = touchStartXRef.current - endX;
              touchStartXRef.current = null;
              if (Math.abs(diff) >= SWIPE_THRESHOLD_PX) {
                goToIndex(safeIndex + (diff > 0 ? 1 : -1));
              }
            }}
          >
            <ol
              aria-label="Daftar Top 5 Member"
              className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
              style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
            >
              {topMembers.map((entry, idx) => {
                const displayName = cleanDisplayName(entry.name);
                const isCurrent =
                  displayName.toLowerCase() === normalizedCurrent;
                const isVisible = idx === safeIndex;

                return (
                  <li
                    key={entry.rank}
                    aria-hidden={!isVisible}
                    className="w-full shrink-0"
                  >
                    <div
                      className={`flex items-center justify-between gap-3 rounded-[14px] border px-3.5 py-3 ${
                        entry.rank === 1 && isKopiNuri
                          ? "bg-[#F3F8F4] border-[#C5DEC9]"
                          : isCurrent
                            ? "bg-[#F1F8F3] border-[#B6DCC2]"
                            : "bg-[var(--in)]/70 border-[var(--line)]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className={`inline-flex items-center justify-center gap-1 h-7 min-w-[28px] px-2 rounded-full border text-[11.5px] font-extrabold tabular-nums shrink-0 ${getRankBadgeClass(
                            entry.rank
                          )}`}
                        >
                          {entry.rank === 1 && (
                            <Crown className="w-3 h-3 stroke-[2.25]" aria-hidden="true" />
                          )}
                          <span>#{entry.rank}</span>
                        </span>

                        <span
                          className={`text-[14px] truncate ${
                            isCurrent || entry.rank === 1
                              ? "font-bold text-[var(--ink)]"
                              : "font-semibold text-[var(--ink)]"
                          }`}
                          title={displayName}
                        >
                          {displayName}
                        </span>
                      </div>

                      {isCurrent && (
                        <span className="text-[11px] font-bold text-[#165429] bg-[var(--mint)] px-2.5 py-0.5 rounded-full shrink-0">
                          Anda
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Indikator Titik Minimalis */}
          {total > 1 && (
            <div
              className="mt-2.5 flex items-center justify-center gap-1.5"
              role="tablist"
              aria-label="Pilih peringkat member"
            >
              {topMembers.map((entry, idx) => {
                const active = idx === safeIndex;
                return (
                  <button
                    key={entry.rank}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Peringkat ${entry.rank}: ${cleanDisplayName(entry.name)}`}
                    onClick={() => {
                      pauseTemporarily();
                      goToIndex(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      active
                        ? "w-5 bg-[var(--brand)]"
                        : "w-1.5 bg-[var(--line)] hover:bg-[var(--mut)]"
                    }`}
                  />
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
