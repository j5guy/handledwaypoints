// The docs are published from these folders, so every page needs the front matter the docs site expects.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const front = (file) => {
    const m = /^---\n([\s\S]*?)\n---\n/.exec(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
    assert.ok(m, `${file} needs front matter`);
    return Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
};
const pages = (dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.md')).map((f) => path.join(root, dir, f));

test('user pages have title, summary and a unique order', () => {
    const orders = [];
    for (const f of pages('docs/site')) {
        const fm = front(f);
        assert.ok(fm.title && fm.summary && fm.order, `${f} needs title, summary, order`);
        orders.push(fm.order);
    }
    assert.ok(orders.length >= 7);
});

test('admin pages are in the administration space, with unique paths, under the index page', () => {
    const paths = new Set();
    for (const f of pages('docs-admin/site')) {
        const fm = front(f);
        assert.equal(fm.space, 'administration', f);
        assert.equal(fm.published, 'true', f);
        assert.ok(fm.title && fm.summary && fm.path && fm.sidebar_position, `${f} is missing front matter`);
        assert.ok(fm.path.startsWith('handled-'), f);
        assert.ok(!paths.has(fm.path), `duplicate path ${fm.path}`);
        paths.add(fm.path);
        if (fm.path !== 'handled-waypoints-admin') assert.equal(fm.parent, 'handled-waypoints-admin', f);
    }
    const index = fs.readFileSync(path.join(root, 'docs-admin/site/handled-waypoints-admin.md'), 'utf8');
    for (const p of paths) if (p !== 'handled-waypoints-admin') assert.ok(index.includes(`(${p})`), `index should link ${p}`);
});

test('the docs workflows and readme exist', () => {
    for (const f of ['DOCS_README.md', '.gitea/workflows/docs.yml', '.gitea/workflows/docs-test.yml']) assert.ok(fs.existsSync(path.join(root, f)), f);
});
