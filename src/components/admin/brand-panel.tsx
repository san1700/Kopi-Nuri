"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import {
  deleteBrandAction,
  saveBrandAction,
  setBrandActiveAction,
} from "@/app/actions/brand-outlet";
import { ManageOverlays, type Managed } from "@/components/admin/manage-overlays";
import { OutletPanel, type OutletRow } from "@/components/admin/outlet-panel";
import { BrandLogo } from "@/components/ui/brand-logo";
import { DetailRow, inputClass } from "@/components/ui/data-tools";
import { FormField, StatusPill } from "@/components/ui/kopi-ui";
import { btnSecondary } from "@/components/ui/overlay";
import { formatPhoneDisplay } from "@/lib/phone";

export interface BrandRow extends Managed {
  logoUrl: string | null;
  primaryColor: string;
  outletCount: number;
  activeOutletCount: number;
  memberCount: number;
  staffCount: number;
  rewardCount: number;
}

const num = (n: number) => n.toLocaleString("id-ID");

/** Panel tambah dan ubah Brand. Saat mengubah, semua info Brand dan outletnya ada di sini. */
export function BrandPanel({
  item,
  outlets,
  onClose,
}: {
  item: BrandRow | "new" | null;
  outlets: OutletRow[];
  onClose: () => void;
}) {
  return (
    <ManageOverlays
      noun="Brand"
      item={item}
      onClose={onClose}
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
              <DetailRow label="Logo">
                {b.logoUrl ? <BrandLogo brand={b} /> : "Belum ada"}
              </DetailRow>
              <DetailRow label="Status">{b.isActive ? "Aktif" : "Belum rilis"}</DetailRow>
              <DetailRow label="Member">{num(b.memberCount)}</DetailRow>
              <DetailRow label="Akun staf">{num(b.staffCount)}</DetailRow>
              <DetailRow label="Reward di katalog">{num(b.rewardCount)}</DetailRow>
            </dl>
          )}
        </>
      )}
      extra={(b) => (
        <BrandOutlets brand={b} outlets={outlets.filter((o) => o.brandId === b.id)} />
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
  );
}

/** Outlet milik Brand. Panel ubahnya terbuka di atas panel Brand, lalu kembali ke sini. */
function BrandOutlets({ brand, outlets }: { brand: BrandRow; outlets: OutletRow[] }) {
  const [item, setItem] = useState<OutletRow | "new" | null>(null);
  return (
    <section className="mt-3 border-t border-[var(--line)] pt-4">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h3 className="text-[14.5px] font-bold">
          Outlet{" "}
          <span className="font-medium text-[var(--mut)] tabular-nums">
            {brand.activeOutletCount} aktif dari {brand.outletCount}
          </span>
        </h3>
        <button type="button" className={btnSecondary} onClick={() => setItem("new")}>
          <Plus size={16} />
          Tambah
        </button>
      </div>
      {outlets.length === 0 ? (
        <p className="py-2 text-[13px] text-[var(--mut)]">Belum ada outlet.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]">
          {outlets.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => setItem(o)}
                aria-label={`Ubah outlet ${o.name}`}
                className="group flex w-full items-center gap-3 rounded-[10px] py-3 text-left cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand)]"
              >
                <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-[var(--mut)]">
                  <span className="mb-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <b className="text-[14px] leading-snug text-[var(--ink)]">{o.name}</b>
                    <StatusPill variant={o.isActive ? "success" : "neutral"}>
                      {o.isActive ? "Aktif" : "Nonaktif"}
                    </StatusPill>
                  </span>
                  <span className="block">{o.address || "Alamat belum diisi"}</span>
                  <span className="block tabular-nums">
                    {o.smPhone
                      ? `WhatsApp SM ${formatPhoneDisplay(o.smPhone)}`
                      : "WhatsApp SM belum diisi"}
                  </span>
                  <span className="block tabular-nums">
                    {num(o.memberCount)} member, {num(o.staffCount)} akun staf
                  </span>
                </span>
                <Pencil
                  size={16}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--mut)] group-hover:text-[var(--brand)]"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
      <OutletPanel brandId={brand.id} item={item} onClose={() => setItem(null)} />
    </section>
  );
}
