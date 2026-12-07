const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const Household = require('../models/household');
const DirectoryUser = require('../models/directoryUser');
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Claim = require('../models/claim');
const Reward = require('../models/reward');
const Settings = require('../models/settings');
const accents = require('../config/accents');
const iconSlots = require('../config/iconSlots');
const { pickable, icon } = require('../utils/icons');
const dates = require('../services/dates');
const siteSettings = require('../services/settings');
const mailer = require('../services/mailer');
const ldap = require('../services/ldap');
const audit = require('../services/audit');
const reports = require('../services/reports');
const { requireAdmin } = require('../middleware/admin');

const router = express.Router();
router.use('/admin', requireAdmin);

const back = (res, path = '/admin') => res.redirect(path);
const str = (v, max) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, max);

// ---- Overview: a short list, one line each ----

router.get('/admin', async (req, res) => {
    const [houses, site, emailOn, ldapOn] = await Promise.all([
        Household.countDocuments({}), siteSettings.get(), mailer.isConfigured(), ldap.isEnabled()
    ]);
    res.render('admin/index', { title: 'Admin', tab: '', houses, pending: await DirectoryUser.countDocuments({ status: 'pending' }), emailOn, ldapOn, signups: await siteSettings.signupsAllowed(houses), siteName: site.siteName });
});

// ---- Reports: how much is getting done ----

router.get('/admin/reports', async (req, res) => {
    const range = reports.RANGES[req.query.range] ? String(req.query.range) : '30';
    const houseId = mongoose.isValidObjectId(req.query.house) ? await Household.findById(req.query.house) : null;
    const [overview, houseList] = await Promise.all([reports.overview(range), Household.find({}).sort({ name: 1 }).select('name').lean()]);
    const detail = houseId ? await reports.houseReport(houseId, range) : null;
    res.render('admin/reports', { title: 'Reports', tab: '', ranges: reports.RANGES, range, overview, houseList, chosen: houseId, detail });
});

router.get('/admin/reports.csv', async (req, res) => {
    const range = reports.RANGES[req.query.range] ? String(req.query.range) : '30';
    const id = mongoose.isValidObjectId(req.query.house) ? req.query.house : '';
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="chores-report.csv"', 'X-Content-Type-Options': 'nosniff' });
    res.send(await reports.csv(id, range));
});

// ---- Name and look ----

router.get('/admin/look', (req, res) => res.render('admin/look', { title: 'Name and look', tab: '', accents }));

router.post('/admin/look', async (req, res) => {
    const siteName = str(req.body.siteName, 40);
    const tagline = str(req.body.tagline, 80);
    if (!siteName) { req.flash('error', 'The site needs a name.'); return back(res, '/admin/look'); }
    const s = await Settings.get();
    s.siteName = siteName;
    s.tagline = tagline;
    if (accents[req.body.accent]) s.accent = req.body.accent;
    if (['system', 'light', 'dark'].includes(req.body.mode)) s.mode = req.body.mode;
    await s.save();
    await audit.record(req, 'look.update', siteName);
    req.flash('ok', 'Saved.');
    back(res, '/admin/look');
});

// ---- Icons and logo ----

router.get('/admin/icons', (req, res) => res.render('admin/icons', { title: 'Icons and logo', tab: '', slots: iconSlots.slots, pickable, chosen: (s) => iconSlots.choose(res.locals.site.icons, s), icon }));

router.post('/admin/icons', async (req, res) => {
    const s = await Settings.get();
    const icons = {};
    for (const key of Object.keys(iconSlots.slots)) if (pickable.includes(req.body[key]) && req.body[key] !== iconSlots.slots[key].default) icons[key] = req.body[key];
    s.icons = icons;
    s.markModified('icons');
    await s.save();
    await audit.record(req, 'icons.update');
    req.flash('ok', 'Saved.');
    back(res, '/admin/icons');
});

