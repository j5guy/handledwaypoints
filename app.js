// Builds the Express app. Kept separate from server.js (which connects to the database and listens) so tests can
// create the app against a throwaway database.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const morgan = require('morgan');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const config = require('./config/config');
const pkg = require('./package.json');
const zones = require('./config/zones');
const { icon } = require('./utils/icons');
const { initials, face } = require('./utils/format');
const siteSettings = require('./services/settings');
const iconSlots = require('./config/iconSlots');

function createApp() {
    const app = express();
    app.set('view engine', 'ejs');
    app.set('views', path.join(__dirname, 'views'));
    app.set('trust proxy', config.trustProxy);
    app.disable('x-powered-by');

    // Liveness for Docker and the host; reports the running version.
    app.get('/healthz', (req, res) => res.json({ ok: true, version: pkg.version }));

    app.use((req, res, next) => { res.locals.cspNonce = crypto.randomBytes(16).toString('base64'); next(); });
    app.use(helmet({
        referrerPolicy: { policy: 'same-origin' },
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`],
                styleSrc: ["'self'", (req, res) => `'nonce-${res.locals.cspNonce}'`],
                imgSrc: ["'self'", 'data:'],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                baseUri: ["'none'"],
                frameAncestors: ["'none'"],
                formAction: ["'self'"],
                upgradeInsecureRequests: config.protocol === 'https' ? [] : null
            }
        }
    }));
    if (config.nodeEnv !== 'test') app.use(morgan(':remote-addr :method :url :status :res[content-length] - :response-time ms', { skip: (req) => req.path === '/healthz' }));

    app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: false }));
    app.get('/favicon.ico', (req, res) => res.redirect(301, '/favicon.svg'));

    app.use(express.urlencoded({ extended: false, limit: '100kb' }));
    app.use(cookieParser());
    app.use(require('./middleware/session'));
    const { doubleCsrfProtection, exposeCsrfToken } = require('./middleware/csrf');
    app.use(require('./middleware/house').loadHousehold);

    // The site's name, tagline and look (set by an administrator, tuned per house): every page and the manifest read
    // these, so nothing in a view says "Handled" by itself.
    app.use(async (req, res, next) => {
        const site = await siteSettings.get();
        const look = siteSettings.look(site, req.household, req.person);
        res.locals.siteName = site.siteName;
        res.locals.tagline = site.tagline;
        res.locals.theme = look.mode === 'system' ? '' : look.mode;
        res.locals.accentCss = siteSettings.accentCss(look.accent);
        res.locals.accentColor = siteSettings.accentColors(look.accent);
        res.locals.site = site;
        res.locals.logoUrl = site.logoUrl;
        res.locals.markUrl = site.logoUrl || '/icon.svg';
        res.locals.faviconUrl = site.logoUrl || '/favicon.svg';
        // The icon for a slot (Admin > Icons).
        res.locals.slot = (name) => icon(iconSlots.choose(site.icons, name));
        next();
    });

    // Baseline view locals.
    app.use((req, res, next) => {
        res.locals.version = pkg.version;
        res.locals.path = req.path;
        res.locals.title = '';
        res.locals.tab = '';
        res.locals.live = false;
        res.locals.icon = icon;
        res.locals.zoneGroups = zones.groups();
        res.locals.initials = initials;
        res.locals.face = face;
        res.locals.flash = req.session && req.session.flash ? req.session.flash : null;
        if (req.session && req.session.flash) delete req.session.flash;
        req.flash = (type, message) => { req.session.flash = { type, message }; };
        next();
    });
    app.use(doubleCsrfProtection);
    app.use(exposeCsrfToken);

    app.use(require('./routes/auth'));
    app.use(require('./routes/today'));
    app.use(require('./routes/chores'));
    app.use(require('./routes/people'));
    app.use(require('./routes/points'));
    app.use(require('./routes/settings'));
    app.use(require('./routes/profile'));
    app.use(require('./routes/requests'));
    app.use(require('./routes/history'));
    app.use(require('./routes/admin'));
    app.use(require('./routes/misc'));

    app.use((req, res) => res.status(404).render('error', { title: 'Not found', message: 'There is nothing at this address.' }));

    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err && (err.code === 'EBADCSRFTOKEN' || err.message === 'invalid csrf token')) {
            return res.status(403).render('error', { title: 'Expired', message: 'That page is out of date. Go back, reload it and try again.' });
        }
        console.error(err);
        if (res.headersSent) return;
        res.status(500).render('error', { title: 'Something broke', message: config.nodeEnv === 'production' ? 'The server hit a problem. It has been logged.' : String(err.stack || err) });
    });

    return app;
}

module.exports = createApp;
