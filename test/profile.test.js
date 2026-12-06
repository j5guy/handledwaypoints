// Profiles, the light/dark button, and the admin's icons and logo.
const test = require('node:test');
const assert = require('node:assert/strict');
const { start, Browser } = require('./harness');

let ctx;
test.before(async () => { ctx = await start(); });
test.after(async () => { await ctx.stop(); });
test.beforeEach(async () => {
    for (const m of Object.values(ctx.mongoose.models)) await m.deleteMany({});
});

const Person = () => require('../models/person');
const Household = () => require('../models/household');

async function house(username = 'prof') {
    const b = new Browser(ctx.base);
    assert.equal((await b.post('/signup', { name: 'The House', username, password: 'correct-horse-1', timezone: 'UTC' })).status, 302);
    await b.post('/people', { name: 'Mia', color: 'pink' });
    await b.post('/people', { name: 'Sam', color: 'blue' });
    return b;
}

test('pick who you are, edit your profile, and have your own look', async () => {
    const b = await house();
    const mia = await Person().findOne({ name: 'Mia' }).lean();
    const sam = await Person().findOne({ name: 'Sam' }).lean();
    assert.match((await b.get('/profile')).text, /Who are you\?/);
    await b.post('/profile/switch', { person: String(mia._id) });
    const page = (await b.get('/profile')).text;
    assert.match(page, /Not Mia\?/);

    await b.post('/profile', { name: 'Mia R', color: 'green', email: 'Mia@Example.com' });
    const saved = await Person().findById(mia._id).lean();
    assert.deepEqual([saved.name, saved.color, saved.email], ['Mia R', 'green', 'mia@example.com']);
    assert.equal((await Person().findById(sam._id).lean()).name, 'Sam');
    assert.equal(saved.grownUp, false);
    // Nobody makes themselves a grown-up from here.
    await b.post('/profile', { name: 'Mia R', grownUp: '1', email: '' });
    assert.equal((await Person().findById(mia._id).lean()).grownUp, false);

    await b.post('/profile/look', { mode: 'dark', accent: 'pink' });
    assert.match((await b.get('/')).text, /<html[^>]*data-theme="dark"/);
    await b.post('/profile/switch', { person: String(sam._id) });
    assert.doesNotMatch((await b.get('/')).text, /<html[^>]*data-theme=/);

    await b.post('/profile/leave');
    assert.match((await b.get('/profile')).text, /Who are you\?/);
});

test('the sun saves light or dark for the person using the device, or the house when nobody is picked', async () => {
    const b = await house('sun');
    assert.match((await b.get('/')).text, /name="mode" value="dark"/);
    await b.post('/theme', { mode: 'dark', next: '/' });
    assert.equal((await Household().findOne({ username: 'sun' }).lean()).mode, 'dark');
    assert.match((await b.get('/')).text, /name="mode" value="light"/);

    const mia = await Person().findOne({ name: 'Mia' }).lean();
    await b.post('/profile/switch', { person: String(mia._id) });
    await b.post('/theme', { mode: 'light', next: '/' });
    assert.equal((await Person().findById(mia._id).lean()).mode, 'light');
    assert.equal((await Household().findOne({ username: 'sun' }).lean()).mode, 'dark');
    // The sun no longer goes to Settings.
    assert.doesNotMatch((await b.get('/')).text, /aria-label="Settings"/);
});

test('admin chooses icons and a logo; they show everywhere', async () => {
    const b = await house('icons');
    await b.post('/admin/icons', { today: 'trophy', chores: 'broom', points: 'gift', people: 'heart', profile: 'user', theme: 'moon', admin: 'shield', settings: 'cog' });
    const home = (await b.get('/')).text;
    const trophy = require('../utils/icons').icon('trophy');
    assert.ok(home.includes(trophy));
    assert.ok(home.includes(require('../utils/icons').icon('moon')));
    // Something that is not in the list is ignored.
    await b.post('/admin/icons', { today: '<script>', chores: 'broom' });
    assert.ok((await b.get('/')).text.includes(require('../utils/icons').icon('today')));

    const png = 'data:image/png;base64,' + Buffer.from('not really a png but small').toString('base64');
    assert.equal((await b.post('/admin/logo', { logo: png })).status, 302);
    const logo = await new Browser(ctx.base).get('/brand/logo');
    assert.equal(logo.status, 200);
    assert.equal(logo.headers.get('content-type'), 'image/png');
    assert.match(logo.headers.get('content-security-policy'), /sandbox/);
    assert.match((await b.get('/')).text, /\/brand\/logo\?v=1/);
    assert.equal(JSON.parse((await b.get('/site.webmanifest')).text).icons[0].type, 'image/png');

    await b.post('/admin/logo', { logo: 'data:text/html;base64,PGI+' });
    assert.equal((await new Browser(ctx.base).get('/brand/logo')).status, 200);
    await b.post('/admin/logo', { logo: 'data:image/png;base64,' + 'A'.repeat(120000) });
    assert.match((await b.get('/admin/icons')).text, /Logo|Choose a picture/);
    await b.post('/admin/logo', { remove: '1' });
    assert.equal((await new Browser(ctx.base).get('/brand/logo')).status, 404);
});

