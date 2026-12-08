import { expect, test } from "@playwright/test";
import { ask, PASSWORD, privateEmail, uiLogin } from "./helpers";

/**
 * Hauptablauf: Die Redaktion lädt ein vertrauliches Dokument hoch, der Worker indexiert es,
 * die Personalabteilung bekommt eine Antwort mit Quelle, der Vertrieb bekommt keine.
 */
test.describe.serial("Wissen mit Berechtigungen", () => {
  test.skip(!PASSWORD, "E2E_PASSWORD (SEED_PASSWORD der API) fehlt");

  const stamp = Date.now().toString(36);
  const title = `Fahrradleasing Richtlinie ${stamp}`;
  const body = [
    `# ${title}`,
    "",
    "## Fahrradleasing",
    `Beschäftigte können über das Programm Velo${stamp} ein Dienstfahrrad leasen.`,
    "Der monatliche Zuschuss zum Fahrradleasing beträgt 35 Euro und wird mit der Leasingrate verrechnet.",
    "Die Laufzeit beträgt 36 Monate, danach kann das Fahrrad übernommen werden.",
  ].join("\n");

  test("Redaktion lädt ein vertrauliches Dokument hoch und es wird indexiert", async ({ page }) => {
    await uiLogin(page, privateEmail("redaktion"));
    await page.goto("/dokumente");
    await page.getByRole("button", { name: "Dokument hochladen" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Sammlung").selectOption({ label: "Personal (vertraulich)" });
    await dialog.getByLabel("Titel").fill(title);
    await dialog.getByTestId("upload-input").setInputFiles({ name: `fahrradleasing-${stamp}.md`, mimeType: "text/markdown", buffer: Buffer.from(body) });
    await dialog.getByRole("button", { name: "Hochladen" }).click();
    await expect(page.getByText(/hochgeladen/)).toBeVisible();

    await page.getByRole("link", { name: new RegExp(title) }).first().click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Bereit").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/monatliche Zuschuss zum Fahrradleasing beträgt 35 Euro/)).toBeVisible();
  });

  test("Personalabteilung bekommt eine Antwort mit Quelle", async ({ page }) => {
    await uiLogin(page, privateEmail("personal"));
    await ask(page, `Wie hoch ist der monatliche Zuschuss zum Fahrradleasing?`);
    const answer = page.locator("section[aria-label='Unterhaltung']");
    await expect(answer.getByText(/35 Euro/).first()).toBeVisible();
    await page.getByRole("button", { name: "Quelle 1 anzeigen" }).first().click();
    const preview = page.getByRole("dialog");
    await expect(preview.getByRole("heading", { name: /Fahrradleasing Richtlinie/ })).toBeVisible();
    await expect(preview.locator("mark")).toContainText(/Zuschuss|Fahrrad/);
  });

  test("Vertrieb bekommt zur gleichen Frage keine Antwort", async ({ page }) => {
    await uiLogin(page, privateEmail("vertrieb"));
    await ask(page, `Wie hoch ist der monatliche Zuschuss zum Fahrradleasing?`);
    await expect(page.getByText("Keine Antwort in freigegebenen Quellen").last()).toBeVisible();
    await expect(page.locator("section[aria-label='Unterhaltung']").getByText(/35 Euro/)).toHaveCount(0);
  });
});
