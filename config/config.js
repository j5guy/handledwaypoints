process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const onRender = process.env.RENDER === 'true';
const protocol = (process.env.WEB_PROTOCOL || (onRender ? 'https' : 'http')) === 'https' ? 'https' : 'http';

module.exports = {
    // The name lives here and in package.json's description; views read it from res.locals.
    appName: 'Handled Waypoints',
    shortName: 'Handled',
    tagline: 'Chores for the whole house',
    webPort: process.env.PORT || 5640,
    nodeEnv: process.env.NODE_ENV,
    protocol,
    // Time zone given to a new house; each house can change its own under Settings.
    defaultTimezone: process.env.TZ || 'America/New_York',
    // SIGNUPS=closed stops new houses being created (the very first one is always allowed).
    get signupsOpen() { return String(process.env.SIGNUPS || 'open').toLowerCase() !== 'closed'; },
    // Believe X-Forwarded-* only when told how many proxies are in front (same rule as the other Waypoints apps).
    get trustProxy() {
        const v = String(process.env.TRUST_PROXY === undefined ? '' : process.env.TRUST_PROXY).trim();
        if (!v || v === 'false' || v === '0') return false;
        if (/^\d+$/.test(v)) return Number(v);
        if (v === 'true') return true;
        return v;
    },
    // How long a grown-up unlock lasts after the last thing done with it.
    grownUpMinutes: 10,
    // Wrong PIN guesses allowed before a short lockout.
    pinTries: 5,
    pinLockMinutes: 5
};
