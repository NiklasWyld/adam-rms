import { randomBytes } from "crypto";
import { test, expect, type Session, dbQuery, newSession } from "../tenants";
import { cacheCdn } from "../cdn";
const endpoint = "/api/projects/cues.php", key = () => randomBytes(16).toString("hex");
async function read(s:Session, project:number) { const r=(await s.api(endpoint,{projects_id:project},"GET")).json; expect(r).toMatchObject({result:true}); return r.response; }
async function write(s:Session, project:number, csrf:string, action:string, payload:object, request=key()) { return (await s.request.post(endpoint,{form:{projects_id:String(project),csrf,action,payload:JSON.stringify(payload),request_id:request}})).json(); }
function plan() { return {departments:[{id:"sound",name:"Ton",color:"#125678"},{id:"light",name:"Licht",color:"#789012"}],groups:[{id:"song",title:"Last Christmas – Big Band"}],cues:[{id:"start",number:"04",title:"Songbeginn",group:"song",trigger:"Nach Moderation",standby:"Ton und Licht bereit",notes:"",instructions:[{id:"mic",department:"sound",text:"Moderationsmikrofon muten",responsible:"",notes:""},{id:"scene",department:"light",text:"Szene 04 aktivieren",responsible:"",notes:""}]},{id:"chorus",number:"12A",title:"Refrain",group:"song",trigger:"Erster Refrain",standby:"",notes:"",instructions:[{id:"gain",department:"sound",text:"Gesang anheben",responsible:"",notes:""}]}]}; }
async function setup(s:Session, project:number) { const d=await read(s,project); const saved=await write(s,project,d.csrf,"save",{revision:d.data.plan.revision,plan:plan()}); expect(saved).toMatchObject({result:true}); return read(s,project); }
test("cue plans validate references, preserve numbers and reject foreign projects, stale revisions and missing rights",async({asA,asLimitedA,tenants})=>{
 const {a,b}=tenants,d=await setup(asA,a.projectId);
 expect(d.data.plan.cues.map((c:any)=>c.number)).toEqual(["04","12A"]);
 expect((await asA.api(endpoint,{projects_id:b.projectId},"GET")).json).toMatchObject({error:{code:"NOT-FOUND"}});
 expect(await write(asLimitedA,a.projectId,d.csrf,"save",{revision:0,plan:plan()})).toMatchObject({error:{code:"AUTH-ERROR"}});
 expect(await write(asA,a.projectId,"","save",{revision:d.data.plan.revision,plan:plan()})).toMatchObject({error:{code:"CSRF-ERROR"}});
 expect(await write(asA,a.projectId,d.csrf,"save",{revision:d.data.plan.revision-1,plan:plan()})).toMatchObject({error:{code:"CONFLICT"}});
 const invalid=plan();invalid.cues[0].instructions[0].department="foreign";
 expect(await write(asA,a.projectId,d.csrf,"save",{revision:d.data.plan.revision,plan:invalid})).toMatchObject({error:{code:"PARAM-ERROR"}});
});
test("runs snapshot plans; GO retries once, stale actions conflict, checks never move the shared playhead",async({asA,asLimitedA,request,tenants})=>{
 const {a,b}=tenants,d=await setup(asA,a.projectId);
 const asB=await newSession(request,b.users.full.email,tenants.password);
 const created=await write(asA,a.projectId,d.csrf,"start",{mode:"shared",kind:"rehearsal",name:"Generalprobe",planRevision:d.data.plan.revision});expect(created).toMatchObject({result:true});
 const id=created.response.operation.run, find=(v:any)=>v.data.run;
 let run=find(await read(asA,a.projectId));expect(run.cursor).toBe("start");
 const limited=await read(asLimitedA,a.projectId);
 expect(await write(asLimitedA,a.projectId,limited.csrf,"move",{run:id,revision:1,current:"start",command:"go"})).toMatchObject({error:{code:"AUTH-ERROR"}});
 expect(await write(asLimitedA,a.projectId,limited.csrf,"check",{run:id,cue:"start",instruction:"mic",checked:true})).toMatchObject({result:true});
 expect(find(await read(asA,a.projectId))).toMatchObject({cursor:"start",revision:1});
 const change=plan();change.cues.splice(0,1);change.cues[0].title="Geänderter Plan";
 expect(await write(asA,a.projectId,d.csrf,"save",{revision:d.data.plan.revision,plan:change})).toMatchObject({result:true});
 const requestId=key(),payload={run:id,revision:1,current:"start",command:"go",at:new Date().toISOString()};
 expect(await write(asA,a.projectId,d.csrf,"move",payload,requestId)).toMatchObject({result:true});
 expect(await write(asA,a.projectId,d.csrf,"move",payload,requestId)).toMatchObject({result:true});
 expect(await write(asA,a.projectId,d.csrf,"move",payload)).toMatchObject({error:{code:"CONFLICT"}});
 run=find(await read(asA,a.projectId));expect(run).toMatchObject({cursor:"chorus",revision:2});expect(run.plan.cues[0].title).toBe("Songbeginn");
 expect(await write(asA,a.projectId,d.csrf,"move",{run:id,revision:2,current:"chorus",command:"back"})).toMatchObject({result:true});
 run=find(await read(asA,a.projectId));expect(run.cursor).toBe("start");
 expect(await write(asA,a.projectId,d.csrf,"move",{run:id,revision:run.revision,current:"start",command:"skip"})).toMatchObject({result:true});
 run=find(await read(asA,a.projectId));expect(run.results.start.status).toBe("skipped");
 expect(await write(asB,b.projectId,(await read(asB,b.projectId)).csrf,"move",{run:id,revision:run.revision,current:"chorus",command:"go"})).toMatchObject({error:{code:"NOT-FOUND"}});
 expect(await write(asA,a.projectId,d.csrf,"finish",{run:id,revision:run.revision})).toMatchObject({result:true});
 const latest=await read(asA,a.projectId),show=await write(asA,a.projectId,d.csrf,"start",{mode:"solo",kind:"show",name:"Aufführung",planRevision:latest.data.plan.revision});expect(show).toMatchObject({result:true});
 expect(show.response.data.run.cursor).toBe("chorus");
 expect(dbQuery("SELECT * FROM projectCueEvents WHERE projectCueRuns_id=? AND projectCueEvents_action='go'",[id])).toHaveLength(1);
});

