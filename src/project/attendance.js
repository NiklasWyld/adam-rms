(() => {
    'use strict';
    const ops = window.AdamOperations, get = id => document.getElementById('attendance-' + id), modal = $(get('detail'));
    let shiftId, selected = new Set(), signature = '', opener, dirty = new Set();
    const node = (tag, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };
    const button = (text, fn, cls = 'btn btn-default') => { const b = node('button', text, cls); b.type = 'button'; b.onclick = fn; return b; };
    const statuses = { unknown: 'Noch nicht erfasst', present: 'Anwesend', absent: 'Abwesend' };
    const formatDate = value => new Date(value).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
    function error(e) { get('error').textContent = e.message; get('error').hidden = false; }
    function change(entries) {
        try { ops.enqueue('attendance', 'save', { shift: shiftId, entries }, 'Anwesenheit erfassen'); get('error').hidden = true; return true; }
        catch (e) { error(e); return false; }
    }
    function render() {
        if (!shiftId) return;
        const data = ops.snapshot('attendance'), shift = data?.shifts.find(s => s.id === shiftId);
        get('sync').textContent = ops.status;
        if (!shift) return;
        const editable = data.editable && !shift.deleted;
        const next = JSON.stringify(shift) + editable;
        if (next === signature) return;
        signature = next;
        const info = get('info'); info.replaceChildren(node('h3', shift.title, 'h5'), node('p', formatDate(shift.start) + ' – ' + formatDate(shift.end)));
        if (shift.deleted) info.append(node('p', 'Aus der Planung entfernt · Anwesenheitsnachweis bleibt erhalten.', 'text-muted'));
        for (const [label, text] of [['Projektleitung', ops.config.managerName], ['Treffpunkt', shift.meetingPoint], ['Aufgaben', shift.tasks], ['Hinweise', shift.notes]]) if (text) { if(label==='Projektleitung'){info.append(node('p',label+': '+text,'small'));continue;} const extra = node('details'); extra.append(node('summary',label),node('p',text)); info.append(extra); }
        get('batch').hidden = get('add').hidden = !editable;
        get('edit-plan').hidden = !ops.config.shiftEdit || !editable;
        const people = get('people');
        const wanted = new Set(shift.attendance.map(p => p.person));
        selected = new Set([...selected].filter(person => wanted.has(person)));
        get('summary').textContent = ['present','absent','unknown'].map(s => shift.attendance.filter(p => p.status === s).length + ' ' + ({present:'anwesend',absent:'abwesend',unknown:'noch offen'}[s])).join(' · ');
        get('all').disabled = !shift.attendance.some(p => p.planned && p.status === 'unknown' && !p.pending && !dirty.has(p.person));
        get('selection-tools').hidden = !selected.size;
        get('selected').disabled = !selected.size || shift.attendance.some(p => selected.has(p.person) && (p.pending || dirty.has(p.person)));
        for (const row of Array.from(people.children)) if (!wanted.has(row.dataset.person)) row.remove();
        for (const person of shift.attendance) {
            let block = people.querySelector('[data-person="' + person.person + '"]');
            // Preserve any in-progress note or time edit and its original revision during polling.
            if (block && dirty.has(person.person)) continue;
            const previous = block;
            block = node('div'); block.dataset.person = person.person;
            const row = node('div', '', 'live-row'); row.dataset.pending = Boolean(person.pending);
            if (editable) {
                const check = node('input'); check.type = 'checkbox'; check.checked = selected.has(person.person); check.setAttribute('aria-label', person.name + ' auswählen');
                check.onchange = () => { if (check.checked) selected.add(person.person); else selected.delete(person.person); get('selected').disabled = !selected.size; get('selection-tools').hidden = !selected.size; }; row.append(check);
            }
            const label = node('div', '', 'live-label'); label.append(node('strong', person.name), node('small', [statuses[person.status],person.role,!person.planned ? (person.plannedAtCapture ? 'Ursprünglich eingeplant' : 'Spontan') : '',person.pending ? 'Ausstehend' : ''].filter(Boolean).join(' · '), 'text-muted'));
            row.append(label);
            const quick = button('Da', () => change([{ person: person.person, revision: person.revision, status: 'present' }]), 'btn attendance-status ' + (person.status === 'present' ? 'btn-success' : 'btn-outline-secondary'));
            const absent = button('Fehlt', () => change([{ person: person.person, revision: person.revision, status: 'absent' }]), 'btn attendance-absent ' + (person.status === 'absent' ? 'btn-danger' : 'btn-outline-secondary'));
            quick.disabled = !editable || Boolean(person.pending) || dirty.has(person.person) || person.status === 'present';
            absent.disabled = !editable || Boolean(person.pending) || dirty.has(person.person) || person.status === 'absent';
            quick.setAttribute('aria-label',person.name + ': Als anwesend markieren');absent.setAttribute('aria-label',person.name + ': Als abwesend markieren');
            quick.setAttribute('aria-pressed',String(person.status === 'present'));absent.setAttribute('aria-pressed',String(person.status === 'absent'));
            row.append(quick,absent);block.append(row);
            const details = node('details', '', 'attendance-more'), summary = node('summary', '•••'); summary.setAttribute('aria-label', person.name + ': Zeiten, Bemerkung und Status korrigieren'); details.append(summary);
            const form = node('form');
            const status = node('select', '', 'form-control'); status.setAttribute('aria-label', 'Anwesenheitsstatus für ' + person.name);
            for (const [value, name] of Object.entries(statuses)) status.append(new Option(name, value, false, value === person.status));
            form.append(status);
            const fields = {};
            for (const [field, title] of [['arrival', 'Ankunft'], ['departure', 'Abgang'], ['note', 'Bemerkung']]) {
                const label = node('label', title, 'd-block mt-2'), input = node('input', '', 'form-control'); input.type = field === 'note' ? 'text' : 'datetime-local'; input.value = person[field] || ''; input.disabled = !editable;
                if (field === 'note') input.maxLength = 2000; label.append(input); form.append(label); fields[field] = input;
            }
            status.disabled = !editable;
            const markDirty = () => { dirty.add(person.person); quick.disabled=absent.disabled=true;if(selected.has(person.person))get('selected').disabled=true; };
            form.oninput = markDirty;
            form.onchange = markDirty;
            if (editable) form.append(button('Details speichern', () => {
                if (!change([{ person: person.person, revision: person.revision, status: status.value, ...Object.fromEntries(Object.entries(fields).map(([field, input]) => [field, input.value])) }])) return;
                dirty.delete(person.person); signature = ''; render();
            }, 'btn btn-primary'));
            if (person.updated) form.append(node('small', 'Geändert: ' + person.updated + ' · ' + (person.updatedBy || 'Teammitglied'), 'd-block text-muted mt-2'));
            form.onsubmit = e => e.preventDefault(); details.append(form); block.append(details);
            if (previous) { details.open = previous.querySelector('details').open; previous.replaceWith(block); } else people.append(block);
        }
        const member = get('member');
        if (!member.dataset.ready || !$(member).data('select2')?.isOpen()) {
            const value = member.value;
            member.replaceChildren(new Option('Person suchen', ''), ...data.members.filter(m => !shift.attendance.some(p => p.person === 'u' + m.id)).map(m => new Option(m.name, m.id)));
            member.value = value; member.dataset.ready = '1';
        }
        if (data.editable && !$(member).data('select2')) $(member).select2({ dropdownParent: modal, theme: 'bootstrap4', width: '100%', placeholder: 'Person suchen' });
    }
    ops.attendance = {
        open: async id => {
            opener = document.activeElement; shiftId = id; selected.clear(); dirty.clear(); signature = ''; get('error').hidden = true; get('selected').disabled = true;
            get('people').replaceChildren(); get('info').replaceChildren(node('p', 'Schicht wird geladen …')); modal.modal('show');
            render(); try { await ops.load('attendance'); render(); } catch (e) { error(e); }
        }
    };
    get('all').onclick = () => {
        const shift = ops.snapshot('attendance')?.shifts.find(s => s.id === shiftId);
        if (shift?.attendance.some(p => p.planned && p.status === 'unknown' && !p.pending && !dirty.has(p.person))) change(shift.attendance.filter(p => p.planned && p.status === 'unknown' && !p.pending && !dirty.has(p.person)).map(p => ({ person: p.person, revision: p.revision, status: 'present' })));
    };
    get('selected').onclick = () => {
        const shift = ops.snapshot('attendance')?.shifts.find(s => s.id === shiftId);
        if (shift?.attendance.some(p => selected.has(p.person) && (p.pending || dirty.has(p.person)))) return error(new Error('Bitte zuerst offene Korrekturen speichern und den Abgleich abwarten.'));
        if (shift && selected.size) change(shift.attendance.filter(p => selected.has(p.person)).map(p => ({ person: p.person, revision: p.revision, status: get('batch-status').value })));
    };
    get('add').onsubmit = event => {
        event.preventDefault(); const user = get('member').value, name = get('external').value.trim();
        if (Boolean(user) === Boolean(name)) return error(new Error('Bitte ein Teammitglied oder einen externen Namen wählen.'));
        if (!change([{ person: user ? 'u' + user : 'e' + ops.key(), name, revision: 0, status: 'present' }])) return;
        get('external').value = ''; $(get('member')).val('').trigger('change');
    };
    get('edit-plan').onclick = () => { modal.one('hidden.bs.modal', () => window.AdamShiftPlanning?.edit(shiftId)); modal.modal('hide'); };
    modal.on('shown.bs.modal', () => get('all').focus());
    modal.on('hidden.bs.modal', () => { shiftId = null; opener?.focus(); });
    ops.subscribe(render);
})();
