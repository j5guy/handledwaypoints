const Audit = require('../models/audit');

// Never throws: a log failure must not undo the thing being logged.
async function record(req, action, target = '', detail = '') {
    try {
        await Audit.create({ by: (req && req.household && req.household.username) || '', action, target: String(target).slice(0, 80), detail: String(detail).slice(0, 300) });
    } catch (err) {
        console.error('audit failed:', err.message);
    }
}

async function recent(limit = 200) {
    return Audit.find({}).sort({ at: -1 }).limit(limit).lean();
}

module.exports = { record, recent };