const LOGO_TYPES = { 'image/png': 1, 'image/jpeg': 1, 'image/webp': 1, 'image/svg+xml': 1 };
const LOGO_MAX = 68 * 1024;

// The page's script turns the chosen file into a small data URL (pictures are shrunk to 256 pixels first), so the form
// stays an ordinary small POST.
router.post('/admin/logo', async (req, res) => {
    const s = await Settings.get();
    if (req.body.remove === '1') {
        s.logo = { mime: '', data: '', v: (s.logo.v || 0) + 1 };
        await s.save();
        await audit.record(req, 'logo.remove');
        req.flash('ok', 'Logo removed.');
        return back(res, '/admin/icons');
    }
    const m = /^data:([a-z+/]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.logo || ''));
    if (!m || !LOGO_TYPES[m[1]]) { req.flash('error', 'Choose a PNG, JPEG, WebP or SVG picture.'); return back(res, '/admin/icons'); }
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > LOGO_MAX) { req.flash('error', 'That picture is too big. Keep it under 68 KB.'); return back(res, '/admin/icons'); }
    s.logo = { mime: m[1], data: m[2], v: (s.logo.v || 0) + 1 };
    await s.save();
    await audit.record(req, 'logo.update', m[1]);
    req.flash('ok', 'Logo saved.');
    back(res, '/admin/icons');
});

// ---- Sign-up ----

router.get('/admin/signup', (req, res) => res.render('admin/signup', { title: 'Sign-up', tab: '', envClosed: String(process.env.SIGNUPS || '').toLowerCase() === 'closed', envUrl: process.env.PUBLIC_URL || '' }));

router.post('/admin/signup', async (req, res) => {
    const s = await Settings.get();
    s.signupsOpen = req.body.signupsOpen === '1';
    const tz = String(req.body.defaultTimezone || '');
    s.defaultTimezone = dates.isTimeZone(tz) ? tz : '';
    const url = String(req.body.publicUrl || '').trim().replace(/\/+$/, '');
    if (url && !/^https?:\/\/[^\s]+$/i.test(url)) { req.flash('error', 'The site address should start with http:// or https://.'); return back(res, '/admin/signup'); }
    s.publicUrl = url.slice(0, 200);
    await s.save();
    await audit.record(req, 'signup.update', s.signupsOpen ? 'open' : 'closed');
    req.flash('ok', 'Saved.');
    back(res, '/admin/signup');
});

// ---- Email ----

const emailPage = async (res, extra = {}) => res.render('admin/email', { title: 'Email', tab: '', cfg: await mailer.formView(), errors: [], result: null, ...extra });

router.get('/admin/email', (req, res) => emailPage(res));

router.post('/admin/email', async (req, res) => {
    const r = await mailer.save(req.body);
    if (r.problems) {
        const view = { ...(await mailer.formView()), host: str(req.body.host, 200), port: str(req.body.port, 6), user: str(req.body.user, 200), from: str(req.body.from, 200), secure: req.body.secure === '1' };
        res.status(400);
        return emailPage(res, { cfg: view, errors: r.problems });
    }
    await audit.record(req, 'email.update', str(req.body.host, 100));
    req.flash('ok', 'Saved.');
    back(res, '/admin/email');
});

router.post('/admin/email/test', async (req, res) => {
    const to = str(req.body.to, 120);
    let result;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) result = { ok: false, message: 'Type an email address to send to.' };
    else {
        try { await mailer.sendTest(to, (await siteSettings.get()).siteName); result = { ok: true, message: `Sent to ${to}.` }; } catch (err) { result = { ok: false, message: err.message }; }
    }
    emailPage(res, { result });
});

// ---- Directory (LDAP / Active Directory) ----

// The house choices for "new people join" are needed by every directory page.
router.use('/admin/directory', async (req, res, next) => {
    res.locals.houseChoices = await Household.find({}).sort({ name: 1 }).select('name').lean();
    next();
});

