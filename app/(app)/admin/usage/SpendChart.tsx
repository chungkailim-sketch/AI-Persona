'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Dimension, Granularity, SpendSeries } from '@/server/usageSeries';

/** Categorical slots in fixed order (the app's validated chart palette); "Other" is neutral. */
const COLOR = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)', 'var(--chart-7)', 'var(--chart-8)'];
const colorOf = (key: string, i: number) => (key === 'Other' ? 'var(--color-ink-subtle)' : COLOR[i % COLOR.length]!);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function periodLabel(p: string, g: Granularity, long = false): string {
  const [y, m, d] = p.split('-').map(Number) as [number, number, number];
  if (g === 'month') return `${MONTHS[m - 1]} ${y}`;
  return long && g === 'week' ? `Week of ${d} ${MONTHS[m - 1]} ${y}` : `${d} ${MONTHS[m - 1]}`;
}
export const seriesName = (key: string, dim: Dimension) => (dim === 'stage' && key !== 'Other' ? key.toLowerCase().replace(/_/g, ' ') : key);
const usd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);

/** A round axis maximum and its ticks: 1, 2 or 5 × 10ⁿ steps. */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => Math.round(i * step * 1e6) / 1e6);
}

/** The view (day, week, month) and the breakdown (provider, model, stage), kept in the address. */
export function SpendControls({ granularity, dimension }: { granularity: Granularity; dimension: Dimension }) {
  const router = useRouter();
  // The choice shows at once and both dropdowns build on each other, even before the page updates.
  const [view, setView] = useState({ view: granularity, by: dimension });
  useEffect(() => setView({ view: granularity, by: dimension }), [granularity, dimension]);
  const set = (k: 'view' | 'by', v: string) => {
    const next = { ...view, [k]: v } as typeof view;
    setView(next);
    const q = new URLSearchParams(window.location.search);
    q.set('view', next.view);
    q.set('by', next.by);
    router.replace(`?${q.toString()}#spend`, { scroll: false });
  };
  const SELECT = 'rounded border border-line bg-surface px-2 py-1 text-sm text-ink';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        View by
        <select className={SELECT} value={view.view} onChange={(e) => set('view', e.target.value)}>
          <option value="day">Day (last 30 days)</option>
          <option value="week">Week (last 12 weeks)</option>
          <option value="month">Month (last 12 months)</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        Break down by
        <select className={SELECT} value={view.by} onChange={(e) => set('by', e.target.value)}>
          <option value="provider">Provider</option>
          <option value="model">Model</option>
          <option value="stage">Stage</option>
          <option value="project">Project</option>
        </select>
      </label>
    </div>
  );
}

/** A colour key as SVG: the page's security policy blocks inline style attributes in server HTML. */
function Swatch({ color, size }: { color: string; size: number }) {
  return (
    <svg aria-hidden width={size} height={size} className="shrink-0">
      <rect width={size} height={size} rx={2} fill={color} />
    </svg>
  );
}

const H = 260;
const M = { top: 12, right: 12, bottom: 28, left: 56 };

