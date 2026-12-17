# OAuth setup: Google (and Microsoft later)

This is the owner's manual checklist for the provider consoles, from
[account-sync-design.md §3](account-sync-design.md#3-prerequisites-and-open-questions). The code
side is in the design document. Development and tests do not need any of this: they use the stub
provider (`AUTH_STUB=1`, §5.8).

Public origin (decided in Q1): **`https://free-vm.tail0aa9e3.ts.net`** (Tailscale Funnel).

| Value | Google | Microsoft (wave 2, G7) |
|---|---|---|
| Redirect URI | `https://free-vm.tail0aa9e3.ts.net/api/auth/google/callback` | `https://free-vm.tail0aa9e3.ts.net/api/auth/microsoft/callback` |
| Scopes | `openid` only | `openid` only |
| Home page | `https://free-vm.tail0aa9e3.ts.net/` | same |
| Privacy policy | `https://free-vm.tail0aa9e3.ts.net/privacy` | same |
| Terms of service | `https://free-vm.tail0aa9e3.ts.net/terms` | same |
| Authorized domain | `tail0aa9e3.ts.net` (see the [open check](#open-check-does-google-accept-the-tsnet-host)) | – |

The redirect URI is always `{PUBLIC_ORIGIN}/api/auth/{provider}/callback`. If `PUBLIC_ORIGIN`
ever changes, every redirect URI here changes with it.

**Order:** do the Google console steps any time (the client can stay unused). Set the production
env variables only at the end of the
[launch checklist](account-sync-design.md#launch-checklist): after waves 0–2 are merged, backups are
installed and a restore drill is done ([runbooks/backup.md](runbooks/backup.md),
[runbooks/restore.md](runbooks/restore.md)), and the privacy policy and terms describe sign-in and
sync (G4).

## Open check: does Google accept the `ts.net` host?

> **Status: OPEN.** Nobody has tried it in the console yet. Fill in the [result table](#result) when
> done. If Google refuses, sign-in stays off and Q1 is reopened.

### What is known

- **`ts.net` is on the Public Suffix List**, in the private-domains section, together with
  `*.c.ts.net`
  ([public_suffix_list.dat](https://github.com/publicsuffix/list/blob/main/public_suffix_list.dat),
  checked 2026-12-16):

  ```
  // Tailscale Inc. : https://www.tailscale.com
  // Submitted by David Anderson <infra+public-suffix-list@tailscale.com>
  ts.net
  *.c.ts.net
  ```

  So the **registrable ("top private") domain of our host is `tail0aa9e3.ts.net`**, not `ts.net`.
  Each tailnet is treated like its own registered domain: other tailnets cannot set cookies for us,
  and we cannot claim `ts.net`.

- Google checks three separate things. They can fail independently:

  | Gate | Google's rule | Expected for us |
  |---|---|---|
  | 1. Redirect URI | HTTPS, not a raw IP, the host's top-level domain is on the Public Suffix List, no fragment, no wildcards ([redirect URI validation rules](https://developers.google.com/identity/protocols/oauth2/web-server)) | **Should pass.** `https://free-vm.tail0aa9e3.ts.net/api/auth/google/callback` meets every rule |
  | 2. Authorized domain | Must list the top private domains of the home page, privacy policy, terms and redirect URIs ([brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)); "you can use any Top Private Domain as an Authorized Domain" ([Manage OAuth App Branding](https://support.google.com/cloud/answer/15549049)) | **Unknown.** `tail0aa9e3.ts.net` is a top private domain by the PSL, so it should be allowed. `ts.net` itself would be refused. Developers have reported "Domain not found" for a shared-hosting subdomain (GitHub Pages) with no official answer ([forum thread](https://discuss.google.dev/t/google-oauth-domain-not-found-for-verified-github-pages-domain/404025)) |
  | 3. Ownership (Search Console) | Needed only for **brand verification**: proving you own the top private domain in [Google Search Console](https://search.google.com/search-console) | **Probably impossible.** A *Domain* property needs a DNS TXT record on `tail0aa9e3.ts.net`, and Tailscale controls that DNS. A *URL-prefix* property for `https://free-vm.tail0aa9e3.ts.net/` can be verified with an HTML file or meta tag, but brand verification asks for the parent registrable domain (`tail0aa9e3.ts.net`), which we cannot serve |

- **Brand verification is optional for us.** With only `openid` (a non-sensitive scope), no
  sensitive-scope review applies, and the 100-user cap of
  [unverified apps](https://support.google.com/cloud/answer/7454865) applies to apps that request
  sensitive or restricted scopes. Brand verification is needed only to **show the app name and
  logo** on the consent screen: "The app name will be displayed on the OAuth consent screen only if
  your app has been verified" ([Manage OAuth App Branding](https://support.google.com/cloud/answer/15549049)).
  Without it, users see the domain instead of 「Arpeglow」. That is acceptable for v1.

### What to try, in order

1. In Branding, add the authorized domain **`tail0aa9e3.ts.net`**. Do not upload a logo (a logo
   starts brand verification).
2. Create the Web client with the redirect URI (step 4 below). Save.
3. Test the redirect without any code. Leave the app in **Testing**, add your own Google account as
   a test user, and open this URL in a browser (fill in the client ID):

   ```
   https://accounts.google.com/o/oauth2/v2/auth?client_id=<GOOGLE_CLIENT_ID>&redirect_uri=https%3A%2F%2Ffree-vm.tail0aa9e3.ts.net%2Fapi%2Fauth%2Fgoogle%2Fcallback&response_type=code&scope=openid&state=test
   ```

   Sign in. If the browser lands on `https://free-vm.tail0aa9e3.ts.net/api/auth/google/callback?…code=…`,
   Google accepted the host (the page itself may show an error or the home page until G1 is
   deployed; only the URL matters). `redirect_uri_mismatch` or another Google error page means it
   did not.
4. Publish to **In production** (step 6) to see whether publishing is accepted. Do not submit for
   verification.
5. A real end-to-end sign-in needs G1's Google provider deployed with `PUBLIC_ORIGIN` set, so it
   waits for the launch checklist.

If something is refused:

| Refused at | Do this |
|---|---|
| Authorized domain `tail0aa9e3.ts.net` ("invalid" or "domain not found") | Try saving the client's redirect URI anyway: the authorized-domain list mainly matters for publishing and verification. If publishing then fails because of it, go to the next row |
| Publishing | Stay in **Testing** with the owner and up to 100 listed test users. Sign-in works for them only. This is fine for a private beta, **not** for the public launch |
| Redirect URI | Not expected (gate 1 is a plain rule check). Record the exact error |
| Anything that blocks a public launch | Sign-in stays off (`PUBLIC_ORIGIN` unset) and **Q1 is reopened**: an own domain (for example behind Cloudflare, which reaches the IPv6-only VM) gives a normal registrable domain that can be verified by DNS. Moving the origin means browser-stored data stays on the old origin, which is why Q1 chose to stay |

### Result

| Date | Authorized domain saved | Client + redirect URI saved | Authorize-URL test (step 3) | Publishing accepted | End-to-end sign-in (after G1) | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |

Update [design §3 Q1](account-sync-design.md#3-prerequisites-and-open-questions) with the outcome.

## Google: step by step

Console: <https://console.cloud.google.com/auth/overview> (Google Auth Platform). Use the
project `dogwood-dryad-198618`, or a separate project if you prefer to keep the VM project apart.
Menu names below match the Google Auth Platform pages (Branding, Audience, Data Access, Clients);
older consoles call the first three "OAuth consent screen".

1. **Get started** (first time only)
   - App name: **`Arpeglow`**
   - User support email: your address (shown to users who ask for help)
   - Audience: **External**
   - Contact information: your address (Google's notices about the project)
   - Accept the user data policy and create.

2. **Branding**
   - App name `Arpeglow`, support email as above.
   - App logo: **leave empty** (see the open check).
   - Application home page: `https://free-vm.tail0aa9e3.ts.net/`
   - Application privacy policy link: `https://free-vm.tail0aa9e3.ts.net/privacy`
   - Application terms of service link: `https://free-vm.tail0aa9e3.ts.net/terms`
   - Authorized domains: **`tail0aa9e3.ts.net`**
   - Developer contact: your address. Save.

   The privacy policy must be on the same domain as the home page and describe what the app does
   with Google user data. With `openid` only, that is: the account identifier `sub` and nothing else
   (G4's policy text).

3. **Data Access**
   - Add or remove scopes: select **`openid`** only. Do not add `email` or `profile`
     (design §2: no e-mail, no name).
   - The page should list no sensitive or restricted scopes.

4. **Clients** → Create client
   - Application type: **Web application**
   - Name: `Arpeglow web`
   - Authorized JavaScript origins: none (the browser never talks to Google directly; the server
     does the code exchange)
   - Authorized redirect URIs: **`https://free-vm.tail0aa9e3.ts.net/api/auth/google/callback`**
     (exact match: no trailing slash, no query)
   - Create.

5. **Copy the client ID and secret immediately.** The secret is shown **only once**, at creation
   ([Manage OAuth Clients](https://support.google.com/cloud/answer/15549257)). Store it in your
   password manager, then in `infra/.env` on the VM. If it is lost, add a new secret on the client
   (secret rotation) and remove the old one.

6. **Audience**
   - Until launch: publishing status **Testing**, with your own account under Test users.
   - At launch: **Publish app** → In production. Do not start verification (no logo, `openid`
     only).

7. Optional, for local work against real Google: a second client of type Web application with
   redirect URI `http://localhost:8787/api/auth/google/callback` (Google allows `http` for
   localhost). Day-to-day development uses the stub provider instead.

### Keep the client alive

Google deletes OAuth clients that have had no token exchange and no configuration change for about
six months ([best practices](https://developers.google.com/identity/protocols/oauth2/resources/best-practices),
[OAuth 2.0 policies](https://developers.google.com/identity/protocols/oauth2/policies)). Deleted
clients can be restored for 30 days. If the client is created long before launch, make a test
sign-in (or a small edit) at least every few months, or create it close to launch.

## Microsoft Entra (wave 2, G7)

Not needed for the first launch. Steps 1–5 follow Microsoft's docs
([register an app](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app),
[credentials](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials),
checked 2026-12-16). Step 6 is **not checked** against current docs or the portal: G7 had no
Entra tenant, so check it while registering. The endpoints the code uses (`common/oauth2/v2.0/authorize`
and `/token`) were checked against the `common/v2.0` discovery document on 2026-12-16. Portal: <https://entra.microsoft.com> → Applications → App
registrations → **New registration**.

1. Name: `Arpeglow`.
2. Supported account types: **Accounts in any organizational directory and personal Microsoft
   accounts** (the `common` endpoint, design §5.4).
3. Redirect URI: platform **Web**,
   `https://free-vm.tail0aa9e3.ts.net/api/auth/microsoft/callback`. Register.
4. Overview: copy **Application (client) ID** → `MICROSOFT_CLIENT_ID`.
5. Certificates & secrets → Client secrets → **New client secret**. The lifetime is limited to
   24 months, and Microsoft recommends less than 12. Copy the **Value** (not the Secret ID)
   immediately: it is "never displayed again". → `MICROSOFT_CLIENT_SECRET`. Microsoft recommends a
   certificate over a secret in production; the design (§5.4, `MICROSOFT_CLIENT_SECRET`) uses a
   secret for now, so G7 can revisit this.
6. API permissions: the app needs only `openid`. New registrations come with Microsoft Graph
   `User.Read`; remove it, since no Graph call is made (design §5.4).
7. Branding & properties: home page, terms and privacy URLs as in the table at the top.
8. Publisher verification (needs a Microsoft partner account) is out of scope. Microsoft's consent
   block for unverified multitenant apps applies to apps that "request permissions that extend
   beyond the basic sign-in and read user profile"
   ([publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)),
   so `openid` only should not be affected. A tenant admin can still restrict user consent in their
   own organization.

### Secret expiry reminder

- **Microsoft client secrets expire.** Write the expiry date in the table below and put a calendar
  reminder **one month before**. To rotate: add a new secret, put it in `infra/.env`, restart the
  app, check a sign-in, then delete the old secret.
- Google client secrets do not expire, but see [Keep the client alive](#keep-the-client-alive).

| Provider | Client ID (last 6 chars) | Secret created | Secret expires | Reminder set |
|---|---|---|---|---|
| Google | | | does not expire | – |
| Microsoft | | | | |

## Environment variables

Set these in `infra/.env` on the VM (see `infra/.env.example` and
[design §9](account-sync-design.md#9-feature-flag-and-configuration)), then recreate the app
container: `sudo docker compose -f docker-compose.vm.yml --env-file .env up -d app`.

| Variable | Value | Notes |
|---|---|---|
| `PUBLIC_ORIGIN` | `https://free-vm.tail0aa9e3.ts.net` | No trailing slash, no path. Unset = sign-in off. **Set it last** |
| `GOOGLE_CLIENT_ID` | from step 5 | Both Google variables are needed to enable Google |
| `GOOGLE_CLIENT_SECRET` | from step 5 | Secret: never commit it |
| `MICROSOFT_CLIENT_ID` | Application (client) ID | Wave 2 |
| `MICROSOFT_CLIENT_SECRET` | secret **Value** | Wave 2; expires |
| `COOKIE_SECURE` | `true` (default) | The site is HTTPS through Funnel |
| `TRUST_PROXY` | `1` | Already needed for the admin console behind Funnel |
| `SYNC_ACCOUNT_QUOTA_MB`, `SYNC_TOTAL_QUOTA_MB` | defaults 50 and 500 | 500 is sized for the free backup tier ([backup.md](runbooks/backup.md)) |
| `ACCOUNT_ALLOWED_ORIGINS` | empty | Development only |
| `AUTH_STUB` | not set | The server refuses to start with it in production |

Check after restarting:

```bash
curl -s https://free-vm.tail0aa9e3.ts.net/api/config   # "account": { "providers": ["google"] }
```

Then sign in once from a browser and look at the account page.
