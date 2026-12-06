const express = require('express');
const whatsNew = require('../config/whatsNew');

const siteSettings = require('../services/settings');

const router = express.Router();

// The home-screen app's name and colors are the site's own, so a branded site installs as itself.
router.get('/site.webmanifest', async (req, res) => {
    const site = await siteSettings.get();
    const look = siteSettings.look(site, req.household);
    const color = look.mode === 'dark' ? '#101010' : siteSettings.accentColors(look.accent).light;
    res.type('application/manifest+json').json({
        name: site.siteName, short_name: site.siteName.slice(0, 12), description: site.tagline, start_url: '/', display: 'standalone',
        background_color: look.mode === 'dark' ? '#101010' : '#f6f6f2', theme_color: color,
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
    });
});

router.get('/whats-new', (req, res) => {
    res.render('whatsnew', { title: 'What\'s new', tab: '', releases: whatsNew });
});

module.exports = router;
