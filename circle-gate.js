/*
 * Circle AI online-first startup gate, v18.
 * The app unlocks only after a live deployment check and confirmation that the
 * active Service Worker follows the minimal-shell policy. App files are never
 * refreshed into Service Worker Cache Storage.
 */
(function () {
    'use strict';

    const root = document.documentElement;
    const OFFLINE_MESSAGE = 'You’ll need an internet connection to continue.';
    const PREPARING_MESSAGE = 'We’re getting Circle AI ready. Please wait a moment.';
    const PAGE_BUILD_ID = document.querySelector('meta[name="circle-build"]')?.content || '';
    const REQUIRED_SW_VERSION = 'circle-ai-circle-v18';
    const REQUIRED_SW_POLICY = 'minimal-offline-shell';
    const PING_TIMEOUT_MS = 3500;
    const SW_READY_TIMEOUT_MS = 15000;
    const HEARTBEAT_INTERVAL_MS = 8000;
    const RETRY_DELAY_MS = 2500;
    const LOADING_SCREEN_HOLD_MS = 1500;
    const LOADING_SCREEN_FADE_MS = 300;
    const LEGACY_CACHE_PREFIX = 'circle-ai-circle-';

    root.classList.add('circle-offline-lock', 'circle-connection-checking');
    window.__circleInternetAvailable = false;

    let generation = 0;
    let hasCompletedConnectionCheck = false;
    let isConfirmedOffline = navigator.onLine === false;
    let activeController = null;
    let verifiedServiceWorker = null;
    let activeCheck = null;
    let retryTimer = null;
    let workerReadyForSession = false;
    let workerSetupPromise = null;
    let fontsWarmupStarted = false;
    let appReadyForReveal = false;
    let loadingRevealTimer = null;
    let loadingFadeTimer = null;

    function syncAppInteractivity(locked) {
        const app = document.getElementById('app');
        if (!app) return;
        if (locked) app.setAttribute('inert', '');
        else app.removeAttribute('inert');
    }

    function setGateMessage(message) {
        const node = document.getElementById('circle-offline-toast-message');
        if (node) node.textContent = message;
    }

    function showLockedScreen(confirmedOffline) {
        syncAppInteractivity(true);
        window.__circleInternetAvailable = false;
        clearLoadingRevealTimers();
        root.classList.add('circle-offline-lock');
        root.classList.toggle('circle-connection-checking', !confirmedOffline);
        root.classList.remove('circle-online-ready', 'circle-app-unlocked', 'circle-loading-screen-exiting');
        setGateMessage(confirmedOffline ? OFFLINE_MESSAGE : PREPARING_MESSAGE);
    }

    function clearRetryTimer() {
        if (retryTimer !== null) {
            window.clearTimeout(retryTimer);
            retryTimer = null;
        }
    }

    function scheduleRetry() {
        if (retryTimer !== null || document.hidden) return;
        retryTimer = window.setTimeout(() => {
            retryTimer = null;
            checkConnection(true);
        }, RETRY_DELAY_MS);
    }

    function markOffline() {
        isConfirmedOffline = true;
        hasCompletedConnectionCheck = true;
        generation += 1;
        clearRetryTimer();
        if (activeController) {
            try { activeController.abort(); } catch (_) {}
        }
        activeController = null;
        activeCheck = null;
        showLockedScreen(true);
    }

    function clearLoadingRevealTimers() {
        if (loadingRevealTimer !== null) {
            window.clearTimeout(loadingRevealTimer);
            loadingRevealTimer = null;
        }
        if (loadingFadeTimer !== null) {
            window.clearTimeout(loadingFadeTimer);
            loadingFadeTimer = null;
        }
    }

    function maybeRevealUnifiedLoadingScreen() {
        if (!appReadyForReveal || window.__circleInternetAvailable !== true ||
            !root.classList.contains('circle-offline-lock') ||
            loadingRevealTimer !== null || loadingFadeTimer !== null) {
            return;
        }

        // Keep the single branded loading screen visible for 1.5 seconds after
        // the actual app/onboarding interface is ready, not from page navigation.
        const revealGeneration = generation;
        loadingRevealTimer = window.setTimeout(() => {
            loadingRevealTimer = null;
            if (revealGeneration !== generation || window.__circleInternetAvailable !== true ||
                !appReadyForReveal || !root.classList.contains('circle-offline-lock')) {
                return;
            }

            root.classList.add('circle-loading-screen-exiting');
            loadingFadeTimer = window.setTimeout(() => {
                loadingFadeTimer = null;
                if (revealGeneration !== generation || window.__circleInternetAvailable !== true ||
                    !appReadyForReveal) {
                    return;
                }
                root.classList.remove('circle-offline-lock', 'circle-connection-checking', 'circle-loading-screen-exiting');
                root.classList.add('circle-app-unlocked');
            }, LOADING_SCREEN_FADE_MS);
        }, LOADING_SCREEN_HOLD_MS);
    }

    // circle-app.js calls this only after it has prepared the initial Ask screen
    // or the first onboarding view. Gate verification and app readiness are both
    // required before the one loading screen can fade away.
    window.__circleNotifyAppReady = () => {
        appReadyForReveal = true;
        maybeRevealUnifiedLoadingScreen();
    };

    function markOnline() {
        isConfirmedOffline = false;
        hasCompletedConnectionCheck = true;
        clearRetryTimer();

        const wasAlreadyOnline = window.__circleInternetAvailable === true &&
            root.classList.contains('circle-online-ready');
        const verifiedAt = Date.now();
        window.__circleInternetLastVerifiedAt = verifiedAt;
        window.__circleInternetAvailable = true;

        syncAppInteractivity(false);
        root.classList.add('circle-online-ready', 'circle-app-unlocked');

        if (!wasAlreadyOnline) {
            window.dispatchEvent(new Event('circle:internet-restored'));
        }
        maybeRevealUnifiedLoadingScreen();
    }

    function delay(ms) {
        return new Promise(resolve => window.setTimeout(resolve, ms));
    }

    function waitForWorkerState(worker, timeoutMs) {
        return new Promise(resolve => {
            if (!worker) return resolve(false);
            if (worker.state === 'activated') return resolve(true);
            if (worker.state === 'redundant') return resolve(false);

            let finished = false;
            const finish = value => {
                if (finished) return;
                finished = true;
                window.clearTimeout(timer);
                worker.removeEventListener('statechange', onStateChange);
                resolve(value);
            };
            const onStateChange = () => {
                if (worker.state === 'activated') finish(true);
                else if (worker.state === 'redundant') finish(false);
            };
            const timer = window.setTimeout(() => finish(false), timeoutMs);
            worker.addEventListener('statechange', onStateChange);
        });
    }


    function waitForVerifiedController(activeWorker, timeoutMs) {
        const current = navigator.serviceWorker?.controller;
        if (!current || current === activeWorker) return Promise.resolve(true);

        return new Promise(resolve => {
            let finished = false;
            const finish = value => {
                if (finished) return;
                finished = true;
                window.clearTimeout(timer);
                navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
                resolve(value);
            };
            const onControllerChange = () => {
                if (navigator.serviceWorker.controller === activeWorker) finish(true);
            };
            const timer = window.setTimeout(() => finish(false), timeoutMs);
            navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
            if (navigator.serviceWorker.controller === activeWorker) finish(true);
        });
    }

    function askWorkerForPolicy(worker, timeoutMs = 1600) {
        return new Promise(resolve => {
            if (!worker || typeof MessageChannel === 'undefined') {
                resolve(null);
                return;
            }

            const channel = new MessageChannel();
            let finished = false;
            const timer = window.setTimeout(() => finish(null), timeoutMs);

            function finish(result) {
                if (finished) return;
                finished = true;
                window.clearTimeout(timer);
                try { channel.port1.close(); } catch (_) {}
                resolve(result);
            }

            channel.port1.onmessage = event => finish(event.data || null);
            channel.port1.onmessageerror = () => finish(null);

            try {
                worker.postMessage({ type: 'CIRCLE_GET_POLICY' }, [channel.port2]);
            } catch (_) {
                finish(null);
            }
        });
    }

    async function ensureMinimalServiceWorker() {
        if (!('serviceWorker' in navigator)) return true;
        if (workerReadyForSession) return true;
        if (workerSetupPromise) return workerSetupPromise;

        workerSetupPromise = (async () => {
            try {
                const registration = await navigator.serviceWorker.register('./sw.js', {
                    scope: './',
                    updateViaCache: 'none'
                });

                const deadline = Date.now() + SW_READY_TIMEOUT_MS;
                let updateRequested = false;

                while (Date.now() < deadline) {
                    const installing = registration.installing || registration.waiting;
                    if (installing) {
                        if (registration.waiting) {
                            try { registration.waiting.postMessage({ type: 'CIRCLE_SKIP_WAITING' }); } catch (_) {}
                        }
                        await waitForWorkerState(installing, Math.min(7000, Math.max(500, deadline - Date.now())));
                        continue;
                    }

                    const active = registration.active;
                    if (active && active.state === 'activated') {
                        const policy = await askWorkerForPolicy(active, 1200);
                        if (policy && policy.version === REQUIRED_SW_VERSION &&
                            policy.policy === REQUIRED_SW_POLICY) {
                            // Never unlock while an older worker still controls
                            // this tab. A null controller is safe on first install;
                            // a non-null controller must be this verified worker.
                            const controllerReady = await waitForVerifiedController(
                                active,
                                Math.min(1800, Math.max(250, deadline - Date.now()))
                            );
                            const currentController = navigator.serviceWorker.controller;
                            if (!controllerReady || (currentController && currentController !== active)) {
                                await delay(200);
                                continue;
                            }
                            workerReadyForSession = true;
                            verifiedServiceWorker = active;
                            clearOldApplicationCachesInBackground();
                            return true;
                        }
                    }

                    if (!updateRequested) {
                        updateRequested = true;
                        try {
                            await Promise.race([
                                registration.update(),
                                delay(5000)
                            ]);
                        } catch (error) {
                            console.warn('[Circle AI] Service Worker update check will be retried:', error);
                        }
                    }

                    await delay(250);
                }

                console.warn('[Circle AI] The minimal online-first Service Worker is not active yet.');
                return false;
            } catch (error) {
                // Without an existing controller, the site can still operate online
                // in browsers that block Service Workers. Never trust an older
                // controller that could return stale application files.
                if (!navigator.serviceWorker.controller) {
                    console.warn('[Circle AI] Service Worker unavailable; continuing with live online verification only:', error);
                    return true;
                }
                console.warn('[Circle AI] An older Service Worker may still control this page:', error);
                return false;
            }
        })().finally(() => {
            workerSetupPromise = null;
        });

        return workerSetupPromise;
    }

    function clearOldApplicationCachesInBackground() {
        if (!('caches' in window) || typeof window.caches.keys !== 'function') return;
        window.caches.keys().then(names => Promise.all(names
            .filter(name => name.startsWith(LEGACY_CACHE_PREFIX) && name !== REQUIRED_SW_VERSION)
            .map(name => window.caches.delete(name))
        )).catch(error => {
            console.warn('[Circle AI] Old application caches will be cleaned up later:', error);
        });
    }

    function requestBackgroundBrandAssetCaching() {
        const worker = verifiedServiceWorker || navigator.serviceWorker?.controller;
        if (!worker) return;
        try { worker.postMessage({ type: 'CIRCLE_CACHE_BRAND_ASSETS' }); } catch (_) {}
    }

    function warmLocalFontsWithoutBlocking() {
        if (fontsWarmupStarted) return;
        fontsWarmupStarted = true;

        if (!document.fonts || typeof document.fonts.load !== 'function') {
            requestBackgroundBrandAssetCaching();
            return;
        }

        const requiredFonts = [
            ['400 16px "Montserrat"', 'Circle AI BBA 123'],
            ['500 16px "Montserrat"', 'Circle AI BBA 123'],
            ['600 16px "Montserrat"', 'Circle AI BBA 123'],
            ['400 16px "Playfair Display"', 'Circle AI BBA 123'],
            ['500 16px "Playfair Display"', 'Circle AI BBA 123'],
            ['600 16px "Playfair Display"', 'Circle AI BBA 123']
        ];

        // Fonts are warmed only after the app has unlocked. This lets the page
        // finish its normal font requests first, so the Service Worker can reuse
        // the browser HTTP-cache copies rather than downloading them twice.
        Promise.all(requiredFonts.map(([font, sample]) => document.fonts.load(font, sample)))
            .then(() => root.classList.add('circle-fonts-ready'))
            .catch(error => console.warn('[Circle AI] Local fonts will use the browser fallback until available:', error))
            .finally(requestBackgroundBrandAssetCaching);
    }

    function requestFreshBuildReload(serverBuildId) {
        if (!serverBuildId || !PAGE_BUILD_ID) return false;
        const currentUrl = new URL(window.location.href);
        const alreadyReloadedFor = currentUrl.searchParams.get('__circle_build_reload');
        if (alreadyReloadedFor === serverBuildId) return false;

        currentUrl.searchParams.set('__circle_build_reload', serverBuildId);
        window.location.replace(currentUrl.href);
        return true;
    }

    function cleanInternalReloadParameters() {
        const currentUrl = new URL(window.location.href);
        let changed = false;
        for (const key of ['__circle_build_reload', '__circle_sw_reload']) {
            if (currentUrl.searchParams.has(key)) {
                currentUrl.searchParams.delete(key);
                changed = true;
            }
        }
        if (changed && window.history && typeof window.history.replaceState === 'function') {
            window.history.replaceState(window.history.state, document.title, currentUrl.pathname + currentUrl.search + currentUrl.hash);
        }
    }

    async function checkLiveDeployment(requestGeneration, signal) {
        const probeUrl = new URL('./validation.json', document.baseURI);
        probeUrl.searchParams.set('__circle_ping', `${Date.now()}-${requestGeneration}`);

        const response = await fetch(probeUrl.href, {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
            redirect: 'follow',
            headers: {
                'Cache-Control': 'no-cache, no-store',
                'Pragma': 'no-cache'
            },
            signal
        });

        if (!response.ok || response.type === 'opaque') {
            return { reachable: true, valid: false, reason: `Deployment check returned HTTP ${response.status}.` };
        }

        let validation;
        try {
            validation = await response.json();
        } catch (_) {
            return { reachable: true, valid: false, reason: 'The live deployment version file is not valid JSON.' };
        }

        if (requestGeneration !== generation) return { stale: true };

        if (!validation || typeof validation.build_id !== 'string' || !validation.build_id) {
            return { reachable: true, valid: false, reason: 'The live deployment version is missing.' };
        }

        if (validation.service_worker !== REQUIRED_SW_VERSION || validation.policy !== 'strict-online-first') {
            return { reachable: true, valid: false, reason: 'The live deployment policy does not match this application build.' };
        }

        if (validation.build_id !== PAGE_BUILD_ID) {
            const reloaded = requestFreshBuildReload(validation.build_id);
            return { reachable: true, valid: false, outdated: true, reloaded };
        }

        return { reachable: true, valid: true, buildId: validation.build_id };
    }

    function checkConnection(force = false) {
        if (activeCheck && !force) return activeCheck;

        if (activeController) {
            try { activeController.abort(); } catch (_) {}
        }

        if (navigator.onLine === false) {
            if (!isConfirmedOffline || window.__circleInternetAvailable !== false ||
                !root.classList.contains('circle-offline-lock')) {
                markOffline();
            } else {
                hasCompletedConnectionCheck = true;
            }
            return Promise.resolve(false);
        }

        const requestGeneration = ++generation;
        const controller = new AbortController();
        activeController = controller;

        if (window.__circleInternetAvailable !== true && !hasCompletedConnectionCheck) {
            showLockedScreen(false);
        }

        const timeoutId = window.setTimeout(() => {
            try { controller.abort(); } catch (_) {}
        }, PING_TIMEOUT_MS);

        const task = (async () => {
            try {
                const deployment = await checkLiveDeployment(requestGeneration, controller.signal);
                if (requestGeneration !== generation || deployment.stale) return false;

                if (deployment.outdated) {
                    if (!deployment.reloaded) {
                        showLockedScreen(false);
                        console.warn('[Circle AI] This page is older than the live deployment. Reload the page to continue.');
                        scheduleRetry();
                    }
                    return false;
                }

                if (!deployment.valid) {
                    // A valid HTTP response means the server was reached, but the
                    // deployment cannot yet be verified. Keep the preparation text.
                    hasCompletedConnectionCheck = true;
                    isConfirmedOffline = false;
                    showLockedScreen(false);
                    console.warn('[Circle AI] Waiting for a valid live deployment check:', deployment.reason);
                    scheduleRetry();
                    return false;
                }

                hasCompletedConnectionCheck = true;
                isConfirmedOffline = false;
                const wasAlreadyOnline = window.__circleInternetAvailable === true &&
                    root.classList.contains('circle-online-ready') &&
                    !root.classList.contains('circle-offline-lock');
                if (!wasAlreadyOnline) showLockedScreen(false);

                const workerReady = await ensureMinimalServiceWorker();
                if (requestGeneration !== generation) return false;
                if (!workerReady) {
                    showLockedScreen(false);
                    scheduleRetry();
                    return false;
                }

                if (requestGeneration !== generation) return false;
                cleanInternalReloadParameters();
                warmLocalFontsWithoutBlocking();
                markOnline();
                return true;
            } catch (error) {
                if (requestGeneration === generation) {
                    if (navigator.onLine === false || error instanceof TypeError) {
                        // A failed network fetch to the same-origin live version
                        // endpoint means Circle AI cannot reach its server.
                        markOffline();
                    } else {
                        // A timed-out probe is inconclusive. Keep the preparing
                        // message rather than labelling a slow connection offline.
                        hasCompletedConnectionCheck = true;
                        isConfirmedOffline = false;
                        showLockedScreen(false);
                        console.warn('[Circle AI] Startup verification will be retried:', error);
                        scheduleRetry();
                    }
                }
                return false;
            } finally {
                window.clearTimeout(timeoutId);
                if (requestGeneration === generation) {
                    activeController = null;
                    activeCheck = null;
                }
            }
        })();

        activeCheck = task;
        return task;
    }

    window.__circleCheckInternet = checkConnection;
    window.__circleMarkInternetOffline = markOffline;
    window.__circleMarkInternetChecking = () => {
        if (navigator.onLine === false) {
            markOffline();
            return;
        }
        isConfirmedOffline = false;
        showLockedScreen(false);
    };

    document.addEventListener('DOMContentLoaded', () => {
        syncAppInteractivity(window.__circleInternetAvailable !== true);
        if (navigator.onLine === false || isConfirmedOffline) setGateMessage(OFFLINE_MESSAGE);
        else setGateMessage(PREPARING_MESSAGE);
    });

    window.addEventListener('offline', markOffline);
    window.addEventListener('online', () => checkConnection(true));
    window.addEventListener('focus', () => {
        if (!document.hidden) checkConnection(false);
    });
    window.addEventListener('pageshow', () => checkConnection(false));
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkConnection(false);
    });

    // The 8-second heartbeat catches silent connectivity loss while avoiding
    // the high-frequency manifest requests made by the previous 1.5-second loop.
    window.setInterval(() => {
        if (document.hidden) return;
        if (navigator.onLine === false) {
            if (!isConfirmedOffline || window.__circleInternetAvailable !== false ||
                !root.classList.contains('circle-offline-lock')) {
                markOffline();
            }
            return;
        }
        checkConnection(false);
    }, HEARTBEAT_INTERVAL_MS);

    checkConnection(true);
})();
