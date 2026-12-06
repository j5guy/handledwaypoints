const express = require('express');
const whatsNew = require('../config/whatsNew');

const router = express.Router();

router.get('/whats-new', (req, res) => {
    res.render('whatsnew', { title: 'What\'s new', tab: '', releases: whatsNew });
});

module.exports = router;