const ldapPage = (extra) => ({ title: 'Directory', tab: '', presets: ldap.PRESETS, result: null, tried: null, errors: [], ...extra });

router.get('/admin/directory', async (req, res) => res.render('admin/directory', ldapPage({ cfg: await ldap.settingsView() })));

// The form as typed, with the stored password used when the box was left blank.
async function formConfig(b) {
    const cur = await ldap.getConfig();
    return {
        ...cur, url: str(b.url, 400), startTLS: b.startTLS === '1', verifyCertificate: b.verifyCertificate === '1', bindDN: str(b.bindDN, 400),
        bindPassword: b.bindPassword ? String(b.bindPassword) : cur.bindPassword, searchBase: str(b.searchBase, 400),
        searchFilter: str(b.searchFilter, 400) || cur.searchFilter, usernameAttribute: str(b.usernameAttribute, 60) || 'uid',
        nameAttribute: str(b.nameAttribute, 60) || 'cn', emailAttribute: str(b.emailAttribute, 60) || 'mail', autoCreate: b.autoCreate === '1', defaultHouse: String(b.defaultHouse || ''), approval: b.approval === '1', autoGroup: str(b.autoGroup, 400),
        requiredGroup: str(b.requiredGroup, 400), adminGroup: str(b.adminGroup, 400)
    };
}

const formView = (b, hasPassword) => ({
    enabled: b.enabled === '1', url: String(b.url || ''), startTLS: b.startTLS === '1', verifyCertificate: b.verifyCertificate === '1', bindDN: String(b.bindDN || ''), hasPassword,
    searchBase: String(b.searchBase || ''), searchFilter: String(b.searchFilter || ''), usernameAttribute: String(b.usernameAttribute || ''), nameAttribute: String(b.nameAttribute || ''),
    emailAttribute: String(b.emailAttribute || ''), autoCreate: b.autoCreate === '1', defaultHouse: String(b.defaultHouse || ''), approval: b.approval === '1', autoGroup: String(b.autoGroup || ''), requiredGroup: String(b.requiredGroup || ''), adminGroup: String(b.adminGroup || '')
});

router.post('/admin/directory', async (req, res) => {
    const r = await ldap.saveConfig(req.body);
    if (r.problems) {
        const cur = await ldap.settingsView();
        return res.status(400).render('admin/directory', ldapPage({ cfg: formView(req.body, cur.hasPassword), errors: r.problems }));
    }
    await audit.record(req, 'directory.update', req.body.enabled === '1' ? 'on' : 'off');
    req.flash('ok', 'Saved.');
    back(res, '/admin/directory');
});

router.post('/admin/directory/test', async (req, res) => {
    const cfg = await formConfig(req.body);
    const result = cfg.url ? await ldap.testConnection(cfg) : { ok: false, message: 'Enter the server address first.' };
    const cur = await ldap.settingsView();
    res.render('admin/directory', ldapPage({ cfg: formView(req.body, cur.hasPassword || !!req.body.bindPassword), result }));
});

router.post('/admin/directory/try', async (req, res) => {
    const cfg = await formConfig(req.body);
    const cur = await ldap.settingsView();
    let tried;
    if (!cfg.url || !cfg.searchBase) tried = { ok: false, message: 'Fill in the server address and the search base first.' };
    else if (!req.body.tryUser || !req.body.tryPassword) tried = { ok: false, message: 'Type a name and password to try.' };
    else tried = await ldap.tryLogin(String(req.body.tryUser).trim(), String(req.body.tryPassword), cfg);
    res.render('admin/directory', ldapPage({ cfg: formView(req.body, cur.hasPassword || !!req.body.bindPassword), tried }));
});

// ---- Houses ----

router.get('/admin/houses', async (req, res) => {
    const houses = await Household.find({}).sort({ name: 1 }).select('name username authSource isAdmin createdAt').lean();
    res.render('admin/houses', { title: 'Houses', tab: '', houses });
});

