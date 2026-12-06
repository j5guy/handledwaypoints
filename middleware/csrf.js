const { doubleCsrf } = require('csrf-csrf');
const { protocol } = require('../config/config');

// __Host- prefix only over HTTPS: a __Host- cookie is silently dropped over plain HTTP, which would break CSRF outright.
const https = protocol === 'https';

// Tokens are tied to the signed-in session; visitors without one share an anonymous identity.
const sessionIdentifier = (req) => (req.session && req.session.householdId ? req.session.id : 'anon');

const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
    getSecret: () => require('../config/secret').get(),
    cookieName: https ? '__Host-hwp.csrf' : 'hwp.csrf',
    cookieOptions: { path: '/', sameSite: 'lax', secure: https, httpOnly: true },
    getSessionIdentifier: sessionIdentifier,
    // Every state-changing route is a plain HTML form post, so the token rides in a hidden _csrf field.
    getCsrfTokenFromRequest: (req) => (req.body && req.body._csrf) || req.headers['x-csrf-token']
});

const exposeCsrfToken = (req, res, next) => {
    res.locals.csrfToken = generateCsrfToken(req, res);
    next();
};

module.exports = { generateCsrfToken, doubleCsrfProtection, exposeCsrfToken, sessionIdentifier };
