"use client";

import { useState } from "react";
import { Plus, Store } from "lucide-react";
import {
  createOutletAction,
  deleteOutletAction,
  setOutletActiveAction,
  updateOutletAction,
} from "@/app/actions/brand-outlet";
import { useGmScope } from "@/components/admin/gm-scope";
import { ManageOverlays, type Managed } from "@/components/admin/manage-overlays";
import {
  CheckGroup,
  ClearFilters,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  SearchBox,
  cardClass,
  inputClass,
} from "@/components/ui/data-tools";
import { DataTable, EmptyState, FormField, PageHeader, StatusPill } from "@/components/ui/kopi-ui";
import { btnPrimary } from "@/components/ui/overlay";
import { formatPhoneDisplay } from "@/lib/phone";

export interface OutletRow extends Managed {
  address: string | null;
  brandId: string;
  smPhone: string | null;
  brand: { name: string; isActive: boolean };
  memberCount: number;
  staffCount: number;
}

const FILTERS = [
  { value: "ACTIVE", label: "Outlet aktif", test: (o: OutletRow) => o.isActive },
  { value: "INACTIVE", label: "Outlet nonaktif", test: (o: OutletRow) => !o.isActive },
  { value: "NO_PHONE", label: "Belum ada nomor SM", test: (o: OutletRow) => !o.smPhone },
] as const;
type FilterKey = (typeof FILTERS)[number]["value"];

/** Aktif dan nonaktif saling melengkapi, sedangkan nomor kosong mempersempit hasilnya. */
function matches(o: OutletRow, picked: FilterKey[]) {
  const status = picked.filter((k) => k !== "NO_PHONE");
  return (
    (status.length === 0 || status.includes(o.isActive ? "ACTIVE" : "INACTIVE")) &&
    (!picked.includes("NO_PHONE") || !o.smPhone)
  );
}

