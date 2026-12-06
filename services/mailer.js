// Outgoing email: password reset links and the admin's test message. Settings live in Admin > Email, the password
// encrypted. Sending never throws into a request: callers get true / false (or, for the test button, the reason).
const nodemailer = require('nodemailer');
const Settings = require('../models/settings');
const secretCrypto = require('../utils/secretCrypto');

// Tests replace this to capture messages instead of opening a connection.
const defaultFactory = (cfg) => nodemailer.createTransport({
    host: cfg.host, port: cfg.port, secure: cfg.secure,
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000
});
let transportFactory = defaultFactory;
const setTransportFactory = (fn) => { transportFactory = fn || defaultFactory; };

async function getConfig() {
    const doc = await Settings.findById('site').select('smtp').lean();
    const s = (doc && doc.smtp) || {};
    if (!s.host || !s.from) return null;
    return { host: s.host, port: s.port || 587, secure: !!s.secure, user: s.user || '', pass: s.passEnc ? secretCrypto.decrypt(s.passEnc) : '', from: s.from };
}

const isConfigured = async () => !!(await getConfig());

// For the form: never includes the password.
async function formView() {
    const doc = await Settings.findById('site').select('smtp').lean();
    const s = (doc && doc.smtp) || {};
    return { host: s.host || '', port: s.port || 587, secure: !!s.secure, user: s.user || '', from: s.from || '', hasPass: !!s.passEnc };
}

// A blank password keeps the stored one; `clearPass` removes it. Returns { problems } or { saved: true }.
async function save(b) {
    const str = (v, max = 200) => String(v || '').trim().slice(0, max);
    const host = str(b.host);
    const port = Math.round(Number(b.port));
    const from = str(b.from);
    const problems = [];
    if (host && !/^[A-Za-z0-9.-]+$/.test(host)) problems.push('The server name looks wrong.');
    if (host && (!Number.isInteger(port) || port < 1 || port > 65535)) problems.push('Port is a number from 1 to 65535.');
    if (host && !from) problems.push('Add a From address.');
    if (from && !/^[^<>\s@]+@[^<>\s@]+$|^[^<>]*<[^<>\s@]+@[^<>\s@]+>$/.test(from)) problems.push('The From address should look like me@example.com or Name <me@example.com>.');
    if (problems.length) return { problems };

    const s = await Settings.get();
    const cur = s.smtp || {};
    s.smtp = {
        host, port: Number.isInteger(port) ? port : 587, secure: b.secure === '1', user: str(b.user), from,
        passEnc: b.clearPass === '1' ? '' : b.pass ? secretCrypto.encrypt(String(b.pass)) : (cur.passEnc || '')
    };
    await s.save();
    return { saved: true };
}

async function sendMail({ to, subject, text, html }) {
    try {
        const cfg = await getConfig();
        if (!cfg || !to) return false;
        const t = transportFactory(cfg);
        try { await t.sendMail({ from: cfg.from, to, subject, text, html }); } finally { if (t.close) t.close(); }
        return true;
    } catch (err) {
        console.error(`Email to ${to} failed: ${err.message}`);
        return false;
    }
}

// The admin's test button: says why it failed.
async function sendTest(to, siteName) {
    const cfg = await getConfig();
    if (!cfg) throw new Error('Save a server and a From address first.');
    const t = transportFactory(cfg);
    try {
        await t.sendMail({
            from: cfg.from, to, subject: `${siteName}: test email`,
            text: `This is a test from ${siteName}. If you can read it, email works.`
        });
    } finally { if (t.close) t.close(); }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resetMessage({ siteName, houseName, link }) {
    return {
        subject: `${siteName}: reset your password`,
        text: `Hi,\n\nSomeone asked to reset the password for ${houseName}. Open this link within an hour to choose a new one:\n\n${link}\n\nIf it was not you, ignore this email. Nothing changes.\n`,
        html: `<p>Hi,</p><p>Someone asked to reset the password for <strong>${escapeHtml(houseName)}</strong>. Open this link within an hour to choose a new one:</p><p><a href="${escapeHtml(link)}">Choose a new password</a></p><p>If it was not you, ignore this email. Nothing changes.</p>`
    };
}

module.exports = { getConfig, isConfigured, formView, save, sendMail, sendTest, resetMessage, setTransportFactory };
