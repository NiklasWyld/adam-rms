/* Project-only positions share the existing project permissions and transaction receipts. */
$(function () {
    const root = document.getElementById('custom-material-list');
    if (!root) return;
    const form = document.getElementById('custom-material-form');
    const modal = $('#custom-material-modal').appendTo(document.body);
    const rows = document.getElementById('custom-material-rows');
    let state, editing = null, busy = false;
    const field = name => form.elements.namedItem(name);
    function error(message, inForm = false) {
        const box = document.getElementById(inForm ? 'custom-material-form-error' : 'custom-material-error');
        box.textContent = message || ''; box.hidden = !message;
    }
    function request(action = 'data', payload = {}) {
        return new Promise((resolve, reject) => $.ajax({ url: root.dataset.endpoint, method: 'POST', dataType: 'json',
            data: { projects_id: root.dataset.project, action, payload: JSON.stringify(payload), csrf: state?.csrf,
                request_id: window.crypto.randomUUID ? window.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) },
            success(result) { if (result.result) resolve(result.response); else reject(new Error(result.error?.message || 'Speichern fehlgeschlagen.')); },
            error() { reject(new Error('Verbindung fehlgeschlagen. Bitte neu laden und den gespeicherten Stand prüfen.')); }
        }));
    }
    function element(tag, text, className) {
        const node = document.createElement(tag); if (text !== undefined) node.textContent = text;
        if (className) node.className = className; return node;
    }
    function button(text, title, action) {
        const node = element('button', text, 'btn btn-default btn-sm mr-1'); node.type = 'button'; node.title = title; node.setAttribute('aria-label', title);
        node.disabled = busy; node.onclick = action; return node;
    }
    async function mutate(action, payload, close = false) {
        if (busy) return; busy = true; error(''); error('', true);
        form.querySelector('button[type="submit"]').disabled = true;
        try { state = await request(action, payload); if (close) modal.modal('hide'); render();
            if (action === 'save' || action === 'delete') { window.location.hash = '#assets-view'; window.location.reload(); } }
        catch (e) { error(e.message, modal.hasClass('show')); }
        finally { busy = false; form.querySelector('button[type="submit"]').disabled = false; render(); }
    }
    function choices(name, values) {
        const select = field(name); select.replaceChildren(new Option('Ohne Zuordnung', ''));
        values.forEach(item => select.add(new Option((item.parent ? item.parent + ' / ' : '') + item.name, item.id)));
    }
    function edit(item) {
        if (!state?.permissions.edit || busy) return;
        editing = item || null; form.reset(); error('', true);
        choices('category', state.data.categories); choices('group', state.data.groups);
        for (const name of ['name', 'quantity', 'unit', 'description', 'category', 'group', 'note']) {
            field(name).value = item?.[name] ?? ({ quantity: '1', unit: 'Stück' }[name] || '');
        }
        if (field('unitPrice')) {
            field('unitPrice').value = item ? (Number(item.unitPrice) / 100).toFixed(2) : '0.00';
            field('unitPrice').disabled = !state.permissions.price;
            field('discount').value = item?.discount ?? field('discount').defaultValue;
            field('discount').disabled = !state.permissions.discount;
        }
        document.getElementById('custom-material-title').textContent = item ? 'Individuelles Material bearbeiten' : 'Individuelles Material hinzufügen';
        modal.modal('show');
    }
    function reorder(item, offset) {
        const items = state.data.items.map(x => ({ id: x.id, revision: x.revision }));
        const index = items.findIndex(x => x.id === item.id); const next = index + offset;
        if (next < 0 || next >= items.length) return;
        [items[index], items[next]] = [items[next], items[index]];
        mutate('reorder', { items });
    }
    function render() {
        if (!state) return; rows.replaceChildren();
        document.querySelectorAll('[data-custom-material-add]').forEach(node => { node.disabled = busy || !state.permissions.edit; });
        document.getElementById('custom-material-empty').hidden = state.data.items.length > 0;
        const currency = state.currency || 'EUR';
        state.data.items.forEach((item, index) => {
            const row = element('tr'); row.dataset.id = item.id;
            const label = element('td'); label.append(element('strong', item.name), document.createTextNode(' '), element('span', 'Individuelles Material', 'badge badge-light'));
            if (item.description) label.append(element('div', item.description));
            if (item.note) label.append(element('small', 'Intern: ' + item.note, 'text-muted d-block'));
            row.append(label, element('td', Number(item.quantity).toLocaleString('de-DE') + ' ' + item.unit));
            row.append(element('td', [item.categoryName, item.groupName].filter(Boolean).join(' / ')));
            const check = element('td');
            const input = element('input', undefined, 'form-control form-control-sm'); input.type = 'number'; input.min = '0'; input.max = item.quantity; input.step = '0.001'; input.value = Number(item.checked);
            input.setAttribute('aria-label', 'Gepackte Menge ' + item.name); input.disabled = busy || !state.permissions.check;
            input.onchange = () => mutate('check', { id: item.id, revision: item.revision, checked: input.value }); check.append(input); row.append(check);
            if (field('unitPrice')) {
                // The authoritative rounded amount comes from the same Money calculation as exports.
                row.append(element('td', new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(Number(item.totalAmount) / 100)));
            }
            const actions = element('td');
            if (state.permissions.edit) {
                actions.append(button('Bearbeiten', 'Bearbeiten ' + item.name, () => edit(item)));
                if (index) actions.append(button('↑', 'Nach oben ' + item.name, () => reorder(item, -1)));
                if (index < state.data.items.length - 1) actions.append(button('↓', 'Nach unten ' + item.name, () => reorder(item, 1)));
                actions.append(button('Entfernen', 'Entfernen ' + item.name, () => { if (confirm(item.name + ' aus dem Projekt entfernen?')) mutate('delete', { id: item.id, revision: item.revision }); }));
            }
            row.append(actions); rows.append(row);
        });
    }
    document.querySelectorAll('[data-custom-material-add]').forEach(node => { node.disabled = true; node.onclick = () => edit(null); });
    modal.on('shown.bs.modal', () => field('name').focus());
    form.onsubmit = event => {
        event.preventDefault(); if (!form.reportValidity() || busy) return;
        const input = Object.fromEntries(new FormData(form));
        if (editing) { input.id = editing.id; input.revision = editing.revision; }
        mutate('save', input, true);
    };
    request().then(data => { state = data; render(); }).catch(e => error(e.message));
});
