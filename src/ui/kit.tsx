import { useState, type ReactNode } from 'react';
import type { Warning } from '../lib/engine';

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');

/** Zahl deutsch formatieren */
export const n0 = (v: number | undefined) => (v == null || isNaN(v) ? '–' : Math.round(v).toLocaleString('de-DE'));
export const n1 = (v: number | undefined) => (v == null || isNaN(v) ? '–' : v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
/** kcal auf 10 gerundet */
export const kcal = (v: number | undefined) => (v == null || isNaN(v) ? '–' : (Math.round(v / 10) * 10).toLocaleString('de-DE'));

export function Card({ children, className, title, action, info, id }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; info?: string; id?: string }) {
  return (
    <section id={id} className={cx('rounded-2xl bg-card shadow-sm ring-1 ring-slate-200', className)}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-2 px-4 pt-4">
          {title && <h2 className="text-base font-semibold text-slate-800">{title}{info && <Why text={info} />}</h2>}
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Button({ children, onClick, variant = 'primary', type = 'button', disabled, className, small }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  type?: 'button' | 'submit'; disabled?: boolean; className?: string; small?: boolean;
}) {
  const v = {
    primary: 'bg-brand-700 text-on-brand hover:bg-brand-800 disabled:bg-slate-300',
    secondary: 'bg-card text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    ghost: 'text-brand-700 hover:bg-brand-50',
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={cx('inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition active:scale-[.98]', small ? 'px-3 py-1.5 text-sm' : 'px-4 py-2.5', v, className)}>
      {children}
    </button>
  );
}

export function Field({ label, hint, children, className, group, info }: { label: string; hint?: ReactNode; children: ReactNode; className?: string; group?: boolean; info?: string }) {
  const [open, setOpen] = useState(false);
  // Gruppen (z. B. Segmented-Buttons) nicht in <label> packen, sonst wählt ein Tipp auf die Überschrift die erste Option
  const isGroup = group || (children as { type?: unknown })?.type === Segmented;
  const Tag = isGroup ? 'div' : 'label';
  const body = (
    <Tag className={cx('block', !info && className)} role={isGroup ? 'group' : undefined} aria-label={isGroup ? label : undefined}>
      <span className={cx('mb-1 block text-sm font-medium text-slate-700', info && 'pr-7')}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </Tag>
  );
  if (!info) return body;
  // Info-Knopf steht im DOM hinter dem Feld (sonst gehörte das <label> zum Knopf statt zum Eingabefeld)
  return (
    <div className={cx('relative', className)}>
      {body}
      <InfoButton open={open} onClick={() => setOpen(!open)} className="absolute right-0 top-0" />
      {open && <InfoText>{info}</InfoText>}
    </div>
  );
}
function InfoButton({ open, onClick, className }: { open: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={e => { e.stopPropagation(); e.preventDefault(); onClick(); }} aria-expanded={open}
      className={cx('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full align-middle font-serif text-[12px] font-bold italic leading-none ring-1 transition',
        open ? 'bg-brand-700 text-on-brand ring-brand-700' : 'bg-brand-50 text-brand-700 ring-brand-100 hover:bg-brand-100', className)}
      aria-label={open ? 'Info schließen' : 'Info anzeigen'}>i</button>
  );
}
function InfoText({ children }: { children: ReactNode }) {
  return <span className="mt-1.5 block min-w-48 whitespace-normal rounded-lg bg-brand-50 p-2 text-xs font-normal leading-relaxed text-slate-700 ring-1 ring-brand-100">{children}</span>;
}

export const inputCls = 'w-full rounded-xl border-0 bg-slate-50 px-3 py-2.5 ring-1 ring-slate-300 focus:bg-card focus:ring-2 focus:ring-brand-600 outline-none';

export function TextInput({ value, onChange, placeholder, type = 'text', list }: { value?: string; onChange: (v: string) => void; placeholder?: string; type?: string; list?: string }) {
  return <input type={type} list={list} className={inputCls} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} />;
}

export function TextArea({ value, onChange, placeholder, rows = 2 }: { value?: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return <textarea rows={rows} className={inputCls} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(e.target.value)} />;
}

