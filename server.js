require('dotenv').config();
process.env.TZ = process.env.TZ || 'America/New_York';

// No built-in fallback for the session secret: stop here with a clear message instead of running on a key every
// install would share.
try { require('./config/secret').get(); } catch (err) { console.error('FATAL: ' + err.message); process.exit(1); }

const config = require('./config/config');
const mongooseConnect = require('./config/mongoose');
const pkg = require('./package.json');

(async () => {
    await mongooseConnect();
    // Build indexes (the one that stops a chore being counted twice) before the first request.
    await Promise.all(Object.values(require('mongoose').models).map((m) => m.init()));
    await require('./services/migrations').run();
    require('./services/reminders').start();
    const app = require('./app')();
    const server = app.listen(config.webPort, () => console.log(`${config.appName} v${pkg.version} listening on port ${config.webPort}`));
    const stop = () => server.close(() => process.exit(0));
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
})().catch((err) => { console.error('FATAL:', err.message); process.exit(1); });
