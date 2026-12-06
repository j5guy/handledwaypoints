require('dotenv').config();
const mongoose = require('mongoose');
const buildMongoUri = require('./mongoUri');

// Connects once; the message never includes the password.
const mongooseConnect = async () => {
    try {
        const uri = buildMongoUri();
        const dbName = buildMongoUri.dbNameFor(uri);
        await mongoose.connect(uri, dbName ? { dbName } : {});
        console.log('MongoDB connected');
    } catch (err) {
        console.error(`MongoDB error: ${err.message}`);
        process.exit(1);
    }
};

module.exports = mongooseConnect;
