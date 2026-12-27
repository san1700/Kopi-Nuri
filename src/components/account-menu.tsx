"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Menu } from "@base-ui/react/menu";
import { ArrowUpRight, Check, ChevronsUpDown, LogOut, Moon, Sun } from "lucide-react";
import type { StaffRole } from "@/types/next-auth";
import { setTheme, useTheme, type Theme } from "@/components/ui/appearance";
import { DetailRow } from "@/components/ui/data-tools";
import { Overlay, btnSecondary } from "@/components/ui/overlay";

const THEMES = [
  { value: "light", label: "Terang", icon: Sun, scene: "theme-scene text-[#14261B]" },
  { value: "dark", label: "Gelap", icon: Moon, scene: "theme-scene theme-scene-dark text-white" },
] as const;

/** Kartu identitas di kepala menu; seluruhnya membuka profil. */
const profileClass =
  "group notch-card notch-card-hero notch-link block p-3.5 text-white cursor-pointer outline-none select-none";
const profileStyle = { "--n": 0.8 } as CSSProperties;

/** Menu akun di dasar sidebar staf: profil, tema, dan keluar. */
export function AccountMenu({
  role,
  name,
  roleLabel,
  mini,
  accountHref,
  onNavigate,
  onLogout,
}: {
  role: StaffRole;
  name: string;
  roleLabel: string;
  mini: boolean;
  /** Halaman ubah akun; hanya GM yang boleh mengubah akunnya sendiri. */
  accountHref: string | null;
  onNavigate: () => void;
  onLogout: () => void;
}) {
  const { data: session } = useSession();
  const theme = useTheme();
  const [profileOpen, setProfileOpen] = useState(false);

  const avatar = (
    <span
      aria-hidden="true"
      className="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-[var(--olive)] text-[14px] font-bold text-[#10331F]"
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
  const profileCard = (
    <>
      <span
        aria-hidden="true"
        className="notch-corner group-data-highlighted:bg-[var(--btn)]! group-data-highlighted:text-white!"
      >
        <ArrowUpRight size={16} />
      </span>
      <span
        aria-hidden="true"
        className="grid size-11 place-items-center rounded-[14px] bg-[var(--olive)] text-[18px] font-bold text-[#10331F]"
      >
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="mt-4 block text-[16px] font-bold leading-[1.25] tracking-[-0.02em] text-balance">
        {name}
      </span>
      <span className="mt-1 flex items-baseline justify-between gap-3 text-[12.5px] text-[#D5EAD9]">
        {roleLabel}
        <span className="font-semibold text-white">Profil</span>
      </span>
    </>
  );

  return (
    <>
      <Menu.Root modal={false}>
        <Menu.Trigger
          aria-label={`Menu akun ${name}`}
          title={mini ? "Menu akun" : undefined}
          className="flex min-h-[50px] w-full items-center gap-2.5 rounded-[14px] bg-white/[0.06] p-2 text-left cursor-pointer transition-colors hover:bg-white/[0.12] data-popup-open:bg-white/[0.12] mini:w-[47px] mini:justify-center mini:bg-transparent mini:p-0 mini:hover:bg-[var(--line)] mini:data-popup-open:bg-[var(--line)]"
        >
          {avatar}
          <span className="min-w-0 flex-1 leading-tight mini:hidden">
            <span className="block truncate text-[13px] font-semibold text-white">{name}</span>
            <span className="block truncate text-[11.5px] text-[var(--side-mut)]">{roleLabel}</span>
          </span>
          <ChevronsUpDown
            size={16}
            aria-hidden="true"
            className="mr-1 shrink-0 text-[var(--side-ink)] mini:hidden"
          />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            side={mini ? "right" : "top"}
            align={mini ? "end" : "start"}
            sideOffset={mini ? 12 : 8}
            collisionPadding={12}
            className="z-[60] outline-none"
          >
            <Menu.Popup className="w-[264px] origin-[var(--transform-origin)] space-y-2 rounded-[28px] border border-[var(--line)] bg-[var(--card)] p-2 text-[var(--ink)] shadow-[0_24px_56px_-12px_rgba(0,0,0,0.35)] outline-none transition duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none">
              {accountHref ? (
                <Menu.LinkItem
                  closeOnClick
                  onClick={onNavigate}
                  className={profileClass}
                  style={profileStyle}
                  render={<Link href={accountHref} />}
                >
                  {profileCard}
                </Menu.LinkItem>
              ) : (
                <Menu.Item
                  className={profileClass}
                  style={profileStyle}
                  onClick={() => setProfileOpen(true)}
                >
                  {profileCard}
                </Menu.Item>
              )}

              <Menu.RadioGroup
                aria-label="Tema"
                value={theme}
                onValueChange={(next: Theme) => setTheme(next)}
                className="grid grid-cols-2 gap-2"
              >
                {THEMES.map(({ value, label, icon: Icon, scene }) => (
                  <Menu.RadioItem
                    key={value}
                    value={value}
                    className={`group relative flex h-[92px] items-start justify-between rounded-[18px] p-2.5 text-[13px] font-semibold ring-1 ring-inset ring-[var(--line)] cursor-pointer outline-none select-none transition-shadow data-highlighted:ring-2 data-highlighted:ring-[var(--mut)] data-checked:ring-2 data-checked:ring-[var(--brand)] ${scene}`}
                  >
                    {label}
                    <Icon size={16} aria-hidden="true" className="mt-0.5 group-data-checked:hidden" />
                    <span
                      aria-hidden="true"
                      className="hidden size-5 place-items-center rounded-full bg-[var(--btn)] text-white group-data-checked:grid"
                    >
                      <Check size={13} strokeWidth={3} />
                    </span>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>

              <Menu.Item
                className="flex min-h-[44px] items-center justify-between rounded-[18px] px-3.5 text-[13.5px] font-semibold text-[var(--bad)] bg-[var(--badbg)] cursor-pointer outline-none select-none transition-shadow data-highlighted:ring-2 data-highlighted:ring-inset data-highlighted:ring-[var(--bad)]/40"
                onClick={onLogout}
              >
                Keluar
                <LogOut size={17} aria-hidden="true" />
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>

      <Overlay
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Profil"
        footer={
          <button type="button" className={btnSecondary} onClick={() => setProfileOpen(false)}>
            Tutup
          </button>
        }
      >
        <dl className="divide-y divide-[var(--line)]">
          <DetailRow label="Nama">{name}</DetailRow>
          <DetailRow label="Peran">{roleLabel}</DetailRow>
          <DetailRow label="Brand">{session?.user?.brandName ?? "-"}</DetailRow>
          <DetailRow label="Outlet">{session?.user?.branchName ?? "-"}</DetailRow>
        </dl>
        <p className="mt-3 text-[13px] text-[var(--mut)]">
          Mau ganti password? Minta {role === "SM" ? "General Manager" : "Store Manager"} meresetnya.
        </p>
      </Overlay>
    </>
  );
}
