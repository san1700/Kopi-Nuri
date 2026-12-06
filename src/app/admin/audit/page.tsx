import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getAuditLogs } from "@/app/actions/pengaturan";
import { formatTanggalWaktu } from "@/lib/format";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import {
  PageHeader,
  DataTable,
  StatusPill,
  EmptyState,
} from "@/components/ui/kopi-ui";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ brandId?: string; branchId?: string; page?: string }>;
}) {
  const session = await auth();
  if (!session?.user || session.user.role !== "GM") {
    redirect("/admin");
  }

  const sp = await searchParams;
  const page = Number(sp.page || "1") || 1;
  const data = await getAuditLogs({
    brandId: sp.brandId,
    branchId: sp.branchId,
    page,
  });

  function actionBadge(action: string) {
    if (
      action === "POINT_ADJUST" ||
      action === "REDEMPTION_CANCEL" ||
      action === "TRANSACTION_VOID"
    ) {
      return <StatusPill variant="warn">{action}</StatusPill>;
    }
    if (action.startsWith("REWARD") || action.startsWith("SETTING")) {
      return <StatusPill variant="success">{action}</StatusPill>;
    }
    return <StatusPill variant="neutral">{action}</StatusPill>;
  }

  return (
    <div>
      <PageHeader
        title="Log audit aktivitas"
        subtitle="Pantau koreksi poin, pembatalan penukaran, perubahan katalog, stok merch, dan pengaturan."
      />

      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] px-5 py-[18px]"
        style={{ boxShadow: "var(--sh)" }}
      >
        <DataTable
          columns={["Waktu", "Aktor", "Brand / Outlet", "Aksi", "Alasan & Detail"]}
          isEmpty={data.logs.length === 0}
          empty={
            <EmptyState
              icon={<ShieldCheck size={24} />}
              title="Belum ada catatan audit"
              description="Aktivitas koreksi poin oleh SM, pembatalan voucher, dan perubahan konfigurasi akan tercatat di sini."
            />
          }
        >
          {data.logs.map((log) => (
            <tr key={log.id}>
              <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)] whitespace-nowrap">
                {formatTanggalWaktu(log.createdAt)}
              </td>
              <td className="px-3.5 py-3">
                <b className="text-[var(--ink)]">{log.actor.name}</b>
                <div className="text-[11.5px] font-mono text-[var(--mut)]">
                  {log.actor.username} · {log.actor.role}
                </div>
              </td>
              <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)]">
                <div className="font-medium text-[var(--ink)]">
                  {log.brand?.name ?? "Global"}
                </div>
                <div>{log.branch?.name ?? "Semua Outlet"}</div>
              </td>
              <td className="px-3.5 py-3">{actionBadge(log.action)}</td>
              <td className="px-3.5 py-3 text-[13px] text-[var(--ink)] max-w-md">
                {log.reason || "—"}
                <div className="text-[11.5px] font-mono text-[var(--mut)] mt-0.5">
                  {log.targetType}: {log.targetId}
                </div>
              </td>
            </tr>
          ))}
        </DataTable>

        {data.totalPages > 1 && (
          <div className="pt-4 mt-2 border-t border-[var(--line)] flex items-center justify-between text-[12.5px] text-[var(--mut)]">
            <span>
              Halaman {data.currentPage} dari {data.totalPages} ({data.totalCount} entri)
            </span>
            <div className="flex gap-2">
              {data.currentPage > 1 && (
                <Link
                  href={`/admin/audit?page=${data.currentPage - 1}`}
                  className="px-3 py-1.5 border border-[var(--line)] rounded-[10px]"
                >
                  Sebelumnya
                </Link>
              )}
              {data.currentPage < data.totalPages && (
                <Link
                  href={`/admin/audit?page=${data.currentPage + 1}`}
                  className="px-3 py-1.5 border border-[var(--line)] rounded-[10px]"
                >
                  Berikutnya
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
