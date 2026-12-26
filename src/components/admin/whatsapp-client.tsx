"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { WaStatus } from "@prisma/client";
import {
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  getWaLogs,
  sendTestWhatsapp,
  updateBrandWaConfig,
  updateComebackAction,
  type WhatsappData,
} from "@/app/actions/whatsapp";
import {
  CheckGroup,
  ClearFilters,
  DEFAULT_PAGE_SIZE,
  DetailRow,
  FilterButton,
  FilterChip,
  FilterOverlay,
  Pager,
  SearchBox,
  cardClass,
  inputClass,
} from "@/components/ui/data-tools";
import { InfoTip } from "@/components/ui/info-tip";
import {
  DataTable,
  EmptyState,
  FormField,
  PageHeader,
  SegmentedControl,
  StatusPill,
  SwitchToggle,
} from "@/components/ui/kopi-ui";
import { ConfirmDialog, Overlay, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton, TableSkeleton } from "@/components/ui/skeleton";
import { useGmScope } from "@/components/admin/gm-scope";
import { useUrlTab } from "@/components/ui/use-url-tab";
import { useDebounced, useServerData } from "@/components/ui/use-server-data";
import { formatTanggalWaktu } from "@/lib/format";
import { formatPhoneDisplay } from "@/lib/phone";

const STATUS: Record<
  WaStatus,
  { label: string; variant: "success" | "warn" | "danger" | "neutral" }
> = {
  SENT: { label: "Terkirim", variant: "success" },
  SKIPPED: { label: "Simulasi", variant: "warn" },
  FAILED: { label: "Gagal", variant: "danger" },
  QUEUED: { label: "Menunggu", variant: "neutral" },
};
const STATUS_OPTIONS = (Object.keys(STATUS) as WaStatus[]).map((value) => ({
  value,
  label: STATUS[value].label,
}));

const PROVIDER = { gateway: "WAGateway", meta: "Meta Cloud API" } as const;

const TABS = [
  { value: "pesan", label: "Pesan" },
  { value: "sambungan", label: "Sambungan" },
  { value: "log", label: "Log pengiriman" },
] as const;

const linkClass =
  "inline-flex min-h-[36px] items-center gap-1.5 text-[13px] font-semibold text-[var(--brand)] cursor-pointer hover:underline";

const num = (n: number) => n.toLocaleString("id-ID");

type Dialog = "connection" | "schedule" | "comeback" | "mode" | "test";

