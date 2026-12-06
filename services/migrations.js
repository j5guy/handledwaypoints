// One-time data changes, run at every start. Each step checks first, so running them again does nothing.
//
// 0.2.0: "stars" became "points" and "prizes" became "rewards". Fields and a collection are renamed in place, so a
// house that already has chores, history and spent stars keeps all of it.
const mongoose = require('mongoose');

async function run(log = console.log) {
    const db = mongoose.connection.db;
    const has = async (name) => (await db.listCollections({ name }).toArray()).length > 0;

    for (const name of ['chores', 'completions']) {
        if (!(await has(name))) continue;
        const r = await db.collection(name).updateMany({ stars: { $exists: true } }, { $rename: { stars: 'points' } });
        if (r.modifiedCount) log(`migrated ${r.modifiedCount} ${name}: stars -> points`);
    }

    // The app creates an empty `rewards` collection (for its indexes) before this runs, so copy rather than rename.
    if (await has('prizes')) {
        const old = await db.collection('prizes').find({}).toArray();
        if (old.length) await db.collection('rewards').insertMany(old, { ordered: false }).catch(() => {});
        await db.collection('prizes').drop();
        log(`migrated ${old.length} prizes -> rewards`);
    }

    if (await has('claims')) {
        const claims = db.collection('claims');
        const r = await claims.updateMany({ prizeName: { $exists: true } }, { $rename: { prizeName: 'rewardName' } });
        if (r.modifiedCount) log(`migrated ${r.modifiedCount} claims: prizeName -> rewardName`);
        // Claims made before there was a "given" step were already handed over.
        await claims.updateMany({ status: { $exists: false } }, { $set: { status: 'given' } });
    }
    await ensureAdmin(log);
}

// There must be an administrator. Houses made before Admin existed have none, so the oldest one becomes it.
async function ensureAdmin(log = console.log) {
    const Household = require('../models/household');
    if (await Household.exists({ isAdmin: true })) return;
    const first = await Household.findOne({}).sort({ _id: 1 });
    if (first) { first.isAdmin = true; await first.save(); log(`${first.username} is now the administrator`); }
}

module.exports = { run, ensureAdmin };
