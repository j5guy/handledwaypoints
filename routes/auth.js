const express = require('express');
const bcrypt = require('bcrypt');
const rateLimit = require('express-rate-limit');
const Household = require('../models/household');
const config = require('../config/config');
const dates = require('../services/dates');
const siteSettings = require('../services/settings');
const ldap = require('../services/ldap');
const mailer = require('../services/mailer');
const audit = require('../services/audit');
const crypto = require('crypto');

const router = express.Router();

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => config.nodeEnv === 'test',
    handler: (req, res) => res.status(429).render('error', { title: 'Slow down', message: 'Too many tries. Wait a few minutes and try again.' })
});

// A hash to compare against when the username does not exist, so a missing house takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function regenerate(req) {
    return new Promise((resolve, reject) => req.session.regenerate((err) => (err ? reject(err) : resolve())));
}

async function signIn(req, house, extra = {}) {
    await regenerate(req);
    req.session.householdId = String(house._id);
    // A directory person is also known by name on this device, and may be an administrator without their house being one.
    if (extra.person) req.session.personId = String(extra.person);
    if ('admin' in extra) { req.session.viaDirectory = true; req.session.directoryAdmin = !!extra.admin; }
}

async function signupAllowed() {
    return siteSettings.signupsAllowed(await Household.estimatedDocumentCount());
}

// Forgot-password only works when email is set up and the site knows its own address (a link built from the request's
// Host header could point at someone else's server).
async function resetBase() {
    const site = await siteSettings.get();
    const base = String(process.env.PUBLIC_URL || site.publicUrl || '').trim().replace(/\/+$/, '');
    return /^https?:\/\//i.test(base) && (await mailer.isConfigured()) ? base : null;
}

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function signinExtras() {
    return { signups: await signupAllowed(), canReset: !!(await resetBase()) };
}

router.get('/signin', async (req, res) => {
    if (req.household) return res.redirect('/');
    res.render('auth/signin', { title: 'Sign in', error: null, values: {}, ...(await signinExtras()) });
});

router.post('/signin', limiter, async (req, res) => {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const fail = async (error) => res.status(401).render('auth/signin', { title: 'Sign in', error, values: { username }, ...(await signinExtras()) });
    let house = username ? await Household.findOne({ username }) : null;
    if (house && house.authSource === 'local') {
        if (await bcrypt.compare(password, house.passwordHash)) { await signIn(req, house); return res.redirect('/'); }
        return fail('That name and password do not match.');
    }
    // Not a local house: ask the directory, if there is one.
    if (username && password) {
        const r = await ldap.signIn(username, password);
        if (r.house) { await signIn(req, r.house, { person: r.person, admin: r.admin }); return res.redirect('/'); }
        if (r.denied) return fail(r.denied);
    }
    await bcrypt.compare(password, DUMMY_HASH);
    return fail('That name and password do not match.');
});

router.get('/signup', async (req, res) => {
    if (req.household) return res.redirect('/');
    if (!(await signupAllowed())) return res.status(403).render('error', { title: 'Closed', message: 'New houses cannot be made on this server.' });
    res.render('auth/signup', { title: 'New house', error: null, values: { timezone: await siteSettings.defaultTimezone() } });
});

router.post('/signup', limiter, async (req, res) => {
    if (!(await signupAllowed())) return res.status(403).render('error', { title: 'Closed', message: 'New houses cannot be made on this server.' });
    const values = {
        name: String(req.body.name || '').trim(),
        username: String(req.body.username || '').trim().toLowerCase(),
        timezone: String(req.body.timezone || (await siteSettings.defaultTimezone()))
    };
    const password = String(req.body.password || '');
    const fail = (error) => res.status(400).render('auth/signup', { title: 'New house', error, values });

    if (!values.name || values.name.length > 60) return fail('Give your house a name.');
    if (!/^[a-z0-9._-]{3,40}$/.test(values.username)) return fail('Sign-in name: 3 to 40 letters, numbers, dots, dashes or underscores.');
    if (password.length < 8) return fail('Password needs at least 8 characters.');
    if (password.length > 200) return fail('That password is too long.');
    if (!dates.isTimeZone(values.timezone)) values.timezone = await siteSettings.defaultTimezone();
    if (await Household.exists({ username: values.username })) return fail('That sign-in name is taken.');

    // The first house made becomes the administrator.
    const first = (await Household.estimatedDocumentCount()) === 0;
    let house;
    try {
        house = await Household.create({ name: values.name, username: values.username, passwordHash: await bcrypt.hash(password, 12), timezone: values.timezone, isAdmin: first });
    } catch (err) {
        if (err && err.code === 11000) return fail('That sign-in name is taken.');
        throw err;
    }
    await signIn(req, house);
    res.redirect('/');
});

// ---- Forgot password (needs email) ----

router.get('/forgot', async (req, res) => {
    if (!(await resetBase())) return res.status(404).render('error', { title: 'Not available', message: 'Password reset by email is not set up. Ask an administrator.' });
    res.render('auth/forgot', { title: 'Forgot password', sent: false });
});

router.post('/forgot', limiter, async (req, res) => {
    const base = await resetBase();
    if (!base) return res.status(404).render('error', { title: 'Not available', message: 'Password reset by email is not set up. Ask an administrator.' });
    const typed = String(req.body.who || '').trim().toLowerCase();
    const house = typed ? await Household.findOne({ authSource: 'local', $or: [{ username: typed }, { email: typed }], email: { $ne: '' } }) : null;
    if (house) {
        const token = crypto.randomBytes(32).toString('hex');
        house.resetHash = sha(token);
        house.resetExpires = new Date(Date.now() + 60 * 60 * 1000);
        await house.save();
        const site = await siteSettings.get();
        const msg = mailer.resetMessage({ siteName: site.siteName, houseName: house.name, link: base + '/reset/' + token });
        await mailer.sendMail({ to: house.email, ...msg });
        await audit.record(null, 'password.reset-requested', house.username);
    }
    // The same answer whether or not anything was sent, so this cannot be used to find out who has an account.
    res.render('auth/forgot', { title: 'Forgot password', sent: true });
});

async function findReset(token) {
    if (!/^[a-f0-9]{64}$/.test(String(token))) return null;
    return Household.findOne({ resetHash: sha(token), resetExpires: { $gt: new Date() } });
}

router.get('/reset/:token', async (req, res) => {
    if (!(await findReset(req.params.token))) return res.status(400).render('error', { title: 'Link expired', message: 'That link has expired. Ask for a new one.' });
    res.render('auth/reset', { title: 'New password', token: req.params.token, error: null });
});

router.post('/reset/:token', limiter, async (req, res) => {
    const house = await findReset(req.params.token);
    if (!house) return res.status(400).render('error', { title: 'Link expired', message: 'That link has expired. Ask for a new one.' });
    const password = String(req.body.password || '');
    if (password.length < 8 || password.length > 200) return res.status(400).render('auth/reset', { title: 'New password', token: req.params.token, error: 'Password needs at least 8 characters.' });
    house.passwordHash = await bcrypt.hash(password, 12);
    house.resetHash = '';
    house.resetExpires = null;
    house.pinFails = 0;
    house.pinLockUntil = null;
    await house.save();
    await audit.record(null, 'password.reset', house.username);
    req.flash('ok', 'Password changed. Sign in with it.');
    res.redirect('/signin');
});

router.post('/signout', async (req, res) => {
    await new Promise((resolve) => req.session.destroy(() => resolve()));
    res.clearCookie('connect.sid');
    res.redirect('/signin');
});

module.exports = router;
