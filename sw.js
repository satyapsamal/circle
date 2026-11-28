
/*
 * CIRCLE AI SERVICE WORKER
 *
 * Goals:
 * 1. Load cached images, fonts and static assets quickly.
 * 2. Keep the main website HTML fresh.
 * 3. Allow the cached interface to open offline.
 * 4. Never cache Google Sheets submissions or API requests.
 *
 * IMPORTANT:
 * Increment CACHE_NAME whenever you release a new version
 * of Circle AI or replace static assets using the same URLs.
 */

'use strict';

const CACHE_NAME = 'circle-ai-circle-v3';

const LEGACY_CACHE_NAMES = new Set([
    'circle-ai-v1'
]);

const APP_SCOPE_URL = new URL(self.registration.scope);

const PRE_CACHE_URLS = [
    './',
    './index.html',
    './manifest.json',
    './circle.png',
    './circle-promo.png'
];

const GOOGLE_FONT_HOSTS = new Set([
    'fonts.googleapis.com',
    'fonts.gstatic.com'
]);

const STATIC_FILE_EXTENSION =
    /\.(?:css|js|mjs|png|jpe?g|svg|webp|avif|ico|woff2?|ttf|otf)$/i;

const STATIC_DESTINATIONS = new Set([
    'image',
    'style',
    'script',
    'font'
]);

/* Check whether a URL belongs to Circle AI's own app scope. */
function isInsideAppScope(url) {
    return (
        url.origin === APP_SCOPE_URL.origin &&
        url.pathname.startsWith(APP_SCOPE_URL.pathname)
    );
}

/* Only cache static resources, never dynamic API responses. */
function isCacheableStaticAsset(request, url) {
    if (url.origin === APP_SCOPE_URL.origin) {
        if (!isInsideAppScope(url)) return false;

        return (
            STATIC_DESTINATIONS.has(request.destination) ||
            STATIC_FILE_EXTENSION.test(url.pathname)
        );
    }

    // Cache only the Google Fonts resources used by Circle AI.
    return (
        GOOGLE_FONT_HOSTS.has(url.hostname) &&
        (
            request.destination === 'style' ||
            request.destination === 'font'
        )
    );
}

/* Avoid storing failed, opaque or explicitly non-cacheable responses. */
function isSafeToCache(response) {
    if (!response || !response.ok) return false;
    if (response.type === 'opaque') return false;
    if (response.status !== 200) return false;

    const cacheControl =
        response.headers.get('Cache-Control') || '';

    if (/no-store/i.test(cacheControl)) return false;

    return true;
}

/* Cache optional installation resources without blocking installation. */
async function cachePrecacheAsset(cache, relativeUrl) {
    const absoluteUrl = new URL(
        relativeUrl,
        APP_SCOPE_URL
    ).href;

    try {
        const response = await fetch(absoluteUrl, {
            cache: 'reload'
        });

        if (isSafeToCache(response)) {
            await cache.put(
                absoluteUrl,
                response.clone()
            );
        }
    } catch (error) {
        console.info(
            '[Circle AI] Optional precache skipped:',
            relativeUrl
        );
    }
}

/*
 * INSTALL
 * The main HTML is required.
 * Images and other optional assets are best-effort.
 */
self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);

        const indexUrl = new URL(
            './index.html',
            APP_SCOPE_URL
        ).href;

        const indexResponse = await fetch(indexUrl, {
            cache: 'reload'
        });

        if (
            !indexResponse ||
            !indexResponse.ok ||
            indexResponse.type === 'opaque'
        ) {
            throw new Error(
                'Circle AI app shell could not be cached.'
            );
        }

        await cache.put(
            indexUrl,
            indexResponse.clone()
        );

        await Promise.all(
            PRE_CACHE_URLS.map(url =>
                cachePrecacheAsset(cache, url)
            )
        );

        await self.skipWaiting();
    })());
});

