/** Kirim filter ke endpoint ekspor, unduh hasilnya, dan kembalikan jumlah barisnya. */
export async function downloadCsv(url: string, body: unknown): Promise<number> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error || "Gagal mengekspor data");
    }
    const objectUrl = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download =
      res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] ?? "ekspor.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return Number(res.headers.get("X-Row-Count"));
  } catch (err: unknown) {
    throw err instanceof TypeError || !(err instanceof Error)
      ? new Error("Ekspor terputus. Periksa koneksi, lalu coba lagi.")
      : err;
  }
}