/** Outlet di Brand yang dipilih, atau semua outlet. */
export function OutletManager({ outlets }: { outlets: OutletRow[] }) {
  const gm = useGmScope();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey[]>([]);
  const [draftFilter, setDraftFilter] = useState<FilterKey[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [item, setItem] = useState<OutletRow | "new" | null>(null);

  const query = search.trim().toLowerCase();
  const found = outlets.filter(
    (o) =>
      (!gm?.brandId || o.brandId === gm.brandId) &&
      (!gm?.branchId || o.id === gm.branchId) &&
      `${o.name} ${o.brand.name}`.toLowerCase().includes(query)
  );
  const visible = found.filter((o) => matches(o, filter));

  const phone = (o: OutletRow) =>
    o.smPhone ? (
      <span className="tabular-nums">{formatPhoneDisplay(o.smPhone)}</span>
    ) : (
      <span className={o.isActive ? "text-[var(--warn)]" : "text-[var(--mut)]"}>Belum diisi</span>
    );
  const status = (o: OutletRow) => (
    <StatusPill variant={o.isActive ? "success" : "neutral"}>
      {o.isActive ? "Aktif" : "Nonaktif"}
    </StatusPill>
  );
  const empty = (
    <EmptyState
      icon={<Store size={24} />}
      title="Tidak ada outlet yang cocok"
      description="Ubah pencarian, filter, atau Brand di atas."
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
            Tambah outlet
          </button>
        }
      />
      <div className={cardClass}>
        <div className="flex items-center gap-2">
          <SearchBox
            value={search}
            onChange={setSearch}
            label="Cari outlet"
            placeholder="Cari outlet"
          />
          <FilterButton
            count={filter.length}
            onClick={() => {
              setDraftFilter(filter);
              setFilterOpen(true);
            }}
          />
        </div>
        {filter.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {FILTERS.filter((f) => filter.includes(f.value)).map((f) => (
              <FilterChip
                key={f.value}
                label={f.label}
                onRemove={() => setFilter(filter.filter((x) => x !== f.value))}
              />
            ))}
            <ClearFilters onClick={() => setFilter([])} />
          </div>
        )}

        <div className="mt-2 sm:hidden">
          {visible.length === 0 ? (
            empty
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {visible.map((o) => (
                <li key={o.id} className="relative flex items-center gap-3 py-3 active:bg-[var(--in)]">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setItem(o)}
                      className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer after:absolute after:inset-0 after:content-['']"
                    >
                      {o.name}
                    </button>
                    <span className="block truncate text-[12.5px] text-[var(--mut)]">{phone(o)}</span>
                  </div>
                  {status(o)}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-4 hidden sm:block">
          <DataTable
            isEmpty={visible.length === 0}
            empty={empty}
            columns={["Outlet", "Brand", "WhatsApp Store Manager", "Status"]}
          >
            {visible.map((o) => (
              <tr
                key={o.id}
                onClick={() => setItem(o)}
                className="cursor-pointer transition-colors hover:bg-[var(--bg)]/60"
              >
                <td className="px-3.5 py-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setItem(o);
                    }}
                    aria-label={`Kelola ${o.name}`}
                    className="rounded text-left font-bold cursor-pointer hover:underline"
                  >
                    {o.name}
                  </button>
                </td>
                <td className="px-3.5 py-3 text-[13px] text-[var(--mut)]">{o.brand.name}</td>
                <td className="whitespace-nowrap px-3.5 py-3 text-[13px]">{phone(o)}</td>
                <td className="px-3.5 py-3">{status(o)}</td>
              </tr>
            ))}
          </DataTable>
        </div>
      </div>

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraftFilter([])}
        onApply={() => {
          setFilter(draftFilter);
          setFilterOpen(false);
        }}
        total={found.filter((o) => matches(o, draftFilter)).length}
      >
        <div className="-mt-6">
          <CheckGroup
            legend="Outlet"
            options={FILTERS}
            value={draftFilter}
            onChange={setDraftFilter}
          />
        </div>
      </FilterOverlay>

      <ManageOverlays
        noun="Outlet"
        item={item}
        onClose={() => setItem(null)}
        form={(o) => (
          <>
            {!o && (
              <FormField label="Brand">
                <select
                  name="brandId"
                  required
                  defaultValue={gm?.brandId ?? ""}
                  className={inputClass}
                >
                  <option value="" disabled>
                    Pilih Brand
                  </option>
                  {gm?.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                      {b.isActive ? "" : " (belum rilis)"}
                    </option>
                  ))}
                </select>
              </FormField>
            )}
            <FormField label="Nama outlet">
              <input
                name="name"
                required
                minLength={2}
                maxLength={60}
                defaultValue={o?.name}
                className={inputClass}
              />
            </FormField>
            <FormField label="Alamat" hint="Boleh kosong.">
              <textarea
                name="address"
                rows={2}
                maxLength={200}
                defaultValue={o?.address ?? ""}
                className={`${inputClass} h-auto resize-none py-2.5`}
              />
            </FormField>
            <FormField
              label="WhatsApp Store Manager"
              hint="Keluhan member dari chat diteruskan ke nomor ini. Kosongkan untuk mematikannya."
            >
              <input
                name="smPhone"
                type="tel"
                defaultValue={o?.smPhone ?? ""}
                placeholder="081234567890"
                className={inputClass}
              />
            </FormField>
            {o && (
              <dl className="divide-y divide-[var(--line)]">
                <DetailRow label="Brand">{o.brand.name}</DetailRow>
                <DetailRow label="Status">{o.isActive ? "Aktif" : "Nonaktif"}</DetailRow>
                <DetailRow label="Member">{o.memberCount.toLocaleString("id-ID")}</DetailRow>
                <DetailRow label="Akun staf">{o.staffCount.toLocaleString("id-ID")}</DetailRow>
              </dl>
            )}
          </>
        )}
        save={(o, data) => {
          const input = {
            name: String(data.get("name")),
            address: String(data.get("address")),
            smPhone: String(data.get("smPhone")),
          };
          return o
            ? updateOutletAction(o.id, input)
            : createOutletAction(String(data.get("brandId")), input);
        }}
        onSaved={(o, data) => {
          // Outlet baru harus langsung terlihat, walau tadi Brand atau outlet lain yang dipilih
          const brandId = String(data.get("brandId"));
          if (!o && (gm?.branchId || (gm?.brandId && gm.brandId !== brandId))) {
            gm.setScope(brandId, "");
          }
        }}
        setActive={setOutletActiveAction}
        statusNote={(o) =>
          o.isActive
            ? "Member baru tidak bisa memilih outlet ini, dan member yang terdaftar di sini tidak bisa menukar poin. Akun stafnya tetap bisa masuk; matikan di tab Akun staf kalau perlu."
            : o.brand.isActive
              ? "Member bisa memilih outlet ini saat mendaftar dan menukar poin di sini."
              : `${o.brand.name} belum rilis, jadi outlet ini baru terlihat member setelah Brand-nya diaktifkan.`
        }
        remove={deleteOutletAction}
        keepReason="Outlet ini sudah punya staf, member, transaksi, atau stok, jadi tidak bisa dihapus."
      />
    </>
  );
}
