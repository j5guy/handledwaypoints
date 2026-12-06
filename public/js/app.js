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
        var days = document.getElementById('days-field');
        var date = document.getElementById('date-field');
        var scope = document.getElementById('scope-field');
        var monthDays = document.getElementById('monthdays-field');
        var hintWeekly = document.getElementById('days-hint-weekly');
        var syncWhen = function () {
            var picked = choreForm.querySelector('input[name="freq"]:checked');
            var f = picked ? picked.value : 'daily';
            if (days) days.hidden = f !== 'custom' && f !== 'weekly';
            if (monthDays) monthDays.hidden = f !== 'monthly';
            if (date) date.hidden = f !== 'once';
            if (scope) scope.hidden = f === 'once';
            if (hintWeekly) hintWeekly.hidden = f !== 'weekly';
        };
        choreForm.addEventListener('change', function (e) { if (e.target && e.target.name === 'freq') syncWhen(); });
        // Points: the standard buttons and "another number" take turns.
        var other = document.getElementById('points-other');
        if (other) {
            other.addEventListener('input', function () {
                if (other.value === '') return;
                Array.prototype.forEach.call(choreForm.querySelectorAll('input[name="points"]'), function (r) { r.checked = false; });
            });
            choreForm.addEventListener('change', function (e) { if (e.target && e.target.name === 'points') other.value = ''; });
        }
        syncWhen();
    }

    // The sun: flip light and dark on the spot, then let the form save it.
    document.addEventListener('submit', function (e) {
        var f = e.target;
        if (!f.hasAttribute || !f.hasAttribute('data-theme-toggle')) return;
        var root = document.documentElement;
        var now = root.getAttribute('data-theme') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
        f.elements.mode.value = now === 'dark' ? 'light' : 'dark';
    }, true);

    // Profile: a chosen picture is cropped to a 128px square, sent as a small data URL, and saved at once.
    var avatarFile = document.querySelector('[data-avatar-file]');
    if (avatarFile) {
        avatarFile.addEventListener('change', function () {
            var file = avatarFile.files && avatarFile.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function () {
                var img = new Image();
                img.onload = function () {
                    var side = Math.min(img.width, img.height);
                    var c = document.createElement('canvas');
                    c.width = 128; c.height = 128;
                    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
                    var form = avatarFile.form;
                    form.elements.avatar.value = c.toDataURL('image/jpeg', 0.85);
                    form.submit();
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    // Admin > Icons: turn the chosen picture into a small data URL (rasters are shrunk to 256px) for the form.
    var logoFile = document.querySelector('[data-logo-file]');
    if (logoFile) {
        var logoForm = logoFile.form;
        var preview = document.querySelector('[data-logo-preview]');
        var useUrl = function (url) {
            if (url.length > 95000) { alert('That picture is too big. Try a smaller one.'); logoFile.value = ''; return; }
            logoForm.elements.logo.value = url;
            if (preview) preview.src = url;
        };
        logoFile.addEventListener('change', function () {
            var file = logoFile.files && logoFile.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function () {
                if (file.type === 'image/svg+xml') return useUrl(reader.result);
                var img = new Image();
                img.onload = function () {
                    var c = document.createElement('canvas');
                    var s = Math.min(1, 256 / Math.max(img.width, img.height));
                    c.width = Math.max(1, Math.round(img.width * s));
                    c.height = Math.max(1, Math.round(img.height * s));
                    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                    useUrl(c.toDataURL('image/png'));
                };
                img.src = reader.result;
            };
            reader.readAsDataURL(file);
        });
    }

    // Requests: one-off or regular shows the date or the days.
    var reqForm = document.getElementById('request-form');
    if (reqForm) {
        var reqSync = function () {
            var kind = reqForm.querySelector('input[name="repeat"]:checked');
            var regular = !!kind && kind.value === 'days';
            document.getElementById('req-days').hidden = !regular;
            document.getElementById('req-date').hidden = regular;
        };
        reqForm.addEventListener('change', function (e) { if (e.target && e.target.name === 'repeat') reqSync(); });
        reqSync();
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

    // Pop-up cards (Admin > Directory users): a button with data-open="id" opens that <dialog>; Close, Escape and a tap outside close it.
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var open = t.closest('[data-open]');
        if (open) {
            var d = document.getElementById(open.getAttribute('data-open'));
            if (d && d.showModal) d.showModal();
            return;
        }
        if (t.closest('[data-close]')) { var dlg = t.closest('dialog'); if (dlg) dlg.close(); return; }
        if (t.tagName === 'DIALOG' && t.classList.contains('popup')) t.close();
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
