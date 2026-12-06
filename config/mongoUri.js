// Builds the MongoDB connection string.
//
// MONGO_URI (or MONGODB_URI) wins when set: a complete connection string, e.g. an Atlas
// "mongodb+srv://user:pass@cluster.mongodb.net/handledwaypoints". Otherwise it is assembled from
// mongoHost / mongoPort / mongoDBName (+ optional mongoUser / mongoPass), so the bundled Docker Mongo container
// (internal network, no auth) and an external authenticated instance share one code path.
const buildMongoUri = () => {
    const full = (process.env.MONGO_URI || process.env.MONGODB_URI || '').trim();
    if (full) return full;
    const { mongoUser, mongoPass, mongoHost, mongoPort, mongoDBName } = process.env;
    const auth = mongoUser && mongoPass
        ? `${encodeURIComponent(mongoUser)}:${encodeURIComponent(mongoPass)}@`
        : '';
    return `mongodb://${auth}${mongoHost || 'localhost'}:${mongoPort || 27017}/${mongoDBName || 'handledwaypoints'}`;
};

// A URI with no database in its path would land in MongoDB's default "test" database. If mongoDBName is set, use it
// in that case; a database named in the URI always wins.
const dbNameFor = (uri) => {
    if (!process.env.mongoDBName) return undefined;
    try {
        return new URL(uri).pathname.replace(/^\//, '') ? undefined : process.env.mongoDBName;
    } catch {
        return undefined;
    }
};

module.exports = buildMongoUri;
module.exports.dbNameFor = dbNameFor;
