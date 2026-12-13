import { cacheCdn } from "../cdn";
import { login } from "../fixtures";
import { newAsset, newProject } from "../projects";
import { BASE_URL } from "../env";
import { dbQuery, expect, newSession, test } from "../tenants";

const dates = { start: "2035-10-01 09:00:00", end: "2035-10-03 18:00:00" };

test("company switch retains the project and uses the same inventory controls", async ({ page, asA, tenants: { a, b, sharedUser, password } }) => {
  const project = await newProject(asA, a, a.users.full.id, dates);
  await cacheCdn(page.context());
  await login(page, sharedUser.email, password);
  await page.request.post("/api/projects/data.php", { form: { instances_id: String(a.instanceId), id: String(project) } });
  await page.goto(`/assets.php?project=${project}&project_referer=${project}&category[]=${a.categoryId}`);
  await expect(page.locator('select[name="instance_id"]')).toHaveValue(String(a.instanceId));
  await page.locator('select[name="instance_id"]').selectOption(String(b.instanceId), { force: true });
  await page.waitForURL(url => url.searchParams.get("instance_id") === String(b.instanceId));
  await expect(page.locator('select[name="project"]')).toHaveValue(String(project));
  await expect(page.locator('select[name="category[]"] option')).toHaveCount(0);
  await expect(page.locator('select[name="sort"]')).toBeAttached();
  await expect(page.locator(`a[href*="asset.php?id=${b.assetTypeId}"]`).first()).toHaveAttribute("href", new RegExp(`instance=${b.instanceId}`));
  await expect(page.locator(`.addToBasketAssetButton[data-assetid="${a.spareAssetId}"]`)).toHaveCount(0);
  await page.locator(`[data-target="#assetDetailsModal${b.assetTypeId}"]`).click();
  await expect(page.locator(`#assetDetailsModal${b.assetTypeId} .assetQuantity`)).toBeVisible();
  await page.locator(`#assetDetailsModal${b.assetTypeId} .assetQuantity`).fill("1");
  const [added] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/api/projects/assets/assign.php")),
    page.locator(`#assetDetailsModal${b.assetTypeId} .addToBasketAssetTypeButton`).click(),
  ]);
  expect(added.ok()).toBe(true);
  expect(dbQuery("SELECT d.instances_id owner, COUNT(*) n FROM assetsAssignments x JOIN assets d ON d.assets_id=x.assets_id WHERE x.projects_id=? AND x.assetsAssignments_deleted=0 GROUP BY d.instances_id", [project])).toEqual([{ owner: b.instanceId, n: 1 }]);
});

test("category, manufacturer and group lookups follow the inventory owner and deny non-members", async ({ playwright, asA, tenants: { a, b, sharedUser, password } }) => {
  const context = await playwright.request.newContext({ baseURL: BASE_URL });
  const shared = await newSession(context, sharedUser.email, password);
  try {
    for (const [endpoint, field, id] of [
      ["categories", "assetCategories_id", b.categoryId],
      ["manufacturer", "manufacturers_id", b.manufacturerId],
      ["groups", "assetGroups_id", b.assetGroupId],
    ] as const) {
      const response = await shared.api(`/api/${endpoint}/search.php`, { instances_id: a.instanceId, instance_id: b.instanceId, term: "" });
      expect(response.json?.result).toBe(true);
      expect(response.json.response.some((row: any) => Number(row[field]) === id)).toBe(true);
      expect(response.body).not.toContain(a.marker);
      expect((await asA.api(`/api/${endpoint}/search.php`, { instances_id: a.instanceId, instance_id: b.instanceId, term: "" })).json?.result).toBe(false);
    }
  } finally { await context.dispose(); }
});

