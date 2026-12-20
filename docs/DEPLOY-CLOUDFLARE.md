# Go live on Cloudflare (free plan, no Git needed)

## Whose account? Everything belongs to the academy owner
Create every account below **signed in with the owner's Google account (the academy Gmail)**, not the developer's.
The academy then owns the website, the domain, the content and the logins. The developer is only *invited* to help,
and can be removed at any time.

| Account | Create it as | Then invite the developer as |
|---|---|---|
| Domain name (e.g. at Cloudflare Registrar, GoDaddy, Hostinger) | Owner's Gmail | Not needed (move the domain to Cloudflare in step 0) |
| **Cloudflare** (hosting, database, storage, Zero Trust) | Sign up at dash.cloudflare.com with the owner's Gmail; turn on 2-factor | Cloudflare ▸ Manage Account ▸ **Members ▸ Invite** ▸ developer's email ▸ role **Administrator** |
| **Google Cloud** (only for the "Sign in with Google" button, step 5) | console.cloud.google.com signed in as the owner's Gmail | Optional: IAM ▸ Grant access ▸ developer ▸ Editor |
| Code backup (private GitHub / GitLab, or Google Drive) | Owner's Gmail | Invite the developer as a collaborator |
| Google Search Console, Business Profile | Owner's Gmail | Add the developer as a user |

Who can open the Owner Studio is a separate list (`OWNER_EMAILS` + the Access policy). It currently has the academy Gmail
and the developer's Gmail; remove the developer's address there when the work is handed over.

The developer runs `npx wrangler login` and picks **the owner's Cloudflare account** (visible after accepting the invite).

