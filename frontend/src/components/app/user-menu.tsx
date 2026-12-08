"use client";

import { Languages, LogOut, UserRound } from "lucide-react";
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

export function UserMenu({ profileHref }: { profileHref: string }) {
  const me = useSession();
  const logout = useLogout();
  const { t, locale, setLocale } = useI18n();
  const name = fullName(me);
  const initials =
    `${me.user.first_name[0] ?? ""}${me.user.last_name[0] ?? ""}`.toUpperCase();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2 rounded-xl px-1.5 py-1 text-left hover:bg-accent"
          aria-label={`Benutzermenü ${name}`}
        >
          <span className="grid size-8 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
            {initials}
          </span>
          <span className="hidden leading-tight lg:block">
            <span className="block max-w-44 truncate text-sm font-medium">
              {name}
            </span>
            <span className="block max-w-44 truncate text-xs text-muted-foreground">
              {ROLE_LABEL[me.user.role] ?? me.user.role}
            </span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <span className="block truncate">{name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {me.user.email}
          </span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {me.tenant.name}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={profileHref}>
            <UserRound /> {t("Mein Profil")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setLocale(locale === "de" ? "en" : "de")}
        >
          <Languages /> {t("Sprache")}:{" "}
          {locale === "de" ? "Deutsch → English" : "English → Deutsch"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => logout()}>
          <LogOut /> {t("Abmelden")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

