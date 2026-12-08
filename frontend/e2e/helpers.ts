import { expect, type Page } from "@playwright/test";

export const ROLES = ["admin", "redaktion", "support", "personal", "vertrieb", "kessling"] as const;
export type Role = (typeof ROLES)[number];
export const stateFile = (role: Role) => `e2e/.auth/${role}.json`;

/** Passwort der beschreibbaren Seed-Konten (SEED_PASSWORD der API). Ohne Wert werden Schreibtests übersprungen. */
export const PASSWORD = process.env.E2E_PASSWORD ?? "";
export const privateEmail = (key: Exclude<Role, "kessling">) => `${key}@brakmann.example`;

export function origin() {
  return new URL(process.env.BASE_URL ?? "http://localhost:3890").origin;
}

/** Anmeldung über das Formular, so wie eine Person es tut. */
export async function uiLogin(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill(PASSWORD);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page).toHaveURL(/\/assistent/);
}

/** Stellt eine Frage im Assistenten und wartet, bis die Antwort fertig ist. */
export async function ask(page: Page, question: string) {
  await page.goto("/assistent");
  await page.getByLabel("Frage stellen").fill(question);
  await page.getByRole("button", { name: "Senden" }).click();
  // fertig, sobald die Bewertungsknöpfe der gespeicherten Antwort erscheinen
  await expect(page.getByRole("button", { name: "Hilfreich" }).last()).toBeVisible({ timeout: 45_000 });
}