test("desktop cue planning inserts, reorders, duplicates groups, imports templates and preserves unsaved drafts",async({page,asA,tenants})=>{
 const {a}=tenants;await setup(asA,a.projectId);await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/project/?id='+a.projectId+'#cue-planning-view');
 const planner=page.getByRole('region',{name:'Cue-Planung'});await expect(planner.locator('[data-cue]')).toHaveCount(2);
 await planner.locator('[data-cue="start"]').getByRole('button',{name:'+ danach',exact:true}).click();
 const fresh=planner.locator('[data-cue]').nth(1);await fresh.getByRole('textbox',{name:'Cue-Titel',exact:true}).fill('Gitarrensolo');
 await fresh.getByRole('button',{name:'+ Anweisung',exact:true}).click();await fresh.getByRole('textbox',{name:'Technische Anweisung',exact:true}).fill('Solo hervorheben');
 await expect(planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Cue-Nummer',exact:true})).toHaveValue('04');
 await expect(planner.locator('[data-cue="chorus"]').getByRole('textbox',{name:'Cue-Nummer',exact:true})).toHaveValue('12A');
 await planner.getByRole('button',{name:'Änderungen speichern',exact:true}).click();await expect(planner.getByRole('status')).toContainText('Gespeicherter Stand');
 await planner.locator('.cue-group .cue-row-actions > details > summary').click();
 await planner.getByRole('button',{name:'Programmpunkt duplizieren',exact:true}).click();await expect(planner.locator('[data-cue]')).toHaveCount(6);
 await planner.getByRole('button',{name:'Änderungen speichern',exact:true}).click();await expect(planner.getByRole('status')).toContainText('Gespeicherter Stand');
 const beforeOrder=await planner.locator('.cue-group').evaluateAll(rows=>rows.map(r=>(r as HTMLElement).dataset.group));
 await planner.locator('.cue-group').last().locator('.cue-row-actions > details > summary').click();
 await planner.locator('.cue-group').last().getByRole('button',{name:'Programmpunkt nach oben',exact:true}).click();
 expect(await planner.locator('.cue-group').evaluateAll(rows=>rows.map(r=>(r as HTMLElement).dataset.group))).toEqual([...beforeOrder].reverse());
 await planner.locator('[data-cue="chorus"] .cue-row-actions > details > summary').click();
 await planner.locator('[data-cue="chorus"]').getByRole('button',{name:'Cue nach oben',exact:true}).click();
 await expect(planner.locator('[data-cue="chorus"]').getByRole('textbox',{name:'Cue-Nummer',exact:true})).toHaveValue('12A');
 await planner.getByRole('button',{name:'Änderungen speichern',exact:true}).click();await expect(planner.getByRole('status')).toContainText('Gespeicherter Stand');
 const d=await read(asA,a.projectId);expect(d.data.plan.groups).toHaveLength(2);expect(new Set(d.data.plan.cues.flatMap((c:any)=>[c.id,...c.instructions.map((i:any)=>i.id)])).size).toBe(14);
 await planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Auslöser',exact:true}).fill('Auf Sicht – lokaler Entwurf');await page.reload();
 await expect(planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Auslöser',exact:true})).toHaveValue('Auf Sicht – lokaler Entwurf');
 await planner.getByRole('button',{name:'Änderungen speichern',exact:true}).click();await expect(planner.getByRole('status')).toContainText('Gespeicherter Stand');
 await planner.locator('#cue-settings summary').click();const templateName='Konzert '+key();await planner.locator('#cue-template-name').fill(templateName);await planner.getByRole('button',{name:'Gespeicherten Plan als Vorlage sichern'}).click();await expect(planner.locator('#cue-template option').filter({hasText:templateName})).toHaveCount(1);
 await planner.locator('#cue-template').selectOption({label:templateName});await planner.getByRole('button',{name:'Vorlage anhängen',exact:true}).click();await expect(planner.locator('[data-cue]')).toHaveCount(12);
 expect(errors).toEqual([]);
});

test("phone GO survives a lost response and offline moves; filters keep the common playhead and keyboard never advances while typing",async({page,asA,tenants},info)=>{
 const {a}=tenants,d=await setup(asA,a.projectId);const started=await write(asA,a.projectId,d.csrf,'start',{name:'Mobilprobe',mode:'solo',kind:'rehearsal',planRevision:d.data.plan.revision});expect(started).toMatchObject({result:true});const runId=started.response.operation.run;
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.setViewportSize({width:390,height:844});
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/project/?id='+a.projectId+'#live-view');await page.getByRole('button',{name:'Cues',exact:true}).click();
 const live=page.getByRole('region',{name:'Cue-Durchführung',exact:true});await expect(live.locator('#cue-current')).toContainText('04 · Songbeginn');
 await live.locator('#cue-live-settings > summary').click();await live.getByRole('checkbox',{name:'Licht anzeigen',exact:true}).uncheck();await expect(live.locator('#cue-current')).not.toContainText('Szene 04 aktivieren');await expect(live.locator('#cue-next')).toContainText('12A · Refrain');
 await live.getByRole('textbox',{name:'Name',exact:true}).fill('Leertaste testen');await live.getByRole('textbox',{name:'Name',exact:true}).press('Space');await live.locator('#cue-live-settings > summary').click();expect((await read(asA,a.projectId)).data.run.cursor).toBe('start');
 let lost=false;await page.route('**/api/projects/cues.php',async route=>{const body=new URLSearchParams(route.request().postData()||'');if(!lost&&body.get('action')==='move'){lost=true;await route.fetch();await route.abort('failed');}else await route.continue();});
 await live.getByRole('button',{name:'GO',exact:true}).click();await expect(live.locator('#cue-current')).toContainText('12A · Refrain');await expect.poll(()=>lost).toBe(true);
 await page.reload();await page.getByRole('button',{name:'Cues',exact:true}).click();await expect(live.locator('#cue-current')).toContainText('12A · Refrain');await expect(live.locator('#cue-sync')).toContainText('Abgeglichen',{timeout:20000});
 expect(dbQuery("SELECT * FROM projectCueEvents WHERE projectCueRuns_id=? AND projectCueEvents_action='go'",[runId])).toHaveLength(1);
 await page.context().setOffline(true);await live.getByRole('button',{name:'← Zurück',exact:true}).click();await expect(live.locator('#cue-current')).toContainText('04 · Songbeginn');await expect(live.locator('#cue-sync')).toContainText('ausstehend');
 await page.context().setOffline(false);await expect(live.locator('#cue-sync')).toContainText('Abgeglichen',{timeout:25000});expect((await read(asA,a.projectId)).data.run.cursor).toBe('start');
 await page.evaluate(()=>document.body.classList.add('dark-mode'));const overflow=await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,id:e.id,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})));expect(overflow).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);await live.screenshot({path:info.outputPath('cue-live-dark-phone.png')});expect(errors).toEqual([]);
});

