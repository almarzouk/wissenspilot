'use client';

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cx, niceTicks, useWidth } from './core';

export interface Series {
  key: string;
  label: string;
  /** Any CSS colour. Belongs to the entity, not to its rank. */
  color: string;
  values: (number | null)[];
  /** Outline for bars whose fill is too light on white, such as the highlighter. */
  edge?: string;
}

interface TrendProps {
  /** Says what is plotted; read out by screen readers. */
  label: string;
  /** Short axis labels, one per position. */
  x: string[];
  /** Full labels for the read-out, for example "Montag, 14. Dezember". */
  xLong?: string[];
  series: Series[];
  kind?: 'bar' | 'stacked';
  height?: number;
  format: (value: number) => string;
  axisFormat?: (value: number) => string;
  ticks?: (min: number, max: number, count?: number) => number[];
  /** Adds a line with the sum of all series to the read-out. */
  totalLabel?: string;
  /** Click, tap or Enter on a position. */
  onPick?: (index: number) => void;
  /** Keeps the old picture while new data loads. */
  busy?: boolean;
}

/** Bars over time or over buckets, side by side or stacked. */
export function Trend({ label, x, xLong, series, kind = 'bar', height = 260, format, axisFormat = format, ticks = niceTicks, totalLabel, onPick, busy }: TrendProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);
  const n = x.length;

  const totals = x.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const all = kind === 'stacked' ? totals : series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const scale = ticks(Math.min(0, ...all), Math.max(0, ...all), height < 180 ? 3 : 4);
  const lo = scale[0];
  const hi = scale[scale.length - 1];

  const left = Math.min(84, Math.max(...scale.map((v) => axisFormat(v).length)) * 6.9 + 14);
  const top = 14;
  const bottom = 26;
  const plotW = Math.max(40, width - left - 6);
  const plotH = height - top - bottom;
  const band = plotW / Math.max(1, n);
  const px = (i: number) => left + band * (i + 0.5);
  const py = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;

  const every = Math.max(1, Math.ceil((Math.max(...x.map((s) => s.length), 1) * 6.2 + 6) / band));
  const indexAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor((event.clientX - box.left - left) / band)));
  };

  /** Rounded at the data end, square at the baseline. */
  const column = (cx0: number, w: number, from: number, to: number, round: boolean) => {
    const a = py(from);
    const b = py(to);
    const r = round ? Math.min(1, w / 2, Math.abs(a - b)) : 0;
    const s = b <= a ? 1 : -1;
    const l = cx0 - w / 2;
    return `M${l} ${a}V${b + r * s}Q${l} ${b} ${l + r} ${b}H${l + w - r}Q${l + w} ${b} ${l + w} ${b + r * s}V${a}Z`;
  };
  const barW = kind === 'stacked' || series.length === 1 ? Math.min(24, Math.max(2, band - Math.max(2, band * 0.28))) : Math.min(24, Math.max(2, (band * 0.76) / series.length - 2));

  const key = (event: KeyboardEvent) => {
    const now = at ?? n - 1;
    const next = { ArrowLeft: now - 1, ArrowRight: at === null ? n - 1 : now + 1, Home: 0, End: n - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setAt(Math.min(n - 1, Math.max(0, next)));
    } else if ((event.key === 'Enter' || event.key === ' ') && onPick) {
      event.preventDefault();
      onPick(now);
    } else if (event.key === 'Escape') setAt(null);
  };

  if (n === 0) return null;
  const full = (i: number) => xLong?.[i] ?? x[i];
  const spoken = (i: number) => `${full(i)}: ${series.map((s) => `${series.length > 1 ? `${s.label} ` : ''}${s.values[i] === null ? '–' : format(s.values[i] ?? 0)}`).join(', ')}`;
  const active = at !== null && at < n ? at : null;
  const flip = active !== null && px(active) > left + plotW * 0.58;

  return (
    <div className={cx('vz-chart', busy && 'vz-busy')} ref={ref}>
      {series.length > 1 && (
        <ul className="vz-legend">
          {series.map((s) => (
            <li key={s.key}>
              <i className="vz-box" style={{ background: s.color, boxShadow: s.edge ? `inset 0 0 0 1.5px ${s.edge}` : undefined }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="vz-plot">
        {/* The key redraws the picture at once when the width changes; only new figures move the bars. */}
        <svg key={width} width={width} height={height} aria-hidden focusable="false">
          {scale.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + plotW} y1={py(v)} y2={py(v)} className={v === 0 ? 'vz-base' : 'vz-grid'} />
              <text x={left - 10} y={py(v)} dy="0.35em" textAnchor="end" className="vz-tick">
                {axisFormat(v)}
              </text>
            </g>
          ))}
          {x.map((text, i) =>
            (n - 1 - i) % every === 0 ? (
              <text key={i} x={px(i)} y={height - 6} textAnchor="middle" className="vz-tick">
                {text}
              </text>
            ) : null,
          )}
          {active !== null && <rect className="vz-band" x={left + band * active} width={band} y={top} height={plotH} rx="4" />}
          {kind === 'bar' &&
            series.map((s, k) =>
              s.values.map((v, i) =>
                v ? <path key={`${s.key}-${i}`} className="vz-bar" d={column(px(i) + (k - (series.length - 1) / 2) * (barW + 2), barW, 0, v, true)} fill={s.color} stroke={s.edge} strokeWidth={s.edge ? 1.5 : 0} /> : null,
              ),
            )}
          {kind === 'stacked' &&
            x.map((_, i) => {
              let sum = 0;
              const last = series.reduce((found, s, k) => ((s.values[i] ?? 0) > 0 ? k : found), -1);
              return series.map((s, k) => {
                const v = s.values[i] ?? 0;
                if (v <= 0) return null;
                const from = sum;
                sum += v;
                const gap = k === last ? 0 : Math.min(2, Math.abs(py(from) - py(sum)) / 2);
                const to = lo + ((top + plotH - (py(sum) + gap)) / plotH) * (hi - lo);
                return <path key={`${s.key}-${i}`} className="vz-bar" d={column(px(i), barW, from, to, k === last)} fill={s.color} stroke={s.edge} strokeWidth={s.edge ? 1.5 : 0} />;
              });
            })}
        </svg>
        <div
          className={cx('vz-hit', Boolean(onPick) && 'vz-can')}
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={n - 1}
          aria-valuenow={active ?? n - 1}
          aria-valuetext={spoken(active ?? n - 1)}
          onPointerMove={(e) => setAt(indexAt(e))}
          onPointerDown={(e) => e.button === 0 && setAt(indexAt(e))}
          onPointerUp={(e) => onPick?.(indexAt(e))}
          onPointerLeave={() => setAt(null)}
          onKeyDown={key}
          onBlur={() => setAt(null)}
        />
        {active !== null && (
          <div className="vz-tip" aria-hidden style={flip ? { right: width - px(active) + 14, top } : { left: px(active) + 14, top }}>
            <p>{full(active)}</p>
            {series.map((s) => (
              <div key={s.key}>
                <i style={{ background: s.color }} />
                <b>{s.values[active] === null ? '–' : format(s.values[active] ?? 0)}</b>
                {series.length > 1 && <span>{s.label}</span>}
              </div>
            ))}
            {totalLabel && series.length > 1 && (
              <div className="vz-sum">
                <i />
                <b>{format(totals[active])}</b>
                <span>{totalLabel}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
