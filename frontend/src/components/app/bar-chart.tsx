"use client";

import { Panel, Trend } from "@/components/viz";

export interface BarDatum {
  label: string;
  /** kurze Achsenbeschriftung, z. B. „Dez" */
  short: string;
  value: number;
  /** optionaler Anteil, wird als eigener Abschnitt der Säule gezeichnet */
  part?: number;
  detail?: string;
}

/** Säulen über der Zeit: eine Reihe oder Anteil und Rest. Mit Werten beim Überfahren und Tabellenansicht. */
export function BarChart({
  data,
  format,
  title,
  note,
  partLabel,
  restLabel,
  valueLabel = "Wert",
  height = 240,
  onPick,
}: {
  data: BarDatum[];
  format: (v: number) => string;
  title: string;
  note?: React.ReactNode;
  partLabel?: string;
  restLabel?: string;
  valueLabel?: string;
  height?: number;
  onPick?: (index: number) => void;
}) {
  const split = !!partLabel && data.some((d) => d.part != null);
  const marker = { color: "var(--mark)", edge: "var(--ink)" };
  return (
    <Panel
      title={title}
      note={note}
      table={{
        head: split ? ["Tag", valueLabel, partLabel!] : ["Tag", valueLabel],
        rows: data.map((d) => [d.label, format(d.value), ...(split ? [format(d.part ?? 0)] : [])]),
      }}
    >
      <Trend
        label={title}
        kind={split ? "stacked" : "bar"}
        height={height}
        x={data.map((d) => d.short)}
        xLong={data.map((d) => (d.detail ? `${d.label}, ${d.detail}` : d.label))}
        format={format}
        axisFormat={compact}
        totalLabel={split ? valueLabel : undefined}
        onPick={onPick}
        series={
          split
            ? [
                { key: "part", label: partLabel!, values: data.map((d) => d.part ?? 0), ...marker },
                { key: "rest", label: restLabel ?? "Rest", color: "var(--ink)", values: data.map((d) => d.value - (d.part ?? 0)) },
              ]
            : [{ key: "value", label: valueLabel, values: data.map((d) => d.value), ...marker }]
        }
      />
    </Panel>
  );
}

function compact(v: number) {
  if (v > 0 && v < 1) return v.toLocaleString("de-DE", { maximumSignificantDigits: 2 });
  return new Intl.NumberFormat("de-DE", { notation: "compact", maximumFractionDigits: 1 }).format(v);
}
