// Public, plain-language release notes shown at /whats-new. Newest first.
//
// This is the user-facing rewrite of RELEASE_NOTES (which is written for developers and stays the source of truth)
// — add an entry here whenever a release has something people would notice. Keep it a .js file: the Docker image's
// .dockerignore drops *.md, so a markdown file would not ship.
//
// `highlights`: short bullets for the top of each release.
// `notes`: optional fuller write-up, [{ title, text }] — plain text, no HTML.
module.exports = [
    {
        version: 'v0.2.0',
        highlights: [
            'Stars are now points, and points buy rewards. Tap your face to claim one',
            'Grown-ups are told when a reward is claimed, in the app and by email',
            'Made for phones first, and still fine on a desktop browser',
            'Admin: your own name, color and light or dark, plus email, sign-in with a directory, and houses'
        ],
        notes: [
            {
                title: 'Points and rewards',
                text: 'Chores earn 1, 2, 3, 5 or 10 points. Grown-ups set rewards with a price. Anyone can claim one they can afford: the points are taken and the grown-ups are told. When it has been handed over, a grown-up taps Given. Your old stars and prizes carry over as points and rewards.'
            },
            {
                title: 'Grown-ups',
                text: 'In People, tick Grown-up on whoever is one and add an email if they want to be emailed about claims.'
            },
            {
                title: 'Your own look',
                text: 'Administrators can set the name, tagline, color and light or dark for the whole site. Every house can pick its own color and light or dark in Settings.'
            }
        ]
    },
    {
        version: 'v0.1.0',
        highlights: [
            'Today shows everyone\'s chores. Tap one when it is done',
            'Chores can repeat on any days, happen once, or take turns between people',
            'Every chore earns stars. Spend them on prizes',
            'An optional grown-up PIN keeps kids from changing chores'
        ],
        notes: [
            {
                title: 'One sign-in for the whole house',
                text: 'Everyone shares the house sign-in. People are just names with a color, so kids never need a password. Open the app on any phone or tablet, sign in once, and it stays signed in.'
            },
            {
                title: 'Grown-up PIN',
                text: 'Set a PIN in Settings and adding or changing chores, people and prizes (and spending stars) asks for it first. Checking chores off never does. Forgot the PIN? The house password gets you in.'
            }
        ]
    }
];
