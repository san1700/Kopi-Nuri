import { ArrowRight } from "lucide-react";
import { settingValue, type SettingChange } from "@/lib/brand-settings-fields";

/** Nilai lama dan baru satu pengaturan. */
export function SettingMove({ change }: { change: SettingChange }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1.5 tabular-nums">
      <span className="font-normal text-[var(--mut)]">{settingValue(change.from)}</span>
      <ArrowRight size={13} aria-label="menjadi" className="text-[var(--mut)]" />
      {settingValue(change.to)}
    </span>
  );
}
