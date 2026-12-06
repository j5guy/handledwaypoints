// Admin: who may open it, the site's name and look, sign-up, email, directory sign-in, forgot-password, houses.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, Browser } = require('./harness');

let ctx;
test.before(async () => { ctx = await start(); });
test.after(async () => { await ctx.stop(); });
test.beforeEach(async () => {
    for (const m of Object.values(ctx.mongoose.models)) await m.deleteMany({});
});

const Household = () => require('../models/household');
const Settings = () => require('../models/settings');
const DirectoryUser = () => require('../models/directoryUser');
const Person = () => require('../models/person');

async function signup(username, extra = {}) {
    const b = new Browser(ctx.base);
    const r = await b.post('/signup', { name: `House ${username}`, username, password: 'correct-horse-1', timezone: 'UTC', ...extra });
    assert.equal(r.status, 302, r.text.slice(0, 200));
    return b;
}

test('the first house is the administrator; others cannot open Admin', async () => {
    const boss = await signup('boss');
    const other = await signup('other');
    assert.equal((await boss.get('/admin')).status, 200);
    assert.equal((await other.get('/admin')).status, 404);
    assert.equal((await other.post('/admin/look', { siteName: 'Hacked' })).status, 404);
    assert.doesNotMatch((await other.get('/')).text, /href="\/admin"/);
    assert.match((await boss.get('/')).text, /href="\/admin"/);
});

test('with a PIN set, Admin asks for it', async () => {
    const boss = await signup('pinboss');
    await boss.post('/settings/pin', { pin: '2468' });
    await boss.post('/lock', { next: '/' });
    assert.match((await boss.get('/admin')).location, /^\/unlock/);
});

