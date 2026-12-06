const js = require('@eslint/js');
const globals = require('globals');

// Catches real mistakes (undefined names, unreachable code, duplicate keys...) rather than style.
module.exports = [
    { ignores: ['node_modules/**', 'public/css/**', 'public/js/**', 'dist/**'] },
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
        linterOptions: { reportUnusedDisableDirectives: 'off' },
        rules: {
            'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
            'no-empty': ['error', { allowEmptyCatch: true }],
            // safeNext strips control characters on purpose.
            'no-control-regex': 'off',
            'preserve-caught-error': 'off'
        }
    }
];
