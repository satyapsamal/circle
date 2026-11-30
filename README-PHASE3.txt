CIRCLE AI - PHASE 3 SELF-HOSTED FONTS + STABLE CONNECTION MESSAGES
=====================================

Upload the contents of this ZIP to the ROOT of the existing GitHub repository.
Replace files with matching names. Preserve existing unrelated repository files.

Files to upload/replace:
- index.html
- sw.js
- circle-styles.css
- circle-gate.js
- circle-returning-startup.js
- circle-app.js
- fonts/Montserrat-VariableFont_wght.woff2
- fonts/PlayfairDisplay-VariableFont_wght.ttf
- fonts/OFL-Montserrat.txt
- fonts/OFL-PlayfairDisplay.txt

The Phase 2 adaptive Learn logic in circle-app.js is unchanged. Phase 3 removes
the Google Fonts stylesheet dependency and defines the existing Montserrat and
Playfair Display families locally. The original Parmigiano Headline preference
in the CSS is preserved; Playfair Display remains its fallback.

Font file handling:
- Montserrat's variable upright font is converted to WOFF2 for web delivery.
- Playfair Display's variable upright TTF is included byte-for-byte unchanged
  because its SIL OFL notice identifies a Reserved Font Name.
- Italic files were not bundled because the original Circle AI Google Fonts
  request did not request italic faces. Existing synthetic italic styling remains.
- The full supplied OFL licences are included alongside the files.

Service Worker cache version: circle-ai-circle-v15. The worker now includes
same-origin .woff2 and .ttf files in the normal static asset cache refresh.
Google-hosted font origins and YouTube resources remain outside that cache.

Validation performed: JavaScript syntax checks, CSS parse check, font metadata
and weight-axis checks, local reference checks, cache-version consistency, and
ZIP integrity. A live GitHub Pages/browser/mobile test has not been performed.


Connectivity message policy update (v15)
---------------------------------------------
The startup gate uses exactly two message states. The offline message is shown
only when navigator.onLine is false or a live reachability probe fails. Every
other locked/loading state uses the preparation message, including initial
startup, Service Worker registration/update, cache refresh, local font loading,
and successful reconnection preparation. Routine retries while still offline
keep the offline message visible. A browser "online" event does not switch the
message early: the live reachability ping must succeed first.

Messages:
- Offline: You’ll need an internet connection to continue.
- Preparing: We’re getting Circle AI ready. Please wait a moment.

The app unlocks after successful reachability, Service Worker cache readiness,
and local font verification. Cache version and gate version are both v15.