// ---- Directory users: everyone who signs in with the directory ----

router.get('/admin/users', async (req, res) => {
    const [users, houses] = await Promise.all([
        DirectoryUser.find({}).sort({ username: 1 }).populate('house', 'name').lean(),
        Household.find({}).sort({ name: 1 }).select('name').lean()
    ]);
    // Anyone active who has no profile yet (signed in before profiles existed, or just approved) gets one now.
    for (const u of users) {
        if (u.status === 'active' && !(u.house && u.person)) {
            const doc = await ldap.ensureHome(await DirectoryUser.findById(u._id));
            u.house = houses.find((h) => String(h._id) === String(doc.house)) || u.house;
            u.person = doc.person;
        }
    }
    const people = await Person.find({ _id: { $in: users.map((u) => u.person).filter(Boolean) } }).select('name email').lean();
    const byId = new Map(people.map((x) => [String(x._id), x]));
    users.forEach((u) => { u.profile = byId.get(String(u.person)) || null; });
    res.render('admin/users', { title: 'Directory users', tab: '', waiting: users.filter((u) => u.status === 'pending'), users: users.filter((u) => u.status !== 'pending'), houses });
});

async function findUser(req) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    return DirectoryUser.findById(req.params.id);
}

router.post('/admin/users/:id/approve', async (req, res) => {
    const u = await findUser(req);
    if (!u) return missing(res);
    u.status = 'active';
    await u.save();
    await ldap.ensureHome(u);
    await audit.record(req, 'directory.approve', u.username);
    req.flash('ok', `${u.displayName || u.username} can sign in now.`);
    back(res, '/admin/users');
});

// Moves someone to another house. Their old profile stays where it was (its points are that house's); a new one is made
// in the new house the next time they sign in.
router.post('/admin/users/:id/move', async (req, res) => {
    const u = await findUser(req);
    if (!u) return missing(res);
    const to = mongoose.isValidObjectId(req.body.house) ? await Household.findById(req.body.house) : null;
    if (!to) { req.flash('error', 'Choose a house.'); return back(res, '/admin/users'); }
    if (u.house) await Household.updateOne({ _id: u.house }, { $pull: { directoryUsers: u.username } });
    if (!to.directoryUsers.includes(u.username)) { to.directoryUsers.push(u.username); await to.save(); }
    u.house = to._id;
    u.person = null;
    await u.save();
    await ldap.ensureHome(u);
    await audit.record(req, 'directory.move', u.username, to.username);
    req.flash('ok', `${u.displayName || u.username} now opens ${to.name}.`);
    back(res, '/admin/users');
});

