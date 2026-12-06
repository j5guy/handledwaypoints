// Messages to people: an inbox entry (always), plus an email when they asked for one and have an address.
// Nothing here throws into a request; a failed email is only logged.
const Notification = require('../models/notification');
const Person = require('../models/person');
const mailer = require('./mailer');
const siteSettings = require('./settings');

// Sends to one person. `key` makes it once-only (a reminder for one chore on one day). Returns true if it was new.
async function send(person, { kind, text, link = '', key }) {
    try {
        const doc = { household: person.household, person: person._id, kind, text: String(text).slice(0, 300), link };
        if (key) doc.key = key;
        await Notification.create(doc);
    } catch (err) {
        if (err && err.code === 11000) return false;
        console.error('notification failed:', err.message);
        return false;
    }
    if (person.notify && person.notify.email && person.email) {
        try {
            const site = await siteSettings.get();
            await mailer.sendMail({ to: person.email, subject: `${site.siteName}: ${text}`.slice(0, 150), text: `${text}\n\n${site.siteName}` });
        } catch (err) { console.error('notification email failed:', err.message); }
    }
    return true;
}

async function sendMany(people, message) {
    for (const p of people) await send(p, message);
}

const verbs = { added: 'added', changed: 'changed', removed: 'removed' };

// Tell everyone who asked to hear about chore changes (except whoever made the change).
async function choreEvent(houseId, action, chore, actor) {
    try {
        const people = await Person.find({ household: houseId, 'notify.changes': true }).lean();
        const who = actor && actor.name ? actor.name : 'A grown-up';
        const message = { kind: 'chore-' + action, text: `${who} ${verbs[action]} the chore "${chore.name}"`, link: action === 'removed' ? '/chores' : '/chores' };
        await sendMany(people.filter((p) => !actor || String(p._id) !== String(actor._id)), message);
    } catch (err) { console.error('choreEvent failed:', err.message); }
}

// A request came in: tell the grown-ups who want to hear (the default for grown-ups).
async function requestMade(houseId, requester, request) {
    try {
        const grownUps = await Person.find({ household: houseId, grownUp: true, 'notify.requests': { $ne: false } }).lean();
        const what = request.repeat === 'once' ? 'a one-off' : 'a new chore';
        await sendMany(grownUps.filter((g) => String(g._id) !== String(requester._id)), { kind: 'request', text: `${requester.name} asked for ${what}: "${request.name}"`, link: '/requests' });
    } catch (err) { console.error('requestMade failed:', err.message); }
}

// The answer goes back to whoever asked, always (they asked, so no setting is needed).
async function requestDecided(request, approved, by) {
    try {
        const person = await Person.findById(request.person).lean();
        if (!person) return;
        const text = approved
            ? `Your request "${request.name}" was approved${by ? ' by ' + by : ''}`
            : `Your request "${request.name}" was not approved${request.reply ? ': ' + request.reply : ''}`;
        await send(person, { kind: approved ? 'request-approved' : 'request-denied', text, link: '/requests' });
    } catch (err) { console.error('requestDecided failed:', err.message); }
}

module.exports = { send, sendMany, choreEvent, requestMade, requestDecided };
