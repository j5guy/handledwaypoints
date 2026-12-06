// The one place the session secret is read. It signs sessions and CSRF tokens, so there is deliberately NO fallback:
// a built-in default would be the same on every install and let anyone forge a sign-in.
// Docker sets it on first boot (docker-entrypoint.sh); otherwise set sessionSecret yourself.
const MIN_LENGTH = 32;
const PLACEHOLDERS = new Set(['change-me', 'changeme', 'dev-insecure-secret-change-me']);

function get() {
    const secret = String(process.env.sessionSecret || '').trim();
    if (!secret || PLACEHOLDERS.has(secret.toLowerCase())) {
        throw new Error('sessionSecret is not set. Set it to a long random string (for example: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))") and keep it the same between restarts. The Docker image generates one for you on first boot.');
    }
    if (secret.length < MIN_LENGTH) {
        throw new Error(`sessionSecret is too short (${secret.length} characters). Use at least ${MIN_LENGTH}; 64 random bytes as hex is ideal.`);
    }
    return secret;
}

module.exports = { get };
