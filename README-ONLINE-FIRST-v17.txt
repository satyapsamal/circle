CIRCLE AI ONLINE-FIRST DEPLOYMENT (v17)
======================================

PURPOSE
-------
This release removes the cache-heavy application refresh that made startup
wait for many files to download. Circle AI now requires a live server check and
a matching build ID before unlocking. The app itself is never stored in Service
Worker Cache Storage.

UPLOAD
------
Upload the contents of this ZIP to the ROOT of the existing GitHub repository
and replace files with matching names. Commit all package files together in one
commit so the page and validation version change at the same time. Keep the
existing repository resources that are not listed below.

Files included in this package:
- index.html
- sw.js
- offline.html (new minimal offline-only fallback)
- circle-gate.js
- circle-returning-startup.js
- circle-styles.css
- circle-app.js
- manifest.json
- validation.json
- fonts/Montserrat-VariableFont_wght.woff2
- fonts/PlayfairDisplay-VariableFont_wght.ttf
- fonts/OFL-Montserrat.txt
- fonts/OFL-PlayfairDisplay.txt

IMPORTANT EXISTING FILES
------------------------
- Keep the current root-level circle.png. The Service Worker fetches and stores
  this branding image as part of its small offline shell.
- Keep circle-promo.png, your five Practice Handbook files, README.md and any
  other unrelated repository files. They are not replaced by this package.
- Do not delete the fonts/ directory. The ZIP contains the complete required
  fonts/ directory structure.

WHAT CHANGED
------------
1. The Service Worker no longer precaches index.html, JavaScript, CSS, PDFs,
   external GitHub files, API data or YouTube resources.
2. It uses network-first navigation. If the network is unavailable, it serves
   only offline.html. It never serves a cached copy of the Circle AI app.
3. Cache Storage is restricted to offline.html, circle.png and the two local
   fonts. The offline page is the only install-time download. Logo and fonts are
   warmed after unlock, without holding up startup, reusing browser HTTP-cache
   copies where available.
4. The gate verifies validation.json with a unique no-store request and checks
   that its build_id matches the page before unlocking.
5. The two JavaScript files changed in this release use a v17 query string.
   Unchanged files keep their prior URLs to avoid unnecessary downloads. The
   live version check verifies the current page and Service Worker policy,
   navigation is revalidated, and application files are not intercepted by
   the Service Worker.
6. Local fonts load with font-display: swap and no longer hold the app behind
   the loading screen. System fallback fonts display until local fonts arrive.
7. The connectivity heartbeat remains at 8 seconds. Feature checks accept a
   recent verification for up to 12 seconds. A timed-out check remains in the
   preparing state; it is not immediately labelled offline.
8. Returning users now see the branded startup screen for at least 1.5 seconds
   AFTER the Ask interface has been prepared and selected. It then fades away
   using the existing 280 ms CSS transition. This makes the transition
   consistent even when network checks and local startup finish very quickly.
9. The Service Worker version is advanced to v17. It retains the same minimal
   cache allowlist and removes the previous v16 cache during activation.

USER-VISIBLE MESSAGES
---------------------
Offline: You’ll need an internet connection to continue.
Preparing: We’re getting Circle AI ready. Please wait a moment.

FUTURE RELEASE RULE
------------------
For every future release, update all of these together:
- The build ID in index.html and validation.json.
- The Service Worker cache/version name in sw.js.
- The asset query version only for application files whose contents changed.
  Do not bump unchanged file URLs, since that forces avoidable downloads.
- The corresponding Service Worker version expected in circle-gate.js.
- The font URLs only when the font binaries themselves change.

VALIDATION
----------
The regular browser HTTP cache may still reuse unchanged files. This is separate
from Service Worker Cache Storage: the app no longer waits for a bulk cache
refresh, and changed app files receive new URLs so an old copy cannot be reused.

The deployment package is checked for JavaScript syntax, CSS parsing, HTML
resource references, build/version consistency, cache allowlist restrictions,
Service Worker policy simulations, returning-user splash timing, and ZIP
integrity. A live GitHub Pages or mobile-browser test is not performed from
this environment. After upload, verify that a returning user sees the logo
screen for about 1.5 seconds after the Ask interface is prepared, followed by
the existing fade-out. Also test online, offline, and after a later release.
