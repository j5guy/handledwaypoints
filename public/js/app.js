// Small helpers. Every page works without this file; it only makes things smoother.
(function () {
    'use strict';

    var page = function () { return document.getElementById('page'); };

    // Replace the page body with the one in `html` (a full page), keeping the scroll position.
    function swap(html) {
        var next = new DOMParser().parseFromString(html, 'text/html');
        var fresh = next.getElementById('page');
        var current = page();
        if (!fresh || !current) { location.reload(); return; }
        current.innerHTML = fresh.innerHTML;
        var token = next.querySelector('meta[name="csrf-token"]');
        var meta = document.querySelector('meta[name="csrf-token"]');
        if (token && meta) meta.setAttribute('content', token.getAttribute('content'));
    }

    // Fetch the current page again and swap it in.
    function refresh() {
        return fetch(location.href, { credentials: 'same-origin' })
            .then(function (res) {
                if (!res.ok || new URL(res.url).pathname !== location.pathname) { location.reload(); return null; }
                return res.text();
            })
            .then(function (html) { if (html) swap(html); });
    }

    document.addEventListener('submit', function (e) {
        var form = e.target;
        if (!(form instanceof HTMLFormElement)) return;
        var confirmText = form.getAttribute('data-confirm');
        if (confirmText && !window.confirm(confirmText)) { e.preventDefault(); return; }
        if (!form.hasAttribute('data-ajax') || !window.fetch) return;

        // Tap a chore: send it in the background, then redraw. If anything goes wrong, fall back to a normal post.
        e.preventDefault();
        var button = form.querySelector('button');
        if (button) button.disabled = true;
        fetch(form.action, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(new FormData(form)).toString()
        }).then(function (res) {
            // The server redirects back to the page this was on; use that copy, which also carries any message.
            if (res.ok && new URL(res.url).pathname === location.pathname) return res.text().then(swap);
            if (res.ok) { location.href = res.url; return null; }
            return refresh(); // for example the chore was already taken off the list
        }).catch(function () {
            form.removeAttribute('data-ajax');
            form.submit();
        });
    });

    // The chore form: show only the parts that apply.
    var who = document.getElementById('who-chips');
    if (who) {
        var modeChips = document.getElementById('mode-chips');
        var syncMode = function () {
            if (modeChips) modeChips.hidden = who.querySelectorAll('input:checked').length < 2;
        };
        who.addEventListener('change', syncMode);
        syncMode();
    }
    var choreForm = document.getElementById('chore-form');
    if (choreForm) {
        var days = document.getElementById('days-chips');
        var date = document.getElementById('date-field');
        var syncWhen = function () {
            var once = choreForm.querySelector('input[name="repeat"]:checked');
            var isOnce = !!once && once.value === 'once';
            if (days) days.hidden = isOnce;
            if (date) date.hidden = !isOnce;
        };
        choreForm.addEventListener('change', function (e) { if (e.target && e.target.name === 'repeat') syncWhen(); });
        syncWhen();
    }

    // Admin > Directory: the preset buttons fill in the search boxes.
    document.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-preset]') : null;
        if (!b) return;
        var form = b.closest('form');
        var presets = {};
        try { presets = JSON.parse(form.getAttribute('data-presets') || '{}'); } catch (err) { presets = {}; }
        var p = presets[b.getAttribute('data-preset')];
        if (!p) return;
        Object.keys(p).forEach(function (k) { if (form.elements[k]) form.elements[k].value = p[k]; });
    });

    // Sign-up: start on the time zone this device is in.
    var zone = document.querySelector('select[data-detect-zone]');
    if (zone && window.Intl && Intl.DateTimeFormat) {
        var mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (mine && Array.prototype.some.call(zone.options, function (o) { return o.value === mine; })) zone.value = mine;
    }

    // Wall tablets: pages marked data-live quietly refresh, so a chore ticked on a phone shows up here too.
    // Skipped while the tab is hidden or someone is typing.
    setInterval(function () {
        var p = page();
        if (!p || !p.hasAttribute('data-live') || document.hidden) return;
        var active = document.activeElement;
        if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
        refresh();
    }, 30000);
})();
