import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cacheCdn } from "../cdn";
import { newProject, expectFinances, type Finances } from "../projects";
import { test, expect, dbQuery, type Session, type Tenant } from "../tenants";

async function state(session: Session, tenant: Tenant, project: number) {
  const r = await session.api("/api/projects/assets/custom.php", { instances_id: tenant.instanceId, projects_id: project });
  expect(r.json, r.body).toMatchObject({ result: true });
  return r.json.response;
}
async function change(session: Session, tenant: Tenant, project: number, action: string, payload: object, csrf?: string) {
  return session.api("/api/projects/assets/custom.php", { instances_id: tenant.instanceId, projects_id: project,
    action, payload: JSON.stringify(payload), csrf: csrf ?? (await state(session, tenant, project)).csrf, request_id: randomUUID() });
}
const zero: Finances = { subTotal: 0, discounts: 0, total: 0, grandTotal: 0, value: 0, mass: 0, received: 0, sales: 0, subHire: 0, staff: 0 };

test("custom material persists, changes quantities and prices without touching inventory", async ({ asA, tenants: { a, b } }) => {
  const project = await newProject(asA, a, a.users.full.id, { start: "2034-02-01 09:00:00", end: "2034-02-03 18:00:00" });
  const inventory = () => dbQuery("SELECT * FROM assets ORDER BY assets_id");
  const before = inventory();
  await expectFinances(asA, a, project, zero);
  expect((await change(asA, a, project, "save", { name: "Zubehörkiste", quantity: "2", unit: "Stück", description: "Individuell zusammengestelltes Zubehör", unitPrice: "0.00", category: a.categoryId, group: a.assetGroupId, note: "INTERN-NICHT-DRUCKEN" })).json).toMatchObject({ result: true });
  let item = (await state(asA, a, project)).data.items[0];
  expect(item).toMatchObject({ name: "Zubehörkiste", quantity: "2.000", unitPrice: "0", category: a.categoryId, group: a.assetGroupId });
  expect((await change(asA, a, project, "save", { ...item, quantity: "3", unitPrice: "12.34", discount: "10" })).json).toMatchObject({ result: true });
  await expectFinances(asA, a, project, { ...zero, subTotal: 3702, discounts: 369, total: 3333, grandTotal: 3333 });
  item = (await state(asA, a, project)).data.items[0];
  expect((await change(asA, a, project, "check", { id: item.id, revision: item.revision, checked: "2" })).json).toMatchObject({ result: true });
  expect((await change(asA, a, project, "save", { ...item, name: "stale", unitPrice: "12.34" })).json).toMatchObject({ result: false, error: { code: "CONFLICT" } });
  expect((await change(asA, a, project, "save", { name: "Fremde Kategorie", quantity: "1", category: b.categoryId })).json.result).toBe(false);
  expect((await change(asA, a, project, "save", { name: "Ungültig", quantity: "-1" })).json.result).toBe(false);
  expect((await change(asA, a, project, "save", { name: "CSRF", quantity: "1" }, "invalid")).json.result).toBe(false);
  expect(dbQuery("SELECT * FROM assetsAssignments WHERE projects_id=?", [project])).toHaveLength(0);
  expect(inventory()).toEqual(before);
  item = (await state(asA, a, project)).data.items[0];
  expect((await change(asA, a, project, "delete", { id: item.id, revision: item.revision })).json.result).toBe(true);
  expect((await state(asA, a, project)).data.items).toHaveLength(0);
  await expectFinances(asA, a, project, zero);
});

test("custom materials enforce project ownership and existing permissions", async ({ asA, asLimitedA, tenants: { a, b } }) => {
  const forbidden = await asA.api("/api/projects/assets/custom.php", { instances_id: a.instanceId, projects_id: b.projectId });
  expect(forbidden.json.result).toBe(false);
  const limited = await asLimitedA.api("/api/projects/assets/custom.php", { instances_id: a.instanceId, projects_id: a.projectId, action: "save", payload: JSON.stringify({ name: "Unauthorised", quantity: "1" }) });
  expect(limited.json.result).toBe(false);
});

test("custom material dialog and all project documents include free quantities and customer descriptions", async ({ page, asA, tenants: { a } }, info) => {
  const project = await newProject(asA, a, a.users.full.id, { start: "2034-03-01 09:00:00", end: "2034-03-03 18:00:00" });
  await page.context().addCookies((await asA.request.storageState()).cookies);
  await cacheCdn(page.context());
  await page.goto("/project/?id=" + project);
  await page.getByRole("button", { name: "+ Individuelles Material hinzufügen", exact: true }).click();
  const modal = page.locator("#custom-material-modal");
  await modal.getByLabel("Bezeichnung", { exact: true }).fill("Zubehörkiste");
  await modal.getByLabel("Menge", { exact: true }).fill("2");
  await modal.getByLabel("Beschreibung", { exact: true }).fill("Individuell zusammengestelltes Zubehör");
  await modal.getByLabel("Interne Notiz", { exact: true }).fill("INTERN-NICHT-DRUCKEN");
  await modal.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(modal).toBeHidden();
  await page.reload();
  await page.locator('a[href="#assets-view"]').click();
  await expect(page.locator("#custom-material-list")).toContainText("Zubehörkiste");
  await expect(page.locator("#custom-material-list")).toContainText("2");
  for (const type of ["invoice", "quote", "deliveryNote", "returnNote"]) {
    const download = page.waitForEvent("download");
    await page.goto("/project/projectInvoice.php?" + new URLSearchParams({ id: String(project), type, draft: "1", assets: "1", prices: "1", finance: "1", checkboxes: "1", invoiceTaxCase: "standard" }));
    const file = await download;
    const path = info.outputPath(type + ".pdf");
    await file.saveAs(path);
    const text = execFileSync("pdftotext", ["-layout", path, "-"], { encoding: "utf8" }).replace(/\u200b/g, "");
    expect(text, type).toContain("Zubehörkiste");
    expect(text, type).toContain("Individuell zusammengestelltes Zubehör");
    expect(text, type).toContain("2");
    expect(text, type).not.toContain("INTERN-NICHT-DRUCKEN");
    expect(text, type).not.toContain("Individuelles Material");
  }
});


