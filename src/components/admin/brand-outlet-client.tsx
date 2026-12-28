"use client";

import { useState, type ReactNode } from "react";
import { MapPin, MessageCircle, Pencil, Plus, Store, Users } from "lucide-react";
import { BrandPanel, type BrandRow } from "@/components/admin/brand-panel";
import { useGmScope } from "@/components/admin/gm-scope";
import { ScopeCards } from "@/components/admin/gm-scope-cards";
import { OutletPanel, type OutletRow } from "@/components/admin/outlet-panel";
import { BrandLogo } from "@/components/ui/brand-logo";
import { SearchBox, cardClass } from "@/components/ui/data-tools";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { btnPrimary } from "@/components/ui/overlay";
import { formatPhoneDisplay } from "@/lib/phone";

const num = (n: number) => n.toLocaleString("id-ID");
/** Tombol nama yang area kliknya menutupi seluruh kartu. */
const cardButton =
  "text-left cursor-pointer outline-none after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:ring-2";
/** Pencarian baru berguna kalau outletnya lebih dari tiga baris kartu. */
const SEARCH_FROM = 10;

/** Kartu semua Brand, lalu isi satu Brand: kartu Brand itu dan kartu tiap outletnya. */
export function BrandOutletClient({
  brands,
  outlets,
}: {
  brands: BrandRow[];
  outlets: OutletRow[];
}) {
  const gm = useGmScope();
  const [brandItem, setBrandItem] = useState<BrandRow | "new" | null>(null);
  const [outletItem, setOutletItem] = useState<OutletRow | "new" | null>(null);
  const brand = brands.find((b) => b.id === gm?.brandId);

  return (
    <div>
      <PageHeader
        title="Brand & outlet"
        subtitle="Pilih Brand untuk mengatur outletnya"
        actions={
          <button
            type="button"
            className={`${btnPrimary} max-sm:w-full`}
            onClick={() => (brand ? setOutletItem("new") : setBrandItem("new"))}
          >
            <Plus size={17} />
            Tambah {brand ? "outlet" : "Brand"}
          </button>
        }
      />
      {brand ? (
        <div
          key={brand.id}
          aria-busy={gm?.pending}
          className={`transition-opacity ${gm?.pending ? "opacity-60" : ""}`}
        >
          <BrandCard brand={brand} onEdit={() => setBrandItem(brand)} />
          <OutletCards
            outlets={outlets.filter((o) => o.brandId === brand.id)}
            onEdit={setOutletItem}
          />
        </div>
      ) : (
        <ScopeCards
          need="brand"
          stats={(outletIds) => {
            const own = outlets.filter((o) => outletIds.includes(o.id));
            const noPhone = own.filter((o) => o.isActive && !o.smPhone).length;
            return {
              amount: own.reduce((sum, o) => sum + o.memberCount, 0),
              text: noPhone ? `member · ${noPhone} outlet belum ada nomor SM` : "member",
            };
          }}
        />
      )}
      <BrandPanel
        // Angkanya ikut terbaru setelah outlet diubah dari panel ini
        item={brands.find((b) => brandItem !== "new" && b.id === brandItem?.id) ?? brandItem}
        outlets={outlets}
        onClose={() => setBrandItem(null)}
      />
      <OutletPanel
        brandId={brand?.id ?? ""}
        item={outletItem}
        onClose={() => setOutletItem(null)}
      />
    </div>
  );
}

function EditCorner() {
  return (
    <span aria-hidden="true" className="notch-corner">
      <Pencil size={16} />
    </span>
  );
}

