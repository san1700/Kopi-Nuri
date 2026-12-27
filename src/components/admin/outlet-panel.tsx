"use client";

import {
  createOutletAction,
  deleteOutletAction,
  setOutletActiveAction,
  updateOutletAction,
} from "@/app/actions/brand-outlet";
import { ManageOverlays, type Managed } from "@/components/admin/manage-overlays";
import { DetailRow, inputClass } from "@/components/ui/data-tools";
import { FormField } from "@/components/ui/kopi-ui";

export interface OutletRow extends Managed {
  address: string | null;
  brandId: string;
  smPhone: string | null;
  brand: { name: string; isActive: boolean };
  memberCount: number;
  staffCount: number;
}

/** Panel tambah dan ubah outlet. Outlet baru masuk ke Brand `brandId`. */
export function OutletPanel({
  brandId,
  item,
  onClose,
}: {
  brandId: string;
  item: OutletRow | "new" | null;
  onClose: () => void;
}) {
  return (
    <ManageOverlays
      noun="Outlet"
      item={item}
      onClose={onClose}
      form={(o) => (
        <>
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
          : createOutletAction(brandId, input);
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
  );
}
