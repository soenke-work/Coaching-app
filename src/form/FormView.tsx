/**
 * Zeigt dieselben Abschnitte wie die PDF (pdfForm Section/Item) als Handy-Formular.
 * Werte stehen unter denselben Feldnamen wie in der PDF; fillPdf überträgt sie 1:1.
 */
import { useState, type ReactNode } from 'react';
import type { Item, Section } from '../lib/pdfForm';
import { ICONS, type IconKind } from '../lib/pdfKit';

/** dasselbe Symbol wie in der PDF, im runden Abzeichen */
function Badge({ kind }: { kind: IconKind }) {
  const ic = ICONS[kind];
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700">
      <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
        {ic.f?.map(d => <path key={d} d={d} fill="currentColor" />)}
        {ic.s?.map(d => <path key={d} d={d} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />)}
      </svg>
    </span>
  );
}

export type Values = Record<string, string>;
type Set = (name: string, v: string) => void;

const box = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20';

function Chip({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[15px] ${on ? 'border-teal-700 bg-teal-50 font-semibold text-teal-900' : 'border-slate-300 bg-white text-slate-700'}`}>
      <span className={`grid size-5 shrink-0 place-items-center rounded border text-xs ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-400 bg-white'}`}>{on ? '✓' : ''}</span>
      {children}
    </button>
  );
}

/** Zahlenfeld erkennen: Einheit, oder Spalten wie Gewicht/Kalorien */
const numeric = (label: string, unit?: string) => !!unit || /gewicht|kalorien|protein|schritte|\(kg\)|\(g\)|größe|alter/i.test(label);

function TextItem({ it, v, set }: { it: Extract<Item, { kind: 'text' }>; v: Values; set: Set }) {
  const val = v[it.name] ?? '';
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-slate-600">{it.label}</span>
      <span className="flex items-center gap-2">
        {(it.lines ?? 1) > 1
          ? <textarea aria-label={it.label} className={box} rows={Math.max(3, it.lines ?? 3)} value={val} onChange={e => set(it.name, e.target.value)} />
          : <input aria-label={it.label} className={box} value={val} inputMode={numeric(it.label, it.unit) ? 'decimal' : undefined} onChange={e => set(it.name, e.target.value)} />}
        {it.unit && <span className="w-10 shrink-0 text-sm text-slate-500">{it.unit}</span>}
      </span>
    </label>
  );
}

