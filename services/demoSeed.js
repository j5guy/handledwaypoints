// A small pretend house, for `npm run dev` and for looking around: sign in as demo / demo-password-1.
const bcrypt = require('bcrypt');
const Household = require('../models/household');
const Person = require('../models/person');
const Chore = require('../models/chore');
const Completion = require('../models/completion');
const Prize = require('../models/prize');
const house = require('./house');
const dates = require('./dates');

async function seed() {
    const home = await Household.create({
        name: 'The Garcias', username: 'demo', passwordHash: await bcrypt.hash('demo-password-1', 10), timezone: process.env.TZ || 'America/New_York'
    });
    const key = house.today(home);
    const mk = (name, color, position) => Person.create({ household: home._id, name, color, position });
    const [mia, sam, dad] = await Promise.all([mk('Mia', 'pink', 0), mk('Sam', 'blue', 1), mk('Dad', 'green', 2)]);

    const every = [0, 1, 2, 3, 4, 5, 6];
    const chore = (name, extra) => Chore.create({ household: home._id, name, stars: 1, people: [], mode: 'each', repeat: 'days', days: every, date: '', startDate: dates.addDays(key, -30), ...extra });
    const feed = await chore('Feed the cat', { people: [mia._id] });
    await chore('Make your bed', { people: [mia._id, sam._id], stars: 1 });
    await chore('Homework', { people: [sam._id], days: [1, 2, 3, 4, 0], stars: 2 });
    await chore('Dishes', { people: [mia._id, sam._id], mode: 'turns', stars: 2 });
    await chore('Take out the trash', { people: [dad._id], days: [2, 5], stars: 1 });
    await chore('Tidy the living room', { stars: 3 });
    await chore('Water the plants', { repeat: 'once', days: [], date: key, stars: 2 });

    await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: mia._id, slot: String(mia._id), date: key, stars: 1 });
    // A few earlier days so the star counts have something in them.
    for (let i = 1; i <= 4; i++) {
        await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: mia._id, slot: String(mia._id), date: dates.addDays(key, -i), stars: 3 });
        await Completion.create({ household: home._id, chore: feed._id, choreName: feed.name, person: sam._id, slot: String(sam._id), date: dates.addDays(key, -i), stars: 2 });
    }
    await Prize.create([
        { household: home._id, name: 'Pick the movie', cost: 5 },
        { household: home._id, name: 'Ice cream trip', cost: 15 },
        { household: home._id, name: 'Stay up late', cost: 25 }
    ].map((p) => p));
    return home;
}

module.exports = { seed };
