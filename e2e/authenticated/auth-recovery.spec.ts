import { test, expect, dbQuery, succeeded } from "../tenants";
import { cacheCdn } from "../cdn";

test.setTimeout(90000);
test.afterEach(async ({ asA, tenants }) => {
  // These tests deliberately expire/replace the worker fixture's shared session.
  await asA.request.post('/api/login/login.php', { form: { formInput: tenants.a.users.full.email, password: tenants.password } });
});
async function open(page: any, asA: any, tenants: any) {
  await asA.request.post('/api/login/login.php', { form: { formInput: tenants.a.users.full.email, password: tenants.password } });
  const endpoint = "/api/projects/channelPlanning.php", id = tenants.a.projectId;
  const initial = (await asA.api(endpoint, { projects_id: id }, "GET")).json.response;
  const blank = { scene: "", label: "", connection: "", notes: "" };
  const plan = { revision: initial.plan.revision, inputCount: 1, outputCount: 1, outputLabels: "numeric", inputs: [[blank]], outputs: [[blank]] };
  expect(succeeded(await asA.api(endpoint, { action: "save", projects_id: id, csrf: initial.csrf, plan: JSON.stringify(plan), confirmReduction: "1" }))).toBe(true);
  await page.context().addCookies((await asA.request.storageState()).cookies);
  await cacheCdn(page.context());
  await page.goto("/project/?id=" + id + "#channel-planning-view");
  await expect(page.locator("#channel-save-status")).toHaveText("Gespeichert");
  const state = (await asA.api("/api/login/session.php")).json.response;
  return { state, revision: initial.plan.revision + 1, id };
}
function expire(tokenId: number) {
  dbQuery("UPDATE authTokens SET authTokens_created=DATE_SUB(NOW(), INTERVAL 13 HOUR) WHERE authTokens_id=?", [tokenId]);
}
async function reenter(page: any, tenants: any) {
  const form = page.locator("#adamrms-reauth form");
  await form.locator('[name=username]').fill(tenants.a.users.full.email);
  await form.locator('[name=password]').fill(tenants.password);
  await form.getByRole("button", { name: "Anmelden und fortsetzen" }).click();
  await expect(page.locator("#adamrms-reauth")).toHaveCount(0);
}

test("expired channel autosave retains edits and reauthenticates in place with exactly one revision", async ({ page, asA, tenants }) => {
  const { state, revision, id } = await open(page, asA, tenants);
  expire(state.tokenId);
  const field = page.getByLabel("CH1, Belegung 1: Signal", { exact: true });
  await field.fill("Keep my unsaved channel");
  await expect(page.locator("#adamrms-reauth")).toBeVisible();
  await expect(field).toHaveValue("Keep my unsaved channel");
  await expect(page.locator("#channel-save-status")).not.toHaveText("Gespeichert");
  await expect(page.locator("#channel-export")).toBeDisabled();
  await reenter(page, tenants);
  await expect(page.locator("#channel-save-status")).toHaveText("Gespeichert");
  expect(dbQuery<any>("SELECT projectChannelPlans_revision AS revision FROM projectChannelPlans WHERE projects_id=?", [id])[0].revision).toBe(revision + 1);
  await page.reload();
  await expect(field).toHaveValue("Keep my unsaved channel");
});

test("lost server session refreshes CSRF and resumes both fetch and jQuery without duplicate creates", async ({ page, asA, tenants }) => {
  const { revision, id } = await open(page, asA, tenants);
  const cookie = (await page.context().cookies()).find((c: any) => c.name === "PHPSESSID")!;
  dbQuery("UPDATE webSessions SET expires=0 WHERE id=?", [cookie.value]);
  await page.getByLabel("CH1, Belegung 1: Signal", { exact: true }).fill("Survives session loss");
  await expect(page.locator("#adamrms-reauth")).toBeVisible();
  // Queue a legacy jQuery create alongside the in-flight fetch save. It must not reach its callback early.
  const note = "Recovery creates one note " + Date.now();
  await page.evaluate((note) => {
    (window as any).recoveryResult = null;
    (window as any).$.ajax({ url: '/api/projects/newNote.php', type: 'POST', data: { projects_id: new URL(location.href).searchParams.get('id'), projectsNotes_title: note },
      success: (r: any) => { (window as any).recoveryResult = r; } });
  }, note);
  await reenter(page, tenants);
  await expect(page.locator("#channel-save-status")).toHaveText("Gespeichert");
  await expect.poll(() => page.evaluate(() => (window as any).recoveryResult)).toMatchObject({ result: true });
  expect(dbQuery<any>("SELECT projectChannelPlans_revision AS revision FROM projectChannelPlans WHERE projects_id=?", [id])[0].revision).toBe(revision + 1);
  expect(dbQuery("SELECT * FROM projectsNotes WHERE projects_id=? AND projectsNotes_title=?", [id, note])).toHaveLength(1);
});

