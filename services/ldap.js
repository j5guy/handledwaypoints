// Directory (LDAP / Active Directory) sign-in. A person types their directory username and password on the normal
// sign-in page; the first success makes a house for them (unless an administrator turned that off), and an
// administrator can let more directory names open the same house (a second parent), so a family shares one.
//
//  - A house made here with its own password is never taken over by a directory name that happens to match.
//  - Local sign-in never touches the directory, so a house with a local password can always get in to fix settings.
//  - The service account's password is stored encrypted and never sent to a page.
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { Client } = require('ldapts');
const Settings = require('../models/settings');
const Household = require('../models/household');
const dir = require('./ldapDirectory');
const audit = require('./audit');
const siteSettings = require('./settings');
const secretCrypto = require('../utils/secretCrypto');

const DEFAULTS = {
    enabled: false, url: '', startTLS: false, verifyCertificate: true, bindDN: '', bindPasswordEnc: '', searchBase: '',
    searchFilter: '(uid={{username}})', usernameAttribute: 'uid', nameAttribute: 'cn', emailAttribute: 'mail',
    autoCreate: true, approval: false, autoGroup: '', requiredGroup: '', adminGroup: ''
};

// The buttons on the admin page only fill in the form.
const PRESETS = {
    openldap: { searchFilter: '(uid={{username}})', usernameAttribute: 'uid', nameAttribute: 'cn', emailAttribute: 'mail' },
    ad: { searchFilter: '(&(objectClass=user)(sAMAccountName={{username}}))', usernameAttribute: 'sAMAccountName', nameAttribute: 'displayName', emailAttribute: 'mail' },
    freeipa: { searchFilter: '(&(objectClass=posixAccount)(uid={{username}}))', usernameAttribute: 'uid', nameAttribute: 'cn', emailAttribute: 'mail' }
};

// Tests swap this to run against an in-memory directory.
let clientFactory = null;
const setClientFactory = (fn) => { clientFactory = fn; };

async function getConfig() {
    const doc = await Settings.findById('site').select('ldap').lean();
    const saved = (doc && doc.ldap) || {};
    return { ...DEFAULTS, ...saved, bindPassword: saved.bindPasswordEnc ? secretCrypto.decrypt(saved.bindPasswordEnc) : '' };
}

const isEnabled = async () => { const c = await getConfig(); return !!(c.enabled && c.url && c.searchBase); };

// A client that upgrades a plain ldap:// connection with StartTLS before the first bind or search.
function startTlsClient(cfg) {
    const client = new Client(dir.clientOptions(cfg));
    let started = false;
    const upgrade = async () => { if (!started) { started = true; await client.startTLS({ rejectUnauthorized: cfg.verifyCertificate !== false }); } };
    for (const name of ['bind', 'search']) {
        const orig = client[name].bind(client);
        client[name] = async (...a) => { await upgrade(); return orig(...a); };
    }
    return client;
}

function newClient(cfg) {
    if (clientFactory) return clientFactory(cfg);
    if (cfg.startTLS && /^ldap:/i.test(cfg.url)) return startTlsClient(cfg);
    return new Client(dir.clientOptions(cfg));
}

const wanted = (cfg) => ['*', '+', 'memberOf', cfg.usernameAttribute, cfg.nameAttribute, cfg.emailAttribute].filter(Boolean);
const runtime = (cfg) => ({ ...cfg, tlsVerify: cfg.verifyCertificate !== false, attributes: wanted(cfg) });

const first = (v) => (Array.isArray(v) ? v[0] : v);
const asList = (v) => (v === undefined || v === null ? [] : [].concat(v).map(String));
const attr = (entry, name) => { if (!name) return ''; const k = Object.keys(entry).find((x) => x.toLowerCase() === name.toLowerCase()); return k ? String(first(entry[k]) || '') : ''; };
const sanitize = (s) => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 39);
const sameDn = (a, b) => String(a).trim().toLowerCase().replace(/\s*,\s*/g, ',') === String(b).trim().toLowerCase().replace(/\s*,\s*/g, ',');

