import { toWibDateString } from "@/lib/format";

export interface CsvExport {
  count: number;
  chunks: AsyncGenerator<string>;
}

const wibDateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export const formatCsvDateTime = (date: Date) => wibDateTime.format(date);

/** Baca data bertahap memakai kursor id, sehingga jumlah baris tidak perlu dibatasi. */
export async function* pagedCsv<T extends { id: string }>({
  header,
  fetchPage,
  toRow,
  footer,
  batchSize = 1000,
}: {
  header: string[];
  fetchPage: (page: {
    take: number;
    cursor?: { id: string };
    skip?: number;
  }) => Promise<T[]>;
  /** Teks bebas wajib melalui `escapeCsv`. */
  toRow: (row: T) => Array<string | number>;
  footer?: () => string[];
  batchSize?: number;
}): AsyncGenerator<string> {
  yield "\uFEFF" + header.join(",") + "\r\n";

  let cursor: string | undefined;
  while (true) {
    const rows = await fetchPage({
      take: batchSize,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (rows.length > 0) {
      yield rows.map((row) => toRow(row).join(",") + "\r\n").join("");
      cursor = rows[rows.length - 1].id;
    }
    if (rows.length < batchSize) break;
  }

  if (footer) yield footer().join("\r\n") + "\r\n";
}

export function csvResponse({ count, chunks }: CsvExport, name: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (err) {
        console.error(`Ekspor ${name} terputus`, err);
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
      "Content-Disposition": `attachment; filename="${name}-${toWibDateString(new Date())}.csv"`,
      "Cache-Control": "no-store",
      "X-Row-Count": String(count),
    },
  });
}

/** Penolakan akses diteruskan apa adanya; kesalahan lain hanya dicatat di server. */
export function csvErrorResponse(err: unknown, name: string): Response {
  const message = err instanceof Error ? err.message : "";
  if (message.startsWith("Akses ditolak")) {
    return Response.json({ error: message }, { status: 403 });
  }
  console.error(`Ekspor ${name} gagal`, err);
  return Response.json({ error: "Gagal menyiapkan ekspor" }, { status: 500 });
}
