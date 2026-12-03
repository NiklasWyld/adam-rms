(() => {
    'use strict';
    const ops=window.AdamOperations,root=document.getElementById('cue-live'),get=name=>document.getElementById('cue-'+name);
    const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;el.className=cls;return el;};
    const button=(text,fn)=>{const b=node('button',text,'btn btn-default');b.type='button';b.onclick=fn;return b;};
    let lastGo=-Infinity,signature='',filterSignature='',runSignature='',selectedDepartments=ops.preference('cue-filter')||[],overview=Boolean(ops.preference('cue-overview')),wakeLock=null,wakeRequested=false,loading=false,runWasLoaded=false;
    function active(){return Boolean(document.querySelector('#live-view.active'))&&!document.getElementById('live-cues').hidden;}
    function fail(e){get('live-error').textContent=e.message;}
    function data(){return ops.snapshot('cues');}
    function enqueue(action,payload,label){try{get('live-error').textContent='';ops.enqueue('cues',action,{...payload,at:new Date().toISOString()},label);}catch(e){fail(e);}}
    function controllable(run){return run?.canControl&&!run.finished&&!ops.pending().some(o=>o.error&&o.code==='AUTH-CONTEXT'||o.type==='cues'&&o.error&&o.payload.run===run.id&&['move','finish'].includes(o.action));}
    function move(command,target){
        const run=data()?.run;if(!active()||!controllable(run))return;
        const now=performance.now();if(['go','skip'].includes(command)){if(now-lastGo<650)return;lastGo=now;setTimeout(render,650);}
        enqueue('move',{run:run.id,revision:run.revision,current:run.cursor,command,...(target?{target}:{})},'Cue '+({go:'GO',skip:'überspringen',back:'zurück',jump:'Sprung'}[command]||command));render();
    }
    function card(cue,run,current,caption,compact=false){
        const box=node('article','','cue-card'+(current?' current':''));
        if(!cue){box.append(node('h3',current?'Alle Cues durchlaufen':'Kein weiterer Cue'));return box;}
        if(compact){box.append(node('small',caption||'DANACH'),node('h3',cue.number+' · '+cue.title),node('p',cue.trigger||'Nach Regie / auf Sicht'));return box;}
        const plan=run.plan,group=plan.groups.find(g=>g.id===cue.group),index=plan.cues.indexOf(cue);
        box.append(node('div',(caption||(current?'ALS NÄCHSTES · GO':'DANACH'))+' · '+(index+1)+' / '+plan.cues.length,'small'),node('div',group?.title||'Ohne Programmpunkt','font-weight-bold'),node('h3',cue.number+' · '+cue.title,'cue-number'));
        box.dataset.cue=cue.id;
        box.append(node('p','Auslöser: '+(cue.trigger||'Nach Regie / auf Sicht'),'cue-trigger'));
        if(cue.standby)box.append(node('p','Standby: '+cue.standby,'cue-standby'));
        const instructions=cue.instructions.filter(i=>!selectedDepartments.length||selectedDepartments.includes(i.department));
        if(!instructions.length)box.append(node('p',cue.instructions.length?'Keine Anweisung für deine Gewerke. Gemeinsame Cue-Position bleibt unverändert.':'Keine technischen Anweisungen.','small'));
        for(const instruction of instructions){
            const department=plan.departments.find(d=>d.id===instruction.department),line=node('div','','cue-live-instruction');line.style.setProperty('--cue-color',department?.color||'#626a73');
            const check=node('input');check.type='checkbox';check.id='cue-check-'+ops.key()+'-'+instruction.id;check.checked=Boolean(run.checks[instruction.id]?.checked);check.disabled=Boolean(run.finished)||!data().permissions.operate;
            check.setAttribute('aria-label',(department?.name||'Gewerk')+': '+instruction.text);
            line.dataset.checked=String(check.checked);check.onchange=()=>enqueue('check',{run:run.id,cue:cue.id,instruction:instruction.id,checked:check.checked},'Cue-Anweisung abhaken');
            const label=node('label');label.htmlFor=check.id;label.append(node('strong',department?.name||'Gewerk'),node('span',instruction.text));
            if(instruction.responsible||instruction.notes)label.append(node('div',[instruction.responsible,instruction.notes].filter(Boolean).join(' · '),'small'));
            line.append(check,label);box.append(line);
        }
        if(cue.notes)box.append(node('p','Bemerkung: '+cue.notes,'small'));
        const result=run.results[cue.id];if(result)box.append(node('p',(result.status==='done'?'Zuletzt erledigt':'Zuletzt übersprungen')+' · '+formatTime(result.time)+(result.pending?' · noch nicht synchronisiert':''),'small'));
        return box;
    }
    const formatTime=value=>value?new Date(value.includes('T')?value:value.replace(' ','T')+'Z').toLocaleString('de-DE',{timeZone:ops.config.timeZone}):'';
    function renderPending(){
        const pending=ops.pending().filter(o=>o.type==='cues'),fragment=document.createDocumentFragment();
        for(const op of pending.filter(o=>o.error)){
            const box=node('div','','cue-warning');box.setAttribute('role','alert');
            box.append(node('strong',op.label),node('p',op.error),node('p','Die ausstehende Aktion wird nicht automatisch auf eine andere Cue-Position übertragen.'));
            if(op.action==='move')box.append(node('p','Ursprünglicher Cue: '+(data()?.run?.plan.cues.find(c=>c.id===op.payload.current)?.number||op.payload.current||'Ende')));
            if(op.code!=='CONFLICT')box.append(button('Erneut versuchen',()=>ops.retry(op.id)));
            box.append(button('Aktion verwerfen und aktuellen Stand verwenden',()=>{if(confirm('Ausstehende Aktion verwerfen? Die lokal ausgeführte Handlung bleibt deine Verantwortung.')){ops.discard(op.id);void ops.load('cues',true).catch(fail);}}));fragment.append(box);
        }
        get('pending').replaceChildren(fragment);
        const age=Date.now()-ops.cachedAt('cues'),stale=age>8000||!navigator.onLine||Boolean(ops.readError('cues')),run=data()?.run;
        get('sync').className=stale||pending.length?'cue-warning':'small';
        get('sync').textContent=pending.length?pending.length+' Änderungen ausstehend'+(stale?' · kein verlässlicher gemeinsamer Stand':' · lokal vorgemerkt'):
            stale?(run?.mode==='shared'?'VERBINDUNG UNBESTÄTIGT – andere Techniker sehen möglicherweise einen anderen Stand.':'Offline / Abgleich ausstehend – letzter gespeicherter Stand'):'Abgeglichen · '+(run?.mode==='shared'?'gemeinsamer Ablauf':'eigener Ablauf');
    }
    function render(){
        const state=data();if(!state){
            get('sync').textContent=ops.readError('cues')||'Cue-Liste wird geladen …';get('sync').className='cue-warning';
            for(const id of ['go','back','skip','jump','finish','history'])get(id).disabled=true;
            get('start').querySelector('button').disabled=true;get('run-export').hidden=true;
            get('current').replaceChildren();get('next').replaceChildren();get('overview').replaceChildren();get('event-log').replaceChildren();
            return;
        }
        renderPending();const run=state.run,plan=run?.plan||state.plan;
        if(run&&!runWasLoaded){get('live-settings').open=false;runWasLoaded=true;}
        const runs=JSON.stringify([state.runs,run?.id]);
        if(runs!==runSignature){runSignature=runs;const options=state.runs.map(r=>new Option(r.name+' · '+(r.kind==='rehearsal'?'Probe':'Aufführung')+' · '+(r.mode==='shared'?'Gemeinsam':'Eigenständig')+(r.finished?' · abgeschlossen':''),r.id));get('run').replaceChildren(...options);if(run)get('run').value=String(run.id);}
        get('run-mode').querySelector('[value="shared"]').disabled=!state.permissions.control;
        get('start').querySelector('button').disabled=!state.permissions.operate||!state.plan.cues.length||!navigator.onLine||ops.pending().some(o=>o.type==='cues'&&o.action==='start')||state.plan.revision!==ops.current('cues')?.plan.revision;
        const fs=JSON.stringify([plan.departments,selectedDepartments]);
        if(fs!==filterSignature){filterSignature=fs;get('filters').replaceChildren(...plan.departments.map(d=>{const label=node('label'),check=node('input');check.type='checkbox';check.checked=!selectedDepartments.length||selectedDepartments.includes(d.id);check.setAttribute('aria-label',d.name+' anzeigen');label.style.setProperty('--cue-color',d.color);label.append(check,document.createTextNode(' '+d.name));check.onchange=()=>{const current=selectedDepartments.length?selectedDepartments.slice():plan.departments.map(d=>d.id);selectedDepartments=check.checked?[...new Set([...current,d.id])]:current.filter(id=>id!==d.id);if(!selectedDepartments.length)selectedDepartments=['__none__'];ops.preference('cue-filter',selectedDepartments);signature='';render();};return label;}),button('Alle Gewerke',()=>{selectedDepartments=[];ops.preference('cue-filter',[]);signature='';render();}));}
        const control=controllable(run),ids=run?.plan.cues.map(c=>c.id)||[],index=ids.indexOf(run?.cursor);
        get('go').disabled=!control||!run?.cursor||performance.now()-lastGo<650;get('back').disabled=!control||index===0;get('skip').disabled=!control||!run?.cursor||performance.now()-lastGo<650;get('jump').disabled=!control;get('finish').disabled=!control;
        get('history').disabled=!run;
        get('run-export').hidden=!run;if(run){const url=new URL(ops.config.endpoints.cues,location.href);url.pathname=url.pathname.replace(/\/api\/projects\/cues\.php$/,'/project/cueExport.php');url.search=new URLSearchParams({id:String(ops.config.project),run:String(run.id)});get('run-export').href=url.href;}
        get('run-info').textContent=run?run.name+' · '+(run.kind==='rehearsal'?'Probe':'Aufführung')+' · '+(run.mode==='shared'?'Gemeinsam':'Eigenständig')+(run.finished?' · abgeschlossen':!run.canControl?' · Du beobachtest':' · Du führst den Ablauf'):'Probe oder Aufführung starten oder eine Durchführung fortsetzen.';
        get('run-meta').textContent=run?run.name+' · '+(run.kind==='rehearsal'?'Probe':'Aufführung')+' · '+(Math.max(0,index)+1)+' / '+run.plan.cues.length+' Cues · Planstand '+run.plan.revision+' · '+(run.mode==='shared'?'Gemeinsam; Ablaufleiter #'+run.owner:'Eigenständig')+(run.finished?' · abgeschlossen am '+formatTime(run.finished):!run.canControl?' · Du beobachtest den Ablauf':' · Du steuerst den Ablauf')+(run.plan.revision!==state.plan.revision?' · Planung inzwischen geändert; diese Durchführung behält ihren Planstand.':''): 'Noch keine Durchführung gestartet. Planung und Durchführungsstände werden getrennt gespeichert.';
        const sig=JSON.stringify([run,selectedDepartments,overview,state.permissions.operate]);if(sig===signature)return;signature=sig;
        get('controls').hidden=!run||Boolean(run.finished);const latest=run?.plan.cues.find(c=>c.id===run.lastExecuted);get('previous').textContent=latest?'Zuletzt ausgeführt: '+latest.number+' · '+latest.title+(run.results[latest.id].pending?' · noch nicht synchronisiert':''):'';
        get('focus').hidden=overview;get('overview').hidden=!overview;get('view-toggle').textContent=overview?'Fokusansicht':'Gesamtübersicht';
        get('current').replaceChildren(run?card(run.plan.cues[index],run,true):node('p','Durchführung oben starten oder fortsetzen.'));get('next').replaceChildren(...(run?[card(run.plan.cues[index>=0?index+1:run.plan.cues.length],run,false,undefined,true)]:[]));
        const oldTarget=get('jump-target').value;get('jump-target').replaceChildren(...(run?run.plan.cues.map(c=>new Option(c.number+' · '+c.title,c.id)):[]));if(ids.includes(oldTarget))get('jump-target').value=oldTarget;
        if(overview&&run){const fragment=document.createDocumentFragment();for(const cue of run.plan.cues){const row=node('div','','cue-overview-row'),result=run.results[cue.id];row.setAttribute('aria-current',String(cue.id===run.cursor));row.append(node('span',(run.plan.groups.find(g=>g.id===cue.group)?.title?run.plan.groups.find(g=>g.id===cue.group).title+' · ':'')+cue.number+' · '+cue.title+' · '+(cue.id===run.cursor?'ANSTEHEND':result?result.status==='done'?'Erledigt':'Übersprungen':'Offen')));const b=button('Details',()=>{const details=row.querySelector('article');if(details)details.remove();else row.append(card(cue,run,cue.id===run.cursor,cue.id===run.cursor?'ANSTEHEND':result?(result.status==='done'?'ERLEDIGT':'ÜBERSPRUNGEN'):'OFFEN'));});row.append(b);fragment.append(row);}get('overview').replaceChildren(fragment);}
    }
    get('go').onclick=()=>move('go');get('skip').onclick=()=>move('skip');get('back').onclick=()=>move('back');get('jump').onclick=()=>{if(confirm('Zu diesem Cue springen? Die bisherigen Ereignisse bleiben im Verlauf erhalten.'))move('jump',get('jump-target').value);};
    get('finish').onclick=()=>{const run=data()?.run;if(controllable(run)&&confirm('Durchführung abschließen? Für weitere Proben oder Aufführungen eine neue Durchführung starten.'))enqueue('finish',{run:run.id,revision:run.revision},'Cue-Durchführung abschließen');};
    get('start').onsubmit=e=>{e.preventDefault();const state=data();if(ops.pending().some(o=>o.type==='cues'&&o.action==='start'))return;if(!navigator.onLine)return fail(new Error('Eine neue Durchführung benötigt eine Verbindung. Bereits geladene Durchführungen bleiben offline bedienbar.'));enqueue('start',{name:get('run-name').value,mode:get('run-mode').value,kind:get('run-kind').value,planRevision:state.plan.revision},'Cue-Durchführung starten');get('live-settings').open=false;};
    get('resume').onclick=async()=>{if(!get('run').value)return;if(ops.pending().some(o=>o.type==='cues'))return fail(new Error('Zuerst ausstehende Cue-Änderungen synchronisieren oder prüfen.'));ops.preference('cue-run',Number(get('run').value));signature='';try{await ops.load('cues');get('live-settings').open=false;get('event-log').replaceChildren();}catch(e){fail(e);}};
    get('view-toggle').onclick=()=>{overview=!overview;ops.preference('cue-overview',overview);render();};
    get('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(root.requestFullscreen)await root.requestFullscreen();else throw new Error('Vollbild wird von diesem Browser nicht unterstützt.');}catch(e){fail(e);}};
    async function releaseWake(){if(wakeLock){await wakeLock.release();wakeLock=null;}}
    async function keepAwake(){if(!wakeRequested||!active()||document.hidden)return releaseWake();if(wakeLock&&!wakeLock.released)return;try{if(!navigator.wakeLock)throw new Error('Display-Wachhalten wird von diesem Browser nicht unterstützt.');wakeLock=await navigator.wakeLock.request('screen');get('awake-status').textContent='Display bleibt wach';wakeLock.addEventListener('release',()=>{wakeLock=null;get('awake-status').textContent='Display-Wachhalten beendet';});}catch(e){get('awake-status').textContent=e.message;}}
    get('awake').onchange=()=>{wakeRequested=get('awake').checked;void keepAwake();};document.addEventListener('visibilitychange',()=>{void keepAwake();if(!document.hidden&&active())void refresh();});
    get('history').onclick=async()=>{const run=data()?.run;if(!run)return;try{const body=new URLSearchParams({projects_id:String(ops.config.project),action:'history',payload:JSON.stringify({run:run.id})});const r=await fetch(ops.config.endpoints.cues,{method:'POST',credentials:'same-origin',cache:'no-store',body});const result=await r.json();if(!result.result)throw new Error(result.error?.message||'Verlauf konnte nicht geladen werden.');get('event-log').replaceChildren(...result.response.events.map(event=>{const value=JSON.parse(event.data),cue=run.plan.cues.find(c=>c.id===value.before);return node('p',formatTime(event.time)+' · '+({go:'GO',skip:'Übersprungen',back:'Zurück',jump:'Sprung / Korrektur',check:'Anweisung',finish:'Abgeschlossen'}[event.action]||event.action)+' · '+(cue?cue.number+' '+cue.title:'Ende')+' · Benutzer #'+event.user+(value.at?' · Bedienzeit '+formatTime(value.at):''));}));}catch(e){fail(e);}};
    document.addEventListener('keydown',e=>{if(!active()||e.repeat||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,button,[contenteditable=true],.modal'))return;if(e.code==='Space'){e.preventDefault();move('go');}else if(e.altKey&&e.key==='ArrowLeft'){e.preventDefault();move('back');}});
    async function refresh(){if(loading)return;loading=true;try{await ops.load('cues',true);}catch(_){renderPending();}finally{loading=false;}}
    window.addEventListener('adamrms:operation-saved',e=>{if(e.detail.type==='cues'&&e.detail.result.operation?.run){ops.preference('cue-run',e.detail.result.operation.run);signature='';}render();});
    $(document).on('shown.bs.tab','#nav-bar a',()=>{if(active())void refresh();else void releaseWake();});
    document.querySelector('[data-live-panel="cues"]').addEventListener('click',()=>{render();void refresh();void keepAwake();});
    window.addEventListener('online',()=>void refresh());window.addEventListener('offline',render);window.addEventListener('pagehide',()=>void releaseWake());
    ops.subscribe(render);render();setInterval(()=>{if(active()){render();void refresh();}},2000);setInterval(()=>{if(active())render();},900);
})();
