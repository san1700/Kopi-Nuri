import type { NextRequest } from "next/server";
import { LedgerType, Shift } from "@prisma/client";
import { z } from "zod";
import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { csvErrorResponse, csvResponse } from "@/lib/csv-stream";
import { prepareLedgerExport } from "@/lib/ledger-export";

const dateField = z.iso.date().optional();
const bodySchema = z.object({
  search: z.string().max(100).optional(),
  types: z.array(z.enum(LedgerType)).max(10).optional(),
  shifts: z.array(z.enum(Shift)).max(10).optional(),
  startDate: dateField,
  endDate: dateField,
  brandId: z.string().max(64).optional(),
  branchId: z.string().max(64).optional(),
});

// POST supaya kata kunci pencarian (nama / no. HP) tidak tertulis di URL dan log server
export async function POST(req: NextRequest) {
  const user = await getVerifiedStaffSession();
  if (!user) {
    return Response.json({ error: "Sesi berakhir. Silakan masuk lagi." }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Filter ekspor tidak valid" }, { status: 400 });
  }

  try {
    return csvResponse(await prepareLedgerExport(user, parsed.data), "riwayat-poin");
  } catch (err: unknown) {
    return csvErrorResponse(err, "riwayat-poin");
  }
}
