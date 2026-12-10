// Site-wide settings shared by the landing page and the app.

/**
 * Google Form "pre-filled link" for feedback, with APPVERSION typed into the
 * App version field when the link was made. The app swaps APPVERSION for the
 * running version and phone type. Empty hides every feedback link.
 */
export const FEEDBACK_FORM =
  'https://docs.google.com/forms/d/e/1FAIpQLScmKivjD26sPr1hcMpBu-wuD7T4lxoZynlHjNlIUfGCzp4XPw/viewform?usp=pp_url&entry.1448602578=APPVERSION';

/** Where the app lives. Saved games and installs belong to an address, so this must not change again. */
export const HOME = 'https://basketball-scoresheet.sngetich.com';

/**
 * Earlier production addresses. Visitors there are sent to HOME, bringing their
 * games with them. Exact names only: pull-request previews are subdomains.
 */
export const OLD_HOSTS = ['basketball-scoresheet.pages.dev'];

/** Explainer video, relative to the site root. */
export const VIDEO = 'media/how-it-works.mp4';

/** Fill in a feedback link for this release, or null when none is set up. */
export function feedbackUrl(version) {
  if (!FEEDBACK_FORM) return null;
  const ua = globalThis.navigator?.userAgent ?? '';
  const phone = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'Other';
  return FEEDBACK_FORM.replace('APPVERSION', encodeURIComponent(`${version} (${phone})`));
}
