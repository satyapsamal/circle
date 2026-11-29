/*
 * Circle AI Service Worker, v7
 * Refresh all eligible cached public static resources before the app unlocks.
 * Previous good cache entries are migrated first and retained if refresh fails.
 * Fonts and all YouTube resources remain network-only. Dynamic/user data is never cached.
 */
'use strict';

const CACHE_NAME = 'circle-ai-circle-v7';
const CACHE_PREFIX = 'circle-ai-circle-';
const APP_SCOPE_URL = new URL(self.registration.scope);
const STATIC_FILE_PATTERN = /\.(?:html?|css|js|mjs|json|webmanifest|png|jpe?g|gif|webp|svg|ico|pdf|txt|wasm)$/i;
const YOUTUBE_HOST_PATTERN = /(^|\.)(?:youtube\.com|youtube-nocookie\.com|ytimg\.com)$/i;
const RAW_GITHUB_HOST = 'raw.githubusercontent.com';
const RAW_GITHUB_REPOSITORY_PREFIX = '/satyapsamal/circle/main/';
const MAX_CACHEABLE_BYTES = 45 * 1024 * 1024;
const REFRESH_CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 60000;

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
    if (isYouTubeResource(url) || isFontResource(request, url)) return false;

    if (url.origin === APP_SCOPE_URL.origin) {
        return isInsideAppScope(url) && STATIC_FILE_PATTERN.test(url.pathname);
    }

    if (url.hostname === RAW_GITHUB_HOST) {
        return url.pathname.startsWith(RAW_GITHUB_REPOSITORY_PREFIX) &&
            STATIC_FILE_PATTERN.test(url.pathname);
    }

    return false;
}

function isRefreshableRequest(request) {
    const url = new URL(request.url);

    if (request.method !== 'GET' ||
        isYouTubeResource(url) ||
        isFontResource(request, url)) {
        return false;
    }

    const isAppShell = url.origin === APP_SCOPE_URL.origin &&
        isInsideAppScope(url) &&
        (url.pathname === APP_SCOPE_URL.pathname ||
         url.pathname === new URL('./index.html', APP_SCOPE_URL).pathname);

    return isAppShell || isCacheableStaticAsset(request, url);
}

function isSafeCacheResponse(response) {
    if (!response || response.status !== 200) return false;
    if (response.type !== 'basic' && response.type !== 'cors') return false;

    const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();

    if (cacheControl.includes('no-store') ||
        cacheControl.includes('private')) return false;

    const contentLength = Number(response.headers.get('Content-Length') || 0);

    if (contentLength > MAX_CACHEABLE_BYTES) return false;

    return true;
}

function makeCacheRequest(url) {
    const parsed = new URL(url, APP_SCOPE_URL);

    return new Request(parsed.href, {
        method: 'GET',
        credentials: parsed.origin === APP_SCOPE_URL.origin ? 'same-origin' : 'omit'
    });
}

function makeNetworkRequest(cacheRequest, signal) {
    return new Request(cacheRequest, {
        cache: 'no-store',
        signal
    });
}

async function putInCache(cache, request, response) {
    if (!isSafeCacheResponse(response)) return false;

    try {
        await cache.put(request, response.clone());
        return true;
    } catch (error) {
        console.warn('[Circle AI SW] Cache write skipped:', error);
        return false;
    }
}

async function fetchWithTimeout(cacheRequest) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        return await fetch(makeNetworkRequest(cacheRequest, controller.signal));
    } finally {
        clearTimeout(timer);
    }
}

