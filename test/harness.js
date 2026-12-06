// Integration harness: an in-memory MongoDB, the real app on a free port, and a cookie- and CSRF-aware stand-in for a
// browser.
async function start(env = {}) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mongod = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongod.getUri('handledtest');
    process.env.NODE_ENV = 'test';
    Object.assign(process.env, env);
    const mongoose = require('mongoose');
    await mongoose.connect(process.env.MONGO_URI);
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    await require('../services/migrations').run(() => {});
    const app = require('../app')();
    const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const base = `http://127.0.0.1:${server.address().port}`;
    return {
        base, mongoose,
        async stop() {
            server.closeAllConnections();
            await new Promise((r) => server.close(r));
            await mongoose.disconnect();
            await mongod.stop();
        }
    };
}

// Keeps cookies, follows no redirects on its own (so tests can assert them), and fetches a CSRF token before posting.
class Browser {
    constructor(base) { this.base = base; this.jar = {}; }
    cookieHeader() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '); }
    store(res) {
        for (const c of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
            const [pair] = c.split(';');
            const i = pair.indexOf('=');
            const name = pair.slice(0, i); const val = pair.slice(i + 1);
            if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c)) delete this.jar[name]; else this.jar[name] = val;
        }
    }
    async get(p) {
        const res = await fetch(this.base + p, { redirect: 'manual', headers: { cookie: this.cookieHeader() } });
        this.store(res);
        const text = await res.text();
        return { status: res.status, headers: res.headers, text, location: res.headers.get('location') };
    }
    async csrf() {
        const r = await this.get('/whats-new'); // a public page that carries the token whether or not anyone is signed in
        const m = /name="csrf-token" content="([^"]+)"/.exec(r.text || '');
        return m ? m[1] : '';
    }
    // POST a form. `csrf: false` leaves the token out, to prove it is required.
    async post(p, fields = {}, { csrf = true, referer } = {}) {
        const body = new URLSearchParams();
        if (csrf) body.set('_csrf', await this.csrf());
        for (const [k, v] of Object.entries(fields)) for (const one of [].concat(v)) body.append(k, one);
        const headers = { cookie: this.cookieHeader(), 'content-type': 'application/x-www-form-urlencoded' };
        if (referer) headers.referer = this.base + referer;
        const res = await fetch(this.base + p, { method: 'POST', redirect: 'manual', body, headers });
        this.store(res);
        const text = await res.text();
        return { status: res.status, location: res.headers.get('location'), text };
    }
    async follow(r) {
        return r.location ? this.get(r.location.replace(this.base, '')) : r;
    }
}

module.exports = { start, Browser };
