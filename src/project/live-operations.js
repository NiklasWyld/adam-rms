(() => {
    'use strict';
    const ops = window.AdamOperations, root = document.getElementById('live-workspace'), get = id => document.getElementById('live-' + id);
    const modal = $(get('quick-add')), form = get('quick-form');
    let editingTask = null, quickVersion = 0;
    let panel = ops.preference('panel') || 'overview', kind = 'task', signatures = new Map(), selected = new Set(), shown = [], opener, refreshing = false;
    const node = (tag, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };
    const button = (text, fn, cls = 'btn btn-default') => { const b = node('button', text, cls); b.type = 'button'; b.onclick = fn; return b; };
    const dateTime = value => value ? new Date(value).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
    const decodeComment = value => { const template = document.createElement('template'); template.innerHTML = value || ''; return template.content.textContent || ''; };
    const taskState = ops.preference('tasks') || {};
    for (const id of ['search', 'status']) if (taskState[id]) get('task-' + id).value = taskState[id];
    const same = (name, value) => { const next = JSON.stringify(value); if (signatures.get(name) === next) return true; signatures.set(name, next); return false; };
    function error(e) { get('status').textContent = e.message; }
    function showPanel(name) {
        if (!['overview', 'tasks', 'personnel', 'material', 'schedule', 'cues'].includes(name)) name = 'overview';
        panel = name; root.dataset.panel = name; get('quick-actions').open=name==='overview'; ops.preference('panel', name); root.classList.toggle('live-cue-active', name === 'cues');
        for (const pane of ['overview', 'tasks', 'personnel', 'material', 'schedule', 'cues']) get(pane).hidden = pane !== name;
        for (const tab of root.querySelectorAll('[data-live-panel]')) tab.setAttribute('aria-pressed', String(tab.dataset.livePanel === name));
        if (name === 'material') {
            if (ops.material) ops.material.mount(get('material'));
            else get('material').textContent = 'Die Materialansicht konnte nicht geladen werden. Bitte die Seite neu laden.';
        }
        render();
    }
    function taskUpdate(tasks, patch) {
        try { ops.enqueue('tasks', 'update', { items: tasks.map(t => ({ id: t.id, revision: t.revision, patch })) }, 'Aufgaben aktualisieren'); }
        catch (e) { error(e); }
    }
    function taskRow(task, data, compact = false) {
        const row = node('div', '', 'live-row' + (task.priority === 3 && task.status !== 'done' ? ' live-urgent' : '')); row.dataset.task = task.id; row.dataset.pending = Boolean(task.pending);
        if (!compact && data.permissions.edit) {
            const select = node('input'); select.type = 'checkbox'; select.checked = selected.has(task.id); select.disabled = Boolean(task.pending); select.setAttribute('aria-label', task.title + ' auswählen');
            select.onchange = () => { if (select.checked) selected.add(task.id); else selected.delete(task.id); get('task-batch').disabled = !selected.size; }; row.append(select);
        }
        const label = node('div', '', 'live-label'); label.append(node('strong', task.title));
        const details = [task.priority === 3 ? 'Dringend' : '', task.status === 'blocked' ? 'Blockiert' : '', task.assigneeName || 'Nicht zugewiesen', task.category, task.deadline ? 'Frist ' + dateTime(task.deadline) : [task.day, task.time].filter(Boolean).join(' ')].filter(Boolean);
        label.append(node('small', details.join(' · '), 'text-muted')); row.append(label);
        if (data.permissions.edit) {
            const done = button(task.status === 'done' ? 'Öffnen' : 'Erledigen', () => taskUpdate([task], { status: task.status === 'done' ? 'open' : 'done' }), task.status === 'done' ? 'btn btn-outline-secondary' : 'btn btn-outline-success');
            done.disabled = Boolean(task.pending); row.append(done);
            if (!compact) { const edit = button('Bearbeiten', () => quick('task', '', task)); edit.disabled = Boolean(task.pending); row.append(edit); }
        }
        return row;
    }
    function renderTasks() {
        const data = ops.snapshot('tasks'); if (!data) return;
        const person = get('task-person'), category = get('task-category');
        if (!same('task-options', [data.members, data.categories])) {
            const currentPerson = person.dataset.ready ? person.value : taskState.person || '', currentCategory = category.dataset.ready ? category.value : taskState.category || '';
            person.replaceChildren(new Option('Alle Personen', ''), new Option('Meine Aufgaben', 'mine'), ...data.members.map(m => new Option(m.name, m.id)));
            category.replaceChildren(new Option('Alle Kategorien', ''), ...data.categories.map(c => new Option(c, c)));
            person.value = currentPerson; category.value = currentCategory; person.dataset.ready = category.dataset.ready = '1';
        }
        const filters = Object.fromEntries(['search', 'status', 'person', 'category'].map(id => [id, get('task-' + id).value]));
        shown = data.tasks.filter(t => (filters.status === 'all' || (filters.status === 'done' ? t.status === 'done' : t.status !== 'done')) &&
            (!filters.person || t.assignee === (filters.person === 'mine' ? ops.config.user : Number(filters.person))) && (!filters.category || t.category === filters.category) &&
            (!filters.search || [t.title, t.description, t.assigneeName].join(' ').toLocaleLowerCase().includes(filters.search.toLocaleLowerCase()))).sort((a,b) => b.priority - a.priority || (a.deadline || '9999').localeCompare(b.deadline || '9999'));
        if (!same('task-list', [shown, [...selected], data.permissions.edit])) {
            const fragment = document.createDocumentFragment();
            for (const task of shown) fragment.append(taskRow(task, data));
            if (!shown.length) fragment.append(node('p', 'Keine Aufgaben für diese Auswahl.', 'live-empty'));
            get('task-list').replaceChildren(fragment);
        }
        get('task-batch').disabled = !data.permissions.edit || !selected.size;
        get('task-select').disabled = !data.permissions.edit || !shown.length;
    }
    function renderPersonnel() {
        const data = ops.snapshot('attendance'), target = get('personnel');
        if (!ops.config.crewView) { target.textContent = 'Keine Berechtigung zur Personalansicht.'; return; }
        if (!data || same('personnel', data.shifts)) return;
        const now = ops.config.now();
        const shifts = [...data.shifts].sort((a, b) => (a.end < now) - (b.end < now) || a.start.localeCompare(b.start));
        const fragment = document.createDocumentFragment();
        for (const shift of shifts) {
            const present = shift.attendance.filter(p => p.status === 'present').length, captured = shift.attendance.filter(p => p.status !== 'unknown').length;
            const b = button('', () => ops.attendance.open(shift.id), 'btn btn-default w-100 text-left mb-2'); b.dataset.liveShift = shift.id;
            b.append(node('strong', shift.title + (shift.deleted ? ' · Aus Planung entfernt' : '')), node('small', dateTime(shift.start) + ' – ' + dateTime(shift.end), 'd-block'), node('small', present + ' anwesend · ' + captured + '/' + shift.attendance.length + ' erfasst', 'd-block text-muted'));
            fragment.append(b);
        }
        if (!shifts.length) fragment.append(node('p', 'Noch keine Schichten geplant.', 'live-empty'));
        target.replaceChildren(fragment);
    }
    function renderOverview() {
        const tasks = ops.snapshot('tasks'), attendance = ops.config.crewView ? ops.snapshot('attendance') : null, material = ops.current('material'), comments = ops.snapshot('comments') || {notes:[],history:[]};
        const now = ops.config.now(), taskNow = ops.config.now(tasks?.timeZone);
        if (same('overview', [tasks?.tasks, attendance?.shifts, material?.items, comments, now.slice(0,16)])) return;
        const fragment = document.createDocumentFragment();
        function section(title) { const s = node('section', '', 'live-section'); s.append(node('h3', title)); fragment.append(s); return s; }
        if (tasks) {
            const urgent = tasks.tasks.filter(t => t.status !== 'done' && (t.priority === 3 || t.status === 'blocked' || (t.deadline && t.deadline < taskNow))).sort((a,b) => b.priority - a.priority);
            const attention = section('Jetzt wichtig');
            if (!urgent.length) attention.append(node('p', 'Keine dringenden oder überfälligen Aufgaben.', 'mb-0 text-muted'));
            for (const task of urgent.slice(0, 5)) attention.append(taskRow(task, tasks, true));
            if (urgent.length > 5) attention.append(button('Alle wichtigen Aufgaben', () => showPanel('tasks')));
        }
        if (attendance) {
            const shifts = attendance.shifts.filter(s => !s.deleted && s.end >= now).slice(0,3), s = section('Aktuelle und nächste Schichten');
            for (const shift of shifts) {
                const b = button('', () => ops.attendance.open(shift.id), 'btn btn-default w-100 text-left mb-2'); b.append(node('strong', (shift.start <= now ? 'Jetzt: ' : '') + shift.title), node('small', dateTime(shift.start) + ' · ' + shift.attendance.filter(p => p.status === 'present').length + '/' + shift.attendance.length + ' anwesend', 'd-block')); s.append(b);
            }
            if (!shifts.length) s.append(node('p', 'Keine bevorstehenden Schichten.', 'mb-0 text-muted'));
        }
        if (tasks) {
            const s = section('Aufgaben'), open = tasks.tasks.filter(t => t.status !== 'done');
            s.append(node('p', open.length + ' offen · ' + (tasks.tasks.length - open.length) + ' erledigt', 'mb-1'));
            for (const task of open.filter(t => t.assignee === ops.config.user).slice(0,3)) s.append(taskRow(task, tasks, true));
            s.append(button('Alle Aufgaben', () => showPanel('tasks')));
        }
        if (material) {
            const s = section('Material'), counts = new Map();
            for (const i of material.items) counts.set(i.station, (counts.get(i.station) || 0) + 1);
            for (const [id, count] of counts) s.append(node('p', (material.stations.find(s => s.id === id)?.name || 'Ohne aktiven Status') + ': ' + count, 'mb-1'));
            if (!material.items.length) s.append(node('p', 'Noch kein Material zugeordnet.', 'text-muted'));
            s.append(button('Material bewegen', () => showPanel('material')));
        }
        const notes = section('Veranstaltungsnotizen');
        const noteEvents = comments.notes || (Array.isArray(comments) ? comments.filter(c => c.auditLog_actionType === 'QUICKCOMMENT') : []);
        for (const comment of noteEvents.slice(0,5)) {
            const row = node('div', '', 'live-row'), label = node('div', '', 'live-label'), text = decodeComment(comment.auditLog_actionData);
            label.append(node('p', text, 'mb-1 live-note'), node('small', comment.auditLog_timestamp + ' · ' + [comment.users_name1, comment.users_name2].filter(Boolean).join(' '), 'text-muted')); row.append(label);
            if (tasks?.permissions.edit) row.append(button('Als Aufgabe', () => quick('task', text.slice(0,500)))); notes.append(row);
        }
        if (!noteEvents.length) notes.append(node('p', 'Noch keine Veranstaltungsnotizen.', 'text-muted'));
        const history = section('Letzte Änderungen');
        const names = { 'LIVE-ATTENDANCE': 'Anwesenheit erfasst', 'LIVE-MATERIAL-MOVE': 'Material bewegt', 'LIVE-MATERIAL-UNDO': 'Materialbewegung rückgängig', 'QUICKCOMMENT': 'Veranstaltungsnotiz', 'EDIT-STATUS': 'Materialstatus geändert' };
        for (const event of (comments.history || (Array.isArray(comments) ? comments : [])).slice(0,8)) history.append(node('p', event.auditLog_timestamp + ' · ' + [event.users_name1, event.users_name2].filter(Boolean).join(' ') + ' · ' + (names[event.auditLog_actionType] || (event.auditLog_actionType.startsWith('TASK-') ? 'Aufgaben geändert' : 'Schichtplanung geändert')), 'mb-1 small'));
        get('overview').replaceChildren(fragment);
    }
    function renderSchedule() {
        const target=get('schedule-list'), attendance=ops.config.crewView?ops.snapshot('attendance'):null, tasks=ops.snapshot('tasks');
        const entries=[...(attendance?.shifts||[]).filter(s=>!s.deleted).map(s=>({at:s.start,title:s.title,detail:'Schicht · '+s.attendance.filter(p=>p.status==='present').length+' anwesend',open:()=>ops.attendance.open(s.id)})),...(tasks?.tasks||[]).filter(t=>t.day&&t.status!=='done').map(t=>({at:t.day+'T'+(t.time||'00:00'),title:t.title,detail:'Aufgabe · '+(t.assigneeName||'Nicht zugewiesen'),open:()=>quick('task','',t)}))].sort((a,b)=>a.at.localeCompare(b.at));
        target.replaceChildren(...entries.map(e=>{const row=node('div','','live-row'),label=node('div','','live-label');label.append(node('strong',e.title),node('small',dateTime(e.at)+' · '+e.detail));row.append(label,button('Öffnen',e.open));return row;}));
        if(!entries.length)target.append(node('p','Keine zeitlich geplanten Aufgaben oder Schichten.','live-empty'));
    }
    function operationSummary(op, current = false) {
        const source = ops.current(op.type), lines = [];
        const status = {open:'Offen',progress:'In Arbeit',blocked:'Blockiert',done:'Erledigt',unknown:'Noch nicht erfasst',present:'Anwesend',absent:'Abwesend'};
        const labels = {title:'Titel',description:'Beschreibung',assignee:'Zuständig',priority:'Priorität',status:'Status',category:'Kategorie',day:'Tag',time:'Uhrzeit',deadline:'Frist',note:'Bemerkung',arrival:'Ankunft',departure:'Abgang'};
        const station = id => source?.stations?.find(s => s.id === id)?.name || 'Ohne aktiven Status';
        if (op.type === 'tasks') for (const entry of op.payload.items || []) {
            const task = source?.tasks.find(t => t.id === entry.id), patch = entry.patch || entry;
            lines.push(task?.title || patch.title || 'Aufgabe');
            for (const field of Object.keys(patch).filter(field => labels[field])) {
                let value = current ? task?.[field] : patch[field];
                if (field === 'status') value = status[value] || value;
                if (field === 'priority') value = ['Niedrig','Normal','Hoch','Dringend'][value];
                if (field === 'assignee') value = source?.members.find(m => m.id === value)?.name || 'Nicht zugewiesen';
                lines.push(labels[field] + ': ' + (value || '—'));
            }
        } else if (op.type === 'attendance') {
            const shift = source?.shifts.find(s => s.id === op.payload.shift);
            if (shift) lines.push(shift.title);
            for (const entry of op.payload.entries) {
                const person = shift?.attendance.find(p => p.person === entry.person);
                lines.push(person?.name || entry.name || 'Teammitglied');
                for (const field of ['status','arrival','departure','note'].filter(f => Object.hasOwn(entry, f))) {
                    const value = current ? person?.[field] : entry[field];
                    lines.push(labels[field] + ': ' + (field === 'status' ? status[value] || 'Noch nicht erfasst' : value || '—'));
                }
            }
        } else if (op.type === 'material') {
            if (op.action === 'undo') return ['Letzte eigene Materialbewegung rückgängig machen'];
            for (const entry of op.payload.items) {
                const device = source?.items.find(i => i.id === entry.id);
                lines.push((device ? device.name + ' · ' + device.tag : 'Gerät') + ' → ' + station(current ? device?.station : op.payload.destination));
            }
        } else if (op.type === 'note') lines.push(op.payload.text);
        return lines.join('\n');
    }
    function renderOutbox() {
        get('status').textContent = ops.status;
        for (const button of document.querySelectorAll('[data-operation-review]')) button.hidden = !ops.pending().some(op => op.error);
        const pending = ops.pending();
        if (same('outbox', pending.map(op => [op, op.error ? ops.current(op.type) : null]))) return;
        const fragment = document.createDocumentFragment();
        for (const op of pending) {
            if (!op.error) continue;
            const row = node('div', '', 'live-sync-error'); row.setAttribute('role','alert');
            row.append(node('strong', op.label), node('p', op.error + ' Die Änderung wurde nicht als gespeichert bestätigt. Prüfe den aktuellen Stand.'));
            const details = node('details'); details.append(node('summary', 'Ausstehende Eingabe ansehen'), node('p', operationSummary(op), 'live-note')); row.append(details);
            if (op.code === 'CONFLICT') {
                const current = node('details'); current.open = true; current.append(node('summary', 'Aktueller gespeicherter Stand'), node('p', operationSummary(op, true), 'live-note')); row.append(current);
                if (['tasks', 'attendance', 'material'].includes(op.type) && !(op.type === 'material' && op.action === 'undo')) row.append(button('Auf aktuellen Stand anwenden', () => ops.reapply(op.id), 'btn btn-primary'));
            }
            if (op.code !== 'CONFLICT') row.append(button('Neu versuchen', () => ops.retry(op.id)));
            row.append(button('Verwerfen', () => ops.discard(op.id))); fragment.append(row);
        }
        get('outbox').replaceChildren(fragment);
    }
    function render() { renderOutbox(); if (panel === 'overview') renderOverview(); if (panel === 'tasks') renderTasks(); if (panel === 'personnel') renderPersonnel(); if(panel === 'schedule') renderSchedule(); }
    function quick(type, text = '', task = null) {
        opener = document.activeElement; kind = type; editingTask = task; const version = ++quickVersion; form.reset();
        get('quick-title').textContent = type === 'task' ? (task ? 'Aufgabe bearbeiten' : 'Aufgabe erstellen') : 'Veranstaltungsnotiz'; get('quick-label').textContent = type === 'task' ? 'Titel' : 'Notiz';
        get('quick-task-fields').hidden = type !== 'task'; get('quick-text').maxLength = type === 'task' ? 500 : 4000; get('quick-text').value = task?.title || text; get('quick-error').hidden = true;
        const tasks = ops.snapshot('tasks');
        get('quick-person').replaceChildren(new Option('Nicht zugewiesen', ''), ...(tasks?.members || []).map(m => new Option(m.name, m.id)));
        get('quick-person').disabled = type === 'task' && !tasks;
        if (type === 'task' && !tasks) void ops.load('tasks').then(data => {
            if (version !== quickVersion) return;
            const current = get('quick-person').value;
            get('quick-person').replaceChildren(new Option('Nicht zugewiesen', ''), ...data.members.map(m => new Option(m.name, m.id)));
            get('quick-person').value = current; get('quick-person').disabled = false;
            get('categories').replaceChildren(...data.categories.map(c => new Option(c, c)));
        }).catch(e => { if (version === quickVersion) { get('quick-error').textContent = e.message; get('quick-error').hidden = false; } });
        if (task) {
            if (task.assignee && !tasks.members.some(m => m.id === task.assignee)) get('quick-person').append(new Option(task.assigneeName || 'Ehemaliges Mitglied', task.assignee));
            get('quick-person').value = task.assignee || ''; get('quick-urgent').checked = task.priority === 3;
            for (const field of ['description','category','day','time','deadline']) get('quick-' + field).value = task[field] || '';
        }
        get('categories').replaceChildren(...(tasks?.categories || []).map(c => new Option(c, c)));
        modal.modal('show');
    }
    form.onsubmit = event => {
        event.preventDefault();
        try {
            const title = get('quick-text').value.trim(); if (!title) throw new Error('Bitte einen Text eingeben.');
            if (kind === 'task') {
                if (get('quick-time').value && !get('quick-day').value) throw new Error('Bitte einen Tag für die Uhrzeit wählen.');
                const values = { title, assignee: get('quick-person').value ? Number(get('quick-person').value) : null, priority: get('quick-urgent').checked ? 3 : (editingTask?.priority === 3 ? 1 : editingTask?.priority ?? 1),
                    description: get('quick-description').value, category: get('quick-category').value, day: get('quick-day').value || null, time: get('quick-time').value || null, deadline: get('quick-deadline').value || null };
                if (editingTask) {
                    const patch = Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== editingTask[field]));
                    if (Object.keys(patch).length) ops.enqueue('tasks', 'update', { items: [{ id: editingTask.id, revision: editingTask.revision, patch }] }, title);
                } else ops.enqueue('tasks', 'create', { items: [values] }, title);
            } else ops.enqueue('note', 'create', { text: title }, 'Veranstaltungsnotiz: ' + title.slice(0,80));
            modal.modal('hide');
        } catch (e) { get('quick-error').textContent = e.message; get('quick-error').hidden = false; }
    };
    modal.on('shown.bs.modal', () => get('quick-text').focus()); modal.on('hidden.bs.modal', () => opener?.focus());
    ops.config.now = zone => new Intl.DateTimeFormat('sv-SE', { timeZone: zone || ops.config.timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date()).replace(' ', 'T');
    root.addEventListener('click', e => {
        const nav = e.target.closest('[data-live-panel]'); if (nav) showPanel(nav.dataset.livePanel);
        const action = e.target.closest('[data-live-action]'); if (action) { const type = action.dataset.liveAction; if (type === 'task' || type === 'note') quick(type); else showPanel(type); }
    });
    for (const id of ['search','status','person','category']) get('task-' + id).addEventListener(id === 'search' ? 'input' : 'change', () => {
        ops.preference('tasks', Object.fromEntries(['search','status','person','category'].map(f => [f, get('task-' + f).value]))); renderTasks();
    });
    get('task-select').onclick = () => { for (const t of shown.filter(t => !t.pending)) selected.add(t.id); signatures.delete('task-list'); renderTasks(); };
    get('task-batch').onclick = () => { const tasks = ops.snapshot('tasks'); taskUpdate(tasks.tasks.filter(t => selected.has(t.id) && !t.pending), { status: 'done' }); selected.clear(); renderTasks(); };
    get('schedule').querySelector('a').onclick = event => { event.preventDefault(); $('#nav-bar a[href="#shift-planning-view"]').tab('show'); };
    get('task-planning').onclick = event => { event.preventDefault(); $('#nav-bar a[href="#task-planning-view"]').tab('show'); };
    async function enter() { document.body.classList.add('project-live-active'); showPanel(panel); if (!refreshing) { refreshing = true; try { await ops.refresh(true); } finally { refreshing = false; } } }
    const projectNav = document.getElementById('nav-bar');
    for (const item of projectNav.children) if (!item.querySelector('a[href="#live-view"], a[href="#details-view"]')) item.classList.add('live-plan-nav');
    const planningItem = node('li', '', 'nav-item d-sm-none'); planningItem.hidden = location.hash !== '#live-view';
    const planningToggle = button('Planung öffnen', () => {
        const expanded = document.body.classList.toggle('live-show-planning');
        planningToggle.textContent = expanded ? 'Planung schließen' : 'Planung öffnen'; planningToggle.setAttribute('aria-expanded', String(expanded));
    }, 'btn btn-default'); planningToggle.setAttribute('aria-expanded', 'false'); planningItem.append(planningToggle); projectNav.append(planningItem);
    $(document).on('shown.bs.tab', '#nav-bar a', event => { const live = event.target.hash === '#live-view'; document.body.classList.toggle('project-live-active', live); planningItem.hidden = !live; if (!live) document.body.classList.remove('live-show-planning'); });
    $(document).on('shown.bs.tab', '#nav-bar a[href="#live-view"]', enter);
    if (location.hash === '#live-view' || get('view')?.classList.contains('active')) void enter();
    document.addEventListener('click', event => { if (event.target.closest('[data-operation-review]')) { $('#attendance-detail').modal('hide'); $('#nav-bar a[href="#live-view"]').tab('show'); window.scrollTo({top:root.getBoundingClientRect().top + scrollY - 70}); } });
    ops.subscribe(render);
})();
