"use client";

import { useEffect, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";

export interface RibbonPair {
  key: string;
  /** data-rib-Werte von Anfang und Ende */
  from: string;
  to: string;
}

interface Shape {
  key: string;
  d: string;
}

/**
 * Markerstriche vom Ende eines Satzes zum Anfang seiner Fundstelle.
 * Gemessen wird im Browser, damit die Striche auch nach Umbrüchen und Größenänderungen sitzen.
 */
export function Ribbons({ box, pairs, active, delay = 250 }: { box: RefObject<HTMLElement | null>; pairs: RibbonPair[]; active?: string | null; delay?: number }) {
  const [shapes, setShapes] = useState<{ w: number; h: number; list: Shape[] } | null>(null);
  const sign = pairs.map((p) => `${p.key}:${p.from}>${p.to}`).join("|");
  useEffect(() => {
    const host = box.current;
    if (!host) return;
    let frame = 0;
    const measure = () => {
      const o = host.getBoundingClientRect();
      const list: Shape[] = [];
      for (const part of sign ? sign.split("|") : []) {
        const [key, rest] = [part.slice(0, part.indexOf(":")), part.slice(part.indexOf(":") + 1)];
        const [from, to] = rest.split(">");
        const a = [...(host.querySelector(`[data-rib="${from}"]`)?.getClientRects() ?? [])].at(-1);
        const b = host.querySelector(`[data-rib="${to}"]`)?.getClientRects()[0];
        if (!a || !b || b.left - a.right < 24) continue;
        const x1 = a.right - o.left - Math.min(26, a.height * 0.45);
        const x2 = b.left - o.left + 6;
        const [t1, b1, t2, b2] = [a.top - o.top + 1, a.bottom - o.top - 1, b.top - o.top + 1, b.bottom - o.top - 1];
        const m = (x1 + x2) / 2;
        list.push({ key, d: `M${x1} ${t1}C${m} ${t1} ${m} ${t2} ${x2} ${t2}L${x2} ${b2}C${m} ${b2} ${m} ${b1} ${x1} ${b1}Z` });
      }
      setShapes({ w: o.width, h: o.height, list });
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    later();
    const ro = new ResizeObserver(later);
    ro.observe(host);
    host.querySelectorAll("[data-rib]").forEach((el) => ro.observe(el.parentElement ?? el));
    host.addEventListener("scroll", later, { capture: true, passive: true });
    void document.fonts?.ready.then(later);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      host.removeEventListener("scroll", later, { capture: true });
    };
  }, [box, sign]);
  if (!shapes) return null;
  return (
    <div className="ribbons" aria-hidden>
      {shapes.list.map((s, i) => (
        <svg key={s.key} width={shapes.w} height={shapes.h} className={cn(active && (active === s.key ? "is-on" : "is-off"))} style={{ animationDelay: `${delay + i * 220}ms` }}>
          <path d={s.d} />
        </svg>
      ))}
    </div>
  );
}
