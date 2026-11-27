'use client';

import { useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { FY_OFFSETS, fyLabel, STATUS_BG, STATUS_COLOR, STATUS_WORD, type Status } from '@/lib/goals-calc';

export const inputCls =
  'h-9 w-full min-w-0 rounded-lg border border-[#d8ded4] bg-white px-2 text-sm outline-none focus:border-[#2f6b4f] focus:ring-2 focus:ring-[#2f6b4f]/15 disabled:bg-[#f4f4f0] disabled:text-[#6b756e]';
/** 내용 너비만큼만 차지하는 고르기 칸 (inputCls의 w-full과 w-auto가 겹치지 않게 따로 둠) */
export const autoCls = inputCls.replace('w-full', 'w-auto');
export const btnCls =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#d8ded4] bg-white px-3 text-sm font-bold text-[#34433a] hover:bg-[#f2f4ef] disabled:opacity-50';
export const primaryCls =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#2f6b4f] px-3 text-sm font-bold text-white hover:bg-[#255940] disabled:opacity-50';
export const dangerCls =
  'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#ecc8c2] bg-white px-3 text-sm font-bold text-[#b42318] hover:bg-[#fbebeb]';

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-[#d8ded4] bg-white p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {title && <h3 className="text-base font-black text-[#26352d]">{title}</h3>}
          {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatusPill({ status, children }: { status: Status; children?: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black"
      style={{ background: STATUS_BG[status], color: STATUS_COLOR[status] }}
    >
      {children ?? STATUS_WORD[status]}
    </span>
  );
}

export function Chip({ color, children, onRemove }: { color: string; children: ReactNode; onRemove?: () => void }) {
  return (
    <span
      className="inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold"
      style={{ borderColor: `${color}55`, background: `${color}14`, color }}
    >
      <span className="truncate">{children}</span>
      {onRemove && (
        <button type="button" aria-label="빼기" onClick={onRemove} className="rounded-full hover:bg-black/5">
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

export function ProgressBar({ ratio, status }: { ratio: number | null; status: Status }) {
  const width = ratio === null ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#eceee8]">
      <div className="h-full rounded-full" style={{ width: `${width}%`, background: STATUS_COLOR[status] }} />
    </div>
  );
}

/** 입력을 마치면(포커스가 빠지거나 Enter) 저장하는 숫자 칸 */
export function NumberCell({
  value,
  onCommit,
  disabled,
  placeholder,
  className = '',
  label,
  compact = false,
}: {
  value: number | null | undefined;
  onCommit: (value: number | null) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  label: string;
  /** 표 안에서 쓰는 낮은 칸 */
  compact?: boolean;
}) {
  const shown = value === null || value === undefined ? '' : String(value);
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    const cleaned = draft.replace(/[,\s]/g, '');
    setDraft(null);
    if (cleaned === shown) return;
    if (cleaned === '') return onCommit(null);
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) onCommit(parsed);
  }
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      disabled={disabled}
      placeholder={placeholder}
      value={draft ?? (shown ? Number(shown).toLocaleString('ko-KR', { maximumFractionDigits: 4 }) : '')}
      onFocus={() => setDraft(shown)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        if (event.key === 'Escape') setDraft(null);
      }}
      className={`${compact ? inputCls.replace('h-9', 'h-7').replace('text-sm', 'text-xs') : inputCls} text-right tabular-nums ${className}`}
    />
  );
}

/** 입력을 마치면 저장하는 글자 칸 */
export function TextCell({
  value,
  onCommit,
  disabled,
  placeholder,
  className = '',
  label,
  multiline = false,
}: {
  value: string;
  onCommit: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  label: string;
  multiline?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    const next = draft;
    setDraft(null);
    if (next !== value) onCommit(next);
  }
  if (multiline)
    return (
      <textarea
        aria-label={label}
        disabled={disabled}
        placeholder={placeholder}
        value={draft ?? value}
        onFocus={() => setDraft(value)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        className={`min-h-24 w-full rounded-lg border border-[#d8ded4] bg-white p-2 text-sm outline-none focus:border-[#2f6b4f] ${className}`}
      />
    );
  return (
    <input
      aria-label={label}
      disabled={disabled}
      placeholder={placeholder}
      value={draft ?? value}
      onFocus={() => setDraft(value)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        if (event.key === 'Escape') setDraft(null);
      }}
      className={`${inputCls} ${className}`}
    />
  );
}

export function Modal({ title, close, children, wide = false }: { title: string; close: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/30 p-0 sm:items-center sm:p-4">
      <button type="button" aria-label="닫기" className="absolute inset-0 cursor-default" onClick={close} />
      <dialog
        open
        aria-modal="true"
        aria-label={title}
        className={`relative m-0 h-auto max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border-0 bg-[#fbfaf5] p-5 text-[#26352d] shadow-2xl sm:rounded-3xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`}
      >
        <div className="mb-4 flex items-center gap-2">
          <h3 className="text-lg font-black">{title}</h3>
          <button type="button" aria-label="닫기" onClick={close} className="ml-auto rounded-full p-1.5 hover:bg-black/5">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </dialog>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-bold text-[#5f6d64]">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-[#8a948d]">{hint}</span>}
    </label>
  );
}

export function ColorDots({ value, onChange, colors }: { value: string; onChange: (color: string) => void; colors: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`색 ${color}`}
          onClick={() => onChange(color)}
          className={`size-6 rounded-full ring-offset-2 ${value === color ? 'ring-2 ring-[#26352d]' : ''}`}
          style={{ background: color }}
        />
      ))}
    </div>
  );
}

/** 회계연도 고르기 (전년도·올해·다음 해·그다음 해). 이름은 설정의 시작 월을 따라 자동으로 바뀝니다. */
export function FySelect({
  currentStartYear,
  startMonth,
  offset,
  onChange,
}: {
  currentStartYear: number;
  startMonth: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  return (
    <select aria-label="회계연도 선택" className={autoCls} value={offset} onChange={(event) => onChange(Number(event.target.value))}>
      {FY_OFFSETS.map((item) => (
        <option key={item.offset} value={item.offset}>
          {fyLabel(currentStartYear + item.offset, startMonth)} · {item.name}
        </option>
      ))}
    </select>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-[#f6f6f1] p-4 text-sm text-[#6b756e]">{children}</p>;
}
