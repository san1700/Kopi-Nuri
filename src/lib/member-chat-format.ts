export interface ChatInlineSegment {
  text: string;
  bold: boolean;
}

export type FormattedChatLine =
  | { kind: "spacer" }
  | { kind: "bullet"; segments: ChatInlineSegment[] }
  | { kind: "numbered"; marker: string; segments: ChatInlineSegment[] }
  | { kind: "paragraph"; segments: ChatInlineSegment[] };

function cleanNonBoldInlineMarkdown(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(?<!\w)__([^_\n]+?)__(?!\w)/g, "$1")
    .replace(/(?<!\w)\*([^\s*][^*\n]*?[^\s*]|[^\s*])\*(?!\w)/g, "$1");
}

function cleanLineStructure(line: string): string {
  return line
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/, "")
    .replace(/^([ \t]*)[-*][ \t]+/, "$1• ");
}

/**
 * Bersihkan simbol Markdown mentah dari balasan AI agar nyaman dibaca Member maupun di ringkasan WhatsApp.
 */
export function sanitizeChatReplyText(raw: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const cleanedLines = lines.map((line) => {
    const structured = cleanLineStructure(line);
    const withoutBold = structured.replace(/\*\*([^\n]+?)\*\*/g, "$1");
    return cleanNonBoldInlineMarkdown(withoutBold);
  });

  return cleanedLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Pecah satu baris teks menjadi segmen teks biasa dan teks tebal (dari **...**) tanpa menampilkan simbol Markdown.
 */
export function parseChatInlineSegments(line: string): ChatInlineSegment[] {
  const segments: ChatInlineSegment[] = [];
  const boldPattern = /\*\*([^\n]+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = boldPattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      const before = cleanNonBoldInlineMarkdown(line.slice(lastIndex, match.index));
      if (before) segments.push({ text: before, bold: false });
    }
    const boldText = cleanNonBoldInlineMarkdown(match[1]);
    if (boldText) segments.push({ text: boldText, bold: true });
    lastIndex = boldPattern.lastIndex;
  }

  if (lastIndex < line.length) {
    const tail = cleanNonBoldInlineMarkdown(line.slice(lastIndex));
    if (tail) segments.push({ text: tail, bold: false });
  }

  return segments;
}

/**
 * Ubah teks balasan AI (termasuk riwayat lama yang masih memakai Markdown) menjadi blok tampilan rapi.
 */
export function parseFormattedChatLines(raw: string): FormattedChatLine[] {
  const rawLines = raw.replace(/\r\n/g, "\n").split("\n");
  const result: FormattedChatLine[] = [];
  let prevWasSpacer = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (result.length > 0 && !prevWasSpacer) {
        result.push({ kind: "spacer" });
        prevWasSpacer = true;
      }
      continue;
    }

    prevWasSpacer = false;
    const line = cleanLineStructure(trimmed);

    const bulletMatch = line.match(/^[•]\s+(.+)$/);
    if (bulletMatch) {
      result.push({
        kind: "bullet",
        segments: parseChatInlineSegments(bulletMatch[1]),
      });
      continue;
    }

    const numberedMatch = line.match(/^(\d+\.)\s+(.+)$/);
    if (numberedMatch) {
      result.push({
        kind: "numbered",
        marker: numberedMatch[1],
        segments: parseChatInlineSegments(numberedMatch[2]),
      });
      continue;
    }

    result.push({
      kind: "paragraph",
      segments: parseChatInlineSegments(line),
    });
  }

  if (result[result.length - 1]?.kind === "spacer") {
    result.pop();
  }

  return result;
}

/** Jumlah huruf yang tampil, tanpa simbol Markdown. */
export function chatTextLength(lines: FormattedChatLine[]): number {
  return lines.reduce(
    (sum, line) =>
      line.kind === "spacer" ? sum : sum + line.segments.reduce((n, s) => n + s.text.length, 0),
    0
  );
}

/** Ambil `count` huruf pertama untuk efek mengetik; bentuk baris dan teks tebal tetap utuh. */
export function clipChatLines(lines: FormattedChatLine[], count: number): FormattedChatLine[] {
  const result: FormattedChatLine[] = [];
  let left = count;
  for (const line of lines) {
    if (left <= 0) break;
    if (line.kind === "spacer") {
      result.push(line);
      continue;
    }
    const segments: ChatInlineSegment[] = [];
    for (const segment of line.segments) {
      if (left <= 0) break;
      segments.push({ ...segment, text: segment.text.slice(0, left) });
      left -= segment.text.length;
    }
    result.push({ ...line, segments });
  }
  return result;
}
