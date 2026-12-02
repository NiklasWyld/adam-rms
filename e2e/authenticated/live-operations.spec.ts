import { randomBytes } from "crypto";
import { test, expect, dbQuery, type Session, type Tenant, newSession } from "../tenants";
import { cacheCdn } from "../cdn";
import { BASE_URL } from "../env";
import { assign } from "../projects";
const key = () => randomBytes(16).toString("hex");
const attendance = "/api/projects/attendance.php";
const materials = "/api/projects/assets/operations.php";
async function read(s: Session, endpoint: string, project: number) {
  const r = await s.api(endpoint, { projects_id: project }, "GET");
  expect(r.json, r.body).toMatchObject({ result: true }); return r.json.response;
}
async function write(s: Session, endpoint: string, project: number, csrf: string, action: string, payload: object, requestId = key()) {
  return (await s.request.post(endpoint, { data: { projects_id: project, action, csrf, request_id: requestId, payload: JSON.stringify(payload) } })).json();
}
async function shift(s: Session, project: number, members: number[]) {
  const r = await read(s, "/api/projects/shiftPlanning.php", project);
  const result = await s.request.post("/api/projects/shiftPlanning.php", { params: { projects_id: project, action: "save" },
    headers: { "X-Requested-With": "XMLHttpRequest", "X-Shift-CSRF": r.csrf },
    data: { shift: { title: "Aufbau Live", start: "2030-11-16T08:00", end: "2030-11-16T12:00", requestKey: key(), assignments: members.map(id => ({ id, role: "Technik" })) } } });
  const saved = await result.json(); expect(saved).toMatchObject({ result: true }); return saved.response.id as number;
}
test("attendance preserves planning, retries once and rejects stale batches and foreign people", async ({ asA, asLimitedA, tenants }) => {
  const { a, b } = tenants;
  const id = await shift(asA, a.projectId, [a.users.full.id, a.users.limited.id]);
  const initial = await read(asA, attendance, a.projectId);
  const entries = [a.users.full.id, a.users.limited.id].map(user => ({ person: "u" + user, revision: 0, status: "present" }));
  const payload = { shift: id, entries }; const requestId = key();
  const saved = await write(asA, attendance, a.projectId, initial.csrf, "save", payload, requestId);
  expect(saved).toMatchObject({ result: true });
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", payload, requestId)).toMatchObject({ result: true });
  expect(dbQuery("SELECT * FROM projectAttendance WHERE projectShifts_id=?", [id])).toHaveLength(2);
  expect(dbQuery("SELECT * FROM projectShiftAssignments WHERE projectShifts_id=? AND projectShiftAssignments_deleted=0", [id])).toHaveLength(2);
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", { shift: id, entries: [{ ...entries[0], revision: 1, status: "absent" }, entries[1]] })).toMatchObject({ error: { code: "CONFLICT" } });
  expect(dbQuery("SELECT projectAttendance_status FROM projectAttendance WHERE projectShifts_id=?", [id]).every(r => r.projectAttendance_status === "present")).toBe(true);
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", { shift: id, entries: [{ person: "u" + b.users.full.id, revision: 0, status: "present" }] })).toMatchObject({ error: { code: "PARAM-ERROR" } });
  const external = "e" + key();
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", { shift: id, entries: [{ person: external, name: "Externe Hilfe", revision: 0, status: "present", arrival: "2030-11-16T08:10", note: "Eingang" }] })).toMatchObject({ result: true });
  expect(await write(asA, attendance, a.projectId, "", "save", payload)).toMatchObject({ error: { code: "CSRF-ERROR" } });
  expect((await asLimitedA.api(attendance, { projects_id: a.projectId }, "GET")).json).toMatchObject({ error: { code: "AUTH-ERROR" } });
  expect((await asA.api(attendance, { projects_id: b.projectId }, "GET")).json).toMatchObject({ error: { code: "NOT-FOUND" } });
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", {shift:id,entries:[{person:external,revision:1,departure:"2030-11-16T07:00"}]})).toMatchObject({error:{code:"PARAM-ERROR"}});
  expect(await write(asA, attendance, a.projectId, initial.csrf, "save", {shift:id,entries:[{person:external,revision:1,departure:"2030-11-16T12:15"}]})).toMatchObject({result:true});
  const limitedFeed = (await asLimitedA.api("/api/projects/getComments.php", { projects_id: a.projectId, recent: "1" })).json;
  expect(JSON.stringify(limitedFeed)).not.toContain("Externe Hilfe");
  expect((await asLimitedA.page("/project/?id=" + a.projectId)).body).not.toContain("Externe Hilfe");
  const data = (await read(asA, attendance, a.projectId)).data;
  const actual = data.shifts.find((s: any) => s.id === id);
  expect(actual.attendance).toHaveLength(3);
  expect(actual.attendance.find((p: any) => p.person === external)).toMatchObject({ planned: false, note: "Eingang", status: "present", departure:"2030-11-16T12:15" });
});
test("material moves reuse assignments and undo is version checked", async ({ asA, tenants }) => {
  const { a } = tenants;
  const initial = await read(asA, materials, a.projectId);
  const item = initial.data.items.find((i: any) => i.id === a.assignmentId);
  expect(item).toBeTruthy();
  expect(initial.data.groups).toEqual(expect.arrayContaining([expect.objectContaining({id:a.assetGroupId})]));
  expect(item.groups).toContain(a.assetGroupId);
  const destination = initial.data.stations.find((s: any) => s.id !== item.station && s.instance === item.instance);
  expect(destination).toBeTruthy();
  const payload = { destination: destination.id, items: [{ id: item.id, revision: item.revision, station: item.station }] };
  const requestId = key();
  const moved = await write(asA, materials, a.projectId, initial.csrf, "move", payload, requestId);
  expect(moved).toMatchObject({ result: true });
  expect(await write(asA, materials, a.projectId, initial.csrf, "move", payload, requestId)).toMatchObject({ result: true });
  const after = (await read(asA, materials, a.projectId)).data.items.find((i: any) => i.id === item.id);
  expect(after).toMatchObject({ station: destination.id, revision: item.revision + 1 });
  expect(await write(asA,materials,a.projectId,initial.csrf,"move",{destination:destination.id,items:[{id:item.id,station:destination.id,revision:after.revision}]})).toMatchObject({result:true});
  expect((await read(asA,materials,a.projectId)).data.undo).toBe(requestId);
  expect(await write(asA, materials, a.projectId, initial.csrf, "undo", { operation: requestId })).toMatchObject({ result: true });
  expect((await read(asA, materials, a.projectId)).data.items.find((i: any) => i.id === item.id).station).toBe(item.station);
  expect((await asA.api(materials, { projects_id: tenants.b.projectId }, "GET")).json).toMatchObject({ error: { code: "NOT-FOUND" } });
});
async function addMembers(session: Session, tenant: Tenant, count: number) {
  const page = await session.page("/instances/users.php");
  const csrf = page.body.match(/name="csrf_token" value="([a-f0-9]{64})"/)?.[1]; expect(csrf).toBeTruthy();
  const ids: number[] = [];
  for (let index = 0; index < count; index++) {
    const username = "live-test-" + key().slice(0,12);
    expect((await session.api("/api/instances/createUser.php", { csrf_token: csrf!, company_id: tenant.instanceId,
      position: tenant.positions.limited, name1: "Live Helfer " + index, username, password: "E2E-Live-Test-Password!" })).json).toMatchObject({result:true});
    ids.push(dbQuery<{id:number}>("SELECT users_userid AS id FROM users WHERE users_username=?", [username])[0].id);
  }
  return ids;
}
test("phone live view captures presence, adds and completes tasks, keeps offline changes after reopen", async ({ page, asA, tenants }, info) => {
  const { a } = tenants;
  const helpers = await addMembers(asA, a, 8);
  const id = await shift(asA, a.projectId, [a.users.full.id, a.users.limited.id, ...helpers]);
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.context().addCookies((await asA.request.storageState()).cookies); await cacheCdn(page.context());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/project/?id=" + a.projectId + "#live-view");
  const live = page.getByRole("region", { name: "Live-Betrieb", exact: true });
  await expect(live).toBeVisible();
  await live.getByRole("button", { name: "Personal", exact: true }).click();
  await live.locator("[data-live-shift='" + id + "']").click();
  const detail = page.getByRole("dialog", { name: "Schichtdetails" });
  await detail.getByRole("button", { name: "Alle Geplanten anwesend" }).click();
  await expect(detail.locator(".attendance-status").filter({ hasText: /^Anwesend$/ })).toHaveCount(10);
  await detail.getByRole("button", { name: "Schließen", exact: true }).last().click();
  await live.getByRole("button", { name: "Aufgabe erstellen", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Aufgabe erstellen" });
  const title = "Zwei Mikrofonständer holen " + key();
  await form.getByLabel("Titel", { exact: true }).fill(title);
  await form.getByLabel("Zuständig", { exact: true }).selectOption(String(a.users.full.id));
  await page.context().setOffline(true);
  await form.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(live.getByRole("status")).toContainText("ausstehend");
  await page.context().setOffline(false);
  await expect(live.getByRole("status")).toContainText("Aktuell", { timeout: 20000 });
  await live.getByRole("button", { name: "Aufgaben", exact: true }).click();
  const row = live.locator("[data-task]").filter({ hasText: title });
  await expect(row).toBeVisible(); await row.getByRole("button", { name: "Erledigen", exact: true }).click();
  await expect(live.getByRole("status")).toContainText("Aktuell");
  await page.reload(); await expect(live).toBeVisible();
  await expect(live.getByRole("status")).toHaveText("Aktuell");
  expect((await read(asA,"/api/taskPlanning/action.php",a.projectId)).data.tasks.find((t:any)=>t.title===title)).toMatchObject({status:"done",assignee:a.users.full.id});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("live-mobile.png"), fullPage: true });
  await live.getByRole("button", { name: "Übersicht", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: info.outputPath("live-desktop.png"), fullPage: true });
  expect(errors).toEqual([]);
  dbQuery("UPDATE users SET users_deleted=1 WHERE users_userid IN (" + helpers.map(() => "?").join(",") + ")", helpers);
  dbQuery("UPDATE userInstances SET userInstances_deleted=1 WHERE users_userid IN (" + helpers.map(() => "?").join(",") + ")", helpers);
});