/*
 * ACTIVATE
 * Remove only obsolete Circle AI caches.
 * Do not delete caches belonging to other applications.
 */
self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();

        await Promise.all(
            cacheNames
                .filter(name =>
                    LEGACY_CACHE_NAMES.has(name) ||
                    (
                        name.startsWith('circle-ai-circle-') &&
                        name !== CACHE_NAME
                    )
                )
                .map(name => caches.delete(name))
        );

        await self.clients.claim();
    })());
});

/*
 * NAVIGATION
 * Network-first with a short timeout.
 * Use the cached app shell if the network is slow or unavailable.
 */
function createNavigationTasks(request) {
    const cachePromise = caches.open(CACHE_NAME);

    const networkPromise = fetch(request, {
        cache: 'no-cache'
    })
        .then(async response => {
            if (
                response &&
                response.ok &&
                response.type === 'basic'
            ) {
                const cache = await cachePromise;

                await cache.put(
                    request,
                    response.clone()
                );
            }

            return response;
        })
        .catch(() => null);

    const responsePromise = (async () => {
        const cache = await cachePromise;

        const networkResult = await Promise.race([
            networkPromise.then(response => ({
                finished: true,
                response
            })),

            new Promise(resolve => {
                setTimeout(() => {
                    resolve({
                        finished: false,
                        response: null
                    });
                }, 1200);
            })
        ]);

        if (
            networkResult.finished &&
            networkResult.response &&
            networkResult.response.ok
        ) {
            return networkResult.response;
        }

        const cachedPage =
            await cache.match(request) ||
            await cache.match(
                new URL('./', APP_SCOPE_URL).href
            ) ||
            await cache.match(
                new URL('./index.html', APP_SCOPE_URL).href
            );

        if (cachedPage) return cachedPage;

        const lateResponse = await networkPromise;

        if (lateResponse) return lateResponse;

        return new Response(
            'Circle AI needs an internet connection for its first visit. Please reconnect and reload.',
            {
                status: 503,
                headers: {
                    'Content-Type':
                        'text/plain; charset=utf-8'
                }
            }
        );
    })();

    return {
        responsePromise,
        backgroundPromise: networkPromise.then(
            () => undefined
        ).catch(() => undefined)
    };
}

/*
 * STATIC ASSETS
 * Cache-first for fast repeat loading.
 * New versions are picked up when CACHE_NAME is incremented.
 */
async function handleStaticAsset(request) {
    const cache = await caches.open(CACHE_NAME);

    const cachedAsset = await cache.match(request);

    if (cachedAsset) {
        return cachedAsset;
    }

    const response = await fetch(request);

    if (isSafeToCache(response)) {
        await cache.put(
            request,
            response.clone()
        );
    }

    return response;
}

/*
 * FETCH ROUTER
 *
 * POST requests are never intercepted.
 * Google Sheets logging therefore remains a real network request.
 *
 * API requests are not cached.
 * Ask and Academic Predictor also have online checks
 * in index.html before processing submissions.
 */
self.addEventListener('fetch', event => {
    const request = event.request;

    // Never intercept POST, PUT, PATCH or DELETE.
    if (request.method !== 'GET') return;

    // Do not interfere with media range requests.
    if (request.headers.has('range')) return;

    const url = new URL(request.url);

    // Main website navigation.
    if (request.mode === 'navigate') {
        if (!isInsideAppScope(url)) return;

        const tasks = createNavigationTasks(request);

        event.waitUntil(tasks.backgroundPromise);
        event.respondWith(tasks.responsePromise);

        return;
    }

    // Only explicitly recognised static assets are cached.
    if (!isCacheableStaticAsset(request, url)) return;

    event.respondWith(
        handleStaticAsset(request).catch(error => {
            console.warn(
                '[Circle AI] Static asset request failed:',
                error
            );

            return new Response('', {
                status: 504,
                statusText: 'Asset unavailable'
            });
        })
    );
});
