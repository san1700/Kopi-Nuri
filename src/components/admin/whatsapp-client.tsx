"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { sendTestWhatsapp, updateBrandWaConfig } from "@/app/actions/whatsapp";
import { formatPhoneDisplay } from "@/lib/phone";
import { toast } from "sonner";
import {
  MessageCircle,
  Send,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Save,
} from "lucide-react";
import {
  PageHeader,
  StatCard,
  DataTable,
  StatusPill,
  EmptyState,
  FormField,
  FilterChips,
} from "@/components/ui/kopi-ui";

interface WaLogItem {
  id: string;
  templateName: string;
  status: "QUEUED" | "SENT" | "FAILED" | "SKIPPED";
  waMessageId: string | null;
  error: string | null;
  createdAt: string | Date;
  member: {
    code: string;
    name: string;
    phone: string;
    waOptIn: boolean;
  };
}

interface BrandWaItem {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  waProvider: string;
  waBaseUrl: string | null;
  waDeviceId: string | null;
  waTemplateComeback: string | null;
  waDryRun: boolean;
}

interface DashboardProps {
  data: {
    brands: BrandWaItem[];
    selectedBrand: BrandWaItem;
    config: {
      provider: "gateway" | "meta";
      dryRun: boolean;
      envDryRun: boolean;
      brandDryRun: boolean;
      templateName: string;
      baseUrl: string;
      deviceId: string;
      apiVersion: string;
      hasCredentials: boolean;
      hasGatewayKey: boolean;
      hasMetaCredentials: boolean;
      inactiveDays: number;
      cooldownDays: number;
      templatePreview: string;
    };
    stats: {
      sentCount: number;
      skippedCount: number;
      failedCount: number;
      queuedCount: number;
      optInCount: number;
    };
    logs: WaLogItem[];
    pagination: {
      page: number;
      pageSize: number;
      totalCount: number;
      totalPages: number;
    };
  };
  currentStatus: string;
}

function StatusBadge({ status }: { status: WaLogItem["status"] }) {
  if (status === "SENT") return <StatusPill variant="success">Sent</StatusPill>;
  if (status === "SKIPPED") return <StatusPill variant="warn">Skipped</StatusPill>;
  if (status === "FAILED") return <StatusPill variant="danger">Failed</StatusPill>;
  return <StatusPill variant="neutral">Queued</StatusPill>;
}