test("simultaneous actors cannot overwrite attendance and actual staffing survives planning edits", async ({ asA, playwright, tenants }) => {
  const {a} = tenants;
  const id = await shift(asA, a.projectId, [a.users.full.id]);
  const otherRequest = await playwright.request.newContext({baseURL:BASE_URL});
  try {
    const other = await newSession(otherRequest, tenants.sharedUser.email, tenants.password);
    const [first, second] = await Promise.all([read(asA, attendance, a.projectId), read(other, attendance, a.projectId)]);
    const payload = (status:string) => ({shift:id, entries:[{person:"u" + a.users.full.id, revision:0, status}]});
    const results = await Promise.all([write(asA, attendance, a.projectId, first.csrf,"save",payload("present")), write(other, attendance, a.projectId, second.csrf,"save",payload("absent"))]);
    expect(results.filter(r => r.result)).toHaveLength(1); expect(results.filter(r => r.error?.code === "CONFLICT")).toHaveLength(1);
    expect(await write(asA, attendance, a.projectId, first.csrf, "save", {shift:id,entries:[{person:"u" + tenants.sharedUser.id,revision:0,status:"present"}]})).toMatchObject({result:true});
    const plan = await read(asA, "/api/projects/shiftPlanning.php", a.projectId);
    const planned = plan.data.shifts.find((s:any) => s.id === id);
    const result = await asA.request.post("/api/projects/shiftPlanning.php",{params:{projects_id:a.projectId,action:"save"},headers:{"X-Requested-With":"XMLHttpRequest","X-Shift-CSRF":plan.csrf},data:{shift:{...planned, assignments:[],requestKey:key()}}});
    expect(await result.json()).toMatchObject({result:true});
    const actual = (await read(asA,attendance,a.projectId)).data.shifts.find((s:any) => s.id === id).attendance;
    expect(actual).toHaveLength(2); expect(actual.every((p:any) => !p.planned)).toBe(true);
    expect(actual.find((p:any) => p.person === "u"+a.users.full.id).plannedAtCapture).toBe(true);
    expect(dbQuery("SELECT auditLog_id FROM auditLog WHERE projects_id=? AND auditLog_actionType='LIVE-ATTENDANCE' AND auditLog_targetID=?",[a.projectId,id])).toHaveLength(2);
    const latest = (await read(asA,"/api/projects/shiftPlanning.php",a.projectId)).data.shifts.find((s:any)=>s.id===id);
    expect(await (await asA.request.post("/api/projects/shiftPlanning.php",{params:{projects_id:a.projectId,action:"delete"},headers:{"X-Requested-With":"XMLHttpRequest","X-Shift-CSRF":plan.csrf},data:{shift:{id,revision:latest.revision}}})).json()).toMatchObject({result:true});
    const historical=(await read(asA,attendance,a.projectId)).data.shifts.find((s:any)=>s.id===id);
    expect(historical).toMatchObject({deleted:true,attendance:expect.any(Array)});
    expect(historical.attendance).toHaveLength(2);
    const taskState = await read(asA,"/api/taskPlanning/action.php",a.projectId), title="Übergabe an anderes Teammitglied "+key();
    const created = await write(asA,"/api/taskPlanning/action.php",a.projectId,taskState.csrf,"create",{items:[{title,assignee:tenants.sharedUser.id}]});
    expect(created).toMatchObject({result:true});
    const taskId=created.response.ids[0], assigned=await read(other,"/api/taskPlanning/action.php",a.projectId);
    expect(assigned.data.tasks.find((t:any)=>t.id===taskId)).toMatchObject({assignee:tenants.sharedUser.id,status:"open"});
    expect(await write(other,"/api/taskPlanning/action.php",a.projectId,assigned.csrf,"update",{items:[{id:taskId,revision:1,patch:{status:"done"}}]})).toMatchObject({result:true});
    expect((await read(asA,"/api/taskPlanning/action.php",a.projectId)).data.tasks.find((t:any)=>t.id===taskId).status).toBe("done");
  } finally { await otherRequest.dispose(); }
});
test("material batches are atomic, legacy moves invalidate undo, and write permissions are enforced", async ({asA,asLimitedA,tenants}) => {
  const {a,b} = tenants;
  const assignment = await assign(asA,a,a.projectId,a.spareAssetId); expect(assignment.json).toMatchObject({result:true});
  const initial = await read(asA,materials,a.projectId);
  const items = initial.data.items.filter((i:any) => [a.assetId,a.spareAssetId].includes(i.asset)); expect(items).toHaveLength(2);
  const destination = a.assignmentStatusId;
  const bad = {destination,items:items.map((i:any,index:number) => ({id:i.id,asset:i.asset,station:i.station,revision:i.revision + (index ? 1 : 0)}))};
  expect(await write(asA,materials,a.projectId,initial.csrf,"move",bad)).toMatchObject({error:{code:"CONFLICT"}});
  const after = await read(asA,materials,a.projectId);
  expect(after.data.items.filter((i:any) => items.some((old:any) => old.id === i.id))).toEqual(items);
  expect(await write(asA,materials,a.projectId,initial.csrf,"move",{destination:b.assignmentStatusId,items:items.map((i:any) => ({id:i.id,station:i.station,revision:i.revision}))})).toMatchObject({error:{code:"PARAM-ERROR"}});
  expect(await write(asLimitedA,materials,a.projectId,initial.csrf,"move",bad)).toMatchObject({error:{code:"AUTH-ERROR"}});
  const item = items[0], receipt = key();
  expect(await write(asA,materials,a.projectId,initial.csrf,"move",{destination,items:[{id:item.id,station:item.station,revision:item.revision}]},receipt)).toMatchObject({result:true});
  expect((await asA.api("/api/projects/assets/setStatus.php",{assetsAssignments_id:item.id,assetsAssignments_status:destination})).json).toMatchObject({result:true});
  expect(await write(asA,materials,a.projectId,initial.csrf,"undo",{operation:receipt})).toMatchObject({error:{code:"CONFLICT"}});
});
test("quick notes are idempotent and remain visible after many operational changes", async ({asA,tenants}) => {
  const {a} = tenants, initial = await read(asA,materials,a.projectId), requestId=key(), text="Hinweis für Abbau " + key();
  const note = {projects_id:a.projectId,csrf:initial.csrf,request_id:requestId,text};
  expect((await asA.api("/api/projects/newQuickComment.php",note)).json).toMatchObject({result:true});
  expect((await asA.api("/api/projects/newQuickComment.php",note)).json).toMatchObject({result:true});
  expect(dbQuery("SELECT auditLog_id FROM auditLog WHERE projects_id=? AND auditLog_actionType='QUICKCOMMENT' AND auditLog_actionData=?",[a.projectId,text])).toHaveLength(1);
  dbQuery("INSERT INTO auditLog (projects_id,users_userid,auditLog_actionType,auditLog_actionTable,auditLog_timestamp) VALUES " + Array.from({length:51},()=>"(?,?,'LIVE-MATERIAL-MOVE','projects','2030-01-01 10:00:00')").join(","),Array.from({length:51},()=>[a.projectId,a.users.full.id]).flat());
  const feed = (await asA.api("/api/projects/getComments.php",{projects_id:a.projectId,recent:"1"})).json.response;
  expect(feed.notes.some((n:any) => n.auditLog_actionData === text)).toBe(true);
  expect(feed.history).toHaveLength(50);
});

