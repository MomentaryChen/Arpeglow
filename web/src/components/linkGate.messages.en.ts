import type { Catalog } from '@arpeglow/midi-core/i18n';
import type zh from './linkGate.messages.zh-TW';

const en: Catalog<typeof zh> = {
  title: 'You are leaving this site',
  fromDescription: 'Link from the video description',
  checking: 'Checking the link…',
  expanded: (b, host) => ['The short link ', b(host), ' actually goes to:'],
  unknownHost: '(unrecognised address)',
  blocked: 'This site has blocked this link, so you cannot open it.',
  ok: 'The basic checks found nothing unusual',
  offline: 'the server cannot be reached',
  checkFailed: (reason) => `The safety check could not be completed (${reason.replace(/\.$/, '')}). Decide for yourself whether to go on.`,
  limits: 'Only basic checks are made here (address format, where short links lead, this site’s blocklist). They cannot guarantee that a site or file is safe; scan downloads with antivirus software first.',
  cancel: 'Cancel',
  go: 'Continue',
  goAnyway: 'Continue anyway',
  report: 'Report this link',

  warnings: {
    invalid: 'The address is not valid',
    scheme: 'Not an ordinary web link (http / https)',
    userinfo: (p) => `The address contains what looks like a user name and password. It really goes to “${p.host}”; disguised links often do this`,
    'ip-host': 'The address uses an IP address instead of a domain name',
    'private-address': 'The address points to an internal or reserved network address',
    'private-name': 'The address points to an internal network name',
    punycode: 'The domain contains international characters (xn--), which can be used to imitate another site with look-alike letters',
    executable: (p) => `The link points to a program (${p.file}). A MIDI file should end in .mid or .midi; do not open programs`,
    port: (p) => `The address uses a non-standard port (${p.port})`,
    http: 'The connection is not encrypted (http), so what you receive could be tampered with',
    trusted: 'This site states a free-licence / public-domain policy',
    'known-host': 'A common MIDI or file-sharing site (judge the file itself with care)',
    'expand-blocked-address': 'The short link points to an internal or reserved network address and was refused',
    'expand-dns': 'The short-link service cannot be reached (DNS lookup failed)',
    'expand-timeout': 'The short-link service took too long to answer, so the real destination is unknown',
    'expand-too-many-redirects': 'Too many redirects, so the real destination is unknown',
    'expand-no-redirect': 'The short link does not redirect directly (there may be a page in between), so the real destination is unknown',
    'expand-not-found': 'The short link no longer works',
    'expand-http-error': 'The short-link service returned an error, so the real destination is unknown',
    'expand-network': 'The short-link service cannot be reached, so the real destination is unknown',
    'expand-invalid-redirect': 'The short link leads to an address that is not valid',
  },
};
export default en;