function profileOf(entry, cfg, typed) {
    const groups = asList(entry.memberOf || entry.memberof);
    const inGroup = (g) => !!g && groups.some((x) => sameDn(x, g));
    return {
        dn: entry.dn,
        username: sanitize(attr(entry, cfg.usernameAttribute) || typed),
        displayName: attr(entry, cfg.nameAttribute) || '',
        email: attr(entry, cfg.emailAttribute) || '',
        groups,
        allowed: !cfg.requiredGroup || inGroup(cfg.requiredGroup),
        isAdmin: inGroup(cfg.adminGroup)
    };
}

const WAITING = 'Thanks! An administrator needs to approve you before you can sign in.';

// Tell the administrators (by email, if it is set up) that someone is waiting. Best effort.
async function notifyAdmins(p) {
    const mailer = require('./mailer');
    if (!(await mailer.isConfigured())) return;
    const site = await siteSettings.get();
    for (const a of await Household.find({ isAdmin: true, email: { $ne: '' } }).lean()) {
        await mailer.sendMail({ to: a.email, subject: `${site.siteName}: ${p.displayName || p.username} is waiting for approval`, text: `${p.displayName || p.username} (${p.username}) signed in with the directory and needs approval. Open Admin > Houses to approve or decline.` });
    }
}

const HOUSE_NAME_RE = /^[a-z0-9._-]{3,40}$/;
const generic = 'The directory could not be reached. Houses with their own password can still sign in.';

// Checks credentials against the directory. Resolves { ok:true, profile } | { ok:false, reason, message }; never throws.
async function lookup(username, password, cfg) {
    try {
        const r = await dir.authenticate({ username, password }, runtime(cfg), { newClient });
        if (!r.ok) return { ok: false, reason: r.reason, message: 'That name and password do not match.' };
        return { ok: true, profile: profileOf(r.entry, cfg, username) };
    } catch (err) {
        if (err.name === 'ServiceAccountError') return { ok: false, reason: 'service-account', message: 'The directory service account could not sign in. An administrator needs to check Admin > Directory.' };
        if (/^unexpected number of matches/.test(err.message)) return { ok: false, reason: 'ambiguous', message: 'More than one directory entry matches that name. An administrator needs to make the search filter more specific.' };
        return { ok: false, reason: 'unavailable', message: generic, detail: err.message };
    }
}

// Signs a person in with the directory. Resolves { house } or { denied: 'message' }; { denied: null } = directory is off.
async function signIn(typed, password) {
    const cfg = await getConfig();
    if (!cfg.enabled || !cfg.url || !cfg.searchBase) return { denied: null };
    const r = await lookup(typed, password, cfg);
    if (!r.ok) return { denied: r.message, reason: r.reason };
    const p = r.profile;
    if (!p.allowed) return { denied: 'Your directory account is not in the group that may use this site.', reason: 'group' };
    if (!HOUSE_NAME_RE.test(p.username)) return { denied: `The directory name "${p.username}" cannot be used as a sign-in name here.`, reason: 'username' };

    let house = await Household.findOne({ authSource: 'ldap', $or: [{ username: p.username }, { directoryUsers: p.username }] });
    if (house && house.status === 'pending') return { denied: WAITING, reason: 'pending' };
    let pending = false;
    if (!house) {
        if (await Household.exists({ username: p.username })) {
            return { denied: `A house named ${p.username} already exists here with its own password. Sign in with that password.`, reason: 'local-conflict' };
        }
        if (!cfg.autoCreate) return { denied: 'No house is set up for you yet. Ask an administrator.', reason: 'not-provisioned' };
        // With approval on, only members of the auto-sign-up group (if one is set) get in straight away.
        const auto = !cfg.approval || (!!cfg.autoGroup && p.groups.some((g) => sameDn(g, cfg.autoGroup)));
        pending = !auto;
        house = new Household({
            status: pending ? 'pending' : 'active', name: `${p.displayName || p.username}'s house`.slice(0, 60), username: p.username, authSource: 'ldap',
            passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 4), timezone: await siteSettings.defaultTimezone()
        });
        await audit.record(null, pending ? 'ldap.request' : 'ldap.create', p.username, p.dn);
    }
    if (p.email && !house.email) house.email = p.email.toLowerCase().slice(0, 120);
    if (cfg.adminGroup) {
        // Never demote the last administrator: that would lock everyone out of Admin.
        const demoting = !p.isAdmin && house.isAdmin;
        const lastOne = demoting && (await Household.countDocuments({ isAdmin: true, _id: { $ne: house._id } })) === 0;
        if (!lastOne) house.isAdmin = p.isAdmin;
    }
    await house.save();
    if (pending) { notifyAdmins(p).catch(() => {}); return { denied: WAITING, reason: 'pending' }; }
    return { house };
}

