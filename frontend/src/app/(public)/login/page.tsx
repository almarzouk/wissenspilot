"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { DemoRows } from "@/components/app/demo-rows";
import { errorMessage, Field, SubmitButton } from "@/components/app/form";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { homeFor, meQueryKey, type Me } from "@/lib/session";

/** Zeilen einer geschwärzten Akte: Breiten der Balken in Prozent. Lesbar sind nur die Demo-Zugänge. */
const ABOVE = [[22, 38, 17], [46, 12, 30], [31, 8, 24, 20]];
const BELOW = [[18, 27, 40], [52, 33], [12, 36, 21, 14], [40, 9]];

function Blackout({ lines }: { lines: number[][] }) {
  return (
    <div aria-hidden className="space-y-3">
      {lines.map((l, i) => (
        <div key={i} className="flex gap-1.5">
          {l.map((w, j) => (
            <i key={j} className="bar h-[1.35rem]" style={{ width: `${w}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

const line = "h-14 w-full border-b-2 border-foreground bg-transparent text-[22px] tracking-[-0.02em] outline-none focus:border-b-[5px] focus:bg-mark-pale focus:px-3 transition-[padding] duration-200";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError(t("Bitte E-Mail und Passwort eingeben."));
      return;
    }
    setError(null);
    setPending(true);
    try {
      const me = await api<Me>("/auth/login", { method: "POST", body: { email: email.trim(), password } });
      qc.setQueryData(meQueryKey, me);
      const next = params.get("weiter");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : homeFor(me));
    } catch (err) {
      setError(errorMessage(err));
      setPending(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-[1440px] gap-x-24 gap-y-14 px-5 pt-4 pb-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:px-14 lg:pt-8">
      <section>
        <h1 className="display text-[clamp(3rem,1.6rem+4vw,5.25rem)]">{t("Anmelden")}</h1>
        <p className="mt-4 max-w-sm text-[17px] leading-relaxed">{t("Für Mitarbeitende der Brakmann Maschinenbau GmbH. Was Sie danach lesen, hängt von Ihren Gruppen ab.")}</p>
        <form onSubmit={submit} className="mt-10 space-y-7" noValidate>
          <Field label={t("E-Mail")} htmlFor="email">
            <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className={line} />
          </Field>
          <Field label={t("Passwort")} htmlFor="password">
            <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className={line} />
          </Field>
          {error && (
            <p role="alert" className="text-[16px] text-destructive">
              <span className="wavy">{error}</span>
            </p>
          )}
          <SubmitButton pending={pending} size="lg" className="h-14 w-full text-[18px]">
            {t("Anmelden")}
          </SubmitButton>
        </form>
        <p className="mt-6 text-[14px] text-muted-foreground">{t("Anmeldeversuche sind pro Minute begrenzt.")}</p>
      </section>

      <section className="lg:pt-2">
        <Blackout lines={ABOVE} />
        <h2 className="mt-7 text-[clamp(1.5rem,1.2rem+0.9vw,2rem)] font-semibold tracking-[-0.035em]">
          {t("Ohne Passwort hineinsehen")}
        </h2>
        <p className="mt-1.5 max-w-xl text-[16px] leading-relaxed">{t("Ein Klick öffnet ein Demo-Konto. Fragen und Bewertungen sind erlaubt, Inhalte und Einstellungen bleiben schreibgeschützt.")}</p>
        <DemoRows marked data-testid="demo-roles" className="mt-4 border-t-2 border-foreground" />
        <div className="mt-6">
          <Blackout lines={BELOW} />
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