test("shared technicians check instructions independently while only the owner advances; resumed state remains identical",async({page,browser,asA,asLimitedA,tenants})=>{
 const {a}=tenants,d=await setup(asA,a.projectId);const start=await write(asA,a.projectId,d.csrf,'start',{name:'Gemeinsame Aufführung',mode:'shared',kind:'show',planRevision:d.data.plan.revision});expect(start).toMatchObject({result:true});
 const other=await browser.newContext({storageState:await asLimitedA.request.storageState()});await cacheCdn(other);const follower=await other.newPage();
 try{
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await Promise.all([page.goto('/project/?id='+a.projectId+'#live-view'),follower.goto('/project/?id='+a.projectId+'#live-view')]);
 for(const p of [page,follower])await p.getByRole('button',{name:'Cues',exact:true}).click();
 await expect(follower.locator('#cue-go')).toBeDisabled();await follower.getByRole('checkbox',{name:'Ton: Moderationsmikrofon muten',exact:true}).check();
 await expect(page.getByRole('checkbox',{name:'Ton: Moderationsmikrofon muten',exact:true})).toBeChecked({timeout:10000});await expect(page.locator('#cue-current')).toContainText('04 · Songbeginn');
 await page.locator('#cue-go').click();await expect(follower.locator('#cue-current')).toContainText('12A · Refrain',{timeout:10000});await follower.reload();await expect(follower.locator('#cue-current')).toContainText('12A · Refrain');
 await other.setOffline(true);await expect(follower.locator('#cue-sync')).toContainText('andere Techniker');
 }finally{await other.close();}
});