test("background and parallel tabs recover after another tab logs in and cannot save under another account", async ({ page, asA, tenants }) => {
  const { state } = await open(page, asA, tenants);
  const background = await page.context().newPage();
  await background.goto(page.url());
  await expect(background.locator("#channel-save-status")).toHaveText("Gespeichert");
  await page.bringToFront(); expire(state.tokenId);
  // A new login in this browser changes the nonce while background page scripts still hold their old CSRF.
  await page.request.post("/api/login/login.php", { form: { formInput: tenants.a.users.full.email, password: tenants.password } });
  await background.bringToFront();
  await background.getByLabel("CH1, Belegung 1: Signal", { exact: true }).fill("Background save");
  await expect(background.locator("#channel-save-status")).toHaveText("Gespeichert");
  await expect(background.locator("#adamrms-reauth")).toHaveCount(0);
  await page.request.post("/api/login/login.php", { form: { formInput: tenants.b.users.full.email, password: tenants.password } });
  await background.getByLabel("CH1, Belegung 1: Signal", { exact: true }).fill("Must stay local");
  await expect(background.locator("#channel-error")).toBeVisible();
  await expect(background.locator("#channel-save-status")).not.toHaveText("Gespeichert");
  await expect(background.getByLabel("CH1, Belegung 1: Signal", { exact: true })).toHaveValue("Must stay local");
});

test("cancelling reauthentication preserves input and never marks it saved", async ({ page, asA, tenants }) => {
  const { state } = await open(page, asA, tenants); expire(state.tokenId);
  const field = page.getByLabel("CH1, Belegung 1: Signal", { exact: true });
  await field.fill("Cancel keeps this draft");
  await expect(page.locator("#adamrms-reauth")).toBeVisible();
  await page.locator("#adamrms-reauth [data-cancel]").click();
  await expect(page.locator("#channel-error")).toBeVisible();
  await expect(field).toHaveValue("Cancel keeps this draft");
  await expect(page.locator("#channel-save-status")).not.toHaveText("Gespeichert");
});

test("explicit navbar business switching works while a stale tab cannot change the active business", async ({ page, tenants }) => {
  await page.request.post('/api/login/login.php', {form:{formInput:tenants.sharedUser.email,password:tenants.password}});
  await page.request.post('/api/instances/switch.php', {form:{instances_id:tenants.a.instanceId}});
  await cacheCdn(page.context());
  await page.goto('/');
  await page.locator('.changeInstanceActionButton[data-newinstance="' + tenants.b.instanceId + '"]').evaluate((element: HTMLElement) => element.click());
  await expect.poll(async () => (await (await page.request.get('/api/login/session.php')).json()).response.instance).toBe(tenants.b.instanceId);
  await expect.poll(async () => JSON.parse(await page.locator('#adamrms-auth-config').textContent() || '{}').instance).toBe(tenants.b.instanceId);
  const response = await page.request.post('/api/instances/switch.php', {headers:{
    'X-AdamRMS-User': String(tenants.sharedUser.id), 'X-AdamRMS-Instance': String(tenants.a.instanceId)
  },form:{instances_id:tenants.a.instanceId}});
  expect(response.status()).toBe(409);
  expect((await (await page.request.get('/api/login/session.php')).json()).response.instance).toBe(tenants.b.instanceId);
});