// Name, email and administrator for a directory person. The name and email also go on their profile, and stay put when
// the directory is asked again at sign-in. With an administrators group set, the group decides at each sign-in.
router.post('/admin/users/:id/edit', async (req, res) => {
    const u = await findUser(req);
    if (!u) return missing(res);
    const name = String(req.body.displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const email = String(req.body.email || '').trim().toLowerCase().slice(0, 120);
    if (!name) { req.flash('error', 'A name is needed.'); return back(res, '/admin/users'); }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { req.flash('error', 'That does not look like an email address.'); return back(res, '/admin/users'); }
    u.displayName = name;
    u.email = email;
    u.edited = true;
    u.isAdmin = req.body.isAdmin === '1';
    await u.save();
    if (u.person) await Person.updateOne({ _id: u.person }, { name, email });
    const home = u.house ? await Household.findById(u.house) : null;
    if (home && home.authSource === 'ldap' && home.username === u.username && home.isAdmin !== u.isAdmin) {
        const lastOne = !u.isAdmin && (await Household.countDocuments({ isAdmin: true, _id: { $ne: home._id } })) === 0;
        if (!lastOne) { home.isAdmin = u.isAdmin; await home.save(); }
    }
    await audit.record(req, 'directory.edit', u.username, u.isAdmin ? 'admin' : '');
    req.flash('ok', `Saved ${name}.`);
    back(res, '/admin/users');
});

// Takes the person out (or declines a request). They can ask again by signing in, unless that is not allowed.
router.post('/admin/users/:id/remove', async (req, res) => {
    const u = await findUser(req);
    if (!u) return missing(res);
    if (u.house) await Household.updateOne({ _id: u.house }, { $pull: { directoryUsers: u.username } });
    await u.deleteOne();
    await audit.record(req, 'directory.remove', u.username);
    req.flash('ok', `Removed ${u.displayName || u.username}.`);
    back(res, '/admin/users');
});

async function findHouse(req) {
    if (!mongoose.isValidObjectId(req.params.id)) return null;
    return Household.findById(req.params.id);
}

const missing = (res) => res.status(404).render('error', { title: 'Not found', message: 'There is no such house.' });

router.get('/admin/houses/:id', async (req, res) => {
    const h = await findHouse(req);
    if (!h) return missing(res);
    const [people, chores] = await Promise.all([Person.countDocuments({ household: h._id }), Chore.countDocuments({ household: h._id })]);
    res.render('admin/house', { title: h.name, tab: '', h, people, chores, self: String(h._id) === String(req.household._id) });
});

// An administrator is never the last one removed, so Admin can always be reached.
async function otherAdmins(h) { return Household.countDocuments({ isAdmin: true, _id: { $ne: h._id } }); }

router.post('/admin/houses/:id/admin', async (req, res) => {
    const h = await findHouse(req);
    if (!h) return missing(res);
    const make = req.body.admin === '1';
    if (!make && h.isAdmin && (await otherAdmins(h)) === 0) { req.flash('error', 'There must be at least one administrator.'); return back(res, `/admin/houses/${h._id}`); }
    h.isAdmin = make;
    await h.save();
    await audit.record(req, make ? 'house.admin-on' : 'house.admin-off', h.username);
    req.flash('ok', make ? `${h.name} is an administrator.` : `${h.name} is no longer an administrator.`);
    back(res, `/admin/houses/${h._id}`);
});

router.post('/admin/houses/:id/password', async (req, res) => {
    const h = await findHouse(req);
    if (!h) return missing(res);
    const pw = String(req.body.password || '');
    if (h.authSource === 'ldap') { req.flash('error', 'This house signs in with the directory.'); return back(res, `/admin/houses/${h._id}`); }
    if (pw.length < 8 || pw.length > 200) { req.flash('error', 'A password needs at least 8 characters.'); return back(res, `/admin/houses/${h._id}`); }
    h.passwordHash = await bcrypt.hash(pw, 12);
    h.pinFails = 0;
    h.pinLockUntil = null;
    await h.save();
    await audit.record(req, 'house.password', h.username);
    req.flash('ok', 'New password set.');
    back(res, `/admin/houses/${h._id}`);
});

router.post('/admin/houses/:id/delete', async (req, res) => {
    const h = await findHouse(req);
    if (!h) return missing(res);
    if (String(h._id) === String(req.household._id)) { req.flash('error', 'You cannot remove the house you are signed in to.'); return back(res, `/admin/houses/${h._id}`); }
    if (h.isAdmin && (await otherAdmins(h)) === 0) { req.flash('error', 'There must be at least one administrator.'); return back(res, `/admin/houses/${h._id}`); }
    await Promise.all([Person, Chore, Completion, Claim, Reward].map((m) => m.deleteMany({ household: h._id })));
    await h.deleteOne();
    await audit.record(req, 'house.delete', h.username);
    req.flash('ok', `Removed ${h.name}.`);
    back(res, '/admin/houses');
});

// ---- Log ----

router.get('/admin/log', async (req, res) => res.render('admin/log', { title: 'Log', tab: '', entries: await audit.recent(100) }));

module.exports = router;