test("cue exports print long theatre lists in both A4 orientations, repeat headers and filter departments",async({page,asA,tenants},info)=>{
 const {execFileSync}=await import('node:child_process');const {a,b}=tenants,d=await read(asA,a.projectId),p=plan();
 p.cues=Array.from({length:85},(_,index)=>({...structuredClone(p.cues[index%2]),id:'theatre-'+index,number:String(index+1),title:'Szene '+(index+1),notes:'Regiebemerkung '+index,instructions:p.cues[index%2].instructions.map((i:any)=>({...i,id:i.id+'-'+index,text:i.text+' – technische Anweisung '+index}))}));
 p.cues[0].instructions[0].text='LANGER-ANFANG '+('Mikrofon und Monitore vor dem Auftritt prüfen.\n'.repeat(65))+' LANGER-SCHLUSS';
 expect(await write(asA,a.projectId,d.csrf,'save',{revision:d.data.plan.revision,plan:p})).toMatchObject({result:true});
 expect((await asA.page('/project/cueExport.php?id='+b.projectId)).status).toBe(404);
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.goto('/project/cueExport.php?id='+a.projectId);
 await page.getByLabel('Checkboxen zum manuellen Abhaken').check();
 for(const [layout,orientation] of [['compact','portrait'],['table','landscape']]){
  await page.locator('#cue-export-layout').selectOption(layout);await page.locator('#cue-export-orientation').selectOption(orientation);await page.locator('#cue-export-generate').click();await expect(page.locator('#cue-pdf-status')).toContainText('bereit',{timeout:20000});
  const pending=page.waitForEvent('download');await page.locator('#cue-pdf-download').click();const file=await pending;const path=info.outputPath('cue-'+layout+'.pdf');await file.saveAs(path);await info.attach('cue-'+layout,{path,contentType:'application/pdf'});
  const text=execFileSync('pdftotext',['-layout',path,'-'],{encoding:'utf8'}).replace(/\u200b/g,'');expect(text).toContain('LANGER-ANFANG');expect(text).toContain('LANGER-SCHLUSS');expect(text).toContain('Szene 85');expect(text).toContain('Last Christmas');expect(text).toContain('Standby:');expect(text.match(/Auslöser/g)!.length).toBeGreaterThan(2);expect(text).toContain('[ ]');
  const metadata=execFileSync('pdfinfo',[path],{encoding:'utf8'});expect(metadata).toContain(orientation==='portrait'?'595.28 x 841.89':'841.89 x 595.28');
 }
 await page.locator('#cue-export-departments input[value="light"]').uncheck();await page.locator('#cue-export-generate').click();await expect(page.locator('#cue-pdf-status')).toContainText('bereit');
 expect(await page.evaluate(()=>JSON.stringify((window as any).cuePdfDefinition))).not.toContain('Szene 04 aktivieren');
});

