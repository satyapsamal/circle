/*
 * Circle AI Service Worker, v5
 * Cache public static app resources on first use for a faster next visit.
 * The app shell can load offline, but index.html keeps the actual webapp locked
 * until its live connectivity probe succeeds.
 *
 * Never cache Google Sheets/user submissions, YouTube content or YouTube
 * thumbnails. Cache public static files from this Circle repository and fonts.
 */
'use strict';

const CACHE_NAME = 'circle-ai-circle-v5';
const CACHE_PREFIX = 'circle-ai-circle-';
const APP_SCOPE_URL = new URL(self.registration.scope);

const STATIC_FILE_PATTERN = /\.(?:html?|css|js|mjs|json|webmanifest|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|otf|pdf|txt|wasm)$/i;
const GOOGLE_FONTS_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const YOUTUBE_HOST_PATTERN = /(^|\.)(?:youtube\.com|youtube-nocookie\.com|ytimg\.com)$/i;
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

function isCacheableStaticAsset(request, url) {
    // Exclude all YouTube resources, including Learn Mode thumbnails,
    // player scripts, embed pages and media streams.
    if (isYouTubeResource(url)) return false;

    // Same-origin files in the GitHub Pages app directory.
    if (url.origin === APP_SCOPE_URL.origin) {
        return isInsideAppScope(url) &&
            STATIC_FILE_PATTERN.test(url.pathname);
    }

    // Cache public files from the Circle GitHub repository.
    if (url.hostname === RAW_GITHUB_HOST) {
        return url.pathname.startsWith(RAW_GITHUB_REPOSITORY_PREFIX) &&
            STATIC_FILE_PATTERN.test(url.pathname);
    }

    // Cache Google Fonts CSS and font files only.
    if (GOOGLE_FONTS_HOSTS.has(url.hostname)) {
        if (url.hostname === 'fonts.googleapis.com') {
            return request.destination === 'style' ||
                /\/css(?:2)?$/i.test(url.pathname);
        }

        return request.destination === 'font' ||
            /\.(?:woff2?|ttf|otf)$/i.test(url.pathname);
    }

    return false;
}

function isSafeCacheResponse(response) {
    if (!response || response.status !== 200) return false;

    // Do not persist opaque, private, no-store or non-success responses.
    if (response.type !== 'basic' && response.type !== 'cors') {
        return false;
    }

    const cacheControl =
        (response.headers.get('Cache-Control') || '').toLowerCase();

    if (
        cacheControl.includes('no-store') ||
        cacheControl.includes('private')
    ) {
        return false;
    }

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
        // Cache write failures must never block successful downloads.
        console.warn('[Circle AI SW] Cache write skipped:', error);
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
        const url = new URL(relativeOrAbsoluteUrl, APP_SCOPE_URL);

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
        // Optional resources do not prevent app installation.
    }
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);

        // Required app shell for the offline branded lock screen.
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

        await cache.put(indexRequest, indexResponse.clone());

        await cache.put(
            new URL('./', APP_SCOPE_URL).href,
            indexResponse.clone()
        );

        // Required Circle logo.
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

        await cache.put(logoRequest, logoResponse.clone());

        // Additional optional resources.
        await Promise.all(
            PRE_CACHE_URLS.map(cacheOptionalAsset)
        );

        // Activate the new worker without waiting for old tabs to close.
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
                await putInCache(cache, request, response);
            }

            return response;
        })
        .catch(() => null);

    // Prefer live HTML when available.
    // If the network stalls, use the cached app shell.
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

    // Never cache POST, PUT, DELETE or other non-GET requests.
    if (request.method !== 'GET') return;

    // Leave media range requests untouched.
    if (request.headers.has('range')) return;

    const url = new URL(request.url);

    // Connectivity probes must always reach the network.
    if (url.searchParams.has('__circle_ping')) return;

    if (request.mode === 'navigate') {
        if (isInsideAppScope(url)) {
            event.respondWith(handleNavigation(event));
            return;
        }

        // Public Circle-hosted PDFs can be cached when requested.
        if (isCacheableStaticAsset(request, url)) {
            event.respondWith(handleStaticAsset(request));
        }

        return;
    }

    if (isCacheableStaticAsset(request, url)) {
        event.respondWith(handleStaticAsset(request));
    }
});
