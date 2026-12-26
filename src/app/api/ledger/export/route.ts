import { NextResponse, type NextRequest } from "next/server";
import { LedgerType } from "@prisma/client";
import { z } from "zod";
import { getVerifiedStaffSession } from "@/lib/auth-guard";
import { toWibDateString } from "@/lib/format";
import { prepareLedgerExport } from "@/lib/ledger-export";

const dateField = z.iso.date().optional();
const bodySchema = z.object({
  search: z.string().max(100).optional(),
  types: z.array(z.enum(LedgerType)).max(10).optional(),
  startDate: dateField,
  endDate: dateField,
  brandId: z.string().max(64).optional(),
  branchId: z.string().max(64).optional(),
});

// POST supaya kata kunci pencarian (nama / no. HP) tidak tertulis di URL dan log server
export async function POST(req: NextRequest) {
  const user = await getVerifiedStaffSession();
  if (!user) {
    return NextResponse.json(
      { error: "Sesi berakhir. Silakan masuk lagi." },
      { status: 401 }
    );
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Filter ekspor tidak valid" }, { status: 400 });
  }

  let prepared;
  try {
    prepared = await prepareLedgerExport(user, parsed.data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "";
    if (message.startsWith("Akses ditolak")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    console.error("Ekspor riwayat poin gagal", err);
    return NextResponse.json({ error: "Gagal menyiapkan ekspor" }, { status: 500 });
  }

  const { count, chunks } = prepared;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (err) {
        console.error("Ekspor riwayat poin terputus", err);
        controller.error(err);
      }
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="riwayat-poin-${toWibDateString(new Date())}.csv"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(count),
    },
  });
}