function extractStaticReferences(sourceText, baseUrl) {
    const found = new Set();

    const attributePattern = /\b(?:src|href|poster|data-src)\s*=\s*(["'])(.*?)\1/gi;
    const srcsetPattern = /\bsrcset\s*=\s*(["'])(.*?)\1/gi;
    const cssUrlPattern = /url\(\s*(["']?)(.*?)\1\s*\)/gi;

    function add(candidate) {
        if (!candidate) return;

        const trimmed = candidate.trim();

        if (!trimmed ||
            /^(?:data:|blob:|javascript:|#)/i.test(trimmed)) return;

        try {
            const url = new URL(trimmed, baseUrl);
            const request = makeCacheRequest(url.href);

            if (isCacheableStaticAsset(request, url)) {
                found.add(url.href);
            }
        } catch (_) {}
    }

    let match;

    while ((match = attributePattern.exec(sourceText)) !== null) {
        add(match[2]);
    }

    while ((match = srcsetPattern.exec(sourceText)) !== null) {
        match[2].split(',').forEach(candidate => {
            const firstToken = candidate.trim().split(/\s+/)[0];
            add(firstToken);
        });
    }

    while ((match = cssUrlPattern.exec(sourceText)) !== null) {
        add(match[2]);
    }

    return found;
}

async function migratePreviousCaches(targetCache) {
    const names = await caches.keys();

    const oldNames = names.filter(name =>
        name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME
    );

    let complete = true;
    const migratedRequests = new Map();

    for (const name of oldNames) {
        const oldCache = await caches.open(name);
        const requests = await oldCache.keys();

        for (const request of requests) {
            if (!isRefreshableRequest(request)) continue;

            migratedRequests.set(request.url, request);

            const alreadyPresent = await targetCache.match(request);

            if (alreadyPresent) continue;

            const previousResponse = await oldCache.match(request);

            if (!previousResponse) continue;

            try {
                await targetCache.put(request, previousResponse.clone());
            } catch (error) {
                complete = false;

                console.warn(
                    '[Circle AI SW] Previous cache entry could not be migrated:',
                    request.url,
                    error
                );
            }
        }
    }

    // Verify the new cache can serve every migrated key.
    for (const request of migratedRequests.values()) {
        if (!(await targetCache.match(request))) complete = false;
    }

    return { oldNames, migratedRequests, complete };
}

async function refreshOneAsset(url, targetCache) {
    const cacheRequest = makeCacheRequest(url);
    const parsed = new URL(cacheRequest.url);

    if (!isCacheableStaticAsset(cacheRequest, parsed)) {
        return { refreshed: false, failed: false, discovered: [] };
    }

    try {
        const response = await fetchWithTimeout(cacheRequest);

        if (!isSafeCacheResponse(response)) {
            return { refreshed: false, failed: true, discovered: [] };
        }

        const saved = await putInCache(targetCache, cacheRequest, response);

        if (!saved) {
            return { refreshed: false, failed: true, discovered: [] };
        }

        let discovered = [];

        const contentType =
            (response.headers.get('Content-Type') || '').toLowerCase();

        if (contentType.includes('text/css')) {
            const cssText = await response.clone().text();

            discovered = Array.from(
                extractStaticReferences(cssText, cacheRequest.url)
            );
        }

        return { refreshed: true, failed: false, discovered };

    } catch (_) {
        // Existing cached copies remain untouched when the network request fails.
        return { refreshed: false, failed: true, discovered: [] };
    }
}

async function runWithConcurrency(items, limit, task) {
    let nextIndex = 0;

    const workers = Array.from(
        { length: Math.min(limit, items.length) },
        async () => {
            while (true) {
                const index = nextIndex++;

                if (index >= items.length) return;

                await task(items[index]);
            }
        }
    );

    await Promise.all(workers);
}

async function refreshAllCachedAssets() {
    const targetCache = await caches.open(CACHE_NAME);
    const migration = await migratePreviousCaches(targetCache);

    const indexUrl = new URL('./index.html', APP_SCOPE_URL).href;
    const indexRequest = makeCacheRequest(indexUrl);

    let indexResponse;

    try {
        indexResponse = await fetchWithTimeout(indexRequest);
    } catch (error) {
        return {
            ok: false,
            shellUpdated: false,
            failedAssets: 1,
            reason: 'latest-index-unavailable'
        };
    }

    if (!isSafeCacheResponse(indexResponse)) {
        return {
            ok: false,
            shellUpdated: false,
            failedAssets: 1,
            reason: 'latest-index-not-cacheable'
        };
    }

    const indexSaved = await putInCache(
        targetCache,
        indexRequest,
        indexResponse
    );

    if (!indexSaved) {
        return {
            ok: false,
            shellUpdated: false,
            failedAssets: 1,
            reason: 'latest-index-cache-write-failed'
        };
    }

    const rootRequest = makeCacheRequest(
        new URL('./', APP_SCOPE_URL).href
    );

    const rootSaved = await putInCache(
        targetCache,
        rootRequest,
        indexResponse
    );

    const indexText = await indexResponse.clone().text();

    const resources = new Map(migration.migratedRequests);

    // Add static references discovered in the newest HTML.
    for (const url of extractStaticReferences(indexText, indexUrl)) {
        resources.set(url, makeCacheRequest(url));
    }

    for (const url of PRE_CACHE_URLS) {
        const absolute = new URL(url, APP_SCOPE_URL).href;
        const request = makeCacheRequest(absolute);

        if (isCacheableStaticAsset(request, new URL(absolute))) {
            resources.set(absolute, request);
        }
    }

    resources.delete(indexUrl);
    resources.delete(new URL('./', APP_SCOPE_URL).href);

    let refreshedAssets = 0;
    let failedAssets = rootSaved ? 0 : 1;

    let queue = Array.from(resources.keys());
    const visited = new Set();

    // Also discover local resources referenced inside linked CSS files.
    for (let depth = 0; depth < 4 && queue.length; depth++) {
        const batch = queue.filter(url => !visited.has(url));

        batch.forEach(url => visited.add(url));

        if (!batch.length) break;

        const nextDepth = new Set();

        await runWithConcurrency(
            batch,
            REFRESH_CONCURRENCY,
            async url => {
                const result = await refreshOneAsset(url, targetCache);

                if (result.refreshed) refreshedAssets++;
                if (result.failed) failedAssets++;

                for (const discovered of result.discovered) {
                    if (!visited.has(discovered)) {
                        nextDepth.add(discovered);
                    }
                }
            }
        );

        queue = Array.from(nextDepth);
    }

    // Delete old caches only after migration has been verified.
    let removedOldCaches = false;

    if (migration.complete) {
        await Promise.all(
            migration.oldNames.map(name => caches.delete(name))
        );

        removedOldCaches = true;
    }

    return {
        ok: true,
        shellUpdated: true,
        totalAssets: visited.size,
        refreshedAssets,
        failedAssets,
        removedOldCaches,
        migrationComplete: migration.complete
    };
}

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);

        // Cache the latest app shell.
        const indexUrl = new URL('./index.html', APP_SCOPE_URL).href;
        const indexRequest = makeCacheRequest(indexUrl);

        const indexResponse = await fetchWithTimeout(indexRequest);

        if (!isSafeCacheResponse(indexResponse)) {
            throw new Error('Circle AI app shell could not be precached.');
        }

        await cache.put(indexRequest, indexResponse.clone());

        await cache.put(
            makeCacheRequest(new URL('./', APP_SCOPE_URL).href),
            indexResponse.clone()
        );

        // Cache the Circle offline logo.
        const logoUrl = new URL('./circle.png', APP_SCOPE_URL).href;
        const logoRequest = makeCacheRequest(logoUrl);

        const logoResponse = await fetchWithTimeout(logoRequest);

        if (!isSafeCacheResponse(logoResponse)) {
            throw new Error('Circle AI offline logo could not be precached.');
        }

        await cache.put(logoRequest, logoResponse.clone());

        // Pre-cache optional resources.
        await Promise.all(
            PRE_CACHE_URLS.map(async relativeOrAbsolute => {
                const url = new URL(relativeOrAbsolute, APP_SCOPE_URL);
                const request = makeCacheRequest(url.href);

                if (!isCacheableStaticAsset(request, url)) return;

                try {
                    const response = await fetchWithTimeout(request);
                    await putInCache(cache, request, response);
                } catch (_) {}
            })
        );

        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    // Keep older caches until the page has migrated and refreshed them.
    event.waitUntil(self.clients.claim());
});

self.addEventListener('message', event => {
    const type = event.data && event.data.type;

    if (type === 'CIRCLE_SKIP_WAITING') {
        event.waitUntil(self.skipWaiting());
        return;
    }

    if (type !== 'CIRCLE_REFRESH_ALL_CACHED_ASSETS') return;

    const replyPort = event.ports && event.ports[0];

    event.waitUntil((async () => {
        let result;

        try {
            result = await refreshAllCachedAssets();
        } catch (error) {
            console.error('[Circle AI SW] Cache refresh failed:', error);

            result = {
                ok: false,
                shellUpdated: false,
                failedAssets: 1,
                reason: 'refresh-exception'
            };
        }

        try {
            replyPort && replyPort.postMessage(result);
        } catch (_) {}
    })());
});

async function handleNavigation(event) {
    const request = event.request;
    const cache = await caches.open(CACHE_NAME);

    const networkPromise = fetch(request, { cache: 'no-cache' })
        .then(async response => {
            if (response && response.ok && response.type === 'basic') {
                await putInCache(cache, request, response);
            }

            return response;
        })
        .catch(() => null);

    const result = await Promise.race([
        networkPromise,
        new Promise(resolve => setTimeout(() => resolve(null), 2200))
    ]);

    if (result && result.ok) return result;

    const cached =
        await cache.match(request) ||
        await cache.match(new URL('./', APP_SCOPE_URL).href) ||
        await cache.match(new URL('./index.html', APP_SCOPE_URL).href);

    if (cached) return cached;

    const lateResponse = await networkPromise;

    if (lateResponse) return lateResponse;

    return new Response(
        'Circle AI needs an internet connection. Please reconnect and reload.',
        {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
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

async function fetchAndCache(request) {
    const response = await fetch(request, { cache: 'no-cache' });
    const cache = await caches.open(CACHE_NAME);

    await putInCache(cache, request, response);

    return response;
}

self.addEventListener('fetch', event => {
    const request = event.request;

    if (request.method !== 'GET' ||
        request.headers.has('range')) return;

    const url = new URL(request.url);

    // Fonts remain live and are never saved by Cache Storage.
    if (isFontResource(request, url)) {
        event.respondWith(
            fetch(new Request(request, { cache: 'no-store' }))
        );

        return;
    }

    // The connectivity probe must always reach the live network.
    if (url.searchParams.has('__circle_ping')) return;

    if (request.mode === 'navigate') {
        if (isInsideAppScope(url)) {
            event.respondWith(handleNavigation(event));
            return;
        }

        if (isCacheableStaticAsset(request, url)) {
            event.respondWith(handleStaticAsset(request));
        }

        return;
    }

    if (isCacheableStaticAsset(request, url)) {
        event.respondWith(handleStaticAsset(request));
    }
});
