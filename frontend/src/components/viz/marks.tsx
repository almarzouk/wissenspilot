'use client';

import { useState, type CSSProperties } from 'react';
import { cx } from './core';

export interface Part {
  key: string;
  label: string;
  value: number;
  color?: string;
  /** Second line under the label. */
  note?: string;
}

/** One whole split into parts, with a legend that doubles as a filter. */
export function Split({ parts, format, picked, onPick, label, legend = true }: { parts: Part[]; format: (v: number) => string; picked?: string | null; onPick?: (key: string) => void; label: string; legend?: boolean }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div className="vz-split">
      <div role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${format(p.value)}`).join(', ')}`} className="vz-split-bar">
        {shown.map((p, i) => (
          <i key={p.key} style={{ flexGrow: p.value / total, background: p.color ?? `var(--viz-${(i % 6) + 1})` }} className={cx(picked && picked !== p.key && 'vz-off')} />
        ))}
      </div>
      {legend && (
        <ul>
          {parts.map((p, i) => {
            const body = (
              <>
                <i style={{ background: p.color ?? `var(--viz-${(i % 6) + 1})` }} aria-hidden />
                <span>{p.label}</span>
                <b>{format(p.value)}</b>
                <small>{Math.round((p.value / total) * 100)} %</small>
              </>
            );
            return (
              <li key={p.key} className={cx(picked && picked !== p.key && 'vz-off')}>
                {onPick ? (
                  <button type="button" aria-pressed={picked === p.key} onClick={() => onPick(p.key)}>
                    {body}
                  </button>
                ) : (
                  <div>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface HeatProps {
  label: string;
  rows: { key: string; label: string }[];
  cols: { key: string; label: string }[];
  /** values[row][column]; null for "no data". */
  values: (number | null)[][];
  format: (v: number) => string;
  onPick?: (row: string, col: string) => void;
  low: string;
  high: string;
}

/** Magnitude over two dimensions, one hue from light to dark. */
export function Heat({ label, rows, cols, values, format, onPick, low, high }: HeatProps) {
  const [tip, setTip] = useState<{ r: number; c: number } | null>(null);
  const max = Math.max(1, ...values.flat().map((v) => v ?? 0));
  const shade = (v: number | null): CSSProperties => (v === null ? {} : { background: `color-mix(in oklab, var(--viz-heat, var(--viz-1)) ${Math.round(6 + (v / max) * 94)}%, var(--viz-surface))` });
  return (
    <div className="vz-heat">
      <div className="vz-heat-scroll" tabIndex={0} role="region" aria-label={label}>
        <table aria-label={label}>
          <thead>
            <tr>
              <td />
              {cols.map((c) => (
                <th key={c.key} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                {cols.map((col, c) => {
                  const v = values[r]?.[c] ?? null;
                  const text = v === null ? '–' : format(v);
                  const on = () => setTip({ r, c });
                  const off = () => setTip(null);
                  return (
                    <td key={col.key} className={cx(tip?.r === r && tip.c === c && 'vz-lift')}>
                      {onPick && v !== null ? (
                        <button type="button" style={shade(v)} aria-label={`${row.label}, ${col.label}: ${text}`} onClick={() => onPick(row.key, col.key)} onPointerEnter={on} onPointerLeave={off} onFocus={on} onBlur={off} />
                      ) : (
                        <span style={shade(v)} onPointerEnter={on} onPointerLeave={off}>
                          <span className="vz-sr">{text}</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="vz-heat-foot">
        <span aria-live="off">{tip ? `${rows[tip.r].label}, ${cols[tip.c].label}: ${values[tip.r]?.[tip.c] === null ? '–' : format(values[tip.r]?.[tip.c] ?? 0)}` : ' '}</span>
        <span className="vz-heat-scale" aria-hidden>
          {low}
          <i />
          {high}
        </span>
      </p>
    </div>
  );
}