/** Zahleneingabe mit Komma-Unterstützung */
export function NumInput({ value, onChange, unit, placeholder, step }: { value?: number; onChange: (v: number | undefined) => void; unit?: string; placeholder?: string; step?: 'int' }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value == null ? '' : String(value).replace('.', ','));
  return (
    <div className="relative">
      <input inputMode={step === 'int' ? 'numeric' : 'decimal'} className={cx(inputCls, unit && 'pr-12')} placeholder={placeholder} value={shown}
        onChange={e => {
          const t = e.target.value;
          setText(t);
          const v = parseFloat(t.replace(',', '.'));
          onChange(t.trim() === '' || isNaN(v) ? undefined : v);
        }}
        onBlur={() => setText(null)} />
      {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">{unit}</span>}
    </div>
  );
}

export function Select<T extends string>({ value, onChange, options }: { value?: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <select className={inputCls} value={value ?? ''} onChange={e => onChange(e.target.value as T)}>
      {value == null && <option value="">Bitte wählen</option>}
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Segmented<T extends string | number | boolean>({ value, onChange, options }: { value?: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(o => (
        <button type="button" key={String(o.value)} onClick={() => onChange(o.value)}
          className={cx('rounded-xl px-3 py-2 text-sm ring-1 transition', value === o.value ? 'bg-brand-700 text-on-brand ring-brand-700' : 'bg-card text-slate-700 ring-slate-300 hover:bg-slate-50')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-sm text-slate-700">{label}</span>
      <button type="button" role="switch" aria-checked={!!checked} onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-brand-600' : 'bg-slate-300')}>
        <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-[#fff] shadow transition', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </label>
  );
}

/** Aufklappbare Herleitung („warum dieser Wert") */
/** ⓘ-Knopf: tippen klappt eine kurze Erklärung auf, nochmal tippen klappt sie zu */
export function Why({ text, children }: { text?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!text && !children) return null;
  return (
    <span className="inline">
      <InfoButton open={open} onClick={() => setOpen(!open)} className="ml-1.5" />
      {open && <InfoText>{text}{children}</InfoText>}
    </span>
  );
}

/** Zeile Label – Wert mit Herleitung */
export function Row({ label, value, unit, why, strong }: { label: string; value: ReactNode; unit?: string; why?: string; strong?: boolean }) {
  return (
    <div className="border-b border-slate-100 py-2 last:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-slate-600">{label}<Why text={why} /></span>
        <span className={cx('tabular whitespace-nowrap', strong ? 'text-lg font-semibold' : 'font-medium')}>{value}{unit && <span className="ml-1 text-sm font-normal text-slate-500">{unit}</span>}</span>
      </div>
    </div>
  );
}

export function Warnings({ items }: { items: Warning[] }) {
  if (!items.length) return null;
  const style = { kritisch: 'bg-red-50 text-red-800 ring-red-200', warnung: 'bg-amber-50 text-amber-900 ring-amber-200', info: 'bg-sky-50 text-sky-900 ring-sky-200' };
  const icon = { kritisch: '⛔', warnung: '⚠️', info: 'ℹ️' };
  const sorted = [...items].sort((a, b) => ['kritisch', 'warnung', 'info'].indexOf(a.level) - ['kritisch', 'warnung', 'info'].indexOf(b.level));
  return (
    <ul className="space-y-1.5">
      {sorted.map((w, i) => <li key={i} className={cx('rounded-xl px-3 py-2 text-sm ring-1', style[w.level])}>{icon[w.level]} {w.text}</li>)}
    </ul>
  );
}

export function AmpelBadge({ ampel }: { ampel: 'gruen' | 'gelb' | 'rot' }) {
  const m = { gruen: ['bg-emerald-500', 'realistisch'], gelb: ['bg-amber-400', 'ambitioniert'], rot: ['bg-red-500', 'unrealistisch'] }[ampel];
  return <span className="inline-flex items-center gap-2 rounded-full bg-card px-3 py-1 text-sm font-medium ring-1 ring-slate-200"><span className={cx('h-3 w-3 rounded-full', m[0])} />{m[1]}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center text-slate-500">{children}</div>;
}

export function confirmDialog(text: string) {
  return window.confirm(text);
}
