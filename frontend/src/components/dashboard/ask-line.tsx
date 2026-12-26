"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Große Schreibzeile, die direkt in den Assistenten führt */
export function AskLine({ suggestions, className }: { suggestions: string[]; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className={className}>
      <form
        className="flex max-w-4xl items-stretch"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim().length > 1) router.push(`/assistent?frage=${encodeURIComponent(text.trim())}`);
          else field.current?.focus();
        }}
      >
        <label htmlFor={id} className="sr-only">
          {t("Frage an das Archiv")}
        </label>
        <input
          id={id}
          ref={field}
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Was möchten Sie wissen?")}
          className="field h-15 min-w-0 flex-1 px-3 text-[clamp(1.0625rem,0.95rem+0.65vw,1.5rem)] sm:px-4 tracking-[-0.02em] placeholder:text-muted-foreground"
        />
        <Button type="submit" size="lg" className="h-15 rounded-l-none max-sm:px-5">
          {t("Fragen")}
        </Button>
      </form>
      {suggestions.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[16px]">
          {suggestions.map((s) => (
            <li key={s}>
              <Link href={`/assistent?frage=${encodeURIComponent(s)}`} className={cn("group inline-block py-0.5")}>
                <span className="swipe underline decoration-[1.5px] underline-offset-4">{s}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
