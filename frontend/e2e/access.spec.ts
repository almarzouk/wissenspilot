import { expect, test } from "@playwright/test";
import { origin, stateFile } from "./helpers";

test("Ohne Anmeldung führt der geschützte Bereich zum Login", async ({ page }) => {
  await page.goto("/benutzer");
  await expect(page).toHaveURL(/\/login\?weiter=%2Fbenutzer/);
  const res = await page.request.get("/api/v1/documents");
  expect(res.status()).toBe(401);
});

test.describe("Mitarbeiterin ohne Verwaltungsrechte", () => {
  test.use({ storageState: stateFile("vertrieb") });

  test("sieht keine Verwaltung und bekommt 403 von der API @mobile", async ({ page }) => {
    await page.goto("/uebersicht");
    await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Benutzer" })).toHaveCount(0);

    await page.goto("/benutzer");
    await expect(page.getByText("Kein Zugriff")).toBeVisible();

    for (const path of ["/api/v1/users", "/api/v1/audit", "/api/v1/usage/summary", "/api/v1/eval-runs"]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(403);
      expect((await res.json()).code).toBe("forbidden");
    }
  });

  test("kann vertrauliche Dokumente weder finden noch herunterladen", async ({ page, browser }) => {
    const hr = await browser.newContext({ storageState: stateFile("personal") });
    const hits = await (await hr.request.get("/api/v1/search?q=Sabbatical")).json();
    const doc = hits.find((h: { title: string }) => /Sabbatical/.test(h.title));
    expect(doc, "HR sieht das Sabbatical-Dokument").toBeTruthy();
    await hr.close();

    const mine = await (await page.request.get("/api/v1/search?q=Sabbatical")).json();
    expect(mine.some((h: { title: string }) => /Sabbatical/.test(h.title))).toBe(false);
    const file = await page.request.get(`/api/v1/documents/${doc.document_id}/file`);
    expect(file.status()).toBe(404);
  });
});

test.describe("Demo-Konten", () => {
  test.use({ storageState: stateFile("admin") });

  test("sind schreibgeschützt", async ({ page }) => {
    const res = await page.request.post("/api/v1/groups", { data: { name: "Neue Gruppe" }, headers: { origin: origin() } });
    expect(res.status()).toBe(403);
    expect((await res.json()).code).toBe("demo_read_only");
  });
});

test.describe("Mandantentrennung", () => {
  test.use({ storageState: stateFile("kessling") });

  test("Kessling sieht keine Brakmann-Dokumente", async ({ page }) => {
    const res = await page.request.get("/api/v1/search?q=Garantie Neumaschinen");
    expect(await res.json()).toEqual([]);
  });
});