/** Estimated spend per period as stacked bars, with a legend, a hover tooltip and a table view. */
export function SpendChart({ data }: { data: SpendSeries }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { periods, series, totals, granularity: g, dimension } = data;
  // A new view has other columns: forget the one hovered in the previous view.
  useEffect(() => setHover(null), [g, dimension, periods.length]);
  const hovered = hover !== null && hover < periods.length ? hover : null;
  const ticks = niceTicks(Math.max(...totals, 0));
  const top = ticks[ticks.length - 1]!;
  const plotW = width - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const slot = plotW / periods.length;
  const barW = Math.max(3, Math.min(36, slot * 0.7));
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const every = Math.max(1, Math.ceil(periods.length / Math.max(1, Math.floor(plotW / 64))));

  if (data.total === 0) {
    return <p className="rounded border border-line px-4 py-6 text-sm text-ink-muted">No model spend in this period.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Legend">
        {series.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Swatch color={colorOf(s.key, i)} size={10} />
            <span className="text-ink">{seriesName(s.key, dimension)}</span>
            <span className="font-mono">{usd(s.total)}</span>
          </li>
        ))}
      </ul>

      <div ref={wrap} className="relative w-full">
        <svg width={width} height={H} role="img" aria-label={`Estimated spend per ${g}, stacked by ${dimension}`} className="block">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-subtle font-mono text-[10px]">{usd(t)}</text>
            </g>
          ))}
          {periods.map((p, i) => {
            const cx = M.left + slot * i + slot / 2;
            let acc = 0;
            const segs = series
              .map((s, si) => ({ key: s.key, v: s.values[i]!, color: colorOf(s.key, si) }))
              .filter((s) => s.v > 0);
            return (
              <g key={p}>
                {segs.map((s, k) => {
                  const y0 = y(acc);
                  acc += s.v;
                  const y1 = y(acc);
                  const isTop = k === segs.length - 1;
                  // A 2px surface gap between stacked segments; the top of the bar is rounded.
                  const h = Math.max(1, y0 - y1 - (isTop ? 0 : 2));
                  const x = cx - barW / 2;
                  const r = isTop ? Math.min(4, h, barW / 2) : 0;
                  const d = `M${x},${y1 + h} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + barW - r} Q${x + barW},${y1} ${x + barW},${y1 + r} V${y1 + h} Z`;
                  return <path key={s.key} d={d} fill={s.color} opacity={hovered === null || hovered === i ? 1 : 0.45} />;
                })}
                {i % every === 0 && (
                  <text x={cx} y={H - 8} textAnchor="middle" className="fill-ink-subtle text-[10px]">{periodLabel(p, g)}</text>
                )}
                {/* The hit target is the whole column, wider and taller than the bar. */}
                <rect
                  x={M.left + slot * i}
                  y={M.top}
                  width={slot}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`${periodLabel(p, g, true)}: ${usd(totals[i]!)}`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="outline-none"
                />
              </g>
            );
          })}
          <line x1={M.left} x2={width - M.right} y1={y(0)} y2={y(0)} stroke="var(--color-line-strong)" strokeWidth={1} />
        </svg>

        {hovered !== null && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 min-w-44 rounded border border-line bg-surface-raised px-3 py-2 text-xs shadow-card"
            style={{
              left: Math.min(Math.max(0, M.left + slot * hovered + slot / 2 - 90), width - 190),
              top: 4,
            }}
          >
            <p className="font-semibold text-ink">{periodLabel(periods[hovered]!, g, true)}</p>
            <p className="mb-1 font-mono text-ink">{usd(totals[hovered]!)}</p>
            {series.map((s, i) =>
              s.values[hovered]! > 0 ? (
                <p key={s.key} className="flex items-center justify-between gap-3 text-ink-muted">
                  <span className="flex items-center gap-1.5">
                    <Swatch color={colorOf(s.key, i)} size={8} />
                    {seriesName(s.key, dimension)}
                  </span>
                  <span className="font-mono">{usd(s.values[hovered]!)}</span>
                </p>
              ) : null,
            )}
          </div>
        )}
      </div>

      <details className="rounded border border-line">
        <summary className="cursor-pointer px-3 py-1.5 text-xs font-medium text-ink-muted">Table view</summary>
        <div className="overflow-x-auto border-t border-line" tabIndex={0} role="region" aria-label="Spend over time, as a table">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="px-3 py-1.5 font-medium text-ink-subtle">{g === 'day' ? 'Day' : g === 'week' ? 'Week of' : 'Month'}</th>
                {series.map((s) => <th key={s.key} scope="col" className="px-3 py-1.5 text-right font-medium text-ink-subtle">{seriesName(s.key, dimension)}</th>)}
                <th scope="col" className="px-3 py-1.5 text-right font-medium text-ink-subtle">Total</th>
              </tr>
            </thead>
            <tbody>
              {periods.map((p, i) => (
                <tr key={p} className="border-b border-line/60">
                  <th scope="row" className="px-3 py-1 text-left font-normal text-ink">{periodLabel(p, g)}</th>
                  {series.map((s) => <td key={s.key} className="px-3 py-1 text-right font-mono text-ink-muted">{usd(s.values[i]!)}</td>)}
                  <td className="px-3 py-1 text-right font-mono text-ink">{usd(totals[i]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
