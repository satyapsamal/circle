CIRCLE AI ONLINE-FIRST DEPLOYMENT (v19)
======================================

PURPOSE
-------
This release corrects the position of the loading badge while keeping ONE
loading screen. The circle.png logo stays centered on the black screen. The
preparing/offline message badge is anchored near the bottom edge, centered
horizontally, with spacing for mobile device safe areas.

The single screen remains visible until live deployment verification and the
initial application view are ready. It then fades away once.

UPLOAD
------
Upload the contents of this ZIP to the ROOT of the existing GitHub repository
and replace files with matching names. Commit the files together in one commit
so the page and validation build identifier change at the same time. Keep
existing repository resources that are not listed below.

Files included in this package:
- index.html
- sw.js
- offline.html
- circle-gate.js
- circle-returning-startup.js (retired compatibility placeholder; no longer loaded)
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
- Keep the current root-level circle.png. It is used for the single loading
  screen and the minimal offline Service Worker cache.
- Keep circle-promo.png, the five Practice Handbook files, README.md and any
  other unrelated repository files. They are not replaced by this package.
- Keep the complete fonts/ directory. This ZIP includes the fonts and licences.

WHAT CHANGED IN v19
-------------------
1. Kept exactly one loading-screen element: #circle-offline-screen.
2. Kept the circle.png logo centered horizontally and vertically on the black
   screen.
3. Anchored #circle-offline-toast independently near the bottom edge using
   bottom: calc(26px + env(safe-area-inset-bottom, 0px)).
4. Kept the badge centered horizontally, with 16px horizontal viewport margins
   and safe-area spacing on devices with a home indicator.
5. Preserved the logo, spinner, message text, offline/preparing message logic,
   minimum hold after app readiness, and single overlay fade-out.
6. Preserved the strict online-first Service Worker policy. It does not cache
   app HTML, JavaScript, CSS, PDFs, API responses, Google Sheets data, YouTube
   resources or user data. The allowed cache remains offline.html, circle.png
   and the two local font files.
7. Only the stylesheet URL receives a v19 query string because its contents
   changed. The Service Worker remains v18 because its code and cache policy
   did not change.

VALIDATION
----------
This package is checked for JavaScript syntax, CSS parsing, JSON validity,
build/version consistency, single loading-screen markup, centered logo and
bottom-anchored badge CSS, cache-policy restrictions and ZIP integrity. A live
GitHub Pages / physical mobile-device test is not performed in this environment.