export function WhatsappClient({ data, currentStatus }: DashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [phone, setPhone] = useState("");
  const [testName, setTestName] = useState("Sahabat Nuri");
  const [testPoints, setTestPoints] = useState("120");
  const [waProvider, setWaProvider] = useState<"gateway" | "meta">(
    data.config.provider
  );
  const [waBaseUrl, setWaBaseUrl] = useState(data.config.baseUrl);
  const [waDeviceId, setWaDeviceId] = useState(data.config.deviceId);
  const [waTemplateComeback, setWaTemplateComeback] = useState(
    data.config.templateName
  );
  const [waDryRun, setWaDryRun] = useState(data.config.brandDryRun);
  const [lastPreview, setLastPreview] = useState<{
    to: string;
    status: string;
    previewMessage: string;
    loggedToMember: boolean;
  } | null>(null);

  function buildUrl(next: { brandId?: string; status?: string; page?: number }) {
    const params = new URLSearchParams();
    params.set("brandId", next.brandId ?? data.selectedBrand.id);
    const st = next.status ?? currentStatus;
    if (st !== "ALL") params.set("status", st);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    return `/admin/whatsapp?${params.toString()}`;
  }

  function handleStatusFilter(status: string) {
    router.push(buildUrl({ status, page: 1 }));
  }

  function handlePageChange(newPage: number) {
    router.push(buildUrl({ page: newPage }));
  }

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const res = await updateBrandWaConfig({
          brandId: data.selectedBrand.id,
          waProvider,
          waBaseUrl: waBaseUrl.trim() || undefined,
          waDeviceId: waDeviceId.trim() || undefined,
          waTemplateComeback: waTemplateComeback.trim() || "comeback_template",
          waDryRun,
        });
        if (!res.success) {
          toast.error(res.error || "Gagal menyimpan konfigurasi WhatsApp");
          return;
        }
        toast.success(`Konfigurasi WhatsApp ${data.selectedBrand.name} disimpan`);
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
      }
    });
  }

  function handleSendTest(e: React.FormEvent) {
    e.preventDefault();
    if (!phone.trim()) {
      toast.error("Nomor HP tujuan wajib diisi");
      return;
    }

    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("brandId", data.selectedBrand.id);
        fd.set("phone", phone.trim());
        fd.set("name", testName.trim() || "Sahabat Nuri");
        fd.set("points", testPoints.trim() || "120");

        const res = await sendTestWhatsapp(fd);
        if (!res.success) {
          toast.error(res.error || "Gagal mengirim uji WhatsApp");
          return;
        }

        setLastPreview({
          to: res.to!,
          status: res.status!,
          previewMessage: res.previewMessage!,
          loggedToMember: Boolean(res.loggedToMember),
        });

        if (res.dryRun) {
          toast.success(`Simulasi DRY RUN (${res.provider}) berhasil ke ${res.to}`);
        } else {
          toast.success(`Pesan uji terkirim via ${res.provider} ke ${res.to}`);
        }
        router.refresh();
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Gagal mengirim uji");
      }
    });
  }

  return (
    <div>
      <PageHeader
        title="WhatsApp comeback"
        subtitle={`Konfigurasi & log pesan (${data.selectedBrand.name})`}
        actions={
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="Pilih Brand WhatsApp"
              value={data.selectedBrand.id}
              onChange={(e) =>
                router.push(buildUrl({ brandId: e.target.value, page: 1 }))
              }
              className="w-full sm:w-auto max-w-full min-h-[40px] border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] rounded-[12px] px-3 py-2 text-[13.5px] font-semibold"
            >
              {data.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.isActive ? "" : "(Belum Rilis)"}
                </option>
              ))}
            </select>
            {data.config.dryRun ? (
              <span className="inline-flex items-center gap-2 min-h-[38px] font-semibold text-[13px] px-3.5 py-2 rounded-[12px] bg-[var(--warnbg)] text-[var(--warn)]">
                <AlertTriangle size={16} />
                Dry run aktif ({data.config.provider})
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 min-h-[38px] font-semibold text-[13px] px-3.5 py-2 rounded-[12px] bg-[var(--mint)] text-[var(--brand)]">
                <CheckCircle2 size={16} />
                Live ({data.config.provider})
              </span>
            )}
          </div>
        }
      />

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard label="Member opt-in WA" value={data.stats.optInCount} />
        <StatCard
          label="Terkirim (sent)"
          value={data.stats.sentCount}
          valueClassName="text-[var(--brand)]"
        />
        <StatCard
          label="Dry run (skipped)"
          value={data.stats.skippedCount}
          valueClassName="text-[var(--warn)]"
        />
        <StatCard
          label="Gagal (failed)"
          value={data.stats.failedCount}
          valueClassName="text-[var(--bad)]"
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 min-w-0">
        {/* Konfigurasi Driver & Template */}
        <form
          onSubmit={handleSaveConfig}
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] space-y-3.5 min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
              Konfigurasi provider ({data.selectedBrand.name})
            </h2>
            <StatusPill variant={data.config.hasCredentials ? "success" : "warn"}>
              {data.config.hasCredentials ? "Key Env Terisi" : "Key Env Kosong"}
            </StatusPill>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <FormField label="Penyedia utama">
              <select
                value={waProvider}
                onChange={(e) => setWaProvider(e.target.value as "gateway" | "meta")}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              >
                <option value="gateway">WAGateway (Utama / Non-resmi)</option>
                <option value="meta">Meta Cloud API (Cadangan)</option>
              </select>
            </FormField>

            <FormField label="Nama template / referensi">
              <input
                type="text"
                value={waTemplateComeback}
                onChange={(e) => setWaTemplateComeback(e.target.value)}
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>
          </div>

          {waProvider === "gateway" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <FormField label="Base URL WAGateway" hint="Endpoint tanpa /messages/send">
                <input
                  type="url"
                  value={waBaseUrl}
                  onChange={(e) => setWaBaseUrl(e.target.value)}
                  placeholder="https://eatoreh-api.alifauzan.my.id/api/v1"
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                />
              </FormField>
              <FormField label="Device ID (opsional)" hint="Kosongkan jika hanya 1 device">
                <input
                  type="text"
                  value={waDeviceId}
                  onChange={(e) => setWaDeviceId(e.target.value)}
                  placeholder="opsional"
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                />
              </FormField>
            </div>
          )}

          <label className="flex items-start gap-2.5 text-[13.5px] font-medium text-[var(--ink)] cursor-pointer pt-1 min-h-[40px]">
            <input
              type="checkbox"
              checked={waDryRun}
              onChange={(e) => setWaDryRun(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded-sm accent-[var(--btn)]"
            />
            <span>Mode dry run khusus brand ini (simulasi tanpa kirim WA sungguhan)</span>
          </label>

          <div className="bg-[var(--bg)] rounded-[14px] px-3.5 py-2.5 text-[12.5px] text-[var(--mut)]">
            Aturan brand: tidak berkunjung &gt; <b>{data.config.inactiveDays} hari</b> · cooldown{" "}
            <b>{data.config.cooldownDays} hari</b> · jam kirim 09.00–20.00 WIB.
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 border border-[var(--line)] bg-[var(--in)] hover:bg-[var(--mint)] text-[var(--ink)] rounded-[12px] py-2.5 px-4 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
          >
            {isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            Simpan pengaturan WhatsApp brand
          </button>
        </form>

        {/* Form Kirim Uji */}
        <div
          className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] min-w-0"
          style={{ boxShadow: "var(--sh)" }}
        >
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)] mb-3.5">
            Kirim uji ke satu nomor
          </h2>

          <form onSubmit={handleSendTest} className="space-y-3.5">
            <FormField label="Nomor HP tujuan">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="08123456789 atau 628123456789"
                className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
              <FormField label="Param {{1}} (nama)">
                <input
                  type="text"
                  value={testName}
                  onChange={(e) => setTestName(e.target.value)}
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                />
              </FormField>
              <FormField label="Param {{2}} (poin)">
                <input
                  type="number"
                  min={0}
                  value={testPoints}
                  onChange={(e) => setTestPoints(e.target.value)}
                  className="w-full min-w-0 min-h-[42px] border border-[var(--line)] bg-[var(--in)] text-[var(--ink)] rounded-[12px] px-3.5 py-2.5 text-[14px]"
                />
              </FormField>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[var(--btn)] text-white rounded-[12px] py-3 px-4 text-[14px] font-semibold cursor-pointer disabled:opacity-50"
            >
              {isPending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
              {data.config.dryRun
                ? "Simulasikan kirim uji (dry run)"
                : `Kirim uji sekarang (${data.config.provider})`}
            </button>
          </form>

          <div className="bg-[var(--mint)] rounded-[16px] p-3.5 mt-3.5">
            <b className="text-[var(--brand)] block text-[13px]">Pratinjau isi pesan</b>
            <p className="text-[12.5px] text-[var(--ink)] mt-1 whitespace-pre-line leading-relaxed break-words">
              {data.config.templatePreview}
            </p>
          </div>

          {lastPreview && (
            <div className="mt-3 bg-[var(--bg)] border border-[var(--line)] rounded-[14px] p-3.5 text-[12.5px] space-y-1 break-words">
              <b className="text-[var(--ink)]">
                Hasil uji: {lastPreview.status} → {lastPreview.to}
                {lastPreview.loggedToMember ? " (Tercatat di WaMessageLog)" : ""}
              </b>
              <p className="text-[var(--mut)]">{lastPreview.previewMessage}</p>
            </div>
          )}
        </div>
      </section>

      {/* Log Pengiriman */}
      <div
        className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 sm:px-5 sm:py-[18px] mt-4 min-w-0"
        style={{ boxShadow: "var(--sh)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
          <h2 className="text-[16.5px] font-bold tracking-[-0.02em] text-[var(--ink)]">
            Log pengiriman ({data.pagination.totalCount})
          </h2>

          <FilterChips
            value={currentStatus}
            onChange={handleStatusFilter}
            options={[
              { label: "Semua", value: "ALL" },
              { label: "Sent", value: "SENT" },
              { label: "Skipped", value: "SKIPPED" },
              { label: "Failed", value: "FAILED" },
              { label: "Queued", value: "QUEUED" },
            ]}
          />
        </div>

        <DataTable
          columns={["Waktu", "Member", "Nomor HP", "Template", "Status", "Catatan"]}
          isEmpty={data.logs.length === 0}
          empty={
            <EmptyState
              icon={<MessageCircle size={24} />}
              title="Belum ada log pengiriman WhatsApp"
              description="Jalankan cron atau kirim uji ke satu nomor untuk melihat log."
            />
          }
        >
          {data.logs.map((log) => (
            <tr key={log.id}>
              <td className="px-3.5 py-3 text-[13px] text-[var(--mut)] whitespace-nowrap">
                {new Date(log.createdAt).toLocaleString("id-ID", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </td>
              <td className="px-3.5 py-3">
                <b className="text-[var(--ink)]">{log.member.name}</b>
                <div className="text-[12px] font-mono text-[var(--mut)]">
                  {log.member.code}
                </div>
              </td>
              <td className="px-3.5 py-3 text-[13px] font-mono text-[var(--mut)] whitespace-nowrap">
                {formatPhoneDisplay(log.member.phone)}
              </td>
              <td className="px-3.5 py-3 text-[13px] font-mono text-[var(--ink)]">
                {log.templateName}
              </td>
              <td className="px-3.5 py-3">
                <StatusBadge status={log.status} />
              </td>
              <td className="px-3.5 py-3 text-[12.5px] text-[var(--mut)] max-w-[240px] sm:max-w-md break-words">
                {log.waMessageId && (
                  <span className="block font-mono text-[11.5px] text-[var(--brand)] break-all">
                    ID: {log.waMessageId}
                  </span>
                )}
                {log.error || "—"}
              </td>
            </tr>
          ))}
        </DataTable>

        {data.pagination.totalPages > 1 && (
          <div className="pt-4 mt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--mut)]">
            <span>
              Halaman {data.pagination.page} dari {data.pagination.totalPages}
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={data.pagination.page <= 1}
                onClick={() => handlePageChange(data.pagination.page - 1)}
                className="min-h-[40px] px-3.5 py-2 border border-[var(--line)] rounded-[10px] font-medium text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={data.pagination.page >= data.pagination.totalPages}
                onClick={() => handlePageChange(data.pagination.page + 1)}
                className="min-h-[40px] px-3.5 py-2 border border-[var(--line)] rounded-[10px] font-medium text-[var(--ink)] disabled:opacity-40 cursor-pointer"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
