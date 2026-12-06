// Site settings as pages may see them: everything except the secret-bearing smtp and ldap parts, which are read only by
// services/mailer.js and services/ldap.js. Not cached: it is one small document, and a cache would only go stale.
const Settings = require('../models/settings');
const accents = require('../config/accents');
const config = require('../config/config');

const DEFAULTS = { siteName: 'Handled Waypoints', tagline: 'Chores for the whole house', accent: 'lime', mode: 'system', signupsOpen: true, defaultTimezone: '', publicUrl: '' };

async function get() {
    const doc = await Settings.findById('site').lean();
    const { smtp, ldap, logo, _id, __v, createdAt, updatedAt, ...rest } = doc || {};
    const has = !!(logo && logo.data);
    return { ...DEFAULTS, ...rest, icons: rest.icons || {}, logoUrl: has ? `/brand/logo?v=${logo.v || 0}` : '', logoMime: has ? logo.mime : '' };
}

// What a person sees: their own choice, else the house's, else the site's.
function look(site, house, person) {
    const mode = (person && person.mode) || (house && house.mode) || site.mode || 'system';
    const key = person && accents[person.accent] ? person.accent : house && accents[house.accent] ? house.accent : (accents[site.accent] ? site.accent : 'lime');
    return { mode, accent: key };
}

// CSS for the accent in both themes. `mode` 'light' / 'dark' forces one (data-theme on <html>); 'system' follows the device.
function accentCss(key) {
    const a = accents[key] || accents.lime;
    return `:root{--accent:${a.light};--accent-ink:#ffffff}`
        + `@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--accent:${a.dark};--accent-ink:#0a0a0a}}`
        + `:root[data-theme="dark"]{--accent:${a.dark};--accent-ink:#0a0a0a}`;
}

// The accent as a pair, for the browser bar and the manifest.
function accentColors(key) {
    const a = accents[key] || accents.lime;
    return { light: a.light, dark: a.dark };
}

// New houses are made when sign-ups are on (and SIGNUPS is not 'closed'), or when there are none at all.
async function signupsAllowed(houseCount) {
    if (houseCount === 0) return true;
    if (!config.signupsOpen) return false;
    return (await get()).signupsOpen !== false;
}

async function defaultTimezone() {
    return (await get()).defaultTimezone || config.defaultTimezone;
}

module.exports = { get, look, accentCss, accentColors, signupsAllowed, defaultTimezone, DEFAULTS };