test("lost create response survives reopening without duplicates; material partial selection, quick mode and undo share one panel", async ({page,asA,tenants}, info) => {
  const {a} = tenants;
  if (!(await read(asA,materials,a.projectId)).data.items.some((i:any) => i.asset === a.spareAssetId)) expect((await assign(asA,a,a.projectId,a.spareAssetId)).json).toMatchObject({result:true});
  dbQuery("INSERT INTO assetsAssignmentsStatus (instances_id,assetsAssignmentsStatus_name,assetsAssignmentsStatus_order,assetsAssignmentsStatus_deleted) VALUES (?, ?,99,0)",[a.instanceId,"Bühne Live " + key()]);
  const initial = await read(asA,materials,a.projectId);
  const destination = initial.data.stations.at(-1);
  await page.context().addCookies((await asA.request.storageState()).cookies); await cacheCdn(page.context());
  await page.setViewportSize({width:390,height:844});
  const errors:string[]=[]; page.on("pageerror",e=>errors.push(e.message));
  await page.goto("/project/?id="+a.projectId+"#live-view");
  const live=page.getByRole("region",{name:"Live-Betrieb",exact:true});
  await expect(live.getByRole("status")).toHaveText("Aktuell");
  const title="Antwortverlust "+key(); let dropped=false;
  await page.route("**/api/taskPlanning/action.php",async route=>{
    const body = new URLSearchParams(route.request().postData() || "");
    if (!dropped && body.get("action")==="create") { dropped=true; await route.fetch(); await route.abort("failed"); } else await route.continue();
  });
  await live.getByRole("button",{name:"Aufgabe erstellen",exact:true}).click();
  const editor=page.getByRole("dialog",{name:"Aufgabe erstellen"});
  await editor.getByLabel("Titel",{exact:true}).fill(title); await editor.getByRole("button",{name:"Speichern",exact:true}).click();
  await expect.poll(()=>dropped).toBe(true);
  await expect(live.getByRole("status")).toContainText("ausstehend");
  await page.reload(); await expect(live.getByRole("status")).toHaveText("Aktuell",{timeout:20000});
  expect(dbQuery("SELECT planningTasks_id FROM planningTasks WHERE projects_id=? AND planningTasks_title=?",[a.projectId,title])).toHaveLength(1);
  await live.getByRole("button",{name:"Material",exact:true}).click();
  const material=page.getByRole("region",{name:"Materiallogistik",exact:true});
  await material.getByLabel("Zielstation",{exact:true}).selectOption(String(destination.id));
  await material.getByLabel("Materialgruppe",{exact:true}).selectOption(String(a.assetGroupId));
  await expect(material.locator("[data-material]")).toHaveCount(1);
  await material.getByLabel("Materialgruppe",{exact:true}).selectOption("");
  const quantity = material.getByRole("spinbutton").first();
  if (await quantity.count()) { await quantity.fill("1"); await material.getByRole("button",{name:"Teilmenge auswählen"}).first().click(); await expect(material.getByRole("button",{name:"1 Geräte verschieben"})).toBeEnabled(); }
  // First enqueue a no-op, then a different movement while offline: revision must still match.
  const before = (await read(asA,materials,a.projectId)).data.items.find((i:any)=>i.id===a.assignmentId);
  await page.context().setOffline(true);
  await page.evaluate(({before,destination})=>{
    const ops=(window as any).AdamOperations;
    if (before.station) ops.enqueue("material","move",{destination:before.station,items:[{id:before.id,asset:before.asset,station:before.station,revision:before.revision}]},"Ohne Änderung");
    ops.enqueue("material","move",{destination:destination.id,items:[{id:before.id,asset:before.asset,station:before.station,revision:before.revision}]},"Gerät zur Bühne");
  },{before,destination});
  await page.context().setOffline(false); await expect(live.getByRole("status")).toHaveText("Aktuell",{timeout:20000});
  await expect(material.getByRole("button",{name:"Letzte Bewegung rückgängig"})).toBeEnabled();
  await material.getByRole("button",{name:"Letzte Bewegung rückgängig"}).click(); await expect(live.getByRole("status")).toHaveText("Aktuell");
  expect((await read(asA,materials,a.projectId)).data.items.find((i:any)=>i.id===before.id).station).toBe(before.station);
  await material.getByRole("checkbox",{name:/Schnellmodus/}).check();
  await material.locator('[data-material="'+a.assignmentId+'"]').getByRole("button",{name:"Verschieben",exact:true}).click();
  await expect(live.getByRole("status")).toHaveText("Aktuell");
  expect((await read(asA,materials,a.projectId)).data.items.find((i:any)=>i.id===before.id).station).toBe(destination.id);
  await page.evaluate(()=>document.body.classList.add("dark-mode"));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await material.screenshot({path:info.outputPath("live-material-dark-mobile.png")});
  await page.locator('#nav-bar a[href="#assets-board"]').evaluate((el:HTMLElement)=>el.click());
  await expect(material).toBeVisible(); await expect(page.locator("#material-operations")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("conflict review preserves the draft and applies only the chosen fields to the latest revision", async ({page,asA,tenants}) => {
  const {a}=tenants;
  const initial=await read(asA,"/api/taskPlanning/action.php",a.projectId), title="Konflikt prüfen "+key();
  const made=await write(asA,"/api/taskPlanning/action.php",a.projectId,initial.csrf,"create",{items:[{title,assignee:a.users.full.id}]});
  expect(made).toMatchObject({result:true}); const id=made.response.ids[0];
  await page.context().addCookies((await asA.request.storageState()).cookies); await cacheCdn(page.context());
  await page.goto("/project/?id="+a.projectId+"#live-view");
  const live=page.getByRole("region",{name:"Live-Betrieb",exact:true});
  await expect(live.getByRole("status")).toHaveText("Aktuell");
  await live.getByRole("button",{name:"Aufgaben",exact:true}).click();
  await live.locator('[data-task="'+id+'"]').getByRole("button",{name:"Bearbeiten",exact:true}).click();
  const editor=page.getByRole("dialog",{name:"Aufgabe bearbeiten"});
  await editor.getByText("Weitere Angaben",{exact:true}).click();
  await editor.getByLabel("Beschreibung",{exact:true}).fill("Mikrofonständer aus Lager 2");
  expect(await write(asA,"/api/taskPlanning/action.php",a.projectId,initial.csrf,"update",{items:[{id,revision:1,patch:{status:"done"}}]})).toMatchObject({result:true});
  await editor.getByRole("button",{name:"Speichern",exact:true}).click();
  await expect(live.getByRole("status")).toContainText("prüfen");
  await live.getByRole("button",{name:"Auf aktuellen Stand anwenden",exact:true}).click();
  await expect(live.getByRole("status")).toHaveText("Aktuell");
  expect((await read(asA,"/api/taskPlanning/action.php",a.projectId)).data.tasks.find((t:any)=>t.id===id)).toMatchObject({status:"done",description:"Mikrofonständer aus Lager 2",revision:3});
});

test("revoked personnel permission hides previously cached attendance on reopening", async ({page,asA,tenants}) => {
  const {a}=tenants;
  await shift(asA,a.projectId,[a.users.full.id]);
  await page.context().addCookies((await asA.request.storageState()).cookies); await cacheCdn(page.context());
  await page.goto("/project/?id="+a.projectId+"#live-view");
  const live=page.getByRole("region",{name:"Live-Betrieb",exact:true});
  await expect(live.getByRole("heading",{name:"Aktuelle und nächste Schichten"})).toBeVisible();
  const [role]=dbQuery<{instancePositions_actions:string}>("SELECT instancePositions_actions FROM instancePositions WHERE instancePositions_id=?",[a.positions.full]);
  try {
    dbQuery("UPDATE instancePositions SET instancePositions_actions=? WHERE instancePositions_id=?",[role.instancePositions_actions.split(",").filter(p=>p!=="PROJECTS:PROJECT_CREW:VIEW").join(","),a.positions.full]);
    await page.reload();
    await expect(live.getByRole("status")).toHaveText("Aktuell");
    await expect(live.getByRole("heading",{name:"Aktuelle und nächste Schichten"})).toHaveCount(0);
    await live.getByRole("button",{name:"Personal",exact:true}).click();
    await expect(live.getByText("Keine Berechtigung zur Personalansicht.")).toBeVisible();
  } finally {dbQuery("UPDATE instancePositions SET instancePositions_actions=? WHERE instancePositions_id=?",[role.instancePositions_actions,a.positions.full]);}
});

test("background refresh recovers a renewed session nonce without a sign-in dialog", async ({page,asA,tenants}) => {
  const {a}=tenants;
  await page.context().addCookies((await asA.request.storageState()).cookies); await cacheCdn(page.context());
  await page.goto("/project/?id="+a.projectId+"#live-view");
  await expect(page.locator("#live-status")).toHaveText("Aktuell");
  await page.evaluate(async()=>{ await (window as any).AdamOperations.refresh(true); });
  const auth=JSON.parse((await page.locator("#adamrms-auth-config").textContent())!);
  const cookie=(await page.context().cookies()).find(c=>c.name==="PHPSESSID")!;
  dbQuery("UPDATE webSessions SET data=REPLACE(data,?,?) WHERE id=?",[auth.nonce,key()+key(),cookie.value]);
  await page.evaluate(async()=>{ await (window as any).AdamOperations.load("tasks",true); });
  await expect(page.locator("#adamrms-reauth")).toHaveCount(0);
  await expect(page.locator("#live-status")).toHaveText("Aktuell");
});