## 0. Domain on Cloudflare
In the owner's Cloudflare account: **Add a site** ▸ the academy domain ▸ Free plan ▸ change the domain's nameservers at the
registrar to the two Cloudflare gives you (the registrar's DNS page). It usually becomes active within an hour.

About 45 minutes, once, on a computer with Node.js 20+ and Python 3.

Everything below is on Cloudflare's **free** plan:
| Part | What it does | Free allowance |
|---|---|---|
| Pages | The website and the Owner Studio | Unlimited visitors and bandwidth for the site's files |
| Pages Functions | The Owner Studio's server (login, save, publish, upload) | 100,000 requests a day (only the owner uses it) |
| D1 database | Owner password (hashed), sessions, drafts, version history, activity log | 5 GB |
| R2 storage | Photos, videos and the published content file | 10 GB, no download fees |
| Zero Trust (Access) | The Google sign-in gate in front of /admin | Up to 50 people |

## 1. Install and sign in (on your computer)
```bash
cd anndlee-website            # the unzipped folder
npm install
npx wrangler login            # opens the browser: choose the OWNER's Cloudflare account and allow access
```

## 2. Create the database and the media storage
```bash
npx wrangler d1 create anndlee-cms        # copy the "database_id" it prints into wrangler.toml
npx wrangler r2 bucket create anndlee-media
```
Then give the media storage its own web address:
Cloudflare ▸ **R2** ▸ `anndlee-media` ▸ **Settings ▸ Custom Domains ▸ Connect Domain** ▸ `media.yourdomain.in` ▸ Connect.
(Do **not** turn on the "r2.dev" public URL.)

## 3. Fill in wrangler.toml
Open `wrangler.toml` and set:
- `SITE_URL` = `https://yourdomain.in`
- `MEDIA_URL` = `https://media.yourdomain.in`
- `database_id` = the id from step 2
- `OWNER_EMAILS` = already set to the two Gmail addresses you gave. Add more separated by commas.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`: from step 5.

## 4. Create the Pages project and deploy once
```bash
npx wrangler pages project create anndlee-website --production-branch main
```
Cloudflare ▸ **Workers & Pages** ▸ `anndlee-website` ▸ **Custom domains ▸ Set up a domain** ▸ `yourdomain.in` (and `www.yourdomain.in`).
Then redirect www to the main domain: **Rules ▸ Redirect Rules ▸ Create rule ▸ template "Redirect from WWW to root"**.

## 5. Put the Google sign-in gate in front of /admin (Cloudflare Access)
1. Cloudflare ▸ **Zero Trust** (first time: choose a team name, e.g. `anndlee`, and the **Free** plan; no card is charged).
2. **Settings ▸ Authentication ▸ Login methods ▸ Add new ▸ Google.** Follow the on-screen guide: it walks you through creating a
   Google OAuth client at console.cloud.google.com **while signed in as the owner's Gmail** (about 10 minutes). Also keep **One-time PIN** on as a backup (a code by email).
3. **Access ▸ Applications ▸ Add an application ▸ Self-hosted.**
   - Name: `Anndlee Owner Studio` · Session duration: `24 hours`
   - Application domain: `yourdomain.in`, path `admin` **and** add a second line: `yourdomain.in`, path `admin/*`
   - Identity providers: Google (and One-time PIN)
   - Policy: name `Owners`, Action **Allow**, Include ▸ **Emails** ▸ the same Gmail addresses as `OWNER_EMAILS`
4. Open the application ▸ **Overview** ▸ copy the **Application Audience (AUD) Tag** ▸ paste into `ACCESS_AUD` in wrangler.toml.
   Your team domain (e.g. `anndlee.cloudflareaccess.com`) goes into `ACCESS_TEAM_DOMAIN`.

## 6. Deploy
```bash
npm run deploy
```
It refuses to deploy while anything in wrangler.toml is still a placeholder, then builds, runs every check, sets up the database,
creates the first live content file and uploads. Run the same command again whenever the code changes.

## 7. First owner sign-in
1. Open `https://yourdomain.in/admin` (or press **Ctrl + Alt + O + P** on the website; on a phone, hold the footer logo for 3 seconds).
2. Sign in with Google using an allowed Gmail.
3. **First time only:** choose the owner password (username is `admin`). Then press **Publish** once.

## 8. Cloudflare security settings (10 minutes)
| Where | Setting |
|---|---|
| SSL/TLS ▸ Overview | **Full (strict)** |
| SSL/TLS ▸ Edge Certificates | **Always Use HTTPS: On**, Minimum TLS **1.2**, Automatic HTTPS Rewrites: On |
| Security ▸ Bots | **Bot Fight Mode: On** |
| Security ▸ WAF ▸ Rate limiting rules (1 free) | URI Path starts with `/admin` AND more than **60 requests in 10 seconds** from one IP ▸ Block 10 s |
| Security ▸ WAF ▸ Custom rules (optional) | URI Path starts with `/admin` AND Country is not India ▸ Block (add exceptions if an owner travels) |
| DNS ▸ Settings | **DNSSEC: Enable** |
| Speed ▸ Optimization | Brotli, Early Hints, HTTP/3: On. **Rocket Loader: Off** (it would break the strict security policy) |

## 9. Tell Google
Google Search Console ▸ add a **Domain** property ▸ verify with Cloudflare ▸ submit `https://yourdomain.in/sitemap.xml` ▸ request indexing of the home page.
Update the website link on the Google Business Profile, Instagram and YouTube.

## How it holds up with thousands of visitors at once
Every public page is a static file served from Cloudflare's network in 300+ cities, so Cloudflare itself is the load balancer.
`_routes.json` sends **only** `/admin/*` to server code, so 10,000 visitors cost nothing extra and can't touch the database.
Photos, videos and the published content come from R2 through Cloudflare's cache. No server or database of ours sits in the
visitor's path. To measure it on your own preview address: `k6 run -e BASE=https://<preview>.anndlee-website.pages.dev loadtest/k6-10k.js`.

## When something goes wrong
| Problem | Fix |
|---|---|
| /admin says "Owner only … not set up yet" | `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` or `OWNER_EMAILS` is missing; fix wrangler.toml and `npm run deploy` |
| /admin says an email "is not allowed" | Add the Gmail to `OWNER_EMAILS` **and** the Access policy, then deploy |
| Owner forgot the password | `npx wrangler d1 execute anndlee-cms --remote --command "DELETE FROM admin_users"`, then open /admin: it asks for a new password (only allowed Gmails can reach that screen) |
| Published but the site didn't change | Wait 1 minute (cache), then refresh. Check /admin ▸ More ▸ Activity log |
| A photo or video won't upload | Photos up to 15 MB (JPG/PNG/WebP), videos up to 95 MB (MP4). iPhone: Settings ▸ Camera ▸ Formats ▸ Most Compatible |
| Bad change went live | /admin ▸ More ▸ Version history ▸ Restore ▸ Publish |
| Bad code deploy | Cloudflare ▸ Workers & Pages ▸ anndlee-website ▸ Deployments ▸ previous one ▸ **Rollback** |
| Someone you removed still signed in | Zero Trust ▸ My Team ▸ Users ▸ revoke; and change the owner password in /admin |