function BrandCard({ brand, onEdit }: { brand: BrandRow; onEdit: () => void }) {
  const mut = brand.isActive ? "text-[#D5EAD9]" : "text-[var(--mut)]";
  const facts = [
    ["Outlet aktif", `${brand.activeOutletCount} dari ${brand.outletCount}`],
    ["Member", num(brand.memberCount)],
  ];
  return (
    <section
      className={`notch-card notch-link flex flex-col gap-5 overflow-hidden rounded-[20px] p-4 sm:p-5 lg:flex-row lg:items-center lg:gap-14 ${
        brand.isActive ? "notch-card-hero text-white" : "notch-card-stat"
      }`}
    >
      <EditCorner />
      <div className="flex min-w-0 items-center gap-3.5 pr-10 lg:pr-0">
        <BrandLogo
          brand={brand}
          className="size-16 rounded-[18px] border border-[var(--line)] text-[18px]"
        />
        <div className="min-w-0">
          <h2 className="text-[20px] font-bold leading-snug tracking-[-0.025em] text-balance">
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Ubah Brand ${brand.name}`}
              className={`${cardButton} after:ring-inset ${
                brand.isActive
                  ? "focus-visible:after:ring-[#7FCF98]"
                  : "focus-visible:after:ring-[var(--brand)]"
              }`}
            >
              {brand.name}
            </button>
          </h2>
          {brand.isActive ? (
            <span className="inline-flex rounded-full bg-white/15 px-2.5 py-0.5 text-[12px] font-semibold">
              Aktif
            </span>
          ) : (
            <StatusPill variant="neutral">Belum rilis</StatusPill>
          )}
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-9 gap-y-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className={`text-[12.5px] ${mut}`}>{label}</dt>
            <dd className="mt-0.5 text-[17px] font-bold tracking-[-0.02em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function OutletCards({
  outlets,
  onEdit,
}: {
  outlets: OutletRow[];
  onEdit: (outlet: OutletRow | "new") => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visible = outlets.filter((o) =>
    `${o.name} ${o.address ?? ""}`.toLowerCase().includes(query)
  );

  return (
    <section>
      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[16.5px] font-bold tracking-[-0.02em]">
          Outlet <span className="font-medium text-[var(--mut)] tabular-nums">{outlets.length}</span>
        </h2>
        {outlets.length >= SEARCH_FROM && (
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Cari outlet"
            placeholder="Cari outlet"
          />
        )}
      </div>
      {visible.length === 0 ? (
        <div className={cardClass}>
          <EmptyState
            icon={<Store size={24} />}
            title={outlets.length ? "Tidak ada outlet yang cocok" : "Belum ada outlet"}
            description={
              outlets.length
                ? "Ubah pencariannya."
                : "Member mendaftar lewat outlet, jadi tambahkan minimal satu."
            }
            action={
              outlets.length ? undefined : (
                <button type="button" className={btnPrimary} onClick={() => onEdit("new")}>
                  <Plus size={17} />
                  Tambah outlet
                </button>
              )
            }
          />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((o) => (
            <li
              key={o.id}
              className="notch-card notch-card-stat notch-link flex flex-col gap-4 p-4 sm:p-5"
            >
              <EditCorner />
              <div className="flex min-w-0 items-center gap-3 pr-10">
                <span
                  aria-hidden="true"
                  className={`grid size-11 shrink-0 place-items-center rounded-[13px] ${
                    o.isActive
                      ? "bg-[var(--mint)] text-[var(--brand)]"
                      : "bg-[var(--in)] text-[var(--mut)]"
                  }`}
                >
                  <Store size={20} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[15.5px] font-bold leading-snug tracking-[-0.02em] text-balance">
                    <button
                      type="button"
                      onClick={() => onEdit(o)}
                      aria-label={`Ubah outlet ${o.name}`}
                      className={`${cardButton} focus-visible:after:ring-[var(--brand)]`}
                    >
                      {o.name}
                    </button>
                  </h3>
                  <StatusPill variant={o.isActive ? "success" : "neutral"}>
                    {o.isActive ? "Aktif" : "Nonaktif"}
                  </StatusPill>
                </div>
              </div>
              <ul className="space-y-1.5 text-[13px] text-[var(--mut)]">
                <Fact icon={<MapPin size={15} />}>{o.address || "Alamat belum diisi"}</Fact>
                <Fact icon={<MessageCircle size={15} />} warn={o.isActive && !o.smPhone}>
                  {o.smPhone ? formatPhoneDisplay(o.smPhone) : "Nomor Store Manager belum diisi"}
                </Fact>
                <Fact icon={<Users size={15} />}>
                  {num(o.memberCount)} member, {num(o.staffCount)} akun staf
                </Fact>
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Fact({ icon, warn, children }: { icon: ReactNode; warn?: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-start gap-2 ${warn ? "font-medium text-[var(--warn)]" : ""}`}>
      <span aria-hidden="true" className="mt-0.5 shrink-0">
        {icon}
      </span>
      <span className="line-clamp-2 min-w-0 tabular-nums">{children}</span>
    </li>
  );
}
