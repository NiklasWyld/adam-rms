(() => {
    'use strict';
    const ops = window.AdamOperations, root = document.getElementById('cue-planning'), get = name => document.getElementById('cue-' + name);
    const node = (tag, text = '', cls = '') => { const el = document.createElement(tag); el.textContent = text; el.className = cls; return el; };
    const button = (text, fn, label = text) => { const b = node('button', text, 'btn btn-default'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.onclick = fn; return b; };
    let plan, dirty = false, editable = false, signature = '', selected = new Set(), drag = null, saveTimer = null;
    const draft = ops.preference('cue-draft'), openCues = new Set();
    const fail = e => { get('plan-error').textContent = e.message; };
    function changed() { dirty = true; ops.preference('cue-draft', plan); status(); scheduleSave(); }
    function completeDraft() {
        return plan && plan.departments.every(d => d.name.trim()) && plan.groups.every(g => g.title.trim()) && plan.cues.every(c => c.number.trim() && c.title.trim() && c.instructions.every(i => i.text.trim()));
    }
    function scheduleSave() { clearTimeout(saveTimer); if (ops.preference('cue-autosave') === false) return; saveTimer = setTimeout(() => { if (completeDraft() && !ops.pending().some(o => o.code === 'AUTH-CONTEXT' || o.type === 'cues' && ['save','import'].includes(o.action) && o.error)) get('save').click(); }, 1800); }
    function selectionStatus() { get('batch-tools').hidden = !selected.size; }
    function status() {
        const pending = ops.pending().filter(o => o.type === 'cues' && o.action === 'save');
        get('plan-status').textContent = ops.pending().some(o=>o.type==='cues'&&o.action==='import'&&!o.error) ? 'Übernahme ausstehend – Bearbeitung kurz gesperrt' : pending.some(o => o.error) ? 'Speicherkonflikt – Entwurf bleibt erhalten' : pending.length ? 'Speicherung ausstehend' : dirty ? (!completeDraft() ? 'Entwurf gesichert · leere Pflichtfelder ergänzen' : ops.preference('cue-autosave') === false ? 'Ungespeicherter Entwurf auf diesem Gerät' : 'Entwurf auf diesem Gerät · automatische Speicherung folgt') : 'Gespeicherter Stand ' + (plan?.revision || 0);
        get('save').disabled = !editable || !dirty || Boolean(pending.length);
    }
    function input(object, field, label, multiline = false, limit = 300) {
        const el = node(multiline ? 'textarea' : 'input'); el.value = object[field] || ''; el.setAttribute('aria-label', label); el.placeholder=label; el.maxLength = limit; el.disabled = !editable;
        if (multiline) el.rows = 2;
        el.addEventListener('input', () => { object[field] = el.value; changed(); }); return el;
    }
    function selectGroup(cue) {
        const select = node('select'); select.setAttribute('aria-label','Programmpunkt für ' + cue.number); select.append(new Option('Ohne Programmpunkt',''), ...plan.groups.map(g => new Option(g.title,g.id))); select.value = cue.group || ''; select.disabled = !editable;
        select.onchange = () => { cue.group = select.value || null; regroup(); changed(); render(); }; return select;
    }
    function regroup() {
        const result = [];
        for (const group of [null, ...plan.groups.map(g => g.id)]) result.push(...plan.cues.filter(c => c.group === group));
        plan.cues = result;
    }
    function nextNumber() { const n = Math.max(0,...plan.cues.map(c => /^\d+$/.test(c.number) ? Number(c.number) : 0)) + 1; return String(n).padStart(2,'0'); }
    function makeCue(group = null, after = null) {
        if (!editable) return;
        const cue = {id:ops.key(),number:nextNumber(),title:'Neuer Cue',group,trigger:'',standby:'',notes:'',instructions:[]};
        const index = after ? plan.cues.findIndex(c => c.id === after) + 1 : plan.cues.length; plan.cues.splice(index,0,cue); regroup(); changed(); render();
        const el = root.querySelector('[data-cue="' + cue.id + '"] [data-cue-title]'); el?.focus(); el?.select();
    }
    function cloneCue(cue) { const result = structuredClone(cue); result.id = ops.key(); result.number = nextNumber(); result.instructions.forEach(i => { i.id = ops.key(); }); return result; }
    function duplicate(cues) {
        for (const cue of cues) { const copy = cloneCue(cue); plan.cues.splice(plan.cues.indexOf(cue)+1,0,copy); }
        regroup(); changed(); render();
    }
    function duplicateGroup(group) {
        const copy = {...group,id:ops.key(),title:group.title + ' (Kopie)'};
        plan.groups.splice(plan.groups.indexOf(group)+1,0,copy);
        const originals = plan.cues.filter(c => c.group === group.id);
        for (const cue of originals) { const c = cloneCue(cue); c.group = copy.id; plan.cues.push(c); }
        regroup(); changed(); render();
    }
    function moveGroup(id, target) {
        const from = plan.groups.findIndex(g => g.id === id), to = plan.groups.findIndex(g => g.id === target);
        if (from < 0 || to < 0) return;
        plan.groups.splice(to,0,plan.groups.splice(from,1)[0]); regroup(); changed(); render();
    }
    function moveCue(id, targetId, targetGroup) {
        const from = plan.cues.findIndex(c => c.id === id); if (from < 0 || id === targetId) return;
        const cue = plan.cues.splice(from,1)[0]; cue.group = targetGroup || null;
        const to = targetId ? plan.cues.findIndex(c => c.id === targetId) : plan.cues.length;
        plan.cues.splice(to < 0 ? plan.cues.length : to,0,cue); regroup(); changed(); render();
    }
    function dragHandle(row, type, id, label) {
        const handle = node('span','↕','cue-drag'); handle.title=label+' ziehen'; handle.setAttribute('aria-label',label+' ziehen'); handle.draggable = editable;
        handle.addEventListener('dragstart',e => { drag={type,id};e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id); });
        row.addEventListener('dragover', e => { if (drag && editable) e.preventDefault(); });
        row.addEventListener('drop',e => { e.preventDefault();if (!drag || !editable) return; if (drag.type === 'group' && type === 'group') moveGroup(drag.id,id); else if (drag.type === 'cue') moveCue(drag.id,type === 'cue' ? id : null,type === 'group' ? id : plan.cues.find(c=>c.id===id)?.group); drag=null; });
        return handle;
    }
    function instructionEditor(cue, instruction) {
        const div = node('div','','cue-instruction-edit'), department = plan.departments.find(d => d.id === instruction.department);
        div.style.setProperty('--cue-color',department?.color || '#626a73');
        const select = node('select'); select.setAttribute('aria-label','Gewerk'); select.disabled = !editable; select.append(...plan.departments.map(d=>new Option(d.name,d.id))); select.value = instruction.department;
        select.onchange = () => { instruction.department = select.value; div.style.setProperty('--cue-color',plan.departments.find(d=>d.id===select.value).color); changed(); };
        const remove=button('×',()=>{cue.instructions=cue.instructions.filter(i=>i.id!==instruction.id);changed();render();},'Anweisung löschen');remove.disabled=!editable;
        div.append(select,input(instruction,'text','Technische Anweisung',true,4000),remove);
        const details = node('details'); details.append(node('summary','Verantwortlich / Hinweis'),input(instruction,'responsible','Verantwortlich',false,160),input(instruction,'notes','Hinweis zur Anweisung',true,2000)); div.append(details); return div;
    }
    function cueRow(cue) {
        const row = node('tr'); row.dataset.cue = cue.id;row.classList.toggle('cue-expanded',openCues.has(cue.id));
        const check = node('input'); check.type='checkbox';check.checked=selected.has(cue.id);check.setAttribute('aria-label','Cue '+cue.number+' auswählen');check.onchange=()=>{check.checked?selected.add(cue.id):selected.delete(cue.id);selectionStatus();};
        const title = input(cue,'title','Cue-Titel'); title.dataset.cueTitle='';
        const preview=node('div','','cue-mobile-summary');const refreshPreview=()=>{preview.replaceChildren();if(cue.trigger)preview.append(node('p',cue.trigger));for(const instruction of cue.instructions){const d=plan.departments.find(d=>d.id===instruction.department),line=node('p', (d?.name||'Gewerk')+': '+instruction.text);line.style.borderLeft='3px solid '+(d?.color||'#626a73');preview.append(line);}if(cue.notes)preview.append(node('small',cue.notes));};refreshPreview();
        const actions=node('div','','cue-row-actions');
        const up = () => {const i=plan.cues.indexOf(cue);if(i>0)moveCue(cue.id,plan.cues[i-1].id,plan.cues[i-1].group);};
        const down = () => {const i=plan.cues.indexOf(cue);if(i<plan.cues.length-1){const next=plan.cues[i+1];[plan.cues[i],plan.cues[i+1]]=[next,cue];cue.group=next.group;regroup();changed();render();}};
        const edit=button('Bearbeiten',()=>{if(openCues.has(cue.id))openCues.delete(cue.id);else openCues.add(cue.id);row.classList.toggle('cue-expanded',openCues.has(cue.id));edit.textContent=openCues.has(cue.id)?'Fertig':'Bearbeiten';refreshPreview();});edit.classList.add('cue-mobile-edit');edit.textContent=openCues.has(cue.id)?'Fertig':'Bearbeiten';
        actions.append(edit,dragHandle(row,'cue',cue.id,'Cue'),button('↑',up,'Cue nach oben'),button('↓',down,'Cue nach unten'),button('+ danach',()=>makeCue(cue.group,cue.id)),button('Kopie',()=>duplicate([cue]),'Cue duplizieren'),button('×',()=>{if(confirm('Cue '+cue.number+' aus der Planung löschen?')){plan.cues=plan.cues.filter(c=>c!==cue);selected.delete(cue.id);changed();render();}},'Cue löschen'));
        const instructions=node('div'); instructions.append(...cue.instructions.map(i=>instructionEditor(cue,i)));
        const add=button('+ Anweisung',()=>{if(!plan.departments.length)return;cue.instructions.push({id:ops.key(),department:plan.departments[0].id,text:'',responsible:'',notes:''});changed();render();const last=root.querySelector('[data-cue="'+cue.id+'"] .cue-instruction-edit:last-of-type textarea');last?.focus();});add.disabled=!editable;instructions.append(add);
        for(const content of [check,input(cue,'number','Cue-Nummer',false,32),[title,selectGroup(cue),preview],[input(cue,'trigger','Auslöser',true,2000),input(cue,'standby','Standby',true,2000)],instructions,input(cue,'notes','Bemerkungen',true,4000),actions]){const td=node('td');Array.isArray(content)?td.append(...content):td.append(content);row.append(td);}
        const more=node('details'),menu=node('summary','Mehr');more.append(menu);for(const b of [...actions.children])if(!b.textContent.includes('+ danach')&&b.tagName==='BUTTON'&&!b.classList.contains('cue-mobile-edit'))more.append(b);actions.append(more);
        [...row.children].forEach((td,i)=>td.dataset.label=['Auswahl','Nr.','Cue / Programmpunkt','Auslöser / Standby','Technische Anweisungen','Bemerkungen','Aktionen'][i]);
        actions.querySelectorAll('button').forEach(b=>b.disabled=!editable);return row;
    }
    function groupRow(group) {
        const row=node('tr','','cue-group');row.dataset.group=group.id;
        const head=node('td');head.colSpan=6;head.append(input(group,'title','Programmpunkt-Titel'));
        const actions=node('td'),box=node('div','','cue-row-actions');
        box.append(dragHandle(row,'group',group.id,'Programmpunkt'),button('+ Cue',()=>makeCue(group.id)),button('Kopie',()=>duplicateGroup(group),'Programmpunkt duplizieren'),button('↑',()=>{const i=plan.groups.indexOf(group);if(i>0)moveGroup(group.id,plan.groups[i-1].id);},'Programmpunkt nach oben'),button('↓',()=>{const i=plan.groups.indexOf(group);if(i<plan.groups.length-1)moveGroup(group.id,plan.groups[i+1].id);},'Programmpunkt nach unten'),button('×',()=>{if(confirm('Programmpunkt einschließlich seiner Cues löschen?')){plan.groups=plan.groups.filter(g=>g!==group);plan.cues=plan.cues.filter(c=>c.group!==group.id);changed();render();}},'Programmpunkt löschen'));
        const more=node('details'),menu=node('summary','Mehr');more.append(menu);for(const b of [...box.children])if(b.tagName==='BUTTON'&&b.textContent!=='+ Cue')more.append(b);box.append(more);box.querySelectorAll('button').forEach(b=>b.disabled=!editable);actions.append(box);row.append(head,actions);return row;
    }
    function render() {
        if(!plan)return;
        selected=new Set([...selected].filter(id=>plan.cues.some(c=>c.id===id)));
        const scroll=root.querySelector('.cue-scroll'),top=scroll.scrollTop,left=scroll.scrollLeft,rows=document.createDocumentFragment();
        for(const cue of plan.cues.filter(c=>!c.group))rows.append(cueRow(cue));
        for(const group of plan.groups){rows.append(groupRow(group));for(const cue of plan.cues.filter(c=>c.group===group.id))rows.append(cueRow(cue));}
        get('plan-rows').replaceChildren(rows);scroll.scrollTop=top;scroll.scrollLeft=left;
        get('batch-group').replaceChildren(new Option('Ohne Programmpunkt',''),...plan.groups.map(g=>new Option(g.title,g.id)));
        get('departments').replaceChildren(...plan.departments.map(d=>{const label=node('label');label.style.borderBottom='3px solid '+d.color;const color=input(d,'color','Gewerkefarbe',false,7);color.type='color';color.oninput=()=>{d.color=color.value;label.style.borderBottom='3px solid '+d.color;changed();};label.append(input(d,'name','Gewerkename',false,80),color);return label;}));
        get('edit-tools').hidden=!editable;get('settings').hidden=!editable;selectionStatus();status();
    }
    function receive() {
        const data=ops.snapshot('cues');if(!data){if(ops.readError('cues')){editable=false;get('plan-status').textContent=ops.readError('cues');get('plan-rows').replaceChildren();get('edit-tools').hidden=true;get('settings').hidden=true;}return;}
        const wasEditable=editable;
        editable=data.permissions.edit&&!ops.pending().some(o=>o.type==='cues'&&o.action==='import'&&!o.error);
        const next=JSON.stringify(data.plan);
        if(!plan){plan=structuredClone(draft || data.plan);dirty=Boolean(draft);render();}
        else if(!dirty && signature!==next && !ops.pending().some(o=>o.type==='cues'&&o.action==='save')){plan=structuredClone(data.plan);render();}
        if(wasEditable!==editable&&plan)render();
        signature=next;
        if(!editable){get('edit-tools').hidden=true;get('settings').hidden=true;root.querySelectorAll('input,textarea,select,tbody button').forEach(el=>el.disabled=true);}
        const oldTemplate=get('template').value,oldSource=get('source').value;
        get('template').replaceChildren(new Option('Vorlage wählen',''),...data.templates.map(t=>new Option(t.name,t.id)));get('template').value=oldTemplate;
        get('source').replaceChildren(new Option('Projekt wählen',''),...data.projects.filter(p=>Number(p.id)!==ops.config.project).map(p=>new Option(p.name,p.id)));get('source').value=oldSource;status();
    }
    function enqueue(action,payload,label){try{get('plan-error').textContent='';ops.enqueue('cues',action,payload,label);}catch(e){fail(e);}}
    get('add').onclick=()=>makeCue();
    get('group-add').onclick=()=>{plan.groups.push({id:ops.key(),title:'Neuer Programmpunkt'});changed();render();root.querySelector('.cue-group:last-child input')?.focus();};
    get('department-add').onclick=()=>{if(plan.departments.length>=40)return fail(new Error('Höchstens 40 Gewerke.'));plan.departments.push({id:ops.key(),name:'Neues Gewerk',color:'#626a73'});changed();render();};
    get('save').onclick=()=>{if(!editable||!dirty||ops.pending().some(o=>o.type==='cues'&&o.action==='save'))return;if(!completeDraft())return fail(new Error('Bitte Cue-Nummer, Bezeichnung und leere technische Anweisungen ergänzen.'));enqueue('save',{revision:plan.revision,plan:structuredClone(plan)},'Cue-Plan speichern');};
    get('reload').onclick=async()=>{if(dirty&&!confirm('Lokalen Entwurf verwerfen und gespeicherten Plan laden?'))return;try{const data=await ops.load('cues');plan=structuredClone(data.plan);dirty=false;ops.preference('cue-draft',null);get('plan-error').textContent='';render();}catch(e){fail(e);}};
    get('select-all').onchange=e=>{selected=e.target.checked?new Set(plan.cues.map(c=>c.id)):new Set();render();};
    get('batch-duplicate').onclick=()=>duplicate(plan.cues.filter(c=>selected.has(c.id)));
    get('batch-delete').onclick=()=>{if(selected.size&&confirm(selected.size+' ausgewählte Cues löschen?')){plan.cues=plan.cues.filter(c=>!selected.has(c.id));selected.clear();changed();render();}};
    get('batch-move').onclick=()=>{for(const c of plan.cues)if(selected.has(c.id))c.group=get('batch-group').value||null;regroup();changed();render();};
    get('renumber').onclick=()=>{if(confirm('Alle Cue-Nummern ab 01 neu vergeben? Individuelle Nummern werden ersetzt.')){plan.cues.forEach((c,i)=>c.number=String(i+1).padStart(2,'0'));changed();render();}};
    get('template-save').onclick=()=>{if(dirty)return fail(new Error('Zuerst den Plan speichern.'));enqueue('template',{revision:plan.revision,name:get('template-name').value},'Cue-Vorlage speichern');};
    get('template-delete').onclick=()=>{if(get('template').value&&confirm('Diese Vorlage löschen?'))enqueue('deleteTemplate',{template:Number(get('template').value)},'Cue-Vorlage löschen');};
    function importFrom(field){if(dirty)return fail(new Error('Zuerst Änderungen speichern.'));const value=get(field==='template'?'template':'source').value;if(value)enqueue('import',{revision:plan.revision,[field]:Number(value)},'Cues übernehmen');}
    get('template-import').onclick=()=>importFrom('template');get('source-import').onclick=()=>importFrom('source');
    get('open-live').onclick=()=>{if(dirty&&completeDraft())get('save').click();ops.preference('panel','cues');$('#nav-bar a[href="#live-view"]').tab('show');document.querySelector('[data-live-panel="cues"]').click();};
    root.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||!editable)return;if(e.key==='Enter'){e.preventDefault();makeCue();}else if(e.key.toLowerCase()==='s'){e.preventDefault();get('save').click();}});
    window.addEventListener('adamrms:operation-saved',e=>{if(e.detail.type!=='cues')return;if(e.detail.action==='save'){
        const saved=e.detail.result.data.plan;
        // Further typing while a save is in flight remains a new draft.
        const sent=structuredClone(e.detail.payload.plan);delete sent.revision;delete sent.updated;
        const current=structuredClone(plan);delete current.revision;delete current.updated;
        plan.revision=e.detail.result.operation.revision;dirty=JSON.stringify(sent)!==JSON.stringify(current);ops.preference('cue-draft',dirty?plan:null);if(!dirty){plan.updated=saved.updated;signature=JSON.stringify(saved);}else scheduleSave();status();
    }else if(e.detail.action==='import'){plan=structuredClone(e.detail.result.data.plan);dirty=false;render();}});
    const autoLabel=node('label',''),auto=node('input');auto.type='checkbox';auto.checked=ops.preference('cue-autosave')!==false;auto.onchange=()=>{ops.preference('cue-autosave',auto.checked);if(auto.checked&&dirty)scheduleSave();else clearTimeout(saveTimer);};autoLabel.append(auto,document.createTextNode(' Automatisch speichern'));get('settings').append(autoLabel);
    ops.subscribe(receive);receive();void ops.load('cues',true).catch(fail);
})();
