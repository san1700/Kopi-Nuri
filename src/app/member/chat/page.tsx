"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  escalateMemberChatAction,
  getMemberChatDataAction,
  sendMemberChatAction,
  startNewMemberChatAction,
} from "@/app/actions/member-chat";
import { useCached } from "@/components/member/use-cached";
import { ConfirmDialog, btnPrimary, btnSecondary } from "@/components/ui/overlay";
import { ListSkeleton } from "@/components/ui/skeleton";
import {
  parseFormattedChatLines,
  type ChatInlineSegment,
} from "@/lib/member-chat-format";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Loader2,
  PhoneCall,
  Plus,
  Send,
} from "lucide-react";

type ChatSender = "MEMBER" | "AI" | "SYSTEM";
type ChatStatus = "OPEN" | "ESCALATED";

interface ChatMessageItem {
  id: string;
  sender: ChatSender;
  content: string;
  needsEscalation: boolean;
  createdAt: string | Date;
}

interface ChatSessionItem {
  id: string;
  status: ChatStatus;
  escalatedAt: string | Date | null;
  escalationReason: string | null;
  messages: ChatMessageItem[];
}

interface MemberChatData {
  brand: {
    id: string;
    slug: string;
    name: string;
    logoUrl: string | null;
    primaryColor: string;
  };
  branch: {
    id: string;
    name: string;
    hasSmPhone: boolean;
  };
  member: {
    id: string;
    name: string;
    code: string;
  };
  session: ChatSessionItem | null;
}

const QUICK_PROMPTS = [
  "Cara kumpul poin & pakai Voucher?",
  "Apa syarat naik Level Member?",
  "Daftar Reward & stok Outlet ini?",
  "Saya ingin beri saran untuk Outlet",
];