test("bulk assignment adds only the selected quantity and owner, preserving existing bookings", async ({ playwright, asA, tenants: { a, b, sharedUser, password } }) => {
  const context = await playwright.request.newContext({ baseURL: BASE_URL });
  const shared = await newSession(context, sharedUser.email, password);
  try {
    const project = await newProject(shared, a, sharedUser.id, dates);
    const own = await newAsset(asA, a);
    await shared.api("/api/projects/assets/assign.php", { instances_id: a.instanceId, projects_id: project, assets_id: own });
    await newAsset(shared, b);
    await newAsset(shared, b);
    const response = await shared.api("/api/projects/assets/assign.php", {
      instances_id: a.instanceId, projects_id: project, inventory_instance_id: b.instanceId, assetTypes_id: b.assetTypeId, quantity: 1,
    });
    expect(response.json).toMatchObject({ result: true });
    expect(response.json.response.assigned).toHaveLength(1);
    expect(dbQuery("SELECT d.instances_id owner, COUNT(*) n FROM assetsAssignments x JOIN assets d ON d.assets_id=x.assets_id WHERE x.projects_id=? AND x.assetsAssignments_deleted=0 GROUP BY d.instances_id ORDER BY d.instances_id", [project])).toEqual([
      { owner: a.instanceId, n: 1 }, { owner: b.instanceId, n: 1 },
    ].sort((x, y) => x.owner - y.owner));
    const projectPage = await shared.page(`/project/?id=${project}`);
    expect(projectPage.body).toContain(`data-material-owner="${b.instanceId}"`);
    const before = dbQuery("SELECT assetsAssignments_id FROM assetsAssignments WHERE projects_id=?", [project]);
    expect((await shared.api("/api/projects/assets/assign.php", { instances_id: a.instanceId, projects_id: project, inventory_instance_id: b.instanceId, assetTypes_id: b.assetTypeId, quantity: 0 })).json?.result).toBe(false);
    expect(dbQuery("SELECT assetsAssignments_id FROM assetsAssignments WHERE projects_id=?", [project])).toEqual(before);
  } finally { await context.dispose(); }
});

test("a shared type bulk add never draws from another business", async ({ playwright, tenants: { a, b, sharedUser, password } }) => {
  const context = await playwright.request.newContext({ baseURL: BASE_URL });
  const shared = await newSession(context, sharedUser.email, password);
  let foreign: number | undefined;
  try {
    // Shared catalogue types can have physical inventory in several businesses.
    dbQuery("UPDATE assetTypes SET instances_id=NULL WHERE assetTypes_id=?", [b.assetTypeId]);
    foreign = await newAsset(shared, { ...a, assetTypeId: b.assetTypeId });
    const project = await newProject(shared, a, sharedUser.id, dates);
    expect((await shared.api("/api/projects/assets/assign.php", {
      instances_id: a.instanceId, projects_id: project, inventory_instance_id: b.instanceId, assetTypes_id: b.assetTypeId,
    })).json?.result).toBe(true);
    expect(dbQuery("SELECT DISTINCT d.instances_id owner FROM assetsAssignments x JOIN assets d ON d.assets_id=x.assets_id WHERE x.projects_id=? AND x.assetsAssignments_deleted=0", [project])).toEqual([{ owner: b.instanceId }]);
    expect(dbQuery("SELECT COUNT(*) n FROM assetsAssignments WHERE projects_id=? AND assets_id=?", [project, foreign])).toEqual([{ n: 0 }]);
  } finally {
    if (foreign) dbQuery("UPDATE assets SET assets_deleted=1 WHERE assets_id=?", [foreign]);
    dbQuery("UPDATE assetTypes SET instances_id=? WHERE assetTypes_id=?", [b.instanceId, b.assetTypeId]);
    await context.dispose();
  }
});

test("assignment permission is required in both the project and the inventory owner", async ({ playwright, tenants: { a, b, sharedUser, password } }) => {
  const context = await playwright.request.newContext({ baseURL: BASE_URL });
  const shared = await newSession(context, sharedUser.email, password);
  const project = await newProject(shared, a, sharedUser.id, dates);
  const membership = dbQuery<{ id: number; positionId: number }>("SELECT u.userInstances_id id,u.instancePositions_id positionId FROM userInstances u JOIN instancePositions p USING(instancePositions_id) WHERE u.users_userid=? AND p.instances_id=?", [sharedUser.id, b.instanceId])[0];
  try {
    dbQuery("UPDATE userInstances SET instancePositions_id=? WHERE userInstances_id=?", [b.positions.limited, membership.id]);
    expect((await shared.api("/api/projects/assets/assign.php", { instances_id: a.instanceId, projects_id: project, inventory_instance_id: b.instanceId, assets_id: b.spareAssetId })).json?.result).toBe(false);
    // Switching the project context cannot lend A's rights to a project in B either.
    expect((await shared.api("/api/projects/assets/assign.php", { instances_id: a.instanceId, projects_id: b.projectId, inventory_instance_id: a.instanceId, assets_id: a.spareAssetId })).json?.result).toBe(false);
    expect(dbQuery("SELECT COUNT(*) n FROM assetsAssignments WHERE projects_id=?", [project])).toEqual([{ n: 0 }]);
  } finally {
    dbQuery("UPDATE userInstances SET instancePositions_id=? WHERE userInstances_id=?", [membership.positionId, membership.id]);
    await context.dispose();
  }
});