async function testConnection(cfg) {
    try { return await dir.testConnection(runtime(cfg), { newClient }); } catch (err) { return { ok: false, message: err.message }; }
}

// Admin page: what would happen if this person signed in? Never creates or changes anything.
async function tryLogin(username, password, cfg) {
    const r = await lookup(username, password, cfg);
    if (!r.ok) return { ok: false, message: r.message, detail: r.detail };
    const p = r.profile;
    const existing = await Household.findOne({ $or: [{ username: p.username }, { directoryUsers: p.username }] });
    let house;
    if (!existing) house = !cfg.autoCreate ? 'none (automatic creation is off)' : cfg.approval && !(cfg.autoGroup && p.groups.some((g) => sameDn(g, cfg.autoGroup))) ? 'none yet (a request would wait for approval)' : 'none yet (one would be made)';
    else if (existing.authSource === 'ldap') house = `opens "${existing.name}"`;
    else house = 'a house with its own password has this name (sign-in would be refused)';
    return { ok: true, profile: p, house, role: cfg.adminGroup ? (p.isAdmin ? 'administrator' : 'regular') : 'unchanged' };
}

// Saves the form. A blank password keeps the stored one; `clearPassword` removes it.
async function saveConfig(b) {
    const s = await Settings.get();
    const cur = s.ldap || {};
    const str = (v, max = 400) => String(v || '').trim().slice(0, max);
    const next = {
        enabled: b.enabled === '1', url: str(b.url), startTLS: b.startTLS === '1', verifyCertificate: b.verifyCertificate === '1',
        bindDN: str(b.bindDN), bindPasswordEnc: b.clearPassword === '1' ? '' : b.bindPassword ? secretCrypto.encrypt(String(b.bindPassword)) : (cur.bindPasswordEnc || ''),
        searchBase: str(b.searchBase), searchFilter: str(b.searchFilter) || DEFAULTS.searchFilter,
        usernameAttribute: str(b.usernameAttribute, 60) || 'uid', nameAttribute: str(b.nameAttribute, 60) || 'cn', emailAttribute: str(b.emailAttribute, 60) || 'mail',
        autoCreate: b.autoCreate === '1', approval: b.approval === '1', autoGroup: str(b.autoGroup), requiredGroup: str(b.requiredGroup), adminGroup: str(b.adminGroup)
    };
    const problems = [];
    if (next.url && !/^ldaps?:\/\/[^\s]+$/i.test(next.url)) problems.push('The server address must start with ldap:// or ldaps://.');
    if (!next.searchFilter.includes('{{username}}')) problems.push('The search filter must contain {{username}}.');
    if (next.enabled && (!next.url || !next.searchBase)) problems.push('Enter the server address and the search base to turn directory sign-in on.');
    if (problems.length) return { problems };
    s.ldap = next;
    await s.save();
    return { saved: true };
}

const settingsView = async () => { const c = await getConfig(); const { bindPassword, bindPasswordEnc, ...rest } = c; return { ...rest, hasPassword: !!(bindPassword || bindPasswordEnc) }; };

module.exports = { DEFAULTS, PRESETS, getConfig, isEnabled, signIn, lookup, testConnection, tryLogin, saveConfig, settingsView, setClientFactory, profileOf, sanitize, sameDn, HOUSE_NAME_RE };
