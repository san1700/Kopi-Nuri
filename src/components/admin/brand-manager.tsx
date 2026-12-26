"use client";

import { useState } from "react";
import Image from "next/image";
import { Building2, Plus } from "lucide-react";
import {
  deleteBrandAction,
  saveBrandAction,
  setBrandActiveAction,
} from "@/app/actions/brand-outlet";
import { ManageOverlays, type Managed } from "@/components/admin/manage-overlays";
import { DetailRow, SearchBox, cardClass, inputClass } from "@/components/ui/data-tools";
import { DataTable, EmptyState, FormField, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { btnPrimary } from "@/components/ui/overlay";

export interface BrandRow extends Managed {
  logoUrl: string | null;
  primaryColor: string;
  outletCount: number;
  activeOutletCount: number;
  memberCount: number;
}

function BrandLogo({ brand }: { brand: BrandRow }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-[11px] border border-[var(--line)] text-[12px] font-bold text-white"
      style={{ backgroundColor: brand.logoUrl ? "#fff" : brand.primaryColor }}
    >
      {brand.logoUrl ? (
        <Image
          src={brand.logoUrl}
          alt=""
          width={36}
          height={36}
          className="size-full object-contain"
        />
      ) : (
        brand.name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

/** Semua Brand grup. Tidak mengikuti pilihan Brand di atas, supaya semuanya bisa dikelola. */
export function BrandManager({ brands }: { brands: BrandRow[] }) {
  const [search, setSearch] = useState("");
  const [item, setItem] = useState<BrandRow | "new" | null>(null);
  const query = search.trim().toLowerCase();
  const visible = brands.filter((b) => b.name.toLowerCase().includes(query));

  const status = (b: BrandRow) => (
    <StatusPill variant={b.isActive ? "success" : "neutral"}>
      {b.isActive ? "Aktif" : "Belum rilis"}
    </StatusPill>
  );
  const outlets = (b: BrandRow) => `${b.activeOutletCount} aktif dari ${b.outletCount}`;
  const empty = (
    <EmptyState
      icon={<Building2 size={24} />}
      title="Tidak ada Brand yang cocok"
      description="Ubah pencarian, atau tambah Brand baru."
    />
  );

  return (
    <>
      <PageHeader
        title="Brand & outlet"
        actions={
          <button
            type="button"
            className={`${btnPrimary} max-sm:w-full`}
            onClick={() => setItem("new")}
          >
            <Plus size={17} />
            Tambah Brand
          </button>
        }
      />
      <div className={cardClass}>
        <SearchBox value={search} onChange={setSearch} label="Cari Brand" placeholder="Cari Brand" />

        <div className="mt-2 sm:hidden">
          {visible.length === 0 ? (
            empty
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {visible.map((b) => (
                <li
                  key={b.id}
                  className="relative flex items-center gap-3 py-3 active:bg-[var(--in)]"
                >
                  <BrandLogo brand={b} />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setItem(b)}
                      className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer after:absolute after:inset-0 after:content-['']"
                    >
                      {b.name}
                    </button>
                    <span className="block truncate text-[12.5px] text-[var(--mut)]">
                      Outlet: {outlets(b)}
                    </span>
                  </div>
                  {status(b)}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-4 hidden sm:block">
          <DataTable
            isEmpty={visible.length === 0}
            empty={empty}
            columns={["Brand", "Outlet", "Member", "Status"]}
          >
            {visible.map((b) => (
              <tr
                key={b.id}
                onClick={() => setItem(b)}
                className="cursor-pointer transition-colors hover:bg-[var(--bg)]/60"
              >
                <td className="px-3.5 py-3">
                  <span className="flex items-center gap-3">
                    <BrandLogo brand={b} />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setItem(b);
                      }}
                      aria-label={`Kelola ${b.name}`}
                      className="rounded text-left font-bold cursor-pointer hover:underline"
                    >
                      {b.name}
                    </button>
                  </span>
                </td>
                <td className="px-3.5 py-3 text-[13px] tabular-nums">{outlets(b)}</td>
                <td className="px-3.5 py-3 text-[13px] tabular-nums">
                  {b.memberCount.toLocaleString("id-ID")}
                </td>
                <td className="px-3.5 py-3">{status(b)}</td>
              </tr>
            ))}
          </DataTable>
        </div>
      </div>

      <ManageOverlays
        noun="Brand"
        item={item}
        onClose={() => setItem(null)}
        form={(b) => (
          <>
            <FormField label="Nama Brand">
              <input
                name="name"
                required
                minLength={2}
                maxLength={60}
                defaultValue={b?.name}
                className={inputClass}
              />
            </FormField>
            <FormField label="Warna utama" hint="Dipakai di portal dan kartu member.">
              <input
                name="primaryColor"
                type="color"
                defaultValue={(b?.primaryColor ?? "#1F5C2E").toLowerCase()}
                className={`${inputClass} h-11 cursor-pointer p-1!`}
              />
            </FormField>
            {b && (
              <dl className="divide-y divide-[var(--line)]">
                <DetailRow label="Status">{b.isActive ? "Aktif" : "Belum rilis"}</DetailRow>
                <DetailRow label="Outlet">{outlets(b)}</DetailRow>
                <DetailRow label="Member">{b.memberCount.toLocaleString("id-ID")}</DetailRow>
              </dl>
            )}
          </>
        )}
        save={(b, data) =>
          saveBrandAction(b?.id ?? null, {
            name: String(data.get("name")),
            primaryColor: String(data.get("primaryColor")),
          })
        }
        setActive={setBrandActiveAction}
        statusNote={(b) =>
          b.isActive
            ? "Brand hilang dari portal member, jadi member tidak bisa masuk atau mendaftar. Ajakan WhatsApp otomatis juga berhenti. Akun staf dan data poin tidak berubah."
            : "Brand muncul di portal member, dan member bisa mendaftar di outlet yang aktif."
        }
        remove={deleteBrandAction}
        keepReason="Brand ini masih punya outlet, staf, member, atau reward, jadi tidak bisa dihapus."
      />
    </>
  );
}