export function WhatsappClient({
  data,
  managerUrl,
}: {
  data: WhatsappData;
  managerUrl: string | null;
}) {
  const { brand, outlets, connection, comeback, stats } = data;
  const router = useRouter();
  const gm = useGmScope();
  const [tab, setTab] = useUrlTab(TABS);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState(connection.provider);
  const [showManager, setShowManager] = useState(false);
  const [logVersion, setLogVersion] = useState(0);
  const dryRun = connection.envDryRun || connection.brandDryRun;

  /** Jalankan aksi, tutup dialog kalau berhasil, lalu muat ulang data halaman. */
  async function run(
    action: () => Promise<{ success: boolean; error?: string }>,
    success: string
  ) {
    setBusy(true);
    try {
      const res = await action();
      if (!res.success) {
        toast.error(res.error || "Gagal menyimpan");
        return;
      }
      toast.success(success);
      setDialog(null);
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy(false);
    }
  }

  const savedConfig = {
    brandId: brand.id,
    waProvider: connection.provider,
    waBaseUrl: connection.waBaseUrl || undefined,
    waDeviceId: connection.waDeviceId || undefined,
    waTemplateComeback: connection.templateName,
    waDryRun: connection.brandDryRun,
  };

  function saveConnection(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    run(
      () =>
        updateBrandWaConfig({
          ...savedConfig,
          waProvider: provider,
          // Kolom gateway tidak tampil saat memakai Meta, jadi nilainya dipertahankan
          ...(provider === "gateway"
            ? {
                waBaseUrl: text("waBaseUrl") || undefined,
                waDeviceId: text("waDeviceId") || undefined,
              }
            : {}),
          waTemplateComeback: text("waTemplateComeback"),
        }),
      `Sambungan WhatsApp ${brand.name} disimpan.`
    );
  }

  function saveSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    run(
      () =>
        updateComebackAction(brand.id, {
          enabled: comeback.enabled,
          inactiveDays: String(form.get("inactiveDays")),
          cooldownDays: String(form.get("cooldownDays")),
        }),
      "Jadwal ajakan kembali disimpan."
    );
  }

  function sendTest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("brandId", brand.id);
    run(async () => {
      const res = await sendTestWhatsapp(form);
      if (res.success) setLogVersion((v) => v + 1);
      return res;
    }, dryRun ? "Uji kirim disimulasikan. Pesan tidak sampai ke HP." : "Pesan uji dikirim.");
  }

  const activeOutlets = outlets.filter((o) => o.isActive);

  return (
    <div>
      <PageHeader
        title="WhatsApp"
        subtitle="Satu nomor pengirim untuk semua outlet Brand ini"
        actions={
          <button
            type="button"
            className={`${btnPrimary} max-sm:w-full`}
            onClick={() => setDialog("test")}
          >
            <Send size={16} />
            Uji kirim
          </button>
        }
      />

      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <SegmentedControl options={[...TABS]} value={tab} onChange={setTab} />
        <div className="flex items-center gap-2 text-[13px]">
          <StatusPill variant={dryRun ? "warn" : "success"}>
            {dryRun ? "Mode simulasi" : "Kirim sungguhan"}
          </StatusPill>
          <InfoTip label="Mode pengiriman">
            {!dryRun
              ? "Pesan sampai ke HP member."
              : connection.envDryRun
                ? "Pesan hanya dicatat di log, tidak sampai ke HP member. Mode ini dikunci di server, minta tim teknis membukanya."
                : "Pesan hanya dicatat di log, tidak sampai ke HP member."}
          </InfoTip>
          {!connection.envDryRun && (
            <button type="button" className={linkClass} onClick={() => setDialog("mode")}>
              Ubah
            </button>
          )}
        </div>
      </div>

      {tab === "pesan" && (
        <section className={cardClass}>
          <SectionTitle
            title="Ajakan kembali"
            info="Dikirim otomatis setiap hari pukul 10.00 WIB ke member yang lama tidak datang dan bersedia dihubungi."
            aside={
              <SwitchToggle
                label={comeback.enabled ? "Menyala" : "Mati"}
                checked={comeback.enabled}
                onToggle={() => setDialog("comeback")}
              />
            }
          />
          <div className="mt-2 grid gap-x-10 gap-y-5 lg:grid-cols-2">
            <div>
              <dl className="divide-y divide-[var(--line)] text-[13.5px]">
                <DetailRow label="Dikirim setelah">
                  {comeback.inactiveDays} hari tidak datang
                </DetailRow>
                <DetailRow label="Jeda antar pesan">{comeback.cooldownDays} hari</DetailRow>
                <DetailRow label="Bisa dihubungi">
                  {num(stats.optInCount)} dari {num(stats.memberCount)} member
                </DetailRow>
              </dl>
              <button
                type="button"
                className={`${btnSecondary} mt-3 max-sm:w-full`}
                onClick={() => setDialog("schedule")}
              >
                Ubah jadwal
              </button>
            </div>
            <p className="self-start whitespace-pre-line break-words rounded-[14px] rounded-tl-[4px] bg-[var(--mint)] px-3.5 py-3 text-[13px] leading-relaxed">
              {comeback.preview.replace(/^\[[^\]]*\]\n/, "")}
            </p>
          </div>
          <p className="mt-5 border-t border-[var(--line)] pt-3.5 text-[13px] text-[var(--mut)]">
            Belum tersedia: pesan selamat datang, poin masuk, dan voucher dibuat.
          </p>
        </section>
      )}

      {tab === "sambungan" && (
        <section className={cardClass}>
          <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <div className="min-w-0">
              <SectionTitle
                title="Nomor pengirim"
                aside={
                  <StatusPill variant={connection.hasCredentials ? "success" : "warn"}>
                    {connection.hasCredentials ? "Kunci terisi" : "Kunci kosong"}
                  </StatusPill>
                }
              />
              <dl className="divide-y divide-[var(--line)] text-[13.5px]">
                <DetailRow label="Penyedia">{PROVIDER[connection.provider]}</DetailRow>
                {connection.provider === "gateway" && (
                  <DetailRow label="Alamat gateway">
                    {connection.waBaseUrl || "Bawaan server"}
                  </DetailRow>
                )}
                <DetailRow label="Template">{connection.templateName}</DetailRow>
              </dl>
              {(!connection.hasCredentials || !managerUrl) && (
                <p className="mt-2 text-[13px] text-[var(--mut)]">
                  Perlu diisi tim teknis di server:{" "}
                  {[
                    !connection.hasCredentials && "kunci API",
                    !managerUrl && "alamat halaman scan QR",
                  ]
                    .filter(Boolean)
                    .join(" dan ")}
                  .
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${btnSecondary} max-sm:flex-1`}
                  onClick={() => {
                    setProvider(connection.provider);
                    setDialog("connection");
                  }}
                >
                  Ubah sambungan
                </button>
                {managerUrl && (
                  <button
                    type="button"
                    aria-expanded={showManager}
                    className={`${btnSecondary} max-sm:flex-1`}
                    onClick={() => setShowManager((v) => !v)}
                  >
                    {showManager ? "Tutup perangkat" : "Perangkat dan QR"}
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-0 max-lg:border-t max-lg:border-[var(--line)] max-lg:pt-5">
              <SectionTitle
                title="Penerima keluhan"
                info="Keluhan dari chat member diteruskan ke WhatsApp Store Manager outlet member itu."
                aside={
                  <Link
                    href={gm?.href("/admin/outlet", { tab: "outlet" }) ?? "/admin/outlet"}
                    className={linkClass}
                  >
                    Atur nomor
                  </Link>
                }
              />
              <dl className="divide-y divide-[var(--line)] text-[13.5px]">
                {activeOutlets.map((o) => (
                  <DetailRow key={o.id} label={o.name}>
                    {o.smPhone ? (
                      <span className="tabular-nums">{formatPhoneDisplay(o.smPhone)}</span>
                    ) : (
                      <span className="text-[var(--warn)]">Belum diisi</span>
                    )}
                  </DetailRow>
                ))}
              </dl>
              {activeOutlets.length === 0 && (
                <p className="py-2.5 text-[13px] text-[var(--mut)]">Belum ada outlet aktif.</p>
              )}
            </div>
          </div>

          {managerUrl && showManager && (
            <div className="mt-5 border-t border-[var(--line)] pt-4">
              <SectionTitle
                title="Perangkat dan QR"
                aside={
                  <a
                    href={managerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={linkClass}
                  >
                    Buka di tab baru
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                }
              />
              <iframe
                src={managerUrl}
                allow="clipboard-read; clipboard-write"
                title="WhatsApp Manager"
                className="block h-[420px] w-full rounded-[14px] border border-[var(--line)] bg-white sm:h-[600px]"
              />
            </div>
          )}
        </section>
      )}

      {tab === "log" && (
        <WaLog key={logVersion} brandId={brand.id} counts={stats.counts} />
      )}

      <ConfirmDialog
        open={dialog === "mode"}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          run(
            () => updateBrandWaConfig({ ...savedConfig, waDryRun: !connection.brandDryRun }),
            connection.brandDryRun ? "Pesan sekarang dikirim sungguhan." : "Mode simulasi menyala."
          )
        }
        busy={busy}
        danger={connection.brandDryRun}
        title={connection.brandDryRun ? "Kirim pesan sungguhan?" : "Kembali ke mode simulasi?"}
        description={
          connection.brandDryRun
            ? `Ajakan kembali ${brand.name} akan sampai ke HP member mulai pukul 10.00 WIB berikutnya.${
                connection.hasCredentials ? "" : " Kunci API masih kosong, jadi pesannya akan gagal."
              }`
            : "Pesan hanya dicatat di log dan tidak sampai ke HP member."
        }
        confirmLabel={connection.brandDryRun ? "Ya, kirim sungguhan" : "Ya, simulasi saja"}
      />

      <ConfirmDialog
        open={dialog === "comeback"}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          run(
            () =>
              updateComebackAction(brand.id, {
                enabled: !comeback.enabled,
                inactiveDays: comeback.inactiveDays,
                cooldownDays: comeback.cooldownDays,
              }),
            `Ajakan kembali ${comeback.enabled ? "dimatikan" : "dinyalakan"}.`
          )
        }
        busy={busy}
        title={comeback.enabled ? "Matikan ajakan kembali?" : "Nyalakan ajakan kembali?"}
        description={
          comeback.enabled
            ? "Member yang lama tidak datang tidak lagi dikirimi pesan."
            : `Member yang ${comeback.inactiveDays} hari tidak datang dikirimi pesan setiap pukul 10.00 WIB.`
        }
        confirmLabel={comeback.enabled ? "Ya, matikan" : "Ya, nyalakan"}
      />

      <Overlay
        open={dialog === "schedule"}
        onClose={() => setDialog(null)}
        busy={busy}
        title="Jadwal ajakan kembali"
        footer={
          <FormFooter form="form-jadwal" busy={busy} label="Simpan" onCancel={() => setDialog(null)} />
        }
      >
        <form id="form-jadwal" onSubmit={saveSchedule} className="space-y-3.5">
          <FormField label="Kirim setelah tidak datang (hari)">
            <input
              name="inactiveDays"
              type="number"
              min={1}
              required
              defaultValue={comeback.inactiveDays}
              className={inputClass}
            />
          </FormField>
          <FormField
            label="Jeda antar pesan (hari)"
            hint="Supaya member yang sama tidak terlalu sering dikirimi."
          >
            <input
              name="cooldownDays"
              type="number"
              min={1}
              required
              defaultValue={comeback.cooldownDays}
              className={inputClass}
            />
          </FormField>
        </form>
      </Overlay>

      <Overlay
        open={dialog === "connection"}
        onClose={() => setDialog(null)}
        busy={busy}
        title={`Sambungan ${brand.name}`}
        description="Kunci API disimpan di server dan tidak bisa dilihat dari sini."
        footer={
          <FormFooter
            form="form-sambungan"
            busy={busy}
            label="Simpan"
            onCancel={() => setDialog(null)}
          />
        }
      >
        <form id="form-sambungan" onSubmit={saveConnection} className="space-y-3.5">
          <FormField label="Penyedia">
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as typeof provider)}
              className={inputClass}
            >
              <option value="gateway">WAGateway (utama)</option>
              <option value="meta">Meta Cloud API (cadangan)</option>
            </select>
          </FormField>
          {provider === "gateway" && (
            <>
              <FormField label="Alamat gateway" hint="Kosongkan untuk memakai bawaan server.">
                <input
                  name="waBaseUrl"
                  type="url"
                  defaultValue={connection.waBaseUrl}
                  placeholder="https://gateway.contoh.id/api/v1"
                  className={inputClass}
                />
              </FormField>
              <FormField label="ID perangkat" hint="Kosongkan jika hanya ada satu perangkat.">
                <input
                  name="waDeviceId"
                  defaultValue={connection.waDeviceId}
                  className={inputClass}
                />
              </FormField>
            </>
          )}
          <FormField label="Nama template ajakan kembali">
            <input
              name="waTemplateComeback"
              required
              defaultValue={connection.templateName}
              className={inputClass}
            />
          </FormField>
        </form>
      </Overlay>

      <Overlay
        open={dialog === "test"}
        onClose={() => setDialog(null)}
        busy={busy}
        title="Uji kirim pesan"
        description={
          dryRun
            ? "Mode simulasi menyala, jadi pesan tidak sampai ke HP."
            : "Pesan ajakan kembali langsung dikirim ke nomor ini."
        }
        footer={
          <FormFooter
            form="form-uji"
            busy={busy}
            label={dryRun ? "Simulasikan" : "Kirim sekarang"}
            onCancel={() => setDialog(null)}
          />
        }
      >
        <form id="form-uji" onSubmit={sendTest} className="space-y-3.5">
          <FormField label="Nomor tujuan" hint="Tercatat di log hanya kalau nomornya milik member.">
            <input
              name="phone"
              type="tel"
              required
              minLength={8}
              placeholder="081234567890"
              className={inputClass}
            />
          </FormField>
          <FormField label="Nama di pesan">
            <input name="name" defaultValue="Bestie Nuri" className={inputClass} />
          </FormField>
        </form>
      </Overlay>
    </div>
  );
}

function SectionTitle({
  title,
  info,
  aside,
}: {
  title: string;
  info?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex min-h-[36px] items-center justify-between gap-3">
      <h2 className="flex items-center gap-1.5 text-[16px] font-bold tracking-[-0.02em]">
        {title}
        {info && <InfoTip label={title}>{info}</InfoTip>}
      </h2>
      {aside}
    </div>
  );
}

function FormFooter({
  form,
  busy,
  label,
  onCancel,
}: {
  form: string;
  busy: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className={btnSecondary} disabled={busy} onClick={onCancel}>
        Batal
      </button>
      <button type="submit" form={form} className={btnPrimary} disabled={busy}>
        {busy && <Loader2 size={16} className="animate-spin" />}
        {label}
      </button>
    </>
  );
}

type LogItem = Awaited<ReturnType<typeof getWaLogs>>["items"][number];

function WaLog({
  brandId,
  counts,
}: {
  brandId: string;
  counts: WhatsappData["stats"]["counts"];
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [statuses, setStatuses] = useState<WaStatus[]>([]);
  const [draft, setDraft] = useState<WaStatus[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [detail, setDetail] = useState<LogItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const list = useServerData(
    getWaLogs,
    { brandId, search: debouncedSearch, statuses, page, limit: pageSize },
    "Gagal memuat log pengiriman"
  );
  const items = list.data?.items ?? [];

  function applyFilter(next: WaStatus[]) {
    setStatuses(next);
    setPage(1);
  }
  function openDetail(item: LogItem) {
    setDetail(item);
    setDetailOpen(true);
  }

  const pill = (status: WaStatus) => (
    <StatusPill variant={STATUS[status].variant}>{STATUS[status].label}</StatusPill>
  );
  const empty = (
    <EmptyState
      icon={<MessageCircle size={24} />}
      title={
        debouncedSearch.trim() || statuses.length > 0
          ? "Tidak ada pesan yang cocok"
          : "Belum ada pesan terkirim"
      }
    />
  );

  return (
    <section className={cardClass}>
      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--mut)]">
        30 hari terakhir:
        {(["SENT", "SKIPPED", "FAILED"] as const).map((key) => (
          <span key={key}>
            {STATUS[key].label}{" "}
            <b className="text-[var(--ink)] tabular-nums">{num(counts[key])}</b>
          </span>
        ))}
      </p>
      <div className="flex items-center gap-2">
        <SearchBox
          value={search}
          onChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          label="Cari penerima"
          placeholder="Cari member / kode / HP"
        />
        <FilterButton
          count={statuses.length}
          onClick={() => {
            setDraft(statuses);
            setFilterOpen(true);
          }}
        />
        <button
          type="button"
          onClick={list.reload}
          disabled={list.loading}
          aria-label="Segarkan"
          title="Segarkan"
          className={`${btnSecondary} px-3! max-sm:hidden sm:ml-auto`}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {statuses.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {statuses.map((s) => (
            <FilterChip
              key={s}
              label={STATUS[s].label}
              onRemove={() => applyFilter(statuses.filter((x) => x !== s))}
            />
          ))}
          <ClearFilters onClick={() => applyFilter([])} />
        </div>
      )}

      <div className="mt-2 sm:mt-4">
        {list.loading ? (
          <>
            <div className="sm:hidden">
              <ListSkeleton rows={5} />
            </div>
            <div className="hidden sm:block">
              <TableSkeleton columns={4} rows={items.length || 5} />
            </div>
          </>
        ) : (
          <div className="animate-in fade-in duration-200 motion-reduce:animate-none">
            <div className="sm:hidden">
              {items.length === 0 ? (
                empty
              ) : (
                <ul className="divide-y divide-[var(--line)]">
                  {items.map((it) => (
                    <li
                      key={it.id}
                      className="relative flex items-center gap-3 py-3 active:bg-[var(--in)]"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openDetail(it)}
                          className="block w-full truncate text-left text-[14px] font-bold leading-snug cursor-pointer after:absolute after:inset-0 after:content-['']"
                        >
                          {it.member.name}
                        </button>
                        <span className="block text-[12.5px] text-[var(--mut)]">
                          {formatTanggalWaktu(it.createdAt)}
                        </span>
                      </div>
                      {pill(it.status)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="hidden sm:block">
              <DataTable
                isEmpty={items.length === 0}
                empty={empty}
                columns={["Waktu", "Penerima", "Nomor", "Status"]}
              >
                {items.map((it) => (
                  <tr
                    key={it.id}
                    onClick={() => openDetail(it)}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg)]/60"
                  >
                    <td className="whitespace-nowrap px-3.5 py-3 text-[13px] text-[var(--mut)]">
                      {formatTanggalWaktu(it.createdAt)}
                    </td>
                    <td className="px-3.5 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDetail(it);
                        }}
                        aria-label={`Lihat pesan untuk ${it.member.name}`}
                        className="rounded text-left font-bold cursor-pointer hover:underline"
                      >
                        {it.member.name}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-3 text-[13px] tabular-nums">
                      {formatPhoneDisplay(it.member.phone)}
                    </td>
                    <td className="px-3.5 py-3">{pill(it.status)}</td>
                  </tr>
                ))}
              </DataTable>
            </div>
          </div>
        )}
        <Pager
          page={page}
          pageSize={pageSize}
          totalCount={list.data?.totalCount ?? 0}
          loading={list.loading}
          onPage={setPage}
          onPageSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraft([])}
        onApply={() => {
          applyFilter(draft);
          setFilterOpen(false);
        }}
        total={null}
      >
        <div className="-mt-6">
          <CheckGroup legend="Status" options={STATUS_OPTIONS} value={draft} onChange={setDraft} />
        </div>
      </FilterOverlay>

      <Overlay
        side
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title="Detail pesan"
        footer={
          <button
            type="button"
            className={`${btnPrimary} w-full`}
            onClick={() => setDetailOpen(false)}
          >
            Tutup
          </button>
        }
      >
        {detail && (
          <dl className="divide-y divide-[var(--line)]">
            <DetailRow label="Status">{STATUS[detail.status].label}</DetailRow>
            <DetailRow label="Waktu">{formatTanggalWaktu(detail.createdAt)}</DetailRow>
            <DetailRow label="Penerima">
              {detail.member.name} ({detail.member.code})
            </DetailRow>
            <DetailRow label="Nomor">{formatPhoneDisplay(detail.member.phone)}</DetailRow>
            <DetailRow label="Template">{detail.templateName}</DetailRow>
            {detail.waMessageId && (
              <DetailRow label="ID pesan">
                <span className="break-all font-mono text-[12.5px]">{detail.waMessageId}</span>
              </DetailRow>
            )}
            {detail.error && (
              <div className="py-2.5">
                <dt className="text-[var(--mut)]">Catatan</dt>
                <dd className="mt-1 whitespace-pre-line break-words">{detail.error}</dd>
              </div>
            )}
          </dl>
        )}
      </Overlay>
    </section>
  );
}
