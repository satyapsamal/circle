/*
 * Circle AI Service Worker, v6
 * Cache public static app resources on first use for a faster next visit.
 * Fonts are network-only.
 *
 * The app shell can load offline, but index.html keeps the actual webapp locked
 * until its live connectivity probe succeeds.
 *
 * Never cache Google Sheets/user submissions, YouTube content or YouTube
 * thumbnails. Cache public static files from this Circle repository,
 * excluding all fonts.
 */

'use strict';

const CACHE_NAME = 'circle-ai-circle-v6';
const CACHE_PREFIX = 'circle-ai-circle-';
const APP_SCOPE_URL = new URL(self.registration.scope);

const STATIC_FILE_PATTERN = /\.(?:html?|css|js|mjs|json|webmanifest|png|jpe?g|gif|webp|svg|ico|pdf|txt|wasm)$/i;

const YOUTUBE_HOST_PATTERN =
    /(^|\.)(?:youtube\.com|youtube-nocookie\.com|ytimg\.com)$/i;

const RAW_GITHUB_HOST = 'raw.githubusercontent.com';
const RAW_GITHUB_REPOSITORY_PREFIX = '/satyapsamal/circle/main/';

const MAX_CACHEABLE_BYTES = 45 * 1024 * 1024;

const PRE_CACHE_URLS = [
    './manifest.json',
    'https://raw.githubusercontent.com/satyapsamal/circle/main/circle-promo.png'
];

function isInsideAppScope(url) {
    return url.origin === APP_SCOPE_URL.origin &&
        url.pathname.startsWith(APP_SCOPE_URL.pathname);
}

function isYouTubeResource(url) {
    return YOUTUBE_HOST_PATTERN.test(url.hostname) ||
        url.hostname === 'i.ytimg.com' ||
        url.hostname === 'img.youtube.com';
}

function isFontResource(request, url) {
    return request.destination === 'font' ||
        /\.(?:woff2?|ttf|otf)$/i.test(url.pathname) ||
        url.hostname === 'fonts.googleapis.com' ||
        url.hostname === 'fonts.gstatic.com';
}

function isCacheableStaticAsset(request, url) {

    // Never cache YouTube resources.
    if (isYouTubeResource(url)) return false;

    // Same-origin public static resources.
    if (url.origin === APP_SCOPE_URL.origin) {
        return isInsideAppScope(url) &&
            STATIC_FILE_PATTERN.test(url.pathname);
    }

    // Public files from Circle's GitHub repository.
    if (url.hostname === RAW_GITHUB_HOST) {
        return url.pathname.startsWith(
            RAW_GITHUB_REPOSITORY_PREFIX
        ) && STATIC_FILE_PATTERN.test(url.pathname);
    }

    // Fonts are deliberately excluded from Cache Storage.
    // Montserrat and Playfair Display are fetched live.
    return false;
}

function isSafeCacheResponse(response) {
    if (!response || response.status !== 200) return false;

    if (
        response.type !== 'basic' &&
        response.type !== 'cors'
    ) return false;

    const cacheControl =
        (response.headers.get('Cache-Control') || '').toLowerCase();

    if (
        cacheControl.includes('no-store') ||
        cacheControl.includes('private')
    ) return false;

    const contentLength =
        Number(response.headers.get('Content-Length') || 0);

    if (contentLength > MAX_CACHEABLE_BYTES) return false;

    return true;
}

async function putInCache(cache, request, response) {
    if (!isSafeCacheResponse(response)) return;

    try {
        await cache.put(request, response.clone());
    } catch (error) {
        console.warn(
            '[Circle AI SW] Cache write skipped:',
            error
        );
    }
}

async function fetchAndCache(request) {
    const response = await fetch(request, {
        cache: 'no-cache'
    });

    const cache = await caches.open(CACHE_NAME);

    await putInCache(cache, request, response);

    return response;
}

async function cacheOptionalAsset(relativeOrAbsoluteUrl) {
    try {
        const url = new URL(
            relativeOrAbsoluteUrl,
            APP_SCOPE_URL
        );

        if (!isCacheableStaticAsset(new Request(url.href), url)) {
            return;
        }

        const request = new Request(url.href, {
            method: 'GET',
            credentials: 'omit'
        });

        const response = await fetch(request, {
            cache: 'reload'
        });

        const cache = await caches.open(CACHE_NAME);

        await putInCache(cache, request, response);

    } catch (_) {
        // Optional resources cannot prevent installation.
    }
}

