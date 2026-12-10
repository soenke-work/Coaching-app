import { useEffect, useState } from 'react';

/** Darstellung: nach Gerät (System) oder fest hell/dunkel. Nur lokal gespeichert, nicht synchronisiert. */
export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'theme';
const mq = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

export const getThemeMode = (): ThemeMode => (localStorage.getItem(KEY) as ThemeMode) || 'system';
export const isDarkNow = () => document.documentElement.classList.contains('dark');

export function applyTheme() {
  const mode = getThemeMode();
  const dark = mode === 'dark' || (mode === 'system' && mq().matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0f14' : '#f8fafc');
  listeners.forEach(l => l());
}

export function setThemeMode(mode: ThemeMode) {
  localStorage.setItem(KEY, mode);
  applyTheme();
}

export function initTheme() {
  applyTheme();
  mq().addEventListener('change', applyTheme);
}

export function useTheme() {
  const [, force] = useState(0);
  useEffect(() => { const l = () => force(x => x + 1); listeners.add(l); return () => { listeners.delete(l); }; }, []);
  return { mode: getThemeMode(), dark: isDarkNow(), setMode: setThemeMode };
}

/** Farben für Diagramme (SVG-Attribute können keine CSS-Variablen der Klassen nutzen) */
export function useChartColors(forceLight = false) {
  const { dark: d } = useTheme();
  const dark = d && !forceLight;
  return {
    grid: dark ? '#263040' : '#e2e8f0',
    axis: dark ? '#8b98a9' : '#64748b',
    tooltipBg: dark ? '#151b23' : '#ffffff',
    tooltipBorder: dark ? '#354255' : '#e2e8f0',
    text: dark ? '#e8eef4' : '#0f172a',
    main: dark ? '#2dd4bf' : '#0f766e',
    mainSoft: dark ? '#134e4a' : '#99f6e4',
    accent: dark ? '#fbbf24' : '#f59e0b',
    accent2: dark ? '#818cf8' : '#6366f1',
    accent3: dark ? '#f472b6' : '#ec4899',
    accent4: dark ? '#a3e635' : '#84cc16',
    sky: dark ? '#38bdf8' : '#7dd3fc',
    red: dark ? '#f87171' : '#ef4444',
  };
}

export type ChartColors = ReturnType<typeof useChartColors>;
/** gemeinsame Achsen-/Tooltip-Einstellungen */
export const axisProps = (cc: ChartColors) => ({ fontSize: 11, stroke: cc.grid, tick: { fill: cc.axis } });
export const tooltipProps = (cc: ChartColors) => ({
  contentStyle: { background: cc.tooltipBg, border: `1px solid ${cc.tooltipBorder}`, borderRadius: 12, color: cc.text, fontSize: 13 },
  labelStyle: { color: cc.text, fontWeight: 600 },
  cursor: { stroke: cc.grid, fill: cc.grid, fillOpacity: 0.3 },
});
