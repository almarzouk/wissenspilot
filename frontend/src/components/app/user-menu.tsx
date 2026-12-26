"use client";

import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n";
import { ROLE_LABEL } from "@/lib/labels";
import { fullName, useLogout, useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

export function UserMenu({ profileHref, compact }: { profileHref: string; compact?: boolean }) {
  const me = useSession();
  const logout = useLogout();
  const { t, locale, setLocale } = useI18n();
  const name = fullName(me);
  const initials = `${me.user.first_name[0] ?? ""}${me.user.last_name[0] ?? ""}`.toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn("group flex min-h-11 items-center gap-3 text-left", !compact && "w-full")}
          aria-label={compact ? `Benutzermenü ${name}` : undefined}
        >
          <span className="grid size-10 shrink-0 place-items-center bg-foreground text-[15px] font-semibold text-white group-hover:bg-mark group-hover:text-foreground" aria-hidden>
            {initials}
          </span>
          {!compact && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[15px] font-medium">{name}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{t(ROLE_LABEL[me.user.role] ?? me.user.role)}</span>
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} className="w-72">
        <DropdownMenuLabel>
          <span className="block truncate text-base">{name}</span>
          <span className="block truncate font-normal text-muted-foreground">{me.user.email}</span>
          <span className="block truncate font-normal text-muted-foreground">{me.tenant.name}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={profileHref}>{t("Mein Profil")}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setLocale(locale === "de" ? "en" : "de")}>
          <span lang={locale === "de" ? "en" : "de"}>{locale === "de" ? "Switch to English" : "Auf Deutsch umstellen"}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout()}>{t("Abmelden")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