test("custom materials preserve global categories and reject foreign private categories in shared groups", async ({ asA, tenants: { a, b } }) => {
  const project = await newProject(asA, a, a.users.full.id, { start: "2034-04-01 09:00:00", end: "2034-04-03 18:00:00" });
  const global = dbQuery<{ id: number }>("SELECT c.assetCategories_id id FROM assetCategories c JOIN assetCategoriesGroups g USING(assetCategoriesGroups_id) WHERE c.instances_id IS NULL AND g.instances_id IS NULL AND c.assetCategories_deleted=0 AND g.assetCategoriesGroups_deleted=0 LIMIT 1")[0];
  expect(global).toBeTruthy();
  expect((await state(asA, a, project)).data.categories.some((c: any) => Number(c.id) === global.id)).toBe(true);
  expect((await change(asA, a, project, "save", { name: "Global", quantity: "1", category: global.id })).json.result).toBe(true);
  const [original] = dbQuery<{ groupId: number }>("SELECT assetCategoriesGroups_id groupId FROM assetCategories WHERE assetCategories_id=?", [b.categoryId]);
  const [group] = dbQuery<{ groupId: number }>("SELECT assetCategoriesGroups_id groupId FROM assetCategories WHERE assetCategories_id=?", [global.id]);
  try {
    dbQuery("UPDATE assetCategories SET assetCategoriesGroups_id=? WHERE assetCategories_id=?", [group.groupId, b.categoryId]);
    expect((await state(asA, a, project)).data.categories.some((c: any) => Number(c.id) === b.categoryId)).toBe(false);
    expect((await change(asA, a, project, "save", { name: "Foreign", quantity: "1", category: b.categoryId })).json.result).toBe(false);
  } finally { dbQuery("UPDATE assetCategories SET assetCategoriesGroups_id=? WHERE assetCategories_id=?", [original.groupId, b.categoryId]); }
});

test("custom materials sort, retry once, enforce revisions and stay read-only when archived", async ({ asA, tenants: { a } }) => {
  const project = await newProject(asA, a, a.users.full.id, { start: "2034-05-01 09:00:00", end: "2034-05-03 18:00:00" });
  const initial = await state(asA, a, project);
  const params = { instances_id: a.instanceId, projects_id: project, action: "save", payload: JSON.stringify({ name: "Erste Kiste", quantity: "2" }), csrf: initial.csrf, request_id: randomUUID() };
  expect((await asA.api("/api/projects/assets/custom.php", params)).json.result).toBe(true);
  expect((await asA.api("/api/projects/assets/custom.php", params)).json.result).toBe(true);
  expect((await state(asA, a, project)).data.items).toHaveLength(1);
  expect((await change(asA, a, project, "save", { name: "Zweite Kiste", quantity: "1" })).json.result).toBe(true);
  const items = (await state(asA, a, project)).data.items;
  expect((await change(asA, a, project, "reorder", { items: [...items].reverse().map(({ id, revision }: any) => ({ id, revision })) })).json.result).toBe(true);
  expect((await state(asA, a, project)).data.items.map((x: any) => x.name)).toEqual(["Zweite Kiste", "Erste Kiste"]);
  expect((await change(asA, a, project, "reorder", { items: items.map(({ id, revision }: any) => ({ id, revision })) })).json.result).toBe(false);
  dbQuery("UPDATE projects SET projects_archived=1 WHERE projects_id=?", [project]);
  expect((await change(asA, a, project, "save", { name: "Archived", quantity: "1" })).json.result).toBe(false);
  expect((await state(asA, a, project)).permissions.edit).toBe(false);
});

test("custom material save resumes after session loss without losing fields or duplicating positions", async ({ page, asA, tenants }) => {
  const { a } = tenants;
  const project = await newProject(asA, a, a.users.full.id, { start: "2034-06-01 09:00:00", end: "2034-06-03 18:00:00" });
  await page.context().addCookies((await asA.request.storageState()).cookies);
  await cacheCdn(page.context());
  await page.goto("/project/?id=" + project);
  await page.getByRole("button", { name: "+ Individuelles Material hinzufügen", exact: true }).click();
  const modal = page.locator("#custom-material-modal");
  await modal.getByLabel("Bezeichnung", { exact: true }).fill("Sitzungskiste");
  const cookie = (await page.context().cookies()).find(c => c.name === "PHPSESSID")!;
  dbQuery("UPDATE webSessions SET expires=0 WHERE id=?", [cookie.value]);
  await modal.getByRole("button", { name: "Speichern", exact: true }).click();
  const form = page.locator("#adamrms-reauth form");
  await expect(form).toBeVisible();
  await form.locator('[name=username]').fill(a.users.full.email);
  await form.locator('[name=password]').fill(tenants.password);
  await form.getByRole("button", { name: "Anmelden und fortsetzen" }).click();
  await expect(page.locator("#custom-material-list")).toContainText("Sitzungskiste");
  expect(dbQuery("SELECT * FROM projectMaterials WHERE projects_id=? AND projectMaterials_deleted=0", [project])).toHaveLength(1);
  await asA.request.post("/api/login/login.php", { form: { formInput: a.users.full.email, password: tenants.password } });
});
