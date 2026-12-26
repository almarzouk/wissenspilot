"use client";

import Link from "next/link";
import { DemoRows } from "@/components/app/demo-rows";
import { Marked } from "@/components/app/rich";
import { AnswerStage } from "@/components/landing/answer-stage";
import { GatePlay, RedactionPlay, SampleArchive } from "@/components/landing/play";
import { useI18n } from "@/lib/i18n";

export default function Landing() {
  const { t } = useI18n();
  return (
    <>
      <section className="mx-auto grid max-w-[1440px] gap-x-20 gap-y-10 px-5 pt-6 pb-9 lg:grid-cols-[minmax(0,1fr)_430px] lg:px-14 lg:pt-2">
        <div>
          <h1 className="display text-[clamp(3.25rem,1.2rem+7vw,7.25rem)] leading-[0.94]">
            <Marked text={t("Jede Antwort zeigt, [[wo es steht.]]")} />
          </h1>
          <p className="mt-6 max-w-2xl text-[clamp(1.125rem,1rem+0.4vw,1.375rem)] leading-normal tracking-[-0.015em]">
            {t("WissensPilot beantwortet Fragen aus den Dokumenten Ihres Unternehmens. Jeder Satz nennt seine Stelle, und niemand bekommt Antworten aus Unterlagen, die er nicht lesen darf.")}
          </p>
        </div>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{t("Demo öffnen, ein Klick genügt")}</h2>
          <DemoRows className="mt-2 border-t-2 border-foreground" />
        </div>
      </section>
      <AnswerStage />
      <SampleArchive />
      <div className="mx-auto mt-20 grid max-w-[1440px] gap-x-24 gap-y-20 border-foreground px-5 lg:mt-28 lg:grid-cols-2 lg:px-14">
        <RedactionPlay />
        <GatePlay />
      </div>
      <section className="mx-auto grid max-w-[1440px] gap-x-24 gap-y-8 px-5 pt-24 pb-20 lg:grid-cols-2 lg:px-14 lg:pt-32 lg:pb-28">
        <h2 className="display text-[clamp(2.25rem,1.3rem+3.4vw,4.25rem)]">
          <Marked animate={false} text={t("In der Demo liegen [[122 Dokumente]] in 8 Sammlungen.")} />
        </h2>
        <div className="space-y-7 lg:pt-2">
          <p className="text-[18px] leading-relaxed">
            {t("Zwei erfundene Unternehmen, 119 erfundene Mitarbeitende, alles jede Nacht neu. Auf der Website des Maschinenbauers beantwortet ein Chat Fragen aus den öffentlichen Dokumenten und übergibt an Menschen, wenn er nicht weiterweiß.")}
          </p>
          <Link href="/widget-demo" className="group inline-block text-[22px] font-medium tracking-[-0.03em]">
            <span className="swipe underline decoration-2 underline-offset-[6px]">{t("Website-Chat testen")}</span>
          </Link>
        </div>
      </section>
    </>
  );
}