function formatChatTime(d: string | Date): string {
  return new Date(d).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function renderInlineSegments(segments: ChatInlineSegment[]) {
  return segments.map((seg, idx) =>
    seg.bold ? (
      <strong key={idx} className="font-semibold">
        {seg.text}
      </strong>
    ) : (
      <span key={idx}>{seg.text}</span>
    )
  );
}

function FormattedAiMessage({ content }: { content: string }) {
  const lines = parseFormattedChatLines(content);

  return (
    <div className="space-y-1 text-[15px] leading-relaxed break-words">
      {lines.map((line, idx) => {
        if (line.kind === "spacer") {
          return <div key={idx} className="h-1.5" aria-hidden="true" />;
        }
        if (line.kind === "bullet") {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span
                className="text-[var(--brand)] font-bold select-none shrink-0"
                aria-hidden="true"
              >
                •
              </span>
              <span className="min-w-0 flex-1">{renderInlineSegments(line.segments)}</span>
            </div>
          );
        }
        if (line.kind === "numbered") {
          return (
            <div key={idx} className="flex items-start gap-1.5">
              <span className="font-semibold text-[var(--ink)] shrink-0">
                {line.marker}
              </span>
              <span className="min-w-0 flex-1">{renderInlineSegments(line.segments)}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="leading-relaxed">
            {renderInlineSegments(line.segments)}
          </p>
        );
      })}
    </div>
  );
}

const memberBubble =
  "max-w-[82%] self-end rounded-[16px] rounded-br-[5px] bg-[var(--btn)] px-3.5 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap break-words text-white";

export default function MemberChatPage() {
  const [data, setData] = useCached<MemberChatData | null>("chat", null);
  const [loading, setLoading] = useState(!data);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [isPending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrolled = useRef(false);

  useEffect(() => {
    let cancelled = false;
    getMemberChatDataAction()
      .catch(() => null)
      .then((res) => {
        if (cancelled) return;
        if (res?.success && res.data) {
          setData(res.data as MemberChatData);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setData]);

  const messageCount = data?.session?.messages.length ?? 0;
  useEffect(() => {
    if (!messageCount && !sending) return;
    // Percakapan lama langsung di posisi terakhir, hanya pesan baru yang digulir halus
    bottomRef.current?.scrollIntoView({ behavior: scrolled.current ? "smooth" : "instant" });
    scrolled.current = true;
  }, [messageCount, sending]);

  function handleSend(textOverride?: string) {
    const message = (textOverride ?? input).trim();
    if (!message || isPending) return;

    if (!textOverride) {
      setInput("");
    }
    setSending(message);

    startTransition(async () => {
      const activeSessionId =
        data?.session?.status === "OPEN" ? data.session.id : undefined;

      const res = await sendMemberChatAction({
        message,
        sessionId: activeSessionId,
      }).catch(() => null);
      setSending(null);

      if (!res?.success || !res.data) {
        toast.error(res?.error || "Pesan belum terkirim. Periksa koneksi, lalu coba lagi.");
        setInput(message);
        return;
      }

      setData((prev) =>
        prev
          ? {
              ...prev,
              session: res.data.session as ChatSessionItem,
            }
          : prev
      );

      if (res.data.escalated) {
        if (res.data.warning) {
          toast.warning(res.data.warning);
        } else {
          toast.success("Percakapan diteruskan ke WhatsApp SM Outlet");
        }
      }
    });
  }

  function handleEscalateToSm() {
    if (isPending) return;
    setConfirming(false);
    startTransition(async () => {
      const res = await escalateMemberChatAction({
        sessionId: data?.session?.id,
        reason: "Member menekan tombol Hubungi SM Outlet",
      });

      if (!res.success || !res.data) {
        toast.error(res.error || "Gagal meneruskan ke SM Outlet");
        return;
      }

      setData((prev) =>
        prev
          ? {
              ...prev,
              session: res.data.session as ChatSessionItem,
            }
          : prev
      );

      if (res.data.alreadyEscalated) {
        toast.info("Percakapan ini sudah diteruskan ke SM Outlet.");
      } else if (res.data.warning) {
        toast.warning(res.data.warning);
      } else {
        toast.success("Notifikasi WhatsApp dikirim ke SM Outlet!");
      }
    });
  }

  function handleStartNewSession() {
    if (isPending) return;
    startTransition(async () => {
      const res = await startNewMemberChatAction();
      if (!res.success || !res.data) {
        toast.error(res.error || "Gagal memulai percakapan baru");
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              session: res.data as ChatSessionItem,
            }
          : prev
      );
      toast.success("Percakapan baru dimulai");
    });
  }

  const messages = data?.session?.messages ?? [];
  const isEscalated = data?.session?.status === "ESCALATED";
  const firstName = data?.member.name.replace(/_/g, " ").trim().split(" ")[0] ?? "";
  const brandLogo = data?.brand.logoUrl;
  const asked = new Set(messages.map((m) => m.content));
  const suggestions =
    !isPending && !isEscalated && messages.at(-1)?.sender === "AI"
      ? QUICK_PROMPTS.filter((q) => !asked.has(q))
      : [];

  return (
    <>
      <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-[var(--line)] bg-[var(--card)] px-2 py-2.5">
        <Link
          href="/member/beranda"
          aria-label="Kembali ke Beranda"
          className="grid size-11 shrink-0 place-items-center rounded-[12px] hover:bg-[var(--in)]"
        >
          <ArrowLeft size={20} aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[18px] font-bold leading-tight tracking-[-0.02em]">
            Chat &amp; Masukan
          </h1>
          <p className="truncate text-[13px] text-[var(--mut)]">
            {data ? `Asisten AI, ${data.branch.name}` : "Memuat percakapan"}
          </p>
        </div>
        {isEscalated ? (
          <button
            type="button"
            onClick={handleStartNewSession}
            disabled={isPending}
            className={`${btnSecondary} mr-1 px-3!`}
          >
            <Plus size={16} aria-hidden="true" />
            Topik baru
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={isPending || !data}
            className={`${btnSecondary} mr-1 px-3!`}
          >
            <PhoneCall size={16} aria-hidden="true" />
            Hubungi SM
          </button>
        )}
      </header>

      <section aria-label="Percakapan" className="flex flex-1 flex-col gap-3 px-4 py-4">
        {loading ? (
          <ListSkeleton rows={5} />
        ) : !data ? (
          <p className="m-auto text-center text-[15px]">
            Percakapan belum bisa dimuat. Periksa koneksi, lalu buka lagi halaman ini.
          </p>
        ) : messages.length === 0 && !sending ? (
          <div className="my-auto">
            {brandLogo && (
              <Image
                src={brandLogo}
                alt=""
                width={64}
                height={64}
                className="size-16 rounded-[16px] bg-white object-contain"
              />
            )}
            <h2 className="mt-3.5 text-[22px] font-bold leading-tight tracking-[-0.02em]">
              Halo {firstName}, ada yang bisa dibantu?
            </h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--mut)]">
              Tanya soal poin, reward, voucher, atau level. Saran dan keluhan juga boleh. Kalau
              perlu orang, Store Manager siap dihubungi.
            </p>
            <ul className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)]">
              {QUICK_PROMPTS.map((q) => (
                <li key={q}>
                  <button
                    type="button"
                    onClick={() => handleSend(q)}
                    disabled={isPending}
                    className="flex min-h-[50px] w-full items-center justify-between gap-3 px-1 py-1.5 text-left text-[15px] font-semibold cursor-pointer hover:text-[var(--brand)] disabled:opacity-50"
                  >
                    {q}
                    <ChevronRight
                      size={18}
                      aria-hidden="true"
                      className="shrink-0 text-[var(--mut)]"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          messages.map((msg) => {
            const time = (
              <time className="mt-1 block text-[12px] opacity-75">
                {formatChatTime(msg.createdAt)}
              </time>
            );
            if (msg.sender === "SYSTEM") {
              return (
                <div key={msg.id} className="flex gap-3 rounded-[14px] bg-[var(--mint)] p-3.5">
                  <CheckCircle2
                    size={20}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-[var(--brand)]"
                  />
                  <div className="min-w-0 text-[15px] leading-relaxed break-words">
                    {msg.content}
                    {time}
                  </div>
                </div>
              );
            }
            if (msg.sender === "MEMBER") {
              return (
                <div key={msg.id} className={memberBubble}>
                  <span className="sr-only">Kamu: </span>
                  {msg.content}
                  {time}
                </div>
              );
            }
            return (
              <div
                key={msg.id}
                className="max-w-[88%] self-start rounded-[16px] rounded-bl-[5px] border border-[var(--line)] bg-[var(--card)] px-3.5 py-2.5"
              >
                <span className="sr-only">Asisten: </span>
                <FormattedAiMessage content={msg.content} />
                {time}
              </div>
            );
          })
        )}

        {sending && <div className={memberBubble}>{sending}</div>}
        {isPending && (
          <div
            role="status"
            className="flex items-center gap-1.5 self-start rounded-[16px] rounded-bl-[5px] border border-[var(--line)] bg-[var(--card)] px-4 py-4"
          >
            <span className="sr-only">Menyiapkan balasan</span>
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                aria-hidden="true"
                className="size-2 animate-bounce rounded-full bg-[var(--mut)] motion-reduce:animate-none"
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </div>
        )}
        <div ref={bottomRef} className="scroll-mb-40" />
      </section>

      <footer className="sticky bottom-0 z-20 border-t border-[var(--line)] bg-[var(--card)] px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {isEscalated && (
          <p className="mb-2 text-center text-[14px] text-[var(--mut)]">
            Topik ini sudah dicatat untuk Store Manager. Pesan baru membuka topik baru.
          </p>
        )}
        {suggestions.length > 0 && (
          <div className="-mx-3 mb-2.5 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none]">
            {suggestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSend(q)}
                className="min-h-[40px] shrink-0 rounded-full border border-[var(--line)] px-3.5 text-[14px] font-semibold whitespace-nowrap cursor-pointer hover:bg-[var(--in)]"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-end gap-2"
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
            disabled={!data}
            maxLength={2000}
            aria-label="Tulis pesan"
            placeholder="Tulis pertanyaan atau saran"
            enterKeyHint="send"
            className="field-sizing-content max-h-[132px] min-h-[46px] min-w-0 flex-1 resize-none rounded-[14px] border border-[var(--mut)]/40 bg-[var(--bg)] px-3.5 py-2.5 text-[16px] leading-[1.4] outline-none focus-visible:border-[var(--brand)]"
          />
          <button
            type="submit"
            disabled={isPending || !input.trim()}
            aria-label="Kirim pesan"
            className={`${btnPrimary} size-[46px] shrink-0 px-0!`}
          >
            {isPending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          </button>
        </form>
      </footer>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={handleEscalateToSm}
        title="Hubungi Store Manager?"
        description={
          data?.branch.hasSmPhone
            ? `SM ${data.branch.name} menerima ringkasan chat ini, lalu menghubungimu lewat WhatsApp di nomor yang ada di Profil.`
            : `Nomor WhatsApp SM ${data?.branch.name ?? "outlet"} belum diatur, jadi pesan hanya tercatat. Untuk hal mendesak, sampaikan langsung ke kasir.`
        }
        confirmLabel="Kirim ke SM"
      />
    </>
  );
}
