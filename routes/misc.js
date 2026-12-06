const express = require('express');
const whatsNew = require('../config/whatsNew');

const siteSettings = require('../services/settings');
const Settings = require('../models/settings');

const router = express.Router();

// The home-screen app's name and colors are the site's own, so a branded site installs as itself.
router.get('/site.webmanifest', async (req, res) => {
    const site = await siteSettings.get();
    const look = siteSettings.look(site, req.household);
    const color = look.mode === 'dark' ? '#101010' : siteSettings.accentColors(look.accent).light;
    res.type('application/manifest+json').json({
        name: site.siteName, short_name: site.siteName.slice(0, 12), description: site.tagline, start_url: '/', display: 'standalone',
        background_color: look.mode === 'dark' ? '#101010' : '#f6f6f2', theme_color: color,
        icons: site.logoUrl
            ? [{ src: site.logoUrl, sizes: 'any', type: site.logoMime, purpose: 'any' }]
            : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
    });
});

// The uploaded logo. Served as an image only: the sandbox policy stops a script in an uploaded SVG from running even if
// someone opens the address directly.
router.get('/brand/logo', async (req, res) => {
    const doc = await Settings.findById('site').select('logo').lean();
    if (!doc || !doc.logo || !doc.logo.data) return res.status(404).end();
    res.set({ 'Content-Type': doc.logo.mime, 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'", 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=3600' });
    res.send(Buffer.from(doc.logo.data, 'base64'));
});

router.get('/whats-new', (req, res) => {
    res.render('whatsnew', { title: 'What\'s new', tab: '', releases: whatsNew });
});

module.exports = router;
