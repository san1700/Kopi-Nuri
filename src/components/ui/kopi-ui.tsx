import React from "react";
import { FlaskConical } from "lucide-react";
import { PageHeaderBridge } from "@/components/page-header-context";
import { getSegmentedGridColsClass } from "@/lib/rwd-helpers";

export function PageHeader({
  title,
  subtitle,
  actions,
  titleClassName,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  titleClassName?: string;
}) {
  return (
    <PageHeaderBridge
      title={title}
      subtitle={subtitle}
      actions={actions}
      titleClassName={titleClassName}
    />
  );
}

export function StatCard({
  label,
  value,
  icon,
  sub,
  sideVisual,
  valueClassName = "",
  cardClassName = "",
  labelClassName = "",
  iconBoxClassName = "",
  subClassName = "",
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  sub?: React.ReactNode;
  sideVisual?: React.ReactNode;
  valueClassName?: string;
  cardClassName?: string;
  labelClassName?: string;
  iconBoxClassName?: string;
  subClassName?: string;
}) {
  return (
    <div
      className={`rounded-[20px] p-4 sm:px-5 sm:py-[18px] flex flex-col justify-between min-w-0 border ${
        cardClassName || "bg-[var(--card)] border-[var(--line)]"
      }`}
      style={{ boxShadow: "var(--sh)" }}
    >
      <div>
        <div
          className={`flex items-center justify-between gap-2 font-medium text-[12.5px] sm:text-[13px] leading-5 ${
            labelClassName || "text-[var(--mut)]"
          }`}
        >
          <span className="truncate" title={label}>{label}</span>
          {icon && (
            <span
              aria-hidden="true"
              className={`w-8 h-8 rounded-[10px] border grid place-items-center shrink-0 ${
                iconBoxClassName ||
                "bg-[var(--in)] border-[var(--line)] text-[var(--brand)]"
              }`}
            >
              {icon}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2.5 mt-2.5 mb-1.5 min-w-0">
          <div
            className={`text-[24px] min-[380px]:text-[29px] font-bold tracking-[-0.025em] leading-[1.15] tabular-nums min-w-0 truncate ${
              valueClassName || "text-[var(--ink)]"
            }`}
            title={
              typeof value === "string" || typeof value === "number"
                ? String(value)
                : undefined
            }
          >
            {value}
          </div>
          {sideVisual && <div className="shrink-0">{sideVisual}</div>}
        </div>
      </div>
      {sub && (
        <div
          className={`text-[11.5px] font-normal leading-[1.4] ${
            subClassName || "text-[var(--mut)]"
          }`}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

export type PillVariant = "success" | "warn" | "danger" | "neutral";

export function StatusPill({
  children,
  variant = "success",
}: {
  children: React.ReactNode;
  variant?: PillVariant;
}) {
  const styles: Record<PillVariant, string> = {
    success: "bg-[var(--mint)] text-[var(--brand)]",
    warn: "bg-[var(--warnbg)] text-[var(--warn)]",
    danger: "bg-[var(--badbg)] text-[var(--bad)]",
    neutral: "bg-[var(--bg)] text-[var(--mut)]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 text-[12px] leading-4 font-semibold px-2.5 py-[3px] rounded-full whitespace-nowrap ${styles[variant]}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-center text-[var(--mut)] py-5 sm:py-8 px-3">
      <div className="w-[52px] h-[52px] rounded-[16px] bg-[var(--mint)] text-[var(--brand)] grid place-items-center mx-auto mb-3">
        {icon}
      </div>
      <b className="block text-[16px] text-[var(--ink)] mb-1 font-bold tracking-[-0.015em]">{title}</b>
      {description && <div className="text-[13px] font-normal leading-[1.45] text-[var(--mut)]">{description}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function DataTable({
  columns,
  children,
  empty,
  isEmpty,
}: {
  columns: React.ReactNode[];
  children: React.ReactNode;
  empty?: React.ReactNode;
  isEmpty?: boolean;
}) {
  return (
    <div className="w-full min-w-0 max-w-full overflow-x-auto">
      <table className="w-full border-collapse min-w-[620px]">
        <thead>
          <tr>
            {columns.map((col, idx) => (
              <th
                key={idx}
                scope="col"
                className={`text-left text-[12px] leading-4 font-semibold text-[var(--mut)] px-3.5 py-2.5 bg-[var(--bg)] ${
                  idx === 0 ? "rounded-l-[10px]" : ""
                } ${idx === columns.length - 1 ? "rounded-r-[10px]" : ""}`}
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--line)]">
          {isEmpty ? (
            <tr>
              <td colSpan={columns.length} className="py-6">
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}

export function FormField({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`grid gap-1.5 font-medium text-[13px] text-[var(--ink)] min-w-0 ${className}`}>
      <span>{label}</span>
      {hint && <small className="text-[var(--mut)] font-normal text-[11.5px] leading-[1.35] -mt-1">{hint}</small>}
      {children}
    </label>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ label: string; value: T }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const mobileGridCols = getSegmentedGridColsClass(options.length);
  return (
    <div
      className={`w-full sm:w-auto grid ${mobileGridCols} sm:inline-flex bg-[var(--bg)] rounded-[12px] p-[3px] gap-0.5 sm:gap-0 min-w-0`}
      style={{ boxShadow: "var(--sh)" }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`min-w-0 min-h-[40px] sm:min-h-0 px-1 min-[360px]:px-2 sm:px-4 py-2 sm:py-[7px] rounded-[9px] text-[10.5px] min-[360px]:text-[11.5px] sm:text-[13px] tracking-[-0.01em] sm:tracking-normal font-semibold whitespace-nowrap text-center flex items-center justify-center transition-colors cursor-pointer ${
              active
                ? "bg-[var(--btn)] text-white"
                : "text-[var(--mut)] hover:text-[var(--ink)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ label: string; value: T }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex gap-1.5 max-sm:-mx-1 max-sm:overflow-x-auto max-sm:px-1 [scrollbar-width:none] sm:flex-wrap">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex shrink-0 items-center justify-center min-h-[36px] sm:min-h-0 text-[12px] leading-4 font-medium px-3.5 py-1.5 sm:px-3 sm:py-1 rounded-full whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? "bg-[var(--btn)] text-white"
                : "bg-[var(--bg)] text-[var(--mut)] hover:text-[var(--ink)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function SwitchToggle({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="inline-flex items-center gap-2 min-h-[36px] sm:min-h-[32px] py-1 text-[12px] font-medium text-[var(--mut)] hover:text-[var(--ink)] cursor-pointer select-none"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          checked
            ? "bg-[var(--brand)] border-[var(--brand)]"
            : "bg-[var(--in)] border-[#6E8074]"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full shadow-xs transition-transform ${
            checked ? "translate-x-4 bg-white" : "translate-x-0.5 bg-[#526358]"
          }`}
        />
      </span>
      <span className="text-left leading-tight">{label}</span>
    </button>
  );
}

export function LevelMemberBadge({
  level,
  onDark = false,
}: {
  level: string;
  onDark?: boolean;
}) {
  if (onDark) {
    const darkClasses =
      level === "Platinum"
        ? "bg-[#DDF3E4] text-[#0E4A22] border-[#9FD5AE]"
        : level === "Gold"
        ? "bg-[#F6F3D4] text-[#5C5208] border-[#DFD893]"
        : "bg-[#F3F5F1] text-[#12261A] border-[#DCE4DC]";
    return (
      <span
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold leading-4 whitespace-nowrap ${darkClasses}`}
      >
        {level}
      </span>
    );
  }

  const variant =
    level === "Platinum" ? "success" : level === "Gold" ? "warn" : "neutral";
  return <StatusPill variant={variant}>{level}</StatusPill>;
}

export function PreviewSimToggle({
  active,
  onToggle,
  ariaLabel,
  title = "Tampilkan simulasi data contoh",
  compact = false,
}: {
  active: boolean;
  onToggle: () => void;
  ariaLabel: string;
  title?: string;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onToggle}
      title={title}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold transition-colors cursor-pointer shrink-0 ${
        compact ? "px-1.5 py-0.5 text-[10.5px]" : "px-2 py-0.5 text-[11px]"
      } ${
        active
          ? "bg-[var(--warnbg)] text-[var(--warn)] border-[#8E8A22]/60"
          : "bg-[var(--bg)] text-[var(--mut)] border-[var(--line)] hover:text-[var(--ink)] hover:border-[var(--brand)]/40"
      }`}
    >
      <FlaskConical size={compact ? 10 : 11} aria-hidden="true" />
      <span>{active ? "Simulasi" : "Pratinjau"}</span>
    </button>
  );
}