test("concurrent GO and plan edits reject stale changes; solo runs and imports stay tenant scoped",async({asA,asLimitedA,playwright,tenants})=>{
 const {BASE_URL}=await import("../env"),secondContext=await playwright.request.newContext({baseURL:BASE_URL});
 const second=await newSession(secondContext,tenants.a.users.full.email,tenants.password);
 const {a,b}=tenants,d=await setup(asA,a.projectId),secondState=await read(second,a.projectId);const p=plan();
 const edits=await Promise.all([write(asA,a.projectId,d.csrf,'save',{revision:d.data.plan.revision,plan:p}),write(second,a.projectId,secondState.csrf,'save',{revision:d.data.plan.revision,plan:{...p,cues:[...p.cues].reverse()}})]);
 expect(edits.filter(r=>r.result)).toHaveLength(1);expect(edits.filter(r=>r.error?.code==='CONFLICT')).toHaveLength(1);
 const latest=await setup(asA,a.projectId),limited=await read(asLimitedA,a.projectId);
 expect(await write(asLimitedA,a.projectId,limited.csrf,'start',{name:'Nicht erlaubt',mode:'shared',kind:'show',planRevision:latest.data.plan.revision})).toMatchObject({error:{code:'AUTH-ERROR'}});
 const solo=await write(asA,a.projectId,d.csrf,'start',{name:'Privatprobe',mode:'solo',kind:'rehearsal',planRevision:latest.data.plan.revision});expect(solo).toMatchObject({result:true});const id=solo.response.operation.run;
 expect((await read(asLimitedA,a.projectId)).data.runs.some((r:any)=>r.id===id)).toBe(false);
 expect(await write(asLimitedA,a.projectId,limited.csrf,'check',{run:id,cue:'start',instruction:'mic',checked:true})).toMatchObject({error:{code:'NOT-FOUND'}});
 const payload={run:id,revision:1,current:'start',command:'go'},moves=await Promise.all([write(asA,a.projectId,d.csrf,'move',payload),write(second,a.projectId,secondState.csrf,'move',payload)]);
 expect(moves.filter(r=>r.result)).toHaveLength(1);expect(moves.filter(r=>r.error?.code==='CONFLICT')).toHaveLength(1);
 expect(await write(asA,a.projectId,d.csrf,'import',{source:b.projectId,revision:latest.data.plan.revision})).toMatchObject({error:{code:'NOT-FOUND'}});
 const unchanged=await asA.request.post(endpoint,{form:{projects_id:String(a.projectId),action:'data',known:(await read(asA,a.projectId)).data.syncToken}});expect(await unchanged.json()).toMatchObject({result:true,response:{unchanged:true}});await secondContext.dispose();
});

