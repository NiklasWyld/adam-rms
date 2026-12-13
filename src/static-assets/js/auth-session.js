/* Shared by all authenticated pages: retain the page and only replay requests refused before execution. */
(function () {
    'use strict';
    var config = JSON.parse(document.getElementById('adamrms-auth-config').textContent);
    var root = new URL(config.root, location.href), apiPath = root.pathname.replace(/\/$/, '') + '/api/';
    var nativeFetch = window.fetch.bind(window), pending = null, csrf = null, waiting = 0;
    function isApi(url) { return url.origin === location.origin && url.pathname.indexOf(apiPath) === 0; }
    function identity(state) { return String(state.user) === String(config.user) && String(state.instance) === String(config.instance); }
    async function session() {
        var response = await nativeFetch(new URL(apiPath + 'login/session.php', location.origin), { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) return null;
        var result = await response.json();
        return result.result ? result.response : null;
    }
    function mismatch() { return new Error('Konto oder Unternehmen wurde gewechselt. Deine Eingaben bleiben erhalten. Melde dich mit dem ursprünglichen Konto und Unternehmen an.'); }
    async function reauthenticate() {
        if (pending) return pending;
        pending = (async function () {
            var state = await session();
            if (state) { if (!identity(state)) throw mismatch(); csrf = state.csrf; config.nonce = state.nonce; return; }
            await new Promise(function (resolve, reject) {
                var dialog = document.createElement('dialog');
                dialog.id = 'adamrms-reauth'; dialog.setAttribute('aria-labelledby', 'adamrms-reauth-title');
                dialog.style.cssText = 'max-width:460px;width:calc(100% - 32px);border:0;border-radius:8px;padding:24px;z-index:10000';
                dialog.innerHTML = '<h2 id="adamrms-reauth-title">Erneut anmelden</h2>' +
                    '<p>Deine Sitzung ist abgelaufen. Deine Eingaben bleiben hier. Noch nicht ausgeführte Anfragen werden nach der Anmeldung fortgesetzt.</p>' +
                    '<form><label class="d-block">Benutzername oder E-Mail<input class="form-control" name="username" autocomplete="username" required></label>' +
                    '<label class="d-block">Passwort<input class="form-control" name="password" type="password" autocomplete="current-password" required></label>' +
                    '<label class="d-block"><input type="checkbox" name="remember"> 30 Tage angemeldet bleiben</label>' +
                    '<p role="alert" class="text-danger"></p><button class="btn btn-primary" type="submit">Anmelden und fortsetzen</button></form>' +
                    '<p class="mt-3"><a target="_blank" rel="noopener" href="' + root.href.replace(/\/$/, '') + '/login/">Mit Google / Microsoft in einem neuen Tab anmelden</a></p>' +
                    '<button type="button" class="btn btn-secondary" data-check>Ich bin wieder angemeldet</button> ' +
                    '<button type="button" class="btn btn-link" data-cancel>Abbrechen</button>';
                var alert = dialog.querySelector('[role=alert]'), form = dialog.querySelector('form');
                async function check() {
                    var current = await session();
                    if (!current) throw new Error('Die Anmeldung ist noch nicht abgeschlossen.');
                    if (!identity(current)) throw mismatch();
                    csrf = current.csrf; config.nonce = current.nonce;
                    window.removeEventListener('focus', focus);
                    dialog.close(); dialog.remove(); resolve();
                }
                function error(e) { alert.textContent = e.message || 'Die Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.'; }
                function focus() { check().catch(function () {}); }
                window.addEventListener('focus', focus);
                function cancel() { window.removeEventListener('focus', focus); dialog.close(); dialog.remove(); reject(new Error('Nicht gespeichert. Die Anmeldung wurde abgebrochen; deine Eingaben bleiben erhalten.')); }
                dialog.addEventListener('cancel', function (e) { e.preventDefault(); cancel(); });
                dialog.querySelector('[data-cancel]').onclick = cancel;
                dialog.querySelector('[data-check]').onclick = function () { check().catch(error); };
                form.onsubmit = async function (event) {
                    event.preventDefault(); var button = form.querySelector('button'); button.disabled = true; alert.textContent = '';
                    try {
                        var body = new URLSearchParams({ formInput: form.elements.username.value, password: form.elements.password.value,
                            remember: form.elements.remember.checked ? '1' : '0', expectedUser: String(config.user) });
                        var response = await nativeFetch(new URL(apiPath + 'login/login.php', location.origin), { method: 'POST', credentials: 'same-origin', body: body });
                        var result = await response.json();
                        form.elements.password.value = '';
                        if (!response.ok || !result.result) throw new Error(result.error && result.error.message || 'Anmeldung fehlgeschlagen.');
                        await check();
                    } catch (e) { error(e); } finally { button.disabled = false; }
                };
                document.body.appendChild(dialog); dialog.showModal(); form.elements.username.focus();
            });
        })();
        try { return await pending; } finally { pending = null; }
    }
    function featureToken(url) {
        if (!csrf) return null;
        var routes = { 'projects/channelPlanning.php': 'channelPlanning', 'rooms/action.php': 'roomPlanning',
            'taskPlanning/action.php': 'taskPlanning', 'taskPlanning/settings.php': 'taskTickSettings',
            'shoppingLists/action.php': 'shoppingLists', 'projects/shiftPlanning.php': 'shiftPlanning',
            'projects/attendance.php': 'projectOperations', 'projects/assets/operations.php': 'projectOperations', 'projects/assets/custom.php': 'projectOperations', 'projects/newQuickComment.php': 'projectOperations',
            'instances/createUser.php': 'instanceUserAccounts', 'instances/resetUserPassword.php': 'instanceUserAccounts' };
        return csrf[routes[url.pathname.slice(apiPath.length)]] || null;
    }
    async function prepared(request) {
        var url = new URL(request.url), headers = new Headers(request.headers);
        headers.set('X-AdamRMS-Session', config.nonce || '');
        headers.set('X-AdamRMS-User', String(config.user)); headers.set('X-AdamRMS-Instance', String(config.instance));
        var token = featureToken(url), type = headers.get('Content-Type') || '', body;
        if (csrf && request.method !== 'GET' && request.method !== 'HEAD') {
            if (type.indexOf('application/x-www-form-urlencoded') === 0 || type.indexOf('multipart/form-data') === 0) {
                body = type.indexOf('multipart/form-data') === 0 ? await request.clone().formData() : new URLSearchParams(await request.clone().text());
                if (token && body.has('csrf')) body.set('csrf', token);
                if (token && body.has('csrf_token')) body.set('csrf_token', token);
                if (body.has('planningCsrf')) body.set('planningCsrf', csrf.planningFiles);
                if (type.indexOf('multipart/form-data') === 0) headers.delete('Content-Type');
            } else if (type.indexOf('application/json') === 0 && token) {
                var data = await request.clone().json();
                if (Object.prototype.hasOwnProperty.call(data, 'csrf')) data.csrf = token;
                body = JSON.stringify(data);
            }
            if (headers.has('X-Shift-CSRF')) headers.set('X-Shift-CSRF', csrf.shiftPlanning);
        }
        return new Request(request, Object.assign({ headers: headers }, body === undefined ? {} : { body: body }));
    }
    window.fetch = async function (input, options) {
        var request = new Request(input, options), url = new URL(request.url);
        if (!isApi(url) || url.pathname.indexOf(apiPath + 'login/') === 0) return nativeFetch(request);
        var response = await nativeFetch(await prepared(request.clone()));
        if (response.status !== 401) return response;
        var result;
        try { result = await response.clone().json(); } catch (_) { return response; }
        if (!result.error || result.error.code !== 'AUTH' || result.error.notExecuted !== true) return response;
        if (request.headers.get('X-AdamRMS-Background') === '1') {
            // A valid renewed session can be recovered silently; expired sessions never open a background dialog.
            var state = await session().catch(function () { return null; });
            if (!state || !identity(state)) return response;
            csrf = state.csrf; config.nonce = state.nonce;
            return await nativeFetch(await prepared(request.clone()));
        }
        waiting++;
        try {
            await reauthenticate();
            if (request.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            // Exactly one replay. Network errors and application/permission/conflict errors are never replayed.
            return await nativeFetch(await prepared(request.clone()));
        } finally { waiting--; }
    };
    // Route jQuery through the same gate before its success/error callbacks can run.
    if (window.jQuery) jQuery.ajaxTransport('+*', function (options) {
        var url = new URL(options.url, location.href);
        if (!isApi(url) || options.async === false || options.dataTypes.indexOf('script') !== -1) return;
        var controller = new AbortController();
        return {
            send: function (headers, complete) {
                if (options.contentType && options.hasContent && !headers['Content-Type']) headers['Content-Type'] = options.contentType;
                headers['X-Requested-With'] = 'XMLHttpRequest';
                window.fetch(url.href, { method: options.type, headers: headers, credentials: 'same-origin',
                    body: options.hasContent ? options.data : undefined, signal: controller.signal }).then(async function (response) {
                    var text = await response.text(), allHeaders = '';
                    response.headers.forEach(function (value, key) { allHeaders += key + ': ' + value + '\r\n'; });
                    complete(response.status, response.statusText, { text: text }, allHeaders);
                }).catch(function (error) { complete(0, error.name === 'AbortError' ? 'abort' : error.message); });
            },
            abort: function () { controller.abort(); }
        };
    });
    window.addEventListener('beforeunload', function (event) {
        if (waiting) { event.preventDefault(); event.returnValue = ''; }
    });
})();
