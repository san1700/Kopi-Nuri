"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireGM } from "@/lib/auth-guard";
import {
  createBrand,
  createOutlet,
  deleteUnusedBrand,
  deleteUnusedOutlet,
  setBrandActive,
  setOutletActive,
  updateBrand,
  updateOutlet,
} from "@/lib/brand-outlet";
import { safeMessage } from "@/lib/bulk";
import type { AuthenticatedStaff } from "@/lib/staff-scope";

const id = z.string().min(1).max(64);
const name = z
  .string()
  .trim()
  .min(2, "Nama minimal 2 karakter")
  .max(60, "Nama maksimal 60 karakter")
  .transform((v) => v.replace(/\s+/g, " "));
const brandSchema = z.object({
  name,
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Warna tidak valid"),
});
const outletSchema = z.object({
  name,
  address: z
    .string()
    .trim()
    .max(200, "Alamat maksimal 200 karakter")
    .transform((v) => v || null),
  smPhone: z.string().trim().max(30, "Nomor WhatsApp terlalu panjang"),
});

export type ManageResult = { success: true; id?: string } | { success: false; error: string };

/** Khusus GM. Daftar Brand/Outlet ada di layout, jadi seluruh halaman admin dimuat ulang. */
async function manage(
  run: (actor: AuthenticatedStaff) => Promise<{ id: string } | void>
): Promise<ManageResult> {
  try {
    const result = await run(await requireGM());
    revalidatePath("/admin", "layout");
    return { success: true, id: result?.id };
  } catch (err: unknown) {
    if (err instanceof z.ZodError) return { success: false, error: err.issues[0].message };
    return { success: false, error: safeMessage(err, "Gagal menyimpan. Coba lagi.") };
  }
}

/** Tanpa `brandId` berarti Brand baru. */
export async function saveBrandAction(brandId: string | null, raw: z.input<typeof brandSchema>) {
  return manage(async (actor) => {
    const input = brandSchema.parse(raw);
    return brandId ? updateBrand(actor, id.parse(brandId), input) : createBrand(actor, input);
  });
}

export async function setBrandActiveAction(brandId: string, isActive: boolean) {
  return manage((actor) => setBrandActive(actor, id.parse(brandId), z.boolean().parse(isActive)));
}

export async function deleteBrandAction(brandId: string) {
  return manage((actor) => deleteUnusedBrand(actor, id.parse(brandId)));
}

export async function createOutletAction(brandId: string, raw: z.input<typeof outletSchema>) {
  return manage((actor) => createOutlet(actor, id.parse(brandId), outletSchema.parse(raw)));
}

export async function updateOutletAction(branchId: string, raw: z.input<typeof outletSchema>) {
  return manage((actor) => updateOutlet(actor, id.parse(branchId), outletSchema.parse(raw)));
}

export async function setOutletActiveAction(branchId: string, isActive: boolean) {
  return manage((actor) => setOutletActive(actor, id.parse(branchId), z.boolean().parse(isActive)));
}

export async function deleteOutletAction(branchId: string) {
  return manage((actor) => deleteUnusedOutlet(actor, id.parse(branchId)));
}
