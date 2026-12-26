import { Fragment } from "react";

/** Setzt [[so eingeklammerte]] Stellen eines Satzes mit dem Textmarker. */
export function Marked({ text, animate = true }: { text: string; animate?: boolean }) {
  return (
    <>
      {text.split(/\[\[(.+?)\]\]/g).map((part, i) =>
        i % 2 ? (
          <span key={`${i}-${part}`} className={`hl hl-big whitespace-nowrap${animate ? " hl-draw [--h:74%]" : ""}`}>
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}