self.addEventListener('install', event => {

    event.waitUntil((async () => {

        const cache = await caches.open(CACHE_NAME);

        // Cache the main app shell.
        const indexUrl =
            new URL('./index.html', APP_SCOPE_URL).href;

        const indexRequest = new Request(indexUrl, {
            cache: 'reload'
        });

        const indexResponse = await fetch(indexRequest);

        if (!isSafeCacheResponse(indexResponse)) {
            throw new Error(
                'Circle AI app shell could not be precached.'
            );
        }

        await cache.put(
            indexRequest,
            indexResponse.clone()
        );

        await cache.put(
            new URL('./', APP_SCOPE_URL).href,
            indexResponse.clone()
        );

        // Cache the Circle offline logo.
        const logoUrl =
            new URL('./circle.png', APP_SCOPE_URL).href;

        const logoRequest = new Request(logoUrl, {
            cache: 'reload'
        });

        const logoResponse = await fetch(logoRequest);

        if (!isSafeCacheResponse(logoResponse)) {
            throw new Error(
                'Circle AI offline logo could not be precached.'
            );
        }

        await cache.put(
            logoRequest,
            logoResponse.clone()
        );

        // Additional optional resources.
        await Promise.all(
            PRE_CACHE_URLS.map(cacheOptionalAsset)
        );

        await self.skipWaiting();

    })());

});

self.addEventListener('activate', event => {

    event.waitUntil((async () => {

        const cacheNames = await caches.keys();

        await Promise.all(
            cacheNames
                .filter(name =>
                    (
                        name.startsWith(CACHE_PREFIX) &&
                        name !== CACHE_NAME
                    ) ||
                    name === 'circle-ai-v1'
                )
                .map(name => caches.delete(name))
        );

        await self.clients.claim();

    })());

});

async function handleNavigation(event) {

    const request = event.request;

    const cache = await caches.open(CACHE_NAME);

    const networkPromise = fetch(request, {
        cache: 'no-cache'
    })
        .then(async response => {

            if (
                response &&
                response.ok &&
                response.type === 'basic'
            ) {
                await putInCache(
                    cache,
                    request,
                    response
                );
            }

            return response;
        })
        .catch(() => null);

    const result = await Promise.race([

        networkPromise,

        new Promise(resolve =>
            setTimeout(() => resolve(null), 2200)
        )

    ]);

    if (result && result.ok) return result;

    const cached =
        await cache.match(request) ||
        await cache.match(
            new URL('./', APP_SCOPE_URL).href
        ) ||
        await cache.match(
            new URL('./index.html', APP_SCOPE_URL).href
        );

    if (cached) return cached;

    const lateResponse = await networkPromise;

    if (lateResponse) return lateResponse;

    return new Response(
        'Circle AI needs an internet connection. Please reconnect and reload.',
        {
            status: 503,
            headers: {
                'Content-Type': 'text/plain; charset=utf-8'
            }
        }
    );
}

async function handleStaticAsset(request) {

    const cache = await caches.open(CACHE_NAME);

    const cached = await cache.match(request);

    if (cached) return cached;

    try {

        return await fetchAndCache(request);

    } catch (_) {

        return new Response('', {
            status: 504,
            statusText: 'Resource unavailable while offline'
        });

    }
}

self.addEventListener('fetch', event => {

    const request = event.request;

    if (request.method !== 'GET') return;

    if (request.headers.has('range')) return;

    const url = new URL(request.url);

    // Always fetch fonts directly from their origin.
    // Bypass both Cache Storage and browser HTTP caching.
    if (isFontResource(request, url)) {

        event.respondWith(
            fetch(
                new Request(request, {
                    cache: 'no-store'
                })
            )
        );

        return;
    }

    // Connectivity probes must reach the actual network.
    if (url.searchParams.has('__circle_ping')) return;

    if (request.mode === 'navigate') {

        if (isInsideAppScope(url)) {

            event.respondWith(
                handleNavigation(event)
            );

            return;
        }

        if (isCacheableStaticAsset(request, url)) {

            event.respondWith(
                handleStaticAsset(request)
            );

        }

        return;
    }

    if (isCacheableStaticAsset(request, url)) {

        event.respondWith(
            handleStaticAsset(request)
        );

    }

});
