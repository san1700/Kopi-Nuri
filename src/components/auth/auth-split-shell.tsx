"use client";

import React from "react";
import Image from "next/image";

interface AuthSplitShellProps {
  /** Tema visual panel kiri: 'staff' untuk admin/kasir, 'member' untuk portal pelanggan */
  variant: "staff" | "member";
  /** Tampilkan panel hero di atas pada layar mobile (< md) seperti desain Figma 390px */
  mobileHero?: "hidden" | "top";
  heroTitle: string;
  heroSubtitle: string;
  brandName: string;
  logoUrl: string | null;
  brandColor?: string;
  formTitle: string;
  formSubtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Agar data-portal-login tetap terbaca CSS global jika dipakai pada /member/login */
  portalLoginAttr?: boolean;
}

/**
 * Ilustrasi vektor khusus bertema Kopi Nuri & Bento Group (tanpa aset eksternal).
 */
function AuthHeroIllustration({
  variant,
  compactMobile = false,
}: {
  variant: "staff" | "member";
  compactMobile?: boolean;
}) {
  if (variant === "staff") {
    return (
      <svg
        viewBox="0 0 360 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full max-w-[330px] h-auto mx-auto select-none"
        aria-hidden="true"
      >
        {/* Bayangan meja */}
        <ellipse cx="180" cy="216" rx="135" ry="12" fill="#0A2114" fillOpacity="0.45" />

        {/* Permukaan meja */}
        <rect x="44" y="190" width="272" height="10" rx="5" fill="#CFE3D5" fillOpacity="0.22" />
        <rect x="76" y="200" width="8" height="16" rx="3" fill="#CFE3D5" fillOpacity="0.16" />
        <rect x="276" y="200" width="8" height="16" rx="3" fill="#CFE3D5" fillOpacity="0.16" />

        {/* Tanaman hias kiri */}
        <path d="M68 172H86L83 190H71L68 172Z" fill="#9FA631" />
        <ellipse cx="77" cy="158" rx="11" ry="16" fill="#56C279" />
        <ellipse cx="67" cy="162" rx="7" ry="11" transform="rotate(-22 67 162)" fill="#8CD9A5" />
        <ellipse cx="87" cy="162" rx="7" ry="11" transform="rotate(22 87 162)" fill="#3E9F5E" />

        {/* Monitor kasir / dashboard utama */}
        <rect x="164" y="172" width="32" height="18" rx="3" fill="#E2F2E7" fillOpacity="0.45" />
        <rect x="148" y="186" width="64" height="5" rx="2.5" fill="#E2F2E7" fillOpacity="0.65" />
        <rect
          x="104"
          y="64"
          width="152"
          height="112"
          rx="14"
          fill="#0D2618"
          stroke="#CFE3D5"
          strokeOpacity="0.35"
          strokeWidth="2"
        />
        <rect x="114" y="74" width="132" height="92" rx="8" fill="#133824" />

        {/* Elemen grafik di dalam layar monitor */}
        <rect x="124" y="84" width="54" height="8" rx="4" fill="#E2F2E7" fillOpacity="0.85" />
        <rect x="124" y="96" width="34" height="5" rx="2.5" fill="#8FB09A" fillOpacity="0.7" />
        <rect x="190" y="84" width="46" height="18" rx="6" fill="#1E6B35" stroke="#56C279" strokeOpacity="0.5" />
        <circle cx="201" cy="93" r="4" fill="#9FA631" />
        <rect x="209" y="90.5" width="20" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.85" />

        {/* Batang chart & garis tren */}
        <rect x="126" y="138" width="14" height="18" rx="4" fill="#2E9150" fillOpacity="0.65" />
        <rect x="146" y="128" width="14" height="28" rx="4" fill="#2E9150" fillOpacity="0.8" />
        <rect x="166" y="132" width="14" height="24" rx="4" fill="#2E9150" fillOpacity="0.7" />
        <rect x="186" y="116" width="14" height="40" rx="4" fill="#56C279" />
        <rect x="206" y="122" width="14" height="34" rx="4" fill="#9FA631" />
        <path
          d="M132 126C146 118 158 122 173 114C188 106 200 100 214 106"
          stroke="#F2495A"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="214" cy="106" r="4" fill="#F2495A" stroke="#FFFFFF" strokeWidth="1.5" />

        {/* Kartu QR melayang kiri */}
        <g transform="translate(56 84) rotate(-8)">
          <rect
            width="64"
            height="46"
            rx="10"
            fill="#FFFFFF"
            fillOpacity="0.96"
          />
          <rect x="8" y="10" width="22" height="22" rx="4" fill="#10331F" />
          <rect x="12" y="14" width="6" height="6" rx="1" fill="#FFFFFF" />
          <rect x="20" y="14" width="6" height="6" rx="1" fill="#FFFFFF" />
          <rect x="12" y="22" width="6" height="6" rx="1" fill="#FFFFFF" />
          <rect x="21" y="22" width="5" height="5" rx="1" fill="#9FA631" />
          <rect x="35" y="12" width="21" height="5" rx="2.5" fill="#10331F" />
          <rect x="35" y="21" width="16" height="4" rx="2" fill="#5E7064" fillOpacity="0.6" />
          <rect x="35" y="29" width="18" height="4" rx="2" fill="#1E6B35" fillOpacity="0.4" />
        </g>

        {/* Gelas kopi kanan */}
        <g transform="translate(264 146)">
          <path d="M4 12H32L29 44H7L4 12Z" fill="#FFFFFF" fillOpacity="0.94" />
          <rect x="2" y="6" width="32" height="6" rx="3" fill="#DDF3E4" />
          <rect x="7" y="21" width="22" height="12" rx="3" fill="#1E6B35" />
          <circle cx="18" cy="27" r="3.5" fill="#9FA631" />
        </g>

        {/* Badge poin kanan atas */}
        <g transform="translate(248 56) rotate(7)">
          <rect width="74" height="32" rx="12" fill="#FFFFFF" fillOpacity="0.95" />
          <circle cx="16" cy="16" r="8" fill="#E2F2E7" />
          <circle cx="16" cy="16" r="4" fill="#1E6B35" />
          <rect x="29" y="10" width="34" height="5" rx="2.5" fill="#10331F" />
          <rect x="29" y="18" width="24" height="4" rx="2" fill="#5E7064" fillOpacity="0.7" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 360 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`w-full h-auto mx-auto select-none ${
        compactMobile
          ? "max-w-[165px] min-[380px]:max-w-[235px] sm:max-w-[265px] md:max-w-[330px]"
          : "max-w-[330px]"
      }`}
      aria-hidden="true"
    >
      <ellipse cx="180" cy="214" rx="128" ry="12" fill="#0A2114" fillOpacity="0.45" />

      {/* Kartu Member Digital Utama */}
      <g transform="translate(72 48) rotate(-3)">
        <rect
          width="216"
          height="132"
          rx="18"
          fill="#FFFFFF"
          fillOpacity="0.97"
        />
        <rect x="16" y="18" width="44" height="14" rx="7" fill="#E2F2E7" />
        <circle cx="25" cy="25" r="3.5" fill="#1E6B35" />
        <rect x="32" y="23" width="21" height="4" rx="2" fill="#1E6B35" />

        <rect x="16" y="44" width="94" height="10" rx="5" fill="#10331F" />
        <rect x="16" y="60" width="66" height="6" rx="3" fill="#5E7064" fillOpacity="0.6" />

        {/* Progress level bar */}
        <rect x="16" y="84" width="112" height="8" rx="4" fill="#EFF3EE" />
        <rect x="16" y="84" width="78" height="8" rx="4" fill="#1E6B35" />
        <rect x="16" y="99" width="54" height="6" rx="3" fill="#9FA631" />

        {/* QR Code */}
        <rect x="144" y="20" width="56" height="56" rx="10" fill="#10331F" />
        <rect x="151" y="27" width="16" height="16" rx="3" fill="#FFFFFF" />
        <rect x="155" y="31" width="8" height="8" rx="1.5" fill="#10331F" />
        <rect x="177" y="27" width="16" height="16" rx="3" fill="#FFFFFF" />
        <rect x="181" y="31" width="8" height="8" rx="1.5" fill="#10331F" />
        <rect x="151" y="53" width="16" height="16" rx="3" fill="#FFFFFF" />
        <rect x="155" y="57" width="8" height="8" rx="1.5" fill="#10331F" />
        <rect x="175" y="51" width="8" height="8" rx="2" fill="#9FA631" />
        <rect x="185" y="61" width="8" height="8" rx="2" fill="#56C279" />
      </g>

      {/* Cup Kopi depan kanan */}
      <g transform="translate(248 128) rotate(5)">
        <path d="M4 16H48L43 68H9L4 16Z" fill="#EFF3EE" />
        <rect x="1" y="8" width="50" height="9" rx="4.5" fill="#FFFFFF" />
        <rect x="7" y="32" width="38" height="18" rx="4" fill="#1E6B35" />
        <circle cx="26" cy="41" r="5" fill="#F2495A" />
      </g>

      {/* Voucher Badge kiri bawah */}
      <g transform="translate(46 146) rotate(-6)">
        <rect width="98" height="40" rx="12" fill="#9FA631" />
        <circle cx="19" cy="20" r="9" fill="#10331F" fillOpacity="0.22" />
        <circle cx="19" cy="20" r="4" fill="#FFFFFF" />
        <rect x="34" y="13" width="50" height="5" rx="2.5" fill="#FFFFFF" />
        <rect x="34" y="22" width="34" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.8" />
      </g>
    </svg>
  );
}

