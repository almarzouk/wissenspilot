"use client";

import { DEMO_ROLES, useDemoLogin } from "@/lib/demo";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Ein Klick, und die Demo ist offen: jede Rolle als Zeile, die der Marker anstreicht. */
export function DemoRows({ marked, className, "data-testid": testId }: { marked?: boolean; className?: string; "data-testid"?: string }) {
  const demo = useDemoLogin();
  const { t } = useI18n();
  return (
    <div className={className}>
      <ul data-testid={testId} className={"divide-y"}>
        {DEMO_ROLES.map((r) => (
          <li key={r.role}>
            <button
              type="button"
              onClick={() => demo.demoLogin(r.role)}
              disabled={!!demo.busy}
              className="group grid w-full grid-cols-[1fr_auto] items-baseline gap-x-4 py-2 text-left disabled:cursor-wait"
            >
              <span className={cn("-ml-[0.2em] justify-self-start px-[0.2em] whitespace-nowrap text-[22px] leading-8 font-medium tracking-[-0.03em]", marked ? "hl group-hover:underline group-hover:decoration-2 group-hover:underline-offset-4" : "swipe")}>
                {t(r.label)}
              </span>
              <span className="justify-self-end text-right text-[14px] max-sm:hidden">{demo.busy === r.role ? t("Wird geöffnet …") : t(r.text)}</span>
              <span className="col-span-2 text-[14px] text-muted-foreground">{r.who}</span>
            </button>
          </li>
        ))}
      </ul>
      {demo.error && (
        <p role="alert" className="mt-3 text-[15px] text-destructive">
          {demo.error}
        </p>
      )}
    </div>
  );
}
