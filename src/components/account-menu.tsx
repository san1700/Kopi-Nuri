"use client";

import { useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Menu } from "@base-ui/react/menu";
import { ChevronsUpDown, LogOut, Moon, Sun, UserRound } from "lucide-react";
import type { StaffRole } from "@/types/next-auth";
import { setTheme, useTheme, type Theme } from "@/components/ui/appearance";
import { DetailRow } from "@/components/ui/data-tools";
import { Overlay, btnSecondary } from "@/components/ui/overlay";

const itemClass =
  "flex min-h-[42px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px] font-medium cursor-pointer outline-none select-none data-highlighted:bg-[var(--in)]";

const THEMES = [
  { value: "light", label: "Terang", icon: Sun },
  { value: "dark", label: "Gelap", icon: Moon },
] as const;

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
  const profileLabel = (
    <>
      <UserRound size={17} aria-hidden="true" />
      Profil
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
            <span className="block truncate text-[11.5px] text-[#8FB09A]">{roleLabel}</span>
          </span>
          <ChevronsUpDown
            size={16}
            aria-hidden="true"
            className="mr-1 shrink-0 text-[#CFE3D5] mini:hidden"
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
            <Menu.Popup className="w-[232px] origin-[var(--transform-origin)] rounded-[16px] border border-[var(--line)] bg-[var(--card)] p-1.5 text-[var(--ink)] shadow-[0_16px_40px_-8px_rgba(0,0,0,0.3)] outline-none transition duration-150 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none">
              {/* Sidebar terbuka sudah menampilkan nama di tombolnya */}
              <div className="mb-1.5 hidden items-center gap-2.5 border-b border-[var(--line)] px-2.5 pt-1.5 pb-2.5 mini:flex">
                {avatar}
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-[13.5px] font-semibold">{name}</div>
                  <div className="truncate text-[12px] text-[var(--mut)]">{roleLabel}</div>
                </div>
              </div>

              {accountHref ? (
                <Menu.LinkItem
                  closeOnClick
                  onClick={onNavigate}
                  className={itemClass}
                  render={<Link href={accountHref} />}
                >
                  {profileLabel}
                </Menu.LinkItem>
              ) : (
                <Menu.Item className={itemClass} onClick={() => setProfileOpen(true)}>
                  {profileLabel}
                </Menu.Item>
              )}

              <Menu.Group className="px-2.5 pt-1.5 pb-2.5">
                <Menu.GroupLabel className="mb-1.5 text-[12px] font-medium text-[var(--mut)]">
                  Tema
                </Menu.GroupLabel>
                <Menu.RadioGroup
                  value={theme}
                  onValueChange={(next: Theme) => setTheme(next)}
                  className="grid grid-cols-2 gap-1 rounded-[12px] bg-[var(--in)] p-1"
                >
                  {THEMES.map(({ value, label, icon: Icon }) => (
                    <Menu.RadioItem
                      key={value}
                      value={value}
                      className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-[9px] text-[13px] font-medium text-[var(--mut)] cursor-pointer outline-none select-none data-unchecked:data-highlighted:text-[var(--ink)] data-highlighted:ring-1 data-highlighted:ring-[var(--mut)]/40 data-checked:bg-[var(--btn)] data-checked:font-semibold data-checked:text-white"
                    >
                      <Icon size={15} aria-hidden="true" />
                      {label}
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              </Menu.Group>

              <Menu.Separator className="mb-1.5 h-px bg-[var(--line)]" />
              <Menu.Item className={`${itemClass} text-[var(--bad)]`} onClick={onLogout}>
                <LogOut size={17} aria-hidden="true" />
                Keluar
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
