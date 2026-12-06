const { requireGrownUp } = require('./house');

// Admin is for server administrators (a house marked isAdmin), and, when that house has a grown-up PIN, only while it
// is unlocked. Anyone else gets "no such page" rather than a hint that the page exists.
function requireAdmin(req, res, next) {
    if (!req.household) return res.redirect('/signin');
    if (!req.household.isAdmin) return res.status(404).render('error', { title: 'Not found', message: 'There is nothing at this address.' });
    return requireGrownUp(req, res, next);
}

module.exports = { requireAdmin };
