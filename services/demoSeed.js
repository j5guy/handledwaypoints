// A small pretend house, for `npm run dev` and for looking around: sign in as demo / demo-password-1.
const bcrypt = require('bcrypt');
const Household = require('../models/household');
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Reward = require('../models/reward');
const house = require('./house');
const dates = require('./dates');

async function seed() {
    const home = await Household.create({
        name: 'The Garcias', username: 'demo', passwordHash: await bcrypt.hash('demo-password-1', 10), timezone: process.env.TZ || 'America/New_York', isAdmin: true
    });
    const key = house.today(home);
    const mk = (name, color, position) => Person.create({ household: home._id, name, color, position });
    const [mia, sam, dad] = await Promise.all([mk('Mia', 'pink', 0), mk('Sam', 'blue', 1), mk('Dad', 'green', 2)]);
    await Person.updateOne({ _id: dad._id }, { grownUp: true });

    const every = [0, 1, 2, 3, 4, 5, 6];
    const chore = (name, extra) => Chore.create({ household: home._id, name, points: 1, people: [], mode: 'each', repeat: 'days', days: every, date: '', startDate: dates.addDays(key, -30), ...extra });
    const feed = await chore('Feed the cat', { people: [mia._id], points: 2 });
    await chore('Make your bed', { people: [mia._id, sam._id], points: 1 });
    await chore('Homework', { people: [sam._id], days: [1, 2, 3, 4, 0], points: 5 });
    await chore('Dishes', { people: [mia._id, sam._id], mode: 'turns', points: 3 });
    await chore('Take out the trash', { people: [dad._id], days: [2, 5], points: 3 });
    await chore('Tidy the living room', { points: 5 });
    await chore('Water the plants', { repeat: 'once', days: [], date: key, points: 2 });

    await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: mia._id, slot: String(mia._id), date: key, points: 2 });
    // A few earlier days so the point counts have something in them.
    for (let i = 1; i <= 4; i++) {
        await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: mia._id, slot: String(mia._id), date: dates.addDays(key, -i), points: 2 });
        await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: sam._id, slot: String(sam._id), date: dates.addDays(key, -i), points: 5 });
    }
    await Reward.create([
        { household: home._id, name: 'Pick the movie', cost: 10 },
        { household: home._id, name: 'Ice cream trip', cost: 25 },
        { household: home._id, name: 'Stay up late', cost: 50 }
    ].map((p) => p));
    return home;
}

module.exports = { seed };
