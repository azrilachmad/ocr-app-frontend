/**
 * Shared cookie configuration for authentication tokens.
 * Used by authController and adminController (impersonation).
 */

// Cookie domain for cross-subdomain sharing (e.g., '.synchro.co.id' for *.synchro.co.id)
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || undefined;

// Isolated cookie names for internal deployment so sessions don't collide with client instance on *.synchro.co.id
const COOKIE_NAME = process.env.COOKIE_NAME || 'synchro_internal_token';
const ADMIN_COOKIE_NAME = process.env.ADMIN_COOKIE_NAME || 'synchro_internal_admin_token';

const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(COOKIE_DOMAIN && { domain: COOKIE_DOMAIN }),
    maxAge: 24 * 60 * 60 * 1000 // 24 hours in milliseconds
};

/**
 * Get clear-cookie options (subset of COOKIE_OPTIONS without maxAge)
 */
const getClearCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(COOKIE_DOMAIN && { domain: COOKIE_DOMAIN })
});

module.exports = { COOKIE_OPTIONS, COOKIE_DOMAIN, COOKIE_NAME, ADMIN_COOKIE_NAME, getClearCookieOptions };
