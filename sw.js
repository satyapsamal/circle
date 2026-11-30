/*
 * Circle AI Service Worker, v18.
 * Strict online-first policy: never cache or return the app HTML, CSS, JavaScript,
 * PDFs, API responses, or other application data. Cache only the tiny offline
 * fallback and the Circle AI brand assets (logo and self-hosted font files).
 */
'use strict';

const CACHE_NAME = 'circle-ai-circle-v18';
const CACHE_PREFIX = 'circle-ai-circle-';
const POLICY_NAME = 'minimal-offline-shell';
const APP_SCOPE_URL = new URL(self.registration.scope);
const OFFLINE_PAGE_URL = new URL('./offline.html', APP_SCOPE_URL).href;
const BRAND_ASSET_URLS = [
    new URL('./circle.png', APP_SCOPE_URL).href,
    new URL('./fonts/Montserrat-VariableFont_wght.woff2', APP_SCOPE_URL).href,
    new URL('./fonts/PlayfairDisplay-VariableFont_wght.ttf', APP_SCOPE_URL).href
];

const BRAND_ASSET_PATHS = new Set([
    new URL('./circle.png', APP_SCOPE_URL).pathname,
    new URL('./fonts/Montserrat-VariableFont_wght.woff2', APP_SCOPE_URL).pathname,
    new URL('./fonts/PlayfairDisplay-VariableFont_wght.ttf', APP_SCOPE_URL).pathname
]);

function isInsideAppScope(url) {
    return url.origin === APP_SCOPE_URL.origin &&
        url.pathname.startsWith(APP_SCOPE_URL.pathname);
}

function isBrandAsset(url) {
    return isInsideAppScope(url) && BRAND_ASSET_PATHS.has(url.pathname);
}

async function fetchRequiredAsset(url, cacheMode = 'no-store') {
    const request = new Request(url, { method: 'GET', cache: cacheMode });
    const response = await fetch(request);
    if (!response || !response.ok || response.type === 'opaque') {
        throw new Error(`Required offline-shell asset unavailable: ${url}`);
    }
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
}

async function networkFirstBrandAsset(request) {
    const cache = await caches.open(CACHE_NAME);
    try {
        const response = await fetch(new Request(request, { cache: 'no-cache' }));
        if (response && response.ok && response.type !== 'opaque') {
            try { await cache.put(request, response.clone()); } catch (error) {
                console.warn('[Circle AI SW] Could not update a brand-asset cache entry:', error);
            }
        }
        return response;
    } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
    }
}

async function handleNavigation(request) {
    try {
        // Navigation is always network-first with HTTP revalidation. There is no
        // cached index.html or app-shell fallback in this worker.
        // Rebuild the document request with an explicit no-cache policy. Using
        // the URL avoids carrying the browser-only `navigate` request mode into
        // a newly constructed Request object. Preserve the navigation headers.
        const networkRequest = new Request(request.url, {
            method: 'GET',
            headers: request.headers,
            mode: 'same-origin',
            credentials: 'same-origin',
            cache: 'no-cache',
            redirect: 'follow',
            referrerPolicy: request.referrerPolicy || 'strict-origin-when-cross-origin'
        });
        return await fetch(networkRequest);
    } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        const offlinePage = await cache.match(OFFLINE_PAGE_URL);
        if (offlinePage) return offlinePage;
        return new Response(
            'Circle AI needs an internet connection. Please reconnect and reload.',
            { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
        );
    }
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        // The offline page is the only install-time download. The logo and fonts
        // are warmed after unlock, so brand assets never delay app startup.
        await fetchRequiredAsset(OFFLINE_PAGE_URL);
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        const previousAppCaches = cacheNames.filter(name =>
            name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME
        );

        await self.clients.claim();

        // The v18 offline shell is already installed, so the old app caches are
        // no longer needed. Remove them before refreshing existing app tabs.
        await Promise.all(previousAppCaches.map(name => caches.delete(name)));

        // On the one-time migration from the old cache-heavy worker, reload open
        // Circle AI tabs after the new network-only worker takes control. This
        // prevents an already-open older page from continuing to use old code.
        if (previousAppCaches.length) {
            const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            clients.forEach(client => {
                try {
                    const url = new URL(client.url);
                    if (!isInsideAppScope(url)) return;
                    url.searchParams.set('__circle_sw_reload', '18');
                    // Initiate navigation without making activation wait for the new page load.
                    client.navigate(url.href).catch(error => {
                        console.warn('[Circle AI SW] Could not refresh an existing app tab:', error);
                    });
                } catch (error) {
                    console.warn('[Circle AI SW] Could not refresh an existing app tab:', error);
                }
            });
        }
    })());
});

async function cacheBrandAssetsInBackground() {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(BRAND_ASSET_URLS.map(async url => {
        const request = new Request(url, { cache: 'default' });
        try {
            // The browser may already have these files in its HTTP cache from
            // the loading-screen image and local-font requests. Reuse those
            // copies where possible, then retain them in Cache Storage.
            const response = await fetch(request);
            if (response && response.ok && response.type !== 'opaque') {
                await cache.put(request, response.clone());
            }
        } catch (error) {
            console.warn('[Circle AI SW] Brand-asset cache warm-up was skipped:', error);
        }
    }));
}

self.addEventListener('message', event => {
    const type = event.data && event.data.type;
    const replyPort = event.ports && event.ports[0];

    if (type === 'CIRCLE_SKIP_WAITING') {
        event.waitUntil(self.skipWaiting());
        return;
    }

    if (type === 'CIRCLE_CACHE_BRAND_ASSETS') {
        event.waitUntil(cacheBrandAssetsInBackground());
        return;
    }

    if (type === 'CIRCLE_GET_POLICY') {
        try {
            replyPort && replyPort.postMessage({
                version: CACHE_NAME,
                policy: POLICY_NAME,
                appFilesCached: false,
                offlineFallbackCached: true,
                brandAssetsCachedOnDemand: true
            });
        } catch (_) {}
    }
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET' || request.headers.has('range')) return;

    const url = new URL(request.url);

    // The deployment/version probe must always contact the live server.
    if (url.searchParams.has('__circle_ping')) return;

    if (request.mode === 'navigate' && isInsideAppScope(url)) {
        event.respondWith(handleNavigation(request));
        return;
    }

    // Only circle.png and the two self-hosted font files are allowed into
    // Cache Storage. All app scripts, styles, documents, PDFs, API calls,
    // Google Sheets requests, YouTube resources and user data pass through.
    if (isBrandAsset(url)) {
        event.respondWith(networkFirstBrandAsset(request));
    }
});
