"use server";

import { getMemberSession } from "@/lib/member-auth";
import {
  escalateMemberChatToSm,
  getMemberChatState,
  sendMemberChatMessage,
  startNewMemberChatSession,
} from "@/lib/member-chat";
import { revalidatePath } from "next/cache";
import { z } from "zod";

const SendMessageSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Pesan tidak boleh kosong")
    .max(2000, "Pesan maksimal 2.000 karakter"),
  sessionId: z.string().trim().max(100).optional(),
});

const EscalateSchema = z.object({
  sessionId: z.string().trim().max(100).optional(),
  reason: z
    .string()
    .trim()
    .max(500, "Alasan eskalasi maksimal 500 karakter")
    .optional(),
});

export async function getMemberChatDataAction() {
  try {
    const session = await getMemberSession();
    if (!session) {
      return { success: false as const, error: "Tidak terautentikasi", data: null };
    }

    const data = await getMemberChatState(session.memberId);
    return { success: true as const, data };
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal memuat riwayat chat",
      data: null,
    };
  }
}

export async function sendMemberChatAction(input: {
  message: string;
  sessionId?: string;
}) {
  try {
    const session = await getMemberSession();
    if (!session) {
      return { success: false as const, error: "Sesi berakhir. Silakan login ulang." };
    }

    const parsed = SendMessageSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const result = await sendMemberChatMessage({
      memberId: session.memberId,
      message: parsed.data.message,
      sessionId: parsed.data.sessionId,
    });

    revalidatePath("/member/chat");
    return { success: true as const, data: result };
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal mengirim pesan",
    };
  }
}

export async function escalateMemberChatAction(input?: {
  sessionId?: string;
  reason?: string;
}) {
  try {
    const session = await getMemberSession();
    if (!session) {
      return { success: false as const, error: "Sesi berakhir. Silakan login ulang." };
    }

    const parsed = EscalateSchema.safeParse(input ?? {});
    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message };
    }

    const result = await escalateMemberChatToSm({
      memberId: session.memberId,
      sessionId: parsed.data.sessionId,
      reason: parsed.data.reason,
    });

    revalidatePath("/member/chat");
    return { success: true as const, data: result };
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal meneruskan ke SM Outlet",
    };
  }
}

export async function startNewMemberChatAction() {
  try {
    const session = await getMemberSession();
    if (!session) {
      return { success: false as const, error: "Sesi berakhir. Silakan login ulang." };
    }

    const nextSession = await startNewMemberChatSession(session.memberId);
    revalidatePath("/member/chat");
    return { success: true as const, data: nextSession };
  } catch (err) {
    return {
      success: false as const,
      error: err instanceof Error ? err.message : "Gagal memulai percakapan baru",
    };
  }
}
