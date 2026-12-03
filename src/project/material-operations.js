(() => {
    'use strict';
    const ops = window.AdamOperations, get = id => document.getElementById('material-' + id), root = get('operations');
    const node = (tag, text = '', cls = '') => { const n = document.createElement(tag); n.textContent = text; n.className = cls; return n; };
    const button = (text, fn, cls = 'btn btn-default') => { const b = node('button', text, cls); b.type = 'button'; b.onclick = fn; return b; };
    const state = ops.preference('material') || {}, expanded = new Set(), partial = new Map();
    let selected = new Set(), signature = '', selecting = false, view = state.view || 'open', routeReady = false, feedbackTimer;
    get('search').value = state.search || '';
    function saveState() { ops.preference('material', {search:get('search').value, source:get('source').value, destination:get('destination').value, group:get('group').value, category:get('category').value, type:get('type').value, view}); }
    function error(e) { get('error').textContent = e.message; get('error').hidden = false; }
    const blocked = () => new Set(ops.pending().filter(o => o.type === 'material').flatMap(o => (o.payload.items || []).map(i => i.id)));
    function filtered(data, route = true) {
        const search = get('search').value.trim().toLocaleLowerCase(), source = get('source').value, destination = get('destination').value;
        return data.items.filter(i => (!get('group').value || i.groups?.includes(Number(get('group').value))) && (!get('category').value || String(i.category) === get('category').value) && (!get('type').value || String(i.type) === get('type').value) &&
            (!search || [i.name,i.tag,...Object.values(i.fields || {})].join(' ').toLocaleLowerCase().includes(search)) && (!route || (view === 'arrived' ? destination && String(i.station) === destination : view === 'all' ? true : source ? String(i.station) === source : String(i.station) !== destination)));
    }
    function move(items) {
        try {
            const data = ops.current('material'), destination = Number(get('destination').value), busy = blocked();
            if (!data?.editable) throw new Error('Keine Berechtigung für Materialbewegungen.');
            if (!destination) throw new Error('Bitte zuerst eine Zielstation wählen.');
            if (!items.length || items.some(i => busy.has(i.id))) throw new Error('Diese Geräte haben bereits eine ausstehende Bewegung. Bitte Abgleich abwarten.');
            if (items.some(i => i.station === destination)) throw new Error('Das Material ist bereits am Ziel.');
            clearTimeout(feedbackTimer);get('feedback').textContent='';
            ops.enqueue('material', 'move', {destination, items:items.map(i => ({id:i.id,asset:i.asset,revision:i.revision,station:i.station}))}, items.length + ' Geräte verschieben');
            selected.clear(); partial.clear(); signature = ''; render(); get('error').hidden = true;
        } catch (e) { error(e); }
    }
    function picker(field, options, empty) {
        const el = get(field), value = el.dataset.ready ? el.value : state[field] || '';
        const next = JSON.stringify(options);
        if (el.dataset.options !== next) { el.replaceChildren(new Option(empty,''), ...options.map(([id,name]) => new Option(name,id))); el.value = value; el.dataset.options = next; }
        el.dataset.ready = '1';
    }
    function render() {
        get('sync').textContent = ops.status;
        // Material remains at its server-confirmed station until the receipt arrives.
        const data = ops.current('material'); if (!data) { get('list').replaceChildren();get('batch').hidden=true;get('undo').disabled=true;return; }
        picker('source', [[0,'Ohne Status'], ...data.stations.map(s => [s.id,s.name])], 'Alle Stationen');
        picker('destination', data.stations.map(s => [s.id,s.name]), 'Ziel wählen');
        if(!routeReady){get('route-settings').open=!get('destination').value;routeReady=true;}
        picker('group', (data.groups || []).map(g => [g.id,g.name]), 'Alle Materialgruppen');
        picker('category', [...new Map(data.items.map(i => [i.category,i.categoryName])).entries()].filter(([id]) => id), 'Alle Kategorien');
        picker('type', [...new Map(data.items.map(i => [i.type,i.name])).entries()], 'Alle Materialtypen');
        const pending = ops.pending().filter(o => o.type === 'material'), busy = blocked();
        const next = JSON.stringify([data,pending,...['search','source','destination','group','category','type'].map(f=>get(f).value),[...selected],selecting,view,[...expanded],[...partial]]);
        if (signature === next) return; signature = next;
        const station = id => data.stations.find(s => s.id === id)?.name || (id ? 'Entfernter Status' : 'Ohne Status');
        get('route').textContent = (get('source').value ? station(Number(get('source').value)) : 'Alle Stationen') + ' → ' + (get('destination').value ? station(Number(get('destination').value)) : 'Ziel wählen');
        if (!get('destination').value) get('route-settings').open = true;
        get('swap').disabled = !get('destination').value || !get('source').value || get('source').value === '0';
        for (const b of root.querySelectorAll('[data-material-view]')) b.setAttribute('aria-pressed',String(b.dataset.materialView === view));
        const all = filtered(data,false), atDestination = all.filter(i => String(i.station) === get('destination').value).length;
        get('distribution').textContent = get('destination').value ? atDestination + ' von ' + all.length + ' Geräten am Ziel · ' + (get('source').value ? all.filter(i=>String(i.station)===get('source').value).length + ' am Ausgangsort' : 'alle Ausgangsorte') : 'Transportweg wählen, dann Material verschieben.';
        get('progress').max = all.length || 1; get('progress').value = atDestination; get('progress').hidden = !get('destination').value;
        const available = filtered(data), ids = new Set(available.map(i=>i.id)); selected = new Set([...selected].filter(id=>ids.has(id)&&!busy.has(id)));
        get('batch').hidden = !selected.size; get('move').textContent = selected.size + ' Geräte verschieben'; get('move').disabled = !data.editable || !get('destination').value;
        get('select').disabled = !data.editable; get('select').textContent = selecting ? 'Auswahl beenden' : 'Mehrere auswählen';
        get('undo').disabled = !data.editable || !data.undo || pending.length > 0;
        get('pending').textContent = pending.length ? pending.map(o => o.error ? 'Nicht gespeichert: ' + o.error : 'Bewegung ausstehend · noch nicht vom Server bestätigt').join(' · ') : '';
        const groups = new Map();
        for (const item of available) { const key = [item.instance,item.type,item.station].join(':'); if (!groups.has(key)) groups.set(key,[]); groups.get(key).push(item); }
        const fragment = document.createDocumentFragment();
        if (!groups.size) fragment.append(node('p', data.items.length ? (view === 'open' ? 'Hier ist nichts mehr offen. Transportiertes Material findest du unter „Am Ziel“.' : 'Kein Material für diese Auswahl.') : 'Noch kein Material zugeordnet.', 'live-empty'));
        for (const [key,items] of groups) {
            const section = node('section','','material-group'), details = node('details'); details.open = expanded.has(key);
            const summary = node('summary'), label = node('span','','live-label'); label.append(node('strong',items[0].name),node('small',items.length+' Stück · '+station(items[0].station),'d-block'));
            if (items[0].image) { const img = node('img'); img.src=items[0].image;img.alt='';img.loading='lazy';img.width=48;img.height=48;img.onerror=()=>img.remove();summary.append(img); }
            summary.append(label);details.append(summary);
            const actions = node('div','','material-group-actions'), moving = items.some(i=>busy.has(i.id)), canMove = data.editable && !moving && get('destination').value && items[0].station !== Number(get('destination').value);
            const all = button('Alle '+items.length+' verschieben',()=>move(items),'btn btn-primary'); all.disabled=!canMove;
            const subset = button('Teilmenge',()=>{partial.set(key,{count:1,interchangeable:false});signature='';render();});subset.disabled=!canMove;
            const choose = button(items.every(i=>selected.has(i.id))?'Abwählen':'Gruppe auswählen',()=>{const remove=items.every(i=>selected.has(i.id));for(const item of items)remove?selected.delete(item.id):selected.add(item.id);signature='';render();}); choose.disabled=!data.editable||moving;
            if (selecting) actions.append(choose); else { if(items.length>1)actions.append(subset);actions.append(all); }
            if (moving) actions.append(node('small','Abgleich ausstehend','d-block'));
            details.ontoggle = () => {if(details.open)expanded.add(key);else expanded.delete(key);actions.hidden=details.open;}; actions.hidden=details.open;
            if (partial.has(key) && !details.open) {
                const p=partial.get(key), controls=node('div','','material-quantity'), quantity=node('input','','form-control');quantity.type='number';quantity.inputMode='numeric';quantity.min=1;quantity.max=items.length;quantity.value=Math.min(p.count,items.length);quantity.setAttribute('aria-label','Menge für '+items[0].name);
                const submit=button(quantity.value+' verschieben',()=>{const count=Number(quantity.value);if(!Number.isInteger(count)||count<1||count>items.length)return error(new Error('Bitte eine gültige Menge wählen.'));if(!p.interchangeable||items.some(i=>i.serialized)){expanded.add(key);signature='';render();return;}move(items.slice(0,count));},'btn btn-primary');
                const update=()=>{p.count=Number(quantity.value);submit.textContent=quantity.value+' verschieben';};quantity.oninput=update;
                controls.append(button('−',()=>{quantity.value=Math.max(1,Number(quantity.value)-1);update();}),quantity,button('+',()=>{quantity.value=Math.min(items.length,Number(quantity.value)+1);update();}),submit);
                const interchange=node('label','','material-interchange'),check=node('input');check.type='checkbox';check.checked=p.interchangeable;check.onchange=()=>p.interchangeable=check.checked;interchange.append(check,document.createTextNode(' Geräte sind austauschbar – nur Menge zählt'));
                interchange.hidden=items.some(i=>i.serialized);controls.append(interchange,node('small','Für bestimmte Inventarnummern: Gruppe öffnen und Geräte auswählen.','d-block'));actions.replaceChildren(controls);
            }
            for (const item of items) {
                const row=node('div','','live-row');row.dataset.material=item.id;row.dataset.pending=busy.has(item.id);
                const check=node('input');check.type='checkbox';check.checked=selected.has(item.id);check.disabled=!data.editable||busy.has(item.id);check.setAttribute('aria-label',item.name+' '+item.tag+' auswählen');check.onchange=()=>{check.checked?selected.add(item.id):selected.delete(item.id);signature='';render();};
                const info=node('div','','live-label');info.append(node('strong',item.tag||'Gerät '+item.asset));for(const [name,value] of Object.entries(item.fields||{}))info.append(node('small',name+': '+value));
                const action=button('Verschieben',()=>move([item]));action.disabled=!canMove;row.append(check,info,action);details.append(row);
            }
            section.append(details,actions);fragment.append(section);
        }
        get('list').replaceChildren(fragment);
    }
    for (const name of ['search','source','destination','group','category','type']) get(name).addEventListener(name==='search'?'input':'change',()=>{selected.clear();saveState();signature='';render();});
    get('swap').onclick=()=>{const value=get('source').value;get('source').value=get('destination').value;get('destination').value=value;view='open';selected.clear();saveState();signature='';render();};
    for(const b of root.querySelectorAll('[data-material-view]'))b.onclick=()=>{view=b.dataset.materialView;selected.clear();saveState();signature='';render();};
    get('select').onclick=()=>{selecting=!selecting;selected.clear();signature='';render();};
    get('select-visible').onclick=()=>{for(const item of filtered(ops.current('material')))if(!blocked().has(item.id))selected.add(item.id);signature='';render();};
    get('move').onclick=()=>move(ops.current('material').items.filter(i=>selected.has(i.id)));
    get('undo').onclick=()=>{try{const data=ops.current('material');if(data.undo&&!ops.pending().some(o=>o.type==='material'))ops.enqueue('material','undo',{operation:data.undo},'Materialbewegung rückgängig');}catch(e){error(e);}};
    window.materialBarcodeScanned=(value,type)=>{window.ajaxcall('assets/barcodes/search.php',{text:value,type},result=>{const asset=Number(result.response?.asset?.assets_id),items=filtered(ops.current('material')).filter(i=>i.asset===asset);if(items.length!==1)return error(new Error('Barcode nicht eindeutig in der aktuellen Transportliste. Bitte Suche oder Ausgangsort prüfen.'));selected.add(items[0].id);expanded.add([items[0].instance,items[0].type,items[0].station].join(':'));signature='';render();});};
    window.addEventListener('adamrms:operation-saved',e=>{if(e.detail.type!=='material')return;const count=e.detail.result.operation?.changes?.length||0;get('feedback').textContent=e.detail.action==='undo'?'Bewegung rückgängig gemacht.':count+' '+(count===1?'Gerät verschoben.':'Geräte verschoben.');get('error').hidden=true;clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{get('feedback').textContent='';},10000);signature='';render();});
    ops.material={mount:target=>{target.append(root);render();void ops.load('material',true).catch(error);}};
    $(document).on('shown.bs.tab','a[href="#assets-board"]',()=>ops.material.mount(document.getElementById('material-regular-mount')));
    document.getElementById('material-regular-mount').append(document.getElementById('material-operations-home'));
    if(location.hash==='#assets-board')ops.material.mount(document.getElementById('material-regular-mount'));
    ops.subscribe(render);
})();