test('non-administrators cannot change icons or the logo', async () => {
    await house('first');
    const other = new Browser(ctx.base);
    await other.post('/signup', { name: 'Two', username: 'second', password: 'correct-horse-1', timezone: 'UTC' });
    assert.equal((await other.post('/admin/icons', { today: 'trophy' })).status, 404);
    assert.equal((await other.post('/admin/logo', { remove: '1' })).status, 404);
});

// 1x1 transparent PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('a picture: saved, shown, private to the house, and only real images', async () => {
    const b = await house('pics');
    const mia = await Person().findOne({ name: 'Mia' }).lean();
    // Without choosing who you are, there is nothing to change.
    await b.post('/profile/avatar', { avatar: PNG });
    assert.equal((await Person().findById(mia._id).lean()).avatar.mime, '');

    await b.post('/profile/switch', { person: String(mia._id) });
    await b.post('/profile/avatar', { avatar: 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64') });
    assert.equal((await Person().findById(mia._id).lean()).avatar.mime, '');
    await b.post('/profile/avatar', { avatar: 'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64') });
    assert.equal((await Person().findById(mia._id).lean()).avatar.mime, '');

    await b.post('/profile/avatar', { avatar: PNG });
    assert.equal((await Person().findById(mia._id).lean()).avatar.mime, 'image/png');
    const img = await b.get(`/avatar/${mia._id}`);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.match(img.headers.get('content-security-policy'), /sandbox/);
    assert.ok((await b.get('/')).text.includes(`avatar-img" src="/avatar/${mia._id}?v=1"`));

    // Another house cannot see it, and neither can someone signed out.
    const other = new Browser(ctx.base);
    await other.post('/signup', { name: 'Other', username: 'otherpics', password: 'correct-horse-1', timezone: 'UTC' });
    assert.equal((await other.get(`/avatar/${mia._id}`)).status, 404);
    assert.equal((await new Browser(ctx.base).get(`/avatar/${mia._id}`)).status, 302);

    await b.post('/profile/avatar', { remove: '1' });
    assert.equal((await b.get(`/avatar/${mia._id}`)).status, 404);
});

test('a directory person keeps the display name they choose', async () => {
    const ldap = require('../services/ldap');
    const users = [{ dn: 'uid=ida,ou=p', uid: 'ida', cn: 'Ida Directory', password: 'ida-pass-1' }];
    ldap.setClientFactory(() => ({
        async bind(dn, pw) { if (dn !== 'uid=ida,ou=p' || pw !== 'ida-pass-1') { const e = new Error('bad'); e.name = 'InvalidCredentialsError'; throw e; } },
        async search() { return { searchEntries: users.map(({ password, ...e }) => e) }; },
        async unbind() {}
    }));
    try {
        const boss = new Browser(ctx.base);
        await boss.post('/signup', { name: 'Boss', username: 'bossy', password: 'correct-horse-1', timezone: 'UTC' });
        await boss.post('/admin/directory', { enabled: '1', url: 'ldap://x.example.lan', verifyCertificate: '1', searchBase: 'ou=p', searchFilter: '(uid={{username}})', usernameAttribute: 'uid', nameAttribute: 'cn', autoCreate: '1' });
        const ida = new Browser(ctx.base);
        await ida.post('/signin', { username: 'ida', password: 'ida-pass-1' });
        assert.equal((await Person().findOne({ name: 'Ida Directory' }).lean()).name, 'Ida Directory');
        await ida.post('/profile', { name: 'Idy', color: 'teal', email: '' });
        await ida.post('/profile/avatar', { avatar: PNG });
        // Signing in again does not put the directory's name back.
        const again = new Browser(ctx.base);
        await again.post('/signin', { username: 'ida', password: 'ida-pass-1' });
        const p = await Person().findOne({ name: 'Idy' }).lean();
        assert.ok(p);
        assert.equal(p.avatar.mime, 'image/png');
        assert.match((await again.get('/profile')).text, /Not Idy\?/);
    } finally { ldap.setClientFactory(null); }
});
