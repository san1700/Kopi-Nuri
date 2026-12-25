"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  escalateMemberChatAction,
  getMemberChatDataAction,
  sendMemberChatAction,
  startNewMemberChatAction,
} from "@/app/actions/member-chat";
import { BottomNav } from "@/components/member/bottom-nav";
import {
  parseFormattedChatLines,
  type ChatInlineSegment,
} from "@/lib/member-chat-format";
import { toast } from "sonner";
import {
  Bot,
  CheckCircle2,
  Loader2,
  MessageCircle,
  PhoneCall,
  Plus,
  Send,
  Sparkles,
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
      <strong key={idx} className="font-semibold text-[var(--ink)]">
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
    <div className="space-y-1 text-[13px] leading-relaxed text-[var(--ink)] break-words">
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

export default function MemberChatPage() {
  const [data, setData] = useState<MemberChatData | null>(null);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [isPending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMemberChatDataAction().then((res) => {
      if (cancelled) return;
      if (res.success && res.data) {
        setData(res.data as MemberChatData);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [data?.session?.messages.length]);

  function handleSend(textOverride?: string) {
    const message = (textOverride ?? input).trim();
    if (!message || isPending) return;

    if (!textOverride) {
      setInput("");
    }

    startTransition(async () => {
      const activeSessionId =
        data?.session?.status === "OPEN" ? data.session.id : undefined;

      const res = await sendMemberChatAction({
        message,
        sessionId: activeSessionId,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || "Gagal mengirim pesan");
        if (!textOverride) setInput(message);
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

  if (loading) {
    return (
      <>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[55vh] gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--brand)]" />
          <span className="text-[12.5px] text-[var(--mut)]">Memuat Chat &amp; Masukan...</span>
        </div>
        <BottomNav />
      </>
    );
  }

  const messages = data?.session?.messages ?? [];
  const isEscalated = data?.session?.status === "ESCALATED";

  return (
    <>
      <div
        className="flex flex-col min-h-screen"
        style={{
          paddingBottom: "calc(11.5rem + env(safe-area-inset-bottom, 1rem))",
        }}
      >
        {/* Sticky Header */}
        <header className="sticky top-0 bg-[var(--bg)]/95 backdrop-blur-md z-20 px-4 pt-4 pb-3 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-[16.5px] min-[360px]:text-[18px] font-extrabold text-[var(--ink)] tracking-tight flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-[var(--brand)] shrink-0" />
                <span className="truncate">Chat &amp; Masukan</span>
              </h1>
              {data && (
                <p className="text-[11.5px] font-semibold text-[var(--mut)] truncate">
                  {data.brand.name} · {data.branch.name}
                </p>
              )}
            </div>

            {isEscalated ? (
              <button
                type="button"
                onClick={handleStartNewSession}
                disabled={isPending}
                className="inline-flex items-center gap-1 min-h-[38px] text-[11.5px] font-bold bg-[var(--mint)] text-[var(--brand)] px-3 py-1.5 rounded-full cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Topik Baru</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleEscalateToSm}
                disabled={isPending}
                className="inline-flex items-center gap-1 min-h-[38px] text-[11.5px] font-bold bg-[var(--card)] border border-[var(--line)] text-[var(--brand)] px-2.5 min-[360px]:px-3 py-1.5 rounded-full shadow-2xs cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
              >
                <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                <span>Hubungi SM Outlet</span>
              </button>
            )}
          </div>
        </header>

        {/* Chat Feed */}
        <div className="flex-1 px-4 pt-4 space-y-3">
          {messages.length === 0 ? (
            <div className="bg-[var(--card)] border border-[var(--line)] rounded-[20px] p-4 shadow-xs space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-[12px] bg-[var(--mint)] text-[var(--brand)] flex items-center justify-center flex-shrink-0">
                  <Bot className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h2 className="text-[14px] font-extrabold text-[var(--ink)]">
                    Halo, {data?.member.name}!
                  </h2>
                  <p className="text-[12.5px] text-[var(--mut)] leading-relaxed">
                    Asisten AI <b>{data?.brand.name}</b> siap menjawab instan seputar cara kumpul
                    poin, alur <b>Voucher</b>, syarat <b>Level Member</b>, daftar <b>Reward</b>{" "}
                    &amp; stok <b>Outlet</b>, hingga menerima saran atau masukan untuk{" "}
                    <b>{data?.branch.name}</b>. Butuh bantuan langsung? Tekan{" "}
                    <b>Hubungi SM Outlet</b> untuk terhubung ke WhatsApp Store Manager.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    disabled={isPending}
                    className="max-w-full text-left text-[12px] font-medium leading-snug bg-[var(--in)] hover:bg-[var(--mint)]/60 border border-[var(--line)] text-[var(--ink)] rounded-[12px] px-3 py-2.5 min-h-[42px] transition-colors cursor-pointer disabled:opacity-50 break-words"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.sender === "SYSTEM") {
                return (
                  <div
                    key={msg.id}
                    className="bg-[var(--warnbg)] border border-[var(--warn)]/25 rounded-[14px] px-3.5 py-2.5 flex items-start gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[var(--warn)] flex-shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="text-[12px] font-medium text-[var(--ink)] leading-relaxed">
                        {msg.content}
                      </p>
                      <span className="block text-[10px] text-[var(--mut)]">
                        {formatChatTime(msg.createdAt)} WIB
                      </span>
                    </div>
                  </div>
                );
              }

              if (msg.sender === "MEMBER") {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] bg-[var(--brand)] text-white rounded-[18px] rounded-br-[6px] px-3.5 py-2.5 shadow-xs">
                      <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                      <span className="block text-[10px] text-white/75 text-right mt-1">
                        {formatChatTime(msg.createdAt)}
                      </span>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[86%] bg-[var(--card)] border border-[var(--line)] text-[var(--ink)] rounded-[18px] rounded-bl-[6px] px-3.5 py-2.5 shadow-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[var(--brand)]">
                      <Sparkles className="w-3 h-3" />
                      Asisten AI {data?.brand.name}
                    </div>
                    <FormattedAiMessage content={msg.content} />
                    <span className="block text-[10px] text-[var(--mut)]">
                      {formatChatTime(msg.createdAt)}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {isPending && (
            <div className="flex justify-start">
              <div className="bg-[var(--card)] border border-[var(--line)] rounded-[16px] px-3.5 py-2.5 flex items-center gap-2 text-[12px] text-[var(--mut)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--brand)]" />
                Menyiapkan balasan...
              </div>
            </div>
          )}

          {isEscalated && (
            <div className="bg-[var(--card)] border border-[var(--line)] rounded-[16px] p-3.5 text-center space-y-2">
              <p className="text-[12px] text-[var(--mut)]">
                Status: <b className="text-[var(--brand)]">Diteruskan ke SM Outlet</b>. Punya pertanyaan
                atau masukan lain?
              </p>
              <button
                type="button"
                onClick={handleStartNewSession}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 bg-[var(--btn)] text-white rounded-[12px] px-4 py-2 text-[12.5px] font-bold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Mulai Percakapan Baru
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer Fixed Above BottomNav */}
      <div
        className="fixed left-1/2 -translate-x-1/2 w-full sm:max-w-md z-30 px-2.5 min-[360px]:px-3"
        style={{
          bottom: "calc(4.9rem + env(safe-area-inset-bottom, 0.5rem))",
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="bg-[var(--card)]/95 backdrop-blur-md border border-[var(--line)] rounded-[20px] p-2 shadow-md space-y-1.5"
        >
          {!isEscalated && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2 pt-0.5">
              <span className="text-[11px] text-[var(--mut)]">
                Butuh bantuan langsung outlet?
              </span>
              <button
                type="button"
                onClick={handleEscalateToSm}
                disabled={isPending}
                className="text-[11px] font-bold text-[var(--brand)] hover:underline py-0.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Hubungi SM Outlet →
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isPending}
              maxLength={2000}
              placeholder={
                isEscalated
                  ? "Tulis pesan untuk memulai topik baru..."
                  : "Tulis saran, kritik, atau pertanyaan..."
              }
              className="flex-1 min-w-0 bg-[var(--in)] border border-[var(--line)] text-[var(--ink)] rounded-[14px] px-3.5 py-2.5 min-h-[44px] text-[13.5px] focus:outline-none focus:border-[var(--brand)]"
            />
            <button
              type="submit"
              disabled={isPending || !input.trim()}
              aria-label="Kirim pesan"
              className="w-11 h-11 rounded-[14px] bg-[var(--btn)] text-white flex items-center justify-center flex-shrink-0 cursor-pointer disabled:opacity-45"
            >
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </div>

      <BottomNav />
    </>
  );
}
