const session = require('express-session');
const MongoStore = require('connect-mongo');
const buildMongoUri = require('../config/mongoUri');

// Sessions live in Mongo, not memory, so a restart or an update does not sign the house out. A kitchen tablet should
// stay signed in, so the cookie lasts a year and is renewed every time it is used.
const uri = buildMongoUri();
const dbName = buildMongoUri.dbNameFor(uri);

module.exports = session({
    secret: require('../config/secret').get(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({ mongoUrl: uri, ...(dbName ? { dbName } : {}) }),
    cookie: { secure: 'auto', httpOnly: true, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 365 }
});
