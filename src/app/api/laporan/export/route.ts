import type { NextRequest } from "next/server";
import { z } from "zod";
import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { csvErrorResponse, csvResponse } from "@/lib/csv-stream";
import {
  prepareRedemptionExport,
  prepareTransactionExport,
  reportFilterSchema,
} from "@/lib/laporan";

const bodySchema = reportFilterSchema.extend({
  kind: z.enum(["transactions", "redemptions"]),
});

export async function POST(req: NextRequest) {
  const user = await getVerifiedStaffSession();
  if (!user) {
    return Response.json({ error: "Sesi berakhir. Silakan masuk lagi." }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Filter ekspor tidak valid" }, { status: 400 });
  }

  const { kind, ...filter } = parsed.data;
  const name = kind === "transactions" ? "transaksi" : "penukaran";
  try {
    const prepare =
      kind === "transactions" ? prepareTransactionExport : prepareRedemptionExport;
    return csvResponse(await prepare(user, filter), name);
  } catch (err: unknown) {
    return csvErrorResponse(err, name);
  }
}
