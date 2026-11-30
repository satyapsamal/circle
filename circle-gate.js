
        // Circle AI is online-only. Keep the app behind the branded lock screen
        // until the live site is reachable AND the active Service Worker has
        // finished refreshing the current cache. Failed asset downloads retain
        // their previous good cached copy.
        (function () {
            const root = document.documentElement;
            const OFFLINE_MESSAGE = 'You’ll need an internet connection to continue.';
            const PREPARING_MESSAGE = 'We’re getting Circle AI ready. Please wait a moment.';
            const REQUIRED_CACHE_VERSION = 'circle-ai-circle-v15';
            root.classList.add('circle-offline-lock', 'circle-connection-checking');
            window.__circleInternetAvailable = false;

            let generation = 0;
            // After the first reachability result, keep the last-known message stable
            // while heartbeat checks retry. This prevents offline/loading text flicker.
            let hasCompletedConnectionCheck = false;
            // The offline message is reserved for a confirmed offline condition.
            // Online startup, cache refresh and font loading always use PREPARING_MESSAGE.
            let isConfirmedOffline = navigator.onLine === false;
            let activeController = null;
            let activeCheck = null;
            let lastSuccessfulCheckAt = 0;
            let cacheRefreshCompleteForSession = false;
            let cacheRefreshPromise = null;
            let fontsReadyForCurrentConnection = false;
            let fontLoadPromise = null;

            function syncAppInteractivity(locked) {
                const app = document.getElementById('app');
                if (!app) return;
                if (locked) app.setAttribute('inert', '');
                else app.removeAttribute('inert');
            }

            function setGateMessage(message) {
                const messageNode = document.getElementById('circle-offline-toast-message');
                if (messageNode) messageNode.textContent = message;
            }

            function showLockedScreen(checking) {
                syncAppInteractivity(true);
                window.__circleInternetAvailable = false;
                root.classList.add('circle-offline-lock');
                root.classList.toggle('circle-connection-checking', Boolean(checking));
                root.classList.remove('circle-online-ready');
                setGateMessage(checking ? PREPARING_MESSAGE : OFFLINE_MESSAGE);
            }

            function markOffline() {
                isConfirmedOffline = true;
                hasCompletedConnectionCheck = true;
                generation += 1;
                cacheRefreshCompleteForSession = false;
                fontsReadyForCurrentConnection = false;
                fontLoadPromise = null;
                if (activeController) {
                    try { activeController.abort(); } catch (_) {}
                }
                activeController = null;
                activeCheck = null;
                showLockedScreen(false);
            }

            function markOnline() {
                isConfirmedOffline = false;
                hasCompletedConnectionCheck = true;
                const wasAlreadyOnline = window.__circleInternetAvailable === true &&
                    root.classList.contains('circle-online-ready');
                lastSuccessfulCheckAt = Date.now();
                window.__circleInternetLastVerifiedAt = lastSuccessfulCheckAt;
                syncAppInteractivity(false);
                window.__circleInternetAvailable = true;
                root.classList.remove('circle-offline-lock', 'circle-connection-checking');
                root.classList.add('circle-online-ready');
                // Fire restoration hooks only when transitioning from locked to online.
                // Heartbeat checks must not repeatedly trigger Learn preloading.
                if (!wasAlreadyOnline) {
                    window.dispatchEvent(new Event('circle:internet-restored'));
                }
            }

            function waitForWorkerState(worker, timeoutMs = 90000) {
                return new Promise(resolve => {
                    if (!worker) return resolve(false);
                    if (worker.state === 'activated') return resolve(true);
                    if (worker.state === 'redundant') return resolve(false);

                    let finished = false;
                    const finish = value => {
                        if (finished) return;
                        finished = true;
                        clearTimeout(timer);
                        worker.removeEventListener('statechange', onStateChange);
                        resolve(value);
                    };
                    const onStateChange = () => {
                        if (worker.state === 'activated') finish(true);
                        else if (worker.state === 'redundant') finish(false);
                    };
                    const timer = setTimeout(() => finish(false), timeoutMs);
                    worker.addEventListener('statechange', onStateChange);
                });
            }

            async function getLatestActiveWorker() {
                if (!('serviceWorker' in navigator)) return null;

                const registration = await navigator.serviceWorker.register('./sw.js', {
                    updateViaCache: 'none'
                });

                // Force a fresh Service Worker script check on each new page visit.
                await registration.update();

                // A newly downloaded worker uses skipWaiting(), but wait for its
                // installation and activation before sending the cache-refresh job.
                let installing = registration.installing;
                if (installing) {
                    const installed = await waitForWorkerState(installing, 120000);
                    if (!installed) return null;
                }

                if (registration.waiting) {
                    registration.waiting.postMessage({ type: 'CIRCLE_SKIP_WAITING' });
                    const activated = await waitForWorkerState(registration.waiting, 120000);
                    if (!activated) return null;
                }

                let active = registration.active;
                if (!active || active.state !== 'activated') {
                    const readyRegistration = await Promise.race([
                        navigator.serviceWorker.ready,
                        new Promise(resolve => setTimeout(() => resolve(null), 120000))
                    ]);
                    active = registration.active || readyRegistration?.active || null;
                }

                return active && active.state === 'activated' ? active : null;
            }

            function askWorkerForCacheStatus(worker) {
                return new Promise(resolve => {
                    if (!worker || typeof MessageChannel === 'undefined') {
                        resolve(null);
                        return;
                    }

                    const channel = new MessageChannel();
                    let finished = false;
                    const timer = setTimeout(() => finish(null), 8000);

                    function finish(result) {
                        if (finished) return;
                        finished = true;
                        clearTimeout(timer);
                        try { channel.port1.close(); } catch (_) {}
                        resolve(result);
                    }

                    channel.port1.onmessage = event => finish(event.data || null);
                    channel.port1.onmessageerror = () => finish(null);

                    try {
                        worker.postMessage({ type: 'CIRCLE_GET_CACHE_STATUS' }, [channel.port2]);
                    } catch (_) {
                        finish(null);
                    }
                });
            }

            function withFontTimeout(promise, timeoutMs, label) {
                return new Promise((resolve, reject) => {
                    const timer = window.setTimeout(
                        () => reject(new Error(`${label} timed out.`)),
                        timeoutMs
                    );
                    Promise.resolve(promise).then(
                        value => {
                            window.clearTimeout(timer);
                            resolve(value);
                        },
                        error => {
                            window.clearTimeout(timer);
                            reject(error);
                        }
                    );
                });
            }

            async function loadAndVerifyCircleLocalFonts(requestGeneration) {
                if (!document.fonts || typeof document.fonts.load !== 'function') {
                    throw new Error('This browser does not support the Font Loading API.');
                }

                if (requestGeneration !== generation || navigator.onLine === false) {
                    throw new Error('Connection changed while preparing fonts.');
                }

                const requiredFonts = [
                    ['400 16px "Montserrat"', 'Circle AI BBA 123'],
                    ['500 16px "Montserrat"', 'Circle AI BBA 123'],
                    ['600 16px "Montserrat"', 'Circle AI BBA 123'],
                    ['400 16px "Playfair Display"', 'Circle AI BBA 123'],
                    ['500 16px "Playfair Display"', 'Circle AI BBA 123'],
                    ['600 16px "Playfair Display"', 'Circle AI BBA 123']
                ];

                // The local CSS defines variable font ranges. Loading each required
                // weight verifies that the browser can use all three app weights.
                const loadedFaces = await withFontTimeout(
                    Promise.all(requiredFonts.map(([font, sample]) => document.fonts.load(font, sample))),
                    20000,
                    'Locally hosted Circle AI font files'
                );

                await withFontTimeout(document.fonts.ready, 12000, 'Browser font readiness');

                if (requestGeneration !== generation || navigator.onLine === false) {
                    throw new Error('Connection changed while verifying local fonts.');
                }

                const allFacesLoaded = loadedFaces.every(faces => Array.isArray(faces) && faces.length > 0);
                const allFontsAvailable = requiredFonts.every(([font, sample]) => document.fonts.check(font, sample));

                if (!allFacesLoaded || !allFontsAvailable) {
                    throw new Error('One or more required Circle AI fonts are not available yet.');
                }

                document.documentElement.classList.add('circle-fonts-ready');
                return true;
            }

            function ensureCircleFontsForConnection(requestGeneration) {
                if (fontsReadyForCurrentConnection) return Promise.resolve(true);
                if (fontLoadPromise) return fontLoadPromise;

                fontLoadPromise = loadAndVerifyCircleLocalFonts(requestGeneration)
                    .then(() => {
                        if (requestGeneration !== generation) return false;
                        fontsReadyForCurrentConnection = true;
                        return true;
                    })
                    .catch(error => {
                        console.warn('[Circle AI] Waiting for locally hosted Montserrat and Playfair Display:', error);
                        return false;
                    })
                    .finally(() => {
                        fontLoadPromise = null;
                    });

                return fontLoadPromise;
            }

            function refreshLatestCacheBeforeUnlock() {
                if (cacheRefreshCompleteForSession) return Promise.resolve(true);
                if (cacheRefreshPromise) return cacheRefreshPromise;

                cacheRefreshPromise = (async () => {
                    try {
                        // The full cache refresh now happens during Service Worker
                        // installation, only when its version changes. On normal
                        // visits this is a lightweight active-worker status check.
                        if (!('serviceWorker' in navigator)) return true;

                        const worker = await getLatestActiveWorker();
                        if (!worker) return false;

                        const status = await askWorkerForCacheStatus(worker);
                        if (!status || status.cacheReady !== true || status.version !== REQUIRED_CACHE_VERSION) {
                            console.warn('[Circle AI] Latest cache is not ready:', status);
                            return false;
                        }

                        cacheRefreshCompleteForSession = true;
                        return true;
                    } catch (error) {
                        console.warn('[Circle AI] Waiting for the latest app cache:', error);
                        return false;
                    }
                })().finally(() => {
                    cacheRefreshPromise = null;
                });

                return cacheRefreshPromise;
            }

            window.__circleRefreshCacheBeforeUnlock = refreshLatestCacheBeforeUnlock;

            function checkConnection(force = false) {
                if (activeCheck && !force) return activeCheck;

                if (activeController) {
                    try { activeController.abort(); } catch (_) {}
                }

                if (navigator.onLine === false) {
                    if (window.__circleInternetAvailable !== false ||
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
                // Show the preparation message on first startup only. Once a failed
                // reachability check has established the offline state, keep the
                // offline message visible during routine retries. A successful ping
                // below will switch back to the preparation message if work is needed.
                if (window.__circleInternetAvailable !== true && !hasCompletedConnectionCheck) {
                    showLockedScreen(true);
                }

                const timeoutId = window.setTimeout(() => {
                    try { controller.abort(); } catch (_) {}
                }, 2200);

                const task = (async () => {
                    try {
                        // A tiny same-origin resource keeps the reachability probe
                        // lightweight. The unique query and no-store options ensure
                        // the Service Worker and HTTP cache cannot satisfy it offline.
                        const pingUrl = new URL('./manifest.json', document.baseURI);
                        pingUrl.searchParams.set('__circle_ping', `${Date.now()}-${requestGeneration}`);

                        const response = await fetch(pingUrl.href, {
                            method: 'GET',
                            cache: 'no-store',
                            credentials: 'same-origin',
                            redirect: 'follow',
                            headers: {
                                'Cache-Control': 'no-cache, no-store',
                                'Pragma': 'no-cache'
                            },
                            signal: controller.signal
                        });

                        if (!response.ok || response.type === 'opaque') {
                            throw new Error('The Circle AI website is not reachable.');
                        }
                        if (response.body) {
                            try { await response.body.cancel(); } catch (_) {}
                        }
                        if (requestGeneration !== generation) return false;
                        isConfirmedOffline = false;
                        hasCompletedConnectionCheck = true;

                        // The live site is reachable again. If cache/font preparation
                        // is still required, the single preparation message is shown.
                        // Do not reveal the app until the newest cache refresh has
                        // finished. The loading screen stays visible for as long
                        // as the current static-resource refresh takes.
                        if (!cacheRefreshCompleteForSession) {
                            showLockedScreen(true);
                            const cacheReady = await refreshLatestCacheBeforeUnlock();
                            if (requestGeneration !== generation) return false;
                            if (!cacheReady) {
                                showLockedScreen(true);
                                return false;
                            }
                        }

                        if (requestGeneration !== generation) return false;

                        // Verify the locally hosted Montserrat and Playfair Display
                        // faces on each fresh connection. Their files are served from
                        // the same-origin Service Worker cache, not Google Fonts.
                        const fontsReady = await ensureCircleFontsForConnection(requestGeneration);
                        if (requestGeneration !== generation) return false;
                        if (!fontsReady) {
                            showLockedScreen(true);
                            return false;
                        }

                        markOnline();
                        return true;
                    } catch (_) {
                        if (requestGeneration === generation) {
                            // A failed live reachability probe establishes the offline
                            // state. markOffline() also resets session cache/font readiness
                            // so reconnecting runs the normal preparation sequence.
                            markOffline();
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

            document.addEventListener('DOMContentLoaded', () => {
                syncAppInteractivity(window.__circleInternetAvailable !== true);
                if (window.__circleInternetAvailable === true) {
                    setGateMessage(PREPARING_MESSAGE);
                } else if (isConfirmedOffline) {
                    // Show the offline message only after the browser reports offline
                    // or a live reachability probe has failed. A completed probe alone
                    // does not mean offline: cache/font preparation is still loading.
                    setGateMessage(OFFLINE_MESSAGE);
                } else {
                    // Every non-offline state uses the single preparation message.
                    setGateMessage(PREPARING_MESSAGE);
                }
            });

            window.addEventListener('offline', markOffline);
            window.addEventListener('online', () => {
                // Keep the offline message until the live ping succeeds. Once the
                // connection is confirmed, the gate switches to PREPARING_MESSAGE
                // while cache and font checks complete.
                checkConnection(true);
            });
            window.addEventListener('focus', () => {
                if (!document.hidden) checkConnection(true);
            });
            window.addEventListener('pageshow', () => checkConnection(true));
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden) checkConnection(true);
            });

            // Continuously verify real reachability while the app is visible.
            // The browser's offline event locks the app immediately when available;
            // this lightweight heartbeat covers mobile browsers that keep
            // navigator.onLine=true after Wi-Fi/internet is lost.
            window.setInterval(() => {
                if (document.hidden) return;
                if (navigator.onLine === false) {
                    if (window.__circleInternetAvailable !== false ||
                        !root.classList.contains('circle-offline-lock')) {
                        markOffline();
                    }
                    return;
                }
                checkConnection(false);
            }, 1500);

            checkConnection(true);
        })();
    