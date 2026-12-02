(() => {
    'use strict';
    const ops = window.AdamOperations, get = id => document.getElementById('material-' + id), root = get('operations');
    let selected = new Set(), signature = '', quantities = new Map(), expanded = new Map();
    const node = (tag, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };
    const button = (text, fn) => { const b = node('button', text, 'btn btn-default'); b.type = 'button'; b.onclick = fn; return b; };
    const saveState = () => ops.preference('material', { search: get('search').value, source: get('source').value, group: get('group').value, destination: get('destination').value, fast: get('fast').checked });
    const state = ops.preference('material') || {};
    get('search').value = state.search || ''; get('fast').checked = Boolean(state.fast);
    function error(e) { get('error').textContent = e.message; get('error').hidden = false; }
    function visible(data) {
        const search = get('search').value.trim().toLocaleLowerCase();
        return data.items.filter(i => (!get('group').value || i.groups?.includes(Number(get('group').value))) && (!get('source').value || String(i.station) === get('source').value) && (!search || [i.name, i.tag].join(' ').toLocaleLowerCase().includes(search)));
    }
    function move(items) {
        try {
            if (!get('destination').value) throw new Error('Bitte zuerst eine Zielstation wählen.');
            if (!items.length) throw new Error('Bitte mindestens ein Gerät wählen.');
            ops.enqueue('material', 'move', { destination: Number(get('destination').value), items: items.map(i => ({ id: i.id, asset: i.asset, revision: i.revision, station: i.station })) }, items.length + ' Geräte verschieben');
            selected.clear(); signature = ''; render(); get('error').hidden = true;
        } catch (e) { error(e); }
    }
    function render() {
        get('sync').textContent = ops.status;
        const data = ops.snapshot('material'); if (!data) return;
        const next = JSON.stringify(data) + get('search').value + get('source').value + get('group').value + get('destination').value + get('fast').checked + [...selected].join(',');
        if (next === signature) return;
        signature = next;
        const ids = new Set(data.items.map(i => i.id)); selected = new Set([...selected].filter(id => ids.has(id)));
        const groupPicker = get('group'), groupValue = groupPicker.dataset.ready ? groupPicker.value : state.group || '';
        if (groupPicker.dataset.options !== JSON.stringify(data.groups || [])) {
            groupPicker.replaceChildren(new Option('Alle Gruppen', ''), ...(data.groups || []).map(g => new Option(g.name, g.id)));
            groupPicker.value = groupValue; groupPicker.dataset.options = JSON.stringify(data.groups || []);
        }
        groupPicker.dataset.ready = '1';
        for (const [field, empty] of [['source', 'Alle Stationen'], ['destination', 'Ziel wählen']]) {
            const select = get(field), value = select.dataset.initialized ? select.value : state[field] || '';
            const currentOptions = JSON.stringify(data.stations);
            if (select.dataset.options !== currentOptions) {
                select.replaceChildren(new Option(empty, ''), ...(field === 'source' ? [new Option('Ohne Status', '0')] : []), ...data.stations.map(s => new Option(s.name + (s.instance !== ops.config.instance ? ' (Unternehmen ' + s.instance + ')' : ''), s.id)));
                select.value = value; select.dataset.options = currentOptions;
            }
            select.dataset.initialized = '1';
        }
        for (const field of ['destination', 'fast', 'select']) get(field).disabled = !data.editable;
        get('move').disabled = !data.editable || !selected.size || !get('destination').value;
        get('move').textContent = selected.size ? selected.size + ' Geräte verschieben' : 'Auswahl verschieben';
        get('undo').disabled = !data.editable || !data.undo || ops.pending().some(o => o.type === 'material' && !o.error);
        const distribution = new Map();
        for (const item of data.items) distribution.set(item.station, (distribution.get(item.station) || 0) + 1);
        get('distribution').textContent = Array.from(distribution, ([id, count]) => (data.stations.find(s => s.id === id)?.name || (id ? 'Entfernter Status' : 'Ohne Status')) + ': ' + count).join(' · ');
        const groups = new Map();
        for (const item of visible(data)) {
            const group = [item.instance, item.type, item.station].join(':');
            if (!groups.has(group)) groups.set(group, []); groups.get(group).push(item);
        }
        const fragment = document.createDocumentFragment();
        if (!groups.size) fragment.append(node('p', data.items.length ? 'Kein Material für diese Suche.' : 'Noch kein Material zugeordnet.', 'live-empty'));
        for (const [key, items] of groups) {
            const group = node('details'); group.open = expanded.get(key) ?? true; group.ontoggle = () => expanded.set(key, group.open);
            group.append(node('summary', items[0].name + ' · ' + items.length + ' Geräte · ' + (data.stations.find(s => s.id === items[0].station)?.name || 'Ohne aktiven Status'), 'live-group-head'));
            if (data.editable && items.length > 1) {
                const controls = node('div', '', 'live-group-head');
                const number = node('input', '', 'form-control'); number.type = 'number'; number.min = '1'; number.max = String(items.length); number.value = String(quantities.get(key) || items.length); number.setAttribute('aria-label', 'Teilmenge von ' + items[0].name);
                number.oninput = () => quantities.set(key, number.value);
                controls.append(number, button('Teilmenge auswählen', () => {
                    const count = Number(number.value);
                    if (!Number.isInteger(count) || count < 1 || count > items.length) return error(new Error('Bitte eine gültige Teilmenge wählen.'));
                    for (const item of items.slice(0, count)) selected.add(item.id); signature = ''; render();
                }), button('Gruppe verschieben', () => move(items))); group.append(controls);
            }
            for (const item of items) {
                const row = node('div', '', 'live-row'); row.dataset.pending = Boolean(item.pending); row.dataset.material = item.id;
                const check = node('input'); check.type = 'checkbox'; check.checked = selected.has(item.id); check.disabled = !data.editable; check.setAttribute('aria-label', item.name + ' ' + item.tag + ' auswählen');
                check.onchange = () => { if (check.checked) selected.add(item.id); else selected.delete(item.id); signature = ''; render(); };
                const label = node('div', '', 'live-label'); label.append(node('strong', item.tag || 'Gerät ' + item.asset), node('small', item.name, 'text-muted'));
                const action = button(get('fast').checked ? 'Verschieben' : 'Auswählen', () => {
                    if (get('fast').checked) move([item]); else { if (selected.has(item.id)) selected.delete(item.id); else selected.add(item.id); signature = ''; render(); }
                }); action.disabled = !data.editable;
                row.append(check, label, action); group.append(row);
            }
            fragment.append(group);
        }
        get('list').replaceChildren(fragment);
    }
    for (const name of ['search', 'source', 'group', 'destination', 'fast']) get(name).addEventListener(name === 'search' ? 'input' : 'change', () => { saveState(); signature = ''; render(); });
    get('select').onclick = () => { for (const item of visible(ops.snapshot('material'))) selected.add(item.id); signature = ''; render(); };
    get('move').onclick = () => move(ops.snapshot('material').items.filter(i => selected.has(i.id)));
    get('undo').onclick = () => { try { const data = ops.snapshot('material'); if (data.undo) ops.enqueue('material', 'undo', { operation: data.undo }, 'Materialbewegung rückgängig'); } catch (e) { error(e); } };
    ops.material = { mount: target => { target.append(root); render(); void ops.load('material', true).catch(error); } };
    $(document).on('shown.bs.tab', 'a[href="#assets-board"]', () => ops.material.mount(document.getElementById('material-regular-mount')));
    document.getElementById('material-regular-mount').append(document.getElementById('material-operations-home'));
    if (location.hash === '#assets-board') ops.material.mount(document.getElementById('material-regular-mount'));
    ops.subscribe(render);
})();