test("an in-flight import cannot discard new inline input",async({page,asA,tenants})=>{
 const {a}=tenants,d=await setup(asA,a.projectId),name='Import race '+key();expect(await write(asA,a.projectId,d.csrf,'template',{name,revision:d.data.plan.revision})).toMatchObject({result:true});
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.goto('/project/?id='+a.projectId+'#cue-planning-view');
 const planner=page.getByRole('region',{name:'Cue-Planung'});await expect(planner.locator('[data-cue]')).toHaveCount(2);await planner.locator('#cue-settings summary').click();await planner.locator('#cue-template').selectOption({label:name});
 let release:()=>void=()=>{};const delayed=new Promise<void>(resolve=>{release=resolve;});await page.route('**/api/projects/cues.php',async route=>{if(new URLSearchParams(route.request().postData()||'').get('action')==='import')await delayed;await route.continue();});
 await planner.locator('#cue-template-import').click();
 try{await expect(planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Cue-Titel',exact:true})).toBeDisabled();}finally{release();}
 await expect(planner.locator('[data-cue]')).toHaveCount(4);await expect(planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Cue-Titel',exact:true})).toBeEnabled();
});

test("imported ungrouped cues have the same order in planning, live snapshots and PDF source",async({asA,tenants})=>{
 const {a}=tenants,d=await read(asA,a.projectId),target=plan();target.cues=[target.cues[0]];
 expect(await write(asA,a.projectId,d.csrf,'save',{revision:d.data.plan.revision,plan:target})).toMatchObject({result:true});
 const sourceData=await read(asA,a.subProjectId),source=plan();source.groups=[];source.cues=[{...source.cues[1],group:null as any,title:'Ungruppiert – Schlusskontrolle'}];
 expect(await write(asA,a.subProjectId,sourceData.csrf,'save',{revision:sourceData.data.plan.revision,plan:source})).toMatchObject({result:true});
 const latest=await read(asA,a.projectId),imported=await write(asA,a.projectId,d.csrf,'import',{source:a.subProjectId,revision:latest.data.plan.revision});expect(imported).toMatchObject({result:true});
 expect(imported.response.data.plan.cues.map((c:any)=>c.title)).toEqual(['Ungruppiert – Schlusskontrolle','Songbeginn']);
 const run=await write(asA,a.projectId,d.csrf,'start',{name:'Importreihenfolge',mode:'solo',kind:'rehearsal',planRevision:imported.response.data.plan.revision});expect(run.response.data.run.plan.cues.map((c:any)=>c.title)).toEqual(['Ungruppiert – Schlusskontrolle','Songbeginn']);
});

test("typing during save retains the committed base revision when a later writer changes the plan",async({page,asA,tenants})=>{
 const {a}=tenants;await setup(asA,a.projectId);await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.goto('/project/?id='+a.projectId+'#cue-planning-view');
 const planner=page.getByRole('region',{name:'Cue-Planung'});await expect(planner.locator('[data-cue]')).toHaveCount(2);let release:()=>void=()=>{},seen:()=>void=()=>{};const delayed=new Promise<void>(r=>release=r),entered=new Promise<void>(r=>seen=r);let first=true;
 await page.route('**/api/projects/cues.php',async route=>{
  const body=new URLSearchParams(route.request().postData()||'');if(first&&body.get('action')==='save'){
   first=false;const response=await route.fetch(),original=await response.json();seen();await delayed;
   const latest=await read(asA,a.projectId),other=structuredClone(latest.data.plan);other.cues[1].notes='Fremde Bearbeitung unbedingt erhalten';
   expect(await write(asA,a.projectId,latest.csrf,'save',{revision:latest.data.plan.revision,plan:other})).toMatchObject({result:true});
   const newer=await read(asA,a.projectId);await route.fulfill({response,json:{...original,response:{...original.response,data:newer.data}}});
  }else await route.continue();
 });
 await planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Cue-Titel',exact:true}).fill('Erster gespeicherter Titel');await planner.locator('#cue-save').click();await entered;
 await planner.locator('[data-cue="start"]').getByRole('textbox',{name:'Cue-Titel',exact:true}).fill('Weitergetippter Entwurf');release();
 await expect(planner.locator('#cue-save')).toBeEnabled();await planner.locator('#cue-save').click();await expect(planner.getByRole('status')).toContainText('Speicherkonflikt');
 const saved=await read(asA,a.projectId);expect(saved.data.plan.cues[1].notes).toBe('Fremde Bearbeitung unbedingt erhalten');expect(saved.data.plan.cues[0].title).toBe('Erster gespeicherter Titel');
});

test("loss of project permission clears cached live cues and disables the controls",async({page,asA,tenants})=>{
 const {a}=tenants,d=await setup(asA,a.projectId);expect(await write(asA,a.projectId,d.csrf,'start',{name:'Rechteprüfung',mode:'solo',kind:'rehearsal',planRevision:d.data.plan.revision})).toMatchObject({result:true});
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.goto('/project/?id='+a.projectId+'#live-view');await page.getByRole('button',{name:'Cues',exact:true}).click();await expect(page.locator('#cue-current')).toContainText('Songbeginn');
 await page.route('**/api/projects/cues.php',route=>route.fulfill({json:{result:false,error:{code:'AUTH-ERROR',message:'Projektberechtigung entzogen'}}}));
 await page.evaluate(async()=>{try{await (window as any).AdamOperations.load('cues',true);}catch(_){}});
 await expect(page.locator('#cue-go')).toBeDisabled();await expect(page.locator('#cue-sync')).toContainText('Projektberechtigung entzogen');await expect(page.locator('#cue-current')).not.toContainText('Songbeginn');
});

test("a planning or optional checkbox conflict never blocks GO for a running snapshot",async({page,asA,tenants})=>{
 const {a}=tenants,d=await setup(asA,a.projectId);expect(await write(asA,a.projectId,d.csrf,'start',{name:'Unabhängiger Ablauf',mode:'solo',kind:'rehearsal',planRevision:d.data.plan.revision})).toMatchObject({result:true});
 await page.context().addCookies((await asA.request.storageState()).cookies);await cacheCdn(page.context());await page.goto('/project/?id='+a.projectId+'#live-view');await page.getByRole('button',{name:'Cues',exact:true}).click();await expect(page.locator('#cue-current')).toContainText('Songbeginn');
 await page.evaluate(()=>{const o=(window as any).AdamOperations,d=o.current('cues');o.enqueue('cues','save',{revision:0,plan:d.plan},'Veraltete Planung');o.enqueue('cues','check',{run:d.run.id,cue:'start',instruction:'missing',checked:true},'Nicht vorhandene optionale Anweisung');});
 await expect(page.locator('#cue-pending')).toContainText('Die Planung wurde geändert');await expect(page.locator('#cue-go')).toBeEnabled();await page.locator('#cue-go').click();
 await expect(page.locator('#cue-current')).toContainText('Refrain');await expect.poll(async()=>(await read(asA,a.projectId)).data.run.cursor).toBe('chorus');
});
