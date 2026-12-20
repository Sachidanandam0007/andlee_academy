# Go live: GitHub + Cloudflare Pages + your domain

About 30 minutes, once. You need: a GitHub account, and a Cloudflare account (free plan is enough) with your domain added to it.

## 1. Put the code on GitHub
1. github.com ▸ **New repository** ▸ name it `anndlee-site` ▸ **Private** ▸ Create.
2. Upload the contents of this folder (not `node_modules` or `dist`). With Git:
   ```bash
   git init && git add . && git commit -m "Anndlee website"
   git branch -M main
   git remote add origin https://github.com/<you>/anndlee-site.git
   git push -u origin main
   ```
3. The **Actions** tab runs `Check website` on every push. A green tick means the build and all checks passed.

## 2. Create the Cloudflare Pages project
1. Cloudflare dashboard ▸ **Workers & Pages** ▸ **Create** ▸ **Pages** ▸ **Connect to Git** ▸ pick `anndlee-site`.
2. Build settings:
   - Framework preset: **None**
   - Build command: `npm run check`
   - Build output directory: `dist`
3. **Environment variables** (Production *and* Preview):
   - `NODE_VERSION` = `22`
   - `CMS_REPO` = `yourname/anndlee-website` (the GitHub repository)
4. **Save and Deploy.** You get `https://anndlee-site.pages.dev`. The `.pages.dev` address tells Google not to index it (`X-Robots-Tag: noindex`), so only your domain shows in search.

If the build fails, open the build log: `tools/verify.py` prints exactly what is wrong.

## 3. Connect your domain
1. Pages project ▸ **Custom domains** ▸ **Set up a domain** ▸ enter `yourdomain.in`, then add `www.yourdomain.in` too.
2. Cloudflare creates the DNS records and the SSL certificate automatically (a few minutes).
3. Redirect www to the main domain: **Rules ▸ Redirect Rules ▸ Create rule ▸ "Redirect from WWW to root"** template ▸ Deploy.
4. In **/admin ▸ Academy details**, set **Website address** to `https://yourdomain.in` (no slash at the end) and save. Before the editor is set up, edit `site_url` in `content/settings.json` on GitHub instead.
   Canonical, Open Graph, sitemap, robots.txt, llms.txt and structured data all follow this one value.

## 4. Turn on the website editor (/admin)
The editor at `https://yourdomain.in/admin` lets the owner change text, photos and videos. Saving commits the change to GitHub, and Cloudflare publishes it in about 1–2 minutes.

**a) Give the owner a GitHub account.** The owner signs up at github.com (free), turns on **2-factor authentication** (Settings ▸ Password and authentication), and you add them to the repository: repo ▸ **Settings ▸ Collaborators ▸ Add people** (role: Write).

**b) Create a GitHub OAuth App** (this is the "Sign in with GitHub" button):
github.com ▸ your avatar ▸ **Settings ▸ Developer settings ▸ OAuth Apps ▸ New OAuth App**
- Application name: `Anndlee Website Editor`
- Homepage URL: `https://yourdomain.in`
- Authorization callback URL: `https://yourdomain.in/api/callback`
- Register ▸ copy the **Client ID** ▸ **Generate a new client secret** ▸ copy it.

**c) Add these in Cloudflare** ▸ Pages project ▸ **Settings ▸ Variables and Secrets** (Production):
| Name | Value | Type |
|---|---|---|
| `CMS_REPO` | `yourname/anndlee-website` | Text |
| `GITHUB_CLIENT_ID` | the Client ID | Text |
| `GITHUB_CLIENT_SECRET` | the client secret | **Secret** |
| `ALLOWED_GITHUB_USERS` | GitHub usernames allowed to edit, comma separated, e.g. `anndleeacademy,sachin` | Text |

Then **Deployments ▸ Retry deployment** so the new values are used.

**d) Test it:** open `https://yourdomain.in/admin` ▸ **Sign In with GitHub** ▸ open **FAQ** ▸ change an answer ▸ **Save**. Refresh the website after about 2 minutes.

Who can edit? Only people who are BOTH in `ALLOWED_GITHUB_USERS` AND collaborators on the repository. To remove someone, delete them from both.
The editor only works on your own domain (not the `.pages.dev` address), because GitHub sends the login back to the callback URL above.

## 5. Cloudflare security settings (free plan, 10 minutes)
| Where | Setting |
|---|---|
| SSL/TLS ▸ Overview | **Full (strict)** |
| SSL/TLS ▸ Edge Certificates | **Always Use HTTPS: On**, Minimum TLS: **1.2**, Automatic HTTPS Rewrites: On |
| Security ▸ Bots | **Bot Fight Mode: On** |
| Security ▸ WAF ▸ Rate limiting rules | One rule: if requests from the same IP exceed **300 per 10 seconds** ▸ Block for 10 s. A normal page load is about 40 requests, so real visitors are never affected. |
| Security ▸ WAF ▸ Custom rules (optional, stronger) | Block `/admin` and `/api` for countries other than India: *URI Path starts with /admin or /api* AND *Country not equal India* ▸ Block |
| Security ▸ Settings | Security level: Medium. Browser Integrity Check: On |
| DNS ▸ Settings | **DNSSEC: Enable** (then add the DS record at your domain registrar if it isn't Cloudflare) |
| Speed ▸ Optimization | Brotli: On, Early Hints: On, HTTP/3: On |

Do **not** turn on "Rocket Loader": it rewrites scripts and would break the strict Content-Security-Policy.

## 6. Tell Google and Bing
1. Google Search Console ▸ add a **Domain** property ▸ verify with Cloudflare (one click) ▸ **Sitemaps** ▸ submit `https://yourdomain.in/sitemap.xml` ▸ **URL inspection** ▸ Request indexing for the home page.
2. Bing Webmaster Tools ▸ import from Search Console.
3. Update the website link on the Google Business Profile, Instagram and YouTube to the new domain.

## How it handles 10,000+ visitors
The site is static files on Cloudflare's global network (300+ cities). Every visitor is served from the nearest Cloudflare data centre,
and Cloudflare spreads the load across its servers automatically, so that is the load balancer. There is no server or database of
ours that can be overloaded, and no visitor login. Cloudflare Pages does not charge for bandwidth or requests on static files. Each save in the editor is one build; the free plan includes 500 builds a month. The editor and its login only run when the owner edits; visitors never touch them. To prove it on your own preview URL, run `loadtest/k6-10k.js`.

## Roll back a bad change
Cloudflare ▸ Pages project ▸ **Deployments** ▸ pick the last good one ▸ **⋯ ▸ Rollback to this deployment**. Instant.
