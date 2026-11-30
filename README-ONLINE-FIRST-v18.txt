CIRCLE AI ONLINE-FIRST DEPLOYMENT (v18)
======================================

PURPOSE
-------
This release replaces the two competing startup covers with ONE loading screen.
Every user sees the same black screen with the circle.png logo and the message
badge below it. Once the live deployment is verified and the initial app view
is prepared, that single screen remains for at least 1.5 seconds and fades away.

UPLOAD
------
Upload the contents of this ZIP to the ROOT of the existing GitHub repository
and replace files with matching names. Commit all package files together in one
commit so the page and validation version change at the same time. Keep the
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
- Keep the current root-level circle.png. It is used for the one loading screen
  and the minimal offline Service Worker cache.
- Keep circle-promo.png, the five Practice Handbook files, README.md and any
  other unrelated repository files. They are not replaced by this package.
- Keep the complete fonts/ directory. This ZIP includes the fonts and licences.

WHAT CHANGED
------------
1. Removed the separate #startup-splash element and its styling. No second
   logo-only startup screen is used.
2. The single #circle-offline-screen now displays the logo with the preparing or
   offline message badge directly below it, centered on one black screen.
3. First-time and returning users share this exact same screen.
4. The loading screen stays visible until both the live deployment check and
   initial app/onboarding preparation are complete. It then holds for 1,500 ms
   and fades away using a 280 ms transition.
5. If the internet is confirmed unavailable, the same screen remains and the
   badge reads: “You’ll need an internet connection to continue.”
6. If the internet is available but startup/version verification is still in
   progress, the badge reads: “We’re getting Circle AI ready. Please wait a moment.”
7. The strict online-first Service Worker policy is unchanged: it does not cache
   app HTML, JavaScript, CSS, PDFs, API responses, Google Sheets data, YouTube
   resources or user data. It only caches offline.html, circle.png and two fonts.
8. Browser HTTP caching remains available subject to server revalidation.
9. The Service Worker version advances to v18 and clears previous Circle AI
   application caches during activation.

FUTURE RELEASE RULE
-------------------
Update the build ID in index.html and validation.json, the Service Worker
version in sw.js and the required version in circle-gate.js. Change asset query
versions only for files whose contents actually changed.

VALIDATION
----------
The package is checked for JavaScript syntax, CSS parsing, JSON validity,
version consistency, duplicate startup-screen removal, unified screen layout,
loading-gate state flow, cache-policy restrictions and ZIP integrity. A live
GitHub Pages / physical mobile-device test is not performed in this environment.