/**
 * Shell split-card modern untuk halaman autentikasi (/login, /member/login, /member/daftar).
 * Menempatkan hero visual hijau Bento Group di kiri & formulir bersih di kanan.
 */
export function AuthSplitShell({
  variant,
  mobileHero = "hidden",
  heroTitle,
  heroSubtitle,
  brandName,
  logoUrl,
  brandColor,
  formTitle,
  formSubtitle,
  children,
  footer,
  portalLoginAttr = false,
}: AuthSplitShellProps) {
  const showMobileHero = mobileHero === "top";

  return (
    <div
      data-portal-login={portalLoginAttr ? "true" : undefined}
      className={`relative min-h-screen w-full text-[var(--ink)] flex overflow-x-hidden ${
        showMobileHero
          ? "bg-[var(--card)] md:bg-[var(--bg)] items-stretch md:items-center justify-center p-0 md:px-6 lg:px-8 md:py-6"
          : "bg-[var(--bg)] items-center justify-center px-3 min-[360px]:px-4 py-4 min-[360px]:py-6 sm:px-6 lg:px-8"
      }`}
    >
      {/* Aksen latar lembut */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 overflow-hidden ${
          showMobileHero ? "hidden md:block" : ""
        }`}
      >
        <div className="absolute -top-32 -right-24 w-96 h-96 rounded-full bg-[var(--brand)]/[0.07] blur-3xl" />
        <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-[var(--olive)]/[0.08] blur-3xl" />
      </div>

      <div
        className={`page-enter relative w-full ${
          showMobileHero ? "md:max-w-[940px]" : "max-w-[940px]"
        }`}
      >
        <div
          className={
            showMobileHero
              ? "bg-[var(--card)] md:border md:border-[var(--line)] md:rounded-[28px] md:p-4 flex flex-col md:grid md:grid-cols-[1.02fr_1fr] md:gap-6 items-stretch min-h-screen md:min-h-0 md:shadow-[0_20px_50px_-18px_rgba(16,51,31,0.14),0_4px_14px_-4px_rgba(16,51,31,0.06)]"
              : "bg-[var(--card)] border border-[var(--line)] rounded-[28px] p-3 sm:p-4 grid grid-cols-1 md:grid-cols-[1.02fr_1fr] gap-4 md:gap-6 items-stretch shadow-[0_20px_50px_-18px_rgba(16,51,31,0.14),0_4px_14px_-4px_rgba(16,51,31,0.06)]"
          }
        >
          {/* Panel Hero Kiri (Desktop/Tablet, dan Atas pada mobile jika mobileHero="top") */}
          <div
            className={`${
              showMobileHero
                ? "flex rounded-b-[24px] min-[380px]:rounded-b-[28px] md:rounded-[22px] px-4 min-[380px]:px-6 pt-[max(1.125rem,calc(env(safe-area-inset-top,0px)+0.875rem))] min-[380px]:pt-[max(2.25rem,calc(env(safe-area-inset-top,0px)+1.5rem))] pb-3.5 min-[380px]:pb-6 md:p-8 lg:p-9"
                : "hidden md:flex rounded-[22px] p-8 lg:p-9"
            } flex-col justify-between bg-gradient-to-br from-[#10331F] via-[#174A2E] to-[#1E6B35] text-white relative overflow-hidden`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full bg-white/[0.06]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-12 -bottom-16 w-48 h-48 rounded-full bg-[var(--olive)]/[0.14]"
            />

            <div className="relative z-10">
              <h2
                className={`${
                  showMobileHero
                    ? "text-[20px] min-[380px]:text-[25px] md:text-[26px] lg:text-[29px]"
                    : "text-[26px] lg:text-[29px]"
                } font-semibold tracking-[-0.025em] leading-[1.18] text-white text-balance`}
              >
                {heroTitle}
              </h2>
              <p
                className={`${
                  showMobileHero
                    ? "text-[12px] min-[380px]:text-[13px] md:text-[13.5px] mt-1.5 min-[380px]:mt-2.5 md:mt-3"
                    : "text-[13.5px] mt-3"
                } leading-[1.5] min-[380px]:leading-[1.55] text-[#CFE3D5] max-w-[330px] text-pretty`}
              >
                {heroSubtitle}
              </p>
            </div>

            <div
              className={`relative z-10 ${
                showMobileHero ? "pt-2 min-[380px]:pt-4 md:pt-6" : "pt-4 md:pt-6"
              }`}
            >
              <AuthHeroIllustration
                variant={variant}
                compactMobile={showMobileHero}
              />
            </div>
          </div>

          {/* Panel Form Kanan / Bawah */}
          <div
            className={`flex flex-col justify-center min-w-0 ${
              showMobileHero
                ? "px-4 min-[380px]:px-6 pt-3.5 min-[380px]:pt-6 pb-6 min-[380px]:pb-8 md:px-6 lg:px-8 md:py-7"
                : "px-2.5 min-[360px]:px-3 py-4 min-[360px]:py-5 sm:px-6 md:px-6 lg:px-8 md:py-7"
            }`}
          >
            {/* Logo Brand + Judul Form */}
            <div
              className={`flex flex-col items-center text-center ${
                showMobileHero ? "mb-3 min-[380px]:mb-5 md:mb-6" : "mb-5 sm:mb-6"
              }`}
            >
              <div
                className={`${
                  showMobileHero ? "mb-1.5 min-[380px]:mb-2 md:mb-3" : "mb-2.5 sm:mb-3"
                } flex items-center justify-center`}
              >
                {logoUrl ? (
                  <Image
                    src={logoUrl}
                    alt={`Logo ${brandName}`}
                    width={88}
                    height={88}
                    priority
                    className={`${
                      showMobileHero
                        ? "w-[52px] h-[52px] min-[380px]:w-[74px] min-[380px]:h-[74px] md:w-[88px] md:h-[88px]"
                        : "w-16 h-16 min-[360px]:w-20 min-[360px]:h-20 sm:w-[88px] sm:h-[88px]"
                    } object-contain dark:rounded-[18px] dark:bg-white dark:p-1.5`}
                  />
                ) : (
                  <div
                    className="w-14 h-14 min-[380px]:w-16 min-[380px]:h-16 rounded-[18px] flex items-center justify-center text-white font-bold text-xl"
                    style={{ backgroundColor: brandColor || "#1E6B35" }}
                  >
                    {brandName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <h1
                className={`${
                  showMobileHero
                    ? "text-[19px] min-[380px]:text-[21px] sm:text-[23px] md:text-[25px]"
                    : "text-[21px] min-[360px]:text-[23px] sm:text-[25px]"
                } font-semibold tracking-[-0.025em] text-[var(--ink)] leading-[1.2] text-balance`}
              >
                {formTitle}
              </h1>
              {formSubtitle && (
                <p
                  className={`${
                    showMobileHero
                      ? "text-[12px] min-[380px]:text-[12.5px] md:text-[13px] mt-1 min-[380px]:mt-2 md:mt-1.5"
                      : "text-[12.5px] md:text-[13px] mt-1.5"
                  } text-[var(--mut)] leading-[1.45] max-w-[320px] text-pretty`}
                >
                  {formSubtitle}
                </p>
              )}
            </div>

            {children}

            {footer && (
              <div className={showMobileHero ? "mt-4 md:mt-5" : "mt-5"}>
                {footer}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
