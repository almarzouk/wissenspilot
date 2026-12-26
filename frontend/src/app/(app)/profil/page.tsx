"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActionDialog, Field, SubmitButton, useAction } from "@/components/app/form";
import { KeyValues, PageHeader, Panel } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, fileUrl } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { ROLE_LABEL } from "@/lib/labels";
import { fullName, meQueryKey, useSession } from "@/lib/session";

export default function Profile() {
  const me = useSession();
  const qc = useQueryClient();
  const { locale, setLocale } = useI18n();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const pw = useAction(() => api("/auth/me/password", { method: "POST", body: { current_password: cur, new_password: next } }), {
    success: "Passwort geändert.",
    onSuccess: () => {
      setCur("");
      setNext("");
    },
  });
  const lang = useAction((l: "de" | "en") => api("/auth/me", { method: "PATCH", body: { locale: l } }), {
    invalidate: [meQueryKey],
  });
  const wipe = useAction(() => api("/me/conversations", { method: "DELETE" }), {
    success: "Alle Unterhaltungen wurden gelöscht.",
    onSuccess: () => qc.invalidateQueries({ queryKey: ["conversations"] }),
  });
  return (
    <>
      <PageHeader title="Mein Profil" description="Konto, Sprache und Ihre Daten nach DSGVO." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Konto">
          <KeyValues
            items={[
              ["Name", fullName(me)],
              ["E-Mail", me.user.email],
              ["Rolle", ROLE_LABEL[me.user.role]],
              ["Abteilung", me.user.department],
              ["Funktion", me.user.job_title],
              ["Mandant", me.tenant.name],
              ["Gruppen", me.groups.map((g) => g.name).join(", ")],
              ["Antwortmodus", me.llm_mode === "stub" ? "Zitierende Demo-Antworten (ohne externes Modell)" : "Sprachmodell mit Quellenbindung"],
            ]}
          />
        </Panel>
        <Panel title="Sprache" description="Die Oberfläche gibt es auf Deutsch und Englisch.">
          <div className="flex gap-2">
            {(["de", "en"] as const).map((l) => (
              <Button
                key={l}
                variant={locale === l ? "default" : "outline"}
                onClick={() => {
                  setLocale(l);
                  if (!me.user.is_demo) lang.mutate(l);
                }}
              >
                {l === "de" ? "Deutsch" : "English"}
              </Button>
            ))}
          </div>
        </Panel>
        <Panel title="Passwort ändern" description={me.user.is_demo ? "Bei Demo-Konten nicht möglich." : "Mindestens 12 Zeichen."}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              pw.mutate();
            }}
          >
            <Field label="Aktuelles Passwort" htmlFor="pw-cur">
              <Input id="pw-cur" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
            </Field>
            <Field label="Neues Passwort" htmlFor="pw-new">
              <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            <SubmitButton pending={pw.isPending} disabled={!cur || next.length < 12}>
              <KeyRound /> Passwort ändern
            </SubmitButton>
          </form>
        </Panel>
        <Panel title="Meine Daten (DSGVO)" description="Auskunft nach Art. 15 und Löschung nach Art. 17 DSGVO.">
          <div className="space-y-4 text-sm">
            <p>Der Export enthält Ihr Profil, alle Unterhaltungen mit Quellen und Ihre Bewertungen als JSON.</p>
            <Button asChild variant="outline">
              <a href={fileUrl("/me/export")}>
                <Download /> Daten exportieren
              </a>
            </Button>
            <p className="pt-2">
              Unterhaltungen werden automatisch nach der eingestellten Frist gelöscht. Sie können sie auch sofort löschen.
            </p>
            <ActionDialog
              trigger={
                <Button variant="destructive">
                  <Trash2 /> Alle Unterhaltungen löschen
                </Button>
              }
              title="Alle Unterhaltungen löschen?"
              description="Ihre Fragen und Antworten werden endgültig gelöscht. Anonyme Statistiken bleiben erhalten."
              confirmLabel="Endgültig löschen"
              destructive
              pending={wipe.isPending}
              onConfirm={() => wipe.mutateAsync()}
            />
            <p className="text-[14px] text-muted-foreground">Stand: {fmtDateTime(new Date())}</p>
          </div>
        </Panel>
      </div>
    </>
  );
}
