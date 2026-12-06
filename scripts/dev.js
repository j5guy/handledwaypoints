// Try Handled Waypoints locally with no database to install: starts a throwaway in-memory MongoDB, adds a pretend
// house (sign in as demo / demo-password-1) and serves on PORT (default 5640).
//   npm run dev
// Needs the dev dependencies (mongodb-memory-server). Everything is discarded on exit.
process.env.sessionSecret = process.env.sessionSecret || 'dev-only-secret-'.padEnd(48, 'x');
process.env.NODE_ENV = process.env.NODE_ENV || 'development';

(async () => {
    const { execFileSync } = require('child_process');
    const path = require('path');
    const fs = require('fs');
    const root = path.join(__dirname, '..');
    // Build the stylesheet if it is not there yet.
    if (!fs.existsSync(path.join(root, 'public', 'css', 'main.css'))) {
        execFileSync(process.execPath, [path.join(root, 'node_modules', 'sass', 'sass.js'), 'public/scss/main.scss', 'public/css/main.css'], { cwd: root, stdio: 'inherit' });
    }
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mongod = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongod.getUri('handleddev');
    const mongoose = require('mongoose');
    await mongoose.connect(process.env.MONGO_URI);
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    await require('../services/migrations').run();
    await require('../services/demoSeed').seed();
    const config = require('../config/config');
    const app = require('../app')();
    const server = app.listen(config.webPort, () => console.log(`${config.appName} dev server on http://localhost:${config.webPort}  (demo / demo-password-1)`));
    const stop = async () => { server.close(); await mongoose.disconnect(); await mongod.stop(); process.exit(0); };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
})().catch((err) => { console.error(err); process.exit(1); });
