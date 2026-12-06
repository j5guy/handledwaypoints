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