test('the name, tagline and color are the site\'s own, everywhere', async () => {
    const boss = await signup('brand');
    await boss.post('/admin/look', { siteName: 'Our Chores', tagline: 'Get it done', accent: 'purple', mode: 'dark' });
    const home = (await boss.get('/')).text;
    assert.match(home, /<title>[^<]*Our Chores<\/title>/);
    assert.match(home, /<html[^>]*data-theme="dark"/);
    assert.match(home, /--accent:#a78bfa|--accent:#7c3aed/i);
    assert.doesNotMatch(home, /Handled/);
    const manifest = JSON.parse((await boss.get('/site.webmanifest')).text);
    assert.equal(manifest.name, 'Our Chores');
    assert.equal(manifest.description, 'Get it done');
    const anon = new Browser(ctx.base);
    const signin = (await anon.get('/signin')).text;
    assert.match(signin, /Our Chores/);
    assert.match(signin, /Get it done/);
    assert.doesNotMatch(signin, /Handled/);
});

test('a house can choose its own look over the site\'s', async () => {
    const boss = await signup('own');
    await boss.post('/admin/look', { siteName: 'Handled Waypoints', tagline: 'x', accent: 'lime', mode: 'dark' });
    await boss.post('/settings/look', { accent: 'pink', mode: 'light' });
    const home = (await boss.get('/')).text;
    assert.match(home, /<html[^>]*data-theme="light"/);
    assert.match(home, /--accent:#(be185d|db2777|ec4899)/i);
    await boss.post('/settings/look', { accent: '', mode: '' });
    assert.match((await boss.get('/')).text, /<html[^>]*data-theme="dark"/);
});

test('closing sign-ups in Admin stops new houses, but not the sign-in page', async () => {
    const boss = await signup('closer');
    await boss.post('/admin/signup', { publicUrl: '', defaultTimezone: '' });
    const anon = new Browser(ctx.base);
    assert.equal((await anon.get('/signup')).status, 403);
    assert.doesNotMatch((await anon.get('/signin')).text, /Make your house/);
    await boss.post('/admin/signup', { signupsOpen: '1', publicUrl: 'https://chores.example.com/', defaultTimezone: 'America/Chicago' });
    assert.equal((await anon.get('/signup')).status, 200);
    const site = await Settings().findById('site').lean();
    assert.equal(site.publicUrl, 'https://chores.example.com');
    assert.equal(site.defaultTimezone, 'America/Chicago');
});

test('email: saved with the password kept secret, and a test can be sent', async () => {
    const mailer = require('../services/mailer');
    const sent = [];
    mailer.setTransportFactory(() => ({ sendMail: async (m) => { sent.push(m); }, close() {} }));
    try {
        const boss = await signup('mailer');
        const bad = await boss.post('/admin/email', { host: 'smtp.example.com', port: '587', from: 'nonsense' });
        assert.equal(bad.status, 400);
        await boss.post('/admin/email', { host: 'smtp.example.com', port: '587', user: 'me', pass: 'hunter2-secret', from: 'Handled <h@example.com>' });
        const page = (await boss.get('/admin/email')).text;
        assert.doesNotMatch(page, /hunter2-secret/);
        assert.match(page, /Saved\. Type to change/);
        const stored = await Settings().findById('site').lean();
        assert.ok(stored.smtp.passEnc && !stored.smtp.passEnc.includes('hunter2'));
        const r = await boss.post('/admin/email/test', { to: 'me@example.com' });
        assert.match(r.text, /Sent to me@example.com/);
        assert.equal(sent.length, 1);
        // Leaving the password blank keeps it.
        await boss.post('/admin/email', { host: 'smtp.example.com', port: '587', user: 'me', from: 'Handled <h@example.com>' });
        assert.ok((await Settings().findById('site').lean()).smtp.passEnc);
    } finally { mailer.setTransportFactory(null); }
});

test('forgot password: only when email is set up, quiet about who exists, and the link works once', async () => {
    const mailer = require('../services/mailer');
    const sent = [];
    mailer.setTransportFactory(() => ({ sendMail: async (m) => { sent.push(m); }, close() {} }));
    try {
        const boss = await signup('forgetful');
        const anon = new Browser(ctx.base);
        assert.equal((await anon.get('/forgot')).status, 404);
        assert.doesNotMatch((await anon.get('/signin')).text, /Forgot your password/);

        await boss.post('/admin/email', { host: 'smtp.example.com', port: '587', from: 'h@example.com' });
        await boss.post('/admin/signup', { signupsOpen: '1', publicUrl: 'https://chores.example.com', defaultTimezone: '' });
        await boss.post('/settings/email', { email: 'Me@Example.com' });
        assert.match((await anon.get('/signin')).text, /Forgot your password/);

        const unknown = await anon.post('/forgot', { who: 'nobody' });
        assert.match(unknown.text, /If there is a house/);
        assert.equal(sent.length, 0);

        const known = await anon.post('/forgot', { who: 'me@example.com' });
        assert.match(known.text, /If there is a house/);
        assert.equal(sent.length, 1);
        const link = /https:\/\/chores\.example\.com(\/reset\/[a-f0-9]{64})/.exec(sent[0].text);
        assert.ok(link, sent[0].text);

        assert.equal((await anon.get(link[1])).status, 200);
        assert.equal((await anon.post(link[1], { password: 'short' })).status, 400);
        assert.equal((await anon.post(link[1], { password: 'brand-new-password' })).status, 302);
        assert.equal((await anon.get(link[1])).status, 400);

        const again = new Browser(ctx.base);
        assert.equal((await again.post('/signin', { username: 'forgetful', password: 'brand-new-password' })).status, 302);
        assert.equal((await new Browser(ctx.base).post('/signin', { username: 'forgetful', password: 'correct-horse-1' })).status, 401);
    } finally { mailer.setTransportFactory(null); }
});

// A tiny in-memory directory standing in for LDAP.
function fakeDirectory(users) {
    return () => ({
        async bind(dn, pw) {
            if (dn === 'cn=svc') return;
            const u = users.find((x) => x.dn === dn);
            if (!u || u.password !== pw) { const e = new Error('bad'); e.name = 'InvalidCredentialsError'; throw e; }
        },
        async search(base, opts) {
            const m = /\(uid=([^)]+)\)/.exec(opts.filter);
            return { searchEntries: users.filter((u) => m && u.uid === m[1]).map(({ password, ...entry }) => entry) };
        },
        async unbind() {}
    });
}

test('directory sign-in makes a house, refuses name clashes, and the admin group makes an administrator', async () => {
    const ldap = require('../services/ldap');
    ldap.setClientFactory(fakeDirectory([
        { dn: 'uid=amy,ou=p', uid: 'amy', cn: 'Amy', mail: 'amy@example.com', password: 'amy-pass-1', memberOf: ['cn=admins,ou=g'] },
        { dn: 'uid=bob,ou=p', uid: 'bob', cn: 'Bob', mail: 'bob@example.com', password: 'bob-pass-1' }
    ]));
    try {
        const boss = await signup('localboss');
        await boss.post('/admin/directory', {
            enabled: '1', url: 'ldap://dir.example.lan', verifyCertificate: '1', bindDN: 'cn=svc', bindPassword: 'svcpass', searchBase: 'ou=p',
            searchFilter: '(uid={{username}})', usernameAttribute: 'uid', nameAttribute: 'cn', emailAttribute: 'mail', autoCreate: '1', adminGroup: 'cn=admins,ou=g'
        });
        const page = (await boss.get('/admin/directory')).text;
        assert.doesNotMatch(page, /svcpass/);

        const amy = new Browser(ctx.base);
        assert.equal((await amy.post('/signin', { username: 'amy', password: 'wrong' })).status, 401);
        assert.equal((await amy.post('/signin', { username: 'amy', password: 'amy-pass-1' })).status, 302);
        const house = await Household().findOne({ username: 'amy' }).lean();
        assert.equal(house.authSource, 'ldap');
        assert.equal(house.isAdmin, true);
        assert.equal(house.email, 'amy@example.com');
        assert.equal((await amy.get('/admin')).status, 200);

        const bob = new Browser(ctx.base);
        assert.equal((await bob.post('/signin', { username: 'bob', password: 'bob-pass-1' })).status, 302);
        assert.equal((await Household().findOne({ username: 'bob' }).lean()).isAdmin, false);
        assert.equal((await bob.get('/admin')).status, 404);

        // A house with its own password and the same name as a directory person is never taken over.
        await signup('bob2');
        await Household().updateOne({ username: 'bob2' }, { username: 'carol' });
        const clash = new Browser(ctx.base);
        ldap.setClientFactory(fakeDirectory([{ dn: 'uid=carol,ou=p', uid: 'carol', cn: 'Carol', password: 'carol-pass-1' }]));
        const r = await clash.post('/signin', { username: 'carol', password: 'carol-pass-1' });
        assert.equal(r.status, 401);
        assert.equal((await Household().findOne({ username: 'carol' }).lean()).authSource, 'local');

        ldap.setClientFactory(fakeDirectory([{ dn: 'uid=amy,ou=p', uid: 'amy', cn: 'Amy', password: 'amy-pass-1' }]));
        const tried = await boss.post('/admin/directory/try', {
            url: 'ldap://dir.example.lan', searchBase: 'ou=p', searchFilter: '(uid={{username}})', usernameAttribute: 'uid', tryUser: 'amy', tryPassword: 'amy-pass-1'
        });
        assert.match(tried.text.slice(tried.text.indexOf('Try a sign-in')), /uid=amy,ou=p/);
    } finally { ldap.setClientFactory(null); }
});

test('houses: make or remove an administrator, set a password, remove a house; never the last administrator', async () => {
    const boss = await signup('chief');
    const other = await signup('worker');
    const w = await Household().findOne({ username: 'worker' }).lean();
    const c = await Household().findOne({ username: 'chief' }).lean();

    assert.match((await boss.get('/admin/houses')).text, /House worker/);
    await boss.post(`/admin/houses/${w._id}/admin`, { admin: '1' });
    assert.equal((await other.get('/admin')).status, 200);

    await boss.post(`/admin/houses/${w._id}/password`, { password: 'replaced-password-1' });
    assert.equal((await new Browser(ctx.base).post('/signin', { username: 'worker', password: 'replaced-password-1' })).status, 302);

    // Not removing the last administrator, nor your own house.
    await boss.post(`/admin/houses/${w._id}/admin`, { admin: '0' });
    await other.post(`/admin/houses/${c._id}/admin`, { admin: '0' }).catch(() => {});
    assert.equal(await Household().countDocuments({ isAdmin: true }), 1);
    await boss.post(`/admin/houses/${c._id}/admin`, { admin: '0' });
    assert.equal((await Household().findById(c._id).lean()).isAdmin, true);
    await boss.post(`/admin/houses/${c._id}/delete`);
    assert.ok(await Household().findById(c._id));

    await boss.post(`/admin/houses/${w._id}/delete`);
    assert.equal(await Household().findById(w._id), null);
    assert.match((await boss.get('/admin/log')).text, /house\.delete/);
});

test('directory sign-up can need approval, except for an auto-sign-up group', async () => {
    const ldap = require('../services/ldap');
    ldap.setClientFactory(fakeDirectory([
        { dn: 'uid=dan,ou=p', uid: 'dan', cn: 'Dan', password: 'dan-pass-1' },
        { dn: 'uid=fay,ou=p', uid: 'fay', cn: 'Fay', password: 'fay-pass-1', memberOf: ['cn=family,ou=g'] }
    ]));
    try {
        const boss = await signup('approver');
        await boss.post('/admin/directory', {
            enabled: '1', url: 'ldap://dir.example.lan', verifyCertificate: '1', searchBase: 'ou=p', searchFilter: '(uid={{username}})',
            usernameAttribute: 'uid', autoCreate: '1', approval: '1', autoGroup: 'cn=family,ou=g'
        });
        const fay = new Browser(ctx.base);
        assert.equal((await fay.post('/signin', { username: 'fay', password: 'fay-pass-1' })).status, 302);

        const dan = new Browser(ctx.base);
        const wait = await dan.post('/signin', { username: 'dan', password: 'dan-pass-1' });
        assert.equal(wait.status, 401);
        assert.match(wait.text, /needs to approve you/);
        const h = await DirectoryUser().findOne({ username: 'dan' }).lean();
        assert.equal(h.status, 'pending');
        assert.equal(await Household().countDocuments({ username: 'dan' }), 0);
        assert.equal((await dan.post('/signin', { username: 'dan', password: 'dan-pass-1' })).status, 401);
        assert.match((await boss.get('/admin/users')).text, /Waiting for approval/);

        await boss.post(`/admin/users/${h._id}/approve`);
        assert.equal((await dan.post('/signin', { username: 'dan', password: 'dan-pass-1' })).status, 302);
    } finally { ldap.setClientFactory(null); }
});

test('new directory people join the default house with their own profile; the list shows them; they can be moved', async () => {
    const ldap = require('../services/ldap');
    ldap.setClientFactory(fakeDirectory([
        { dn: 'uid=gus,ou=p', uid: 'gus', cn: 'Gus G', mail: 'gus@example.com', password: 'gus-pass-1', memberOf: ['cn=admins,ou=g'] },
        { dn: 'uid=hal,ou=p', uid: 'hal', cn: 'Hal', password: 'hal-pass-1' }
    ]));
    try {
        const boss = await signup('hostess', { name: 'The Family' });
        const family = await Household().findOne({ username: 'hostess' }).lean();
        await boss.post('/admin/directory', {
            enabled: '1', url: 'ldap://dir.example.lan', verifyCertificate: '1', searchBase: 'ou=p', searchFilter: '(uid={{username}})',
            usernameAttribute: 'uid', nameAttribute: 'cn', emailAttribute: 'mail', autoCreate: '1', defaultHouse: String(family._id), adminGroup: 'cn=admins,ou=g'
        });
        const gus = new Browser(ctx.base);
        assert.equal((await gus.post('/signin', { username: 'gus', password: 'gus-pass-1' })).status, 302);
        const hal = new Browser(ctx.base);
        assert.equal((await hal.post('/signin', { username: 'hal', password: 'hal-pass-1' })).status, 302);

        // Nobody got a house of their own; both are in the family, each with a profile.
        assert.equal(await Household().countDocuments({}), 1);
        const people = await Person().find({ household: family._id }).lean();
        assert.deepEqual(people.map((p) => p.name).sort(), ['Gus G', 'Hal']);
        assert.equal((await Household().findById(family._id).lean()).directoryUsers.length, 2);
        // The device already knows who they are, and only the one in the admin group is an administrator.
        assert.match((await gus.get('/profile')).text, /Not Gus G?/);
        assert.equal((await gus.get('/admin')).status, 200);
        assert.equal((await hal.get('/admin')).status, 404);

        const list = (await boss.get('/admin/users')).text;
        assert.match(list, /Gus G/);
        assert.match(list, /The Family/);

        await boss.post('/admin/houses', {}).catch(() => {});
        const other = new Browser(ctx.base);
        await other.post('/signup', { name: 'Other', username: 'otherhouse', password: 'correct-horse-1', timezone: 'UTC' });
        const o = await Household().findOne({ username: 'otherhouse' }).lean();
        const du = await DirectoryUser().findOne({ username: 'hal' }).lean();
        await boss.post(`/admin/users/${du._id}/move`, { house: String(o._id) });
        assert.equal((await DirectoryUser().findOne({ username: 'hal' }).lean()).house.toString(), String(o._id));
        assert.equal((await new Browser(ctx.base).post('/signin', { username: 'hal', password: 'hal-pass-1' })).status, 302);
        assert.equal(await Person().countDocuments({ household: o._id, name: 'Hal' }), 1);
    } finally { ldap.setClientFactory(null); }
});

test('directory users: approving gives a profile at once, and an administrator can edit name, email and admin', async () => {
    const boss = await signup('editor', { name: 'Edit House' });
    const home = await Household().findOne({ username: 'editor' }).lean();
    const pending = await DirectoryUser().create({ username: 'ivy', displayName: 'Ivy', status: 'pending' });
    await boss.post('/admin/directory', { enabled: '1', url: 'ldap://dir.example.lan', verifyCertificate: '1', searchBase: 'ou=p', searchFilter: '(uid={{username}})', usernameAttribute: 'uid', autoCreate: '1', defaultHouse: String(home._id) });
    await boss.post(`/admin/users/${pending._id}/approve`);
    let du = await DirectoryUser().findById(pending._id).lean();
    assert.equal(String(du.house), String(home._id));
    assert.equal(await Person().countDocuments({ household: home._id, name: 'Ivy' }), 1);

    // A person who signed in before profiles existed gets one when the page is opened.
    const old = await DirectoryUser().create({ username: 'jon', displayName: 'Jon', house: home._id, status: 'active' });
    assert.match((await boss.get('/admin/users')).text, /Jon/);
    assert.equal(await Person().countDocuments({ household: home._id, name: 'Jon' }), 1);

    const r = await boss.post(`/admin/users/${old._id}/edit`, { displayName: 'Jonathan', email: 'JON@example.com', isAdmin: '1' });
    assert.equal(r.status, 302);
    du = await DirectoryUser().findById(old._id).lean();
    assert.equal(du.displayName, 'Jonathan');
    assert.equal(du.email, 'jon@example.com');
    assert.equal(du.isAdmin, true);
    const person = await Person().findById(du.person).lean();
    assert.equal(person.name, 'Jonathan');
    assert.equal(person.email, 'jon@example.com');
    await boss.post(`/admin/users/${old._id}/edit`, { displayName: 'Jonathan', email: 'not-an-email' });
    assert.equal((await DirectoryUser().findById(old._id).lean()).email, 'jon@example.com');
});
