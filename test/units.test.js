// Small checks that keep separate lists in step, plus pure helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');
const colors = require('../config/colors');
const whatsNew = require('../config/whatsNew');
const safeNext = require('../utils/safeNext');
const { initials } = require('../utils/format');
const { icon, names } = require('../utils/icons');

test('every person color has a style, and every style has a color', () => {
    const scss = fs.readFileSync(path.join(__dirname, '..', 'public', 'scss', '_people.scss'), 'utf8');
    const block = scss.slice(scss.indexOf('$people: ('), scss.indexOf(');'));
    const keys = [...block.matchAll(/'([a-z]+)':/g)].map((m) => m[1]);
    assert.deepEqual([...keys].sort(), [...colors].sort());
});

test('the newest What\'s new entry is the version in package.json', () => {
    assert.equal(whatsNew[0].version, `v${pkg.version}`);
    for (const r of whatsNew) assert.ok(r.highlights.length, `${r.version} needs highlights`);
});

test('every icon used by a view exists', () => {
    const views = path.join(__dirname, '..', 'views');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const file of walk(views).filter((f) => f.endsWith('.ejs'))) {
        for (const m of fs.readFileSync(file, 'utf8').matchAll(/icon\('([a-z]+)'\)/g)) {
            assert.ok(names.includes(m[1]), `${path.basename(file)} uses missing icon ${m[1]}`);
        }
    }
    assert.equal(icon('nope'), '');
});

test('safeNext only lets through paths on this site', () => {
    assert.equal(safeNext('/chores'), '/chores');
    assert.equal(safeNext('/points?x=1'), '/points?x=1');
    for (const bad of ['//evil.test', 'https://evil.test', 'chores', '/\\evil.test', '/a\nb', '', undefined, null]) {
        assert.equal(safeNext(bad), '/', String(bad));
    }
    assert.equal(safeNext('//evil.test', '/home'), '/home');
});

test('initials', () => {
    assert.equal(initials('Mia Chen'), 'MC');
    assert.equal(initials('sam'), 'S');
    assert.equal(initials('  '), '?');
    assert.equal(initials('Ana María García'), 'AG');
});
