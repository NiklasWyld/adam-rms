/* One durable outbox for all operative actions, scoped to the signed-in identity. */
(() => {
    'use strict';
    const config = JSON.parse(document.getElementById('project-operations-config').textContent);
    const prefix = 'adamrms:operations:' + encodeURIComponent(new URL(config.session, location.href).pathname) + ':' + [config.user, config.instance, config.project].join(':') + ':';
    if (!config.crewView) { try { localStorage.removeItem(prefix + 'cache:attendance'); } catch (_) {} }
    const listeners = new Set(), data = {}, readErrors = new Map(), tokens = { attendance: config.csrf, material: config.csrf, note: config.csrf };
    let draining = false, loading = new Map(), versions = new Map(), connectionError = '';
    const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
    function readStorage(name, fallback) { try { return JSON.parse(localStorage.getItem(prefix + name)) ?? fallback; } catch (_) { return fallback; } }
    function store(name, value) { localStorage.setItem(prefix + name, JSON.stringify(value)); }
    function pending() {
        return Object.keys(localStorage).filter(k => k.startsWith(prefix + 'op:')).map(k => readStorage(k.slice(prefix.length), null)).filter(Boolean).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
    }
    function emit() { for (const listener of listeners) listener(); }
    async function request(type, action = 'data', payload, id, background = false) {
        const body = new URLSearchParams({ projects_id: String(config.project), action, csrf: tokens[type] || '', request_id: id || '', payload: JSON.stringify(payload || {}) });
        if (type === 'note') body.set('text', payload.text);
        const headers = background ? { 'X-AdamRMS-Background': '1' } : {};
        let response;
        try { response = await fetch(config.endpoints[type], { method: 'POST', credentials: 'same-origin', cache: 'no-store', body, headers, signal: AbortSignal.timeout(20000) }); }
        catch (e) { throw Object.assign(new Error('Verbindung unterbrochen. Änderungen bleiben ausstehend.'), { network: true }); }
        const result = await response.json().catch(() => null);
        if (!result?.result) throw Object.assign(new Error(result?.error?.message || 'Server nicht erreichbar.'), { code: result?.error?.code, network: response.status >= 500 || !result });
        return result.response;
    }
    async function load(type, background = false) {
        if (loading.has(type)) return loading.get(type);
        const version = versions.get(type) || 0;
        const promise = (async () => {
            const result = await request(type, 'data', null, null, background);
            if (result.csrf) tokens[type] = result.csrf;
            if (version !== (versions.get(type) || 0)) return data[type];
            data[type] = type === 'comments' ? result : result.data;
            try { store('cache:' + type, { time: Date.now(), data: data[type] }); } catch (_) { /* A full cache must not lose queued edits. */ }
            readErrors.delete(type); emit(); return data[type];
        })();
        loading.set(type, promise);
        try { return await promise; } catch (e) {
            readErrors.set(type, e.message);
            if (['AUTH-ERROR', 'NOT-FOUND', 'AUTH-CONTEXT'].includes(e.code)) { delete data[type]; localStorage.removeItem(prefix + 'cache:' + type); }
            emit(); throw e;
        } finally { loading.delete(type); }
    }
    async function flush() {
        if (draining || !navigator.onLine || !pending().some(op => !op.error)) { emit(); return; }
        draining = true;
        const work = async () => {
            // Re-read storage inside the lock: another tab may already have delivered this operation.
            for (const op of pending()) {
                if (op.error) break;
                try {
                    let result;
                    try { result = await request(op.type, op.action, op.payload, op.id); }
                    catch (e) {
                        if (e.code !== 'CSRF-ERROR') throw e;
                        const state = await fetch(config.session, { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json());
                        if (!state.result || state.response.user !== config.user || state.response.instance !== config.instance) throw Object.assign(new Error('Konto oder Unternehmen geändert. Änderung bleibt gespeichert.'), { code: 'AUTH-CONTEXT' });
                        tokens[op.type] = state.response.csrf[op.type === 'tasks' ? 'taskPlanning' : 'projectOperations'];
                        result = await request(op.type, op.action, op.payload, op.id);
                    }
                    if (result.csrf) tokens[op.type] = result.csrf;
                    if (result.data) { data[op.type] = result.data; versions.set(op.type, (versions.get(op.type) || 0) + 1); try { store('cache:' + op.type, { time: Date.now(), data: result.data }); } catch (_) {} }
                    localStorage.removeItem(prefix + 'op:' + op.id);
                    connectionError = '';
                    window.dispatchEvent(new CustomEvent('adamrms:operation-saved', { detail: { ...op, result } }));
                    emit();
                } catch (e) {
                    if (e.network) { connectionError = e.message; break; }
                    op.error = e.message; op.code = e.code; store('op:' + op.id, op); emit();
                    if (e.code === 'CONFLICT' && op.type !== 'note') await load(op.type, true).catch(() => {});
                    break;
                }
            }
        };
        try { if (navigator.locks) await navigator.locks.request(prefix, work); else await work(); }
        finally { draining = false; emit(); const next = pending()[0]; if (navigator.onLine && next && !next.error && !connectionError) void flush(); }
    }
    function enqueue(type, action, payload, label) {
        const created = pending().reduce((time, op) => Math.max(time, op.created + 1), Date.now());
        const op = { id: key(), type, action, payload, label, created };
        try { store('op:' + op.id, op); }
        catch (_) { throw new Error('Das Gerät kann die Änderung nicht sicher zwischenspeichern. Bitte Browserspeicher freigeben. Deine Eingabe bleibt hier.'); }
        emit(); void flush(); return op.id;
    }
    function snapshot(type) {
        const source = data[type] || readStorage('cache:' + type, {})?.data;
        if (!source) return null;
        const view = structuredClone(source);
        for (const op of pending().filter(o => o.type === type && !o.error)) {
            if (type === 'attendance') {
                const shift = view.shifts.find(s => s.id === op.payload.shift);
                if (!shift) continue;
                for (const patch of op.payload.entries) {
                    let person = shift.attendance.find(p => p.person === patch.person);
                    if (!person) { person = { ...patch, planned: false, name: patch.name || view.members.find(m => 'u' + m.id === patch.person)?.name || 'Teammitglied' }; shift.attendance.push(person); }
                    Object.assign(person, patch, { revision: patch.revision + 1, pending: true });
                }
            } else if (type === 'tasks') {
                if (op.action === 'create') for (const [index, item] of op.payload.items.entries()) view.tasks.push({ ...item, id: 'pending-' + op.id + '-' + index, revision: 0, pending: true, status: 'open', assigneeName: view.members.find(m => m.id === item.assignee)?.name || '' });
                if (op.action === 'update') for (const item of op.payload.items) { const task = view.tasks.find(t => t.id === item.id); if (task) Object.assign(task, item.patch, { revision: item.revision + 1, pending: true }); }
            } else if (type === 'material' && op.action === 'move') {
                for (const patch of op.payload.items) { const item = view.items.find(i => i.id === patch.id); if (item && item.station !== op.payload.destination) Object.assign(item, { station: op.payload.destination, revision: patch.revision + 1, pending: true }); }
                view.undo = null;
            }
        }
        return view;
    }
    async function reapply(id) {
        const op = readStorage('op:' + id, null);
        if (!op || op.code !== 'CONFLICT' || !['tasks', 'attendance', 'material'].includes(op.type) || (op.type === 'material' && op.action !== 'move')) return;
        try {
            const current = await load(op.type);
            const payload = structuredClone(op.payload);
            if (op.type === 'tasks') {
                for (const item of payload.items) {
                    const task = current.tasks.find(t => t.id === item.id);
                    if (!task) throw new Error('Aufgabe nicht mehr vorhanden. Bitte die Auswahl neu treffen.');
                    item.revision = task.revision;
                }
            } else if (op.type === 'attendance') {
                const shift = current.shifts.find(s => s.id === payload.shift);
                if (!shift || shift.deleted) throw new Error('Schicht nicht mehr in der Planung. Bitte den Anwesenheitsnachweis prüfen.');
                for (const item of payload.entries) item.revision = shift.attendance.find(p => p.person === item.person)?.revision || 0;
            } else {
                for (const item of payload.items) {
                    const device = current.items.find(i => i.id === item.id);
                    if (!device || (item.asset && item.asset !== device.asset)) throw new Error('Gerät wurde entfernt oder ausgetauscht. Bitte die Auswahl neu treffen.');
                    item.revision = device.revision; item.station = device.station;
                }
            }
            const replacement = { ...op, id: key(), payload }; delete replacement.error; delete replacement.code;
            store('op:' + replacement.id, replacement);
            localStorage.removeItem(prefix + 'op:' + id); emit(); void flush();
        } catch (e) { op.error = e.message; store('op:' + id, op); emit(); }
    }
    const api = window.AdamOperations = { config, key, load, enqueue, snapshot, pending, reapply,
        current: type => data[type] || readStorage('cache:' + type, {})?.data,
        preference: (name, value) => { if (value !== undefined) { try { store('preference:' + name, value); } catch (_) {} } return readStorage('preference:' + name, null); }, subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
        retry: id => { const op = readStorage('op:' + id, null); if (op) { delete op.error; store('op:' + id, op); void flush(); } },
        discard: id => { localStorage.removeItem(prefix + 'op:' + id); emit(); void flush(); },
        get status() { const ops = pending(); return ops.some(o => o.error) ? 'Änderung prüfen · ' + ops.length + ' ausstehend' : ops.length ? ops.length + ' ausstehend' + (!navigator.onLine ? ' · Offline' : connectionError ? ' · Verbindung unterbrochen' : '') : !navigator.onLine ? 'Offline · letzter gespeicherter Stand' : readErrors.size ? readErrors.values().next().value : connectionError || (Object.keys(data).length ? 'Aktuell' : 'Projekt wird geladen …'); },
        refresh: async background => {
            await Promise.allSettled(['tasks', 'material', 'comments', ...(config.crewView ? ['attendance'] : [])].map(type => load(type, background)));
        }
    };
    window.addEventListener('storage', e => { if (e.key?.startsWith(prefix)) { emit(); void flush(); } });
    window.addEventListener('online', () => { void flush(); void api.refresh(true); });
    window.addEventListener('offline', emit);
    setInterval(() => { if (!document.hidden) { if (document.querySelector('#live-view.active, #assets-board.active, #shift-planning-view.active, #attendance-detail.show')) void api.refresh(true); void flush(); } }, 10000);
    window.addEventListener('adamrms:operation-saved', event => { if (event.detail.type === 'note') void load('comments', true).catch(() => {}); });
    void flush();
})();