function Table({ it, v, set, defaultRow }: { it: Extract<Item, { kind: 'table' }>; v: Values; set: Set; defaultRow: number }) {
  const [row, setRow] = useState(defaultRow);
  const filled = (r: number) => it.cols.some(c => v[`${it.name}_${c.key}_${r}`]);
  return (
    <div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2">
        {it.rowLabels.map((l, r) => {
          const [wd, d] = l.split(' ');
          return (
            <button key={r} type="button" onClick={() => setRow(r)}
              className={`relative flex min-w-[3.6rem] flex-col items-center rounded-xl border px-2 py-1.5 text-sm ${r === row ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
              <b>{wd}</b><span className="text-xs opacity-80">{d}</span>
              {filled(r) && <span className={`absolute -top-1 -right-1 grid size-4 place-items-center rounded-full text-[10px] ${r === row ? 'bg-white text-teal-700' : 'bg-teal-600 text-white'}`}>✓</span>}
            </button>
          );
        })}
      </div>
      <div className="space-y-3 rounded-2xl bg-slate-50 p-3">
        <p className="font-semibold text-slate-800">{it.rowLabels[row]}</p>
        <div className="grid grid-cols-2 gap-3">
          {it.cols.filter(c => c.type === 'text').map(c => {
            const name = `${it.name}_${c.key}_${row}`;
            return (
              <label key={name} className="block">
                <span className="mb-1 block text-sm text-slate-600">{c.label}</span>
                <input className={box} inputMode="decimal" value={v[name] ?? ''} onChange={e => set(name, e.target.value)} />
              </label>
            );
          })}
        </div>
        <div className="grid gap-2">
          {it.cols.filter(c => c.type === 'check').map(c => {
            const name = `${it.name}_${c.key}_${row}`;
            return <Chip key={name} on={v[name] === 'ja'} onClick={() => set(name, v[name] === 'ja' ? '' : 'ja')}>{c.label}</Chip>;
          })}
        </div>
        {row < it.rowLabels.length - 1 && (
          <button type="button" className="w-full rounded-xl py-2 text-sm font-medium text-teal-800" onClick={() => setRow(row + 1)}>Nächster Tag →</button>
        )}
      </div>
    </div>
  );
}

/** Text zum Kopieren (z. B. Satz für ChatGPT) */
function CopyBox({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => undefined);
  return (
    <div className="rounded-xl bg-teal-50 p-3">
      <p className="text-[15px] leading-relaxed text-slate-800">„{text}“</p>
      <button type="button" onClick={copy} className="mt-2 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-teal-800 ring-1 ring-teal-200">{done ? '✓ Kopiert' : '📋 Satz kopieren'}</button>
    </div>
  );
}

const ACCENT: Record<string, string> = { protein: 'border-l-blue-500', fat: 'border-l-orange-400', carbs: 'border-l-violet-500' };

function ItemView({ it, v, set, defaultRow }: { it: Item; v: Values; set: Set; defaultRow: number }) {
  switch (it.kind) {
    case 'note': return <p className="font-semibold text-slate-800">{it.text}</p>;
    case 'para': return it.copy ? <CopyBox text={it.text} /> : <p className="text-[15px] leading-relaxed text-slate-600">{it.text}</p>;
    case 'info': return (
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-teal-50 p-3 text-sm">
        {it.pairs.map(([k, val]) => <div key={k} className="contents"><dt className="text-slate-600">{k}</dt><dd className="font-semibold">{val}</dd></div>)}
      </dl>
    );
    case 'tiles': return (
      <div className="grid grid-cols-2 gap-2">
        {it.tiles.map(t => (
          <div key={t.label} className={`rounded-xl border border-l-4 border-slate-200 bg-white p-3 ${t.accent ? ACCENT[t.accent] : 'border-l-teal-700'}`}>
            <p className="flex items-center gap-1.5 text-xs text-slate-500">{t.icon && <Badge kind={t.icon} />}{t.label}</p>
            <p className="mt-0.5 text-lg leading-tight font-bold text-slate-900">{t.value}</p>
            {t.sub && <p className="text-xs text-slate-500">{t.sub}</p>}
          </div>
        ))}
      </div>
    );
    case 'text': return <TextItem it={it} v={v} set={set} />;
    case 'radio': return (
      <fieldset>
        <legend className="mb-1.5 text-sm text-slate-600">{it.label}</legend>
        <div className={it.options.every(o => o.label.length <= 2) ? 'grid grid-cols-5 gap-1.5' : 'flex flex-wrap gap-2'}>
          {it.options.map(o => <Chip key={o.value} on={v[it.name] === o.value} onClick={() => set(it.name, v[it.name] === o.value ? '' : o.value)}>{o.label}</Chip>)}
        </div>
      </fieldset>
    );
    case 'checks': return (
      <fieldset>
        <legend className="mb-1.5 text-sm text-slate-600">{it.label}</legend>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          {it.options.map(o => <Chip key={o.name} on={v[o.name] === 'ja'} onClick={() => set(o.name, v[o.name] === 'ja' ? '' : 'ja')}>{o.label}</Chip>)}
        </div>
      </fieldset>
    );
    case 'table': return <Table it={it} v={v} set={set} defaultRow={defaultRow} />;
    case 'workout': return (
      <div className="space-y-2">
        {it.rows.map((r, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="font-semibold text-slate-800">{r.label}</p>
            <p className="text-sm text-slate-500">Ziel: {r.target}</p>
            {r.sets > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                {Array.from({ length: r.sets }, (_, k) => {
                  const name = `${it.name}_${it.start + i}_${k}`;
                  return (
                    <label key={name} className="block">
                      <span className="mb-0.5 block text-xs text-slate-500">Satz {k + 1} (kg x Wdh.)</span>
                      <input className={box} placeholder="z. B. 32,5 x 7" value={v[name] ?? ''} onChange={e => set(name, e.target.value)} />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    );
    case 'consent': return (
      <div className="space-y-3">
        <Chip on={v[it.name] === 'ja'} onClick={() => set(it.name, v[it.name] === 'ja' ? '' : 'ja')}>Ich willige ein</Chip>
        <p className="text-sm leading-relaxed text-slate-600">{it.text}</p>
        <TextItem it={{ kind: 'text', name: `${it.name}_name`, label: 'Name (gilt als Unterschrift)' }} v={v} set={set} />
      </div>
    );
  }
}

export function SectionView({ s, v, set, defaultRow = 0 }: { s: Section; v: Values; set: Set; defaultRow?: number }) {
  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <h2 className="mb-3 text-lg font-bold text-teal-800">{s.title}</h2>
      <div className="space-y-4">
        {s.rows.map((row, i) => (
          <div key={i} className={row.length > 1 && row.every(x => x.kind === 'text' && (x.lines ?? 1) === 1) ? 'grid grid-cols-2 items-end gap-3' : 'space-y-4'}>
            {row.map((it, j) => <ItemView key={j} it={it} v={v} set={set} defaultRow={defaultRow} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
