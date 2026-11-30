
        /*******************************************************
         * SERVICE WORKER REGISTRATION
         * Registration and update checks are coordinated by the startup gate.
         * The app remains covered until the active worker refreshes its cache.
         *******************************************************/

        /*******************************************************
         * PWA INSTALLATION LOGIC
         *******************************************************/
        let deferredPrompt = null;
        let installGuideExpanded = false;
        // These preferences live in this browser's storage for this site, so
        // the next visit can restore the appropriate device/browser guidance.
        const CIRCLE_INSTALL_ENV_KEY = 'circle_v2_install_environment_v1';
        const CIRCLE_INSTALL_GUIDE_KEY = 'circle_v2_install_guide_expanded_v1';
        // The browser signals a confirmed installation through appinstalled.
        // This helps a later browser-tab visit remember that the app was installed.
        const CIRCLE_INSTALL_CONFIRMED_KEY = 'circle_v2_pwa_install_confirmed_v1';
        function getInstallGuideStorageKey(environment) { return `${CIRCLE_INSTALL_GUIDE_KEY}_${environment}`; }

        function getInstallStorage(key) {
            try { return localStorage.getItem(key); } catch (_) { return null; }
        }
        function setInstallStorage(key, value) {
            try { localStorage.setItem(key, String(value)); } catch (_) { /* Storage may be disabled. */ }
        }

        window.addEventListener('beforeinstallprompt', (event) => {
            event.preventDefault();
            deferredPrompt = event;
            refreshInstallControls();
            if (document.getElementById('install-modal')?.classList.contains('show')) {
                updateInstallModalContent(installGuideExpanded);
            }
        });

        window.addEventListener('appinstalled', () => {
            deferredPrompt = null;
            setInstallStorage(CIRCLE_INSTALL_CONFIRMED_KEY, 'true');
            refreshInstallControls();
            closeInstallModal();
        });

        function isRunningAsInstalledPWA() {
            return window.matchMedia('(display-mode: standalone)').matches ||
                window.matchMedia('(display-mode: minimal-ui)').matches ||
                window.matchMedia('(display-mode: window-controls-overlay)').matches ||
                window.matchMedia('(display-mode: tabbed)').matches ||
                window.navigator.standalone === true;
        }

        function getInstallDeviceInfo() {
            const ua = navigator.userAgent || '';
            const isIOS = /iPad|iPhone|iPod/i.test(ua) ||
                (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
            const isAndroid = /Android/i.test(ua);
            const isWindows = /Windows NT/i.test(ua);
            const isChromeOS = /CrOS/i.test(ua);
            const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS;
            const isLinux = /Linux/i.test(ua) && !isAndroid && !isChromeOS;
            const isFirefox = /Firefox|FxiOS/i.test(ua);
            const isEdge = /EdgA|EdgiOS|Edg\//i.test(ua);
            const isBrave = Boolean(navigator.brave) || /Brave/i.test(ua);
            const isOpera = /OPR|Opera/i.test(ua);
            const isSamsungInternet = /SamsungBrowser/i.test(ua);
            const isVivaldi = /Vivaldi/i.test(ua);
            const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR|Opera|Android|Brave|SamsungBrowser|Vivaldi/i.test(ua);
            const isChromium = (/Chrome|Chromium|Edg|OPR|Opera|Brave|SamsungBrowser|Vivaldi/i.test(ua) || Boolean(navigator.brave)) && !isIOS;
            let browserName = 'this browser';
            if (isFirefox) browserName = 'Firefox';
            else if (isSafari) browserName = 'Safari';
            else if (isEdge) browserName = 'Microsoft Edge';
            else if (isBrave) browserName = 'Brave';
            else if (isOpera) browserName = 'Opera';
            else if (isSamsungInternet) browserName = 'Samsung Internet';
            else if (isVivaldi) browserName = 'Vivaldi';
            else if (/Chrome|CriOS/i.test(ua)) browserName = 'Chrome';
            else if (/Chromium/i.test(ua)) browserName = 'Chromium';
            const firefoxVersionMatch = ua.match(/(?:Firefox|FxiOS)\/(\d+)/i);
            const firefoxMajorVersion = firefoxVersionMatch ? Number(firefoxVersionMatch[1]) : 0;
            return {
                isIOS, isAndroid, isWindows, isChromeOS, isMac, isLinux,
                isFirefox, isSafari, isChromium, isEdge, isBrave, isOpera,
                isSamsungInternet, isVivaldi, browserName, firefoxMajorVersion
            };
        }

        function getInstallEnvironment() {
            const device = getInstallDeviceInfo();
            const { isIOS, isAndroid, isFirefox, isSafari, isMac, isWindows, isChromeOS, isLinux, isChromium } = device;
            let environment;
            if (isRunningAsInstalledPWA()) {
                setInstallStorage(CIRCLE_INSTALL_CONFIRMED_KEY, 'true');
                environment = 'installed';
            }
            // A newly available native prompt takes priority over a saved marker,
            // allowing the UI to recover if the app was later removed.
            else if (deferredPrompt) environment = 'native';
            else if (getInstallStorage(CIRCLE_INSTALL_CONFIRMED_KEY) === 'true') environment = 'installed-remembered';
            else if (isIOS) environment = 'ios-home-screen';
            else if (isFirefox && isAndroid) environment = 'firefox-android';
            else if (isFirefox) environment = 'firefox-desktop';
            else if (isSafari && isMac) environment = 'safari-dock';
            else if (isSafari) environment = 'safari-manual';
            else if (isChromium && isAndroid) environment = 'chromium-android';
            else if (isChromium) environment = 'chromium-desktop';
            else if (isAndroid) environment = 'android-manual';
            else if (isWindows) environment = 'windows-quick-access';
            else if (isMac) environment = 'mac-quick-access';
            else if (isChromeOS) environment = 'chromeos-quick-access';
            else if (isLinux) environment = 'linux-quick-access';
            else {
                const rememberedEnvironment = getInstallStorage(CIRCLE_INSTALL_ENV_KEY);
                const stableProfiles = [
                    'ios-home-screen', 'safari-dock', 'safari-manual',
                    'firefox-android', 'firefox-desktop', 'chromium-android',
                    'chromium-desktop', 'android-manual', 'windows-quick-access',
                    'mac-quick-access', 'chromeos-quick-access', 'linux-quick-access',
                    'desktop-quick-access'
                ];
                environment = stableProfiles.includes(rememberedEnvironment)
                    ? rememberedEnvironment
                    : 'desktop-quick-access';
            }
            return rememberInstallEnvironment(environment);
        }

        function rememberInstallEnvironment(environment) {
            // Persist only the stable browser/OS profile. Native prompt and
            // installed states are transient signals, not environment profiles.
            if (!['native', 'installed', 'installed-remembered'].includes(environment)) {
                setInstallStorage(CIRCLE_INSTALL_ENV_KEY, environment);
            }
            return environment;
        }

        function refreshInstallControls() {
            const environment = getInstallEnvironment();
            const device = getInstallDeviceInfo();
            const runningInstalledApp = environment === 'installed';
            const rememberedInstalledApp = environment === 'installed-remembered';
            const installed = runningInstalledApp || rememberedInstalledApp;
            const installBtn = document.getElementById('install-btn');
            const moreInstall = document.getElementById('more-install');
            const showFloatingInstall = !installed && (environment === 'native' || environment === 'chromium-android' || environment === 'chromium-desktop');
            if (installBtn) installBtn.classList.toggle('hidden', !showFloatingInstall);
            if (moreInstall) {
                // The standalone app does not need an installation entry. In a
                // browser tab, keep an entry so users can view the remembered state.
                moreInstall.classList.toggle('hidden', runningInstalledApp);
                const label = moreInstall.querySelector('.more-menu-label');
                if (label && rememberedInstalledApp) {
                    label.textContent = 'Circle AI is installed';
                } else if (label && !runningInstalledApp) {
                    const labels = {
                        native: 'Install Circle AI',
                        'chromium-android': 'Install Circle AI',
                        'chromium-desktop': 'Install Circle AI',
                        'ios-home-screen': 'Add to Home Screen',
                        'safari-dock': 'Add Circle AI to Dock',
                        'firefox-android': 'Show Firefox instructions',
                        'firefox-desktop': device.isWindows ? 'Show Firefox app instructions' : 'Save Circle AI for quick access',
                        'android-manual': 'Show installation instructions',
                        'safari-manual': 'Show Safari instructions',
                        'windows-quick-access': 'Save Circle AI to taskbar',
                        'mac-quick-access': 'Save Circle AI for quick access',
                        'chromeos-quick-access': 'Save Circle AI for quick access',
                        'linux-quick-access': 'Save Circle AI for quick access',
                        'desktop-quick-access': device.isWindows ? 'Save Circle AI to taskbar' : 'Save Circle AI for quick access'
                    };
                    label.textContent = labels[environment] || 'Install Circle AI';
                }
            }
        }

        function getInstalledLaunchLocation(device) {
            if (device.isIOS) return 'your Home Screen';
            if (device.isAndroid) return 'your Home Screen or app list';
            if (device.isWindows) return 'the Start menu or Windows taskbar';
            if (device.isMac) return 'the Dock or Applications folder';
            if (device.isChromeOS) return 'the app launcher or shelf';
            if (device.isLinux) return 'the app launcher';
            return 'your device’s app launcher';
        }

        function getInstalledLaunchGuideText(device) {
            const location = getInstalledLaunchLocation(device);
            return `<strong>Recommended way to open the installed app</strong><ol><li>Find the Circle AI icon in ${location}.</li><li>Tap or click that icon to launch the installed app directly.</li><li>For future study sessions, use the device icon rather than a browser bookmark, which may open the website in a separate tab.</li></ol>`;
        }

        function getInstallBenefitText(environment, device, installed = false) {
            if (installed && environment === 'installed') {
                return `Circle AI is already installed and you are using it as an app right now. For future study sessions, launch it from its icon in ${getInstalledLaunchLocation(device)} to go straight back to your BBA resources without searching for the webpage.`;
            }
            if (installed && environment === 'installed-remembered') {
                return `Circle AI appears to have been installed from this browser profile before. For the smoothest experience, launch it from its icon in ${getInstalledLaunchLocation(device)}. If you have removed it, you can install it again from the browser’s app menu.`;
            }
            if (device.isIOS) return 'Keep Circle AI on your Home Screen so your BBA resources are only a tap away. Fewer steps make it easier to get started and return to studying regularly.';
            if (device.isAndroid) return 'Add Circle AI to your Home Screen or app list for quicker access to your BBA resources, with fewer distractions when it is time to study.';
            if (device.isWindows) return 'Keep Circle AI handy on your Windows PC. Open it from Start or the taskbar with fewer steps, so it is easier to focus on your BBA work and keep a steady study routine.';
            if (device.isMac) return 'Keep Circle AI close at hand on your Mac. Open it from your Dock or Applications with fewer steps, making it easier to get back to your BBA resources and study regularly.';
            if (device.isChromeOS) return 'Keep Circle AI close at hand on your Chromebook. Open it from the launcher or shelf with fewer steps and get back to your BBA resources more easily.';
            if (device.isLinux) return 'Keep Circle AI easy to find from your app launcher or browser. Fewer steps can make it easier to return to your BBA resources and maintain a steady study routine.';
            return 'Keep Circle AI easy to find on your device. Fewer steps mean fewer distractions when you sit down to study, making it easier to return to your BBA resources and build a steady routine.';
        }

        function getInstallGuideText(environment, device) {
            const browser = device.browserName || 'your browser';
            if (environment === 'ios-home-screen') {
                if (device.isSafari) return '<strong>On iPhone or iPad in Safari</strong><ol><li>Tap the <strong>Share</strong> button (or page menu, depending on Safari layout).</li><li>Choose <strong>Add to Home Screen</strong>. If you do not see it, scroll down or open <strong>Edit Actions</strong>.</li><li>Leave <strong>Open as Web App</strong> enabled if that option appears, then tap <strong>Add</strong>.</li></ol>';
                return `<strong>On iPhone or iPad in ${browser}</strong><ol><li>Open the browser’s <strong>Share</strong> menu.</li><li>Choose <strong>Add to Home Screen</strong> if it is available, then tap <strong>Add</strong>.</li><li>If the option is missing in this browser, open Circle AI in Safari and follow the same steps there.</li></ol>`;
            }
            if (environment === 'safari-dock') return '<strong>In Safari on Mac</strong><ol><li>Open Circle AI in Safari.</li><li>Choose <strong>File → Add to Dock</strong>.</li><li>Confirm the name and select <strong>Add</strong>.</li><li>Open Circle AI later from the Dock or Applications. If Add to Dock is unavailable, bookmark the page instead.</li></ol>';
            if (environment === 'firefox-android') return '<strong>In Firefox on Android</strong><ol><li>Tap the three-dot menu.</li><li>Choose <strong>Install</strong> or <strong>Add to Home Screen</strong> if offered. Some versions may show <strong>Add to shortcuts</strong> instead.</li><li>Follow the on-screen steps. A shortcut may open Circle AI in Firefox rather than a separate app window.</li></ol>';
            if (environment === 'firefox-desktop' && device.isWindows) return '<strong>In Firefox on Windows</strong><ol><li>If Firefox shows a <strong>web-app icon</strong> in the address bar, select it to add Circle AI as an app.</li><li>Follow the on-screen steps. You can then open it from Start and pin it to the Windows <strong>taskbar</strong> if offered.</li><li>If the web-app icon is not available in your Firefox version, bookmark Circle AI with <strong>Ctrl+D</strong> and optionally pin its tab.</li></ol>';
            if (environment === 'firefox-desktop') {
                const shortcut = device.isMac ? '<strong>⌘D</strong>' : '<strong>Ctrl+D</strong>';
                return `<strong>In Firefox on your computer</strong><ol><li>Bookmark Circle AI with ${shortcut}.</li><li>For quick access, keep Circle AI open in a pinned tab.</li><li>Firefox does not offer the same built-in PWA install flow on this operating system, so these shortcuts are the reliable option.</li></ol>`;
            }
            if (environment === 'chromium-android' || environment === 'android-manual') return `<strong>In ${browser} on Android</strong><ol><li>Tap the browser menu (usually three dots).</li><li>Choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</li><li>Confirm the action. You can reopen Circle AI from your Home Screen or app list.</li></ol>`;
            if (environment === 'chromium-desktop') {
                if (device.isWindows) return `<strong>In ${browser} on Windows</strong><ol><li>Use the <strong>Install Circle AI</strong> button when the browser’s install prompt is available.</li><li>If no prompt opens, select the install icon in the address bar or open the browser menu and choose <strong>Install Circle AI</strong> / <strong>Install page as app</strong>.</li><li>Confirm installation. Then open Circle AI from Start and, if you like, pin it to the Windows <strong>taskbar</strong>.</li></ol>`;
                if (device.isMac) return `<strong>In ${browser} on Mac</strong><ol><li>Use the <strong>Install Circle AI</strong> button if the browser offers its install prompt.</li><li>If not, open the browser menu or address-bar install icon and choose the option to install the site as an app.</li><li>After installing, open Circle AI from your app list or add it to the Dock if the browser offers that option.</li></ol>`;
                if (device.isChromeOS) return `<strong>In ${browser} on Chromebook</strong><ol><li>Select the install icon near the address bar or open the browser menu.</li><li>Choose <strong>Install Circle AI</strong> or <strong>Install app</strong> and confirm.</li><li>Open Circle AI from the launcher; you can pin it to the shelf for quicker access.</li></ol>`;
                return `<strong>In ${browser} on this computer</strong><ol><li>Select the install icon near the address bar or open the browser menu.</li><li>Choose <strong>Install Circle AI</strong> or <strong>Install page as app</strong>, if available, and confirm.</li><li>Open Circle AI from your app launcher. If installation is not offered, bookmark the page for quick access.</li></ol>`;
            }
            if (environment === 'safari-manual') return '<strong>In Safari</strong><ol><li>Open the Share menu.</li><li>Choose <strong>Add to Home Screen</strong> when available.</li><li>If this is a Mac and that option is unavailable, use Safari’s <strong>File → Add to Dock</strong> or bookmark Circle AI.</li></ol>';
            if (device.isWindows) return '<strong>On Windows</strong><ol><li>Bookmark Circle AI with <strong>Ctrl+D</strong> or keep it open in a pinned browser tab.</li><li>If your browser offers an option to install a site as an app, use that option instead.</li><li>After installation, open Circle AI from Start and pin it to the Windows <strong>taskbar</strong> if you prefer.</li></ol>';
            if (device.isMac) return '<strong>On Mac</strong><ol><li>Bookmark Circle AI with <strong>⌘D</strong> or keep it in a pinned browser tab.</li><li>For an app-like window, open Circle AI in Safari and choose <strong>File → Add to Dock</strong> on supported versions.</li></ol>';
            if (device.isChromeOS) return '<strong>On Chromebook</strong><ol><li>Bookmark Circle AI, or open the browser menu and choose the install option if available.</li><li>After installing, open it from the launcher and pin it to the shelf if you want quicker access.</li></ol>';
            if (device.isLinux) return '<strong>On Linux</strong><ol><li>Bookmark Circle AI with <strong>Ctrl+D</strong> or pin the browser tab.</li><li>If your browser offers <strong>Install app</strong> or <strong>Install page as app</strong>, you can use that instead.</li></ol>';
            return '<strong>On your computer</strong><ol><li>Bookmark Circle AI or keep it open in a pinned tab.</li><li>If your browser offers an app installation option, follow its on-screen steps.</li></ol>';
        }

        function updateInstallModalContent(revealGuide = false) {
            const title = document.querySelector('#install-modal .settings-header > span');
            const benefits = document.getElementById('install-benefits');
            const instructions = document.getElementById('install-instructions');
            const button = document.getElementById('pwa-install-btn');
            const fallback = document.getElementById('install-fallback-msg');
            if (!title || !benefits || !instructions || !button || !fallback) return;

            const environment = getInstallEnvironment();
            const device = getInstallDeviceInfo();
            const runningInstalledApp = environment === 'installed';
            const rememberedInstalledApp = environment === 'installed-remembered';
            const installed = runningInstalledApp || rememberedInstalledApp;
            installGuideExpanded = Boolean(revealGuide);
            instructions.hidden = !installGuideExpanded;
            fallback.style.display = 'none';
            fallback.textContent = '';
            button.classList.toggle('hidden', installed);
            button.setAttribute('aria-hidden', installed ? 'true' : 'false');
            button.disabled = installed;

            benefits.textContent = getInstallBenefitText(environment, device, installed);

            if (runningInstalledApp) {
                title.textContent = 'Circle AI is already installed';
                button.dataset.installAction = 'close';
                instructions.hidden = true;
                instructions.innerHTML = '';
                return;
            }

            if (rememberedInstalledApp) {
                title.textContent = 'Circle AI appears to be installed';
                button.dataset.installAction = 'close';
                instructions.innerHTML = getInstalledLaunchGuideText(device);
                instructions.hidden = false;
                return;
            }

            title.textContent = 'Keep Circle AI one tap away.';
            button.dataset.installAction = environment === 'native' ? 'install' : (installGuideExpanded ? 'close' : 'guide');

            if (environment === 'native') {
                button.textContent = 'Install Circle AI';
                instructions.hidden = true;
                instructions.innerHTML = '';
                return;
            }

            const chromiumEnvironment = environment === 'chromium-android' || environment === 'chromium-desktop';
            button.textContent = chromiumEnvironment && !installGuideExpanded
                ? 'Install Circle AI'
                : (installGuideExpanded ? 'Got it' : 'Show me how');
            instructions.innerHTML = getInstallGuideText(environment, device);
            instructions.hidden = !installGuideExpanded;
        }

        function showInstallModal() {
            const modal = document.getElementById('install-modal');
            const previousEnvironment = getInstallStorage(CIRCLE_INSTALL_ENV_KEY);
            const environment = getInstallEnvironment();
            // Remember guide preferences per browser/OS path rather than reusing
            // another device's instructions in this browser profile.
            const scopedGuideChoice = getInstallStorage(getInstallGuideStorageKey(environment)) === 'true';
            const legacyGuideChoice = getInstallStorage(CIRCLE_INSTALL_GUIDE_KEY) === 'true' && previousEnvironment === environment;
            installGuideExpanded = environment !== 'native' && (scopedGuideChoice || legacyGuideChoice);
            updateInstallModalContent(installGuideExpanded);
            modal.classList.remove('hidden');
            void modal.offsetWidth;
            modal.classList.add('show');
        }

        function closeInstallModal() {
            const modal = document.getElementById('install-modal');
            if (modal.classList.contains('show')) {
                modal.classList.remove('show');
                setTimeout(() => { modal.classList.add('hidden'); }, 400);
            }
        }

        async function handleInstallClick() {
            const environment = getInstallEnvironment();
            const installAction = document.getElementById('pwa-install-btn')?.dataset.installAction;

            if (environment === 'installed' || installAction === 'close') {
                closeInstallModal();
                return;
            }

            if (deferredPrompt) {
                const installEvent = deferredPrompt;
                deferredPrompt = null;
                try {
                    installEvent.prompt();
                    const choice = await installEvent.userChoice;
                    setInstallStorage('circle_v2_install_choice_v1', choice?.outcome === 'accepted' ? 'accepted-install' : 'dismissed-native-prompt');
                    setInstallStorage('circle_v2_install_choice_environment_v1', getInstallEnvironment());
                } catch (error) {
                    console.warn('Native installation prompt could not be opened:', error);
                }
                refreshInstallControls();
                closeInstallModal();
                return;
            }

            // Keep this browser/device's guide preference for the next visit.
            setInstallStorage(getInstallGuideStorageKey(environment), 'true');
            updateInstallModalContent(true);
        }

        /*******************************************************
         * 0. CONTENT PROTECTION DETERRENTS (BEST EFFORT)
         * A normal webpage cannot securely prevent a determined user
         * from inspecting client-side HTML/JS in their own browser.
         * These handlers only block common UI gestures/shortcuts.
         *******************************************************/
        (() => {
            const editableSelector = 'input, textarea, [contenteditable="true"]';
            const isEditableTarget = (target) => target instanceof Element && !!target.closest(editableSelector);

            document.addEventListener('contextmenu', (e) => {
                if (!isEditableTarget(e.target)) e.preventDefault();
            }, { capture: true });

            document.addEventListener('selectstart', (e) => {
                if (!isEditableTarget(e.target)) e.preventDefault();
            }, { capture: true });

            document.addEventListener('dragstart', (e) => {
                if (!isEditableTarget(e.target)) e.preventDefault();
            }, { capture: true });

            document.addEventListener('copy', (e) => {
                if (!isEditableTarget(document.activeElement)) e.preventDefault();
            }, { capture: true });

            document.addEventListener('cut', (e) => {
                if (!isEditableTarget(document.activeElement)) e.preventDefault();
            }, { capture: true });

            document.addEventListener('keydown', (e) => {
                const key = String(e.key || '').toLowerCase();
                const mod = e.ctrlKey || e.metaKey;
                const isEditable = isEditableTarget(e.target) || isEditableTarget(document.activeElement);

                // Developer tools / view-source / save-page / print shortcuts.
                if (e.key === 'F12' || e.key === 'F11') {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                if (mod && (
                    key === 'u' ||
                    key === 's' ||
                    key === 'p' ||
                    key === 'j' ||
                    (e.shiftKey && ['i', 'j', 'c'].includes(key))
                )) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }

                // Prevent normal-page copy unless a form field is active.
                if (!isEditable && mod && key === 'c') {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }

                // Block common browser zoom shortcuts. Browser UI menus remain
                // outside webpage control.
                if (mod && ['+', '=', '-', '_', '0'].includes(e.key)) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            }, { capture: true });

            // Block Ctrl/Cmd + wheel zoom where supported.
            document.addEventListener('wheel', (e) => {
                if (e.ctrlKey || e.metaKey) e.preventDefault();
            }, { capture: true, passive: false });

            // Block gesture-based page zoom on browsers that expose it as a gesture event.
            ['gesturestart', 'gesturechange', 'gestureend'].forEach(type => {
                document.addEventListener(type, (e) => e.preventDefault(), { capture: true, passive: false });
            });

            // Reduce long-press image extraction on touch browsers.
            document.addEventListener('touchstart', (e) => {
                const target = e.target;
                if (target instanceof HTMLImageElement || target instanceof SVGElement) {
                    target.style.webkitTouchCallout = 'none';
                }
            }, { capture: true, passive: true });
        })();

        /*******************************************************
         * 1. GOOGLE SHEETS CONFIGURATION
         *******************************************************/
        const GOOGLE_SHEETS_ENDPOINT = "https://script.google.com/macros/s/AKfycbzvEy_y9Hi8bw6Z0LppGaB026sdBw7Qy_Bu8Ie5NLxvQxGMkqv3Cvy1fz9MEuwChvd_/exec";

        /*******************************************************
         * ROBUST PREFERENCE STORAGE
         *******************************************************/
        function setPreference(name, value) {
            // Versioned preference storage intentionally ignores legacy Circle settings.
            const storageKey = "circle_v2_pref_" + name;
            const cookieName = "circle_v2_pref_" + name;
            let date = new Date();
            date.setTime(date.getTime() + (365 * 24 * 60 * 60 * 1000));
            document.cookie = cookieName + "=" + value + "; expires=" + date.toUTCString() + "; path=/; SameSite=Lax";

            try {
                localStorage.setItem(storageKey, value);
            } catch (e) {
                console.warn("localStorage preference write failed.");
            }

            if (getPreference(name) !== value) {
                console.warn("Preference persistence failed for", name);
            }
        }

        function getPreference(name, defaultValue) {
            const storageKey = "circle_v2_pref_" + name;
            const cookieName = "circle_v2_pref_" + name;
            const nameEQ = cookieName + "=";
            const ca = document.cookie.split(';');
            for (let i = 0; i < ca.length; i++) {
                let c = ca[i];
                while (c.charAt(0) === ' ') c = c.substring(1);
                if (c.indexOf(nameEQ) === 0) return c.substring(nameEQ.length);
            }

            try {
                const lsValue = localStorage.getItem(storageKey);
                if (lsValue !== null) {
                    let date = new Date();
                    date.setTime(date.getTime() + (365 * 24 * 60 * 60 * 1000));
                    document.cookie = cookieName + "=" + lsValue + "; expires=" + date.toUTCString() + "; path=/; SameSite=Lax";
                    return lsValue;
                }
            } catch (e) {
                console.warn("localStorage preference read failed.");
            }

            return defaultValue !== undefined ? defaultValue : null;
        }

        /*******************************************************
         * 2. KNOWLEDGE BASE & INTENTS (Hardcoded Local Data)
         *******************************************************/
        /* Ask data is constructed only when the user opens Ask. This keeps the
         * default Learn visit from allocating and indexing the full intent database. */
        let knowledgeBase = null;
        function createKnowledgeBase() {
            return [
            {
                id: 'semester2_practice_quizzes',
                category: 'Semester 2 Assessments',
                suggestionPool: [
                    "What are the new Practice Quiz rules for Semester 2?",
                    "How many Practice Quizzes will each course have?",
                    "Are Semester 2 Practice Quizzes mandatory or graded?"
                ],
                keywords: [
                    'practice quiz', 'practice quizzes', 'four practice quizzes', 'cycle based quiz',
                    'cycle-based quiz', 'quiz after each cycle', 'practice quiz rules',
                    'practice quiz mandatory', 'practice quiz optional', 'practice quiz gpa',
                    'practice quiz marks', 'practice quiz weightage', 'practice quiz 1',
                    'practice quiz 2', 'practice quiz 3', 'practice quiz 4',
                    'quiz after cycle 1', 'quiz after cycle 2', 'quiz after cycle 3', 'quiz after cycle 4'
                ],
                markdown: `### Semester 2: Practice Quizzes\n\nStarting from **Semester 2**, each course will have **four optional Practice Quizzes**, with one quiz at the end of each learning cycle.\n\n<table><thead><tr><th>Practice Quiz</th><th>When it is provided</th></tr></thead><tbody><tr><td>Practice Quiz 1</td><td>After Cycle 1</td></tr><tr><td>Practice Quiz 2</td><td>After Cycle 2</td></tr><tr><td>Practice Quiz 3</td><td>After Cycle 3</td></tr><tr><td>Practice Quiz 4</td><td>After Cycle 4</td></tr></tbody></table>\n\n**Important points:**\n- These quizzes are meant for practice and feedback.\n- They carry **0% weight in GPA calculation**.\n- All four are optional. Only the Mid-Term and End-Term Examinations remain mandatory components of the assessment structure.\n- Practice Quizzes 1 and 2 remain open until one day before the Mid-Term Examination. Practice Quizzes 3 and 4 remain open until one day before the End-Term Examination.\n- Their format is intended to help students become familiar with the assessment pattern. Faculty may also provide additional practice questions.\n\nThe notice says the new Practice Quizzes replace the existing Quiz 1 and Quiz 2 requirements. The separate Semester 2 calendar also lists dated Quiz 1 and Quiz 2 online assessments. Those two calendar entries are therefore flagged for confirmation in the relevant date responses.\n\nWould you like me to show the important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'harvard_manage_mentor_modules',
                category: 'Professional Dimension',
                suggestionPool: [
                    "Which Harvard ManageMentor modules are mandatory?",
                    "What is the Harvard ManageMentor completion deadline?",
                    "Do I need to submit a Harvard certificate?"
                ],
                keywords: [
                    'harvard managementor', 'harvard manage mentor', 'harvard business publishing',
                    'harvard certificate', 'harvard modules', 'writing skills module',
                    'presentation skills module', 'professional dimension', 'coursepack',
                    'manage mentor deadline', 'harvard deadline', 'harvard completion',
                    'harvard mandatory', 'harvard compulsory', 'harvard course required',
                    'harvard courses required', 'harvard modules mandatory', 'harvard modules compulsory',
                    'are harvard courses mandatory', 'do i need to complete harvard courses',
                    'harvard login', 'harvard course url'
                ],
                markdown: `### Harvard ManageMentor: Year 1 Modules\n\nAs part of the **Professional Dimension** of the Year 1 BBA Programme, students are required to complete two professional development modules from **Harvard ManageMentor (Harvard Business Publishing)**. These modules focus on practical skills and professional readiness.\n\n<table><thead><tr><th>Module</th><th>What it helps you develop</th></tr></thead><tbody><tr><td><strong>Writing Skills</strong></td><td>Clear, structured and professional written communication, including organisation, drafting and revision.</td></tr><tr><td><strong>Presentation Skills</strong></td><td>Confidence and clarity while presenting ideas through structured storytelling and effective visual and verbal delivery.</td></tr></tbody></table>\n\n**Completion requirements:**\n- Both modules are **mandatory for all Year 1 students**.\n- Complete them by **15 December 2026**.\n- They are non-credit-bearing and do not contribute to academic grades, Annual GPA, Annual NPE or Annual Aggregate Marks.\n- Completion is recorded as **Completed** when the prescribed requirements are fulfilled, or **NVA** when there is no valid participation or completion record.\n- You do not need to submit a certificate or separately inform the BBA Programme Office. The office will verify completion through reports shared by Harvard.\n\n**How to access:** Open the [Harvard ManageMentor course link](https://hbsp.harvard.edu/import/1472975), select **Access Coursepack**, and sign in using the access details shared through the official programme communication. You do not need to register for a new account.\n\nFor your security, Circle AI does not display or store the login credentials from the programme email.\n\nWould you like help understanding the two modules or their completion requirements?`
            },
            {
                id: 'semester2_start_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When does Semester 2 begin?"],
                keywords: [
                    'when does semester 2 begin', 'when does semester two begin',
                    'semester 2 start date', 'semester two start date', 'semester begins',
                    'semester 2 begins', 'classes commence semester 2', 'semester 2 commencement',
                    'january 4 2027', 'january 04 2027', '4 january 2027', '04 january 2027'
                ],
                markdown: `### Semester 2: Start Date\n\nThe Semester 2 schedule lists **4 January 2027** as the beginning of the semester. Classes commence and course content release begins on that date.\n\n### Note\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_masterclass_content_dates',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When are Semester 2 Master Classes and course contents released?"],
                keywords: [
                    'master class schedule', 'master classes schedule', 'masterclass schedule',
                    'live sessions schedule', 'live session dates semester 2', 'weekly course content',
                    'course content release', 'content release schedule', 'when are master classes',
                    'when are semester 2 master classes', 'semester 2 master classes', 'course contents released',
                    'when do live sessions begin', 'semester 2 live sessions', 'semester 2 content release'
                ],
                markdown: `### Master Classes, Live Sessions and Content Release\n\nThe schedule runs from **4 January to 30 April 2027**. Weekly course content is released as per the schedule during this period.\n\n### Note\n\n- These dates are **tentative and may change**. Please check the latest official programme communication.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_quiz1_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When is Quiz 1 scheduled for Semester 2?"],
                keywords: [
                    'when is quiz 1', 'quiz 1 date', 'date of quiz 1', 'quiz one date',
                    'first online assessment date', 'first online assessment semester 2',
                    'quiz 1 january', 'quiz 1 2027', 'january 31 2027', 'january 31st 2027'
                ],
                markdown: `### Semester 2: Quiz 1 Date\n\nThe Semester 2 calendar lists **Quiz 1 on 31 January 2027**. It is described as the first online assessment for all five courses (Month 2).\n\n### Notes\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n\n**Please note:** The separate Practice Quiz update says the new optional, cycle-based Practice Quizzes replace the existing Quiz 1 and Quiz 2 requirements. The calendar still lists this Quiz 1 date, so the supplied notices do not clarify whether this entry remains applicable after the update. Please confirm the latest assessment status through the official programme communication.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_midterm_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When is the Semester 2 Mid-Term Examination?"],
                keywords: [
                    'when is the mid term', 'when is midterm', 'mid term examination date',
                    'mid-term examination date', 'mid term exam date', 'mid-term exam date', 'midterm exam date',
                    'when is the semester 2 mid-term', 'when is the semester 2 mid term',
                    'semester 2 midterm examination', 'semester 2 mid-term examination', 'semester 2 mid term examination',
                    'semester 2 midterm date', 'semester 2 mid-term date',
                    'march 7 2027', 'march 07 2027', '7 march 2027', '07 march 2027'
                ],
                markdown: `### Semester 2: Mid-Term Examination\n\nThe Mid-Term Examination is scheduled for **7 March 2027***. The calendar describes it as a **centre-based, in-person examination** for all five courses (Month 3).\n\n### Notes\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n- The asterisk appears beside the date in the supplied calendar, but no explanation for it was included in the screenshot.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_quiz2_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When is Quiz 2 scheduled for Semester 2?"],
                keywords: [
                    'when is quiz 2', 'quiz 2 date', 'date of quiz 2', 'quiz two date',
                    'second online assessment date', 'second online assessment semester 2',
                    'quiz 2 april', 'quiz 2 2027', 'april 4 2027', 'april 04 2027'
                ],
                markdown: `### Semester 2: Quiz 2 Date\n\nThe Semester 2 calendar lists **Quiz 2 on 4 April 2027**. It is described as the second online assessment for all five courses (Month 4).\n\n### Notes\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n\n**Please note:** The separate Practice Quiz update says the new optional, cycle-based Practice Quizzes replace the existing Quiz 1 and Quiz 2 requirements. The calendar still lists this Quiz 2 date, so the supplied notices do not clarify whether this entry remains applicable after the update. Please confirm the latest assessment status through the official programme communication.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_endterm_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When is the Semester 2 End-Term Examination?"],
                keywords: [
                    'when is the end term', 'when is endterm', 'end term examination date',
                    'end-term examination date', 'end term exam date', 'end-term exam date', 'endterm exam date',
                    'when is the semester 2 end-term', 'when is the semester 2 end term',
                    'semester 2 endterm examination', 'semester 2 end-term examination', 'semester 2 end term examination',
                    'semester 2 endterm date', 'semester 2 end-term date',
                    'may 9 2027', 'may 09 2027', '9 may 2027', '09 may 2027'
                ],
                markdown: `### Semester 2: End-Term Examination\n\nThe End-Term Examination is scheduled for **9 May 2027***. The calendar describes it as a **centre-based, in-person examination** for all five courses (Month 5).\n\n### Notes\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n- The asterisk appears beside the date in the supplied calendar, but no explanation for it was included in the screenshot.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_end_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When does Semester 2 end?"],
                keywords: [
                    'when does semester 2 end', 'when does semester two end',
                    'semester 2 end date', 'semester 2 ends', 'end of semester 2',
                    'semester concludes', 'may 9 2027 semester end', 'semester ends may 9'
                ],
                markdown: `### Semester 2: End Date\n\nThe calendar lists **9 May 2027** as the end of Semester 2. Results processing begins from this date.\n\n### Note\n\n- This date is **tentative and may change**. Please check the latest official programme communication.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_results_date',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["When will Semester 2 results be declared?"],
                keywords: [
                    'when are semester 2 results', 'when will semester 2 results',
                    'when will semester 2 result be declared', 'semester 2 results declared',
                    'semester 2 result date', 'semester 2 results date', 'semester two result date',
                    'results declaration date', 'when will results be declared',
                    'semester 2 result declaration', 'result date semester 2', 'result kab aayega semester 2'
                ],
                markdown: `### Semester 2: Results Declaration\n\nThe results declaration date is marked **To Be Decided** in the supplied Semester 2 calendar. The calendar notes that result processing begins when the semester ends on **9 May 2027**. No confirmed result declaration date is provided.\n\n### Note\n\n- The results declaration date has **not yet been announced**. Please check the latest official programme communication for updates.\n\nWould you like all important Semester 2 dates in one table? Ask: **Show all important Semester 2 dates.**`
            },
            {
                id: 'semester2_all_dates',
                category: 'Semester 2 Important Dates',
                suggestionPool: ["Show all important Semester 2 dates."],
                keywords: [
                    'show all important semester 2 dates', 'all important semester 2 dates',
                    'all important dates for semester 2', 'important dates for semester 2',
                    'all important dates in semester 2', 'semester 2 important dates', 'semester 2 key dates',
                    'all semester 2 dates', 'semester 2 dates table', 'semester 2 full schedule', 'semester 2 complete schedule',
                    'semester 2 calendar', 'semester 2 schedule', 'important dates semester 2',
                    'semester two important dates', 'semester two schedule', 'all dates for semester 2'
                ],
                markdown: `### Semester 2: Important Dates at a Glance

Here is the schedule shared for Semester 2 across all five courses.

<table><thead><tr><th>Event</th><th>Date</th><th>Details</th></tr></thead><tbody><tr><td>Semester Begins</td><td>January 04, 2027</td><td>Classes commence and course content release begins</td></tr><tr><td>Master Class, Live Sessions and Content Release</td><td>January 04 to April 30, 2027</td><td>Weekly course content released as per schedule</td></tr><tr><td>Quiz 1</td><td>January 31, 2027</td><td>First online assessment (Month 2), all five courses</td></tr><tr><td>Mid-Term Examination</td><td>March 07, 2027*</td><td>Centre-based, in-person examination (Month 3), all five courses</td></tr><tr><td>Quiz 2</td><td>April 04, 2027</td><td>Second online assessment (Month 4), all five courses</td></tr><tr><td>End-Term Examination</td><td>May 09, 2027*</td><td>Centre-based, in-person examination (Month 5), all five courses</td></tr><tr><td>Semester Ends</td><td>May 09, 2027</td><td>End of Semester 2; results processing begins</td></tr><tr><td>Results Declaration</td><td>To Be Decided</td><td>Semester 2 result</td></tr></tbody></table>

### Important clarification: Quiz 1 and Quiz 2

- The separate Practice Quiz notice says the four new optional, cycle-based Practice Quizzes replace the existing Quiz 1 and Quiz 2 requirements.
- However, the Semester 2 calendar still lists Quiz 1 and Quiz 2 as online assessments on the dates shown above.
- The supplied notices do not explain how these entries align. Please confirm their latest status through official programme communication.

### Notes

- **The dates in the supplied Semester 2 calendar are tentative and may change.** Please follow the latest official programme communication for confirmation.
- The asterisks beside the Mid-Term and End-Term dates appear in the supplied calendar, but no explanation for them was provided.
- The Semester 2 results declaration date is **To Be Decided**.

Would you like details about any particular date or assessment?`
            },
            {
                id: 'what_is_circle',
                category: 'Circle AI Tool',
                suggestionPool: [
                    "What is Circle AI?",
                    "Who developed Circle AI?",
                    "what does circle do?",
                    "circle kisne banaya hai?"
                ],
                keywords: [
                    'what is circle', 'what is Circle', 'circle kya hai', 'circle kya h', 'circle kya karta hai', 'what does circle do', 
                    'what is the circle', 'tell me about circle', 'about circle', 'circle assistant', 'circle bba assistant', 'bba assistant', 
                    'virtual bba assistant', 'who made circle', 'who developed circle', 'circle developer', 'circle founder', 'circle creator', 
                    'circle kisne banaya', 'circle kisne create kiya', 'circle kisne banaya hai', 'circle ka developer kaun hai', 'circle developer kaun hai', 
                    'who created circle', 'who is the developer of circle', 'who built circle', 'circle made by', 'circle developed by'
                ],
                markdown: `### What is Circle AI?\n\n**Circle AI** is a free, 24×7 virtual BBA assistant built specifically for BBA students.\n\nCircle AI is a TOOL made by the **BBA Circle Community**.\n\nIts developer is <a href="https://www.linkedin.com/in/satyaprakashsamal/" target="_blank" rel="noopener noreferrer" style="color: #ffffff; text-decoration: underline; font-weight: bold;">Satya Prakash Samal</a>.\n\nThink of Circle AI as a single place where a student can ask how the BBA Programme works, instead of searching through WhatsApp groups, LMS discussions, emails, and old messages.\n\nCircle AI can help with things such as:\n\n- What to study and what is included in the syllabus\n- Mid-semester and end-semester syllabus\n- Passing marks and examination criteria\n- Assignment and assessment information\n- Important academic deadlines\n- LMS-related information\n- Programme updates and announcements\n- Operational and common BBA queries\n- Study resources and other useful information\n\n**No sign-up. No subscription. Free forever. Available 24×7.**\n\nWebsite:\n[https://shorturl.at/APPeS](https://shorturl.at/APPeS)`
            },
            {
                id: 'parent_campus_visit',
                category: 'Campus Visit',
                suggestionPool: [
                    "Can my parents visit campus?",
                    "How much notice is needed for a campus visit?",
                    "parents ke saath campus visit kar sakte hain?",
                    "Parent permission for campus visit"
                ],
                keywords: [
                    'Campus visit', 'Parent visit', 'Parents visiting campus', 'Can parents visit campus', 'Parent permission', 'Campus entry with parents', 
                    'Visit campus with parents', 'Parents campus visit', 'Parents allowed on campus', 'Can my parents come', 'Can parents enter', 
                    'Campus visit permission', 'Management permission', 'Permission to visit campus', '48 hours permission', '48 hour permission', 
                    'parent visit rules', 'campus visit rules', 'visit IIM Udaipur', 'campus visit with parent', 'parents ke saath campus visit', 
                    'parents ke sath campus jaana', 'parents campus aa sakte hain', 'parents ko campus mein allow hai', 'parents campus ja sakte hain', 
                    'campus visit ka permission', 'management se permission', '48 hours pehle permission', '2 din pehle permission', 
                    'parents ko kaise la sakte hain', 'mom', 'dad', 'mother', 'father', 'parents', 'family', 'maa', 'papa', 'mummy', 
                    'parents ke saath', 'parents ke sath', 'Can I visit campus with my parents'
                ],
                markdown: `### Campus Visit & Parents\n\n{{Name}}, for regular working days, students who want to visit the campus with their parents need to obtain permission from management at least **48 hours in advance**.\n\nFor **BBA Connect**, parents will **not be allowed to visit the campus** as part of the event.`
            },
            {
                id: 'student_wellbeing',
                category: 'Dream Labs',
                suggestionPool: [
                    "I feel anxious",
                    "How to handle exam stress?",
                    "I feel overwhelmed",
                    "Need a break from studying",
                    "I feel stressed out",
                    "I am panicking",
                    "Feeling very sad",
                    "Need some motivation"
                ],
                keywords_severe: [
                    'self harm', 'self-harm', 'hurt myself', 'hurting myself', 'harm myself', 'cut myself', 'cutting myself', 
                    'want to hurt myself', 'khud ko hurt', 'khud ko nuksan', 'khud ko harm', 'khud ko hurt karna', 'khud ko nuksan pahuchana', 
                    'suicide', 'suicide thoughts', 'suicidal thoughts', 'want to die', 'i want to die', 'wanna die', 
                    'kill myself', 'want to kill myself', 'end my life', 'ending my life', 'end it all', 'marna hai', 'mar jana hai', 
                    'marna chahta hu', 'marna chahti hu', 'khud ko maarna', 'khud ko marna', 'zindagi khatam', 'life khatam karni hai', 
                    'suicde', 'suicid', 'suicide thought', 'suicidal thought', 'selfharm', 'cant live', 'cant go on', 'dont want to live', 
                    'dont wanna live', 'dont want live', 'wish i was dead', 'i wish i was dead', 'wish i were dead', 'i wish i could die', 
                    'wish i could die', 'i want to be dead', 'i wanna be dead', 'want to be dead', 'better off dead', 'everyone would be better without me', 
                    'nobody would miss me', 'no one would miss me', 'they would not miss me', 'i don\'t want to be here', 'i dont want to be here', 
                    'i don\'t want to exist', 'i dont want to exist', 'i don\'t want to live anymore', 'i dont want to live anymore', 
                    'i don\'t wanna live anymore', 'i dont wanna live anymore', 'i can\'t go on', 'i cant go on', 'i can\'t do this anymore', 
                    'i cant do this anymore', 'i want everything to end', 'i want it all to end', 'i just want it to end', 'life isn\'t worth it', 
                    'life is not worth it', 'life not worth living', 'no point living', 'no point in living', 'tired of living', 'tired of life', 
                    'done with life', 'done with everything', 'want to disappear', 'i want to disappear', 'wish i could disappear', 
                    'wish i wasn\'t here', 'wish i werent here', 'mar jana chahta hu', 'mar jana chahti hu', 'kaash main mar jata', 
                    'kaash main mar jaati', 'kaash mai mar jata', 'kaash mai mar jaati', 'kaash main zinda nahi hota', 'kaash main zinda nahi hoti', 
                    'jeena nahi hai', 'jeena nahi chahta', 'jeena nahi chahti', 'ab jeena nahi hai', 'zindagi nahi jeeni', 'zindagi khatam karni hai', 
                    'sab khatam karna hai', 'sab kuch khatam karna hai', 'marne ka mann hai', 'marne ka man hai', 'marne ka mann kar raha hai', 
                    'marne ka man kar raha hai', 'khud ko khatam karna', 'khud ko nuksaan', 'kash main mar jata', 'kash mai mar jata', 'i am done with life'
                ],
                keywords_general: [
                    'need a break from studying', 'need some motivation', 'need motivation', 'exam motivation',
                    'depression', 'depressed', 'depress', 'feeling depressed', 'i am depressed', 'im depressed', 'very depressed', 
                    'really depressed', 'sad', 'very sad', 'feeling sad', 'really sad', 'lonely', 'feeling lonely', 'alone', 'i feel alone', 
                    'i feel lonely', 'empty', 'emotionally empty', 'hopeless', 'hopelessness', 'no hope', 'nothing matters', 'nothing feels right', 
                    'feeling lost', 'lost in life', 'depression mein', 'depression me', 'depression ho raha hai', 'depression ho rha hai', 
                    'depressed hu', 'depressed hoon', 'main depressed hu', 'mai depressed hu', 'mann udaas hai', 'man udaas hai', 'bahut udaas', 
                    'bohot udaas', 'akela', 'akeli', 'akela feel ho raha hai', 'akela feel kar raha hu', 'akela feel kar rahi hu', 'mann nahi lag raha', 
                    'bahut pareshaan', 'bohot pareshaan', 'life difficult lag rahi hai', 'sab kuch difficult lag raha hai', 'anxiety', 'anxious', 
                    'feeling anxious', 'feel anxious', 'i feel anxious', 'i am anxious', 'im anxious', 'i\'m anxious', 'very anxious', 'really anxious', 
                    'so anxious', 'too anxious', 'extremely anxious', 'my anxiety', 'i have anxiety', 'my anxiety is bad', 'anxiety attack', 
                    'anxiety attacks', 'panic', 'panicking', 'panic attack', 'panic attacks', 'feeling panicked', 'i feel panicked', 'nervous', 
                    'very nervous', 'feeling nervous', 'nervousness', 'restless', 'uneasy', 'worried', 'worrying', 'constant worry', 'overthinking', 
                    'overthink', 'overthinking too much', 'cant stop thinking', 'can\'t stop thinking', 'anxiety ho rahi hai', 'anxiety ho raha hai', 
                    'anxiety ho rha hai', 'anxious hu', 'anxious hoon', 'main anxious hu', 'mai anxious hu', 'bahut anxious', 'bohot anxious', 
                    'bahut anxiety', 'bohot anxiety', 'mujhe anxiety ho rahi hai', 'mujhe anxiety ho raha hai', 'mujhe anxiety ho rha hai', 
                    'panic ho raha hai', 'panic ho rhi hai', 'panic ho rha hai', 'bahut tension', 'bohot tension', 'bahut stress', 'bohot stress', 
                    'exam ki tension', 'exam ko lekar tension', 'exam ke wajah se tension', 'exam ki wajah se anxiety', 'exam ko lekar anxiety', 
                    'exam ka pressure', 'exam ke pressure mein', 'mann bahut pareshaan hai', 'dimag bahut chal raha hai', 'bahut overthink kar raha hu', 
                    'bahut overthink kar rahi hu', 'stress', 'stressed', 'very stressed', 'too much stress', 'extreme stress', 'exam stress', 
                    'academic stress', 'student stress', 'study stress', 'pressure', 'too much pressure', 'feeling pressured', 'overwhelmed', 
                    'overwhelming', 'burnout', 'burnt out', 'mentally exhausted', 'emotionally exhausted', 'anxeity', 'anxity', 'depresion', 
                    'depresed', 'cant cope', 'i cant handle this', 'handle nahi ho raha', 'handle nhi ho raha', 'sab kuch difficult lag raha hai', 
                    'bahut pressure hai', 'bohot pressure hai', 'life difficult hai', 'life is difficult', 'give up', 'giving up', 'i want to give up', 
                    'mann nahi kar raha', 'jeene ka mann nahi', 'life nahi chahiye', 'emotionally drained', 'mentally drained', 'feeling broken', 
                    'feeling helpless', 'helpless', 'not coping', 'struggling mentally', 'mental struggle', 'bad mental health', 'not feeling okay', 
                    'i\'m not okay', 'im not okay', 'feel terrible', 'feeling terrible', 'feeling horrible', 'feeling low', 'feeling down', 
                    'mann pareshaan hai', 'man pareshaan hai', 'akeli feel ho rahi hai', 'akeli feel kar rahi hu', 'mental pressure', 'mental stress', 
                    'dimag kharab ho raha hai', 'scared', 'afraid', 'mentally tired', 'mujhe depression feel ho raha hai'
                ],
                markdown_severe: `{{Name}}, I'm really sorry you're going through this. I'm glad you said something.\n\nPlease don't stay alone with this right now. Move toward a trusted person nearby and tell them clearly that you're not feeling safe. If you have access to anything you could use to hurt yourself, move away from it and ask someone you trust to stay with you.\n\nIf you are in immediate danger, call **112** in India or go to the nearest emergency department.\n\nYou can also contact **Tele-MANAS at 14416** for mental-health support.\n\nYou do not have to figure everything out right now. Focus only on getting through this moment with another person beside you.\n\nAs an optional peer community, you can also join <a href="https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My" target="_blank" rel="noopener noreferrer" style="color: #ffffff; text-decoration: underline; font-weight: bold;">BBA Circle</a>.`,
                markdown_general: `{{Name}}, take a moment. You don't have to figure everything out at once.\n\nIf you can, step away from the pressure for a few minutes, take a few slow breaths, and talk to someone you trust.\n\nIf you'd like, you can also try a short breathing exercise with Dream Labs below.`
            },
            {
                id: 'question_pattern',
                category: 'Question Pattern',
                suggestionPool: [
                    "What is the exam question pattern?",
                    "paper ka pattern kya hai?",
                    "end sem mein MCQ honge?",
                    "MCQ aur MSQ dono honge kya?",
                    "exam difficulty kaisi hogi?"
                ],
                keywords: [
                    'question pattern', 'exam pattern', 'paper pattern', 'exam format', 'question format', 'mid sem pattern', 'midterm pattern', 
                    'mid term pattern', 'exam mein kya aayega', 'exam me kya aayega', 'paper mein kya hoga', 'paper me kya hoga', 'questions kaise honge', 
                    'questions kis type ke honge', 'question kis type ka hoga', 'paper kis type ka hoga', 'mcq', 'mcqs', 'multiple choice', 
                    'multiple choice questions', 'objective questions', 'objective type', 'exam questions', 'exam question type', 'mid sem questions', 
                    'mid sem question pattern', 'midterm questions', 'midterm question pattern', 'paper pattern kya hai', 'paper ka pattern kya hai', 
                    'exam ka pattern kya h', 'exam kaise hoga', 'exam difficulty', 'difficulty kaisi hogi', 'paper difficulty', 'question difficulty', 'questions ka pattern', 'question ka pattern', 'kitne type ke questions', 'mcq honge kya', 
                    'msq', 'mqs', 'msqs', 'multiple select questions', 'multiple selection questions',
                    'msq honge kya', 'mcq aur msq', 'mcq msq', 'multiple choice aur multiple selection', 'multiple choice and multiple selection',
                    'end term question pattern', 'end-term question pattern', 'end semester question pattern', 'end sem question pattern',
                    'end term exam pattern', 'end-term exam pattern', 'end semester exam pattern', 'end sem exam pattern',
                    'end sem mein mcq honge', 'end sem me mcq honge', 'end term mein mcq honge', 'end term me mcq honge',
                    'end sem mein msq honge', 'end term mein msq honge', 'end semester difficulty', 'end term difficulty'
                ],
                markdown: `### Question Pattern\n\n{{Name}}, the examination will consist of:\n\n- **Multiple Choice Questions (MCQs)**\n- **Multiple Select Questions (MSQs)**\n\nMCQs generally require the student to select the correct option from the choices provided.\n\nMSQs may require the student to select more than one correct option.\n\nThe overall difficulty may range from **Moderate → Hard**.`
            },
            {
                id: 'msq_marking_scheme',
                category: 'MSQ Marking Scheme',
                suggestionPool: [
                    "What is the MSQ marking scheme?",
                    "How are Multiple Select Questions marked?",
                    "Can I get partial marks in MSQ?",
                    "What happens when an incorrect option is selected in an MSQ?",
                    "How are marks awarded when all correct options are selected in an MSQ?"
                ],
                keywords: [
                    'msq marking scheme', 'msq marks', 'msq marking', 'msq scoring', 'msq score', 'msq evaluation',
                    'msq assessment', 'msq partial marking', 'msq partial marks', 'msq marking rules', 'msq marking criteria',
                    // Standalone wording used in short prompts such as "partial marking?".
                    'partial marking', 'partial marks', 'partial marking scheme',
                    'partial marking scheme for msq', 'partial marking scheme of msq',
                    'partial marking scheme for multiple select questions',
                    'partial marking scheme for multiple selection questions',
                    'partial marking scheme of multiple select questions',
                    'partial marks in msq', 'partial marks for msq',
                    'msq scoring criteria', 'msq marks calculation', 'msq marking pattern', 'msq marks awarded',
                    'partial marking in msq', 'partial marks in msq', 'partial marks for msq', 'partial marking scheme for msq',
                    'marking scheme for msq', 'marking scheme of msq', 'multiple select question marking scheme',
                    'multiple select questions marking scheme', 'multiple selection question marking scheme',
                    'multiple selection questions marking scheme', 'multiple select question partial marks',
                    'multiple select questions partial marks', 'multiple selection partial marking',
                    'marking of multiple select questions', 'how are msq marked', 'how is msq marked',
                    'how are multiple select questions marked', 'how is multiple selection marked',
                    'how msq marks are awarded', 'how marks are given in msq', 'marks awarded for msq',
                    'marks awarded in multiple select questions', 'one correct option selected',
                    'only one correct option selected', 'one correct option without incorrect option',
                    'one correct no wrong option', 'correct option no incorrect selected',
                    'incorrect option selected', 'incorrect option is selected', 'even one incorrect option is selected',
                    'all correct options are selected', 'wrong option selected', 'one wrong option selected',
                    'even one incorrect option', 'any incorrect option', 'zero marks for wrong option',
                    'no marks if wrong option', 'full marks in msq', 'partial marks if one correct',
                    'all correct options selected', 'select all correct options', 'all right options selected',
                    'multiple response question marking', 'multiple response questions marking',
                    'multiple answer question marking', 'multiple answers questions marks',
                    'choose all that apply marking', 'select all that apply marking',
                    'select multiple options marking', 'multiple options question scoring',
                    'multiple option questions marking scheme', 'multi select marking',
                    'multi-select marking scheme', 'multi select questions marking',
                    'multiselect question marking', 'multiselect question scoring',
                    'multiple correct answers scoring', 'multiple correct options marking',
                    'msq ka marking scheme', 'msq ki marking scheme', 'msq kaise check hota hai',
                    'msq me marking kaise hoti hai', 'msq mein marking kaise hoti hai',
                    'msq me partial marks milte hain', 'msq mein partial marks milenge',
                    'msq me kitne marks milenge', 'msq mein kitne marks milte hain',
                    'ek sahi option select karne par marks', 'ek correct option select karne par marks',
                    'galat option select karne par marks', 'wrong option select karne par marks',
                    'sabhi sahi options select karne par marks', 'saare correct options select karne par marks',
                    'ek wrong option par zero marks', 'kya msq me partial marking hai',
                    'kya msq mein partial marks milenge', 'multiple select ka marking scheme',
                    'multiple selection ka marking scheme', 'multiple option questions ki marking',
                    'partial marks in multiple select questions', 'partial marks for multiple select questions',
                    'partial marks in multiple selection questions', 'partial marks for multiple selection questions',
                    'marking scheme for multiple select questions', 'marking scheme of multiple select questions',
                    'marking scheme for multiple selection questions', 'marking scheme of multiple selection questions',
                    'partial marking for multiple select questions', 'partial marking for multiple selection questions',
                    'msq partial', 'partial marks msq', 'partial marking msq', 'multiple select scoring rules',
                    'select multiple answers marking scheme', 'select all that apply scoring scheme',
                    'choose all correct options marking scheme', 'how many marks for one correct option in msq',
                    'one correct choice only msq', 'one right answer and one wrong answer msq',
                    'correct and incorrect options selected msq', 'one incorrect option zero marks msq',
                    'wrong selection msq marks', 'one wrong choice selected multiple select',
                    'msq mein partial marks', 'msq me partial marks',
                    'msq mein galat option select karne par', 'msq me galat option select karne par',
                    'msq mein ek galat option', 'msq me ek galat option',
                    'msq mein sabhi sahi options', 'msq me sabhi sahi options',
                    'msq mein ek sahi option', 'msq me ek sahi option',
                    'msq ke marks kaise milte hain', 'msq ki marking kaise hoti hai',
                    'msq mein kitne number milte hain', 'msq me kitne number milte hain',
                    'partial marking kaise hoti hai msq mein', 'msq me wrong answer select karne par marks'
                ],
                markdown: `<p>{{Name}}, the MSQ (Multiple Select Questions) marking scheme is:</p>
<table>
<thead><tr><th>Selection made</th><th>Marks awarded</th></tr></thead>
<tbody>
<tr><td>One correct option + one wrong option selected</td><td><strong>No marks</strong></td></tr>
<tr><td>Only one correct option selected, without selecting any incorrect option</td><td><strong>Partial marks</strong></td></tr>
<tr><td>All correct options selected</td><td><strong>Full marks</strong></td></tr>
<tr><td>Even one incorrect option is selected</td><td><strong>Zero marks</strong></td></tr>
</tbody>
</table>`
            },
            {
                id: 'passing_criteria',
                category: 'Passing Criteria',
                suggestionPool: [
                    "What is the passing criteria?",
                    "How do I progress to the next year?",
                    "Is 500 out of 1000 enough?",
                    "How is Annual NPE calculated?"
                ],
                keywords: [
                    'passing criteria', 'passing marks', 'passing mark', 'pass marks', 'minimum passing marks',
                    'minimum marks to pass', 'marks required to pass', 'how many marks to pass',
                    'pass hone ke liye kitne marks', 'passing criteria kya hai',
                    'progress to the next year', 'progression', 'marks do i need', '500 marks', 
                    '500 out of 1000', 'less than 500 marks', 'annual npe', 'course gpa', 'course npe', 'relative grading', 
                    'nva', 'no valid attempt', 'absent', 'retakes', 'minimum mark required', 'course marks converted',
                    'marks do i need for progression', '500 out of 1000 enough', 'progress with less than 500',
                    'annual npe is 40', 'how is gpa calculated', 'how is npe calculated', 'what happens if i am absent',
                    'are retakes allowed', 'minimum mark required in every course', 'converted to grades', 'fail', 'pass'
                ],
                markdown: `### BBA Relative Grading and Progression Policy\n\nThe BBA Program follows a relative grading system.\n\nRaw marks are converted into a percentile among all students who have valid attempts in that course.\n\nThe percentile determines the student's letter grade:\n\n- A\n- B\n- C\n- D\n\nCourse GPA and Course NPE are progressively calculated within the relevant grade band. Therefore, students receiving the same letter grade can still have slightly different Course GPA and Course NPE values.\n\nNPE means Normalized Performance/Examination score and is a normalized score from 0 to 100. It is NOT the student's raw percentage.\n\n### Progression to the next academic year\n\nA student progresses to the next academic year if EITHER of the following conditions is satisfied:\n\n1. The student obtains at least 500 marks out of 1000 across the ten courses.\n\nOR\n\n2. The student's Annual NPE is at least 40.\n\nThese are alternative routes.\n\nTherefore:\n\n- A student with 500 or more marks out of 1000 qualifies even if Annual NPE is below 40.\n- A student with fewer than 500 marks can still qualify if Annual NPE is at least 40.\n\nThere is NO separate minimum-mark requirement for each individual course under the 500/1000 progression route. The total marks across all ten courses are considered.\n\n### Annual GPA and Annual NPE\n\nAnnual GPA = average of the ten Course GPAs.\n\nAnnual NPE = average of the ten Course NPEs.\n\n### Valid attempts\n\nStudents with valid attempts receive:\n\n- percentile-based result\n- letter grade\n- positive Course GPA\n- positive Course NPE\n\n### NVA\n\nIf a student has no valid attempt, including absence, the course result is:\n\n- NVA\n- Course marks = 0\n- Course GPA = 0.00\n- Course NPE = 0\n\n### Retakes\n\nRetakes are NOT permitted.\n\n### Non-course requirements\n\nNon-course requirements may have statuses such as:\n\n- Completed\n- NVA\n\nNon-course requirements are NOT included in:\n\n- Annual GPA\n- Annual NPE\n- Aggregate Marks\n\nHowever, mandatory non-course requirements must still be completed.`
            },
            {
                id: 'faculty_bc',
                category: 'Business Communication Faculty',
                suggestionPool: [
                    "Who is the Business Communication instructor?",
                    "business communication faculty kaun hai?",
                    "BC ke teacher kaun hain?",
                    "Who teaches Business Communication?"
                ],
                keywords: [
                    'business communication faculty', 'business communication instructor', 'business communication teacher', 'business communication professor',
                    'bc faculty', 'bc instructor', 'bc teacher', 'bc professor', 'communicaton faculty', 'communcation instructor', 'business comunication teacher'
                ],
                markdown: `{{Name}}, for **Business Communication**:\n\n- **Faculty**: Prof. Kunal Kumar\n- **Instructor**: Prof. Bablu Ray`
            },
            {
                id: 'faculty_bm',
                category: 'Business Mathematics Faculty',
                suggestionPool: [
                    "Who is the Business Mathematics faculty?",
                    "maths instructor kaun hai?",
                    "Who teaches Business Mathematics?",
                    "Business Maths teacher?"
                ],
                keywords: [
                    'business mathematics faculty', 'business mathematics instructor', 'business mathematics teacher', 'business mathematics professor',
                    'business maths faculty', 'business maths instructor', 'maths faculty', 'maths instructor', 'maths teacher', 'mathematcs faculty', 'mathematic instructor', 'business mathmatics teacher'
                ],
                markdown: `{{Name}}, for **Business Mathematics**:\n\n- **Faculty**: Prof. Sumit Kumar\n- **Instructor**: Prof. Silony Gupta`
            },
            {
                id: 'faculty_cab',
                category: 'Computer Applications Faculty',
                suggestionPool: [
                    "Who is the Computer Applications faculty?",
                    "CAB faculty?",
                    "computer application faculty?",
                    "Who teaches CAB?"
                ],
                keywords: [
                    'computer applications for business faculty', 'computer applications faculty', 'computer applications instructor', 'computer applications teacher',
                    'cab faculty', 'cab instructor', 'cab teacher', 'computer application faculty', 'computer aplications instructor'
                ],
                markdown: `{{Name}}, for **Computer Applications for Business**:\n\n- **Faculty**: Prof. Gyanesh Raj\n- **Instructor**: Prof. Vinay Kumar Jha`
            },
            {
                id: 'faculty_msm',
                category: 'Marketing Faculty',
                suggestionPool: [
                    "Who is teaching Marketing and Sales Management?",
                    "marketing faculty kaun hai?",
                    "Who teaches Marketing and Sales?",
                    "marketing instructor?"
                ],
                keywords: [
                    'marketing and sales management faculty', 'marketing and sales faculty', 'marketing faculty', 'marketing instructor', 'marketing teacher',
                    'sales management faculty', 'msm faculty', 'msm instructor', 'marketing managment faculty', 'marketing sales managment instructor', 'sales managment teacher'
                ],
                markdown: `{{Name}}, for **Marketing and Sales Management**:\n\n- **Faculty**: Prof. Ankur Kapoor\n- **Instructor**: Prof. Vaishali Garg`
            },
            {
                id: 'faculty_eb',
                category: 'Entrepreneurship Faculty',
                suggestionPool: [
                    "Who teaches Entrepreneurship Basics?",
                    "Entrepreneurship ka instructor kaun hai?",
                    "entrepreneurship faculty kaun hai?",
                    "Who is the EB instructor?"
                ],
                keywords: [
                    'entrepreneurship basics faculty', 'entrepreneurship faculty', 'entrepreneurship instructor', 'entrepreneurship teacher',
                    'eb faculty', 'eb instructor', 'entreprenuership faculty', 'entrepreneurhsip instructor', 'entrepreneruship teacher'
                ],
                markdown: `{{Name}}, for **Entrepreneurship Basics**:\n\n- **Faculty**: Prof. Pradeep Hota\n- **Instructor**: Prof. Harsimar Kaur`
            },
            {
                id: 'faculty_general',
                category: 'Faculty General',
                suggestionPool: [
                    "Who are the faculty for our subjects?",
                    "subject faculty list",
                    "who teaches what?",
                    "instructor details"
                ],
                keywords: [
                    'who teaches', 'who is faculty', 'who is instructor', 'teacher', 'professor', 'sir', 'maam', 'mam', 'faculty kaun hai', 'faculty kon hai', 
                    'teacher kaun hai', 'teacher kon hai', 'instructor kaun hai', 'instructor kon hai', 'kis professor ke under', 'kaun padha raha hai', 
                    'who teaches this subject', 'subject faculty', 'subject instructor'
                ],
                markdown: `{{Name}}, here is the faculty and instructor information for all five subjects:\n\n- **Business Communication**\n  - Faculty: Prof. Kunal Kumar\n  - Instructor: Prof. Bablu Ray\n- **Business Mathematics**\n  - Faculty: Prof. Sumit Kumar\n  - Instructor: Prof. Silony Gupta\n- **Computer Applications for Business**\n  - Faculty: Prof. Gyanesh Raj\n  - Instructor: Prof. Vinay Kumar Jha\n- **Marketing and Sales Management**\n  - Faculty: Prof. Ankur Kapoor\n  - Instructor: Prof. Vaishali Garg\n- **Entrepreneurship Basics**\n  - Faculty: Prof. Pradeep Hota\n  - Instructor: Prof. Harsimar Kaur`
            },
            {
                id: 'recordings_bc',
                category: 'BC Recordings',
                suggestionPool: [
                    "Business Communication ki recording kaha milegi?",
                    "business communication ki recording chahiye",
                    "I missed the BC live session",
                    "Where is the Business Communication recording?"
                ],
                keywords: [
                    'business communication recording', 'bc recording', 'business communication missed class', 'business communication recorded session', 
                    'bc recorded class', 'business communication lecture recording', 'business communication video', 'business communication ki recording chahiye'
                ],
                markdown: `{{Name}}, you can access the recorded sessions and missed live classes for **Business Communication** in the folder below:`,
                sources: [ { label: 'Business Communication Recordings →', url: 'https://drive.google.com/drive/folders/1phsWKzXuc7av-XMqNp6GqXpY8Ghay0_o' } ]
            },
            {
                id: 'recordings_bm',
                category: 'Maths Recordings',
                suggestionPool: [
                    "maths ka recorded lecture chahiye",
                    "Where are the business maths recordings?",
                    "I missed the maths class",
                    "business mathematics recorded video"
                ],
                keywords: [
                    'business mathematics recording', 'business maths recording', 'maths recording', 'bm recording', 'business mathematics missed class', 
                    'maths recorded session', 'maths lecture recording', 'business maths video', 'maths ka recorded lecture chahiye'
                ],
                markdown: `{{Name}}, you can access the recorded sessions and missed live classes for **Business Mathematics** in the folder below:`,
                sources: [ { label: 'Business Mathematics Recordings →', url: 'https://drive.google.com/drive/folders/1y2ihZf7El6ZI33Kq2WCgFobDAOGsnjce?usp=sharing' } ]
            },
            {
                id: 'recordings_cab',
                category: 'CAB Recordings',
                suggestionPool: [
                    "computer applications ka session miss ho gaya",
                    "Where is the CAB recording?",
                    "computer applications recorded lecture",
                    "CAB video link"
                ],
                keywords: [
                    'computer applications recording', 'cab recording', 'computer application missed class', 'computer applications recorded session', 
                    'computer application lecture recording', 'cab video', 'computer applications ka session miss ho gaya'
                ],
                markdown: `{{Name}}, you can access the recorded sessions and missed live classes for **Computer Applications for Business** in the folder below:`,
                sources: [ { label: 'Computer Applications Recordings →', url: 'https://drive.google.com/drive/folders/19MjPFcCTz0HHc3DHz-uwsxQCQ9TM9qqT?usp=sharing' } ]
            },
            {
                id: 'recordings_msm',
                category: 'Marketing Recordings',
                suggestionPool: [
                    "marketing recording",
                    "Where can I find marketing recorded sessions?",
                    "I missed the marketing class",
                    "marketing and sales video"
                ],
                keywords: [
                    'marketing recording', 'sales recording', 'msm recording', 'marketing and sales missed class', 'marketing recorded session', 
                    'marketing lecture recording', 'marketing video', 'marketing ki recording'
                ],
                markdown: `{{Name}}, you can access the recorded sessions and missed live classes for **Marketing and Sales Management** in the folder below:`,
                sources: [ { label: 'Marketing and Sales Recordings →', url: 'https://drive.google.com/drive/folders/1myekXrGGqqdmqCbiJAt4Ex-qR45OgMc9?usp=sharing' } ]
            },
            {
                id: 'recordings_eb',
                category: 'Entrepreneurship Recordings',
                suggestionPool: [
                    "entrepreneurship ki video kaha hai?",
                    "Where are the entrepreneurship recordings?",
                    "I missed the EB live session",
                    "entrepreneurship basics recorded lecture"
                ],
                keywords: [
                    'entrepreneurship recording', 'eb recording', 'entrepreneurship basics missed class', 'entrepreneurship recorded session', 
                    'entrepreneurship lecture recording', 'entrepreneurship video', 'entrepreneurship ka lecture miss ho gaya'
                ],
                markdown: `{{Name}}, you can access the recorded sessions and missed live classes for **Entrepreneurship Basics** in the folder below:`,
                sources: [ { label: 'Entrepreneurship Basics Recordings →', url: 'https://drive.google.com/drive/folders/1EnolLSEK-ZUMNwE4_gkhld3Bpj-u76Xc?usp=sharing' } ]
            },
            {
                id: 'recordings_general',
                category: 'Recordings General',
                suggestionPool: [
                    "Can I access the recorded sessions?",
                    "Where are recorded classes?",
                    "recording kaha milegi?",
                    "I missed the live session",
                    "Where can I watch recording?"
                ],
                keywords: [
                    'recorded class', 'recorded lecture', 'recorded session', 'recording', 'recorded video', 'class recording', 'lecture recording', 
                    'missed class', 'missed lecture', 'missed live session', 'couldn\'t attend class', 'could not attend class', 'missed the session', 
                    'missed today\'s class', 'missed live class', 'where is recording', 'where can i watch recording', 'recording kaha milegi', 
                    'recording kahan milegi', 'recording kaha hai', 'recording kidhar hai', 'class ki recording', 'lecture ki recording', 
                    'live session ki recording', 'miss ho gaya', 'class miss ho gayi', 'session miss ho gaya', 'live class miss ho gayi', 
                    'video kaha milega', 'video kahan milega', 'recorded video kaha hai', 'recording bhejo', 'recorded lecture chahiye'
                ],
                markdown: `{{Name}}, here are the folders containing the recorded sessions and missed live classes for all subjects:`,
                sources: [
                    { label: 'Business Communication Recordings →', url: 'https://drive.google.com/drive/folders/1phsWKzXuc7av-XMqNp6GqXpY8Ghay0_o' },
                    { label: 'Business Mathematics Recordings →', url: 'https://drive.google.com/drive/folders/1y2ihZf7El6ZI33Kq2WCgFobDAOGsnjce?usp=sharing' },
                    { label: 'Computer Applications Recordings →', url: 'https://drive.google.com/drive/folders/19MjPFcCTz0HHc3DHz-uwsxQCQ9TM9qqT?usp=sharing' },
                    { label: 'Marketing and Sales Recordings →', url: 'https://drive.google.com/drive/folders/1myekXrGGqqdmqCbiJAt4Ex-qR45OgMc9?usp=sharing' },
                    { label: 'Entrepreneurship Basics Recordings →', url: 'https://drive.google.com/drive/folders/1EnolLSEK-ZUMNwE4_gkhld3Bpj-u76Xc?usp=sharing' }
                ]
            },
            {
                id: 'bba_connect_fees',
                category: 'BBA Connect',
                suggestionPool: [
                    "What is BBA Connect?",
                    "bba connect ka 500 kisliye hai?",
                    "Is BBA Connect compulsory?",
                    "bba connect kab hai?",
                    "Can parents attend BBA Connect?",
                    "Are parents allowed at BBA Connect?",
                    "BBA Connect mein parents allowed hain?"
                ],
                keywords: [
                    'bba connect', 'BBA Connect', 'bba connect fees', 'bba connect fee', 'bba connect charges', 'bba connect cost', 'bba connect price', 
                    'bba connect payment', 'bba connect registration fee', 'bba connect participation fee', 'bba connect event', 'bba connect meetup', 
                    'bba connect meet up', 'bba connect meeting', 'bba connect programme', 'bba connect program', 'what is bba connect', 'what\'s bba connect', 
                    'what is bba connect fees', 'what is bba connect fee', 'why bba connect fee', 'why bba connect fees', 'what does bba connect fee cover', 
                    'what does the 500 cover', 'what is the 500 for', '500 rupees bba connect', '500 rs bba connect', '500 bba connect', 'bba connect 500', 
                    'bba connect 500 rupees', 'bba connect 500 rs', 'bba connect september', 'bba connect september 26', 'bba connect 26 september', 
                    'bba connect date', 'bba connect time', 'bba connect venue', 'bba connect location', 'bba connect campus', 'bba connect accommodation', 
                    'bba connect food', 'bba connect lunch', 'bba connect snacks', 'bba connect eligibility', 'who can attend bba connect', 
                    'is bba connect compulsory', 'is bba connect mandatory', 'is bba connect optional', 'bba connect optional', 'bba connect attendance', 
                    'bba connect meetup fees', 'bba connect event fees', 'bba connect in person', 'bba connect in-person', 'bba connect campus meetup', 
                    'bba connect activities', 'bba connect kya hai', 'bba connect kya h', 'bba connect kya hota hai', 'bba connect kya hota h', 
                    'bba connect kisliye hai', 'bba connect ka kya hai', 'bba connect ka fee', 'bba connect ki fee', 'bba connect ke fees', 
                    'bba connect ki fees', 'bba connect ka paisa', 'bba connect ka payment', 'bba connect ke paise', 'bba connect ke 500', 
                    'bba connect ka 500', '500 rupay bba connect', '500 rupees bba connect', '500 rs bba connect', 'bba connect mein kya milega', 
                    'bba connect me kya milega', 'bba connect mein kya hai', 'bba connect me kya hai', 'bba connect ka paisa kisliye', '500 kisliye hai', 
                    '500 ka kya hai', '500 kyu dena hai', '500 kyun dena hai', 'bba connect compulsory hai', 'bba connect mandatory hai', 
                    'bba connect optional hai', 'bba connect jana zaroori hai', 'bba connect jaana zaroori hai', 'bba connect mein jana hai', 
                    'bba connect me jana hai', 'bba connect kab hai', 'bba connect kaha hai', 'bba connect kahan hai', 'bba connect kitne baje hai', 
                    'bba connect mein food milega', 'bba connect me lunch milega', 'bba connect me snacks milega', 'bba connect accommodation', 
                    'bba connect stay', 'bba connect campus mein', 'bba connect campus me', 'bba connect meetup kya hai', 'bba connect event kya hai', 
                    'bba conect', 'bba connnect', 'bba connectt', 'bba connet', 'bba con', 'bba meet', 'bba meetup fee', 'bba meet up fee', 
                    'bba connect fees kya', 'bba connect fee kya', 'bba connect ka fee kya', 'bba connect ka fees kya', 'bba connect 500 kyun', 
                    'bba connect 500 kyu', 'bba connect 500 kisliye', 'Can parents attend BBA Connect', 'Are parents allowed at BBA Connect', 'BBA Connect mein parents allowed hain', 'BBA Connect mein parents aa sakte hain'
                ],
                markdown: `### BBA Connect: Participation Details\n\nBBA Connect is an **optional in-person meet-up** for BBA students at the IIM Udaipur campus. The supplied event information lists the following details:\n\n- **Date:** 26 September 2026\n- **Time:** 10:00 a.m. to 4:00 p.m.\n- **Participation fee:** ₹500\n- **What the fee covers:** Snacks, lunch, planned activities and other event-related expenses. No additional payment is required.\n\nThe meet-up is an opportunity to connect with fellow BBA students, become familiar with the campus and take part in planned activities, including a guided campus tour.\n\n**Participation is optional.**`,
                sources: []
            },
            {
                id: 'casual_conversation',
                category: 'Casual Conversation',
                suggestionPool: [],
                keywords: [
                    ' hi ', ' hello ', ' hey ', ' hii ', ' hiii ', ' helo ', ' helloo ', ' heyy ', 
                    ' heyyy ', ' yo ', ' hi circle ', ' hello circle ', ' hey circle ', ' hi satya ', 
                    ' hello satya ', ' hey satya '
                ],
                markdown: `` // Legacy placeholder; handled by the Natural Conversation Layer
            },
            {
                id: 'end_term_exam_allowed_items',
                category: 'End-Term Exam Allowed Items',
                suggestionPool: [
                    "What can I carry to the End-Term examination?",
                    "What items are allowed in the End-Term exam?",
                    "Can I take a water bottle to the End-Term exam?",
                    "Are pen and pencil allowed in the End-Term exam?"
                ],
                keywords: [
                    'end term', 'end-term', 'endterm', 'end semester', 'end-semester', 'endsem',
                    'end sem', 'end sem exam', 'end term exam', 'end-term exam', 'endterm exam',
                    'end semester exam', 'end-semester exam', 'end sem examination', 'end term examination',
                    'end semester examination', 'end term exam centre', 'end term exam center',
                    'end term examination centre', 'end term examination center',
                    'exam centre', 'exam center', 'examination centre', 'examination center',
                    'exam hall', 'examination hall', 'exam room', 'exam venue',
                    'what can i carry', 'what can i take', 'what can we carry', 'what can we take',
                    'what should i carry', 'what should i take', 'things allowed', 'items allowed',
                    'allowed items', 'what is allowed', 'what can i bring', 'what can we bring',
                    'can i bring', 'can we bring', 'can i take', 'can we take', 'can i carry',
                    'can we carry', 'allowed in exam', 'allowed in exam hall', 'allowed in exam centre',
                    'allowed in exam center', 'water bottle', 'waterbottle', 'water flask', 'drinking water', 'water',
                    'bottle', 'can i bring water bottle', 'can i take water bottle',
                    'can we carry water bottle', 'can we take water bottle',
                    'can i carry waterbottle', 'can we carry waterbottle',
                    'can i take waterbottle', 'can we take waterbottle', 'waterbottle allowed',
                    'can we carry a water bottle', 'can we take a water bottle', 'water bottle allowed',
                    'bottle allowed', 'pen', 'pencil', 'pen and pencil', 'pen pencil',
                    'can i bring pen', 'can i bring pencil', 'can i take pen', 'can i take pencil',
                    'pen allowed', 'pencil allowed', 'pen and pencil allowed', 'stationery allowed',
                    'what stationery can i carry', 'what documents can i carry',
                    'exam centre mein kya le ja sakte hai', 'exam center mein kya le ja sakte hai',
                    'exam mein kya le ja sakte hai', 'end term mein kya le jana hai',
                    'end-term mein kya le jana hai', 'end sem mein kya le jana hai',
                    'end sem exam mein kya le ja sakte hai', 'end term exam mein kya le ja sakte hai',
                    'end term exam me kya le ja sakte hai', 'endsem exam mein kya le jana hai',
                    'exam hall mein kya le ja sakte hai', 'exam centre pe kya le jana hai',
                    'exam center pe kya le jana hai', 'kya kya le ja sakte hai exam mein',
                    'kya carry kar sakte hai exam mein', 'kya allowed hai exam mein',
                    'exam mein kya allowed hai', 'end term mein kya allowed hai',
                    'end term exam mein kya allowed hai', 'bottle le ja sakte hai',
                    'water bottle le ja sakte hai', 'paani ki bottle le ja sakte hai',
                    'pani ki bottle allowed hai', 'pen le ja sakte hai', 'pencil le ja sakte hai',
                    'pen pencil le ja sakte hai', 'pen allowed hai', 'pencil allowed hai',
                    'bottle allowed hai', 'exam mein bottle allowed hai', 'end term mein bottle allowed hai',
                    'end term exam mein bottle allowed hai', 'exam mein pen allowed hai',
                    'exam mein pencil allowed hai', 'kya leke jana hai', 'kya lekar jana hai',
                    'end term ke liye kya le jana hai', 'end term exam ke liye kya le jana hai',
                    'exam ke liye kya le jana hai', 'exm centre', 'exam centar',
                    'exam center mein', 'exam centre mein', 'endterm exam mein',
                    'end term exam me', 'end sem exam me', 'bottle le ja skte',
                    'bottle le ja sakte', 'pen pencial', 'pencil pen', 'paani bottle',
                    'pani bottle', 'water botle', 'exam mein kya leke jaye', 'exam me kya le ja skte'
                ],
                markdown: `### End-Term Examination: Permitted Items\n\n{{Name}}, for the **End-Term Examination**, students may be allowed to carry a transparent water bottle, pen, and pencil to the examination centre. Please verify the instructions provided by the examination centre before the exam.`
            },
            {
                id: 'business_mathematics_onscreen_calculator',
                category: 'Maths Calculator',
                suggestionPool: [
                    "Maths exam mein calculator milega kya?",
                    "Will there be a calculator in the maths exam?",
                    "on screen calculator hoga?"
                ],
                keywords: [
                    'calculator', 'calculator allowed', 'is calculator allowed', 'can we use calculator', 
                    'can I use calculator', 'can we bring calculator', 'can I bring calculator', 
                    'do I need calculator', 'calculator in maths exam', 'calculator in mathematics exam', 
                    'maths calculator', 'mathematics calculator', 'business mathematics calculator', 
                    'business maths calculator', 'math exam calculator', 'mathematics exam calculator', 
                    'mid sem maths calculator', 'mid sem mathematics calculator', 'calculator in exam', 
                    'calculator during exam', 'calculator available', 'will calculator be provided', 
                    'is calculator provided', 'calculator provided in exam', 'on screen calculator', 
                    'onscreen calculator', 'on-screen calculator', 'online calculator', 'computer calculator', 
                    'calculator on computer', 'calculator on the computer', 'calculator at exam centre', 
                    'calculator at exam center', 'exam centre calculator', 'exam center calculator',
                    'maths exam mein calculator', 'mathematics exam mein calculator', 'maths ke exam mein calculator', 
                    'math ke exam mein calculator', 'business maths mein calculator', 'business mathematics mein calculator', 
                    'calculator allowed hai', 'calculator le ja sakte hai', 'calculator le jana hai', 
                    'calculator lana hai', 'calculator chahiye kya', 'calculator milega', 'calculator diya jayega', 
                    'exam mein calculator milega', 'exam centre mein calculator', 'exam center mein calculator', 
                    'computer mein calculator hoga', 'computer pe calculator hoga', 'computer par calculator hoga', 
                    'on screen calculator hoga', 'screen pe calculator hoga', 'maths exam mein calculator milega', 
                    'maths exam ke liye calculator', 'kya calculator allowed hai', 'kya calculator leke jana hai', 
                    'calculator exam centre pe hoga', 'calculator exam center pe hoga', 'caluclator', 'calcualtor', 
                    'calculater', 'calulator', 'calcuator', 'calculater allowed', 'maths exam calc', 'on screen calc', 
                    'onscreen calc', 'screen calculator', 'math calculator', 'business math calc', 'calculator milega kya', 
                    'calculator allowed he', 'calculator allowed hai kya', 'calculator le ja skte', 'calculator le ja sakte', 
                    'calculator exam me', 'maths mein calculator hoga'
                ],
                markdown: `{{Name}}, for the Business Mathematics examination, an on-screen calculator will be available on the computer at the examination centre.`
            },
            {
                id: 'end_term_syllabus',
                category: 'End-Term Syllabus',
                suggestionPool: [
                    "What is the End-Term syllabus?",
                    "End-term syllabus kya hai?",
                    "Which videos are included in End Term?",
                    "End sem ke videos kaunse hain?",
                    "End-Term video range for all subjects",
                    "Business Communication End-Term videos",
                    "Business Mathematics End-Term videos",
                    "Computer Applications End-Term videos",
                    "Marketing and Sales End-Term videos",
                    "Entrepreneurship Basics End-Term videos",
                    "BBA111 End-Term syllabus",
                    "BBA112 End-Term syllabus",
                    "BBA113 End-Term syllabus",
                    "BBA114 End-Term syllabus",
                    "BBA115 End-Term syllabus",
                    "Where should I watch End-Term videos?",
                    "End sem mein kya padhna hai?",
                    "Syllabus for End Semester",
                    "End term video numbers?",
                    "End semester portion subject wise"
                ],
                keywords: [
                    'end term', 'end-term', 'endterm', 'end sem', 'end-sem', 'endsem', 'end semester', 'end-semester',
                    'end term syllabus', 'end-term syllabus', 'endterm syllabus', 'end sem syllabus', 'end-sem syllabus',
                    'end semester syllabus', 'end-semester syllabus', 'end term portion', 'end sem portion', 'end semester portion',
                    'end term examination', 'end-term examination', 'end semester examination', 'end sem examination',
                    'end term exam', 'end-term exam', 'endterm exam', 'end sem exam', 'end semester exam', 'end-sem exam',
                    'final term exam', 'final semester exam', 'videos included in end term', 'videos included in end-term',
                    'end term video range', 'end-term video range', 'end term videos', 'end-term videos', 'end sem videos',
                    'end semester videos', 'end term lecture', 'end sem lecture', 'end semester lecture', 'video numbers for end term',
                    'video number for end term', 'which videos are included in end term', 'which videos to watch for end term',
                    'what to study for end term', 'what to study for end semester', 'what is included in end term',
                    'what comes in end term', 'syllabus for end sem', 'syllabus for end semester', 'end sem me kya padhna hai',
                    'end sem mein kya padhna hai', 'end term ka syllabus', 'end semester ka syllabus', 'end sem syllabus kya hai',
                    'end term syllabus kya hai', 'end sem ki tayari', 'end-term ki tayari', 'end semester ki tayari',
                    'business communication end term', 'business communication end-term', 'business communication end semester',
                    'business mathematics end term', 'business mathematics end-term', 'business mathematics end semester',
                    'computer applications end term', 'computer applications end-term', 'computer applications for business end term',
                    'marketing and sales management end term', 'marketing and sales end term', 'entrepreneurship basics end term',
                    'bba111 end term', 'bba111 end-term', 'bba111 end semester',
                    'bba112 end term', 'bba112 end-term', 'bba112 end semester',
                    'bba113 end term', 'bba113 end-term', 'bba113 end semester',
                    'bba114 end term', 'bba114 end-term', 'bba114 end semester',
                    'bba115 end term', 'bba115 end-term', 'bba115 end semester',
                    '81-160', '85-152', '85-162', '93-180', '78-146',
                    'end sem me kya hai', 'end semester me kya hai', 'endterm sylabus', 'end sem sylabus', 'end term syallbus',
                    'end sem syallbus', 'end term vedios', 'end sem vedios', 'end sem portion kya hai', 'exam syllabus end term'
                ],
                markdown: `### End-Term Examination Syllabus

{{Name}}, here is the video coverage included in the End-Term examination for each BBA subject.

**Source:** End-Term video coverage table shared for Circle AI.

<table>
<thead><tr><th>S. No.</th><th>Subject</th><th>Video Range</th></tr></thead>
<tbody>
<tr><td>1</td><td>BBA111 – Business Communication</td><td>Video No. 81–160</td></tr>
<tr><td>2</td><td>BBA112 – Business Mathematics</td><td>Video No. 85–152</td></tr>
<tr><td>3</td><td>BBA113 – Computer Applications for Business</td><td>Video No. 85–162</td></tr>
<tr><td>4</td><td>BBA114 – Marketing and Sales Management</td><td>Video No. 93–180</td></tr>
<tr><td>5</td><td>BBA115 – Entrepreneurship Basics</td><td>Video No. 78–146</td></tr>
</tbody>
</table>

You can watch the relevant video lectures in **Circle AI → Learn** by selecting the subject.`
            },
            {
                id: 'mid_term_syllabus',
                category: 'Mid-Term Syllabus',
                suggestionPool: [],
                keywords: [
                    'mid term', 'mid-term', 'midterm', 'mid sem', 'mid-sem', 'mid sem syllabus', 'mid-sem syllabus', 
                    'midterm syllabus', 'mid term syllabus', 'mid term portion', 'midterm portion', 'mid sem portion', 
                    'mid-sem portion', 'mid sem portions', 'midterm portions', 'mid semester syllabus', 'mid semester portion', 
                    'mid-semester syllabus', 'mid-semester portion', 'mid exam', 'mid sem exam', 'midterm exam', 'mid term exam', 
                    'mid semester exam', 'mid-semester exam', 'mid sem examination', 'mid term examination', 'midterm examination', 
                    'mid sem videos', 'midterm videos', 'mid sem lectures', 'midterm lectures', 'mid sem playlist', 'midterm playlist', 
                    'mid sem youtube', 'mid term youtube', 'mid sem recordings', 'mid term recordings', 'what is mid sem syllabus', 
                    'what is mid term syllabus', 'what is midterm syllabus', 'what comes in mid sem', 'what comes in midterm', 
                    'what to study for mid sem', 'what to study for midterm', 'mid sem mein kya hai', 'mid sem me kya hai', 
                    'mid sem me kya padhna hai', 'mid sem mein kya padhna hai', 'midterm mein kya hai', 'midterm me kya hai', 
                    'midterm me kya padhna hai', 'mid sem ka syllabus', 'mid sem ka portion', 'mid sem ki tayari', 'midterm ki tayari', 
                    'mid sem ke videos', 'mid sem ki videos', 'mid term ke videos', 'midterm ke videos', 'syllabus for mid sem', 
                    'syllabus for mid term', 'videos for mid sem', 'videos for midterm', 'lectures for mid sem', 'mid sem playlist kaha hai', 
                    'mid sem playlist kahan hai', 'midterm playlist kaha hai', 'midterm playlist kahan hai', 'business communication mid sem', 
                    'business mathematics mid sem', 'computer applications mid sem', 'computer applications for business mid sem', 
                    'marketing and sales management mid sem', 'entrepreneurship basics mid sem', 'midsem', 'midsem syllabus', 
                    'midsem sylabus', 'midterm sylabus', 'mid term sylabus', 'mid sem sylabus', 'midsem syallbus', 'mid sem syallbus', 
                    'mid term syallbus', 'midterm syallbus', 'mid sem sillabus', 'mid sem silabus', 'mid term silabus', 'mid sem porion', 
                    'midterm poriton', 'midterm porton', 'mid sem vedios', 'mid term vedios', 'midsem vedio', 'midterm vidoes', 
                    'mid sem lecture', 'midsem lecutres', 'mid sem plalist', 'midterm plalist', 'portions', '13 september', 'exam syllabus'
                ],
                markdown: `### Mid-Term Examination Syllabus\n\n{{Name}}, the Mid-Term examination has concluded.\n\nFor subject video lectures, you can still open **Circle AI → Learn** and select the relevant course. The videos are available within Circle AI, so you do not need a separate YouTube playlist link.`
            },
            {
                id: 'material_pages_to_study',
                category: 'Study Material Pages',
                suggestionPool: [
                    "How much of the booklet to study?",
                    "notes kaha tak padhne hai?",
                    "till what page to read?",
                    "material syllabus cutoff"
                ],
                keywords: ['how many pages', 'booklet', 'till what page', 'material kaha tak', 'notes kaha tak', 'how much material', 'how much is included', 'what to read', 'cutoff'],
                markdown: `### How Much of the Booklet or Material Should You Study?\n\n{{Name}}, for the 13 September Mid-Term Examination, the safest approach is to prepare all the material that has been uploaded to the Drive/LMS by 31 August.\n\nThere isn't a separate page-wise cutoff for the booklet or study material. If the material has been uploaded by 31 August, treat it as part of your Mid-Term preparation.\n\nSo rather than stopping at a particular page, make sure you cover all relevant material available by the 31 August cutoff.\n\nIn short:\n\nUploaded by 31 August = Prepare it for the 13 September Mid-Term Examination.`
            },
            {
                id: 'practice_handbooks',
                category: 'Free Practice Handbooks',
                suggestionPool: [
                    "Where can I download the free Practice Handbooks?",
                    "Where are the subject-wise practice sets?",
                    "Can I get the practice questions for all five BBA subjects?",
                    "practice handbook kaha milega?",
                    "practice set ka PDF bhejo",
                    "paanchon subjects ke free practice handbooks kahan hain?",
                    "Marketing and Sales practice questions download karne hain",
                    "Business Mathematics practise set chahiye"
                ],
                keywords: [
                    'practice handbook', 'practice handbooks', 'practise handbook', 'practise handbooks',
                    'practice hand book', 'practice hand books', 'practise hand book', 'practise hand books',
                    'practice handbok', 'practise handbok', 'practice hand book pdf', 'practice handbook pdf',
                    'practise handbook pdf', 'free practice handbook', 'free practice handbooks',
                    'free practise handbook', 'free practise handbooks', 'practice set', 'practice sets',
                    'practise set', 'practise sets', 'practice question', 'practice questions',
                    'practise question', 'practise questions', 'practice question set', 'practice question sets',
                    'practise question set', 'practise question sets', 'practice question bank',
                    'practice question banks', 'practise question bank', 'question bank for practice',
                    'practice banks', 'question set', 'question sets', 'practice booklet', 'practice booklets',
                    'practise booklet', 'practice workbook', 'practice workbooks', 'practice worksheet',
                    'practice worksheets', 'practice exercise', 'practice exercises', 'practice material',
                    'practice materials', 'practice paper', 'practice papers', 'practice pdf', 'practice pdfs',
                    'practise pdf', 'practise pdfs', 'practice file', 'practice files', 'practice resource',
                    'practice resources', 'practice download', 'download practice', 'download the practice',
                    'download practice handbook', 'download practice handbooks', 'download practice set',
                    'download practice sets', 'download practice questions', 'download practise set',
                    'practice set download', 'practice handbook download', 'practice question download',
                    'free practice set', 'free practice sets', 'free question set', 'free question sets',
                    'free question bank', 'free practice questions', 'free practice material',
                    'free practice pdf', 'free practise questions', 'subject wise practice',
                    'subject-wise practice', 'subject wise practice set', 'subject-wise practice set',
                    'subject wise practice handbook', 'subject-wise practice handbook',
                    'all subject practice sets', 'all subjects practice handbook', 'all five practice handbooks',
                    'five subject practice sets', 'bba practice handbook', 'bba practice handbooks',
                    'bba practice set', 'bba practice sets', 'bba practice questions', 'exam practice questions',
                    'exam practice set', 'exam practice booklet', 'revision practice questions',
                    'revision question set', 'revision question bank', 'mock practice questions',
                    'practice test questions', 'practice test pdf', 'sample practice questions',
                    'sample question set', 'sample questions for practice', 'questions for practice',
                    'questions to practise', 'questions to practice', 'question booklet for practice',
                    'business communication practice set', 'business communication practice handbook',
                    'business mathematics practice set', 'business mathematics practice handbook',
                    'computer applications practice set', 'computer applications practice handbook',
                    'marketing and sales practice set', 'marketing and sales practice handbook',
                    'entrepreneurship basics practice set', 'entrepreneurship basics practice handbook',
                    'practice set kaha milega', 'practice set kahan milega', 'practice sets kaha milenge',
                    'practice handbook kaha milega', 'practice handbook kahan milega',
                    'practice handbooks kaha milenge', 'practice handbooks kahan milenge',
                    'practise handbook kaha milega', 'practise set kaha milega',
                    'practice questions kaha milenge', 'practice questions kahan milenge',
                    'practice pdf kaha milega', 'practice pdf kahan milega', 'practice wali pdf',
                    'practice wale questions', 'practice ke questions', 'practice ka pdf',
                    'practice ka pdf bhejo', 'practice set ka pdf', 'practice set ki pdf',
                    'practice handbook ki pdf', 'practice handbook ka pdf', 'practice handbook bhejo',
                    'practice set bhejo', 'practice questions bhejo', 'question set bhejo',
                    'question bank bhejo', 'questions ki pdf bhejo', 'practice material kaha hai',
                    'practice material kahan hai', 'practice karne ke questions', 'practice karne ke liye questions',
                    'abhyas ke prashn', 'abhyas prashn', 'sawal practice ke liye',
                    'business communication practice questions', 'business mathematics practice questions',
                    'computer applications practice questions', 'marketing and sales practice questions',
                    'entrepreneurship basics practice questions', 'pratice set', 'pratice sets',
                    'pratice questions', 'pratice handbook', 'pratice handbok', 'pratice hand book',
                    'pratice set pdf', 'pratice pdf', 'practise handbk', 'practice handbk',
                    'practik handbook', 'practic handbook', 'practive handbook', 'practise handbok', 'practice handbok pdf',
                    'practice hand book kaha hai', 'practise set ka pdf', 'practice set download karna hai',
                    'practice handbook download karna hai', 'practice wali book', 'practice ki book',
                    'free wali practice book', 'free practice book', 'circle practice handbook',
                    'the circle practice handbook', 'the circle practice handbooks', 'the circle practice set'
                ],
                markdown: `### The Circle Practice Handbooks

{{Name}}, as a small gesture of appreciation for being part of **The Circle**, we've made five subject-wise Practice Handbooks available to you **free of charge**.

Use them to practise key concepts, check your understanding, and prepare with greater confidence. Choose your subject below to download its handbook and keep it handy for revision.

Thank you for learning and growing with The Circle.` ,
                sources: [
                    { label: 'Business Communication Practice Handbook', url: 'https://raw.githubusercontent.com/satyapsamal/circle/main/The%20Circle%20Practice%20Handbook%20%28Business%20Communication%29.pdf', download: true, downloadFilename: 'The Circle Practice Handbook (Business Communication).pdf' },
                    { label: 'Business Mathematics Practice Handbook', url: 'https://raw.githubusercontent.com/satyapsamal/circle/main/The%20Circle%20Practice%20Handbook%20%28Business%20Mathematics%29.pdf', download: true, downloadFilename: 'The Circle Practice Handbook (Business Mathematics).pdf' },
                    { label: 'Computer Applications for Business Practice Handbook', url: 'https://raw.githubusercontent.com/satyapsamal/circle/main/The%20Circle%20Practice%20Handbook%20%28Computer%20Applications%20for%20Business%29.pdf', download: true, downloadFilename: 'The Circle Practice Handbook (Computer Applications for Business).pdf' },
                    { label: 'Marketing and Sales Management Practice Handbook', url: 'https://raw.githubusercontent.com/satyapsamal/circle/main/The%20Circle%20Practice%20Handbook%20%28Marketing%20and%20Sales%20Management%29.pdf', download: true, downloadFilename: 'The Circle Practice Handbook (Marketing and Sales Management).pdf' },
                    { label: 'Entrepreneurship Basics Practice Handbook', url: 'https://raw.githubusercontent.com/satyapsamal/circle/main/The%20Circle%20Practice%20Handbook%20%28Entrepreneurship%20Basics%29.pdf', download: true, downloadFilename: 'The Circle Practice Handbook (Entrepreneurship Basics).pdf' }
                ]
            },
            {
                id: 'course_resources',
                category: 'Drive Resources',
                suggestionPool: [
                    "Where can I find the subject notes?",
                    "Where are the subject notes?",
                    "drive link chahiye",
                    "pdf notes kaha milenge?"
                ],
                keywords: ['resources', 'notes', 'drive link', 'drive folder', 'pdf', 'study material', 'drive'],
                markdown: `{{Name}}, here are the resources and study materials for your courses. You can access the respective Drive folders below:`,
                sources: [
                    { label: 'Business Communication →', url: 'https://drive.google.com/drive/folders/17NWgy1nZh0Q0YZDdB-jGADXvF1xzB9y7' },
                    { label: 'Business Mathematics →', url: 'https://drive.google.com/drive/folders/1clDRkrYLOSmwkPm_ECf0jb6c2cWRegR2' },
                    { label: 'Computer Applications →', url: 'https://drive.google.com/drive/folders/1NTolhLXk9X3q1477yC5gTMs84UosRRxa' },
                    { label: 'Marketing and Sales →', url: 'https://drive.google.com/drive/folders/1IZkknweXDJyp041U-EstCd3DnvLLl-aK' },
                    { label: 'Entrepreneurship Basics →', url: 'https://drive.google.com/drive/folders/1dvmCB-j0B9MaUfquajX9_qj2xsI26E41' }
                ]
            },
            {
                id: 'live_doubt_sessions',
                category: 'Zoom Links',
                suggestionPool: [
                    "Where are the Zoom links?",
                    "live class link",
                    "doubt session zoom link",
                    "zoom password kya hai?"
                ],
                keywords: ['live session', 'doubt session', 'zoom link', 'class link', 'live class', 'zoom'],
                markdown: `{{Name}}, here are the Zoom links for the live doubt sessions across all subjects.\n\n**Zoom Password:** \`BBA@\``,
                sources: [
                    { label: 'Business Communication →', url: 'https://zoom.us/j/95377500458?pwd=MPNPXq0T7p18ucnEkyT12UwKd3KKF6.1' },
                    { label: 'Business Mathematics →', url: 'https://zoom.us/j/94603435344?pwd=K0ISxY9uI6YUx8IdZ7UenTlPqN6XHt.1' },
                    { label: 'Computer Applications →', url: 'https://zoom.us/j/99488305050?pwd=ecgD4jI4zLBIAbhpHE4Hduvr3RjqwF.1' },
                    { label: 'Marketing and Sales →', url: 'https://zoom.us/j/97161433198?pwd=2FkPRj2JcpzIoOWfLniQUuY7n15M46.1' },
                    { label: 'Entrepreneurship Basics →', url: 'https://zoom.us/j/92263061614?pwd=ixVO2y4CCSvmnuw3tUDrhdlWDPA1bl.1' }
                ]
            },
            {
                id: 'about_bba_circle',
                category: 'About BBA Circle',
                suggestionPool: [
                    "What is BBA Circle?"
                ],
                keywords: ['what is bba circle', 'about bba circle', 'bba circle community', 'Circle community kya hai', 'BBA Circle community kya hai'],
                markdown: `Well {{Name}}, BBA Circle is a community for BBA students to learn, connect, collaborate, and grow together.\n\nBenefits include:\n- Academic discussions and peer-to-peer learning\n- Crash courses and revision sessions by students\n- Masterclasses and learning sessions led by entrepreneurs\n- Study resources, notes, and useful materials\n- Discussions around assignments and examinations\n- Opportunities to teach, learn, and collaborate\n\n**Peer-Led Crash Courses:**\nFrom 6 September to 10 September, students interested in teaching can volunteer to conduct crash course sessions and help their peers while revising their own syllabus.\n\nBBA Circle handles coordination, moderation, and promotion. The community is entirely student-led.`,
                sources: [
                    { label: 'Join BBA Circle WhatsApp →', url: 'https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My' }
                ]
            },
            {
                id: 'casual_intent',
                category: 'Casual Conversation',
                suggestionPool: [],
                keywords: ['how are you', 'how are u', 'hows it going', 'how are you doing'],
                markdown: `Doing well, {{Name}}. What can I help you figure out?`
            },
            {
                id: 'thanks_intent',
                category: 'Casual Conversation',
                suggestionPool: [],
                keywords: ['thank you', 'thanks', 'thx', 'tysm'],
                markdown: `You're welcome, {{Name}}.`
            },
            {
                id: 'goodbye_intent',
                category: 'Casual Conversation',
                suggestionPool: [],
                keywords: ['bye', 'goodbye', 'see ya', 'cya', 'good night', 'catch you later'],
                markdown: `See you, {{Name}}. Good luck with your preparation.`
            }
        ];
        }

        const fallbackResponse = {
            markdown: `{{Name}}, I don't have enough verified information to answer that reliably.\n\nI don't want to guess and give you incorrect information.\n\nFor questions outside my current knowledge base, you can also ask the student community at **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)**, where students share resources, discuss academics, participate in revision sessions, and help each other out.`,
            sources: [
                { label: 'BBA Circle WhatsApp →', url: 'https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My' }
            ]
        };

        // Keep the Ask home subtitle aligned with topics covered by the current knowledge base.
        // These describe information and navigation Circle AI can provide, not subject tutoring.
        const greetingsList = [
            "Looking for End-Term syllabus and video coverage, {{Name}}?",
            "Need the exam question pattern, {{Name}}?",
            "Checking passing criteria or grading information, {{Name}}?",
            "Want to know which items are allowed for the End-Term examination, {{Name}}?",
            "Looking for faculty information for a BBA subject, {{Name}}?",
            "Need to find a recorded lecture, {{Name}}?",
            "Looking for subject videos in Circle AI Learn, {{Name}}?",
            "Need a study-material page or PDF, {{Name}}?",
            "Trying to find the right Drive resource, {{Name}}?",
            "Need the link for a live doubt session, {{Name}}?",
            "Looking for BBA Connect event details, {{Name}}?",
            "Need information about campus-visit permissions, {{Name}}?",
            "Looking for the Business Mathematics exam calculator, {{Name}}?",
            "Need help finding a Circle AI tool, {{Name}}?",
            "Looking for BBA Circle community information, {{Name}}?",
            "Looking for a short breathing exercise or wellbeing support, {{Name}}?"
        ];

        const circleRecommendations = [
            "Need more help? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)**, a student-led BBA community for learning, resources, and peer discussion.",
            "Still stuck? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)** for peer learning, resources, revision sessions, and academic discussions.",
            "Have more doubts? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)** for academic discussions and peer-to-peer learning.",
            "Looking for more resources or peer help? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)**.",
            "Need help beyond this answer? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)** to learn, share, and grow with other BBA students.",
            "Want to study with your peers? Join **[BBA Circle](https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My)**."
        ];


        /*******************************************************
         * NATURAL CONVERSATION LAYER
         * A lightweight, context-aware conversational router.
         * It recognises informal English and Hinglish, handles
         * short follow-ups, and leaves substantive questions to
         * the academic intent engine.
         *******************************************************/
        let naturalConversationContext = createNaturalConversationContext();

        function createNaturalConversationContext() {
            return {
                lastUserMessage: '',
                lastIntentId: null,
                lastConversationType: null,
                lastAssistantAskedQuestion: false,
                lastAssistantQuestionText: '',
                lastAssistantQuestionKind: 'none',
                lastSubstantiveUserMessage: '',
                lastSubstantiveMarkdown: '',
                lastSubstantiveSources: [],
                lastSubstantiveIntentId: null,
                lastReplyByType: {},
                turnCount: 0
            };
        }

        function resetNaturalConversationContext() {
            naturalConversationContext = createNaturalConversationContext();
        }

        function normalizeNaturalConversationText(query) {
            let text = String(query || '')
                .normalize('NFKC')
                .toLowerCase()
                .replace(/[’‘`]/g, "'")
                .replace(/([a-z])\1{2,}/g, '$1')
                .replace(/\bok+ay+\b|\bok+ey+\b/g, 'okay')
                .replace(/[^\p{L}\p{N}\s']/gu, ' ')
                .replace(/'/g, '')
                .replace(/\s+/g, ' ')
                .trim();

            // Common chat abbreviations and speech-like spellings.
            text = text
                .replace(/\bhw\s+r\s+u\b/g, 'how are you')
                .replace(/\bhow\s+ar\s+u\b/g, 'how are you')
                .replace(/\bhow\s+are\s+yu\b/g, 'how are you')
                .replace(/\bhow\s+r\s+ya\b/g, 'how are you')
                .replace(/\bhow\s+ya\s+doin\b/g, 'how are you doing')
                .replace(/\bhow\s+r\s+u\s+doin\b/g, 'how are you doing')
                .replace(/\bhow\s+are\s+u\s+doin\b/g, 'how are you doing')
                .replace(/\bhow\s+r\s+u\b/g, 'how are you')
                .replace(/\bhow\s+are\s+u\b/g, 'how are you')
                .replace(/\bhow\s+u\s+doing\b/g, 'how are you doing')
                .replace(/\bhow\s+you\s+doing\b/g, 'how are you doing')
                .replace(/\bhow\s+ya\s+doing\b/g, 'how are you doing')
                .replace(/\bhow\s+are\s+ya\b/g, 'how are you')
                .replace(/\bhowre\s+you\b/g, 'how are you')
                .replace(/\bc\s+u(?:\s+later)?\b/g, 'see you later')
                .replace(/\btc\b/g, 'take care')
                .replace(/\bttyl\b/g, 'talk later')
                .replace(/\bgtg\b/g, 'gotta go')
                .replace(/\bhru\b/g, 'how are you')
                .replace(/\bwhatsup\b|\bwassup\b|\bwatsup\b|\bsup\b/g, 'what is up')
                .replace(/\bthnx\b/g, 'thanks')
                .replace(/\bwhats\s+up\b/g, 'what is up')
                .replace(/\bhows\s+it\s+going\b/g, 'how is it going')
                .replace(/\bhows\s+life\b/g, 'how is life')
                .replace(/\bhows\s+everything\b/g, 'how is everything')
                .replace(/\bhows\s+your\s+day\b/g, 'how is your day')
                .replace(/\bhows\s+it\s+hanging\b/g, 'how is it hanging')
                .replace(/\bwhats\s+good\b/g, 'what is good')
                .replace(/\bwhat\s+are\s+you\s+upto\b/g, 'what are you up to')
                .replace(/\bwhat\s+you\s+doing\b/g, 'what are you doing')
                .replace(/\bwhat\s+you\s+up\s+to\b/g, 'what are you up to')
                .replace(/\bhbu\b/g, 'how about you')
                .replace(/\bhow\s+bout\s+you\b/g, 'how about you')
                .replace(/\bwbu\b/g, 'what about you')
                .replace(/\bwyd\b/g, 'what are you doing')
                .replace(/\bim\b/g, 'i am')
                .replace(/\bive\b/g, 'i have')
                .replace(/\bur\b/g, 'you are')
                .replace(/\bu\b/g, 'you')
                .replace(/\br\b/g, 'are')
                .replace(/\bpls\b|\bplz\b/g, 'please')
                .replace(/\bidk\b/g, 'i do not know')
                .replace(/\s+/g, ' ')
                .trim();

            return text;
        }

        function stripNaturalConversationWrappers(text) {
            let core = String(text || '').trim();
            if (/^(?:hi|hey|hello|hiya|yo)\s+(?:there|everyone|guys|team|folks|all)$/.test(core)) return core;
            core = core.replace(/^(?:hi|hey|hello|hiya|yo)\s+there\s+/, '');
            core = core.replace(/^(?:(?:oh+|ah+|hmm+|well|so)\s+)+/, '');
            const wrappers = '(?:hey|hi|hello|hiya|yo|bro|brother|dude|buddy|mate|man|my friend|friend|bestie|fam|dear|boss|madam|yaar|bhai|bhaiya|sir|maam|mam|ji|please|everyone|guys|team|folks)';
            const insertedVocatives = '(?:bro|brother|dude|buddy|mate|man|yaar|bhai|bhaiya|sir|maam|mam|madam|boss|ji|bestie|fam)';

            // Strip polite openers and casual vocatives at the edges. Remove only
            // obvious vocatives from the middle, never content words such as "friend"
            // or "everyone" that may be part of a genuine question.
            for (let i = 0; i < 3; i++) {
                const before = core;
                core = core.replace(new RegExp('^(?:' + wrappers + ')\\s+', 'i'), '');
                core = core.replace(new RegExp('\\s+(?:' + wrappers + ')$', 'i'), '');
                core = core.replace(new RegExp('\\s+(?:' + insertedVocatives + ')\\s+', 'gi'), ' ');
                if (core === before) break;
            }

            // Remove a time-of-day salutation only when another conversational question follows.
            core = core.replace(/^(?:good morning|morning|good afternoon|afternoon|good evening|evening)\s+(?:(?:everyone|guys|team|folks|all)\s+)?(?=(?:how|what|are you|you good|kya|kaise)\b)/, '');
            return core.replace(/\s+/g, ' ').trim();
        }

        function chooseNaturalConversationReply(type, replies) {
            const previousReply = naturalConversationContext.lastReplyByType[type];
            const alternatives = replies.filter(reply => reply !== previousReply);
            const pool = alternatives.length ? alternatives : replies;
            const selected = pool[Math.floor(Math.random() * pool.length)];
            naturalConversationContext.lastReplyByType[type] = selected;
            return selected;
        }

        function isStandaloneNaturalSmallTalkMessage(text) {
            // Detect the social phrase itself, then allow only conversational
            // modifiers around it. Any remaining content (for example, an exam
            // question or a request for notes) is passed to academic matching.
            const phrasePatterns = [
                /\bhow are you(?: doing| feeling)?\b/g,
                /\bhow have you been(?: doing)?\b/g,
                /\bhow is (?:it going|everything(?: going)?|your day(?: going)?|life)\b/g,
                /\bhow are things(?: going)?\b/g,
                /\bhow was (?:your day|everything)\b/g,
                /\bwhat is (?:up(?: with you)?|new|happening|going on|good)\b/g,
                /\bwhat is up(?: with you)?\b/g,
                /\bwhat are you (?:up to|doing)\b/g,
                /\bhow goes it\b/g,
                /\b(?:are you|you) (?:good|okay|alright)\b/g,
                /\bhope you are (?:well|doing well|doing good|fine)\b/g
            ];

            let remaining = String(text || '');
            let matchedPhrase = false;
            phrasePatterns.forEach(pattern => {
                if (pattern.test(remaining)) matchedPhrase = true;
                remaining = remaining.replace(pattern, ' ');
                pattern.lastIndex = 0;
            });

            if (!matchedPhrase) return false;
            remaining = remaining
                .replace(/\b(?:and|also|so|well|today|now|right now|these days|lately|at the moment|doing|feeling|going|good|fine|all|okay|ok|alright|bro|brother|dude|buddy|mate|man|my friend|friend|bestie|fam|dear|yaar|bhai|bhaiya|sir|maam|mam|madam|boss|ji|please|thanks|thank you|with|you|are|how|is|everything|things|day|life|up|to)\b/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            return remaining.length === 0;
        }

        function buildNaturalConversationResponse(type, markdown, sources = []) {
            return {
                markdown: markdown,
                sources: sources,
                intentId: 'natural_' + type,
                severity: 'none',
                isConversational: true,
                conversationType: type
            };
        }

        function getNaturalConversationResponse(query) {
            const rawText = String(query || '').trim();
            const normalized = normalizeNaturalConversationText(rawText);
            const text = stripNaturalConversationWrappers(normalized);
            const emojiOnlyLaughter = /^(?:😂|🤣|😄|😆|😁|😅|😹)+$/u.test(rawText.replace(/\s/g, ''));
            const emojiOnlyPositive = /^(?:👍|👌|🙏|❤️|❤|💯|🙌|👏|✅|🤝)+$/u.test(rawText.replace(/\s/g, ''));
            const punctuationOnlyQuestion = !normalized && /[?¿]/.test(rawText);
            const hasPreviousAnswer = Boolean(naturalConversationContext.lastSubstantiveMarkdown);
            let markdown = '';
            let type = '';
            let sources = [];

            if (!text && !emojiOnlyLaughter && !emojiOnlyPositive && !punctuationOnlyQuestion) return null;

            // 1. Small talk. The expression may contain informal wording, a greeting,
            //    a time reference, or a casual suffix such as "bro" or "yaar".
            if (/^(?:all good|everything good|everything okay|everything alright)$/.test(text) && /\?\s*$/.test(rawText)) {
                type = 'smalltalk';
                markdown = chooseNaturalConversationReply(type, [
                    "All good here. What's on your mind?",
                    "Doing well, thanks for checking. What would you like to discuss?"
                ]);
            } else if (isStandaloneNaturalSmallTalkMessage(text) || /^(?:(?:so|well|and)\s+)?(?:how are you(?: doing)?|how have you been|how have you been doing|how was your day|how was everything|how is it going|how are things(?: going)?|how is everything(?: going)?|how is your day(?: going)?|how is life|how is your day been|hope you are well|hope you are doing well|hope all is well|hope all is good|are you okay|you okay|are you alright|you alright|everything good|everything okay|everything alright|all good|how is it hanging|how do you do|what is good|what is up(?: with you)?|what are you up to|what are you doing|what is going on|what is happening|what is new|anything new|how have things been|you good|how goes it|kya haal hai|kya haal chaal hai|kaise ho|kaise hain|kaisa hai|kaisi ho|sab kaise ho|sab theek hai|sab badhiya|sab badiya|aur bata|aur batao|kya chal raha hai|kya scene hai|kya scene|sab theek|sab badhiya hai|sab badiya hai)(?:\s+(?:today|these days|lately|going|with you))?$/.test(text)) {
                type = 'smalltalk';
                markdown = chooseNaturalConversationReply(type, [
                    "I'm doing well and ready to help. How are things going with you?",
                    "All good here. What's on your mind today?",
                    "Doing well, thanks for asking. What would you like to discuss?",
                    "I'm here and ready to help. How's your day going?"
                ]);
            }
            // 2. A reciprocal question, usually after Circle AI has asked how the user is.
            else if (/^(?:what about you|and you|how about you|wbu)$/.test(text)) {
                type = 'reciprocal';
                markdown = chooseNaturalConversationReply(type, [
                    "I'm doing well, thanks for asking. What would you like to talk about?",
                    "All good here. I'm ready whenever you need a hand.",
                    "Doing well. What's on your mind?"
                ]);
            }
            // 3. User gives a status update, optionally returning the question.
            else if (/^(?:(?:(?:i am)\s+)?(?:good|fine|great|doing good|doing well|doing fine|doing okay|doing great|feeling good|feeling fine|not bad|not too bad|pretty good|pretty well|all good|alright|well)|i am (?:okay|ok|alright))(?:\s+(?:thanks|thank you))?(?:\s+(?:and you|what about you|how about you|how are you))?$/.test(text)) {
                type = 'status_update';
                if (/(?:and you|what about you|how about you|how are you)$/.test(text)) {
                    markdown = chooseNaturalConversationReply(type + '_reciprocal', [
                        "Glad to hear that. I'm doing well too, and I'm ready to help.",
                        "Good to hear. All good here as well. What's on your mind?"
                    ]);
                } else {
                    markdown = chooseNaturalConversationReply(type, [
                    "Good to hear. What would you like to work on today?",
                    "Glad to hear that. What's on your mind?",
                    "Nice. What can I help you with?"
                    ]);
                }
            }
            // 4. Low-detail social updates after a greeting or small-talk question.
            else if (/^(?:nothing much|not much|same old|same as usual|just chilling|just relaxing|nothing really|same old same old)$/.test(text)) {
                type = 'casual_update';
                markdown = chooseNaturalConversationReply(type, [
                    "Fair enough. Anything you'd like to work on, or are you just having a look around?",
                    "Sounds relaxed. We can pick a topic whenever you're ready.",
                    "No problem. Is there anything you'd like help finding today?"
                ]);
            } else if (/^(?:i am bored|im bored|bored|feeling bored|got nothing to do)$/.test(text)) {
                type = 'boredom';
                markdown = "We could make the time useful. Want to explore a BBA topic, find a learning resource, or work through a quick question?";
            }
            // 5. Availability and attention checks.
            else if (/^(?:are you there|you there|anyone there|is anyone there|are you active|are you listening|can you hear me|hello are you there|still there)$/.test(text)) {
                type = 'attention';
                markdown = chooseNaturalConversationReply(type, [
                    "I'm here. What do you need help with?",
                    "Yes, I'm here. What would you like to ask?",
                    "Still here. Send me what you're working on."
                ]);
            }
            // 6. A user may reply "you're welcome" after Circle AI thanks them.
            else if (/^(?:you are welcome|youre welcome|no need to thank me|dont mention it|my pleasure)$/.test(text)) {
                type = 'courtesy';
                markdown = chooseNaturalConversationReply(type, [
                    "Thanks. I appreciate it. What can I help you with next?",
                    "Appreciate that. What's next?"
                ]);
            }
            // 7. Farewells. Handle combinations such as "okay bye bro" and "gn yaar".
            else if (/^(?:(?:ok|okay|alright|cool)(?:\s+(?:then|so))?\s+)?(?:bye+|bye bye|goodbye|good bye|see you|see ya|see you later|see ya later|see you soon|cya|take care|good night and take care|good night take care|good night|goodnight|night|gn|sleep well|have a good day|have a nice day|talk later|ttyl|talk soon|catch you later|until next time|alvida|phir milenge|fir milenge|kal milte hain|milte hain|milte hai|chalta hu|chalta hoon|chalti hu|i have to go|gotta go|i am leaving|i should go|signing off)$/.test(text)) {
                type = 'farewell';
                markdown = chooseNaturalConversationReply(type, [
                    "See you. Good luck with your studies.",
                    "Take care. Come back whenever you need help with your BBA work.",
                    "Goodbye. Hope the rest of your day goes well.",
                    "See you later. We'll pick it up whenever you're back."
                ]);
            }
            // 8. Gratitude, including short forms and informal suffixes.
            else if (/^(?:(?:ok|okay|alright|cool)(?:\s+(?:then|so))?\s+)?(?:thank you|thanks?|thank u|thx|thnx|ty|tysm|shukriya|sukriya|dhanyavaad|dhanyawad|many thanks|much appreciated|appreciate it|i appreciate it)(?:\s+(?:a lot|so much|again|for that|for this|for your help|for helping|for explaining|for the notes|for the explanation))?$/.test(text)) {
                type = 'gratitude';
                markdown = chooseNaturalConversationReply(type, [
                    "You're welcome. Let me know when you need help with another BBA-related query.",
                    "You're welcome. That's what I'm here for.",
                    "No problem. We can continue whenever you need help.",
                    "Happy to help. What's next?"
                ]);
            }
            // 9. Compliments and positive feedback.
            else if (/^(?:(?:you are|youre|ur)\s+)?(?:great|awesome|amazing|helpful|the best|smart|brilliant|fantastic|excellent)(?:\s+(?:circle|ai|bro))?$/.test(text) || /^(?:great job|well done|nice work|brilliant|awesome|amazing|good job|that was helpful|that helped|perfect answer|you nailed it|love this|lovely|nice one)$/.test(text)) {
                type = 'compliment';
                markdown = chooseNaturalConversationReply(type, [
                    "Thank you. Let's keep the focus on what you need to get done.",
                    "Thanks. What should we work on next?",
                    "Appreciate that. What would you like to tackle next?"
                ]);
            }
            // 10. Apologies.
            else if (/^(?:sorry|sry|my bad|my apologies|i apologise|i apologize|apologies|sorry about that|oops|pardon me|forgive me|maaf karna|maaf kardo|maafi chahta hu|maafi chahti hu)$/.test(text)) {
                type = 'apology';
                markdown = chooseNaturalConversationReply(type, [
                    "No need to apologise. What would you like to work through?",
                    "That's alright. We can continue from here.",
                    "No worries. What would you like to do next?"
                ]);
            }
            // 11. Reciprocal courtesy such as "you too" or "same to you".
            else if (/^(?:you too|same to you|same here|me too|likewise|you as well)$/.test(text)) {
                type = 'reciprocal_courtesy';
                markdown = naturalConversationContext.lastConversationType === 'farewell'
                    ? "Thanks. You take care too."
                    : chooseNaturalConversationReply(type, [
                        "Thanks. What would you like to look at next?",
                        "Likewise. What's on your mind?"
                    ]);
            }
            // 12. Repeat the last substantive answer, keeping its source links.
            else if (/^(?:repeat|repeat that|say that again|can you repeat|could you repeat|can you explain again|explain again|repeat please|once again|one more time|again please|i missed that|what did you say|come again|please repeat|send that again)$/.test(text)) {
                type = 'repeat';
                if (hasPreviousAnswer) {
                    markdown = "Certainly. Here's the previous answer again:\n\n" + naturalConversationContext.lastSubstantiveMarkdown;
                    sources = naturalConversationContext.lastSubstantiveSources.slice();
                } else {
                    markdown = "There isn't an earlier answer in this chat to repeat. Send the question again, and I'll take it from there.";
                }
            }
            // 13. Requests to simplify or change the explanation style.
            else if (/^(?:simplify|make it simple|make it simpler|explain simply|explain in simple words|in simple words|easy language|explain in easy words|break it down|can you break it down|samjhao|samjha do|simple mein samjhao|easy mein samjhao|hindi mein samjhao|hinglish mein samjhao|explain in hindi|explain in hinglish|in short|make it shorter|summarise that|summarize that)$/.test(text)) {
                type = 'simplify';
                markdown = hasPreviousAnswer
                    ? "Sure. Which part of my previous answer should I simplify? You can mention the heading, step, or sentence."
                    : "Sure. Send me the topic or passage, and tell me whether you prefer simple English, Hindi, or Hinglish.";
            }
            // 14. Confusion and clarification signals.
            else if (/^(?:i do not understand|i dont understand|i dont get it|dont understand|dont get it|not clear|im confused|i am confused|confused|i do not know|not sure|what do you mean|huh|samajh nahi aya|samajh nahi aaya|samajh nahi aayi|samajh nahi raha|samajh nahi rahi|clear nahi hua|clear nahi hai|matlab)$/.test(text) || punctuationOnlyQuestion) {
                type = 'confusion';
                markdown = hasPreviousAnswer
                    ? "That's alright. Which part of my previous answer was unclear? Point me to the sentence or idea, and I'll break it down."
                    : "That's alright. Tell me what you're trying to understand, and I'll help you work through it.";
            }
            // 15. Waiting / temporary pause.
            else if (/^(?:wait|brb|one sec|one second|hold on|just a minute|give me a moment|ek minute|ruko|ruk jao|wait a moment|just a sec)$/.test(text)) {
                type = 'wait';
                markdown = chooseNaturalConversationReply(type, [
                    "Sure. Take your time.",
                    "No problem. I'll be here when you're ready.",
                    "Of course. Continue whenever you're ready."
                ]);
            }
            // 16. Laughter and positive emoji reactions.
            else if (/^(?:(?:ha){2,}|(?:he){2,}|(?:lol|lo){2,}|lmao|rofl|haha|hehe)$/.test(text) || emojiOnlyLaughter) {
                type = 'laughter';
                markdown = chooseNaturalConversationReply(type, [
                    "What did I miss?",
                    "Glad that made you laugh. What's next?",
                    "Fair enough. What are we looking at next?"
                ]);
            } else if (emojiOnlyPositive) {
                type = 'positive_reaction';
                markdown = chooseNaturalConversationReply(type, [
                    "Got it.",
                    "Alright. Let me know what you'd like to do next.",
                    "Understood."
                ]);
            }
            // 17. General help request.
            else if (/^(?:help|help me|i need help|can you help|can you help me|please help|need help|help needed|i need your help)$/.test(text)) {
                type = 'help_request';
                markdown = "Sure. Tell me what you're trying to do. I can help with BBA programme information, examinations, study resources, and Circle AI features.";
            }
            // 18. Contextual follow-ups that would otherwise often fall into fallback.
            //     This is intentionally limited to short references. Detailed questions
            //     are left for the academic matcher below.
            else if (/^(?:why|why though|how so|how|what|when|where|which|and|then|so|really|meaning|meaning please|example|examples|give example|give me an example|one example|can you explain this|can you explain that|can you explain it|can you explain the first one|can you explain the second one|explain this|explain that|explain it|can you elaborate|what do you mean by that|why is this|why is that|why so|what is this|what is that|what is it|give examples|another example|one more example|elaborate|elaborate on that|expand on that|what about this|what about that|what about it|what about the first one|what about first one|what about the first|what about first|what about the second one|what about second one|what about the second|what about second|what about the third one|what about third one|what about the third|what about third|what about the last one|what about the other one|what about the other|how about the second|how about the first|which was the second one|what is the second one|explain the first one|explain the second one|explain the third one|the other one|other option|this option|that option|this point|that point|option one|option two|option 1|option 2|point one|point two|point 1|point 2|second one|third one|first one|last one|the first one|the second one|the third one|the last one|that one|this one|that|this|it|and then what|then what|what next|now what|what should i do|what should we do|next step|why is that|how come|is that so|are you sure)$/.test(text)) {
                type = 'contextual_followup';
                if (hasPreviousAnswer) {
                    markdown = chooseNaturalConversationReply(type, [
                        "I can clarify that. Which specific point in my previous answer are you referring to?",
                        "Sure. Tell me which sentence, option, or idea you mean, and I'll explain it further.",
                        "Let's unpack it. Are you asking about the main point or one particular detail from my previous answer?"
                    ]);
                } else {
                    markdown = "Could you add a little more detail or send the topic you're referring to? I'll take it from there.";
                }
            }
            // 19. Continue / expand requests.
            else if (/^(?:continue|go on|tell me more|more details|elaborate more|what else|and then|next|carry on|aage batao|aur batao|go ahead|keep going)$/.test(text)) {
                type = 'followup';
                markdown = hasPreviousAnswer
                    ? "Sure. Which part of the previous answer would you like me to expand on?"
                    : "What would you like me to continue with? Send the topic or question, and I'll take it from there.";
            }
            // 20. Non-committal responses.
            else if (/^(?:maybe|maybe later|not sure yet|i will think about it|let me think|i guess|probably|i think so)$/.test(text)) {
                type = 'uncertain';
                markdown = chooseNaturalConversationReply(type, [
                    "That's fine. Take your time and let me know when you're ready.",
                    "No rush. We can decide whenever you have a clearer idea."
                ]);
            }
            // 21. Agreement.
            else if (/^(?:(?:ok|okay|alright|cool)\s+)?(?:yes|yeah|yep|yup|sure|absolutely|definitely|correct|of course|haan|han|haan ji|han ji|ha|haa|bilkul|ji|yes please|yeah please|sounds good|works for me|that works|lets do it|let us do it|go for it|please proceed|lets begin|deal|bet|i agree)$/.test(text)) {
                type = 'agreement';
                if (naturalConversationContext.lastAssistantAskedQuestion) {
                    markdown = naturalConversationContext.lastAssistantQuestionKind === 'yes_no'
                        ? "Great. Let's go ahead with that. Share any details I should take into account."
                        : "Alright. Please share the detail or option you have in mind, and we'll continue from there.";
                } else {
                    markdown = chooseNaturalConversationReply(type, [
                        "Great. Let's keep going.",
                        "Alright. What would you like to work on next?",
                        "Sounds good. What's next?"
                    ]);
                }
            }
            // 22. Disagreement.
            else if (/^(?:(?:ok|okay|alright)\s+)?(?:no|nope|nah|not really|not now|no thanks|never mind|nevermind|forget it|leave it|doesnt matter|nahi|nahi yaar|na|bilkul nahi|that does not work|that wont work)$/.test(text)) {
                type = 'disagreement';
                markdown = naturalConversationContext.lastAssistantAskedQuestion
                    ? "No problem. We can take a different approach. What would work better for you?"
                    : "Understood. What would you prefer instead?";
            }
            // 23. Acknowledgements, including casual spellings.
            else if (/^(?:(?:ok|okay|alright)\s+)?(?:ok|okay|okey|k|kk|alright|all right|got it|gotcha|understood|i see|makes sense|noted|cool|fine|fair enough|right|great|perfect|nice|sounds good|no problem|no worries|you are welcome|youre welcome|thik hai|theek hai|accha|acha|achha|samajh gaya|samajh gayi|samajh gya|samajh gyi|theek|thik|hmm|hmmm|hm|sure thing|okay then|alright then|aha|uh huh|uh-huh|i understand|i got it|done|deal|no worries|dont worry|koi baat nahi|koi na)$/.test(text)) {
                type = 'acknowledgement';
                markdown = naturalConversationContext.lastAssistantAskedQuestion
                    ? "No rush. You can answer the question above whenever you're ready, or send your next question."
                    : chooseNaturalConversationReply(type, [
                        "Got it. Let me know what you'd like to look at next.",
                        "Alright. We can move to the next point whenever you're ready.",
                        "Understood. What's next?",
                        "Okay. I'm following."
                    ]);
            }
            // 24. Welcome back.
            else if (/^(?:im back|i am back|back again|im here again|im back now)$/.test(text)) {
                type = 'welcome_back';
                markdown = chooseNaturalConversationReply(type, [
                    "Welcome back, {{Name}}. What would you like to work on?",
                    "Good to have you back. What can I help you with?",
                    "Welcome back. Where should we pick up?"
                ]);
            }
            // 25. Casual greetings, including time-of-day greetings and Hinglish.
            else if (/^(?:hi+|hello+|hey+|yo|hiya|hola|namaste|namaskar|pranam|sup|gm|good morning|morning|good afternoon|afternoon|good evening|evening|good day|howdy|nice to meet you|pleased to meet you|long time no see|good to see you|just saying hi|kya haal|kaise chal raha hai|kaisa chal raha hai)(?:\s+(?:there|everyone|guys|team|folks|all))?$/.test(text)) {
                type = 'greeting';
                markdown = chooseNaturalConversationReply(type, [
                    "Hi {{Name}}. What would you like to work on today?",
                    "Hey {{Name}}. What can I help you find?",
                    "Hello {{Name}}. What are we figuring out today?",
                    "Hi. Ask me about your BBA programme, examinations, or study resources.",
                    "Hey. What are you working on today?"
                ]);
            }
            // 26. Low-risk conversational identity questions.
            else if (/^(?:are you human|are you a human|are you real|are you a bot|are you ai|are you an ai|are you a robot|are you chatgpt|do you use chatgpt|who are you|what are you|what is your name|whats your name|what can you do|what can you help me with|what can i ask you|what do you do)$/.test(text)) {
                type = 'identity';
                markdown = "I'm Circle AI, a digital assistant built to help BBA students find programme information, examination updates, syllabus and exam-pattern details, study resources, recorded lectures, and learning materials. I'm not a human. This version of Circle AI uses its website knowledge base and programmed response rules rather than a live ChatGPT conversation model.";
            }
            // 27. Conversation invitation.
            else if (/^(?:can we talk|lets talk|let us talk|just chatting|i want to chat|wanna chat|talk to me|are you free|can i ask you something|can i ask a question|i have a question|i want to ask something|quick question|got a question)$/.test(text)) {
                type = 'chat_invitation';
                markdown = chooseNaturalConversationReply(type, [
                    "Sure. What's on your mind?",
                    "Of course. What would you like to talk about?",
                    "We can talk. What's happening?"
                ]);
            }
            else {
                return null;
            }

            return buildNaturalConversationResponse(type, markdown, sources);
        }

        function rememberNaturalConversationTurn(query, responseData) {
            naturalConversationContext.lastUserMessage = query;
            naturalConversationContext.lastIntentId = responseData.intentId || null;
            naturalConversationContext.lastConversationType = responseData.conversationType || null;
            naturalConversationContext.turnCount += 1;

            // Preserve the latest non-conversational answer and its sources for
            // repeat, clarification, and follow-up messages.
            if (!responseData.isConversational) {
                naturalConversationContext.lastSubstantiveUserMessage = query;
                naturalConversationContext.lastSubstantiveMarkdown = responseData.markdown || '';
                naturalConversationContext.lastSubstantiveSources = Array.isArray(responseData.sources)
                    ? responseData.sources.map(source => ({ ...source }))
                    : [];
                naturalConversationContext.lastSubstantiveIntentId = responseData.intentId || null;
            }

            // Ignore question marks inside Markdown links, URLs, or embedded HTML.
            // They are source syntax, not questions asked by Circle AI.
            const answerText = String(responseData.markdown || '')
                .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
                .replace(/https?:\/\/\S+/g, '')
                .replace(/<[^>]*>/g, ' ')
                .trim();
            const questionMatches = answerText.match(/[^\n?]*\?/g) || [];
            naturalConversationContext.lastAssistantQuestionText = questionMatches.length
                ? questionMatches[questionMatches.length - 1].trim()
                : '';
            naturalConversationContext.lastAssistantAskedQuestion = Boolean(naturalConversationContext.lastAssistantQuestionText);

            const questionStart = naturalConversationContext.lastAssistantQuestionText.toLowerCase();
            naturalConversationContext.lastAssistantQuestionKind = /^(?:would you|do you|did you|can you|could you|should you|is it|are you|have you|will you|shall we|is there|are there)\b/.test(questionStart)
                ? 'yes_no'
                : (naturalConversationContext.lastAssistantAskedQuestion ? 'open' : 'none');
        }

        /*******************************************************
         * INFINITE SUGGESTION PILL SYSTEM
         *******************************************************/
        const fixedSuggestions = [
            // Keep the two community actions first, as in the original Ask carousel.
            { text: 'Follow on LinkedIn', url: 'https://www.linkedin.com/in/satyaprakashsamal/' },
            { text: 'Want to join BBA Circle?', url: 'https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My' },
            // The Academic Predictor is the first interactive prompt after the two community links.
            { text: 'Try Academic Predictor', action: 'academic-predictor', featured: true },
            // Newly updated Semester 2 information follows the predictor.
            { text: 'What are the new Practice Quiz rules for Semester 2?' },
            { text: 'Which Harvard ManageMentor modules are mandatory?' },
            { text: 'What is the Harvard ManageMentor completion deadline?' },
            { text: 'When does Semester 2 begin?' },
            { text: 'When are Semester 2 Master Classes and course contents released?' },
            { text: 'When is Quiz 1 scheduled for Semester 2?' },
            { text: 'When is the Semester 2 Mid-Term Examination?' },
            { text: 'When is Quiz 2 scheduled for Semester 2?' },
            { text: 'When is the Semester 2 End-Term Examination?' },
            { text: 'Show all important Semester 2 dates.' }
        ];

        // Suggestion data is also created lazily, together with the Ask intent database.
        let categorizedSuggestions = {};
        let availableCategories = [];
        let weightedSuggestionCategories = [];
        let lastCategory = null;
        let recentPrompts = [];

        function ensureAskDataLoaded() {
            if (knowledgeBase !== null) return;
            knowledgeBase = createKnowledgeBase();
            categorizedSuggestions = {};

            // Mark the base as loaded before intent validation to avoid re-entrant loading.
            knowledgeBase.forEach(intent => {
                const eligiblePrompts = (intent.suggestionPool || []).filter(prompt => {
                    try {
                        return matchIntent(prompt).intentId === intent.id;
                    } catch (_) {
                        return false;
                    }
                });
                if (eligiblePrompts.length > 0) {
                    if (!categorizedSuggestions[intent.category]) categorizedSuggestions[intent.category] = [];
                    categorizedSuggestions[intent.category].push(...eligiblePrompts);
                }
            });

            availableCategories = Object.keys(categorizedSuggestions);
            // Prioritise current End-Term syllabus prompts in the random carousel.
            weightedSuggestionCategories = availableCategories.flatMap(category =>
                category === 'End-Term Syllabus' ? [category, category, category] : [category]
            );
            resetSuggestionGenerator();
        }
        
        // Generator function for infinite suggestions
        function* suggestionGenerator() {
            while (true) {
                let cat;
                // Choose a random category different from the last one
                do {
                    cat = weightedSuggestionCategories[Math.floor(Math.random() * weightedSuggestionCategories.length)];
                } while (cat === lastCategory && availableCategories.length > 1);
                
                lastCategory = cat;
                
                // Shuffle the prompts in the chosen category
                let prompts = [...categorizedSuggestions[cat]].sort(() => 0.5 - Math.random());
                
                let selectedPrompt = null;
                for (let p of prompts) {
                    if (!recentPrompts.includes(p)) {
                        selectedPrompt = p;
                        break;
                    }
                }
                
                // If all prompts in this category have been used recently, just pick the first one
                if (!selectedPrompt) {
                    selectedPrompt = prompts[0];
                }
                
                // Manage recent prompts history to avoid immediate repetition
                recentPrompts.push(selectedPrompt);
                if (recentPrompts.length > 15) {
                    recentPrompts.shift();
                }
                
                yield selectedPrompt;
            }
        }
        
        let suggGen = null;
        
        function resetSuggestionGenerator() {
            lastCategory = null;
            recentPrompts = [];
            suggGen = suggestionGenerator();
        }

        let isAppendingSuggestions = false;
        function loadMoreSuggestions(container) {
            if (isAppendingSuggestions) return;
            isAppendingSuggestions = true;
            
            const fragment = document.createDocumentFragment();
            for (let i = 0; i < 5; i++) {
                const q = suggGen.next().value;
                fragment.appendChild(createSuggestionPillElement(q));
            }
            
            container.appendChild(fragment);
            
            setTimeout(() => { isAppendingSuggestions = false; }, 100);
        }

        function renderSuggestionPills() {
            ensureAskDataLoaded();
            const container = document.getElementById('suggestion-pills');
            container.innerHTML = '';
            
            // Add fixed pills
            fixedSuggestions.forEach(item => {
                container.appendChild(createSuggestionPillElement(item.text, Boolean(item.url), item.url || '', item));
            });

            resetSuggestionGenerator();
            
            // Initial load of random pills
            for (let i = 0; i < 15; i++) {
                container.appendChild(createSuggestionPillElement(suggGen.next().value));
            }
            
            container.classList.remove('hidden');
            container.style.opacity = '0';
            container.style.transform = 'translateY(6px)';
            
            void container.offsetWidth;
            
            container.style.opacity = '1';
            container.style.transform = 'translateY(0)';
            
            container.scrollLeft = 0;
        }

        /*******************************************************
         * ASK: MY LIBRARY (reads existing per-lecture local notes)
         *******************************************************/
        function getCircleLibraryEntries() {
            const sourceNotes = learnNotes && typeof learnNotes === 'object' ? learnNotes : {};
            const courseOrder = Object.keys(LEARN_COURSES);
            return Object.entries(sourceNotes).map(([key, rawNote]) => {
                const note = String(rawNote == null ? '' : rawNote).trim();
                const separator = key.lastIndexOf('::');
                if (!note || separator < 1) return null;
                const courseId = key.slice(0, separator);
                const index = Number.parseInt(key.slice(separator + 2), 10);
                if (!Number.isInteger(index) || index < 0) return null;
                const course = LEARN_COURSES[courseId];
                return {
                    key,
                    note,
                    courseId,
                    courseName: course ? course.name : courseId,
                    courseOrder: courseOrder.indexOf(courseId) < 0 ? courseOrder.length : courseOrder.indexOf(courseId),
                    index
                };
            }).filter(Boolean).sort((a, b) => {
                if (a.courseOrder !== b.courseOrder) return a.courseOrder - b.courseOrder;
                if (a.courseId !== b.courseId) return a.courseName.localeCompare(b.courseName);
                return a.index - b.index;
            });
        }

        function createCircleLibraryPromotion() {
            if (!isCircleOneShotPromoActive()) return null;
            const message = "Hi Satya! I'm interested in The Circle One-Shot Notes Bundle for ₹249. Could you please share the free sample notes and payment details so I can make an informed decision?";
            const card = document.createElement('section');
            card.className = 'circle-library-promo-card';
            card.setAttribute('aria-label', 'Pinned One-Shot Notes promotion');

            const heading = document.createElement('strong');
            heading.className = 'circle-library-promo-title';
            heading.textContent = 'Invest in your academic comeback.';

            const description = document.createElement('p');
            description.className = 'circle-library-promo-description';
            description.textContent = 'Get the complete BBA One-Shot Notes Bundle for ₹249.';

            const divider = document.createElement('div');
            divider.className = 'circle-library-promo-divider';
            divider.setAttribute('aria-hidden', 'true');

            const actions = document.createElement('div');
            actions.className = 'circle-library-promo-actions';

            const sampleLink = document.createElement('a');
            sampleLink.className = 'circle-library-promo-link';
            sampleLink.href = 'https://shorturl.at/HXHk1';
            sampleLink.target = '_blank';
            sampleLink.rel = 'noopener noreferrer';
            sampleLink.textContent = 'Checkout the Sample notes →';

            const bundleLink = document.createElement('a');
            bundleLink.className = 'circle-library-promo-link';
            bundleLink.href = `https://wa.me/918962007267?text=${encodeURIComponent(message)}`;
            bundleLink.target = '_blank';
            bundleLink.rel = 'noopener noreferrer';
            bundleLink.textContent = 'Grab the Bundle';

            actions.append(sampleLink, bundleLink);
            card.append(heading, description, divider, actions);
            return card;
        }

        function renderCircleLibraryNotes() {
            const list = document.getElementById('circle-library-note-list');
            if (!list) return;
            list.replaceChildren();
            // This promotional resource is pinned only until its fixed expiry; it is not stored with user notes.
            const promotion = createCircleLibraryPromotion();
            if (promotion) list.appendChild(promotion);
            const entries = getCircleLibraryEntries();

            if (!entries.length) {
                const empty = document.createElement('div');
                empty.className = 'circle-library-empty';
                const title = document.createElement('strong');
                title.textContent = 'No saved notes yet';
                const copy = document.createElement('p');
                copy.textContent = 'Open Learn, choose a video, and write a note in My Notes. Your saved notes will appear here.';
                empty.append(title, copy);
                list.appendChild(empty);
                return;
            }

            const courseIds = [...new Set(entries.map(entry => entry.courseId))];
            courseIds.forEach(courseId => {
                const groupEntries = entries.filter(entry => entry.courseId === courseId);
                const section = document.createElement('section');
                section.className = 'circle-library-course-group';
                const heading = document.createElement('div');
                heading.className = 'circle-library-course-heading';
                const courseTitle = document.createElement('span');
                courseTitle.textContent = groupEntries[0].courseName;
                const count = document.createElement('span');
                count.className = 'circle-library-course-count';
                count.textContent = `${groupEntries.length} ${groupEntries.length === 1 ? 'note' : 'notes'}`;
                heading.append(courseTitle, count);
                section.appendChild(heading);

                groupEntries.forEach(entry => {
                    const card = document.createElement('button');
                    card.type = 'button';
                    card.className = 'circle-library-note-card';
                    card.dataset.noteKey = entry.key;
                    card.setAttribute('aria-label', `Open notes for ${entry.courseName}, lecture ${entry.index + 1}`);

                    const copy = document.createElement('span');
                    copy.className = 'circle-library-note-copy';
                    const title = document.createElement('span');
                    title.className = 'circle-library-note-title';
                    title.textContent = `Lecture ${String(entry.index + 1).padStart(2, '0')}`;
                    const preview = document.createElement('span');
                    preview.className = 'circle-library-note-preview';
                    const flattened = entry.note.replace(/\s+/g, ' ').trim();
                    preview.textContent = flattened.length > 150 ? `${flattened.slice(0, 147)}…` : flattened;
                    copy.append(title, preview);

                    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                    arrow.setAttribute('viewBox', '0 0 24 24');
                    arrow.setAttribute('aria-hidden', 'true');
                    arrow.classList.add('circle-library-note-arrow');
                    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    path.setAttribute('d', 'M5 12h14M13 5l7 7-7 7');
                    arrow.appendChild(path);
                    card.append(copy, arrow);
                    card.addEventListener('click', () => openCircleLibraryNote(entry.key));
                    section.appendChild(card);
                });
                list.appendChild(section);
            });
        }

        function openCircleLibraryNote(noteKey) {
            const entry = getCircleLibraryEntries().find(item => item.key === noteKey);
            if (!entry) return;
            const listView = document.getElementById('circle-library-list-view');
            const detailView = document.getElementById('circle-library-detail-view');
            const title = document.getElementById('circle-library-detail-title');
            const body = document.getElementById('circle-library-detail-note');
            if (!listView || !detailView || !title || !body) return;
            title.textContent = `${entry.courseName} · Lecture ${String(entry.index + 1).padStart(2, '0')}`;
            body.textContent = entry.note;
            listView.hidden = true;
            detailView.hidden = false;
            document.getElementById('circle-library-scroll-area').scrollTop = 0;
        }

        function openCircleLibraryModal() {
            flushLearnNotesSave();
            renderCircleLibraryNotes();
            const modal = document.getElementById('circle-library-modal');
            const listView = document.getElementById('circle-library-list-view');
            const detailView = document.getElementById('circle-library-detail-view');
            const scrollArea = document.getElementById('circle-library-scroll-area');
            if (!modal) return;
            if (listView) listView.hidden = false;
            if (detailView) detailView.hidden = true;
            if (scrollArea) scrollArea.scrollTop = 0;
            modal.classList.add('show');
            modal.setAttribute('aria-hidden', 'false');
            const closeButton = document.getElementById('circle-library-close');
            if (closeButton) closeButton.focus({ preventScroll: true });
        }

        function closeCircleLibraryModal() {
            const modal = document.getElementById('circle-library-modal');
            if (!modal) return;
            modal.classList.remove('show');
            modal.setAttribute('aria-hidden', 'true');
            const listView = document.getElementById('circle-library-list-view');
            const detailView = document.getElementById('circle-library-detail-view');
            if (listView) listView.hidden = false;
            if (detailView) detailView.hidden = true;
        }

        function setupCircleLibraryUI() {
            const openButton = document.getElementById('my-library-btn');
            const closeButton = document.getElementById('circle-library-close');
            const backButton = document.getElementById('circle-library-back');
            const modal = document.getElementById('circle-library-modal');
            if (openButton) openButton.addEventListener('click', openCircleLibraryModal);
            if (closeButton) closeButton.addEventListener('click', closeCircleLibraryModal);
            if (backButton) backButton.addEventListener('click', () => {
                const listView = document.getElementById('circle-library-list-view');
                const detailView = document.getElementById('circle-library-detail-view');
                if (detailView) detailView.hidden = true;
                if (listView) listView.hidden = false;
                const scrollArea = document.getElementById('circle-library-scroll-area');
                if (scrollArea) scrollArea.scrollTop = 0;
            });
            if (modal) modal.addEventListener('click', event => {
                if (event.target === modal) closeCircleLibraryModal();
            });
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && modal && modal.classList.contains('show')) {
                    closeCircleLibraryModal();
                }
            });
        }

        /*******************************************************
         * 3. STATE, UTILS & INITIALIZATION
         *******************************************************/
        let userName = "";
        let greetingLoopActive = false;
        let greetingLoopRunId = 0;
        let greetingRotationTimer = null;
        let greetingRotationFadeTimer = null;
        let greetingRotationHiddenTimer = null;
        let greetingRotationFrame = null;
        let greetingCurrentIndex = -1;
        let greetingRotatorElement = null;
        const GREETING_HOLD_MS = 15000;
        const GREETING_FADE_MS = 700;
        const GREETING_HIDDEN_MS = 2000;
        let isChatMode = false;
        let isProcessing = false;
        let circleReturningUser = false;

        /* Unified shell + Learn state */
        let profilePhotoDataUrl = localStorage.getItem('circle_v2_profile_photo_data_url') || '';
        let circleUserId = localStorage.getItem('circle_v2_user_id') || '';
        let circlePhoneNumber = localStorage.getItem('circle_v2_phone_number') || '';
        let learnPlayer = null;
        let learnPlayerReady = false;
        let learnPlayerApiLoading = false;
        let learnActiveCourseId = localStorage.getItem('circle_v2_learn_active_course') || 'businessCommunication';
        let learnPlaylistIds = [];
        let learnActiveIndex = 0;
        let learnLastSkipKey = null;
        let learnRestoringSavedIndex = null;
        let learnFocusSavedThumbnailPending = false;
        let learnProgress = {};
        let learnProgressSheetLastKey = '';
        let learnProgressSheetLastAt = 0;
        let learnCourseStats = {};
        let learnNotes = {};
        let learnNotesSaveTimer = null;
        let learnPlaylistRefreshTimer = null;
        let learnPreloadStarted = false;
        const learnPreloadedThumbnailIds = new Set();
        const learnThumbnailPreloadImages = new Set();

        // Adaptive Learn preloading is based on local, privacy-preserving usage history.
        const CIRCLE_LEARN_USAGE_STORAGE_KEY = 'circle_v2_learn_usage_pattern_v1';
        const CIRCLE_LEARN_USAGE_CONFIG = Object.freeze({
            qualifyingDays: 3,
            qualifyingWindowDays: 7,
            historyRetentionDays: 14,
            minimumActiveSessionMs: 25000,
            recentActivityWindowMs: 20000,
            tickIntervalMs: 5000,
            initialActivityGraceMs: 1200,
            preloadCooldownMs: 6 * 60 * 60 * 1000,
            thumbnailPreloadCount: 3
        });
        let learnUsageSession = null;
        let learnUsageTickTimer = null;
        let learnUsageActivityTrackingInstalled = false;
        let learnPreloadEnvironmentListenersInstalled = false;
        let learnPreloadIdleCallbackId = null;
        let learnPreloadFallbackTimer = null;
        let learnLeftLayout = 'half';
        let profileEditPhotoDataUrl = profilePhotoDataUrl;
        let learnPendingNotePayload = null;
        let learnStudyContextKey = '';
        let learnActiveRightPanel = 'playlist';
        let learnMobileOpenPanel = null;

        try {
            learnCourseStats = JSON.parse(localStorage.getItem('circle_v2_learn_course_stats_v1') || '{}') || {};
        } catch (_) {
            learnCourseStats = {};
        }
        try {
            learnNotes = JSON.parse(localStorage.getItem('circle_v2_learn_notes_v1') || '{}') || {};
        } catch (_) {
            learnNotes = {};
        }
        try {
            const storedLeftLayout = localStorage.getItem('circle_v2_learn_left_layout_v1');
            const normalizedLeftLayout = storedLeftLayout === 'learning-collapsed' ? 'learning-collapsed' : 'learning-expanded';
            learnLeftLayout = normalizedLeftLayout;
        } catch (_) {}
        try {
            learnProgress = JSON.parse(localStorage.getItem('circle_v2_learn_progress_v2') || '{}') || {};
        } catch (_) {
            learnProgress = {};
        }

        const LEARN_INTRO_SKIP_SECONDS = 10;
        let learnContentLanguage = localStorage.getItem('circle_v2_content_language') === 'english'
            ? 'english'
            : 'hindi';

        const LEARN_COURSES = {
            businessCommunication: {
                name: 'Business Communication',
                type: 'playlist',
                playlistId: 'PL59tH4pjx8SAWnw-k80wuzLi-l9HIqYzf',
                playlists: {
                    hindi: 'PL59tH4pjx8SAWnw-k80wuzLi-l9HIqYzf',
                    english: 'PLO6lKmVH-LHc'
                },
                code: 'BBA111'
            },
            businessMathematics: {
                name: 'Business Mathematics',
                type: 'playlist',
                playlistId: 'PL59tH4pjx8SALcAYjbujfMUwAI4S9Cx9c',
                playlists: {
                    hindi: 'PL59tH4pjx8SALcAYjbujfMUwAI4S9Cx9c',
                    english: 'PLdrrCj5qtwEY'
                },
                code: 'BBA113'
            },
            computerApplications: {
                name: 'Computer Application for Business',
                type: 'playlist',
                playlistId: 'PL59tH4pjx8SCk7LmDwxbmiYXrwn4DaZZm',
                playlists: {
                    hindi: 'PL59tH4pjx8SCk7LmDwxbmiYXrwn4DaZZm',
                    english: 'PLNOcwfLgABHA'
                },
                code: 'BBA112'
            },
            marketingSales: {
                name: 'Marketing and Sales Management',
                type: 'playlist',
                playlistId: 'PL59tH4pjx8SCqngJcM7uWg81BnOXiuaNM',
                playlists: {
                    hindi: 'PL59tH4pjx8SCqngJcM7uWg81BnOXiuaNM',
                    english: 'PLFWJQ2yMZzHk'
                },
                code: 'BBA114'
            },
            entrepreneurship: {
                name: 'Entrepreneurship Basics',
                type: 'playlist',
                playlistId: 'PL59tH4pjx8SB2v1pdapHJcxcGq-Mj4r4-',
                playlists: {
                    hindi: 'PL59tH4pjx8SB2v1pdapHJcxcGq-Mj4r4-',
                    english: 'PLLMJCuaH86dA'
                },
                code: 'BBA115'
            }
        };
        
                const sleep = ms => new Promise(r => setTimeout(r, ms));

        function formatText(text, name) {
            if (name) {
                const cleanName = name.charAt(0).toUpperCase() + name.slice(1);
                return text.replace(/\{\{Name\}\}/g, cleanName);
            } else {
                let res = text.replace(/\{\{Name\}\},\s*([a-z])/g, (match, p1) => p1.toUpperCase());
                res = res.replace(/,\s*\{\{Name\}\}/g, "");
                res = res.replace(/\s*\{\{Name\}\}/g, "");
                return res;
            }
        }

        async function logToGoogleSheets(data, options = {}) {
            const body = JSON.stringify(data);
            try {
                await fetch(GOOGLE_SHEETS_ENDPOINT, {
                    method: 'POST',
                    mode: 'no-cors',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body,
                    // Profile requests include a Base64 image and can exceed the Fetch keepalive body limit (64 KiB).
                    // Keep the existing behavior for small analytics events, but send profile uploads as regular requests.
                    keepalive: data.type !== 'user_profile',
                    cache: 'no-store'
                });
                return true;
            } catch (err) {
                if (options.requireConnection) throw err;
                /* Best-effort analytics for non-interactive background events. */
                console.warn("Analytics logging failed silently.", err);
                return false;
            }
        }


        /* Ask prompt logging runs as a background network request so Apps Script
           latency never blocks local answer generation. The Ask UI still checks
           navigator.onLine before accepting a prompt. */
        async function logAskPromptToGoogleSheets(prompt) {
            if (!prompt || !prompt.trim()) return false;
            return logToGoogleSheets({
                type: 'ask_prompt',
                userId: circleUserId,
                name: userName,
                prompt: prompt.trim(),
                timestamp: new Date().toISOString()
            }, { requireConnection: true });
        }

        /* Learn progress logging intentionally stays minimal. The backend upserts
         * one row per User ID + Course Code, keeping the latest lecture only.
         * YouTube video IDs, titles, playback times and event labels are not sent. */
        function logLearnProgressToGoogleSheets(_eventName) {
            if (!circleUserId || !learnActiveCourseId) return;
            let index = Number.isInteger(learnActiveIndex) ? learnActiveIndex : 0;
            if (learnPlayer && learnPlayerReady) {
                try {
                    const pIndex = safeLearnPlaylistIndex();
                    if (Number.isInteger(pIndex) && pIndex >= 0) index = pIndex;
                } catch (_) {}
            }

            const key = [circleUserId, learnActiveCourseId, index].join('|');
            const now = Date.now();

            /* Avoid excessive duplicate writes while preserving the latest lesson
             * state. The backend upserts by User + Course. */
            if (key === learnProgressSheetLastKey && now - learnProgressSheetLastAt < 15000) return;
            learnProgressSheetLastKey = key;
            learnProgressSheetLastAt = now;

            void logToGoogleSheets({
                type: 'video_progress',
                userId: circleUserId,
                name: userName,
                courseId: learnActiveCourseId,
                lectureNumber: index + 1,
                timestamp: new Date().toISOString()
            });
        }

        document.addEventListener("DOMContentLoaded", () => {
            const isRegistered = localStorage.getItem('circle_v2_user_registered');
            userName = localStorage.getItem('circle_v2_username') || "";
            const storedPhoneValidation = validateIndianMobileNumber(circlePhoneNumber);
            circlePhoneNumber = storedPhoneValidation.valid ? storedPhoneValidation.normalized : '';
            if (circlePhoneNumber) localStorage.setItem('circle_v2_phone_number', circlePhoneNumber);
            else localStorage.removeItem('circle_v2_phone_number');
            const hasCompleteLocalProfile = Boolean(isRegistered === 'true' && userName && profilePhotoDataUrl && circlePhoneNumber);
            circleReturningUser = hasCompleteLocalProfile;
            if (circleReturningUser) recordCircleDonationActiveDay();

            const savedContentLanguage = localStorage.getItem('circle_v2_content_language');
            learnContentLanguage = savedContentLanguage === 'english' ? 'english' : 'hindi';
            const contentLanguageSelect = document.getElementById('content-language-select');
            if (contentLanguageSelect) contentLanguageSelect.value = learnContentLanguage;
            
            
            // Improve Circle Preference
            const savedImproveSetting = getPreference('circleImproveEnabled', 'true');
            const improveToggleEl = document.getElementById('improve-circle-toggle');
            improveToggleEl.checked = savedImproveSetting === 'true';
            
            // Model selector migration: in the previous build, "swift" represented
            // the Swift 2o experience. Preserve that preference under its new ID,
            // retain an explicitly saved Core choice, and default new users to Swift 2o.
            const modelSelectorMigrationKey = 'circleModelSelectorV2Applied';
            let currentModel = getPreference('circleSelectedModel', null);
            if (getPreference(modelSelectorMigrationKey, 'false') !== 'true') {
                if (currentModel === 'swift' || !currentModel) currentModel = 'swift2o';
                setPreference(modelSelectorMigrationKey, 'true');
            }
            if (!['core', 'swift', 'swift2o'].includes(currentModel)) {
                currentModel = 'swift2o';
            }
            setPreference('circleSelectedModel', currentModel);
            selectModelUI(currentModel);
            if (!circleUserId) {
                circleUserId = (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : ('circle_' + Date.now() + '_' + Math.random().toString(36).slice(2));
                localStorage.setItem('circle_v2_user_id', circleUserId);
            }

            if (!LEARN_COURSES[learnActiveCourseId]) {
                learnActiveCourseId = 'businessCommunication';
            }

            setupEventListeners();
            setupCircleLibraryUI();
            setupDonationUI();
            scheduleCircleOneShotPromoExpiry();
            refreshInstallControls();

            if (hasCompleteLocalProfile) {
                /* Existing users with all required profile fields enter normally.
                   Incomplete profiles return to onboarding without touching User ID,
                   learning progress, lecture notes, course stats, or study settings. */
                Promise.all([
                    Promise.resolve(validateCircleDisplayName(userName)),
                    ensureProfilePhotoIsSuitable(profilePhotoDataUrl).catch(() => ({ valid: false, reason: 'validation-failed' }))
                ]).then(async ([nameValidation, photoValidation]) => {
                    if (nameValidation.valid && photoValidation.valid) {
                        setTimeout(showProfileReminder, 4200);

                        // Prepare Ask behind the logo splash, then keep the splash visible
                        // for at least 2.5 seconds from the first returning-user paint.
                        await startMainInterface({ deferStartupSplash: true });
                        switchCircleMode('ask');

                        const splashStartedAt = Number(window.__circleReturningStartupStartedAt);
                        const splashElapsed = Number.isFinite(splashStartedAt)
                            ? performance.now() - splashStartedAt
                            : 0;
                        await sleep(Math.max(0, 2500 - splashElapsed));
                        document.documentElement.classList.add('circle-startup-ready');

                        startCircleDonationUsageTracker();
                        setTimeout(showReturningMotivationToast, 750);
                        scheduleDonationNudge();
                        return;
                    }

                    localStorage.removeItem('circle_v2_user_registered');
                    circleReturningUser = false;
                    if (!photoValidation.valid) {
                        profilePhotoDataUrl = '';
                        localStorage.removeItem('circle_v2_profile_photo_data_url');
                    }
                    startOnboardingSequence();
                }).catch(() => {
                    localStorage.removeItem('circle_v2_user_registered');
                    circleReturningUser = false;
                    startOnboardingSequence();
                });
            } else {
                // Missing photo, name, or phone: require profile completion again.
                // The existing user ID and all learning data remain in LocalStorage.
                localStorage.removeItem('circle_v2_user_registered');
                circleReturningUser = false;
                startOnboardingSequence();
            }
        });

        // Helper to update the visual model state
        function selectModelUI(modelVal) {
            const btnLabel = document.getElementById('model-btn-label');
            const modelNames = {
                core: 'Circle AI Core',
                swift: 'Circle AI Swift',
                swift2o: 'Circle AI Swift 2o'
            };
            if (btnLabel) btnLabel.textContent = modelNames[modelVal] || modelNames.swift2o;
            const opts = document.querySelectorAll('.model-option');
            opts.forEach(opt => opt.classList.remove('selected'));
            const targetOpt = document.querySelector(`.model-option[data-model="${modelVal}"]`);
            if (targetOpt) targetOpt.classList.add('selected');
        }

        /*******************************************************
         * 4. CINEMATIC ONBOARDING SEQUENCE
         *******************************************************/
        async function startOnboardingSequence() {
            document.documentElement.classList.add('circle-startup-ready');
            const layer = document.getElementById('onboarding-layer');
            const logo = document.getElementById('intro-logo');
            const brand = document.getElementById('intro-brand');
            const nameStep = document.getElementById('intro-name-step');
            const nameInput = document.getElementById('name-input');
            const photoPreview = document.getElementById('onboarding-photo-preview');
            const photoPicker = document.getElementById('onboarding-photo-picker');
            const photoError = document.getElementById('profile-upload-error');

            /* Existing identity and study progress are preserved for profile repair. */
            if (nameInput && userName && !nameInput.value) nameInput.value = userName;
            if (profilePhotoDataUrl) {
                if (photoPreview) photoPreview.src = profilePhotoDataUrl;
                if (photoPicker) photoPicker.classList.add('has-photo');
                if (photoError) photoError.style.display = 'none';
            } else {
                if (photoPreview) photoPreview.removeAttribute('src');
                if (photoPicker) photoPicker.classList.remove('has-photo');
            }
            layer.classList.remove('hidden');

            logo.classList.remove('hidden');
            await sleep(50);
            logo.classList.remove('anim-enter');
            await sleep(3000);
            logo.classList.add('anim-exit');
            await sleep(1200);
            logo.classList.add('hidden');

            brand.classList.remove('hidden');
            await sleep(50);
            brand.classList.remove('anim-enter');
            await sleep(2000);
            brand.classList.add('anim-exit');
            await sleep(1200);
            brand.classList.add('hidden');

            nameStep.classList.remove('hidden');
            await sleep(50);
            nameStep.classList.remove('anim-enter');

            // A returning student with name and photo but no saved phone skips directly
            // to the phone step. Missing photos always return to the picture/name step.
            const nameIsValid = validateCircleDisplayName(userName).valid;
            let savedPhotoIsValid = Boolean(profilePhotoDataUrl);
            if (savedPhotoIsValid) {
                const photoCheck = await ensureProfilePhotoIsSuitable(profilePhotoDataUrl)
                    .catch(() => ({ valid: false }));
                savedPhotoIsValid = Boolean(photoCheck.valid);
                if (!savedPhotoIsValid) {
                    profilePhotoDataUrl = '';
                    localStorage.removeItem('circle_v2_profile_photo_data_url');
                    if (photoPreview) photoPreview.removeAttribute('src');
                    if (photoPicker) photoPicker.classList.remove('has-photo');
                }
            }

            if (nameIsValid && savedPhotoIsValid) {
                const phoneCheck = validateIndianMobileNumber(circlePhoneNumber);
                if (phoneCheck.valid) {
                    circlePhoneNumber = phoneCheck.normalized;
                    await finishCircleProfileRegistration();
                } else {
                    await showOnboardingPhoneStep();
                }
            } else {
                await showOnboardingProfileStep();
            }
        }

        async function transitionOnboardingFields(fromFields, toFields) {
            if (fromFields && !fromFields.classList.contains('hidden')) {
                fromFields.classList.add('onboarding-step-exiting');
                await sleep(400);
                fromFields.classList.add('hidden');
                fromFields.classList.remove('onboarding-step-exiting');
            }

            if (toFields && toFields.classList.contains('hidden')) {
                toFields.classList.add('onboarding-step-entering');
                toFields.classList.remove('hidden');
                void toFields.offsetWidth;
                requestAnimationFrame(() => toFields.classList.remove('onboarding-step-entering'));
            }
        }

        async function showOnboardingProfileStep() {
            const profileFields = document.getElementById('onboarding-profile-fields');
            const phoneFields = document.getElementById('onboarding-phone-fields');
            await transitionOnboardingFields(phoneFields, profileFields);
            const nameInput = document.getElementById('name-input');
            setTimeout(() => nameInput?.focus(), 80);
        }

        async function showOnboardingPhoneStep() {
            const profileFields = document.getElementById('onboarding-profile-fields');
            const phoneFields = document.getElementById('onboarding-phone-fields');
            const phoneInput = document.getElementById('onboarding-phone-input');
            const phoneError = document.getElementById('phone-upload-error');
            if (phoneInput) phoneInput.value = circlePhoneNumber || '';
            if (phoneError) phoneError.style.display = 'none';
            await transitionOnboardingFields(profileFields, phoneFields);
            setTimeout(() => phoneInput?.focus(), 90);
        }

        function normalizeIndianMobileInput(rawValue) {
            let digits = String(rawValue == null ? '' : rawValue).replace(/\D/g, '');
            // Accept pasted country codes while keeping only the 10-digit national number.
            if (digits.length > 10) {
                if (digits.startsWith('0091')) digits = digits.slice(4);
                else if (digits.startsWith('91')) digits = digits.slice(2);
                else if (digits.startsWith('0')) digits = digits.slice(1);
            }
            return digits.slice(0, 10);
        }

        function validateIndianMobileNumber(rawValue) {
            const normalized = normalizeIndianMobileInput(rawValue);
            const fail = message => ({ valid: false, normalized, message });
            if (!/^\d{10}$/.test(normalized)) {
                return fail('Enter a valid 10-digit Indian mobile number.');
            }
            if (!/^[6-9]/.test(normalized)) {
                return fail('Indian mobile numbers must begin with 6, 7, 8 or 9.');
            }
            if (/^(\d)\1{9}$/.test(normalized)) {
                return fail('Please enter your actual mobile number, not a repeated placeholder number.');
            }
            const obviousTestNumbers = new Set([
                '0123456789', '1234567890', '9876543210', '0987654321',
                '1234512345', '1231231231', '9999999999', '8888888888',
                '7777777777', '6666666666'
            ]);
            if (obviousTestNumbers.has(normalized)) {
                return fail('This looks like a sample or placeholder number. Please enter your mobile number.');
            }
            if (/^(\d{2})\1{4}$/.test(normalized) || /^(\d{3})\1{2,}$/.test(normalized)) {
                return fail('Please enter a genuine 10-digit mobile number, not a repeated pattern.');
            }
            return { valid: true, normalized, message: '' };
        }

        function validateCircleDisplayName(rawValue) {
            const normalized = String(rawValue == null ? '' : rawValue)
                .normalize('NFKC')
                .trim()
                .replace(/\s+/g, ' ');
            const fail = () => ({
                valid: false,
                normalized,
                message: 'Let’s keep it real. Please use your real name 🫶'
            });

            if (normalized.length > 70) return fail();
            /* Letters, combining marks (needed by Indic scripts), and plain spaces only. */
            if (!/^[\p{L}\p{M} ]+$/u.test(normalized)) return fail();
            /* Require at least three alphabetic characters total, not three words. */
            const alphabeticCharacterCount = (normalized.match(/\p{L}/gu) || []).length;
            if (alphabeticCharacterCount < 3) return fail();

            const words = normalized.split(' ');

            const normalizeWord = word => word
                .normalize('NFKD')
                .replace(/\p{M}/gu, '')
                .toLocaleLowerCase();
            const normalizedWords = words.map(normalizeWord);
            const compactName = normalizedWords.join('');

            /* Common placeholders, keyboard patterns, and abusive terms in English,
               Hindi transliteration, and Devanagari. This is a practical local list,
               not a claim of exhaustive language coverage. */
            const blockedWords = new Set([
                'xyz','xxx','xx','abc','abcd','abcde','abcdef','asd','asdf','asdfgh','qwe','qwer','qwerty',
                'zxc','zxcv','zxcvbn','mnbv','poiuy','lkjh','hgfds','test','testing','demo','sample','user',
                'username','name','student','admin','guest','anonymous','unknown','nobody','none','noname',
                'null','undefined','random','fake','dummy','person','fullname','first','last','aaaa','bbbb',
                'fuck','fucks','fucked','fucker','fuckers','fucking','motherfucker','motherfuckers','fuckboy',
                'shit','shits','shitty','bullshit','shithead','shitface','bitch','bitches','bitchy','bitchboy',
                'bastard','bastards','asshole','assholes','arsehole','dick','dickhead','cock','cocksucker',
                'pussy','pussies','cunt','cunts','slut','sluts','whore','whores','twat','wanker','jerkoff',
                'motherless','nigger','nigga','retard','retarded','rape','rapist','porn','pornstar',
                'damn','dammit','crap','piss','pissed','pissoff','hell','bullcrap','douche','douchebag',
                'fuckwit','fuckface','fuckhead','shitface','dipshit','jackass','dumbass','asswipe','arse',
                'madarchod','madarchodh','madarchoot','maderchod','madarchoda','madarchodaa','madarchud',
                'madarchood','mc','mch','behenchod','bhenchod','bahenchod','bahan chod','bahinchod',
                'behnchod','bhench*d','bc','bch','chutiya','chutia','chutiye','chutiyapa','chut','choot',
                'chootiya','gaand','gand','gaandu','gandu','gaanduu','gaandfaad','lund','lauda','lawda',
                'lavda','lavde','laude','bhosdi','bhosdike','bhosda','bhosdika','bhosadike','bhosdike',
                'randi','randwa','harami','haraami','kamina','kamine','kamini','saala','saali','suar',
                'kutti','kuttiya','bhadwa','bhadwe','jhant','jhaant','chod','chodu','chodan','teri ma','teri maa',
                'anonymous','unknown','legend','official','gamer','gaming','player','proplayer','batman',
                'superman','spiderman','ironman','joker','naruto','goku','saitama','pikachu','sherlock',
                'deadpool','mrbeast','youtube','tiktok','instagram','influencer','creator','sigma','alpha',
                'beta','omega','fakeaccount','notreal',
                'चूतिया','चूतियाप','चूत','मादरचोद','मदरचोद','मादरचूत','बहनचोद','भेनचोद','बहिनचोद',
                'भोसड़ी','भोसड़ीके','भोसडी','भोसड़ीवाले','गांडू','गांड','गाण्डू','लंड','लौड़ा','लवड़ा',
                'रंडी','हरामी','कमीना','कमिनी','साला','साली','भड़वा','भड़वे','झांट','चोद','चोदू','गाली',
                'महा चूतिया','हरामखोर','कुतिया','सूअर','बकचोद','बकचोदी','चूतड़','गांडमार'
            ]);
            const placeholderWords = new Set([
                'xyz','xxx','abc','abcd','asdf','asdfgh','qwerty','zxcv','test','testing','demo','sample',
                'admin','guest','anonymous','unknown','nobody','none','noname','null','undefined','random',
                'fake','dummy','student','user','username','name','aaaa','bbbb','abcded','legend','official',
                'gamer','gaming','player','batman','superman','spiderman','ironman','joker','naruto','goku',
                'saitama','pikachu','sherlock','deadpool','mrbeast','youtube','tiktok','instagram','sigma',
                'alpha','beta','omega','creator','influencer','notreal'
            ]);
            const normalizedBlockedWords = new Set([...blockedWords].map(normalizeWord));
            const normalizedPlaceholders = new Set([...placeholderWords].map(normalizeWord));
            const collapseRepeatedLetters = word => word.replace(/(.)\1+/gu, '$1');
            const blockedPatterns = [
                /^(?:f+u+c+k+|f+u+k+|p+h+u+c+k+|s+h+i+t+|b+i+t+c+h+|c+u+n+t+|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+)$/i,
                /^(?:m+a+d+a+r+c+h+o+d+h*|m+a+d+e+r+c+h+o+d+h*|b+h+e+n+c+h+o+d+h*|b+a+h+e+n+c+h+o+d+h*|c+h+u+t+i+y+[ae]?|g+a+a+n+d+u+|g+a+n+d+u+|l+a+u+d+a+|l+a+v+d+a+|l+u+n+d+|r+a+n+d+i+|h+a+r+a+m+i+|k+a+m+i+n+[ae]?)$/i
            ];
            if (normalizedWords.some(word => {
                const collapsed = collapseRepeatedLetters(word);
                return normalizedBlockedWords.has(word) || normalizedBlockedWords.has(collapsed) ||
                    normalizedPlaceholders.has(word) || normalizedPlaceholders.has(collapsed) ||
                    blockedPatterns.some(pattern => pattern.test(collapsed));
            })) return fail();

            /* Catch common keyboard runs, repeated patterns, and repeated words. */
            const keyboardPattern = /(?:qwerty|asdf|zxcv|mnbv|poiuy|lkjh|hgfds|abcdef|zyxwv|qazwsx)/i;
            if (keyboardPattern.test(compactName) || /(.)\1{2,}/u.test(normalized) ||
                new Set(normalizedWords).size !== normalizedWords.length) return fail();

            /* Reject obvious gibberish in Latin-script tokens, while leaving names
               written in Hindi and other scripts to Unicode-safe checks above. */
            for (const word of normalizedWords) {
                if (!/^[a-z]+$/i.test(word)) continue;
                if (word.length >= 4) {
                    if (!/[aeiouy]/i.test(word)) return fail();
                    let consonantRun = 0;
                    let maximumConsonantRun = 0;
                    for (const character of word) {
                        if (/[aeiouy]/i.test(character)) consonantRun = 0;
                        else {
                            consonantRun += 1;
                            maximumConsonantRun = Math.max(maximumConsonantRun, consonantRun);
                        }
                    }
                    if (maximumConsonantRun > 3) return fail();
                    if (/([a-z]{2,})\1{1,}/i.test(word)) return fail();
                }
            }

            /* Word count is intentionally unrestricted. The three-letter minimum is
               checked above, while spam, placeholder, profanity, and gibberish checks remain. */
            return { valid: true, normalized, message: '' };
        }

        async function submitName() {
            const nameInput = document.getElementById('name-input');
            const wrapper = document.getElementById('name-wrapper');
            const photoPicker = document.getElementById('onboarding-photo-picker');
            const photoError = document.getElementById('profile-upload-error');
            const nameValidation = validateCircleDisplayName(nameInput?.value || '');
            const nameVal = nameValidation.normalized;
            let valid = true;

            if (!profilePhotoDataUrl) {
                if (photoPicker) {
                    photoPicker.style.borderColor = '#ff4444';
                    setTimeout(() => { photoPicker.style.borderColor = '#fff'; }, 1500);
                }
                if (photoError) photoError.style.display = 'block';
                valid = false;
            } else if (photoError) {
                photoError.style.display = 'none';
            }

            if (!nameValidation.valid) {
                if (wrapper) {
                    wrapper.style.borderColor = '#ff4444';
                    setTimeout(() => { wrapper.style.borderColor = 'rgba(255,255,255,0.3)'; }, 1500);
                }
                showToast(nameValidation.message, 4500);
                nameInput?.focus();
                valid = false;
            }
            if (!valid) return;

            // Save locally before the phone step, so a refresh does not lose this stage.
            userName = nameVal;
            localStorage.setItem('circle_v2_username', userName);
            localStorage.setItem('circle_v2_user_id', circleUserId);
            localStorage.setItem('circle_v2_profile_photo_data_url', profilePhotoDataUrl);
            refreshMoreProfileUI();

            const savedPhone = validateIndianMobileNumber(circlePhoneNumber);
            if (savedPhone.valid) {
                circlePhoneNumber = savedPhone.normalized;
                await finishCircleProfileRegistration();
            } else {
                await showOnboardingPhoneStep();
            }
        }

        async function submitOnboardingPhoneNumber() {
            const phoneInput = document.getElementById('onboarding-phone-input');
            const phoneWrapper = document.getElementById('phone-wrapper');
            const phoneError = document.getElementById('phone-upload-error');
            const result = validateIndianMobileNumber(phoneInput?.value || '');
            if (!result.valid) {
                if (phoneWrapper) phoneWrapper.style.borderColor = '#ff4444';
                // Keep validation feedback visual only: red underline, no reason text.
                if (phoneError) {
                    phoneError.textContent = '';
                    phoneError.style.display = 'none';
                }
                phoneInput?.focus();
                return;
            }
            if (phoneWrapper) phoneWrapper.style.borderColor = 'rgba(255,255,255,.3)';
            if (phoneError) phoneError.style.display = 'none';
            circlePhoneNumber = result.normalized;
            localStorage.setItem('circle_v2_phone_number', circlePhoneNumber);
            await finishCircleProfileRegistration();
        }

        async function finishCircleProfileRegistration() {
            const nameValidation = validateCircleDisplayName(userName);
            const phoneValidation = validateIndianMobileNumber(circlePhoneNumber);
            if (!nameValidation.valid || !profilePhotoDataUrl || !phoneValidation.valid) {
                await showOnboardingProfileStep();
                showToast('Please complete your name, profile picture and phone number.');
                return;
            }

            userName = nameValidation.normalized;
            circlePhoneNumber = phoneValidation.normalized;
            localStorage.setItem('circle_v2_user_registered', 'true');
            if (!localStorage.getItem('circle_v2_user_registered_at')) {
                localStorage.setItem('circle_v2_user_registered_at', new Date().toISOString());
            }
            recordCircleDonationActiveDay();
            localStorage.setItem('circle_v2_username', userName);
            localStorage.setItem('circle_v2_user_id', circleUserId);
            localStorage.setItem('circle_v2_profile_photo_data_url', profilePhotoDataUrl);
            localStorage.setItem('circle_v2_phone_number', circlePhoneNumber);
            circleReturningUser = Boolean(localStorage.getItem('circle_v2_user_registered') === 'true');
            refreshMoreProfileUI();

            /* Profile data is sent to the Users tab. Analytics failure never blocks entry. */
            void logToGoogleSheets({
                type: 'user_profile',
                timestamp: new Date().toISOString(),
                userId: circleUserId,
                name: userName,
                phoneNumber: circlePhoneNumber,
                profilePhoto: {
                    fileName: 'profile.jpg',
                    mimeType: 'image/jpeg',
                    dataUrl: profilePhotoDataUrl
                }
            });

            const nameStep = document.getElementById('intro-name-step');
            const welcome = document.getElementById('intro-welcome');
            nameStep.classList.add('anim-exit');
            await sleep(1200);
            nameStep.classList.add('hidden');
            welcome.textContent = formatText("Welcome to Circle AI, {{Name}}.", userName);
            welcome.classList.remove('hidden');
            await sleep(50);
            welcome.classList.remove('anim-enter');
            await sleep(1800);
            welcome.classList.add('anim-exit');
            await sleep(1200);
            document.getElementById('onboarding-layer').classList.add('hidden');
            await startMainInterface();
            switchCircleMode('ask');
            startCircleDonationUsageTracker();
            scheduleDonationNudge();

            const installPromptShownKey = 'circle_v2_install_registration_prompt_shown_v1';
            if (!isRunningAsInstalledPWA() && localStorage.getItem(installPromptShownKey) !== 'true') {
                localStorage.setItem(installPromptShownKey, 'true');
                setTimeout(() => {
                    if (!isRunningAsInstalledPWA()) showInstallModal();
                }, 1200);
            }
        }

        async function handleOnboardingPhotoUpload(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;

            if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
                showToast('Please choose JPG, PNG or WEBP.');
                return;
            }

            openProfileCropper(file, 'onboarding');
        }

        function compressProfileImage(file, maxSize, quality) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => {
                    const img = new Image();
                    img.onload = () => {
                        const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
                        const width = Math.max(1, Math.round(img.naturalWidth * scale));
                        const height = Math.max(1, Math.round(img.naturalHeight * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d', { alpha: false });
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, width, height);
                        ctx.drawImage(img, 0, 0, width, height);
                        resolve(canvas.toDataURL('image/jpeg', quality));
                    };
                    img.onerror = reject;
                    img.src = reader.result;
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }

        /*******************************************************
         * 5. MAIN LANDING EXPERIENCE & PILLS
         *******************************************************/
        function createSuggestionPillElement(text, isLink = false, url = '', options = {}) {
            const el = document.createElement(isLink ? 'a' : 'button');
            el.className = 'suggestion-pill font-ui';
            el.textContent = text;
            if (!isLink) el.type = 'button';
            if (options && options.featured) el.classList.add('academic-predictor-pill');
            if (options && options.action === 'academic-predictor') {
                el.setAttribute('aria-haspopup', 'dialog');
                el.setAttribute('aria-controls', 'academic-predictor-modal');
                el.onclick = openAcademicPredictor;
            } else if (isLink) {
                el.href = url;
                el.target = '_blank';
                el.rel = 'noopener noreferrer';
            } else {
                el.onclick = () => {
                    document.getElementById('chat-input').value = text;
                    handleChatSubmission();
                };
            }
            return el;
        }

        function openAcademicPredictor() {
            if (!requireCircleInternet('Academic Predictor')) return;
            const modal = document.getElementById('academic-predictor-modal');
            if (!modal) return;
            const body = document.getElementById('academic-predictor-body');
            if (body) body.scrollTop = 0;
            modal.classList.remove('hidden');
            modal.setAttribute('aria-hidden', 'false');
            requestAnimationFrame(() => modal.classList.add('show'));
            const form = document.getElementById('academic-predictor-form');
            const firstInput = document.getElementById('academic-midterm-score');
            if (form && !form.hidden && firstInput) setTimeout(() => firstInput.focus(), 80);
        }

        function closeAcademicPredictor() {
            const modal = document.getElementById('academic-predictor-modal');
            if (!modal) return;
            modal.classList.remove('show');
            modal.classList.add('hidden');
            modal.setAttribute('aria-hidden', 'true');
        }

        function resetAcademicPredictor() {
            const form = document.getElementById('academic-predictor-form');
            const results = document.getElementById('academic-predictor-results');
            const description = document.querySelector('.academic-predictor-description');
            const resetButton = document.getElementById('academic-predictor-reset');
            const midtermInput = document.getElementById('academic-midterm-score');
            const endtermInput = document.getElementById('academic-endterm-score');
            const error = document.getElementById('academic-predictor-error');
            if (!form || !results) return;

            form.reset();
            form.hidden = false;
            results.hidden = true;
            results.innerHTML = '';
            if (description) description.hidden = false;
            if (resetButton) resetButton.hidden = true;
            if (error) error.hidden = true;

            const body = document.getElementById('academic-predictor-body');
            if (body) body.scrollTo({ top: 0, behavior: 'smooth' });
            if (midtermInput) setTimeout(() => midtermInput.focus(), 100);
        }

        function appendPredictivePercentileInvite(container, options = {}) {
            if (!container) return;
            const invite = document.createElement('div');
            invite.className = 'predictive-percentile-invite font-conversational';

            const copy = document.createElement('span');
            copy.className = 'predictive-percentile-invite-copy';
            copy.textContent = options.passCheck
                ? 'Enter both examination scores in the Academic Predictor to view your projected first-year performance.'
                : 'Would you like to check your predictive percentile as well?';

            const action = document.createElement('button');
            action.type = 'button';
            action.className = 'source-btn font-ui';
            action.textContent = options.passCheck ? 'Open Academic Predictor' : 'Check my predictive percentile';
            action.addEventListener('click', openAcademicPredictor);

            invite.append(copy, action);
            container.appendChild(invite);
        }

        function getPredictivePercentileBand(score) {
            const bands = [
                { min: 0, max: 99, low: 0, high: 5, label: '0–99' },
                { min: 100, max: 149, low: 5, high: 15, label: '100–149' },
                { min: 150, max: 199, low: 15, high: 30, label: '150–199' },
                { min: 200, max: 249, low: 30, high: 50, label: '200–249' },
                { min: 250, max: 299, low: 50, high: 70, label: '250–299' },
                { min: 300, max: 349, low: 70, high: 85, label: '300–349' },
                { min: 350, max: 399, low: 85, high: 95, label: '350–399' },
                { min: 400, max: 500, low: 95, high: 100, label: '400–500' }
            ];
            return bands.find(band => score >= band.min && score <= band.max) || bands[0];
        }

        function getOrdinalSuffix(value) {
            const lastTwo = value % 100;
            if (lastTwo >= 11 && lastTwo <= 13) return 'th';
            switch (value % 10) {
                case 1: return 'st';
                case 2: return 'nd';
                case 3: return 'rd';
                default: return 'th';
            }
        }

        function buildAcademicCurveGraph(midtermScore, endtermScore) {
            const left = 91;
            const right = 610;
            const top = 25;
            const bottom = 228;
            const x = [112, 274, 436, 588];
            const yFor = value => bottom - (Math.max(0, Math.min(250, value)) / 250) * (bottom - top);
            const values = [midtermScore, endtermScore, midtermScore, endtermScore];
            const points = values.map((value, index) => ({ x: x[index], y: yFor(value), value }));
            const curve = pointList => {
                if (!pointList.length) return '';
                let path = `M ${pointList[0].x} ${pointList[0].y}`;
                for (let i = 0; i < pointList.length - 1; i++) {
                    const a = pointList[i];
                    const b = pointList[i + 1];
                    const dx = b.x - a.x;
                    path += ` C ${a.x + dx * 0.42} ${a.y}, ${b.x - dx * 0.42} ${b.y}, ${b.x} ${b.y}`;
                }
                return path;
            };
            const actualPath = curve(points.slice(0, 2));
            const projectedPath = curve(points.slice(1, 4));
            const grid = [0, 50, 100, 150, 200, 250].map(value => {
                const y = yFor(value);
                return `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" stroke="rgba(255,255,255,.10)" stroke-width="1"/><text x="${left - 12}" y="${y + 4}" text-anchor="end" fill="#777" font-size="10">${value}</text>`;
            }).join('');
            const labels = ['S1 Mid-Term', 'S1 End-Term', 'S2 Mid-Term', 'S2 End-Term'];
            const markers = points.map((point, index) => {
                const projected = index >= 2;
                const labelY = Math.max(13, point.y - 12);
                return `<circle cx="${point.x}" cy="${point.y}" r="4.5" fill="#fff" stroke="${projected ? '#999' : '#fff'}" stroke-width="${projected ? 1.8 : 1}"/><text x="${point.x}" y="${labelY}" text-anchor="middle" fill="${projected ? '#bcbcbc' : '#fff'}" font-size="11" font-weight="600">${point.value}</text><text x="${point.x}" y="250" text-anchor="middle" fill="#969696" font-size="10">${labels[index]}</text>`;
            }).join('');
            return `<svg class="academic-graph-svg" viewBox="0 0 640 270" role="img" aria-label="Line graph showing Semester 1 actual Mid-Term and End-Term marks, followed by projected Semester 2 marks at the same performance level."><line x1="${left}" y1="${top}" x2="${left}" y2="${bottom}" stroke="rgba(255,255,255,.2)"/><line x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}" stroke="rgba(255,255,255,.2)"/>${grid}<path d="${actualPath}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="${projectedPath}" fill="none" stroke="#a0a0a0" stroke-width="3" stroke-linecap="round" stroke-dasharray="7 7"/>${markers}<text x="19" y="126.5" transform="rotate(-90 19 126.5)" text-anchor="middle" fill="#858585" font-size="10" letter-spacing=".15">Marks scored out of 250</text></svg>`;
        }

        function clampAcademicScoreInput(input) {
            if (!input) return;
            const digits = String(input.value || '').replace(/\D/g, '').slice(0, 3);
            if (digits === '') { input.value = ''; return; }
            input.value = String(Math.min(250, Number(digits)));
        }

        function setAcademicPredictorLoading(button, loading) {
            if (!button) return;
            if (loading) {
                if (!button.disabled) button.dataset.originalLabel = button.textContent.trim();
                button.disabled = true;
                button.innerHTML = '<span class="academic-predictor-button-spinner" role="status" aria-label="Calculating results"></span>';
                button.setAttribute('aria-busy', 'true');
                button.setAttribute('aria-label', 'Calculating results');
            } else {
                button.disabled = false;
                button.removeAttribute('aria-busy');
                button.removeAttribute('aria-label');
                button.textContent = button.dataset.originalLabel || 'Calculate my results';
            }
        }

        async function calculateAcademicPredictor(event) {
            if (event) event.preventDefault();
            if (!requireCircleInternet('Academic Predictor')) return;
            const submitButton = document.querySelector('.academic-predictor-submit');
            if (submitButton && submitButton.disabled) return;
            const midtermInput = document.getElementById('academic-midterm-score');
            const endtermInput = document.getElementById('academic-endterm-score');
            const error = document.getElementById('academic-predictor-error');
            const results = document.getElementById('academic-predictor-results');
            const form = document.getElementById('academic-predictor-form');
            const description = document.querySelector('.academic-predictor-description');
            if (!midtermInput || !endtermInput || !error || !results || !form) return;

            const midtermRaw = midtermInput.value.trim();
            const endtermRaw = endtermInput.value.trim();
            const midterm = Number(midtermRaw);
            const endterm = Number(endtermRaw);
            const invalid = midtermRaw === '' || endtermRaw === '' ||
                !Number.isFinite(midterm) || !Number.isFinite(endterm) ||
                !Number.isInteger(midterm) || !Number.isInteger(endterm) ||
                midterm < 0 || midterm > 250 || endterm < 0 || endterm > 250;

            if (invalid) {
                error.hidden = true;
                results.hidden = true;
                showToast('Enter whole-number marks from 0 to 250 for both examinations.', 4000);
                return;
            }

            error.hidden = true;

            // Predictor submissions are also logged in Google Sheets, so require
            // a live connection before calculating or displaying the result.
            if (navigator.onLine === false || window.__circleInternetAvailable !== true) {
                if (typeof window.__circleMarkInternetOffline === 'function') {
                    window.__circleMarkInternetOffline();
                } else {
                    showToast(CIRCLE_OFFLINE_TOAST_MESSAGE, 4500);
                }
                return;
            }

            // Keep the button visually minimal while the request and calculation run.
            setAcademicPredictorLoading(submitButton, true);
            let scoreLogged = false;
            try {
                scoreLogged = await logToGoogleSheets({
                    type: 'ask_prompt',
                    userId: circleUserId || '',
                    name: userName || '',
                    prompt: `Mid term marks: ${midterm}, End term marks: ${endterm}`,
                    timestamp: new Date().toISOString()
                }, { requireConnection: true });
            } catch (loggingError) {
                console.warn('Academic Predictor submission could not be sent to Google Sheets.', loggingError);
            }

            if (!scoreLogged) {
                setAcademicPredictorLoading(submitButton, false);
                showToast('Your scores were not submitted. Check your internet connection and try again.', 4500);
                return;
            }

            await new Promise(resolve => setTimeout(resolve, 10000));
            setAcademicPredictorLoading(submitButton, false);

            const semester1 = midterm + endterm;
            const projectedSemester2 = midterm + endterm;
            const projectedTotal = semester1 + projectedSemester2;
            const requiredSemester2 = Math.max(0, 500 - semester1);
            const percentile = getPredictivePercentileBand(semester1);
            const percentileClass = percentile.high <= 30 ? 'is-low' : (percentile.low >= 70 ? 'is-good' : 'is-average');
            const percentileText = `${percentile.low}${getOrdinalSuffix(percentile.low)}–${percentile.high}${getOrdinalSuffix(percentile.high)}`;
            const targetReached = projectedTotal >= 500;
            const progressWidth = Math.min(100, (projectedTotal / 1000) * 100);

            results.innerHTML = `
                <div class="academic-result-grid">
                    <div class="academic-result-tile">
                        <div class="academic-result-label">Semester 1 score</div>
                        <div class="academic-result-value">${semester1}<span style="color:#858585;font-size:13px;font-weight:400"> / 500</span></div>
                    </div>
                    <div class="academic-result-tile">
                        <div class="academic-result-label">Predictive percentile range</div>
                        <div class="academic-result-value academic-percentile-value ${percentileClass}">${percentileText}</div>
                    </div>
                </div>
                <div class="academic-graph-card">
                    <div class="academic-graph-title">Your academic performance trend</div>
                    <div class="academic-graph-subtitle">Semester 1 actual marks and Semester 2 projection if you maintain the same scores.</div>
                    ${buildAcademicCurveGraph(midterm, endterm)}
                    <div class="academic-graph-legend">
                        <span class="academic-legend-item"><i class="academic-legend-line"></i> Semester 1 actual</span>
                        <span class="academic-legend-item"><i class="academic-legend-line projected"></i> Semester 2 projected</span>
                    </div>
                </div>
                <div class="academic-result-grid" style="margin-top:14px">
                    <div class="academic-result-tile">
                        <div class="academic-result-label">Semester 2 projected marks</div>
                        <div class="academic-result-value">${projectedSemester2}<span style="color:#858585;font-size:13px;font-weight:400"> / 500</span></div>
                        <div class="academic-score-band-note">Mid-Term: ${midterm}/250 · End-Term: ${endterm}/250</div>
                    </div>
                    <div class="academic-result-tile">
                        <div class="academic-result-label">Projected 1st Year Score</div>
                        <div class="academic-result-value">${projectedTotal}<span style="color:#858585;font-size:13px;font-weight:400"> / 1,000</span></div>
                        <div class="academic-score-band-note">Passing target: 500 marks</div>
                    </div>
                </div>
                <div class="academic-passing-summary">
                    <strong class="${targetReached ? 'is-on-track' : 'is-below-track'}">${targetReached ? 'You are on track to reach the 500-mark target.' : 'You are below the 500-mark target at the same pace.'}</strong><br>
                    If you maintain your Semester 1 performance, your projected overall score is <strong>${projectedTotal}/1,000</strong>.<br>
                    You need <strong>${requiredSemester2}/500</strong> in Semester 2 to reach 500 overall.
                    <div style="height:7px;margin-top:12px;border-radius:99px;background:rgba(255,255,255,.10);overflow:hidden"><div style="height:100%;width:${progressWidth}%;background:#fff;border-radius:99px"></div></div>
                    <div style="display:flex;justify-content:space-between;margin-top:5px;color:#858585;font-size:10px"><span>0</span><span>500 passing target</span><span>1,000</span></div>
                </div>
                                <p class="academic-predictor-disclaimer">Percentile ranges are estimated using publicly available information and anonymous, aggregated data from the Circle Al database. These are indicative estimates, not official or verified batch percentiles. Actual percentiles may vary depending on the overall performance and score distribution of the batch.</p>
            `;
            // Once results are ready, keep the title and close control in place,
            // while replacing the entry form with the result view.
            form.hidden = true;
            if (description) description.hidden = true;
            results.hidden = false;
            const resetButton = document.getElementById('academic-predictor-reset');
            if (resetButton) resetButton.hidden = false;
            const predictorBody = document.getElementById('academic-predictor-body');
            if (predictorBody) predictorBody.scrollTo({ top: 0, behavior: 'smooth' });
        }

        async function startMainInterface(options = {}) {
            const mainLayer = document.getElementById('main-layer');
            mainLayer.classList.remove('hidden');
            document.getElementById('app-shell-header').classList.add('ready');
            // Show Ask first; Learn is warmed up in the background after the first render.
            
            await sleep(50);
            mainLayer.classList.add('main-layer-visible');
            // Returning users release the splash only after Ask has been selected
            // and the minimum branded loading interval has elapsed.
            if (!options.deferStartupSplash) {
                document.documentElement.classList.add('circle-startup-ready');
            }

            const rot = document.getElementById('greeting-rotator');
            let currentIdx = Math.floor(Math.random() * greetingsList.length);
            
            rot.textContent = formatText(greetingsList[currentIdx], userName);
            rot.classList.remove('hidden', 'anim-exit');
            
            await sleep(50);
            rot.classList.remove('anim-enter');
            
            startGreetingRotation(rot, currentIdx);
            
            document.getElementById('settings-btn').classList.remove('hidden');
            
            refreshInstallControls();
            
            document.getElementById('share-btn').classList.remove('hidden');

            // Warm Learn in the background only when local usage history shows a regular habit.
            scheduleLearnExperiencePreload();
        }

        function clearGreetingRotationTimers() {
            if (greetingRotationTimer !== null) {
                clearTimeout(greetingRotationTimer);
                greetingRotationTimer = null;
            }
            if (greetingRotationFadeTimer !== null) {
                clearTimeout(greetingRotationFadeTimer);
                greetingRotationFadeTimer = null;
            }
            if (greetingRotationHiddenTimer !== null) {
                clearTimeout(greetingRotationHiddenTimer);
                greetingRotationHiddenTimer = null;
            }
            if (greetingRotationFrame !== null) {
                cancelAnimationFrame(greetingRotationFrame);
                greetingRotationFrame = null;
            }
        }

        function startGreetingRotation(rot, currentIdx) {
            if (!rot || !Array.isArray(greetingsList) || greetingsList.length < 2) return;

            const normalizedIdx = Number.isInteger(currentIdx) && currentIdx >= 0 && currentIdx < greetingsList.length
                ? currentIdx
                : (greetingCurrentIndex >= 0 && greetingCurrentIndex < greetingsList.length ? greetingCurrentIndex : 0);

            // Keep a single running loop per element. Repeated calls from mode/profile
            // initialization must not reset the 15-second hold or create overlapping cycles.
            if (greetingLoopActive && greetingRotatorElement === rot) {
                // Some callers set the text before asking to start the rotator. Restore
                // the active entry rather than letting a repeated initialization create
                // a text/index mismatch that can look like an early repeat or stutter.
                if (greetingCurrentIndex >= 0 && greetingCurrentIndex < greetingsList.length) {
                    const activeText = formatText(greetingsList[greetingCurrentIndex], userName);
                    if (rot.textContent !== activeText) rot.textContent = activeText;
                }
                return;
            }

            clearGreetingRotationTimers();
            greetingLoopActive = true;
            greetingRotatorElement = rot;
            greetingCurrentIndex = normalizedIdx;
            const runId = ++greetingLoopRunId;

            rot.style.transition = `opacity ${GREETING_FADE_MS}ms ease`;
            rot.style.opacity = '1';
            scheduleNextGreetingChange(rot, runId);
        }

        function scheduleNextGreetingChange(rot, runId) {
            if (!rot || !greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;

            // The active message stays fully visible for 15 seconds before fading out.
            greetingRotationTimer = setTimeout(() => {
                greetingRotationTimer = null;
                if (!greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;

                // Fade the current message out completely.
                rot.style.opacity = '0';
                greetingRotationFadeTimer = setTimeout(() => {
                    greetingRotationFadeTimer = null;
                    if (!greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;

                    // Keep the subtext area empty for a full two seconds before
                    // changing its text, so the next message never flashes in early.
                    greetingRotationHiddenTimer = setTimeout(() => {
                        greetingRotationHiddenTimer = null;
                        if (!greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;

                        const currentText = formatText(greetingsList[greetingCurrentIndex], userName);
                        let nextIdx = greetingCurrentIndex;
                        for (let step = 1; step < greetingsList.length; step++) {
                            const candidate = (greetingCurrentIndex + step) % greetingsList.length;
                            if (formatText(greetingsList[candidate], userName) !== currentText) {
                                nextIdx = candidate;
                                break;
                            }
                        }

                        // Update text only while invisible, then fade in on the next frame.
                        greetingCurrentIndex = nextIdx;
                        rot.textContent = formatText(greetingsList[greetingCurrentIndex], userName);
                        rot.style.opacity = '0';
                        void rot.offsetWidth;
                        greetingRotationFrame = requestAnimationFrame(() => {
                            greetingRotationFrame = null;
                            if (!greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;
                            rot.style.opacity = '1';

                            // Wait for the fade-in to finish, then begin a fresh 15-second hold.
                            greetingRotationFadeTimer = setTimeout(() => {
                                greetingRotationFadeTimer = null;
                                if (!greetingLoopActive || runId !== greetingLoopRunId || rot !== greetingRotatorElement) return;
                                scheduleNextGreetingChange(rot, runId);
                            }, GREETING_FADE_MS);
                        });
                    }, GREETING_HIDDEN_MS);
                }, GREETING_FADE_MS);
            }, GREETING_HOLD_MS);
        }


        /*******************************************************
         * 6.5 SETTINGS LOGIC
         *******************************************************/
        function toggleSettings() {
            const modal = document.getElementById('settings-modal');
            if (modal.classList.contains('show')) {
                modal.classList.remove('show');
                setTimeout(() => { modal.classList.add('hidden'); }, 400);
            } else {
                modal.classList.remove('hidden');
                void modal.offsetWidth;
                modal.classList.add('show');
            }
        }
        
        function closeSettings() {
            const modal = document.getElementById('settings-modal');
            if (modal.classList.contains('show')) {
                modal.classList.remove('show');
                setTimeout(() => { modal.classList.add('hidden'); }, 400);
            }
        }

        function setLearnContentLanguage(language) {
            const nextLanguage = language === 'english' ? 'english' : 'hindi';
            const select = document.getElementById('content-language-select');
            if (select) select.value = nextLanguage;
            if (nextLanguage === learnContentLanguage) return;

            /* Keep progress tied to the course, not the content language. */
            persistLearnProgress();
            learnContentLanguage = nextLanguage;

            try {
                localStorage.setItem('circle_v2_content_language', learnContentLanguage);
            } catch (_) {}

            const savedIndex = Math.max(0, getLearnSavedIndex(learnActiveCourseId));
            learnActiveIndex = savedIndex;
            learnRestoringSavedIndex = savedIndex > 0 ? savedIndex : null;
            learnFocusSavedThumbnailPending = true;
            learnPlaylistIds = [];
            stopLearnPlaylistRefreshTimer();

            try {
                if (learnPlayer && typeof learnPlayer.destroy === 'function') {
                    learnPlayer.destroy();
                }
            } catch (_) {}

            learnPlayer = null;
            learnPlayerReady = false;

            const loading = document.getElementById('learn-loading');
            if (loading) loading.style.display = 'flex';

            renderLearnCourseMenu();
            updateLearnCourseUI();

            if (window.YT && window.YT.Player) {
                initializeLearnPlayer();
            } else {
                ensureLearnPlayerAPI();
            }

            closeSettings();
        }

        function getProfileReminderPhotoFingerprint(dataUrl) {
            const value = String(dataUrl || '');
            let hash = 2166136261;
            for (let i = 0; i < value.length; i++) {
                hash ^= value.charCodeAt(i);
                hash = Math.imul(hash, 16777619);
            }
            return (hash >>> 0).toString(16);
        }

        function getCircleISTDateKey(date = new Date()) {
            const parts = new Intl.DateTimeFormat('en-GB', {
                timeZone: 'Asia/Kolkata',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit'
            }).formatToParts(date);
            const part = type => parts.find(item => item.type === type)?.value || '';
            return `${part('year')}-${part('month')}-${part('day')}`;
        }

        function showProfileReminder() {
            if (!circleReturningUser || !profilePhotoDataUrl) return;

            const reminderDateKey = 'circle_v2_profile_reminder_last_shown_ist';
            const todayIST = getCircleISTDateKey();
            try {
                /* Show at most once per IST calendar day until the student changes the photo. */
                const currentFingerprint = getProfileReminderPhotoFingerprint(profilePhotoDataUrl);
                const acknowledgedFingerprint = localStorage.getItem('circle_v2_profile_reminder_photo');
                if (acknowledgedFingerprint && acknowledgedFingerprint === currentFingerprint) return;
                if (localStorage.getItem(reminderDateKey) === todayIST) return;
                localStorage.setItem(reminderDateKey, todayIST);
            } catch (_) {
                // Storage fallback can limit repeats within this tab if persistent storage is unavailable.
                try {
                    if (sessionStorage.getItem(reminderDateKey) === todayIST) return;
                    sessionStorage.setItem(reminderDateKey, todayIST);
                } catch (_) {}
            }

            const reminder = document.getElementById('profile-reminder');
            if (!reminder) return;

            const reminderSubtitle = document.getElementById('profile-reminder-subtitle');
            if (reminderSubtitle) {
                reminderSubtitle.textContent = `Hey ${userName || 'there'}, use a clear selfie for better security and a more personalised experience.`;
            }

            reminder.classList.add('show');
            reminder.setAttribute('aria-hidden', 'false');
        }

        function dismissProfileReminder() {
            const reminder = document.getElementById('profile-reminder');
            if (!reminder) return;
            reminder.classList.remove('show');
            reminder.setAttribute('aria-hidden', 'true');
            /* If today's donation nudge was deferred because this reminder was open,
               allow it to appear after the profile reminder is dismissed. */
            if (circleReturningUser && typeof scheduleDonationNudge === 'function') {
                scheduleDonationNudge();
            }
        }

        /*******************************************************
         * 6.6 SHARE LOGIC
         *******************************************************/
        async function handleShare() {
            const shareTitle = "Circle AI | BBA Assistant";
            const shareText = "Circle AI is a free, 24×7 virtual BBA assistant built for BBA students.\n\nIt helps students quickly find information about the BBA Programme, including syllabus, examinations, assessments, academic updates, LMS information, study resources, and common programme queries.\n\nCircle AI also includes Learn, a dedicated study space with course-wise learning videos, lessons, study notes, and learning progress tracking to support structured revision.\n\nAsk Circle AI instead of searching through old WhatsApp messages, LMS discussions, emails, and scattered information.\n\nCircle AI | BBA Assistant";
            const shareUrl = "https://shorturl.at/APPeS";
            
            let sharedSuccessfully = false;

            if (navigator.canShare) {
                try {
                    const response = await fetch('circle-promo.png');
                    const blob = await response.blob();
                    const file = new File([blob], 'circle-promo.png', { type: 'image/png' });
                    
                    if (navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            files: [file],
                            title: shareTitle,
                            text: shareText,
                            url: shareUrl
                        });
                        sharedSuccessfully = true;
                    }
                } catch (error) {
                    console.log("Image share failed, falling back to text.", error);
                }
            }
            
            if (!sharedSuccessfully && navigator.share) {
                try {
                    await navigator.share({
                        title: shareTitle,
                        text: shareText,
                        url: shareUrl
                    });
                    sharedSuccessfully = true;
                } catch (error) {
                    console.log("Text share failed or user cancelled.", error);
                }
            }
            
            if (!sharedSuccessfully) {
                // Graceful fallback to clipboard
                const fallbackText = `${shareText}\n${shareUrl}`;
                try {
                    await navigator.clipboard.writeText(fallbackText);
                    showToast("Share text copied");
                } catch (err) {
                    console.error('Failed to copy: ', err);
                }
            }
        }
        
        function personalizeToastMessage(message) {
            const raw = String(message || '');
            const name = String(userName || '').trim();
            const displayName = name
                ? name.charAt(0).toUpperCase() + name.slice(1)
                : '';

            if (!displayName) {
                if (raw === 'Please enter your name.') return 'Tell Circle AI your name to continue.';
                return raw;
            }

            const personalised = {
                'Please choose JPG, PNG or WEBP.': `Please choose a JPG, PNG, or WEBP, ${displayName}.`,
                'Could not process that picture. Try another image.': `That picture couldn’t be processed, ${displayName}. Try another one.`,
                'Could not process that picture.': `That picture couldn’t be processed, ${displayName}. Try another one.`,
                'Share text copied': `Your Circle AI share text is copied, ${displayName}.`,
                'Please enter your name.': `Tell Circle AI your name to continue, ${displayName}.`,
                'Profile updated.': `Your Circle AI profile is updated, ${displayName} 🫶`,
                'Press play to start the lesson.': `Your lesson is ready, ${displayName}. Tap play whenever you’re ready.`,
                'This YouTube video does not allow embedded playback.': `This lecture can’t play inside Circle AI right now, ${displayName}. Try another one.`,
                'This YouTube video is unavailable or private.': `This lecture isn’t available right now, ${displayName}. Let’s try another one.`,
                'YouTube blocked the embed request. The player is retrying with the required referrer.': `Circle AI is reconnecting to this lecture, ${displayName}. Give it a moment.`,
                'This lesson could not be loaded.': `We couldn’t load this lecture, ${displayName}. Let’s try again.`,
                'YouTube could not load this lesson.': `YouTube couldn’t load this lecture, ${displayName}. Try again in a moment.`
            };

            return personalised[raw] || raw;
        }

        function showToast(message, duration = 3000) {
            const toast = document.getElementById('toast');
            toast.textContent = personalizeToastMessage(message);
            toast.classList.add('show');
            setTimeout(() => {
                toast.classList.remove('show');
            }, duration);
        }

        // Gate features that need a live connection. The browser's online flag
        // prevents offline use without adding a network request to every click.
        const CIRCLE_OFFLINE_TOAST_MESSAGE = 'You’ll need an internet connection to continue.';
        function requireCircleInternet(_feature, duration = 4500) {
            const lastVerifiedAt = Number(window.__circleInternetLastVerifiedAt || 0);
            const heartbeatIsStale = !lastVerifiedAt ||
                (Date.now() - lastVerifiedAt) > 12000;
            const verificationIsMissing =
                window.__circleInternetAvailable !== true || heartbeatIsStale;

            if (navigator.onLine === false) {
                if (typeof window.__circleMarkInternetOffline === 'function') {
                    window.__circleMarkInternetOffline();
                } else {
                    showToast(CIRCLE_OFFLINE_TOAST_MESSAGE, duration);
                }
                return false;
            }

            if (verificationIsMissing) {
                // An old heartbeat means connectivity is unverified, not that
                // the device is definitely offline. Show the preparing state and
                // ask the gate to verify the live deployment again.
                if (typeof window.__circleMarkInternetChecking === 'function') {
                    window.__circleMarkInternetChecking();
                }
                if (typeof window.__circleCheckInternet === 'function') {
                    window.__circleCheckInternet(true);
                } else {
                    showToast(CIRCLE_OFFLINE_TOAST_MESSAGE, duration);
                }
                return false;
            }
            return true;
        }

        function showReturningMotivationToast() {
            if (!circleReturningUser) return;

            try {
                if (sessionStorage.getItem('circle_v2_return_toast_shown') === 'true') return;
                sessionStorage.setItem('circle_v2_return_toast_shown', 'true');
            } catch (_) {}

            const messages = [
                'I’m proud of you, {{Name}} 🫶',
                'Welcome back, {{Name}}. Let’s keep going.',
                'You’re doing better than you think, {{Name}}. Keep going.',
                'One lecture at a time, {{Name}}. You’ve got this.',
                'Good to see you back, {{Name}}. Your progress is waiting for you.',
                'Keep showing up, {{Name}}. That’s how progress happens.',
                'You came back, {{Name}}. That already counts.',
                'Your progress is still here, {{Name}}. Let’s continue.'
            ];

            const message = messages[Math.floor(Math.random() * messages.length)];
            showToast(formatText(message, userName), 5000);
        }

        /*******************************************************
         * 7. EVENT LISTENERS & SCROLLING MANAGEMENT
         *******************************************************/
        function mountShellModelControl() {
            const slot = document.getElementById('shell-model-slot');
            const modelButton = document.getElementById('model-btn');
            if (!slot || !modelButton || modelButton.closest('#shell-model-slot')) return;

            const wrapper = modelButton.parentElement;
            if (!wrapper) return;

            wrapper.classList.add('shell-model-control');
            slot.appendChild(wrapper);
            slot.setAttribute('aria-hidden', 'false');
        }

        function refreshMoreProfileUI() {
            const avatar = document.getElementById('more-profile-avatar');
            const name = document.getElementById('more-profile-name');
            if (name) name.textContent = userName || 'Profile';
            if (!avatar) return;

            /* Do not leave a broken-image icon if no saved photo exists yet or a stored URL is invalid. */
            avatar.onerror = () => {
                avatar.removeAttribute('src');
                avatar.style.display = 'block';
            };
            if (profilePhotoDataUrl) {
                avatar.src = profilePhotoDataUrl;
                avatar.style.display = 'block';
            } else {
                avatar.removeAttribute('src');
                avatar.style.display = 'block';
            }
        }

        function openProfileModal() {
            const modal = document.getElementById('profile-modal');
            const nameInput = document.getElementById('profile-edit-name');
            const phoneDisplay = document.getElementById('profile-edit-phone');
            const photoPreview = document.getElementById('profile-edit-photo-preview');
            if (!modal) return;
            profileEditPhotoDataUrl = profilePhotoDataUrl || '';
            if (nameInput) nameInput.value = userName || '';
            if (phoneDisplay) phoneDisplay.value = circlePhoneNumber ? '+91 ' + circlePhoneNumber : 'Not provided';
            if (photoPreview) {
                if (profileEditPhotoDataUrl) photoPreview.src = profileEditPhotoDataUrl;
                else photoPreview.removeAttribute('src');
            }
            modal.classList.add('open');
            modal.setAttribute('aria-hidden','false');
            setTimeout(() => nameInput?.focus(), 40);
        }

        function closeProfileModal() {
            const modal = document.getElementById('profile-modal');
            if (!modal) return;
            modal.classList.remove('open');
            modal.setAttribute('aria-hidden','true');
        }

        async function handleProfileEditPhotoUpload(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
                showToast('Please choose JPG, PNG or WEBP.');
                return;
            }

            openProfileCropper(file, 'edit');
        }


        function loadImageForProfileValidation(dataUrl) {
            return new Promise((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('Unable to read the image.'));
                img.src = dataUrl;
            });
        }

        function getProfilePhotoValidationSignature(dataUrl) {
            const value = String(dataUrl || '');
            let hash = 2166136261;
            for (let i = 0; i < value.length; i++) {
                hash ^= value.charCodeAt(i);
                hash = Math.imul(hash, 16777619);
            }
            return `${value.length}:${hash >>> 0}`;
        }

        async function ensureProfilePhotoIsSuitable(dataUrl) {
            const validationKey = 'circle_v2_profile_photo_validation_signature';
            const signature = getProfilePhotoValidationSignature(dataUrl);
            try {
                if (localStorage.getItem(validationKey) === signature) {
                    return { valid: true, reason: 'previously-validated' };
                }
            } catch (_) {}

            const image = await loadImageForProfileValidation(dataUrl);

            const canvas = document.createElement('canvas');
            const sampleSize = 96;
            canvas.width = sampleSize;
            canvas.height = sampleSize;

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return { valid: false, reason: 'validation-unavailable' };

            ctx.drawImage(image, 0, 0, sampleSize, sampleSize);

            const pixels = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
            const totalPixels = pixels.length / 4;

            let luminanceSum = 0;
            let luminanceSquareSum = 0;
            let darkPixels = 0;
            let brightPixels = 0;
            let nearWhitePixels = 0;

            for (let i = 0; i < pixels.length; i += 4) {
                const r = pixels[i];
                const g = pixels[i + 1];
                const b = pixels[i + 2];

                const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                luminanceSum += luminance;
                luminanceSquareSum += luminance * luminance;

                if (luminance < 55) darkPixels += 1;
                if (luminance >= 245) brightPixels += 1;
                if (r >= 242 && g >= 242 && b >= 242) nearWhitePixels += 1;
            }

            const averageLuminance = luminanceSum / totalPixels;
            const darkPixelRatio = darkPixels / totalPixels;
            const brightPixelRatio = brightPixels / totalPixels;
            const nearWhitePixelRatio = nearWhitePixels / totalPixels;
            const luminanceVariance = Math.max(0, luminanceSquareSum / totalPixels - averageLuminance * averageLuminance);
            const luminanceStdDev = Math.sqrt(luminanceVariance);

            /* Reject solid/mostly dark, solid/mostly white, and nearly featureless images.
               A bright background alone should pass when the photo still has meaningful detail. */
            const mostlyDark =
                averageLuminance < 36 ||
                (averageLuminance < 48 && darkPixelRatio >= 0.82);
            const mostlyWhite =
                averageLuminance >= 249 ||
                nearWhitePixelRatio >= 0.985 ||
                (averageLuminance >= 238 && brightPixelRatio >= 0.96 && nearWhitePixelRatio >= 0.90);
            const lowDetail = luminanceStdDev < 7.5;
            const invalidReason = mostlyDark ? 'mostly-dark' : (mostlyWhite ? 'mostly-white' : (lowDetail ? 'low-detail' : 'ok'));
            if (invalidReason === 'ok') {
                try { localStorage.setItem(validationKey, signature); } catch (_) {}
            } else {
                try { localStorage.removeItem(validationKey); } catch (_) {}
            }

            return {
                valid: invalidReason === 'ok',
                reason: invalidReason
            };
        }

        let profileCropTarget = null;
        let profileCropImage = null;
        let profileCropObjectUrl = null;
        let profileCropBaseScale = 1;
        let profileCropScale = 1;
        let profileCropX = 0;
        let profileCropY = 0;
        let profileCropDrag = null;

        function clampProfileCropPosition() {
            const stage = document.getElementById('profile-crop-stage');
            if (!stage || !profileCropImage) return;

            const size = stage.clientWidth;
            const imageWidth = profileCropImage.naturalWidth * profileCropScale;
            const imageHeight = profileCropImage.naturalHeight * profileCropScale;

            const minX = Math.min(0, size - imageWidth);
            const maxX = 0;
            const minY = Math.min(0, size - imageHeight);
            const maxY = 0;

            profileCropX = Math.max(minX, Math.min(maxX, profileCropX));
            profileCropY = Math.max(minY, Math.min(maxY, profileCropY));
        }

        function renderProfileCropper() {
            const imageEl = document.getElementById('profile-crop-image');
            const dimImageEl = document.getElementById('profile-crop-image-dim');
            const clearImageEl = document.getElementById('profile-crop-image-clear');
            const zoomEl = document.getElementById('profile-crop-zoom');
            const zoomValue = document.getElementById('profile-crop-zoom-value');
            const stage = document.getElementById('profile-crop-stage');
            if (!imageEl || !zoomEl || !zoomValue || !stage || !profileCropImage) return;

            const renderedWidth = `${profileCropImage.naturalWidth * profileCropScale}px`;
            const renderedHeight = `${profileCropImage.naturalHeight * profileCropScale}px`;
            const renderedTransform = `translate3d(${profileCropX}px, ${profileCropY}px, 0)`;

            [imageEl, dimImageEl, clearImageEl].forEach(el => {
                if (!el) return;
                el.style.width = renderedWidth;
                el.style.height = renderedHeight;
                el.style.transform = renderedTransform;
            });

            if (clearImageEl) {
                const radius = stage.clientWidth * 0.34;
                const centerX = stage.clientWidth / 2 - profileCropX;
                const centerY = stage.clientHeight / 2 - profileCropY;
                const clip = `circle(${radius}px at ${centerX}px ${centerY}px)`;
                clearImageEl.style.clipPath = clip;
                clearImageEl.style.webkitClipPath = clip;
            }

            const zoomPercent = Math.round((profileCropScale / profileCropBaseScale) * 100);
            zoomEl.value = String(Math.max(100, Math.min(260, zoomPercent)));
            zoomValue.textContent = `${zoomPercent}%`;
        }

        function setProfileCropZoom(percent) {
            if (!profileCropImage) return;

            const stage = document.getElementById('profile-crop-stage');
            if (!stage) return;

            const size = stage.clientWidth;
            const oldScale = profileCropScale;
            const nextScale = profileCropBaseScale * (Number(percent) / 100);
            const centerX = (size / 2 - profileCropX) / oldScale;
            const centerY = (size / 2 - profileCropY) / oldScale;

            profileCropScale = nextScale;
            profileCropX = size / 2 - centerX * profileCropScale;
            profileCropY = size / 2 - centerY * profileCropScale;

            clampProfileCropPosition();
            renderProfileCropper();
        }

        function closeProfileCropper(resetInput = true) {
            const modal = document.getElementById('profile-crop-modal');
            if (!modal) return;

            modal.classList.remove('open');
            modal.setAttribute('aria-hidden', 'true');

            if (profileCropObjectUrl) {
                try { URL.revokeObjectURL(profileCropObjectUrl); } catch (_) {}
            }
            profileCropObjectUrl = null;
            profileCropImage = null;
            profileCropTarget = null;
            profileCropDrag = null;

            ['profile-crop-image', 'profile-crop-image-dim', 'profile-crop-image-clear'].forEach(id => {
                const image = document.getElementById(id);
                if (image) image.removeAttribute('src');
            });

            if (resetInput) {
                ['onboarding-photo-input', 'profile-edit-photo-input'].forEach(id => {
                    const input = document.getElementById(id);
                    if (input) input.value = '';
                });
            }
        }

        function openProfileCropper(file, target) {
            const modal = document.getElementById('profile-crop-modal');
            const imageEl = document.getElementById('profile-crop-image');
            const dimImageEl = document.getElementById('profile-crop-image-dim');
            const clearImageEl = document.getElementById('profile-crop-image-clear');
            const stage = document.getElementById('profile-crop-stage');
            const zoomEl = document.getElementById('profile-crop-zoom');
            if (!modal || !imageEl || !stage || !zoomEl) return;

            if (profileCropObjectUrl) {
                try { URL.revokeObjectURL(profileCropObjectUrl); } catch (_) {}
            }

            profileCropTarget = target;
            profileCropObjectUrl = URL.createObjectURL(file);

            const img = new Image();
            profileCropImage = img;

            img.onload = () => {
                const size = stage.clientWidth;
                profileCropBaseScale = Math.max(
                    size / img.naturalWidth,
                    size / img.naturalHeight
                );
                profileCropScale = profileCropBaseScale;
                profileCropX = (size - img.naturalWidth * profileCropScale) / 2;
                profileCropY = (size - img.naturalHeight * profileCropScale) / 2;

                imageEl.src = profileCropObjectUrl;
                if (dimImageEl) dimImageEl.src = profileCropObjectUrl;
                if (clearImageEl) clearImageEl.src = profileCropObjectUrl;
                zoomEl.value = '100';
                renderProfileCropper();

                modal.classList.add('open');
                modal.setAttribute('aria-hidden', 'false');
            };

            img.onerror = () => {
                closeProfileCropper();
                showToast('Could not process that picture.');
            };

            img.src = profileCropObjectUrl;
        }

        async function applyProfileCrop() {
            const stage = document.getElementById('profile-crop-stage');
            const applyButton = document.getElementById('profile-crop-apply');
            if (!stage || !profileCropImage || applyButton?.disabled) return;

            const size = stage.clientWidth;
            const cropSourceSize = size / profileCropScale;
            const sourceX = Math.max(
                0,
                Math.min(profileCropImage.naturalWidth - cropSourceSize, -profileCropX / profileCropScale)
            );
            const sourceY = Math.max(
                0,
                Math.min(profileCropImage.naturalHeight - cropSourceSize, -profileCropY / profileCropScale)
            );

            const outputSize = 512;
            const canvas = document.createElement('canvas');
            canvas.width = outputSize;
            canvas.height = outputSize;

            const ctx = canvas.getContext('2d', { alpha: false });
            if (!ctx) return;

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outputSize, outputSize);
            ctx.drawImage(
                profileCropImage,
                sourceX, sourceY, cropSourceSize, cropSourceSize,
                0, 0, outputSize, outputSize
            );

            const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.88);

            if (applyButton) {
                applyButton.disabled = true;
                applyButton.setAttribute('aria-busy', 'true');
            }

            let validation;
            try {
                validation = await ensureProfilePhotoIsSuitable(croppedDataUrl);
            } catch (_) {
                validation = { valid: false, reason: 'validation-unavailable' };
            }

            if (!validation.valid) {
                if (applyButton) {
                    applyButton.disabled = false;
                    applyButton.removeAttribute('aria-busy');
                }

                showToast('Please upload a clear selfie for better security and a more personalised experience.', 5000);

                const uploadError = document.getElementById('profile-upload-error');
                if (uploadError && profileCropTarget === 'onboarding') {
                    uploadError.textContent = 'Please upload a clear selfie for better security and a more personalised experience.';
                    uploadError.style.display = 'block';
                }
                return;
            }

            if (applyButton) {
                applyButton.disabled = false;
                applyButton.removeAttribute('aria-busy');
            }

            if (profileCropTarget === 'onboarding') {
                profilePhotoDataUrl = croppedDataUrl;

                const preview = document.getElementById('onboarding-photo-preview');
                const picker = document.getElementById('onboarding-photo-picker');
                if (preview) preview.src = profilePhotoDataUrl;
                if (picker) {
                    picker.classList.add('has-photo');
                    picker.style.borderColor = '#fff';
                }

                const error = document.getElementById('profile-upload-error');
                if (error) {
                    error.textContent = 'Please add a profile picture to continue.';
                    error.style.display = 'none';
                }
            } else if (profileCropTarget === 'edit') {
                profileEditPhotoDataUrl = croppedDataUrl;
                const preview = document.getElementById('profile-edit-photo-preview');
                if (preview) preview.src = profileEditPhotoDataUrl;
            }

            closeProfileCropper();
        }

        function saveEditedProfile() {
            const nameInput = document.getElementById('profile-edit-name');
            const nameValidation = validateCircleDisplayName(nameInput?.value || '');
            const nextName = nameValidation.normalized;
            if (!nameValidation.valid) {
                showToast(nameValidation.message, 4500);
                nameInput?.focus();
                return;
            }
            if (!circleUserId) circleUserId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `circle-${Date.now()}-${Math.random().toString(36).slice(2,10)}`;

            const previousProfilePhoto = profilePhotoDataUrl || '';
            const nextProfilePhoto = profileEditPhotoDataUrl || previousProfilePhoto || '';
            const profilePhotoChanged = Boolean(nextProfilePhoto && nextProfilePhoto !== previousProfilePhoto);

            userName = nextName;
            profilePhotoDataUrl = nextProfilePhoto;
            localStorage.setItem('circle_v2_user_registered','true');
            localStorage.setItem('circle_v2_username', userName);
            localStorage.setItem('circle_v2_user_id', circleUserId);
            localStorage.setItem('circle_v2_profile_photo_data_url', profilePhotoDataUrl);

            if (profilePhotoChanged) {
                try {
                    localStorage.setItem(
                        'circle_v2_profile_reminder_photo',
                        getProfileReminderPhotoFingerprint(profilePhotoDataUrl)
                    );
                } catch (_) {}
                dismissProfileReminder();
            }

            refreshMoreProfileUI();
            const rot = document.getElementById('greeting-rotator');
            if (rot && document.body.classList.contains('circle-ask-mode') && !isChatMode) {
                const index = greetingCurrentIndex >= 0 && greetingCurrentIndex < greetingsList.length ? greetingCurrentIndex : 0;
                rot.textContent = formatText(greetingsList[index], userName);
            }
            void logToGoogleSheets({
                type:'user_profile', timestamp:new Date().toISOString(), userId:circleUserId, name:userName,
                phoneNumber:circlePhoneNumber,
                profilePhoto:{ fileName:'profile.jpg', mimeType:'image/jpeg', dataUrl:profilePhotoDataUrl }
            });
            closeProfileModal();
            showToast('Profile updated.');
        }

        function applyLearnLeftLayout(layout, persist=true) {
            const column = document.querySelector('.learn-left-column');
            if (!column) return;

            const next = layout === 'learning-collapsed' ? 'learning-collapsed' : 'learning-expanded';
            learnLeftLayout = next;
            column.dataset.layout = next;

            if (persist) {
                try { localStorage.setItem('circle_v2_learn_left_layout_v1', learnLeftLayout); } catch (_) {}
            }

            const toggle = column.querySelector('.learn-sidebar-control-toggle');
            if (toggle) {
                const collapsed = next === 'learning-collapsed';
                const path = toggle.querySelector('path');
                if (path) path.setAttribute('d', collapsed
                    ? 'm6.6 9 5.4 5.4L17.4 9'
                    : 'm6.6 15 5.4-5.4 5.4 5.4');
                toggle.setAttribute('data-panel-state', collapsed ? 'collapsed' : 'expanded');
                toggle.setAttribute('aria-expanded', String(!collapsed));
                toggle.setAttribute('aria-label', collapsed ? 'Expand My Learnings' : 'Collapse My Learnings');
            }
        }

        function setupLearnLeftPanelControls() {
            const column = document.querySelector('.learn-left-column');
            if (!column) return;

            let initial = learnLeftLayout;
            if (window.innerWidth >= 769) {
                initial = 'learning-expanded';
            } else if (!['learning-expanded','learning-collapsed'].includes(initial)) {
                initial = 'learning-expanded';
            }
            applyLearnLeftLayout(initial, false);

            const togglePanel = event => {
                event.preventDefault();
                if (window.innerWidth >= 769) return;
                const next = learnLeftLayout === 'learning-expanded' ? 'learning-collapsed' : 'learning-expanded';
                applyLearnLeftLayout(next);
            };

            column.querySelectorAll('[data-panel-heading]').forEach(heading => {
                heading.addEventListener('click', event => {
                    if (event.target.closest('.learn-sidebar-control')) return;
                    togglePanel(event);
                });
                heading.addEventListener('keydown', event => {
                    if (event.target.closest('.learn-sidebar-control')) return;
                    if (event.key === 'Enter' || event.key === ' ') togglePanel(event);
                });
            });

            /* When resizing from a mobile/tablet layout back to desktop,
               always restore the full My Learnings panel. */
            window.addEventListener('resize', () => {
                if (window.innerWidth >= 769 && learnLeftLayout !== 'learning-expanded') {
                    applyLearnLeftLayout('learning-expanded', false);
                }
            });

            const toggle = column.querySelector('.learn-sidebar-control-toggle');
            if (toggle) {
                toggle.addEventListener('click', event => {
                    event.stopPropagation();
                    togglePanel(event);
                });
            }
        }

        function setupEventListeners() {
            mountShellModelControl();
            const academicPredictorModal = document.getElementById('academic-predictor-modal');
            const academicPredictorForm = document.getElementById('academic-predictor-form');
            const academicPredictorClose = document.getElementById('academic-predictor-close');
            const academicPredictorReset = document.getElementById('academic-predictor-reset');
            if (academicPredictorForm) academicPredictorForm.addEventListener('submit', calculateAcademicPredictor);
            ['academic-midterm-score', 'academic-endterm-score'].forEach(id => {
                const scoreInput = document.getElementById(id);
                if (scoreInput) scoreInput.addEventListener('input', () => clampAcademicScoreInput(scoreInput));
            });
            if (academicPredictorClose) academicPredictorClose.addEventListener('click', closeAcademicPredictor);
            if (academicPredictorReset) academicPredictorReset.addEventListener('click', resetAcademicPredictor);
            // Deliberately do not close on backdrop clicks or Escape. The visible X is
            // the only close control, preventing accidental dismissal while reviewing results.
            /* Unified shell navigation */
            document.getElementById('shell-learn-btn').addEventListener('click', () => {
                triggerCircleHaptic();
                switchCircleMode('learn');
            });
            document.getElementById('shell-ask-btn').addEventListener('click', () => {
                triggerCircleHaptic();
                switchCircleMode('ask');
            });
            document.getElementById('app-more-btn').addEventListener('click', (event) => {
                event.stopPropagation();
                toggleMoreMenu();
            });
            document.getElementById('more-settings').addEventListener('click', () => {
                closeMoreMenu();
                toggleSettings();
            });

            const contentLanguageSelect = document.getElementById('content-language-select');
            if (contentLanguageSelect) {
                contentLanguageSelect.addEventListener('change', (event) => {
                    setLearnContentLanguage(event.target.value);
                });
            }

            document.getElementById('profile-reminder-action').addEventListener('click', () => {
                dismissProfileReminder();
                openProfileModal();
            });
            document.getElementById('profile-reminder-close').addEventListener('click', dismissProfileReminder);
            document.getElementById('more-share').addEventListener('click', () => {
                closeMoreMenu();
                handleShare();
            });
            document.getElementById('more-install').addEventListener('click', () => {
                closeMoreMenu();
                showInstallModal();
            });
            document.getElementById('more-profile').addEventListener('click', () => {
                closeMoreMenu();
                openProfileModal();
            });
            document.getElementById('profile-edit-close').addEventListener('click', closeProfileModal);
            document.getElementById('profile-edit-save').addEventListener('click', saveEditedProfile);
            document.getElementById('profile-edit-photo-input').addEventListener('change', handleProfileEditPhotoUpload);

            document.getElementById('profile-crop-cancel').addEventListener('click', () => closeProfileCropper());
            document.getElementById('profile-crop-apply').addEventListener('click', applyProfileCrop);

            document.getElementById('profile-crop-zoom').addEventListener('input', (event) => {
                setProfileCropZoom(event.target.value);
            });

            const cropStage = document.getElementById('profile-crop-stage');
            cropStage.addEventListener('pointerdown', (event) => {
                if (!profileCropImage) return;
                cropStage.classList.add('dragging');
                cropStage.setPointerCapture(event.pointerId);
                profileCropDrag = {
                    pointerId: event.pointerId,
                    startX: event.clientX,
                    startY: event.clientY,
                    originX: profileCropX,
                    originY: profileCropY
                };
            });

            cropStage.addEventListener('pointermove', (event) => {
                if (!profileCropDrag || event.pointerId !== profileCropDrag.pointerId) return;

                profileCropX = profileCropDrag.originX + (event.clientX - profileCropDrag.startX);
                profileCropY = profileCropDrag.originY + (event.clientY - profileCropDrag.startY);
                clampProfileCropPosition();
                renderProfileCropper();
            });

            const finishCropDrag = (event) => {
                if (!profileCropDrag || event.pointerId !== profileCropDrag.pointerId) return;
                profileCropDrag = null;
                cropStage.classList.remove('dragging');
                try { cropStage.releasePointerCapture(event.pointerId); } catch (_) {}
            };

            cropStage.addEventListener('pointerup', finishCropDrag);
            cropStage.addEventListener('pointercancel', finishCropDrag);
            cropStage.addEventListener('pointerleave', (event) => {
                if (event.buttons === 0) finishCropDrag(event);
            });

            document.getElementById('profile-crop-modal').addEventListener('click', (event) => {
                if (event.target.id === 'profile-crop-modal') closeProfileCropper();
            });

            refreshMoreProfileUI();
            document.getElementById('app-new-chat-btn').addEventListener('click', () => {
                triggerCircleHaptic(10);
                startNewChat();
            });

            /* Learn navigation */
            const learnCourseButton = document.getElementById('learn-course-btn');
            if (learnCourseButton) {
                learnCourseButton.onclick = (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    toggleLearnCourseMenu();
                };
            }
            document.getElementById('learn-prev-btn').addEventListener('click', () => openLearnLesson(learnActiveIndex - 1));
            document.getElementById('learn-next-btn').addEventListener('click', () => openLearnLesson(learnActiveIndex + 1));
            setupLearnStudyTools();
            setupLearnLeftPanelControls();
            installLearnPlaylistHeightSync();
            window.addEventListener('resize', () => {
                const menu = document.getElementById('learn-course-menu');
                if (menu && menu.classList.contains('open')) positionLearnCourseMenu();
            });
            window.addEventListener('scroll', () => {
                const menu = document.getElementById('learn-course-menu');
                if (menu && menu.classList.contains('open')) positionLearnCourseMenu();
            }, true);

            /* First-time profile upload */
            document.getElementById('onboarding-photo-input').addEventListener('change', handleOnboardingPhotoUpload);
            document.getElementById('name-submit').addEventListener('click', submitName);
            document.getElementById('name-input').addEventListener('keypress', (e) => {
                if (e.key === 'Enter') submitName();
            });
            const onboardingPhoneInput = document.getElementById('onboarding-phone-input');
            const onboardingPhoneSubmit = document.getElementById('phone-submit');
            if (onboardingPhoneSubmit) onboardingPhoneSubmit.addEventListener('click', submitOnboardingPhoneNumber);
            if (onboardingPhoneInput) {
                onboardingPhoneInput.addEventListener('paste', event => {
                    const pastedText = event.clipboardData?.getData('text') || '';
                    if (!pastedText) return;
                    event.preventDefault();
                    // Process the full clipboard value before the maxlength=10 constraint,
                    // so pasting a number that includes +91 still keeps the correct 10 digits.
                    onboardingPhoneInput.value = normalizeIndianMobileInput(pastedText);
                    onboardingPhoneInput.dispatchEvent(new Event('input', { bubbles: true }));
                });
                onboardingPhoneInput.addEventListener('input', () => {
                    const digits = onboardingPhoneInput.value.replace(/\D/g, '').slice(0, 10);
                    if (onboardingPhoneInput.value !== digits) onboardingPhoneInput.value = digits;
                    const error = document.getElementById('phone-upload-error');
                    const wrapper = document.getElementById('phone-wrapper');
                    if (error) error.style.display = 'none';
                    if (wrapper) wrapper.style.borderColor = 'rgba(255,255,255,.3)';
                });
                onboardingPhoneInput.addEventListener('keydown', event => {
                    if (event.key === 'Enter') submitOnboardingPhoneNumber();
                });
            }

            const chatInput = document.getElementById('chat-input');
            const chatSubmit = document.getElementById('chat-submit');
            const newChatBtn = document.getElementById('new-chat-btn');
            if (chatInput) {
                chatInput.addEventListener('input', syncAskUtilityVisibility);
                syncAskUtilityVisibility();
            }
const settingsBtn = document.getElementById('settings-btn');
            const settingsCloseBtn = document.getElementById('settings-close');
            const improveToggle = document.getElementById('improve-circle-toggle');
const installBtn = document.getElementById('install-btn');
            const installCloseBtn = document.getElementById('install-close');
            const pwaInstallBtn = document.getElementById('pwa-install-btn');
            
            const shareBtn = document.getElementById('share-btn');
            
            const modelBtn = document.getElementById('model-btn');
            const modelMenu = document.getElementById('model-menu');
            const modelOptions = document.querySelectorAll('.model-option');

            chatInput.addEventListener('focus', stopGreetingRotation);
            chatInput.addEventListener('input', stopGreetingRotation);

            // Give immediate tactile feedback on touch/mouse press rather than
            // waiting for the click event or the Google Sheets network request.
            chatSubmit.addEventListener('pointerdown', (event) => {
                if (event.button !== 0 || isProcessing) return;
                triggerCircleHaptic(18);
            });
            chatSubmit.addEventListener('click', handleChatSubmission);
            // keydown is more reliable than the deprecated keypress event and
            // prevents held Enter keys from creating repeated submission attempts.
            chatInput.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' || event.isComposing || event.repeat || isProcessing) return;
                event.preventDefault();
                triggerCircleHaptic(18);
                handleChatSubmission();
            });

            newChatBtn.addEventListener('click', () => {
                triggerCircleHaptic(10);
                startNewChat();
            });
settingsBtn.addEventListener('click', toggleSettings);
            settingsCloseBtn.addEventListener('click', closeSettings);
            
            installBtn.addEventListener('click', showInstallModal);
            installCloseBtn.addEventListener('click', () => {
                const environment = getInstallEnvironment();
                setInstallStorage('circle_v2_install_choice_v1', 'dismissed');
                setInstallStorage('circle_v2_install_choice_environment_v1', environment);
                setInstallStorage(`circle_v2_install_choice_v2_${environment}`, 'dismissed');
                closeInstallModal();
            });
            pwaInstallBtn.addEventListener('click', handleInstallClick);
            
            shareBtn.addEventListener('click', handleShare);
            
            improveToggle.addEventListener('change', (e) => {
                setPreference('circleImproveEnabled', e.target.checked ? 'true' : 'false');
            });
            
            // Model menu interactions            // Model menu interactions
            const modelBtnChevron = document.getElementById('model-btn-chevron');
            const chevronDown = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M7 9.5L12 14.5L17 9.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
            const chevronUp = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M7 14.5L12 9.5L17 14.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

            modelBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isShowing = modelMenu.classList.contains('show');
                if (isShowing) {
                    modelMenu.classList.remove('show');
                    if (modelBtnChevron) modelBtnChevron.innerHTML = chevronDown;
                } else {
                    modelMenu.classList.add('show');
                    if (modelBtnChevron) modelBtnChevron.innerHTML = chevronUp;
                }
            });
            
            modelOptions.forEach(opt => {
                opt.addEventListener('click', (e) => {
                    const selected = e.currentTarget.getAttribute('data-model');
                    setPreference('circleSelectedModel', selected);
                    selectModelUI(selected);
                    modelMenu.classList.remove('show');
                    if (modelBtnChevron) modelBtnChevron.innerHTML = chevronDown;
                });
            });
            
            document.addEventListener('click', (e) => {
                if (modelBtn && modelMenu && !modelBtn.contains(e.target) && !modelMenu.contains(e.target)) {
                    modelMenu.classList.remove('show');
                    if (modelBtnChevron) modelBtnChevron.innerHTML = chevronDown;
                }
            });
            
            /* Close new shell menus when clicking outside. */
            document.addEventListener('click', (e) => {
                const moreMenu = document.getElementById('more-menu');
                const moreButton = document.getElementById('app-more-btn');
                const courseMenu = document.getElementById('learn-course-menu');
                const courseButton = document.getElementById('learn-course-btn');

                if (moreMenu && moreMenu.classList.contains('open') && !moreMenu.contains(e.target) && !moreButton.contains(e.target)) {
                    closeMoreMenu();
                }
                if (courseMenu && courseMenu.classList.contains('open') && !courseMenu.contains(e.target) && !courseButton.contains(e.target)) {
                    closeLearnCourseMenu();
                }
            });

            /* Allow escape key to close settings, install modal, model and shell menus. */
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    closeSettings();
                    closeInstallModal();
                    closeMoreMenu();
                    closeLearnCourseMenu();
                    modelMenu.classList.remove('show');
                    if (modelBtnChevron) modelBtnChevron.innerHTML = chevronDown;
                }
            });

            const pillsContainer = document.getElementById('suggestion-pills');
            
            // Middle-mouse drag to pan desktop UX
            let isDown = false;
            let startX;
            let scrollLeftPos;

            pillsContainer.addEventListener('mousedown', (e) => {
                if (e.button === 1) { // Middle mouse button
                    e.preventDefault();
                    isDown = true;
                    startX = e.pageX - pillsContainer.offsetLeft;
                    scrollLeftPos = pillsContainer.scrollLeft;
                }
            });
            pillsContainer.addEventListener('mouseleave', () => { isDown = false; });
            pillsContainer.addEventListener('mouseup', (e) => { if (e.button === 1) isDown = false; });
            pillsContainer.addEventListener('mousemove', (e) => {
                if (!isDown) return;
                e.preventDefault();
                const x = e.pageX - pillsContainer.offsetLeft;
                const walk = (x - startX) * 2;
                pillsContainer.scrollLeft = scrollLeftPos - walk;
            });
            
            // Desktop horizontal scrolling via mouse wheel
            pillsContainer.addEventListener('wheel', (e) => {
                if (e.deltaY !== 0) {
                    e.preventDefault();
                    pillsContainer.scrollLeft += e.deltaY;
                }
            }, { passive: false });

            // Infinite suggestions load only at the right edge. The left edge
            // remains the beginning of the carousel and does not prepend items.
            pillsContainer.addEventListener('scroll', () => {
                if (pillsContainer.scrollWidth - pillsContainer.clientWidth - pillsContainer.scrollLeft < 300) {
                    loadMoreSuggestions(pillsContainer, 'append');
                }
            });
        }

        function stopGreetingRotation(animate = true) {
            greetingLoopActive = false;
            greetingLoopRunId++;
            clearGreetingRotationTimers();
            const rot = document.getElementById('greeting-rotator');
            if (animate && rot && !rot.classList.contains('anim-exit')) {
                rot.classList.add('anim-exit');
            }
        }

        function isUserNearBottom() {
            const chatContainer = document.getElementById('chat-container');
            // 150px threshold allows the user to still be considered "at the bottom" 
            // even if new lines push content down slightly before the scroll catches up
            return (chatContainer.scrollHeight - chatContainer.scrollTop - chatContainer.clientHeight) <= 150;
        }

        function scrollToBottom() {
            const chatContainer = document.getElementById('chat-container');
            chatContainer.scrollTo({
                top: chatContainer.scrollHeight,
                behavior: 'smooth'
            });
        }

        let scrollFramePending = false;
        function smartScrollToBottom() {
            if (scrollFramePending) return;
            scrollFramePending = true;
            requestAnimationFrame(() => {
                scrollFramePending = false;
                if (isUserNearBottom()) {
                    scrollToBottom();
                }
            });
        }

        /*******************************************************
         * 8. START NEW CHAT (The '+' Button logic)
         *******************************************************/
        async function startNewChat() {
            if (isProcessing || !isChatMode) return;
            
            const chatContainer = document.getElementById('chat-container');
            chatContainer.style.opacity = '0';
            
            await sleep(600);
            chatContainer.innerHTML = '';
            resetNaturalConversationContext();
            
            isChatMode = false;
            
            document.body.classList.remove('chat-active');
            document.getElementById('new-chat-btn').classList.add('hidden');
            document.getElementById('app-new-chat-btn').classList.remove('visible');
            
            // Stop any ongoing speech when starting a new chat
            if ('speechSynthesis' in window) {
                window.speechSynthesis.cancel();
            }
            
            const chatInput = document.getElementById('chat-input');
            chatInput.value = '';
            syncAskUtilityVisibility();
            
            document.getElementById('glow-spinner-elem').classList.add('glow-spinner-reset');
            
            renderSuggestionPills();
            
            const rot = document.getElementById('greeting-rotator');
            let currentIdx = Math.floor(Math.random() * greetingsList.length);
            rot.textContent = formatText(greetingsList[currentIdx], userName);
            
            rot.style.transition = 'none';
            rot.classList.add('anim-enter');
            rot.classList.remove('anim-exit', 'hidden');
            
            void rot.offsetWidth;
            
            rot.style.transition = '';
            rot.classList.remove('anim-enter');
            
            startGreetingRotation(rot, currentIdx);
            
            chatContainer.style.opacity = '1';
        }


        /*******************************************************
         * 9. CHAT INTERACTION LOGIC
         *******************************************************/
        // One-Shot Notes promotions expire permanently at 11:59 PM IST on 15 November 2026.
        const CIRCLE_ONE_SHOT_PROMO_EXPIRY_MS = Date.parse('2026-11-15T23:59:00+05:30');
        const CIRCLE_BUNDLE_NUDGE_PROMPT_COUNT_KEY = 'circle_bundle_nudge_prompt_count_session_v1';
        const CIRCLE_BUNDLE_NUDGE_PENDING_KEY = 'circle_bundle_nudge_pending_session_v1';
        const CIRCLE_BUNDLE_NUDGE_SHOWN_KEY = 'circle_bundle_nudge_shown_session_v1';
        const CIRCLE_DONATION_ACTION_SESSION_KEY = 'circle_donation_popup_action_session_v1';
        let circleBundleNudgePromptCountFallback = 0;
        let circleBundleNudgePendingFallback = false;
        let circleBundleNudgeShownFallback = false;
        let circleDonationActionFallback = false;
        let circleOneShotPromoExpiryTimer = null;

        function removeExpiredCircleOneShotPromotions() {
            const banner = document.getElementById('circle-bundle-nudge');
            if (banner) banner.remove();
            document.querySelectorAll('.circle-library-promo-card').forEach(card => card.remove());
            try {
                sessionStorage.removeItem(CIRCLE_BUNDLE_NUDGE_PENDING_KEY);
                sessionStorage.setItem(CIRCLE_BUNDLE_NUDGE_SHOWN_KEY, 'true');
            } catch (_) {
                circleBundleNudgePendingFallback = false;
                circleBundleNudgeShownFallback = true;
            }
        }

        function isCircleOneShotPromoActive() {
            if (Date.now() < CIRCLE_ONE_SHOT_PROMO_EXPIRY_MS) return true;
            removeExpiredCircleOneShotPromotions();
            return false;
        }

        function scheduleCircleOneShotPromoExpiry() {
            const enforceExpiry = () => {
                if (!isCircleOneShotPromoActive()) {
                    if (circleOneShotPromoExpiryTimer) {
                        clearTimeout(circleOneShotPromoExpiryTimer);
                        circleOneShotPromoExpiryTimer = null;
                    }
                    return;
                }
                const remaining = CIRCLE_ONE_SHOT_PROMO_EXPIRY_MS - Date.now();
                if (circleOneShotPromoExpiryTimer) clearTimeout(circleOneShotPromoExpiryTimer);
                circleOneShotPromoExpiryTimer = setTimeout(enforceExpiry, Math.max(25, remaining + 25));
            };

            enforceExpiry();
            // Re-check immediately when a backgrounded tab or PWA becomes active again.
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') enforceExpiry();
            });
            window.addEventListener('focus', enforceExpiry);
        }

        function registerCircleBundlePrompt() {
            if (!isCircleOneShotPromoActive()) return;
            /* Only the first Ask prompt in a tab session can queue the notes reminder. */
            try {
                const previous = Number(sessionStorage.getItem(CIRCLE_BUNDLE_NUDGE_PROMPT_COUNT_KEY) || '0');
                const nextCount = (Number.isFinite(previous) && previous > 0 ? previous : 0) + 1;
                sessionStorage.setItem(CIRCLE_BUNDLE_NUDGE_PROMPT_COUNT_KEY, String(nextCount));

                const alreadyShown = sessionStorage.getItem(CIRCLE_BUNDLE_NUDGE_SHOWN_KEY) === 'true';
                const alreadyPending = sessionStorage.getItem(CIRCLE_BUNDLE_NUDGE_PENDING_KEY) === 'true';
                if (nextCount === 1 && !alreadyShown) {
                    sessionStorage.setItem(CIRCLE_BUNDLE_NUDGE_PENDING_KEY, 'true');
                } else if (nextCount > 1 && !alreadyShown && !alreadyPending) {
                    // A page updated mid-session should not show a second notes promotion
                    // when the user has already submitted a prompt in this same session.
                    sessionStorage.setItem(CIRCLE_BUNDLE_NUDGE_SHOWN_KEY, 'true');
                }
            } catch (_) {
                circleBundleNudgePromptCountFallback += 1;
                if (circleBundleNudgePromptCountFallback === 1 && !circleBundleNudgeShownFallback) {
                    circleBundleNudgePendingFallback = true;
                } else if (!circleBundleNudgePendingFallback) {
                    circleBundleNudgeShownFallback = true;
                }
            }
        }

        function showCircleBundleNudgeIfPending() {
            if (!isCircleOneShotPromoActive()) return;
            let shouldShow = false;
            try {
                shouldShow = sessionStorage.getItem(CIRCLE_BUNDLE_NUDGE_PENDING_KEY) === 'true' &&
                    sessionStorage.getItem(CIRCLE_BUNDLE_NUDGE_SHOWN_KEY) !== 'true' &&
                    sessionStorage.getItem(CIRCLE_DONATION_ACTION_SESSION_KEY) === 'true';
            } catch (_) {
                shouldShow = circleBundleNudgePendingFallback &&
                    !circleBundleNudgeShownFallback && circleDonationActionFallback;
            }

            // Never place the notes banner over the donation modal itself.
            const donationModal = document.getElementById('donation-modal');
            if (!shouldShow || (donationModal && donationModal.classList.contains('show'))) return;

            let nudge = document.getElementById('circle-bundle-nudge');
            const isAlreadyVisible = Boolean(nudge && nudge.classList.contains('show') &&
                nudge.getAttribute('aria-hidden') !== 'true');

            if (!nudge) {
                const message = "Hi Satya! I'm interested in The Circle One-Shot Notes Bundle for ₹249. Could you please share the free sample notes and payment details so I can make an informed decision?";
                nudge = document.createElement('aside');
                nudge.id = 'circle-bundle-nudge';
                nudge.className = 'circle-bundle-nudge';
                nudge.setAttribute('aria-label', 'The Circle One-Shot Notes Bundle');
                nudge.setAttribute('aria-hidden', 'true');

                const icon = document.createElement('div');
                icon.className = 'circle-bundle-nudge-icon';
                icon.setAttribute('aria-hidden', 'true');
                icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5A2.5 2.5 0 0 0 17.5 16H4V5.5Zm0 0V19a2 2 0 0 0 2 2h12.5A1.5 1.5 0 0 0 20 19.5V18H6.5A2.5 2.5 0 0 1 4 15.5V5.5Z"/></svg>';

                const copy = document.createElement('div');
                copy.className = 'circle-bundle-nudge-copy';
                const heading = document.createElement('span');
                heading.className = 'circle-bundle-nudge-heading';
                heading.textContent = 'Invest in your academic comeback.';
                const subtitle = document.createElement('span');
                subtitle.className = 'circle-bundle-nudge-subtitle';
                subtitle.textContent = 'Get the complete BBA One-Shot Notes Bundle for ₹249.';
                copy.append(heading, subtitle);

                const action = document.createElement('a');
                action.className = 'circle-bundle-nudge-action';
                action.textContent = 'Get the Bundle';
                action.href = `https://wa.me/918962007267?text=${encodeURIComponent(message)}`;
                action.target = '_blank';
                action.rel = 'noopener noreferrer';
                action.setAttribute('aria-label', 'Get the Bundle on WhatsApp');

                const close = document.createElement('button');
                close.className = 'circle-bundle-nudge-close';
                close.type = 'button';
                close.textContent = '×';
                close.setAttribute('aria-label', 'Dismiss One-Shot Notes reminder');
                close.addEventListener('click', () => {
                    nudge.classList.remove('show');
                    nudge.setAttribute('aria-hidden', 'true');
                });

                nudge.append(icon, copy, action, close);
                document.body.appendChild(nudge);
            }

            /* Consume the queued first-prompt reminder exactly once per tab session. */
            try {
                sessionStorage.removeItem(CIRCLE_BUNDLE_NUDGE_PENDING_KEY);
                sessionStorage.setItem(CIRCLE_BUNDLE_NUDGE_SHOWN_KEY, 'true');
            } catch (_) {
                circleBundleNudgePendingFallback = false;
                circleBundleNudgeShownFallback = true;
            }

            /* Reuse the same banner after dismissal instead of creating duplicates. */
            requestAnimationFrame(() => {
                nudge.setAttribute('aria-hidden', 'false');
                nudge.classList.add('show');
                if (!isAlreadyVisible && typeof deferDonationNudgeForBundle === 'function') {
                    deferDonationNudgeForBundle();
                }
            });
        }

        function syncAskUtilityVisibility() {
            const utilityButtons = document.getElementById('ask-utility-buttons');
            const chatInput = document.getElementById('chat-input');
            if (!utilityButtons) return;
            const hasPrompt = Boolean(isChatMode || (chatInput && chatInput.value.trim()));
            utilityButtons.classList.toggle('prompt-hidden', hasPrompt);
        }

        function ensureKnowledgeAnswerHeading(responseData, markdown) {
            if (!responseData || responseData.isConversational || responseData.intentId === 'student_wellbeing') {
                return markdown;
            }

            const content = String(markdown || '').trim();
            if (!content) return content;
            const firstLine = content.split('\n').find(line => line.trim())?.trim() || '';
            if (/^#{1,3}\s/.test(firstLine) || /^<h[1-3][\s>]/i.test(firstLine)) {
                return content;
            }

            // Bring older one-line answers into the same clear structure as newer entries.
            const titles = {
                what_is_circle: 'What Is Circle AI?',
                parent_campus_visit: 'Campus Visits and Parents',
                question_pattern: 'Examination Question Pattern',
                msq_marking_scheme: 'MSQ Marking Scheme',
                passing_criteria: 'Passing Criteria and Grading',
                faculty_bc: 'Business Communication Faculty',
                faculty_bm: 'Business Mathematics Faculty',
                faculty_cab: 'Computer Applications for Business Faculty',
                faculty_msm: 'Marketing and Sales Management Faculty',
                faculty_eb: 'Entrepreneurship Basics Faculty',
                faculty_general: 'Faculty and Instructors',
                recordings_bc: 'Business Communication Recordings',
                recordings_bm: 'Business Mathematics Recordings',
                recordings_cab: 'Computer Applications for Business Recordings',
                recordings_msm: 'Marketing and Sales Management Recordings',
                recordings_eb: 'Entrepreneurship Basics Recordings',
                recordings_general: 'Course Recordings and Missed Classes',
                bba_connect_fees: 'BBA Connect: Participation Details',
                end_term_exam_allowed_items: 'End-Term Examination: Permitted Items',
                business_mathematics_onscreen_calculator: 'Business Mathematics: On-Screen Calculator',
                end_term_syllabus: 'End-Term Examination Syllabus',
                mid_term_syllabus: 'Mid-Term Examination Syllabus',
                material_pages_to_study: 'How Much of the Study Material Should You Prepare?',
                practice_handbooks: 'The Circle Practice Handbooks',
                course_resources: 'Course Resources and Study Materials',
                live_doubt_sessions: 'Live Doubt Session Links',
                about_bba_circle: 'About BBA Circle',
                fallback: 'A Quick Note'
            };

            const heading = titles[responseData.intentId];
            return heading ? `### ${heading}\n\n${content}` : content;
        }

        async function handleChatSubmission() {
            if (isProcessing) return;

            const chatInput = document.getElementById('chat-input');
            const chatSubmit = document.getElementById('chat-submit');
            const query = chatInput.value.trim();
            if (!query) return;

            // Ask is available only while the browser has an internet connection.
            if (!requireCircleInternet('Ask')) {
                triggerCircleHaptic(18);
                return;
            }

            isProcessing = true;
            if (chatSubmit) {
                chatSubmit.disabled = true;
                chatSubmit.setAttribute('aria-busy', 'true');
                chatSubmit.classList.add('is-submitting');
            }

            if ('speechSynthesis' in window) window.speechSynthesis.cancel();
            chatInput.value = '';
            stopGreetingRotation();

            if (!isChatMode) {
                document.body.classList.add('chat-active');
                document.getElementById('glow-spinner-elem').classList.remove('glow-spinner-reset');

                setTimeout(() => {
                    document.getElementById('new-chat-btn').classList.remove('hidden');
                }, 600);

                isChatMode = true;
                document.getElementById('app-new-chat-btn').classList.add('visible');
            }
            syncAskUtilityVisibility();

            // Render the student's message and a loading indicator BEFORE starting
            // the network request. Previously the UI waited for Google Sheets first,
            // so a slow connection made Enter/Send appear not to register.
            const userMessageNode = appendUserMessage(query);
            scrollToBottom();

            const dotId = 'dot-' + Date.now();
            const pendingDot = appendThinkingDot(dotId);
            scrollToBottom();

            // Give the browser a frame to paint the submitted message and dot.
            await new Promise(resolve => requestAnimationFrame(() => resolve()));

            // Start Google Sheets logging in the background. Do not await this request:
            // a slow Apps Script/network response must never delay the selected model.
            // The online check above remains in place, and a logging failure is reported
            // without removing the student's message or blocking the answer.
            void logAskPromptToGoogleSheets(query).then(promptLogged => {
                if (!promptLogged) {
                    console.warn('Ask prompt could not be submitted to Google Sheets.');
                    showToast('Your response was generated, but the prompt could not be recorded. Check your connection.', 4500);
                }
            }).catch(loggingError => {
                console.warn('Ask prompt could not be submitted to Google Sheets.', loggingError);
                showToast('Your response was generated, but the prompt could not be recorded. Check your connection.', 4500);
            });

            // Start the model timer immediately after the message has rendered.
            // This preserves Swift's 500 ms pause, Core's 6 s pause and Swift 2o's
            // existing local workflow, independently of Google Sheets latency.
            const processStartTime = performance.now();

            // Continue with the selected model's existing response flow immediately.
            let currentModel = getPreference('circleSelectedModel', 'swift2o');
            if (!['core', 'swift', 'swift2o'].includes(currentModel)) currentModel = 'swift2o';
            const isSwift2o = currentModel === 'swift2o';

            const dot = document.getElementById(dotId);
            if (isSwift2o && dot) dot.remove();

            let responseData;
            let thinkingUI = null;

            if (isSwift2o) {
                thinkingUI = appendSwiftThinkingCard(dotId);
                scrollToBottom();
                responseData = await runSwift2oLocalWorkflow(query, thinkingUI);
            } else {
                responseData = matchIntent(query);
                if (responseData.isConversational) {
                    await sleep(220);
                } else if (currentModel === 'swift') {
                    await sleep(500);
                } else {
                    await sleep(6000);
                }
                const legacyDot = document.getElementById(dotId);
                if (legacyDot) legacyDot.remove();
            }

            if (!responseData.isConversational) registerCircleBundlePrompt();

            const processEndTime = performance.now();
            const elapsedSeconds = ((processEndTime - processStartTime) / 1000).toFixed(2);
            if (thinkingUI) thinkingUI.setFinished(elapsedSeconds);

            const isWritingMode = isSwift2o && responseData.intentId === 'fallback';
            if (isWritingMode) {
                responseData = {
                    ...responseData,
                    markdown: buildSwift2oWritingDraft(query),
                    sources: [],
                    isWritingMode: true
                };
            }

            const aiContainer = document.createElement('div');
            aiContainer.className = 'msg-ai font-conversational';
            document.getElementById('chat-container').appendChild(aiContainer);

            let finalCombinedMarkdown = '';
            if (isWritingMode) {
                finalCombinedMarkdown = responseData.markdown;
                const writingIntro = formatText(buildSwift2oWritingFallbackIntro(), userName);
                await typewriteHTML(aiContainer, parseBasicMarkdown(writingIntro), currentModel);
                await appendSwift2oWritingBlock(aiContainer, finalCombinedMarkdown, currentModel);
            } else {
                const personalizedMarkdown = formatText(responseData.markdown, userName);
                finalCombinedMarkdown = personalizedMarkdown;

                if (!responseData.isConversational && responseData.intentId !== 'student_wellbeing' && responseData.intentId !== 'academic_predictor_redirect') {
                    const recIdx = Math.floor(Math.random() * circleRecommendations.length);
                    finalCombinedMarkdown += '\n\n### Need more help?\n\n' + circleRecommendations[recIdx];
                }

                finalCombinedMarkdown = ensureKnowledgeAnswerHeading(responseData, finalCombinedMarkdown);
                await typewriteHTML(aiContainer, parseBasicMarkdown(finalCombinedMarkdown), currentModel);
            }

            if (!isWritingMode && responseData.intentId === 'student_wellbeing' && responseData.severity === 'general') {
                const dlBtnContainer = document.createElement('div');
                dlBtnContainer.className = 'sources-container font-ui';
                const dlBtn = document.createElement('button');
                dlBtn.className = 'source-btn font-ui';
                dlBtn.innerHTML = 'Try Dream Labs &rarr;';
                dlBtn.onclick = async () => {
                    dlBtnContainer.remove();
                    isProcessing = true;
                    await startDreamLabsFlow(aiContainer);
                    isProcessing = false;
                };
                dlBtnContainer.appendChild(dlBtn);
                dlBtnContainer.style.opacity = '0';
                dlBtnContainer.style.transition = 'opacity 0.8s ease';
                aiContainer.appendChild(dlBtnContainer);
                void dlBtnContainer.offsetWidth;
                dlBtnContainer.style.opacity = '1';
                smartScrollToBottom();
            }

            if (!isWritingMode && responseData.sources && responseData.sources.length > 0) {
                appendSources(aiContainer, responseData.sources);
                smartScrollToBottom();
            }

            if (!isWritingMode && !responseData.isConversational &&
                (responseData.intentId !== 'student_wellbeing' || responseData.severity === 'severe')) {
                appendResponseMetadata(aiContainer, elapsedSeconds, finalCombinedMarkdown, currentModel);
                smartScrollToBottom();
            }

            const socialOnlyConversationTypes = new Set([
                'smalltalk', 'reciprocal', 'status_update', 'casual_update', 'boredom',
                'attention', 'courtesy', 'farewell', 'gratitude', 'compliment', 'apology',
                'reciprocal_courtesy', 'wait', 'laughter', 'positive_reaction', 'agreement',
                'disagreement', 'acknowledgement', 'welcome_back', 'greeting', 'chat_invitation'
            ]);
            const isOrdinarySmallTalk = Boolean(responseData.isConversational &&
                socialOnlyConversationTypes.has(responseData.conversationType));
            if (!isOrdinarySmallTalk) {
                appendPredictivePercentileInvite(aiContainer, {
                    passCheck: responseData.intentId === 'academic_predictor_redirect'
                });
                smartScrollToBottom();
            }

            rememberNaturalConversationTurn(query, responseData);
            isProcessing = false;
            if (chatSubmit) {
                chatSubmit.disabled = false;
                chatSubmit.removeAttribute('aria-busy');
                chatSubmit.classList.remove('is-submitting');
            }
            showCircleBundleNudgeIfPending();

            if (pills) {
                pills.classList.remove('hidden');
                void pills.offsetWidth;
                pills.style.opacity = '1';
                pills.style.transform = 'translateY(0)';
            }
            smartScrollToBottom();
        }

        /*******************************************************
         * 10. DOM MANIPULATION & UI RENDERING
         *******************************************************/
        function appendUserMessage(text) {
            const div = document.createElement('div');
            div.className = 'msg-user font-conversational';
            div.textContent = text;
            document.getElementById('chat-container').appendChild(div);
            return div;
        }

        const CIRCLE_BBA_WHATSAPP_GROUP = 'https://chat.whatsapp.com/HPvD6l3vpgkF9ABUZXS3My';

        function appendSwiftThinkingCard(id) {
            const card = document.createElement('section');
            card.className = 'swift-thinking-card';
            card.id = id;
            card.setAttribute('aria-label', 'Circle AI Swift 2o progress');

            const header = document.createElement('div');
            header.className = 'swift-thinking-head';

            const pulse = document.createElement('span');
            pulse.className = 'swift-thinking-pulse';
            pulse.setAttribute('aria-hidden', 'true');
            pulse.innerHTML = '<i></i>';

            const copy = document.createElement('div');
            copy.className = 'swift-thinking-copy';
            const title = document.createElement('div');
            title.className = 'swift-thinking-title';
            title.textContent = 'Circle AI Swift 2o thinking';
            const subtitle = document.createElement('div');
            subtitle.className = 'swift-thinking-subtitle';
            subtitle.textContent = 'Let me look into your question';
            copy.append(title, subtitle);

            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'swift-thinking-toggle';
            toggle.setAttribute('aria-label', 'Expand response process');
            toggle.setAttribute('aria-expanded', 'false');
            toggle.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

            header.append(pulse, copy, toggle);

            const details = document.createElement('div');
            details.className = 'swift-thinking-details';
            details.hidden = true;

            const stepLabels = [
                'What exactly is the student asking, and what do they need help with?',
                'Let me look through the BBA programme information and study resources for the relevant details.',
                'Do the details I found support a clear and reliable answer?'
            ];
            const rows = stepLabels.map((label, index) => {
                const row = document.createElement('div');
                row.className = 'swift-thinking-step';
                const mark = document.createElement('span');
                mark.className = 'swift-thinking-step-mark';
                mark.setAttribute('aria-hidden', 'true');
                const labelNode = document.createElement('span');
                labelNode.className = 'swift-thinking-step-label';
                labelNode.textContent = label;
                const status = document.createElement('span');
                status.className = 'swift-thinking-status';
                status.textContent = 'Waiting';
                row.append(mark, labelNode, status);
                details.appendChild(row);
                return { row, labelNode, status };
            });

            const note = document.createElement('div');
            note.className = 'swift-thinking-note';
            note.textContent = 'I’m walking through the steps I use to understand the question, find relevant BBA information and check the details before sharing an answer.';
            details.appendChild(note);

            toggle.addEventListener('click', () => {
                const expanded = toggle.getAttribute('aria-expanded') !== 'true';
                toggle.setAttribute('aria-expanded', String(expanded));
                toggle.setAttribute('aria-label', expanded ? 'Collapse response process' : 'Expand response process');
                details.hidden = !expanded;
            });

            card.append(header, details);
            document.getElementById('chat-container').appendChild(card);

            return {
                setStep(index, state) {
                    const item = rows[index];
                    if (!item) return;
                    item.row.classList.remove('is-active', 'is-complete', 'is-unmatched');
                    if (state === 'active') {
                        item.row.classList.add('is-active');
                        item.status.textContent = 'In progress';
                    } else if (state === 'complete') {
                        item.row.classList.add('is-complete');
                        item.status.textContent = 'Complete';
                    } else if (state === 'unmatched') {
                        item.row.classList.add('is-unmatched');
                        item.status.textContent = 'No match';
                    } else {
                        item.status.textContent = 'Waiting';
                    }
                },
                setLabel(index, value) {
                    if (rows[index]) rows[index].labelNode.textContent = value;
                },
                setDetail(value) {
                    note.textContent = value;
                },
                setFinished(timeSeconds) {
                    pulse.style.display = 'none';
                    title.textContent = 'I’ve got an answer';
                    subtitle.textContent = `Ready to read · ${timeSeconds}s`; 
                    toggle.setAttribute('aria-label', 'Show thinking steps');
                },
                remove() { card.remove(); }
            };
        }

        function verifySwift2oResponse(responseData) {
            if (!responseData) {
                return { matched: false, message: 'No response data was returned.' };
            }
            if (responseData.intentId === 'fallback') {
                return {
                    matched: false,
                    message: 'I could not find a reliable answer yet, so I’m preparing a message you can share with your peers.'
                };
            }
            if (responseData.intentId === 'academic_predictor_redirect') {
                return {
                    matched: true,
                    message: 'I’ve recognised that the student is asking for a pass or progression estimate and directed them to the Academic Predictor, where both examination scores can be considered together.'
                };
            }
            if (responseData.isConversational) {
                return {
                    matched: true,
                    message: 'I recognised this as a conversational message and chose a suitable reply.'
                };
            }

            const intent = Array.isArray(knowledgeBase)
                ? knowledgeBase.find(item => item.id === responseData.intentId)
                : null;
            if (!intent) {
                return { matched: false, message: 'I could not confidently connect this answer to the information I found.' };
            }

            let storedAnswer = intent.markdown || '';
            if (responseData.severity === 'severe' && intent.markdown_severe) {
                storedAnswer = intent.markdown_severe;
            } else if (responseData.severity === 'general' && intent.markdown_general) {
                storedAnswer = intent.markdown_general;
            }

            const answerMatchesEntry = Boolean(storedAnswer && String(responseData.markdown || '').includes(storedAnswer));
            const references = Array.isArray(responseData.sources) ? responseData.sources : [];
            const referencesValid = references.every(source => {
                try { return new URL(source.url, window.location.href).protocol === 'https:'; }
                catch (_) { return false; }
            });

            if (!answerMatchesEntry || !referencesValid) {
                return {
                    matched: false,
                    message: 'I could not confirm that all the details in this answer were consistent.'
                };
            }

            return {
                matched: true,
                message: references.length
                    ? 'The answer matches the relevant programme information, and its links are ready to open.'
                    : 'The answer matches the relevant programme information I found.'
            };
        }

        async function runSwift2oLocalWorkflow(query, thinkingUI) {
            const promptLength = String(query || '').length;
            // Swift 2o uses a consistent 3–4 second presentation window, scaled gently
            // by prompt length. These are visible local processing stages, not hidden thoughts.
            const totalDuration = 3000 + Math.min(1000, Math.round(promptLength * 5));
            const firstStepDuration = Math.round(totalDuration * 0.24);
            const secondStepDuration = Math.round(totalDuration * 0.46);
            const finalStepDuration = totalDuration - firstStepDuration - secondStepDuration;

            thinkingUI.setDetail('I’ve got a new question. First, what is the student really trying to find out? I’m narrowing it down so I can focus on the information that will actually help.');
            thinkingUI.setStep(0, 'active');
            await sleep(firstStepDuration);
            thinkingUI.setStep(0, 'complete');
            thinkingUI.setStep(1, 'active');
            thinkingUI.setDetail('Now let me look through the BBA programme details, academic updates and study resources. I’m considering the full question, not just matching one or two words, so I choose the information that fits best.');

            // This performs the existing local conversation-rule / knowledge-base match.
            const responseData = matchIntent(query);
            if (responseData.isConversational) {
                thinkingUI.setLabel(1, 'I’m choosing a natural reply.');
                thinkingUI.setDetail('This sounds like a quick conversation rather than an academic question. Let me choose a reply that fits the way the student has spoken.');
                thinkingUI.setLabel(2, 'I’m checking the reply.');
            }
            await sleep(secondStepDuration);
            thinkingUI.setStep(1, 'complete');
            thinkingUI.setStep(2, 'active');
            thinkingUI.setDetail('I’ve found the information that seems most relevant. Before sharing it, let me check that the key details agree and that any links are safe to open.');

            // This checks the selected answer against its stored entry and references.
            const verification = verifySwift2oResponse(responseData);
            await sleep(finalStepDuration);
            thinkingUI.setStep(2, verification.matched ? 'complete' : 'unmatched');
            if (responseData.intentId === 'fallback') {
                thinkingUI.setDetail('I couldn’t find information I can confidently use to answer this. I don’t want to guess, so I’m turning the student’s question into a message they can share with BBA Circle.');
            } else if (responseData.intentId === 'academic_predictor_redirect') {
                thinkingUI.setDetail('The student has shared marks and wants to understand their progression outlook. The Academic Predictor is the right place to combine both examination scores and show a clear Semester 2 projection, so I’m directing them there instead of guessing from the chat.');
            } else if (verification.matched) {
                thinkingUI.setDetail('The details I found support this answer. I’ve checked the key information and can now share it.');
            } else {
                thinkingUI.setDetail('I couldn’t confirm a reliable answer from the information available to me, so I won’t present a guess as a programme fact.');
            }

            return responseData;
        }

        function cleanSwift2oWritingPrompt(prompt) {
            let clean = String(prompt || '')
                .replace(/[\r\n\t\u00a0]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();

            // Remove greetings at the beginning, including greetings addressed to
            // BBA Circle, guys, everyone, or the group. Repeat for stacked greetings.
            const greetingPrefix = /^(?:(?:good\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|hi+|hello+|hey+|hiya|namaste|namaskar)\b[\s,.:;!'-]*)+/i;
            const groupSalutation = /^(?:(?:guys|everyone|everybody|all|team|friends|bba\s+circle)\b[\s,.:;!'-]*)+/i;
            for (let i = 0; i < 5; i++) {
                const previous = clean;
                clean = clean.replace(greetingPrefix, '').trim();
                clean = clean.replace(groupSalutation, '').trim();
                if (clean === previous) break;
            }

            // Remove a standalone greeting accidentally added as the final sentence,
            // without stripping words such as "hello" when they are part of a question.
            clean = clean.replace(/([.!?])\s+(?:good\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|hi+|hello+|hey+|namaste|namaskar)(?:\s+(?:guys|everyone|team|friends|bba\s+circle))?[!.,?]*$/i, '$1').trim();
            clean = clean.replace(/^[,;:!?\s]+|[,;:\s]+$/g, '').trim();

            return clean || 'I have a question and would appreciate some guidance.';
        }

        function buildSwift2oWritingFallbackIntro() {
            const existingFallback = String(fallbackResponse.markdown || '');
            const originalOpening = existingFallback.split(/\n\nFor questions outside my current knowledge base/i)[0];
            const nextStep = `Rather than leave you without a next step, I’ve drafted a message below that you can share in **[BBA Circle](${CIRCLE_BBA_WHATSAPP_GROUP})** to ask your peers and get help with your doubt.`;
            return `${originalOpening}\n\n${nextStep}`;
        }

        function buildSwift2oWritingDraft(prompt) {
            const hour = new Date().getHours();
            const period = hour < 12 ? 'morning' : (hour < 17 ? 'afternoon' : 'evening');
            const greetings = {
                morning: [
                    'Good morning, guys!',
                    'A very good morning, guys!',
                    'Morning, guys!'
                ],
                afternoon: [
                    'Good afternoon, guys!',
                    'A very good afternoon, guys!',
                    'Hey guys, good afternoon!'
                ],
                evening: [
                    'Good evening, guys!',
                    'A very good evening, guys!',
                    'Hey guys, good evening!'
                ]
            };
            const closings = [
                'Thank you in advance for helping me clear this doubt.',
                'I’d really appreciate your explanation. Thank you!',
                'Thanks for taking the time to help me understand this.',
                'Your guidance would mean a lot. Thank you in advance!',
                'I’ll be grateful for any help or explanation. Thank you!'
            ];
            const hearts = ['❤️', '🩷', '🧡', '💛', '💚', '🩵', '💙', '💜', '🤍', '🤎', '🖤'];
            const pick = list => list[Math.floor(Math.random() * list.length)];
            const previousHeart = buildSwift2oWritingDraft.lastHeart || '';
            const availableHearts = hearts.filter(heart => heart !== previousHeart);
            const heart = pick(availableHearts.length ? availableHearts : hearts);
            buildSwift2oWritingDraft.lastHeart = heart;

            // Keep the final draft to one natural paragraph and avoid repeating
            // any greeting that was already included in the student's prompt.
            const cleanedPrompt = cleanSwift2oWritingPrompt(prompt);
            return `${pick(greetings[period])} ${cleanedPrompt} ${pick(closings)} ${heart}`
                .replace(/[\s\u00a0]+/g, ' ')
                .trim();
        }

        async function copySwift2oDraft(text) {
            const value = String(text || '');
            if (!value.trim()) return false;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(value);
                    return true;
                }
            } catch (_) {}

            const helper = document.createElement('textarea');
            helper.value = value;
            helper.setAttribute('readonly', '');
            helper.style.position = 'fixed';
            helper.style.left = '-9999px';
            helper.style.top = '0';
            document.body.appendChild(helper);
            helper.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch (_) { copied = false; }
            helper.remove();
            return copied;
        }

        async function typewriteSwift2oDraft(editor, draftText, model = 'swift2o') {
            const profiles = {
                core: { duration: 1450, interval: 16, maxChunk: 16 },
                swift: { duration: 850, interval: 12, maxChunk: 20 },
                swift2o: { duration: 650, interval: 10, maxChunk: 24 }
            };
            const profile = profiles[model] || profiles.swift2o;
            const text = String(draftText || '').replace(/[\r\n\t\u00a0]+/g, ' ').replace(/\s+/g, ' ').trim();
            const frames = Math.max(1, Math.ceil(profile.duration / profile.interval));
            const chunkSize = Math.max(1, Math.min(profile.maxChunk, Math.ceil(text.length / frames)));
            editor.value = '';
            editor.readOnly = true;
            for (let index = 0; index < text.length; index += chunkSize) {
                editor.value += text.slice(index, index + chunkSize);
                editor.scrollTop = editor.scrollHeight;
                await sleep(profile.interval);
            }
            editor.readOnly = false;
        }

        async function appendSwift2oWritingBlock(container, draftText, model = 'swift2o') {
            const card = document.createElement('section');
            card.className = 'swift-writing-block';
            card.setAttribute('aria-label', 'Editable WhatsApp message draft');

            const top = document.createElement('div');
            top.className = 'swift-writing-topline';
            const label = document.createElement('div');
            label.className = 'swift-writing-label';
            label.textContent = 'Circle AI Swift 2o';
            top.append(label);

            const heading = document.createElement('h3');
            heading.className = 'swift-writing-title';
            heading.textContent = 'Your message is ready to review';
            const description = document.createElement('p');
            description.className = 'swift-writing-description';
            description.textContent = 'This message draft from Circle AI may contain mistakes. Please review it before sending.';

            const editor = document.createElement('textarea');
            editor.className = 'swift-writing-textarea';
            editor.value = '';
            editor.setAttribute('aria-label', 'Edit your BBA Circle WhatsApp message');
            editor.spellcheck = true;
            editor.readOnly = true;

            const actions = document.createElement('div');
            actions.className = 'swift-writing-actions';

            const buttons = document.createElement('div');
            buttons.className = 'swift-writing-buttons';
            const copyButton = document.createElement('button');
            copyButton.type = 'button';
            copyButton.className = 'swift-writing-action';
            copyButton.textContent = 'Copy message';
            copyButton.addEventListener('click', async () => {
                const copied = await copySwift2oDraft(editor.value);
                showToast(copied ? 'Message copied.' : 'Could not copy automatically. Select and copy the message.');
            });

            const sendButton = document.createElement('button');
            sendButton.type = 'button';
            sendButton.className = 'swift-writing-action primary';
            sendButton.textContent = 'Send to BBA Circle';
            sendButton.addEventListener('click', () => {
                const currentDraft = editor.value.trim();
                if (!currentDraft) {
                    showToast('Write a message before opening WhatsApp.');
                    return;
                }

                // WhatsApp's share link opens the recipient picker with this text prefilled.
                // The student selects BBA Circle and presses Send; a group invite URL
                // cannot programmatically populate a specific group's composer.
                const shareUrl = 'https://wa.me/?text=' + encodeURIComponent(currentDraft);
                const shareWindow = window.open(shareUrl, '_blank');
                if (shareWindow) shareWindow.opener = null;
                showToast('Your message is ready in WhatsApp. Choose BBA Circle and press Send.');
            });

            buttons.append(copyButton, sendButton);
            actions.append(buttons);
            card.append(top, heading, description, editor, actions);
            container.appendChild(card);
            await typewriteSwift2oDraft(editor, draftText, model);
            smartScrollToBottom();
        }

        function appendThinkingDot(id) {
            const div = document.createElement('div');
            div.className = 'thinking-dot';
            div.id = id;
            document.getElementById('chat-container').appendChild(div);
            return div;
        }

        function appendSources(container, sources) {
            const sourceDiv = document.createElement('div');
            sourceDiv.className = 'sources-container font-ui';
            
            sources.forEach(src => {
                const a = document.createElement('a');
                a.className = 'source-btn';
                a.href = src.url;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                if (src.download) {
                    a.setAttribute('download', src.downloadFilename || '');
                    a.classList.add('source-download-btn');
                    a.addEventListener('click', async (event) => {
                        event.preventDefault();

                        // Cross-origin download attributes are ignored by many mobile
                        // browsers/PWAs. Fetch the PDF and download a Blob URL instead.
                        const originalUrl = src.url;
                        const filename = src.downloadFilename || 'Practice Handbook.pdf';
                        const originalLabel = a.textContent;
                        a.setAttribute('aria-busy', 'true');

                        try {
                            const response = await fetch(originalUrl, { mode: 'cors', cache: 'default' });
                            if (!response.ok) throw new Error('PDF request failed');
                            const pdfBlob = await response.blob();
                            if (!pdfBlob || pdfBlob.size === 0) throw new Error('Empty PDF');

                            const blobUrl = URL.createObjectURL(new Blob([pdfBlob], { type: 'application/pdf' }));
                            const downloadLink = document.createElement('a');
                            downloadLink.href = blobUrl;
                            downloadLink.download = filename;
                            downloadLink.style.display = 'none';
                            document.body.appendChild(downloadLink);
                            downloadLink.click();
                            downloadLink.remove();
                            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
                        } catch (error) {
                            // Fallback: let the mobile browser open its PDF viewer,
                            // where Save/Download/Share options are available.
                            window.location.href = originalUrl;
                        } finally {
                            a.removeAttribute('aria-busy');
                            a.textContent = originalLabel;
                        }
                    });
                }
                a.textContent = src.label;
                sourceDiv.appendChild(a);
            });
            
            sourceDiv.style.opacity = '0';
            sourceDiv.style.transition = 'opacity 0.8s ease';
            container.appendChild(sourceDiv);
            
            void sourceDiv.offsetWidth;
            sourceDiv.style.opacity = '1';
        }
        
        function appendResponseMetadata(container, timeSeconds, rawMarkdown, modelUsed) {
            const metaDiv = document.createElement('div');
            metaDiv.className = 'response-metadata-container';
            
            const modelCapsule = document.createElement('div');
            modelCapsule.className = 'meta-capsule';
            const modelLabel = modelUsed === 'swift2o' ? 'Circle AI Swift 2o' : (modelUsed === 'swift' ? 'Circle AI Swift' : 'Circle AI Core');
            modelCapsule.textContent = modelLabel;
            
            const timeCapsule = document.createElement('div');
            timeCapsule.className = 'meta-capsule';
            timeCapsule.innerHTML = `<svg viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>${timeSeconds}s`;
            
            const speakCapsule = document.createElement('div');
            speakCapsule.className = 'meta-capsule meta-btn';
            
            const speakIcon = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`;
            const stopIcon = `<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>`;
            
            speakCapsule.innerHTML = `${speakIcon}Read aloud`;
            
            // Clean markdown for speech
            let cleanTextForSpeech = rawMarkdown
                .replace(/<[^>]*>/g, '') // remove any explicit html
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // replace markdown links with just the link text
                .replace(/[#*_~`]/g, ''); // remove markdown symbols
            
            let isPlaying = false;
            
            speakCapsule.addEventListener('click', () => {
                if (!('speechSynthesis' in window)) return;
                
                if (isPlaying) {
                    window.speechSynthesis.cancel();
                    isPlaying = false;
                    speakCapsule.classList.remove('playing');
                    speakCapsule.innerHTML = `${speakIcon}Read aloud`;
                } else {
                    window.speechSynthesis.cancel(); // Cancel any existing speech
                    
                    const utterance = new SpeechSynthesisUtterance(cleanTextForSpeech);
                    
                    utterance.onend = () => {
                        isPlaying = false;
                        speakCapsule.classList.remove('playing');
                        speakCapsule.innerHTML = `${speakIcon}Read aloud`;
                    };
                    
                    utterance.onerror = () => {
                        isPlaying = false;
                        speakCapsule.classList.remove('playing');
                        speakCapsule.innerHTML = `${speakIcon}Read aloud`;
                    }
                    
                    window.speechSynthesis.speak(utterance);
                    isPlaying = true;
                    speakCapsule.classList.add('playing');
                    speakCapsule.innerHTML = `${stopIcon}Stop`;
                }
            });
            
            metaDiv.appendChild(modelCapsule);
            metaDiv.appendChild(timeCapsule);
            metaDiv.appendChild(speakCapsule);
            container.appendChild(metaDiv);
            
            void metaDiv.offsetWidth;
            metaDiv.style.opacity = '1';
        }
        
        async function startDreamLabsFlow(container) {
            const dotId = 'dl-dot-' + Date.now();
            const dot = document.createElement('div');
            dot.className = 'thinking-dot';
            dot.id = dotId;
            container.appendChild(dot);
            scrollToBottom();
            
            await sleep(1000); 
            
            dot.remove(); 
            
            const wrapper = document.createElement('div');
            wrapper.className = 'dl-wrapper';
            
            const terminal = document.createElement('div');
            terminal.className = 'dl-container';
            
            const header = document.createElement('div');
            header.className = 'dl-header';
            header.innerHTML = 'DREAM LABS <div class="dl-header-sub">• breathing tool</div>';
            terminal.appendChild(header);
            
            const terminalAreaWrapper = document.createElement('div');
            terminalAreaWrapper.className = 'dl-terminal-area-wrapper';
            terminal.appendChild(terminalAreaWrapper);
            
            wrapper.appendChild(terminal);
            container.appendChild(wrapper);
            smartScrollToBottom();
            
            const sequence = [
                { wait: 800, text: "initializing environment..." },
                { wait: 800, text: "checking breathing sequence..." },
                { wait: 800, text: "grounding protocol selected" },
                { wait: 800, text: "box breathing selected" },
                { wait: 900, text: "preparing 4-second rhythm..." },
                { wait: 900, text: "synchronizing inhale..." },
                { wait: 900, text: "synchronizing hold..." },
                { wait: 900, text: "synchronizing exhale..." },
                { wait: 800, text: "ready" }
            ];
            
            for (let step of sequence) {
                const line = document.createElement('div');
                line.className = 'dl-line';
                line.textContent = step.text;
                terminalAreaWrapper.appendChild(line);
                
                void line.offsetWidth; 
                line.classList.add('active');
                smartScrollToBottom();
                
                await sleep(step.wait - 300);
                line.classList.remove('active');
                await sleep(300);
                line.remove();
            }
            
            terminalAreaWrapper.style.opacity = '0';
            await sleep(400);
            terminalAreaWrapper.style.display = 'none';
            
            const breathingArea = document.createElement('div');
            breathingArea.className = 'dl-breathing-area';
            breathingArea.innerHTML = `
                <div class="dl-phase">INHALE</div>
                <div class="dl-timer">4</div>
                <div class="dl-box-container">
                    <div class="dl-box expand"></div>
                </div>
                <div style="margin-top: 24px; font-size: 11px; opacity: 0.5; letter-spacing: 1px; text-transform: none; font-family: var(--font-conversational);">inhale • hold • exhale</div>
            `;
            terminal.appendChild(breathingArea);
            
            const sourceCodeText = `<!-- HTML -->
<div class="dl-breathing-area">
    <div class="dl-phase">INHALE</div>
    <div class="dl-timer">4</div>
    <div class="dl-box-container">
        <div class="dl-box expand"></div>
    </div>
</div>

/* CSS */
.dl-box {
    width: 36px; height: 36px;
    border: 1px solid rgba(255, 255, 255, 0.5);
    background: rgba(255, 255, 255, 0.05);
    transition: transform 4s linear;
}
.dl-box.expand { transform: scale(1.7); }
.dl-box.contract { transform: scale(1); }

// JavaScript
let t = 4, pIdx = 0;
const phases = [
    { name: 'INHALE', class: 'expand' },
    { name: 'HOLD', class: 'expand' },
    { name: 'EXHALE', class: 'contract' },
    { name: 'HOLD', class: 'contract' }
];
setInterval(() => {
    t--;
    if (t < 1) {
        t = 4;
        pIdx = (pIdx + 1) % 4;
        phaseEl.textContent = phases[pIdx].name;
        boxEl.className = 'dl-box ' + phases[pIdx].class;
    }
    timerEl.textContent = t;
}, 1000);`;

            const sourceToggle = document.createElement('div');
            sourceToggle.className = 'dl-source-toggle font-conversational';
            sourceToggle.innerHTML = `<span>Source Code</span> <span class="dl-chevron">▼</span>`;
            
            const sourceContent = document.createElement('div');
            sourceContent.className = 'dl-source-content';
            sourceContent.textContent = sourceCodeText;
            
            sourceToggle.onclick = () => {
                const chevron = sourceToggle.querySelector('.dl-chevron');
                if (sourceContent.style.display === 'none' || !sourceContent.style.display) {
                    sourceContent.style.display = 'block';
                    chevron.textContent = '▲';
                } else {
                    sourceContent.style.display = 'none';
                    chevron.textContent = '▼';
                }
                smartScrollToBottom();
            };
            
            terminal.appendChild(sourceToggle);
            terminal.appendChild(sourceContent);
            
            breathingArea.style.opacity = '0';
            breathingArea.style.display = 'block';
            breathingArea.style.transition = 'opacity 1s ease';
            void breathingArea.offsetWidth;
            breathingArea.style.opacity = '1';
            smartScrollToBottom();
            
            const phaseEl = breathingArea.querySelector('.dl-phase');
            const timerEl = breathingArea.querySelector('.dl-timer');
            const boxEl = breathingArea.querySelector('.dl-box');
            
            const phases = [
                { name: 'INHALE', class: 'expand' },
                { name: 'HOLD', class: 'expand' },
                { name: 'EXHALE', class: 'contract' },
                { name: 'HOLD', class: 'contract' }
            ];
            
            let pIdx = 0;
            let t = 4;
            
            void boxEl.offsetWidth;
            boxEl.className = 'dl-box expand'; 
            
            setInterval(() => {
                t--;
                if (t < 1) {
                    t = 4;
                    pIdx = (pIdx + 1) % 4;
                    phaseEl.textContent = phases[pIdx].name;
                    boxEl.className = 'dl-box ' + phases[pIdx].class;
                }
                timerEl.textContent = t;
            }, 1000);

            if (pills) {
                pills.classList.remove('hidden');
                void pills.offsetWidth;
                pills.style.opacity = '1';
                pills.style.transform = 'translateY(0)';
            }
            smartScrollToBottom();
        }


        function triggerCircleHaptic(duration = 35) {
            // The duration provides a stronger or lighter pulse where vibration is supported.
            try {
                if (navigator && typeof navigator.vibrate === 'function') {
                    navigator.vibrate(Math.max(1, Math.min(100, Number(duration) || 35)));
                }
            } catch (_) {}
        }

        /* =====================================================
         * UNIFIED SHELL NAVIGATION
         * ===================================================== */
        function setShellModeButton(mode) {
            const learnBtn = document.getElementById('shell-learn-btn');
            const askBtn = document.getElementById('shell-ask-btn');
            const learnActive = mode === 'learn';
            learnBtn.classList.toggle('active', learnActive);
            askBtn.classList.toggle('active', !learnActive);
            learnBtn.setAttribute('aria-selected', String(learnActive));
            askBtn.setAttribute('aria-selected', String(!learnActive));
        }

        function switchCircleMode(mode) {
            const askMode = mode !== 'learn';
            if (!askMode && !requireCircleInternet('Learn')) return;

            if (askMode) {
                finishLearnUsageSession();
            } else {
                cancelScheduledLearnExperiencePreload();
            }
            document.body.classList.toggle('circle-ask-mode', askMode);

            if (!askMode) {
                persistLearnProgress();
                logLearnProgressToGoogleSheets('mode_switch_to_learn');
                stopGreetingRotation(false);
                if ('speechSynthesis' in window) window.speechSynthesis.cancel();

                document.getElementById('learn-layer').classList.remove('preload-only');
                document.getElementById('learn-layer').classList.add('visible');
                startLearnUsageSession();
                document.getElementById('main-layer').classList.add('shell-hidden');
                setShellModeButton('learn');
                closeMoreMenu();
                document.getElementById('model-btn').classList.add('hidden');
                document.getElementById('app-new-chat-btn').classList.remove('visible');
                closeLearnCourseMenu();
                initializeLearnIfNeeded();
            } else {
                ensureAskDataLoaded();
                if (!isChatMode) {
                    const suggestionContainer = document.getElementById('suggestion-pills');
                    if (suggestionContainer && !suggestionContainer.children.length) renderSuggestionPills();
                }
                document.getElementById('learn-layer').classList.remove('visible');
                document.getElementById('main-layer').classList.remove('shell-hidden');
                setShellModeButton('ask');
                closeMoreMenu();
                document.getElementById('model-btn').classList.remove('hidden');
                const header = document.getElementById('header-container');
                const rot = document.getElementById('greeting-rotator');
                if (!isChatMode && header && rot) {
                    header.style.display = 'flex';
                    rot.classList.remove('hidden', 'anim-exit');
                    rot.style.transition = `opacity ${GREETING_FADE_MS}ms ease`;
                    rot.style.opacity = '1';
                    const index = greetingCurrentIndex >= 0 && greetingCurrentIndex < greetingsList.length
                        ? greetingCurrentIndex
                        : 0;
                    rot.textContent = formatText(greetingsList[index], userName);
                    startGreetingRotation(rot, index);
                }
                const appNewChatBtn = document.getElementById('app-new-chat-btn');
                if (isChatMode) {
                    appNewChatBtn.classList.add('visible');
                } else {
                    appNewChatBtn.classList.remove('visible');
                }
            }
        }

        function openMoreMenu() {
            const menu = document.getElementById('more-menu');
            menu.classList.add('open');
            menu.setAttribute('aria-hidden', 'false');
            document.getElementById('app-more-btn').setAttribute('aria-expanded', 'true');
        }

        function closeMoreMenu() {
            const menu = document.getElementById('more-menu');
            if (!menu) return;
            menu.classList.remove('open');
            menu.setAttribute('aria-hidden', 'true');
            document.getElementById('app-more-btn').setAttribute('aria-expanded', 'false');
        }

        function toggleMoreMenu() {
            const menu = document.getElementById('more-menu');
            if (menu.classList.contains('open')) closeMoreMenu();
            else openMoreMenu();
        }

        /* =====================================================
         * LEARN ENGINE
         * ===================================================== */
        function getLearnLocalDateKey(date = new Date()) {
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        }

        function readLearnUsageState() {
            let stored = {};
            try {
                stored = JSON.parse(localStorage.getItem(CIRCLE_LEARN_USAGE_STORAGE_KEY) || '{}') || {};
            } catch (_) {
                stored = {};
            }

            const today = new Date();
            const oldestDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
            oldestDate.setDate(oldestDate.getDate() - (CIRCLE_LEARN_USAGE_CONFIG.historyRetentionDays - 1));
            const oldestAllowedKey = getLearnLocalDateKey(oldestDate);
            const todayKey = getLearnLocalDateKey(today);
            const validDays = Array.isArray(stored.engagedDays)
                ? Array.from(new Set(stored.engagedDays.filter(day =>
                    typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
                    day >= oldestAllowedKey && day <= todayKey
                ))).sort()
                : [];
            const lastPreloadAttemptAt = Number(stored.lastPreloadAttemptAt || 0);

            return {
                version: 1,
                engagedDays: validDays,
                lastPreloadAttemptAt: Number.isFinite(lastPreloadAttemptAt) && lastPreloadAttemptAt > 0
                    ? lastPreloadAttemptAt
                    : 0
            };
        }

        function saveLearnUsageState(state) {
            try {
                localStorage.setItem(CIRCLE_LEARN_USAGE_STORAGE_KEY, JSON.stringify({
                    version: 1,
                    engagedDays: Array.from(new Set(state.engagedDays || [])).sort(),
                    lastPreloadAttemptAt: Number(state.lastPreloadAttemptAt || 0)
                }));
            } catch (_) {
                // Usage history is an optional local optimisation, never a blocker for Learn.
            }
        }

        function hasRegularLearnUsage() {
            const state = readLearnUsageState();
            const today = new Date();
            const firstEligibleDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
            firstEligibleDate.setDate(firstEligibleDate.getDate() - (CIRCLE_LEARN_USAGE_CONFIG.qualifyingWindowDays - 1));
            const firstEligibleKey = getLearnLocalDateKey(firstEligibleDate);
            const todayKey = getLearnLocalDateKey(today);
            const recentDays = state.engagedDays.filter(day => day >= firstEligibleKey && day <= todayKey);
            return recentDays.length >= CIRCLE_LEARN_USAGE_CONFIG.qualifyingDays;
        }

        function recordLearnEngagedDay() {
            const state = readLearnUsageState();
            const todayKey = getLearnLocalDateKey();
            if (!state.engagedDays.includes(todayKey)) state.engagedDays.push(todayKey);
            saveLearnUsageState(state);
        }

        function isLearnLayerVisible() {
            const layer = document.getElementById('learn-layer');
            return Boolean(layer && layer.classList.contains('visible'));
        }

        function isLearnPlayerCurrentlyPlaying() {
            if (!learnPlayer || typeof learnPlayer.getPlayerState !== 'function') return false;
            try {
                const playingState = window.YT && window.YT.PlayerState
                    ? window.YT.PlayerState.PLAYING
                    : 1;
                return learnPlayer.getPlayerState() === playingState;
            } catch (_) {
                return false;
            }
        }

        function installLearnUsageActivityTracking() {
            if (learnUsageActivityTrackingInstalled) return;
            learnUsageActivityTrackingInstalled = true;

            const markActivity = () => {
                const session = learnUsageSession;
                if (!session || !isLearnLayerVisible()) return;
                const now = Date.now();
                // Do not count the initial tap that merely opened the Learn tab.
                if (now < session.ignoreInitialActivityUntil) return;
                session.lastActivityAt = now;
            };

            ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll', 'click'].forEach(type => {
                document.addEventListener(type, markActivity, { passive: true, capture: true });
            });

            document.addEventListener('visibilitychange', () => {
                if (learnUsageSession) learnUsageSession.lastTickAt = Date.now();
            });
            window.addEventListener('pagehide', finishLearnUsageSession);
        }

        function startLearnUsageSession() {
            if (learnUsageSession) return;
            const now = Date.now();
            learnUsageSession = {
                activeMs: 0,
                lastTickAt: now,
                lastActivityAt: 0,
                ignoreInitialActivityUntil: now + CIRCLE_LEARN_USAGE_CONFIG.initialActivityGraceMs,
                engagementRecorded: false
            };
            installLearnUsageActivityTracking();
            if (learnUsageTickTimer === null) {
                learnUsageTickTimer = window.setInterval(
                    recordLearnUsageTick,
                    CIRCLE_LEARN_USAGE_CONFIG.tickIntervalMs
                );
            }
        }

        function recordLearnUsageTick() {
            const session = learnUsageSession;
            if (!session) return;

            const now = Date.now();
            const elapsed = Math.max(0, Math.min(
                CIRCLE_LEARN_USAGE_CONFIG.tickIntervalMs * 2,
                now - session.lastTickAt
            ));
            session.lastTickAt = now;

            // Only foreground Learn time counts. Playing a lesson also counts as engagement.
            if (document.visibilityState !== 'visible' || !isLearnLayerVisible()) return;
            const recentInteraction = session.lastActivityAt > 0 &&
                now - session.lastActivityAt <= CIRCLE_LEARN_USAGE_CONFIG.recentActivityWindowMs;
            if (!recentInteraction && !isLearnPlayerCurrentlyPlaying()) return;

            session.activeMs += elapsed;
            if (!session.engagementRecorded &&
                session.activeMs >= CIRCLE_LEARN_USAGE_CONFIG.minimumActiveSessionMs) {
                session.engagementRecorded = true;
                recordLearnEngagedDay();
            }
        }

        function finishLearnUsageSession() {
            if (!learnUsageSession) return;
            recordLearnUsageTick();
            learnUsageSession = null;
            if (learnUsageTickTimer !== null) {
                clearInterval(learnUsageTickTimer);
                learnUsageTickTimer = null;
            }
        }

        function cancelScheduledLearnExperiencePreload() {
            if (learnPreloadIdleCallbackId !== null && typeof window.cancelIdleCallback === 'function') {
                window.cancelIdleCallback(learnPreloadIdleCallbackId);
            }
            learnPreloadIdleCallbackId = null;
            if (learnPreloadFallbackTimer !== null) {
                clearTimeout(learnPreloadFallbackTimer);
                learnPreloadFallbackTimer = null;
            }
        }

        function canPreloadLearnInBackground() {
            if (learnPreloadStarted || navigator.onLine === false ||
                window.__circleInternetAvailable !== true) return false;
            if (document.visibilityState !== 'visible' || document.hidden || isLearnLayerVisible()) return false;
            if (!hasRegularLearnUsage()) return false;

            const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            if (connection) {
                if (connection.saveData === true) return false;
                const effectiveType = String(connection.effectiveType || '').toLowerCase();
                if (effectiveType === 'slow-2g' || effectiveType === '2g') return false;
            }

            const state = readLearnUsageState();
            if (state.lastPreloadAttemptAt &&
                Date.now() - state.lastPreloadAttemptAt < CIRCLE_LEARN_USAGE_CONFIG.preloadCooldownMs) {
                return false;
            }
            return true;
        }

        function retryLearnExperiencePreload(delayMs = 1600) {
            if (learnPreloadFallbackTimer !== null) return;
            learnPreloadFallbackTimer = window.setTimeout(() => {
                learnPreloadFallbackTimer = null;
                scheduleLearnExperiencePreload();
            }, delayMs);
        }

        function runScheduledLearnExperiencePreload(deadline) {
            learnPreloadIdleCallbackId = null;
            if (!canPreloadLearnInBackground()) return;
            if (isProcessing) {
                retryLearnExperiencePreload();
                return;
            }
            if (deadline && !deadline.didTimeout && deadline.timeRemaining() < 25) {
                retryLearnExperiencePreload(1000);
                return;
            }
            preloadLearnExperience();
        }

        function scheduleLearnExperiencePreload() {
            if (!canPreloadLearnInBackground()) return;
            if (learnPreloadIdleCallbackId !== null || learnPreloadFallbackTimer !== null) return;

            // Wait for a browser idle slot. On browsers without requestIdleCallback,
            // use a delayed, rechecked fallback that never runs during Ask generation.
            if (typeof window.requestIdleCallback === 'function') {
                learnPreloadIdleCallbackId = window.requestIdleCallback(
                    runScheduledLearnExperiencePreload,
                    { timeout: 6500 }
                );
            } else {
                learnPreloadFallbackTimer = window.setTimeout(() => {
                    learnPreloadFallbackTimer = null;
                    runScheduledLearnExperiencePreload(null);
                }, 2500);
            }
        }

        function preloadLearnExperience() {
            if (!canPreloadLearnInBackground() || isProcessing) return;
            const layer = document.getElementById('learn-layer');
            if (!layer) return;

            learnPreloadStarted = true;
            const state = readLearnUsageState();
            state.lastPreloadAttemptAt = Date.now();
            saveLearnUsageState(state);

            // Keep Learn laid out off-screen so its player can warm up while Ask stays visible.
            if (!layer.classList.contains('visible')) layer.classList.add('preload-only');
            renderLearnCourseMenu();
            updateLearnCourseUI();
            renderLearnThumbnails();

            // Load the API and create the existing paused player only for regular Learn users.
            if (window.YT && window.YT.Player) initializeLearnPlayer();
            else ensureLearnPlayerAPI();
        }

        function installLearnPreloadEnvironmentListeners() {
            if (learnPreloadEnvironmentListenersInstalled) return;
            learnPreloadEnvironmentListenersInstalled = true;

            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible') scheduleLearnExperiencePreload();
                else cancelScheduledLearnExperiencePreload();
            });
            window.addEventListener('focus', scheduleLearnExperiencePreload);
            window.addEventListener('pagehide', cancelScheduledLearnExperiencePreload);
            window.addEventListener('pageshow', () => {
                if (isLearnLayerVisible() && !learnUsageSession) startLearnUsageSession();
                else scheduleLearnExperiencePreload();
            });

            const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
            if (connection && typeof connection.addEventListener === 'function') {
                connection.addEventListener('change', scheduleLearnExperiencePreload);
            }
        }

        // Network restoration, a visible tab, or a suitable connection can trigger a fresh eligibility check.
        installLearnPreloadEnvironmentListeners();
        window.addEventListener('circle:internet-restored', scheduleLearnExperiencePreload);

        function preloadLearnPlaylistThumbnails(videoIds, centerIndex = learnActiveIndex) {
            if (!Array.isArray(videoIds) || !videoIds.length) return;

            // Preload only the current lesson and its nearest neighbours. The rest
            // remain native lazy-loaded images as the student scrolls the playlist.
            const candidates = [centerIndex, centerIndex + 1, centerIndex + 2, centerIndex - 1];
            const prioritizedIds = Array.from(new Set(candidates
                .filter(index => Number.isInteger(index) && index >= 0 && index < videoIds.length)
                .map(index => String(videoIds[index] || '').trim())
                .filter(Boolean)))
                .slice(0, CIRCLE_LEARN_USAGE_CONFIG.thumbnailPreloadCount);

            prioritizedIds.forEach(videoId => {
                if (learnPreloadedThumbnailIds.has(videoId)) return;
                learnPreloadedThumbnailIds.add(videoId);

                const image = new Image();
                image.decoding = 'async';
                image.loading = 'eager';
                try { image.fetchPriority = 'low'; } catch (_) {}
                learnThumbnailPreloadImages.add(image);
                const release = () => {
                    image.onload = null;
                    image.onerror = null;
                    learnThumbnailPreloadImages.delete(image);
                };
                image.onload = release;
                image.onerror = release;
                image.src = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
            });
        }

        function ensureLearnPlayerAPI() {
            if (window.YT && window.YT.Player) {
                initializeLearnIfNeeded();
                return;
            }
            if (learnPlayerApiLoading) return;
            learnPlayerApiLoading = true;

            const existing = document.querySelector('script[data-circle-youtube-api="true"]');
            if (existing) return;

            window.onYouTubeIframeAPIReady = function() {
                learnPlayerApiLoading = false;
                initializeLearnPlayer();
            };

            const script = document.createElement('script');
            script.src = 'https://www.youtube.com/iframe_api';
            script.async = true;
            script.dataset.circleYoutubeApi = 'true';
            document.head.appendChild(script);
        }

        function initializeLearnIfNeeded() {
            if (!learnPlaylistIds.length) renderLearnThumbnails();
            if (learnPlayerReady) {
                loadLearnCourse(learnActiveCourseId, false);
            } else {
                ensureLearnPlayerAPI();
            }
        }

        function buildLearnPlaylistEmbedUrl(courseId, startSeconds = 10) {
            const course = getLearnCourse(courseId);
            const params = new URLSearchParams({
                listType: 'playlist',
                list: course.playlistId,
                enablejsapi: '1',
                origin: window.location.origin,
                playsinline: '1',
                rel: '0',
                controls: '1',
                autoplay: '0',
                iv_load_policy: '3',
                start: String(Math.max(0, Math.floor(startSeconds)))
            });
            return 'https://www.youtube-nocookie.com/embed?' + params.toString();
        }

        function createLearnIframe(courseId, startSeconds = 10) {
            const host = document.getElementById('learn-player');
            if (!host) return null;

            host.innerHTML = '';
            const iframe = document.createElement('iframe');
            iframe.id = 'learn-youtube-iframe';
            iframe.title = 'Circle AI Learn video player';
            iframe.src = buildLearnPlaylistEmbedUrl(courseId, startSeconds);
            iframe.width = '100%';
            iframe.height = '100%';
            iframe.frameBorder = '0';
            iframe.allowFullscreen = true;
            iframe.referrerPolicy = 'origin';
            iframe.setAttribute('allow', 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
            iframe.setAttribute('loading', 'eager');
            iframe.style.display = 'block';
            iframe.style.width = '100%';
            iframe.style.height = '100%';
            iframe.style.border = '0';
            host.appendChild(iframe);
            return iframe;
        }

        function initializeLearnPlayer() {
            if (learnPlayer || !(window.YT && window.YT.Player)) return;

            const loading = document.getElementById('learn-loading');
            loading.style.display = 'flex';

            const initialCourse = getLearnCourse(learnActiveCourseId);
            const savedIndex = Math.max(0, getLearnSavedIndex(learnActiveCourseId));
            learnRestoringSavedIndex = savedIndex > 0 ? savedIndex : null;
            learnFocusSavedThumbnailPending = true;
            const iframe = createLearnIframe(learnActiveCourseId, LEARN_INTRO_SKIP_SECONDS);
            if (!iframe) return;

            /*
             * Important: create the iframe with referrerPolicy BEFORE YouTube
             * receives the first request. Setting referrerpolicy in onReady is
             * too late and can produce YouTube error 153.
             */
            learnPlayer = new YT.Player(iframe, {
                events: {
                    onReady: function(event) {
                        learnPlayerReady = true;
                        loading.style.display = 'none';
                        try {
                            const playerFrame = event.target.getIframe();
                            if (playerFrame) {
                                playerFrame.referrerPolicy = 'origin';
                                playerFrame.setAttribute('allow', 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
                            }
                        } catch (_) {}

                        /* The playlist is already loaded by the iframe URL.
                         * Wait for YouTube to expose its playlist before rendering
                         * the custom thumbnail rail. */
                        refreshLearnPlaylist(0);
                        learnActiveIndex = savedIndex;
                        renderLearnCourseMenu();
                        updateLearnCourseUI();
                        renderLearnThumbnails();

                        if (initialCourse.type === 'playlist' && savedIndex > 0) {
                            // Restore the saved lesson in a cued/paused state. Selecting a saved
                            // lesson must never start playback without a user's Play action.
                            try {
                                learnPlayer.cuePlaylist({
                                    listType: 'playlist',
                                    list: initialCourse.playlistId,
                                    index: savedIndex,
                                    startSeconds: LEARN_INTRO_SKIP_SECONDS
                                });
                            } catch (error) {
                                console.warn('Unable to cue the saved Learn lesson:', error);
                            }
                            learnActiveIndex = savedIndex;
                            renderLearnThumbnails();
                            updateLearnCourseUI();
                        } else {
                            learnRestoringSavedIndex = null;
                        }

                        // The YouTube player stays paused until the user presses Play.
                        syncLearnPlaylistHeight();
                    },
                    onStateChange: handleLearnPlayerStateChange,
                    onAutoplayBlocked: function() {
                        showToast('Press play to start the lesson.');
                    },
                    onError: function(event) {
                        loading.style.display = 'none';
                        const code = Number(event && event.data);
                        console.warn('YouTube Learn player error:', code);
                        if (code === 101 || code === 150) {
                            showToast('This YouTube video does not allow embedded playback.');
                        } else if (code === 100) {
                            showToast('This YouTube video is unavailable or private.');
                        } else if (code === 153) {
                            showToast('YouTube blocked the embed request. The player is retrying with the required referrer.');
                            /* Rebuild once with an explicit iframe so the HTTP
                             * Referer is present on the initial player request. */
                            setTimeout(() => retryLearnPlayerWithDirectIframe(), 250);
                        } else {
                            showToast('This lesson could not be loaded.');
                        }
                    }
                }
            });
        }

        function retryLearnPlayerWithDirectIframe() {
            if (learnPlayerReady || !window.YT || !window.YT.Player) return;
            const host = document.getElementById('learn-player');
            if (!host) return;
            try {
                if (learnPlayer && typeof learnPlayer.destroy === 'function') learnPlayer.destroy();
            } catch (_) {}
            learnPlayer = null;
            learnPlayerReady = false;
            const iframe = createLearnIframe(learnActiveCourseId, LEARN_INTRO_SKIP_SECONDS);
            if (!iframe) return;
            learnPlayer = new YT.Player(iframe, {
                events: {
                    onReady: function(event) {
                        learnPlayerReady = true;
                        document.getElementById('learn-loading').style.display = 'none';
                        refreshLearnPlaylist(0);
                        renderLearnCourseMenu();
                        updateLearnCourseUI();
                        setTimeout(() => enforceLearnIntroSkip(), 450);
                    },
                    onStateChange: handleLearnPlayerStateChange,
                    onError: function(event) {
                        const code = Number(event && event.data);
                        console.warn('YouTube Learn retry error:', code);
                        if (code === 101 || code === 150) showToast('This YouTube video does not allow embedded playback.');
                        else if (code === 100) showToast('This YouTube video is unavailable or private.');
                        else showToast('YouTube could not load this lesson.');
                    }
                }
            });
        }

        function getLearnLessonKey(courseId = learnActiveCourseId, index = learnActiveIndex) {
            return `${courseId}::${Math.max(0, Number(index) || 0)}`;
        }

        function saveLearnAuxState() {
            try {
                localStorage.setItem('circle_v2_learn_course_stats_v1', JSON.stringify(learnCourseStats));
                localStorage.setItem('circle_v2_learn_notes_v1', JSON.stringify(learnNotes));
            } catch (_) {}
        }

        function getLearnCourseTotal(courseId) {
            if (courseId === learnActiveCourseId && learnPlaylistIds.length) return learnPlaylistIds.length;
            const known = learnCourseStats[courseId] && Number(learnCourseStats[courseId].total);
            return Number.isFinite(known) && known > 0 ? known : 0;
        }

        function getLearnCourseProgressPercent(courseId) {
            const total = getLearnCourseTotal(courseId);
            const index = Math.max(0, getLearnSavedIndex(courseId));
            if (!total) return index > 0 ? 8 : 0;
            return Math.max(0, Math.min(100, Math.round(((Math.min(index + 1, total)) / total) * 100)));
        }

        function renderLearnCourseSidebar() {
            const desktop = document.getElementById('learn-course-sidebar-list');
            const mobile = document.getElementById('learn-mobile-course-list');
            const targets = [desktop, mobile].filter(Boolean);
            if (!targets.length) return;

            const makeItem = ([id, course]) => {
                const index = Math.max(0, getLearnSavedIndex(id));
                const total = getLearnCourseTotal(id);
                const pct = getLearnCourseProgressPercent(id);
                const lectureLabel = `Lecture ${String(index + 1).padStart(2, '0')}`;
                const countLabel = total ? `${Math.min(index + 1, total)} / ${total}` : lectureLabel;
                const active = id === learnActiveCourseId;
                const initials = course.name.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase();
                return `
                    <button type="button" class="learn-course-progress-item ${active ? 'active' : ''}" data-course-id="${id}">
                        <span class="learn-course-icon learn-course-icon-${id}">${initials}</span>
                        <span class="learn-course-progress-copy">
                            <strong>${escapeHtml(course.name)}</strong>
                            <small>${escapeHtml(course.code || '')}</small>
                            <span class="learn-course-progress-line"><span style="width:${pct}%"></span></span>
                            <span class="learn-course-progress-meta"><span>${lectureLabel}</span><span>${escapeHtml(countLabel)}</span></span>
                        </span>
                    </button>
                `;
            };

            const markup = Object.entries(LEARN_COURSES).map(makeItem).join('');
            targets.forEach(target => {
                target.innerHTML = markup;
                target.querySelectorAll('.learn-course-progress-item').forEach(button => {
                    button.addEventListener('click', () => {
                        loadLearnCourse(button.dataset.courseId, false);
                        if (target === mobile) closeLearnMobilePanels();
                    });
                });
            });

            const current = getLearnCourse(learnActiveCourseId);
            const currentPct = getLearnCourseProgressPercent(learnActiveCourseId);
            const total = getLearnCourseTotal(learnActiveCourseId);
            const count = total ? `${Math.min(learnActiveIndex + 1, total)} / ${total}` : `Lecture ${String(learnActiveIndex + 1).padStart(2, '0')}`;
            document.getElementById('learn-mobile-progress-course')?.replaceChildren(document.createTextNode(current.name));
            document.getElementById('learn-mobile-progress-detail')?.replaceChildren(document.createTextNode(count));
            const bar = document.getElementById('learn-mobile-progress-bar');
            if (bar) bar.style.width = currentPct + '%';
            const pctEl = document.getElementById('learn-mobile-progress-percent');
            if (pctEl) pctEl.textContent = currentPct + '%';
        }

        function updateLearnRightPanelHeader() {
            const course = getLearnCourse(learnActiveCourseId);
            const total = getLearnCourseTotal(learnActiveCourseId);
            const current = Math.min(learnActiveIndex + 1, total || learnActiveIndex + 1);
            const count = total ? `${current} / ${total}` : `${current}`;
            const percent = getLearnCourseProgressPercent(learnActiveCourseId);
            const courseName = document.getElementById('learn-panel-course-name');
            const courseProgress = document.getElementById('learn-panel-course-progress');
            const progressCount = document.getElementById('learn-panel-progress-count');
            const progressBar = document.getElementById('learn-panel-progress-bar');
            if (courseName) courseName.textContent = course.name;
            if (courseProgress) courseProgress.textContent = count;
            if (progressCount) progressCount.textContent = count;
            if (progressBar) progressBar.style.width = percent + '%';

            /* Keep My Notes visually identical to Playlist by using the exact
               same course label, count, and progress percentage from this
               single source of truth. */
            const notesName = document.getElementById('learn-notes-lecture-name');
            const notesProgress = document.getElementById('learn-notes-lecture-progress');
            const notesBar = document.getElementById('learn-notes-progress-bar');
            if (notesName) notesName.textContent = course.name;
            if (notesProgress) notesProgress.textContent = count;
            if (notesBar) notesBar.style.width = percent + '%';
        }

        function switchLearnRightPanel(panel) {
            const allowed = ['playlist', 'notes'];
            const next = allowed.includes(panel) ? panel : 'playlist';
            learnActiveRightPanel = next;
            document.querySelectorAll('.learn-panel-tab').forEach(tab => {
                const active = tab.dataset.panel === next;
                tab.classList.toggle('active', active);
                tab.setAttribute('aria-selected', String(active));
            });
            document.querySelectorAll('.learn-panel-pane').forEach(pane => {
                const active = pane.dataset.pane === next;
                pane.classList.toggle('active', active);
                pane.hidden = !active;
            });
            if (next === 'notes') {
                loadLearnNotesForCurrentLesson();
            }
        }

        function getCurrentLearnLectureDisplayName() {
            const course = getLearnCourse(learnActiveCourseId);
            let title = '';
            if (learnPlayer && learnPlayerReady) {
                try {
                    title = String(learnPlayer.getVideoData()?.title || '').trim();
                } catch (_) {}
            }
            if (!title) {
                title = `${course.name} • Lecture ${String(learnActiveIndex + 1).padStart(2, '0')}`;
            }
            return title;
        }

        function updateLearnNotesContext() {
            const course = getLearnCourse(learnActiveCourseId);
            /* Playlist and My Notes intentionally use one shared progress
               calculation so their text and fill can never drift apart. */
            updateLearnRightPanelHeader();

            const legacyLabel = document.getElementById('learn-notes-course-label');
            if (legacyLabel) legacyLabel.textContent = `${course.name} • Lecture ${String(learnActiveIndex + 1).padStart(2, '0')}`;
        }

        function loadLearnNotesForCurrentLesson() {
            const key = getLearnLessonKey();
            const input = document.getElementById('learn-notes-input');
            if (!input) return;
            input.value = String(learnNotes[key] || '');
            updateLearnNotesContext();
            const status = document.getElementById('learn-notes-save-status');
            if (status) status.textContent = 'Saved locally';
        }

        function queueLearnNotesSave(value) {
            const key = getLearnLessonKey();
            learnNotes[key] = value;
            saveLearnAuxState();
            learnPendingNotePayload = { key, value, courseId: learnActiveCourseId, index: learnActiveIndex };
            const status = document.getElementById('learn-notes-save-status');
            if (status) status.textContent = 'Saving…';
            clearTimeout(learnNotesSaveTimer);
            learnNotesSaveTimer = setTimeout(flushLearnNotesSave, 1200);
        }

        function flushLearnNotesSave() {
            clearTimeout(learnNotesSaveTimer);
            learnNotesSaveTimer = null;
            const payload = learnPendingNotePayload;
            learnPendingNotePayload = null;
            if (!payload) return;
            const current = learnNotes[payload.key] || '';
            if (current !== payload.value) return;
            const status = document.getElementById('learn-notes-save-status');
            if (status) status.textContent = 'Saved locally';
            logLearnNoteToGoogleSheets(payload.value, payload.courseId, payload.index);
        }

        function syncLearnStudyToolsContext() {
            const key = getLearnLessonKey();
            learnStudyContextKey = key;
            const course = getLearnCourse(learnActiveCourseId);
            const label = `${course.name} • Lecture ${String(learnActiveIndex + 1).padStart(2, '0')}`;
            const notesLabel = document.getElementById('learn-notes-course-label');
            if (notesLabel) notesLabel.textContent = label;
            updateLearnNotesContext();
            loadLearnNotesForCurrentLesson();
        }

        function closeLearnMobilePanels() {
            learnMobileOpenPanel = null;
            const overlay = document.getElementById('learn-mobile-tool-overlay');
            if (overlay) {
                overlay.classList.remove('open');
                overlay.hidden = true;
            }
            document.body.classList.remove('learn-mobile-panel-open');
            document.querySelectorAll('.learn-mobile-tool-button').forEach(button => {
                button.setAttribute('aria-expanded', 'false');
                button.classList.remove('active');
            });
            document.querySelectorAll('.learn-mobile-tool-pane').forEach(pane => {
                pane.hidden = true;
            });
        }

        function setLearnMobilePanel(panel) {
            const allowed = ['learning'];
            const requested = allowed.includes(panel) ? panel : null;
            const next = learnMobileOpenPanel === requested ? null : requested;
            learnMobileOpenPanel = next;

            const overlay = document.getElementById('learn-mobile-tool-overlay');
            const activeButton = document.querySelector('.learn-mobile-tool-button[data-mobile-panel="learning"]');
            if (overlay) {
                if (next) {
                    /* Anchor the full-screen overlay panel to the exact position
                     * of the My Learnings trigger so opening it feels like the
                     * trigger itself expands into the menu. */
                    if (activeButton && window.innerWidth <= 768) {
                        const rect = activeButton.getBoundingClientRect();
                        overlay.style.setProperty('--circle-mobile-panel-top', `${Math.round(rect.top)}px`);
                        overlay.style.setProperty('--circle-mobile-panel-left', `${Math.round(rect.left)}px`);
                        overlay.style.setProperty('--circle-mobile-panel-width', `${Math.round(rect.width)}px`);
                    }
                    overlay.hidden = false;
                    overlay.classList.add('open');
                    document.body.classList.add('learn-mobile-panel-open');
                } else {
                    overlay.classList.remove('open');
                    overlay.hidden = true;
                    document.body.classList.remove('learn-mobile-panel-open');
                }
            }

            document.querySelectorAll('.learn-mobile-tool-button').forEach(button => {
                const active = button.dataset.mobilePanel === next;
                button.setAttribute('aria-expanded', String(active));
                button.classList.toggle('active', active);
            });

            document.querySelectorAll('.learn-mobile-tool-pane').forEach(pane => {
                pane.hidden = pane.dataset.mobilePane !== next;
            });

            if (next === 'learning') renderLearnCourseSidebar();
        }

        function setupLearnStudyTools() {
            document.querySelectorAll('.learn-panel-tab').forEach(tab => {
                tab.addEventListener('click', () => switchLearnRightPanel(tab.dataset.panel));
            });

            const notes = document.getElementById('learn-notes-input');
            if (notes) {
                notes.addEventListener('input', () => queueLearnNotesSave(notes.value));
                notes.addEventListener('blur', flushLearnNotesSave);
            }

            document.querySelectorAll('.learn-mobile-tool-button').forEach(button => {
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    setLearnMobilePanel(button.dataset.mobilePanel);
                });
            });

            const mobileOverlay = document.getElementById('learn-mobile-tool-overlay');
            if (mobileOverlay) {
                mobileOverlay.addEventListener('click', event => {
                    if (event.target === mobileOverlay) closeLearnMobilePanels();
                });
            }

            document.addEventListener('click', event => {
                if (window.innerWidth <= 768 && learnMobileOpenPanel && !event.target.closest('#learn-mobile-tools')) {
                    closeLearnMobilePanels();
                }
            });

            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && learnMobileOpenPanel) closeLearnMobilePanels();
            });

            renderLearnCourseSidebar();
            syncLearnStudyToolsContext();
        }

        function logLearnNoteToGoogleSheets(noteText, courseId, index) {
            if (!circleUserId || !courseId) return;
            const course = getLearnCourse(courseId);
            void logToGoogleSheets({
                type: 'learn_note',
                userId: circleUserId,
                name: userName,
                courseId,
                courseName: course.name,
                lectureNumber: Number(index) + 1,
                noteText: String(noteText || ''),
                timestamp: new Date().toISOString()
            });
        }

        function getLearnCourse(courseId) {
            const base = LEARN_COURSES[courseId] || LEARN_COURSES.businessCommunication;
            const playlistId = (base.playlists && base.playlists[learnContentLanguage]) || base.playlistId;
            return Object.assign({}, base, { playlistId });
        }

        function getLearnSavedIndex(courseId) {
            const saved = learnProgress[courseId];
            return saved && Number.isInteger(saved.index) ? saved.index : 0;
        }

        function safeLearnPlaylistIndex() {
            try {
                const index = learnPlayer.getPlaylistIndex();
                return Number.isInteger(index) && index >= 0 ? index : learnActiveIndex;
            } catch (_) {
                return learnActiveIndex;
            }
        }

        function safeLearnVideoId() {
            try {
                return learnPlayer.getVideoData().video_id || null;
            } catch (_) {
                return null;
            }
        }

        function safeLearnPlaylist() {
            try {
                const list = learnPlayer.getPlaylist();
                return Array.isArray(list) ? list : [];
            } catch (_) {
                return [];
            }
        }

        function restartLearnPlaylistRefreshTimer() {
            if (learnPlaylistRefreshTimer) {
                clearInterval(learnPlaylistRefreshTimer);
                learnPlaylistRefreshTimer = null;
            }
            if (!learnPlayer || !learnPlayerReady) return;

            /* YouTube exposes the current playlist through getPlaylist(). Refresh
             * periodically so totals and progress labels follow playlist changes
             * made after Circle was opened, without requiring a page reload. */
            learnPlaylistRefreshTimer = setInterval(() => {
                if (!learnPlayer || !learnPlayerReady) return;
                refreshLearnPlaylist(0);
            }, 15000);
        }

        function stopLearnPlaylistRefreshTimer() {
            if (learnPlaylistRefreshTimer) {
                clearInterval(learnPlaylistRefreshTimer);
                learnPlaylistRefreshTimer = null;
            }
        }

        function persistLearnProgress() {
            if (!learnPlayer || !learnPlayerReady) {
                try {
                    localStorage.setItem('circle_v2_learn_active_course', learnActiveCourseId);
                    localStorage.setItem('circle_v2_learn_progress_v2', JSON.stringify(learnProgress));
                } catch (_) {}
                return;
            }

            const index = safeLearnPlaylistIndex();
            const videoId = safeLearnVideoId();
            learnActiveIndex = index;

            learnProgress[learnActiveCourseId] = {
                index,
                videoId,
                updatedAt: Date.now()
            };

            try {
                localStorage.setItem('circle_v2_learn_active_course', learnActiveCourseId);
                localStorage.setItem('circle_v2_learn_progress_v2', JSON.stringify(learnProgress));
            } catch (error) {
                console.warn('Learn progress could not be saved:', error);
            }
        }

        function loadLearnCourse(courseId, autoPlay) {
            flushLearnNotesSave();
            const nextCourseId = LEARN_COURSES[courseId] ? courseId : 'businessCommunication';
            if (!learnPlayerReady) {
                learnActiveCourseId = nextCourseId;
                try { localStorage.setItem('circle_v2_learn_active_course', learnActiveCourseId); } catch (_) {}
                return;
            }

            const courseChanged = nextCourseId !== learnActiveCourseId;
            if (!courseChanged) {
                refreshLearnPlaylist(0);
                renderLearnCourseMenu();
                updateLearnCourseUI();
                return;
            }

            /* Save the CURRENT course before changing the active course. This
             * keeps a separate lecture/video position for every course. */
            persistLearnProgress();

            learnActiveCourseId = nextCourseId;
            const savedIndex = Math.max(0, getLearnSavedIndex(learnActiveCourseId));
            learnActiveIndex = savedIndex;
            learnRestoringSavedIndex = savedIndex > 0 ? savedIndex : null;
            learnFocusSavedThumbnailPending = true;
            learnLastSkipKey = null;
            learnPlaylistIds = [];

            try {
                localStorage.setItem('circle_v2_learn_active_course', learnActiveCourseId);
            } catch (_) {}

            renderLearnThumbnails();
            renderLearnCourseMenu();
            updateLearnCourseUI();

            /* Do not reuse the old YouTube playlist player. Recreate the player
             * with the NEW playlist URL so a course change can never continue
             * the previous course's playlist state. */
            stopLearnPlaylistRefreshTimer();
            try {
                if (learnPlayer && typeof learnPlayer.destroy === 'function') {
                    learnPlayer.destroy();
                }
            } catch (error) {
                console.warn('Unable to destroy previous Learn player cleanly:', error);
            }

            learnPlayer = null;
            learnPlayerReady = false;

            const loading = document.getElementById('learn-loading');
            if (loading) loading.style.display = 'flex';

            if (window.YT && window.YT.Player) {
                initializeLearnPlayer();
            } else {
                ensureLearnPlayerAPI();
            }
            logLearnProgressToGoogleSheets('course_switched');
        }

        function saveLearnIndexOnly() {
            learnProgress[learnActiveCourseId] = {
                index: learnActiveIndex,
                videoId: learnPlaylistIds[learnActiveIndex] || null,
                updatedAt: Date.now()
            };
            try {
                localStorage.setItem('circle_v2_learn_active_course', learnActiveCourseId);
                localStorage.setItem('circle_v2_learn_progress_v2', JSON.stringify(learnProgress));
            } catch (_) {}
        }

        function refreshLearnPlaylist(attempt) {
            if (!learnPlayer || !learnPlayerReady) return;

            const ids = safeLearnPlaylist();
            if (ids.length) {
                learnPlaylistIds = ids;
                if (Number.isInteger(learnRestoringSavedIndex)) {
                    learnActiveIndex = Math.max(0, Math.min(learnRestoringSavedIndex, ids.length - 1));
                } else {
                    learnActiveIndex = Math.max(0, Math.min(safeLearnPlaylistIndex(), ids.length - 1));
                }
                preloadLearnPlaylistThumbnails(ids, learnActiveIndex);
                learnCourseStats[learnActiveCourseId] = { total: ids.length, updatedAt: Date.now() };
                saveLearnAuxState();
                renderLearnThumbnails();
                updateLearnCourseUI();
                syncLearnPlaylistHeight();
                return;
            }

            if (attempt < 8) {
                setTimeout(() => refreshLearnPlaylist(attempt + 1), 350);
            }
        }

        function syncLearnPlaylistHeight() {
            const stage = document.querySelector('.learn-video-stage');
            const playlist = document.querySelector('.learn-playlist');
            const sidebar = document.querySelector('.learn-left-column');
            const shell = document.querySelector('.learn-shell');
            if (!stage || !playlist) return;

            if (window.innerWidth <= 768) {
                playlist.style.removeProperty('height');
                playlist.style.removeProperty('max-height');
                playlist.style.removeProperty('min-height');
                if (sidebar) {
                    sidebar.style.removeProperty('height');
                    sidebar.style.removeProperty('max-height');
                    sidebar.style.removeProperty('min-height');
                }
                if (shell) shell.style.removeProperty('--learn-fixed-panel-height');
                return;
            }

            const height = Math.round(stage.getBoundingClientRect().height);
            if (height <= 0) return;
            const fixed = `${height}px`;

            if (shell) shell.style.setProperty('--learn-fixed-panel-height', fixed);
            playlist.style.height = fixed;
            playlist.style.maxHeight = fixed;
            playlist.style.minHeight = '0px';

            if (sidebar && window.innerWidth >= 1100) {
                sidebar.style.height = fixed;
                sidebar.style.maxHeight = fixed;
                sidebar.style.minHeight = '0px';
                applyLearnLeftLayout(learnLeftLayout, false);
            }
        }

        function installLearnPlaylistHeightSync() {
            syncLearnPlaylistHeight();

            const stage = document.querySelector('.learn-video-stage');
            if (stage && 'ResizeObserver' in window && !stage.__circleLearnResizeObserver) {
                const observer = new ResizeObserver(() => syncLearnPlaylistHeight());
                observer.observe(stage);
                stage.__circleLearnResizeObserver = observer;
            }

            window.addEventListener('resize', syncLearnPlaylistHeight);
        }

        function focusLearnThumbnail(index, attempts = 0) {
            const container = document.getElementById('learn-thumbnails');
            if (!container || !learnPlaylistIds.length) return;

            const targetIndex = Math.max(0, Math.min(Number(index) || 0, learnPlaylistIds.length - 1));
            const target = container.querySelector('.learn-thumb[data-learn-index="' + targetIndex + '"]');
            if (!target) {
                if (attempts < 8) {
                    setTimeout(() => focusLearnThumbnail(targetIndex, attempts + 1), 120);
                }
                return;
            }

            const containerRect = container.getBoundingClientRect();
            const targetRect = target.getBoundingClientRect();

            if (container.clientHeight <= 0 || targetRect.height <= 0) {
                if (attempts < 8) {
                    setTimeout(() => focusLearnThumbnail(targetIndex, attempts + 1), 120);
                }
                return;
            }

            const targetTop = targetRect.top - containerRect.top + container.scrollTop;
            const centeredTop = targetTop - Math.max(0, (container.clientHeight - targetRect.height) / 2);
            const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);

            container.scrollTop = Math.max(0, Math.min(centeredTop, maxScrollTop));
        }

        function renderLearnThumbnails() {
            const container = document.getElementById('learn-thumbnails');
            if (!container) return;

            if (!learnPlaylistIds.length) {
                // Reserve the same 16:9 thumbnail dimensions while the playlist/API loads.
                container.innerHTML = Array.from({ length: 6 }, (_, index) =>
                    `<div class="learn-thumb learn-thumb-skeleton-only" aria-hidden="true" data-skeleton-index="${index}"></div>`
                ).join('');
                return;
            }

            const savedIndex = getLearnSavedIndex(learnActiveCourseId);
            container.innerHTML = learnPlaylistIds.map((videoId, index) => {
                const active = index === learnActiveIndex;
                const completed = index < savedIndex;
                return `
                    <button class="learn-thumb ${active ? 'active' : ''} ${completed ? 'completed' : ''}"
                            type="button"
                            data-learn-index="${index}"
                            aria-label="Lecture ${String(index + 1).padStart(2, '0')}">
                        <img loading="lazy" decoding="async" fetchpriority="low" src="https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg" alt="">
                    </button>
                `;
            }).join('');

            container.querySelectorAll('.learn-thumb').forEach(button => {
                const image = button.querySelector('img');
                button.addEventListener('click', () => openLearnLesson(Number(button.dataset.learnIndex)));
                if (!image) return;

                const revealFullyLoadedImage = () => {
                    if (!image.isConnected || !image.complete || image.naturalWidth < 1) return;
                    const reveal = () => {
                        if (!image.isConnected || image.naturalWidth < 1) return;
                        image.classList.add('image-loaded');
                        button.classList.add('thumbnail-loaded');
                    };
                    if (typeof image.decode === 'function') {
                        image.decode().then(reveal).catch(() => {
                            // Do not expose a thumbnail whose decode did not complete.
                            button.classList.remove('thumbnail-loaded');
                            image.classList.remove('image-loaded');
                        });
                    } else {
                        reveal();
                    }
                };

                image.addEventListener('load', revealFullyLoadedImage, { once: true });
                image.addEventListener('error', () => {
                    // Keep the grey skeleton visible if the thumbnail is broken or incomplete.
                    button.classList.remove('thumbnail-loaded');
                    image.classList.remove('image-loaded');
                }, { once: true });
                if (image.complete && image.naturalWidth > 0) revealFullyLoadedImage();
            });

            if (learnFocusSavedThumbnailPending) {
                learnFocusSavedThumbnailPending = false;
                requestAnimationFrame(() => {
                    requestAnimationFrame(() => focusLearnThumbnail(learnActiveIndex));
                });
            }
        }

        function openLearnLesson(index) {
            if (!learnPlayerReady) return;
            flushLearnNotesSave();
            const max = learnPlaylistIds.length ? learnPlaylistIds.length - 1 : 0;
            learnActiveIndex = Math.max(0, Math.min(index, max));
            learnRestoringSavedIndex = null;
            learnFocusSavedThumbnailPending = false;
            learnLastSkipKey = null;
            preloadLearnPlaylistThumbnails(learnPlaylistIds, learnActiveIndex);

            const course = getLearnCourse(learnActiveCourseId);
            try {
                if (course.type === 'playlist') {
                    learnPlayer.playVideoAt(learnActiveIndex);
                    setTimeout(() => enforceLearnIntroSkip(), 350);
                } else {
                    learnPlayer.loadVideoById({
                        videoId: course.videoId,
                        startSeconds: LEARN_INTRO_SKIP_SECONDS
                    });
                }
            } catch (error) {
                console.warn('Unable to open lesson:', error);
            }

            saveLearnIndexOnly();
            logLearnProgressToGoogleSheets('lesson_opened');
            updateLearnCourseUI();
            renderLearnThumbnails();
            updateLearnNotesContext();
        }

        function enforceLearnIntroSkip(attempt = 0) {
            if (!learnPlayer || !learnPlayerReady || attempt > 6) return;
            try {
                const duration = learnPlayer.getDuration();
                const now = learnPlayer.getCurrentTime();
                if (duration > LEARN_INTRO_SKIP_SECONDS + 0.75 && now < LEARN_INTRO_SKIP_SECONDS - 0.25) {
                    learnPlayer.seekTo(LEARN_INTRO_SKIP_SECONDS, true);
                    return;
                }
                if (duration <= 0 || now < LEARN_INTRO_SKIP_SECONDS - 0.25) {
                    setTimeout(() => enforceLearnIntroSkip(attempt + 1), 250);
                }
            } catch (_) {
                setTimeout(() => enforceLearnIntroSkip(attempt + 1), 250);
            }
        }

        function handleLearnPlayerStateChange(event) {
            if (!learnPlayerReady) return;

            if (Number.isInteger(learnRestoringSavedIndex)) {
                let currentRestoreIndex = null;
                try {
                    currentRestoreIndex = safeLearnPlaylistIndex();
                } catch (_) {}

                if (currentRestoreIndex === learnRestoringSavedIndex) {
                    learnActiveIndex = learnRestoringSavedIndex;
                    learnRestoringSavedIndex = null;
                } else {
                    learnActiveIndex = learnRestoringSavedIndex;
                    renderLearnThumbnails();
                    updateLearnCourseUI();
                    return;
                }
            }

            if (event.data === YT.PlayerState.PLAYING) {
                learnActiveIndex = safeLearnPlaylistIndex();
                updateLearnCourseUI();
                renderLearnThumbnails();
                updateLearnNotesContext();

                const videoId = safeLearnVideoId();
                const key = learnActiveCourseId + '::' + videoId;
                if (videoId && learnLastSkipKey !== key) {
                    learnLastSkipKey = key;
                    try {
                        const currentTime = learnPlayer.getCurrentTime();
                        if (currentTime < LEARN_INTRO_SKIP_SECONDS - 0.25) {
                            learnPlayer.seekTo(LEARN_INTRO_SKIP_SECONDS, true);
                        }
                    } catch (_) {}
                    setTimeout(() => enforceLearnIntroSkip(), 150);
                }

                saveLearnIndexOnly();
                logLearnProgressToGoogleSheets('playing');
            }

            if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.BUFFERING) {
                learnActiveIndex = safeLearnPlaylistIndex();
                saveLearnIndexOnly();
                logLearnProgressToGoogleSheets(event.data === YT.PlayerState.PAUSED ? 'paused' : 'buffering');
            }

            if (event.data === YT.PlayerState.ENDED) {
                learnActiveIndex = safeLearnPlaylistIndex();
                learnProgress[learnActiveCourseId] = {
                    index: learnActiveIndex,
                    videoId: safeLearnVideoId(),
                    updatedAt: Date.now()
                };
                try {
                    localStorage.setItem('circle_v2_learn_progress_v2', JSON.stringify(learnProgress));
                } catch (_) {}
                logLearnProgressToGoogleSheets('ended');

                if (learnActiveIndex < learnPlaylistIds.length - 1) {
                    const nextIndex = learnActiveIndex + 1;
                    learnActiveIndex = nextIndex;
                    saveLearnIndexOnly();
                    setTimeout(() => {
                        try { learnPlayer.nextVideo(); } catch (_) { openLearnLesson(nextIndex); }
                    }, 150);
                }
            }
        }

        function updateLearnCourseUI() {
            document.getElementById('learn-lecture-label').textContent = 'Lecture ' + String(learnActiveIndex + 1).padStart(2, '0');

            document.getElementById('learn-prev-btn').disabled = learnActiveIndex <= 0;
            const maxIndex = Math.max(0, learnPlaylistIds.length - 1);
            document.getElementById('learn-next-btn').disabled = learnPlaylistIds.length > 0 && learnActiveIndex >= maxIndex;
            updateLearnRightPanelHeader();
            renderLearnCourseSidebar();
            syncLearnStudyToolsContext();
        }

        function escapeHtml(value) {
            return String(value ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/\"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        function renderLearnCourseMenu() {
            const menu = document.getElementById('learn-course-menu');
            if (!menu) return;
            menu.innerHTML = Object.entries(LEARN_COURSES).map(([id, course]) => `
                <button type="button" class="learn-course-option ${id === learnActiveCourseId ? 'active' : ''}" data-course-id="${id}">
                    ${escapeHtml(course.name)}
                </button>
            `).join('');

            menu.querySelectorAll('.learn-course-option').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.stopPropagation();
                    const targetCourseId = button.dataset.courseId;
                    closeLearnCourseMenu();
                    /* Do not update learnActiveCourseId here. loadLearnCourse()
                     * must compare the requested course against the current one
                     * so it can actually switch playlists. */
                    loadLearnCourse(targetCourseId, false);
                });
            });
        }

        function positionLearnCourseMenu() {
            const menu = document.getElementById('learn-course-menu');
            const button = document.getElementById('learn-course-btn');
            if (!menu || !button || !menu.classList.contains('open')) return;

            const rect = button.getBoundingClientRect();
            const menuWidth = Math.min(320, Math.max(220, window.innerWidth - 28));
            const gap = 8;
            const viewportPadding = 14;

            menu.style.position = 'fixed';
            menu.style.width = menuWidth + 'px';
            menu.style.maxHeight = Math.min(320, Math.max(180, window.innerHeight * 0.5)) + 'px';

            let left = rect.left;
            if (left + menuWidth > window.innerWidth - viewportPadding) {
                left = window.innerWidth - menuWidth - viewportPadding;
            }
            left = Math.max(viewportPadding, left);

            let top = rect.bottom + gap;
            const menuHeight = menu.getBoundingClientRect().height;
            if (top + menuHeight > window.innerHeight - viewportPadding) {
                const above = rect.top - gap - menuHeight;
                top = above >= viewportPadding ? above : Math.max(viewportPadding, window.innerHeight - menuHeight - viewportPadding);
            }

            menu.style.left = left + 'px';
            menu.style.top = top + 'px';
            menu.style.bottom = 'auto';
        }

        function openLearnCourseMenu() {
            renderLearnCourseMenu();
            const menu = document.getElementById('learn-course-menu');
            const button = document.getElementById('learn-course-btn');
            if (!menu || !button) return;

            /* Portal the menu to <body> so no Learn container, iframe, or
             * overflow clipping can prevent the course options from opening. */
            if (menu.parentElement !== document.body) {
                document.body.appendChild(menu);
            }

            menu.classList.add('open');
            button.setAttribute('aria-expanded', 'true');
            requestAnimationFrame(() => {
                positionLearnCourseMenu();
                requestAnimationFrame(positionLearnCourseMenu);
            });
        }

        function closeLearnCourseMenu() {
            const menu = document.getElementById('learn-course-menu');
            if (!menu) return;
            menu.classList.remove('open');
            const button = document.getElementById('learn-course-btn');
            if (button) button.setAttribute('aria-expanded', 'false');
        }

        function toggleLearnCourseMenu() {
            const menu = document.getElementById('learn-course-menu');
            if (!menu) return;
            if (menu.classList.contains('open')) closeLearnCourseMenu();
            else openLearnCourseMenu();
        }

        /*******************************************************
         * 11. INTENT MATCHING ENGINE (No Backend/API)
         * Normalizes common Hinglish, shorthand, spelling variants and
         * word-order differences before searching the complete knowledge base.
         *******************************************************/
        function normalizeIntentText(value) {
            let text = String(value || '')
                .normalize('NFKD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[’‘`]/g, "'")
                .replace(/&/g, ' and ')
                .replace(/[^\p{L}\p{N}\s']/gu, ' ')
                .replace(/'/g, '')
                .replace(/\s+/g, ' ')
                .trim();

            text = text
                // Semester shorthand and ordinal forms.
                .replace(/\b(?:second|2nd)\s*(?:sem|semester)\b/g, 'semester 2')
                .replace(/\b(?:first|1st)\s*(?:sem|semester)\b/g, 'semester 1')
                .replace(/\b(?:third|3rd)\s*(?:sem|semester)\b/g, 'semester 3')
                .replace(/\b(?:fourth|4th)\s*(?:sem|semester)\b/g, 'semester 4')
                .replace(/\bsem(?:ester)?\s*(?:2nd|two|2)\b/g, 'semester 2')
                .replace(/\bsem(?:ester)?\s*(?:1st|one|1)\b/g, 'semester 1')
                .replace(/\bsem(?:ester)?\s*(?:3rd|three|3)\b/g, 'semester 3')
                .replace(/\bsem(?:ester)?\s*(?:4th|four|4)\b/g, 'semester 4')
                .replace(/\bsemester\s+(?:two|second)\b/g, 'semester 2')
                .replace(/\bsemester\s+(?:one|first)\b/g, 'semester 1')
                .replace(/\bsem2\b/g, 'semester 2')
                .replace(/\bsem1\b/g, 'semester 1')
                // Mid/end-semester language is used interchangeably with term language.
                .replace(/\bmid[\s-]*term\b|\bmidterm\b|\bmid[\s-]*sem(?:ester)?\b/g, 'mid term')
                .replace(/\bend[\s-]*term\b|\bendterm\b|\bend[\s-]*sem(?:ester)?\b/g, 'end term')
                .replace(/\bquiz\s+(?:one|1st)\b/g, 'quiz 1')
                .replace(/\bquiz\s+(?:two|2nd)\b/g, 'quiz 2')
                .replace(/\bquiz\s+(?:three|3rd)\b/g, 'quiz 3')
                .replace(/\bquiz\s+(?:four|4th)\b/g, 'quiz 4');

            // Common Hindi/Hinglish question words and connective particles.
            text = text
                .replace(/\b(?:kab|kb)\b/g, 'when')
                .replace(/\b(?:kya|kyaa)\b/g, 'what')
                .replace(/\b(?:kaise|kaisey)\b/g, 'how')
                .replace(/\b(?:kahan|kaha|kidhar)\b/g, 'where')
                .replace(/\b(?:kitna|kitni|kitne)\b/g, 'how much')
                .replace(/\b(?:kyun)\b/g, 'why')
                .replace(/\b(?:hai|h)\b/g, 'is')
                .replace(/\b(?:hain|hein|he)\b/g, 'are')
                .replace(/\b(?:ka|ki|ke)\b/g, ' ')
                .replace(/\b(?:mein|me)\b/g, 'in')
                .replace(/\b(?:par)\b/g, 'on')
                .replace(/\b(?:batao|btao|batana|bataye|bataiye)\b/g, 'show')
                .replace(/\b(?:chahiye|chahie)\b/g, 'need')
                .replace(/\b(?:mujhe|muje|mujhko)\b/g, 'i')
                .replace(/\b(?:mera|meri|mere)\b/g, 'my')
                .replace(/\b(?:aur)\b/g, 'and')
                .replace(/\bmiss(?:ed)?\s+ho\s+gaya\b/g, 'missed')
                .replace(/\bmiss(?:ed)?\s+ho\s+gayi\b/g, 'missed')
                .replace(/\b(?:kaun|koun)\b/g, 'who')
                .replace(/\b(?:kyu|kyun)\b/g, 'why')
                .replace(/\b(?:zaruri|zaroori|jaruri|jaroori|compulsory)\b/g, 'mandatory')
                .replace(/\b(?:karna|krna|kare|karo)\b/g, ' ')
                .replace(/\b(?:padega|padta|padti)\b/g, 'need')
                .replace(/\b(?:passing|passed)\b/g, 'pass')
                .replace(/\b(?:2nd|second)\b/g, '2')
                .replace(/\bbm\b/g, 'business mathematics')
                .replace(/\bbc\b/g, 'business communication')
                .replace(/\bcab\b/g, 'computer applications for business')
                .replace(/\bmsm\b/g, 'marketing and sales management')
                .replace(/\beb\b/g, 'entrepreneurship basics')
                .replace(/\bmaths?\b/g, 'mathematics');

            // Frequent spelling and typing variants found in student queries.
            text = text
                .replace(/\b(?:syallabus|sylabus|syllbus|sillabus|syallbus)\b/g, 'syllabus')
                .replace(/\b(?:exm|xam|exaam)\b/g, 'exam')
                .replace(/\b(?:assessmnt|assesment|assessement)\b/g, 'assessment')
                .replace(/\b(?:faculity|facalty)\b/g, 'faculty')
                .replace(/\b(?:managemntor|managementer)\b/g, 'managementor')
                .replace(/\b(?:recodings|recordngs)\b/g, 'recordings')
                .replace(/\b(?:vedio|vidoe|vdo)\b/g, 'video')
                .replace(/\b(?:plz|pls)\b/g, 'please')
                .replace(/\s+/g, ' ')
                .trim();
            return text;
        }

        const INTENT_MATCH_STOP_WORDS = new Set([
            'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
            'what', 'when', 'where', 'who', 'why', 'how', 'do', 'does', 'did',
            'can', 'could', 'would', 'should', 'will', 'please', 'tell', 'show',
            'me', 'my', 'your', 'you', 'i', 'we', 'they', 'it', 'this', 'that',
            'of', 'for', 'to', 'and', 'or', 'in', 'on', 'at', 'from', 'about',
            'with', 'as', 'have', 'has', 'had', 'there', 'any', 'all'
        ]);

        function normalizeIntentToken(token) {
            const aliases = {
                quizzes: 'quiz', notes: 'note', videos: 'video', lectures: 'lecture',
                classes: 'class', sessions: 'session', resources: 'resource', fees: 'fee',
                marks: 'mark', recordings: 'recording', examinations: 'examination',
                assessments: 'assessment', requirements: 'requirement', dates: 'date',
                pages: 'page', questions: 'question', topics: 'topic', modules: 'module',
                results: 'result', semesters: 'semester'
            };
            return aliases[token] || token;
        }

        function getIntentTokens(value) {
            return normalizeIntentText(value)
                .split(/\s+/)
                .filter(token => token && !INTENT_MATCH_STOP_WORDS.has(token))
                .map(normalizeIntentToken);
        }

        function scoreIntentKeyword(normalizedQuery, queryTokens, rawKeyword) {
            const normalizedKeyword = normalizeIntentText(rawKeyword);
            if (!normalizedKeyword) return 0;

            // Direct phrase matching remains the most reliable signal.
            if ((' ' + normalizedQuery + ' ').includes(' ' + normalizedKeyword + ' ')) {
                return normalizedKeyword.length + 18;
            }

            // Also accept a keyword when all its meaningful terms are present but
            // the student has arranged them in a different order.
            const keywordTokens = getIntentTokens(normalizedKeyword);
            if (keywordTokens.length >= 2 && keywordTokens.every(token => queryTokens.includes(token))) {
                return 18 + keywordTokens.length * 7 + Math.min(normalizedKeyword.length, 24) / 8;
            }

            return 0;
        }

        function getCourseSpecificIntent(normalizedQuery) {
            const facultyCue = /\b(?:faculty|teacher|teach|teaches|teaching|taught|instructor|professor|who teaches|padhata|padhati|padhate)\b/.test(normalizedQuery);
            const recordingCue = /\b(?:recorded|recording|recordings|lecture|lectures|playlist|missed)\b/.test(normalizedQuery);
            if (!facultyCue && !recordingCue) return null;

            const courses = [
                { code: 'bc', pattern: /\b(?:business communication|bba111)\b/ },
                { code: 'bm', pattern: /\b(?:business mathematics|mathematics|bba112)\b/ },
                { code: 'cab', pattern: /\b(?:computer applications?|bba113)\b/ },
                { code: 'msm', pattern: /\b(?:marketing|sales management|bba114)\b/ },
                { code: 'eb', pattern: /\b(?:entrepreneurship|bba115)\b/ }
            ];
            const course = courses.find(item => item.pattern.test(normalizedQuery));
            let intentId = null;

            if (facultyCue) {
                intentId = course ? 'faculty_' + course.code : 'faculty_general';
            } else if (recordingCue) {
                intentId = course ? 'recordings_' + course.code : 'recordings_general';
            }

            const intent = knowledgeBase.find(item => item.id === intentId);
            return intent ? {
                markdown: intent.markdown,
                sources: intent.sources || [],
                intentId: intent.id,
                severity: 'none',
                isConversational: false
            } : null;
        }

        function getAcademicPredictorRedirectIntent(normalizedQuery) {
            const query = String(normalizedQuery || '').trim();
            if (!query) return null;

            // Only route a student to the predictor when they have shared at least
            // one numeric score and are asking about passing, failing, progression,
            // eligibility or clearing the year. General policy questions continue
            // to use the existing Passing Criteria knowledge-base answer.
            const hasNumericScore = /\b\d{1,3}(?:\.\d+)?\b/.test(query);
            const asksForOutcome = /\b(?:pass|fail|clear|qualif(?:y|ies|ied)|eligible|eligibility|progress(?:ion)?|promot(?:e|ed|ion)|second year|next year|advance|make it|safe)\b/.test(query);
            const scoreContext = /\b(?:mark|score|scored|got|obtained|mid term|end term|mid semester|end semester|exam|examination|out of)\b/.test(query);

            const asksInHinglish = /\b(?:pass|clear)\s+ho(?:ga|gi|jaunga|jaungi|jaoge|jaogi|paunga|paungi|sakta|sakti)?\b/.test(query);
            if (!hasNumericScore || !asksForOutcome || (!scoreContext && !asksInHinglish && !/\b(?:will i pass|can i pass|am i passing|can i clear|will i clear)\b/.test(query))) {
                return null;
            }

            return {
                markdown: `You’ve shared your marks and want to know whether you’re on track. Rather than guess from a chat message, please use the **Academic Predictor** below.

Enter your Semester 1 Mid-Term and End-Term scores to see your predictive percentile range, your projected first-year score if you maintain the same performance in Semester 2, and the marks you would need to reach the 500/1,000 aggregate target.

This is an estimate, not a final pass/fail decision. The programme’s progression policy also recognises the Annual NPE route, so please consider the full progression criteria.`,
                sources: [],
                intentId: 'academic_predictor_redirect',
                severity: 'none',
                isConversational: false
            };
        }

        function getDirectAcademicIntent(normalizedQuery) {
            const permittedItemsCue = /\b(?:carry|bring|take|allowed|permitted|water bottle|pen and pencil|pen|pencil)\b/.test(normalizedQuery);
            const examContextCue = /\b(?:exam|examination|end term|mid term|test|assessment)\b/.test(normalizedQuery);
            if (permittedItemsCue && examContextCue) {
                const allowedIntent = knowledgeBase.find(item => item.id === 'end_term_exam_allowed_items');
                if (allowedIntent) return {
                    markdown: allowedIntent.markdown,
                    sources: allowedIntent.sources || [],
                    intentId: allowedIntent.id,
                    severity: 'none',
                    isConversational: false
                };
            }

            const msqContext = /\b(?:msq|msqs|multiple select|multiple selection)\b/.test(normalizedQuery);
            const msqMarkingCue = /\b(?:mark|marks|marked|marking|scoring|score|partial|incorrect|wrong|correct|selected|selection|evaluation)\b/.test(normalizedQuery);
            if (msqContext && msqMarkingCue) {
                const markingIntent = knowledgeBase.find(item => item.id === 'msq_marking_scheme');
                if (markingIntent) return {
                    markdown: markingIntent.markdown,
                    sources: markingIntent.sources || [],
                    intentId: markingIntent.id,
                    severity: 'none',
                    isConversational: false
                };
            }

            const patternCue = /\b(?:mcq|mcqs|multiple choice|question pattern|exam pattern|question type|exam difficulty|paper difficulty)\b/.test(normalizedQuery);
            if (patternCue) {
                const patternIntent = knowledgeBase.find(item => item.id === 'question_pattern');
                if (patternIntent) return {
                    markdown: patternIntent.markdown,
                    sources: patternIntent.sources || [],
                    intentId: patternIntent.id,
                    severity: 'none',
                    isConversational: false
                };
            }
            return null;
        }

        function getSemester2DateIntent(normalizedQuery) {
            if (!/\bsemester 2\b/.test(normalizedQuery)) return null;
            const asksForTiming = /\b(?:when|dates?|schedule|calendar|day|scheduled|start|begin|commence|end|finish|result|time)\b/.test(normalizedQuery);
            if (!asksForTiming) return null;
            const has = pattern => pattern.test(normalizedQuery);
            let intentId = null;

            if (has(/\bmid term\b/)) {
                intentId = 'semester2_midterm_date';
            } else if (has(/\bend term\b/)) {
                intentId = 'semester2_endterm_date';
            } else if (has(/\bquiz 1\b/)) {
                intentId = 'semester2_quiz1_date';
            } else if (has(/\bquiz 2\b/)) {
                intentId = 'semester2_quiz2_date';
            } else if (has(/\b(?:result|declaration)\b/)) {
                intentId = 'semester2_results_date';
            } else if (has(/\b(?:master class|live session|content release|course content)\b/)) {
                intentId = 'semester2_masterclass_content_dates';
            } else if (has(/\b(?:begin|start|commence|starting)\b/)) {
                intentId = 'semester2_start_date';
            } else if (has(/\b(?:end|finish|conclude|last day)\b/)) {
                intentId = 'semester2_end_date';
            } else if (has(/\b(?:all|full|complete|important|key)\b/) && has(/\b(?:dates?|schedule|calendar)\b/)) {
                intentId = 'semester2_all_dates';
            }

            if (!intentId) return null;
            const intent = knowledgeBase.find(item => item.id === intentId);
            return intent ? {
                markdown: intent.markdown,
                sources: intent.sources || [],
                intentId: intent.id,
                severity: 'none',
                isConversational: false
            } : null;
        }

        function matchIntent(query) {
            ensureAskDataLoaded();

            const normalizedQuery = normalizeIntentText(query);
            const queryTokens = getIntentTokens(normalizedQuery);

            // Keep the natural chat layer first so short social messages are not
            // treated as knowledge-base searches.
            const naturalResponse = getNaturalConversationResponse(query);
            if (naturalResponse) return naturalResponse;

            // Students who share marks and ask whether they will pass should use
            // the Academic Predictor, which accounts for both examinations and the
            // Semester 2 same-performance projection.
            const predictorRedirect = getAcademicPredictorRedirectIntent(normalizedQuery);
            if (predictorRedirect) return predictorRedirect;

            // Resolve clear Semester 2 date questions before broad syllabus intents.
            const semesterDateResponse = getSemester2DateIntent(normalizedQuery);
            if (semesterDateResponse) return semesterDateResponse;

            // Resolve common course/faculty and missed-recording questions directly.
            const courseResponse = getCourseSpecificIntent(normalizedQuery);
            if (courseResponse) return courseResponse;

            const directAcademicResponse = getDirectAcademicIntent(normalizedQuery);
            if (directAcademicResponse) return directAcademicResponse;

            // An affirmative reply to the Semester 2 date-table follow-up opens the summary.
            const affirmative = normalizedQuery.trim();
            const lastAssistantQuestion = normalizeIntentText(naturalConversationContext.lastAssistantQuestionText || '');
            const acceptedAffirmatives = /^(?:yes|yeah|yep|yup|sure|absolutely|definitely|of course|yes please|yeah please|haan|han|haanji|bilkul|theek hai|thik hai|ji haan|ha ji)(?:[.! ]|$)/;
            if (acceptedAffirmatives.test(affirmative) &&
                /important semester 2 dates|semester 2 dates in one table/.test(lastAssistantQuestion)) {
                const dateSummary = knowledgeBase.find(intent => intent.id === 'semester2_all_dates');
                if (dateSummary) return {
                    markdown: dateSummary.markdown,
                    sources: dateSummary.sources || [],
                    intentId: dateSummary.id,
                    severity: 'none',
                    isConversational: false
                };
            }

            const matchedIntents = [];
            const conversationalIntentIds = new Set(['casual_conversation', 'casual_intent', 'thanks_intent', 'goodbye_intent']);
            const hasTimingLanguage = /\b(?:when|date|dates|schedule|calendar|day|scheduled|time|kab)\b/.test(normalizedQuery);
            const hasPracticeContext = /\b(?:practice|practise|handbook|question bank|worksheet|workbook|practice set)\b/.test(normalizedQuery);
            const hasMsqContext = /\b(?:msq|multiple select|multiple selection|partial mark|marking scheme|wrong option|correct option)\b/.test(normalizedQuery);

            knowledgeBase.forEach(intent => {
                if (conversationalIntentIds.has(intent.id)) return;

                // Date intents are not applicable to syllabus-only questions.
                if (/^semester2_.*(?:date|dates)$/.test(intent.id) && !hasTimingLanguage) return;
                if (intent.id === 'semester2_all_dates' && !hasTimingLanguage) return;
                if (intent.id === 'practice_handbooks' && !hasPracticeContext) return;
                if (intent.id === 'msq_marking_scheme' && !hasMsqContext) return;

                let score = 0;
                let severity = 'none';

                if (intent.id === 'student_wellbeing') {
                    let severeScore = 0;
                    let generalScore = 0;
                    (intent.keywords_severe || []).forEach(keyword => {
                        const matched = scoreIntentKeyword(normalizedQuery, queryTokens, keyword);
                        severeScore = Math.max(severeScore, matched);
                    });
                    (intent.keywords_general || []).forEach(keyword => {
                        const matched = scoreIntentKeyword(normalizedQuery, queryTokens, keyword);
                        generalScore = Math.max(generalScore, matched);
                    });
                    if (severeScore > 0 || generalScore > 0) {
                        severity = severeScore > 0 ? 'severe' : 'general';
                        score = Math.max(severeScore, generalScore) + (severity === 'severe' ? 10000 : 5000);
                    }
                } else {
                    (Array.isArray(intent.keywords) ? intent.keywords : []).forEach(keyword => {
                        const matched = scoreIntentKeyword(normalizedQuery, queryTokens, keyword);
                        score += matched;
                    });
                }

                if (score > 0) {
                    if (intent.id === 'msq_marking_scheme') score += 1000;
                    if (intent.id === 'practice_handbooks') score += 2000;
                    if (intent.id === 'semester2_practice_quizzes') score += 3200;
                    if (intent.id === 'semester2_all_dates') score += 3200;
                    if (intent.id.startsWith('semester2_')) score += 1200;
                    if (intent.id === 'harvard_manage_mentor_modules') score += 1800;
                    matchedIntents.push({ intent, score, severity });
                }
            });

            if (!matchedIntents.length) {
                return { ...fallbackResponse, intentId: 'fallback', severity: 'none', isConversational: false };
            }

            matchedIntents.sort((a, b) => b.score - a.score);
            let candidateMatches = matchedIntents;
            if (candidateMatches[0].intent.id === 'practice_handbooks') {
                candidateMatches = candidateMatches.filter(match => match.intent.id !== 'course_resources');
            }

            const topMatches = [candidateMatches[0]];
            const topIntentId = topMatches[0].intent.id;
            const focused = topIntentId.startsWith('semester2_') || topIntentId === 'harvard_manage_mentor_modules';
            if (!focused && candidateMatches.length > 1) {
                const second = candidateMatches[1];
                if (second.score >= 36 && second.intent.id !== topIntentId &&
                    topIntentId !== 'student_wellbeing' && second.intent.id !== 'student_wellbeing' &&
                    topIntentId !== 'msq_marking_scheme' && topIntentId !== 'practice_handbooks') {
                    topMatches.push(second);
                }
            }

            topMatches.forEach(match => {
                if (match.intent.id === 'student_wellbeing') {
                    match.intent.markdown = match.severity === 'severe'
                        ? match.intent.markdown_severe
                        : match.intent.markdown_general;
                }
            });

            return {
                markdown: topMatches.map(match => match.intent.markdown).join('\n\n'),
                sources: topMatches.flatMap(match => match.intent.sources || []),
                intentId: topMatches[0].intent.id,
                severity: topMatches[0].severity,
                isConversational: false
            };
        }

        /*******************************************************
         * 12. MARKDOWN PARSER & TYPEWRITER ANIMATION
         *******************************************************/
        function parseBasicMarkdown(md) {
            let html = String(md || '');

            // Convert the small Markdown subset used by the hardcoded knowledge base.
            // Links and raw HTML tables are retained; paragraphs and lists are separated.
            html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color: #ffffff; text-decoration: underline;">$1</a>');
            html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
            html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
            html = html.replace(/`(.*?)`/g, '<code>$1</code>');
            html = html.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');

            const lines = html.split('\n');
            let result = '';
            let listType = null;
            const closeList = () => {
                if (listType) result += listType === 'ol' ? '</ol>' : '</ul>';
                listType = null;
            };

            for (const rawLine of lines) {
                const line = rawLine.trim();
                const unordered = line.match(/^[-*]\s+(.+)$/);
                const ordered = line.match(/^\d+[.)]\s+(.+)$/);

                if (!line) {
                    closeList();
                } else if (line.startsWith('### ')) {
                    closeList();
                    result += `<h3>${line.substring(4)}</h3>`;
                } else if (line.startsWith('## ')) {
                    closeList();
                    result += `<h2>${line.substring(3)}</h2>`;
                } else if (line.startsWith('# ')) {
                    closeList();
                    result += `<h1>${line.substring(2)}</h1>`;
                } else if (line.startsWith('> ')) {
                    closeList();
                    result += `<blockquote>${line.substring(2)}</blockquote>`;
                } else if (/^(?:---+|\*\*\*+)$/.test(line)) {
                    closeList();
                    result += '<hr>';
                } else if (unordered || ordered) {
                    const wantedType = ordered ? 'ol' : 'ul';
                    if (listType !== wantedType) {
                        closeList();
                        result += wantedType === 'ol' ? '<ol>' : '<ul>';
                        listType = wantedType;
                    }
                    result += `<li>${(unordered || ordered)[1]}</li>`;
                } else if (line.startsWith('<')) {
                    closeList();
                    result += line;
                } else {
                    closeList();
                    result += `<p>${line}</p>`;
                }
            }
            closeList();
            return result.replace(/<p><\/p>/g, '');
        }

        async function typewriteHTML(container, htmlString, model = 'swift') {
            const profiles = {
                core:   { duration: 1650, interval: 16, maxChunk: 20, punctuationPause: 22 },
                swift:  { duration: 950,  interval: 12, maxChunk: 24, punctuationPause: 14 },
                swift2o:{ duration: 760,  interval: 10, maxChunk: 28, punctuationPause: 10 }
            };
            const profile = profiles[model] || profiles.swift;
            const template = document.createElement('template');
            template.innerHTML = String(htmlString || '');
            const totalTextLength = (template.content.textContent || '').length;
            const targetFrames = Math.max(1, Math.ceil(profile.duration / profile.interval));
            const chunkSize = Math.max(1, Math.min(profile.maxChunk, Math.ceil(totalTextLength / targetFrames)));

            container.replaceChildren();

            async function appendAnimatedNode(sourceNode, targetParent) {
                if (sourceNode.nodeType === Node.TEXT_NODE) {
                    const sourceText = sourceNode.textContent || '';
                    const targetText = document.createTextNode('');
                    targetParent.appendChild(targetText);

                    for (let index = 0; index < sourceText.length; index += chunkSize) {
                        const chunk = sourceText.slice(index, index + chunkSize);
                        const shouldScroll = isUserNearBottom();
                        targetText.appendData(chunk);
                        if (shouldScroll) smartScrollToBottom();

                        let delay = profile.interval;
                        if (/[.!?][\s\u00a0]*[”"')\]]?$/.test(chunk)) {
                            delay += profile.punctuationPause;
                        }
                        await sleep(delay);
                    }
                    return;
                }

                if (sourceNode.nodeType === Node.ELEMENT_NODE) {
                    const clone = sourceNode.cloneNode(false);
                    targetParent.appendChild(clone);
                    for (const child of Array.from(sourceNode.childNodes)) {
                        await appendAnimatedNode(child, clone);
                    }
                    return;
                }

                targetParent.appendChild(sourceNode.cloneNode(true));
            }

            for (const child of Array.from(template.content.childNodes)) {
                await appendAnimatedNode(child, container);
            }
            if (isUserNearBottom()) smartScrollToBottom();
        }

        /*******************************************************
         * DONATION / SUPPORT CIRCLE AI
         * Client-side only. No payment verification is performed.
         *******************************************************/
/*
 * Circle AI offline UPI QR encoder.
 * Bundled from qrcode-terminal's QRCode engine, originally by Kazuhiko Arase.
 * The QRCode engine source carries an MIT license notice in its source files.
 * All generation happens locally in this page. No CDN or network request is used.
 * This HTML file has been modified to bundle the QR encoder for browser use.
 *
 * Third-party software license:
 * qrcode-terminal includes the QRCode JavaScript engine by Kazuhiko Arase.
 * The qrcode-terminal distribution is under Apache License 2.0 and the
 * QRCode engine is also identified as MIT-licensed in its source/NOTICE.
 * The complete third-party license and attribution text follows.
 *
 * BEGIN THIRD-PARTY LICENSE TEXT
 *
 *                                  Apache License
 *                            Version 2.0, January 2004
 *                         http://www.apache.org/licenses/
 *
 *    TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION
 *
 *    1. Definitions.
 *
 *       "License" shall mean the terms and conditions for use, reproduction,
 *       and distribution as defined by Sections 1 through 9 of this document.
 *
 *       "Licensor" shall mean the copyright owner or entity authorized by
 *       the copyright owner that is granting the License.
 *
 *       "Legal Entity" shall mean the union of the acting entity and all
 *       other entities that control, are controlled by, or are under common
 *       control with that entity. For the purposes of this definition,
 *       "control" means (i) the power, direct or indirect, to cause the
 *       direction or management of such entity, whether by contract or
 *       otherwise, or (ii) ownership of fifty percent (50%) or more of the
 *       outstanding shares, or (iii) beneficial ownership of such entity.
 *
 *       "You" (or "Your") shall mean an individual or Legal Entity
 *       exercising permissions granted by this License.
 *
 *       "Source" form shall mean the preferred form for making modifications,
 *       including but not limited to software source code, documentation
 *       source, and configuration files.
 *
 *       "Object" form shall mean any form resulting from mechanical
 *       transformation or translation of a Source form, including but
 *       not limited to compiled object code, generated documentation,
 *       and conversions to other media types.
 *
 *       "Work" shall mean the work of authorship, whether in Source or
 *       Object form, made available under the License, as indicated by a
 *       copyright notice that is included in or attached to the work
 *       (an example is provided in the Appendix below).
 *
 *       "Derivative Works" shall mean any work, whether in Source or Object
 *       form, that is based on (or derived from) the Work and for which the
 *       editorial revisions, annotations, elaborations, or other modifications
 *       represent, as a whole, an original work of authorship. For the purposes
 *       of this License, Derivative Works shall not include works that remain
 *       separable from, or merely link (or bind by name) to the interfaces of,
 *       the Work and Derivative Works thereof.
 *
 *       "Contribution" shall mean any work of authorship, including
 *       the original version of the Work and any modifications or additions
 *       to that Work or Derivative Works thereof, that is intentionally
 *       submitted to Licensor for inclusion in the Work by the copyright owner
 *       or by an individual or Legal Entity authorized to submit on behalf of
 *       the copyright owner. For the purposes of this definition, "submitted"
 *       means any form of electronic, verbal, or written communication sent
 *       to the Licensor or its representatives, including but not limited to
 *       communication on electronic mailing lists, source code control systems,
 *       and issue tracking systems that are managed by, or on behalf of, the
 *       Licensor for the purpose of discussing and improving the Work, but
 *       excluding communication that is conspicuously marked or otherwise
 *       designated in writing by the copyright owner as "Not a Contribution."
 *
 *       "Contributor" shall mean Licensor and any individual or Legal Entity
 *       on behalf of whom a Contribution has been received by Licensor and
 *       subsequently incorporated within the Work.
 *
 *    2. Grant of Copyright License. Subject to the terms and conditions of
 *       this License, each Contributor hereby grants to You a perpetual,
 *       worldwide, non-exclusive, no-charge, royalty-free, irrevocable
 *       copyright license to reproduce, prepare Derivative Works of,
 *       publicly display, publicly perform, sublicense, and distribute the
 *       Work and such Derivative Works in Source or Object form.
 *
 *    3. Grant of Patent License. Subject to the terms and conditions of
 *       this License, each Contributor hereby grants to You a perpetual,
 *       worldwide, non-exclusive, no-charge, royalty-free, irrevocable
 *       (except as stated in this section) patent license to make, have made,
 *       use, offer to sell, sell, import, and otherwise transfer the Work,
 *       where such license applies only to those patent claims licensable
 *       by such Contributor that are necessarily infringed by their
 *       Contribution(s) alone or by combination of their Contribution(s)
 *       with the Work to which such Contribution(s) was submitted. If You
 *       institute patent litigation against any entity (including a
 *       cross-claim or counterclaim in a lawsuit) alleging that the Work
 *       or a Contribution incorporated within the Work constitutes direct
 *       or contributory patent infringement, then any patent licenses
 *       granted to You under this License for that Work shall terminate
 *       as of the date such litigation is filed.
 *
 *    4. Redistribution. You may reproduce and distribute copies of the
 *       Work or Derivative Works thereof in any medium, with or without
 *       modifications, and in Source or Object form, provided that You
 *       meet the following conditions:
 *
 *       (a) You must give any other recipients of the Work or
 *           Derivative Works a copy of this License; and
 *
 *       (b) You must cause any modified files to carry prominent notices
 *           stating that You changed the files; and
 *
 *       (c) You must retain, in the Source form of any Derivative Works
 *           that You distribute, all copyright, patent, trademark, and
 *           attribution notices from the Source form of the Work,
 *           excluding those notices that do not pertain to any part of
 *           the Derivative Works; and
 *
 *       (d) If the Work includes a "NOTICE" text file as part of its
 *           distribution, then any Derivative Works that You distribute must
 *           include a readable copy of the attribution notices contained
 *           within such NOTICE file, excluding those notices that do not
 *           pertain to any part of the Derivative Works, in at least one
 *           of the following places: within a NOTICE text file distributed
 *           as part of the Derivative Works; within the Source form or
 *           documentation, if provided along with the Derivative Works; or,
 *           within a display generated by the Derivative Works, if and
 *           wherever such third-party notices normally appear. The contents
 *           of the NOTICE file are for informational purposes only and
 *           do not modify the License. You may add Your own attribution
 *           notices within Derivative Works that You distribute, alongside
 *           or as an addendum to the NOTICE text from the Work, provided
 *           that such additional attribution notices cannot be construed
 *           as modifying the License.
 *
 *       You may add Your own copyright statement to Your modifications and
 *       may provide additional or different license terms and conditions
 *       for use, reproduction, or distribution of Your modifications, or
 *       for any such Derivative Works as a whole, provided Your use,
 *       reproduction, and distribution of the Work otherwise complies with
 *       the conditions stated in this License.
 *
 *    5. Submission of Contributions. Unless You explicitly state otherwise,
 *       any Contribution intentionally submitted for inclusion in the Work
 *       by You to the Licensor shall be under the terms and conditions of
 *       this License, without any additional terms or conditions.
 *       Notwithstanding the above, nothing herein shall supersede or modify
 *       the terms of any separate license agreement you may have executed
 *       with Licensor regarding such Contributions.
 *
 *    6. Trademarks. This License does not grant permission to use the trade
 *       names, trademarks, service marks, or product names of the Licensor,
 *       except as required for reasonable and customary use in describing the
 *       origin of the Work and reproducing the content of the NOTICE file.
 *
 *    7. Disclaimer of Warranty. Unless required by applicable law or
 *       agreed to in writing, Licensor provides the Work (and each
 *       Contributor provides its Contributions) on an "AS IS" BASIS,
 *       WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
 *       implied, including, without limitation, any warranties or conditions
 *       of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
 *       PARTICULAR PURPOSE. You are solely responsible for determining the
 *       appropriateness of using or redistributing the Work and assume any
 *       risks associated with Your exercise of permissions under this License.
 *
 *    8. Limitation of Liability. In no event and under no legal theory,
 *       whether in tort (including negligence), contract, or otherwise,
 *       unless required by applicable law (such as deliberate and grossly
 *       negligent acts) or agreed to in writing, shall any Contributor be
 *       liable to You for damages, including any direct, indirect, special,
 *       incidental, or consequential damages of any character arising as a
 *       result of this License or out of the use or inability to use the
 *       Work (including but not limited to damages for loss of goodwill,
 *       work stoppage, computer failure or malfunction, or any and all
 *       other commercial damages or losses), even if such Contributor
 *       has been advised of the possibility of such damages.
 *
 *    9. Accepting Warranty or Additional Liability. While redistributing
 *       the Work or Derivative Works thereof, You may choose to offer,
 *       and charge a fee for, acceptance of support, warranty, indemnity,
 *       or other liability obligations and/or rights consistent with this
 *       License. However, in accepting such obligations, You may act only
 *       on Your own behalf and on Your sole responsibility, not on behalf
 *       of any other Contributor, and only if You agree to indemnify,
 *       defend, and hold each Contributor harmless for any liability
 *       incurred by, or claims asserted against, such Contributor by reason
 *       of your accepting any such warranty or additional liability.
 *
 *    END OF TERMS AND CONDITIONS
 *
 *    APPENDIX: How to apply the Apache License to your work.
 *
 *       To apply the Apache License to your work, attach the following
 *       boilerplate notice, with the fields enclosed by brackets "[]"
 *       replaced with your own identifying information. (Don't include
 *       the brackets!)  The text should be enclosed in the appropriate
 *       comment syntax for the file format. We also recommend that a
 *       file or class name and description of purpose be included on the
 *       same "printed page" as the copyright notice for easier
 *       identification within third-party archives.
 *
 *    Copyright [yyyy] [name of copyright owner]
 *
 *    Licensed under the Apache License, Version 2.0 (the "License");
 *    you may not use this file except in compliance with the License.
 *    You may obtain a copy of the License at
 *
 *        http://www.apache.org/licenses/LICENSE-2.0
 *
 *    Unless required by applicable law or agreed to in writing, software
 *    distributed under the License is distributed on an "AS IS" BASIS,
 *    WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *    See the License for the specific language governing permissions and
 *    limitations under the License.
 *
 * ==============================================================
 * This product also include the following software:
 * ==============================================================
 *
 *  QRCode for JavaScript
 *
 *  Copyright (c) 2009 Kazuhiko Arase
 *
 *  URL: http://www.d-project.com/
 *
 *  Licensed under the MIT license:
 *    http://www.opensource.org/licenses/mit-license.php
 *
 *  The word "QR Code" is registered trademark of 
 *  DENSO WAVE INCORPORATED
 *    http://www.denso-wave.com/qrcode/faqpatent-e.html
 *
 * Located in ./vendor/QRCode
 * - project has been modified to work in Node and some refactoring was done for code cleanup
 * END THIRD-PARTY LICENSE TEXT
 */
(function () {
    'use strict';
    const factories = {
        'QR8bitByte': function(module, exports, require) {
var QRMode = require('./QRMode');

function QR8bitByte(data) {
	this.mode = QRMode.MODE_8BIT_BYTE;
	this.data = data;
}

QR8bitByte.prototype = {

	getLength : function() {
		return this.data.length;
	},
	
	write : function(buffer) {
		for (var i = 0; i < this.data.length; i++) {
			// not JIS ...
			buffer.put(this.data.charCodeAt(i), 8);
		}
	}
};

module.exports = QR8bitByte;

},
        'QRBitBuffer': function(module, exports, require) {
function QRBitBuffer() {
	this.buffer = [];
	this.length = 0;
}

QRBitBuffer.prototype = {

	get : function(index) {
		var bufIndex = Math.floor(index / 8);
		return ( (this.buffer[bufIndex] >>> (7 - index % 8) ) & 1) == 1;
	},
	
	put : function(num, length) {
		for (var i = 0; i < length; i++) {
			this.putBit( ( (num >>> (length - i - 1) ) & 1) == 1);
		}
	},
	
	getLengthInBits : function() {
		return this.length;
	},
	
	putBit : function(bit) {
	
		var bufIndex = Math.floor(this.length / 8);
		if (this.buffer.length <= bufIndex) {
			this.buffer.push(0);
		}
	
		if (bit) {
			this.buffer[bufIndex] |= (0x80 >>> (this.length % 8) );
		}
	
		this.length++;
	}
};

module.exports = QRBitBuffer;

},
        'QRErrorCorrectLevel': function(module, exports, require) {
module.exports = {
	L : 1,
	M : 0,
	Q : 3,
	H : 2
};


},
        'QRMaskPattern': function(module, exports, require) {
module.exports = {
	PATTERN000 : 0,
	PATTERN001 : 1,
	PATTERN010 : 2,
	PATTERN011 : 3,
	PATTERN100 : 4,
	PATTERN101 : 5,
	PATTERN110 : 6,
	PATTERN111 : 7
};

},
        'QRMath': function(module, exports, require) {
var QRMath = {

	glog : function(n) {
	
		if (n < 1) {
			throw new Error("glog(" + n + ")");
		}
		
		return QRMath.LOG_TABLE[n];
	},
	
	gexp : function(n) {
	
		while (n < 0) {
			n += 255;
		}
	
		while (n >= 256) {
			n -= 255;
		}
	
		return QRMath.EXP_TABLE[n];
	},
	
	EXP_TABLE : new Array(256),
	
	LOG_TABLE : new Array(256)

};
	
for (var i = 0; i < 8; i++) {
	QRMath.EXP_TABLE[i] = 1 << i;
}
for (var i = 8; i < 256; i++) {
	QRMath.EXP_TABLE[i] = QRMath.EXP_TABLE[i - 4]
		^ QRMath.EXP_TABLE[i - 5]
		^ QRMath.EXP_TABLE[i - 6]
		^ QRMath.EXP_TABLE[i - 8];
}
for (var i = 0; i < 255; i++) {
	QRMath.LOG_TABLE[QRMath.EXP_TABLE[i] ] = i;
}

module.exports = QRMath;

},
        'QRMode': function(module, exports, require) {
module.exports = {
    MODE_NUMBER :       1 << 0,
    MODE_ALPHA_NUM :    1 << 1,
    MODE_8BIT_BYTE :    1 << 2,
    MODE_KANJI :        1 << 3
};

},
        'QRPolynomial': function(module, exports, require) {
var QRMath = require('./QRMath');

function QRPolynomial(num, shift) {
	if (num.length === undefined) {
		throw new Error(num.length + "/" + shift);
	}

	var offset = 0;

	while (offset < num.length && num[offset] === 0) {
		offset++;
	}

	this.num = new Array(num.length - offset + shift);
	for (var i = 0; i < num.length - offset; i++) {
		this.num[i] = num[i + offset];
	}
}

QRPolynomial.prototype = {

	get : function(index) {
		return this.num[index];
	},
	
	getLength : function() {
		return this.num.length;
	},
	
	multiply : function(e) {
	
		var num = new Array(this.getLength() + e.getLength() - 1);
	
		for (var i = 0; i < this.getLength(); i++) {
			for (var j = 0; j < e.getLength(); j++) {
				num[i + j] ^= QRMath.gexp(QRMath.glog(this.get(i) ) + QRMath.glog(e.get(j) ) );
			}
		}
	
		return new QRPolynomial(num, 0);
	},
	
	mod : function(e) {
	
		if (this.getLength() - e.getLength() < 0) {
			return this;
		}
	
		var ratio = QRMath.glog(this.get(0) ) - QRMath.glog(e.get(0) );
	
		var num = new Array(this.getLength() );
		
		for (var i = 0; i < this.getLength(); i++) {
			num[i] = this.get(i);
		}
		
		for (var x = 0; x < e.getLength(); x++) {
			num[x] ^= QRMath.gexp(QRMath.glog(e.get(x) ) + ratio);
		}
	
		// recursive call
		return new QRPolynomial(num, 0).mod(e);
	}
};

module.exports = QRPolynomial;

},
        'QRRSBlock': function(module, exports, require) {
var QRErrorCorrectLevel = require('./QRErrorCorrectLevel');

function QRRSBlock(totalCount, dataCount) {
	this.totalCount = totalCount;
	this.dataCount  = dataCount;
}

QRRSBlock.RS_BLOCK_TABLE = [

	// L
	// M
	// Q
	// H

	// 1
	[1, 26, 19],
	[1, 26, 16],
	[1, 26, 13],
	[1, 26, 9],
	
	// 2
	[1, 44, 34],
	[1, 44, 28],
	[1, 44, 22],
	[1, 44, 16],

	// 3
	[1, 70, 55],
	[1, 70, 44],
	[2, 35, 17],
	[2, 35, 13],

	// 4		
	[1, 100, 80],
	[2, 50, 32],
	[2, 50, 24],
	[4, 25, 9],
	
	// 5
	[1, 134, 108],
	[2, 67, 43],
	[2, 33, 15, 2, 34, 16],
	[2, 33, 11, 2, 34, 12],
	
	// 6
	[2, 86, 68],
	[4, 43, 27],
	[4, 43, 19],
	[4, 43, 15],
	
	// 7		
	[2, 98, 78],
	[4, 49, 31],
	[2, 32, 14, 4, 33, 15],
	[4, 39, 13, 1, 40, 14],
	
	// 8
	[2, 121, 97],
	[2, 60, 38, 2, 61, 39],
	[4, 40, 18, 2, 41, 19],
	[4, 40, 14, 2, 41, 15],
	
	// 9
	[2, 146, 116],
	[3, 58, 36, 2, 59, 37],
	[4, 36, 16, 4, 37, 17],
	[4, 36, 12, 4, 37, 13],
	
	// 10		
	[2, 86, 68, 2, 87, 69],
	[4, 69, 43, 1, 70, 44],
	[6, 43, 19, 2, 44, 20],
	[6, 43, 15, 2, 44, 16],

	// 11
	[4, 101, 81],
	[1, 80, 50, 4, 81, 51],
	[4, 50, 22, 4, 51, 23],
	[3, 36, 12, 8, 37, 13],

	// 12
	[2, 116, 92, 2, 117, 93],
	[6, 58, 36, 2, 59, 37],
	[4, 46, 20, 6, 47, 21],
	[7, 42, 14, 4, 43, 15],

	// 13
	[4, 133, 107],
	[8, 59, 37, 1, 60, 38],
	[8, 44, 20, 4, 45, 21],
	[12, 33, 11, 4, 34, 12],

	// 14
	[3, 145, 115, 1, 146, 116],
	[4, 64, 40, 5, 65, 41],
	[11, 36, 16, 5, 37, 17],
	[11, 36, 12, 5, 37, 13],

	// 15
	[5, 109, 87, 1, 110, 88],
	[5, 65, 41, 5, 66, 42],
	[5, 54, 24, 7, 55, 25],
	[11, 36, 12],

	// 16
	[5, 122, 98, 1, 123, 99],
	[7, 73, 45, 3, 74, 46],
	[15, 43, 19, 2, 44, 20],
	[3, 45, 15, 13, 46, 16],

	// 17
	[1, 135, 107, 5, 136, 108],
	[10, 74, 46, 1, 75, 47],
	[1, 50, 22, 15, 51, 23],
	[2, 42, 14, 17, 43, 15],

	// 18
	[5, 150, 120, 1, 151, 121],
	[9, 69, 43, 4, 70, 44],
	[17, 50, 22, 1, 51, 23],
	[2, 42, 14, 19, 43, 15],

	// 19
	[3, 141, 113, 4, 142, 114],
	[3, 70, 44, 11, 71, 45],
	[17, 47, 21, 4, 48, 22],
	[9, 39, 13, 16, 40, 14],

	// 20
	[3, 135, 107, 5, 136, 108],
	[3, 67, 41, 13, 68, 42],
	[15, 54, 24, 5, 55, 25],
	[15, 43, 15, 10, 44, 16],

	// 21
	[4, 144, 116, 4, 145, 117],
	[17, 68, 42],
	[17, 50, 22, 6, 51, 23],
	[19, 46, 16, 6, 47, 17],

	// 22
	[2, 139, 111, 7, 140, 112],
	[17, 74, 46],
	[7, 54, 24, 16, 55, 25],
	[34, 37, 13],

	// 23
	[4, 151, 121, 5, 152, 122],
	[4, 75, 47, 14, 76, 48],
	[11, 54, 24, 14, 55, 25],
	[16, 45, 15, 14, 46, 16],

	// 24
	[6, 147, 117, 4, 148, 118],
	[6, 73, 45, 14, 74, 46],
	[11, 54, 24, 16, 55, 25],
	[30, 46, 16, 2, 47, 17],

	// 25
	[8, 132, 106, 4, 133, 107],
	[8, 75, 47, 13, 76, 48],
	[7, 54, 24, 22, 55, 25],
	[22, 45, 15, 13, 46, 16],

	// 26
	[10, 142, 114, 2, 143, 115],
	[19, 74, 46, 4, 75, 47],
	[28, 50, 22, 6, 51, 23],
	[33, 46, 16, 4, 47, 17],

	// 27
	[8, 152, 122, 4, 153, 123],
	[22, 73, 45, 3, 74, 46],
	[8, 53, 23, 26, 54, 24],
	[12, 45, 15, 28, 46, 16],

	// 28
	[3, 147, 117, 10, 148, 118],
	[3, 73, 45, 23, 74, 46],
	[4, 54, 24, 31, 55, 25],
	[11, 45, 15, 31, 46, 16],

	// 29
	[7, 146, 116, 7, 147, 117],
	[21, 73, 45, 7, 74, 46],
	[1, 53, 23, 37, 54, 24],
	[19, 45, 15, 26, 46, 16],

	// 30
	[5, 145, 115, 10, 146, 116],
	[19, 75, 47, 10, 76, 48],
	[15, 54, 24, 25, 55, 25],
	[23, 45, 15, 25, 46, 16],

	// 31
	[13, 145, 115, 3, 146, 116],
	[2, 74, 46, 29, 75, 47],
	[42, 54, 24, 1, 55, 25],
	[23, 45, 15, 28, 46, 16],

	// 32
	[17, 145, 115],
	[10, 74, 46, 23, 75, 47],
	[10, 54, 24, 35, 55, 25],
	[19, 45, 15, 35, 46, 16],

	// 33
	[17, 145, 115, 1, 146, 116],
	[14, 74, 46, 21, 75, 47],
	[29, 54, 24, 19, 55, 25],
	[11, 45, 15, 46, 46, 16],

	// 34
	[13, 145, 115, 6, 146, 116],
	[14, 74, 46, 23, 75, 47],
	[44, 54, 24, 7, 55, 25],
	[59, 46, 16, 1, 47, 17],

	// 35
	[12, 151, 121, 7, 152, 122],
	[12, 75, 47, 26, 76, 48],
	[39, 54, 24, 14, 55, 25],
	[22, 45, 15, 41, 46, 16],

	// 36
	[6, 151, 121, 14, 152, 122],
	[6, 75, 47, 34, 76, 48],
	[46, 54, 24, 10, 55, 25],
	[2, 45, 15, 64, 46, 16],

	// 37
	[17, 152, 122, 4, 153, 123],
	[29, 74, 46, 14, 75, 47],
	[49, 54, 24, 10, 55, 25],
	[24, 45, 15, 46, 46, 16],

	// 38
	[4, 152, 122, 18, 153, 123],
	[13, 74, 46, 32, 75, 47],
	[48, 54, 24, 14, 55, 25],
	[42, 45, 15, 32, 46, 16],

	// 39
	[20, 147, 117, 4, 148, 118],
	[40, 75, 47, 7, 76, 48],
	[43, 54, 24, 22, 55, 25],
	[10, 45, 15, 67, 46, 16],

	// 40
	[19, 148, 118, 6, 149, 119],
	[18, 75, 47, 31, 76, 48],
	[34, 54, 24, 34, 55, 25],
	[20, 45, 15, 61, 46, 16]
];

QRRSBlock.getRSBlocks = function(typeNumber, errorCorrectLevel) {
	
	var rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectLevel);
	
	if (rsBlock === undefined) {
		throw new Error("bad rs block @ typeNumber:" + typeNumber + "/errorCorrectLevel:" + errorCorrectLevel);
	}

	var length = rsBlock.length / 3;
	
	var list = [];
	
	for (var i = 0; i < length; i++) {

		var count = rsBlock[i * 3 + 0];
		var totalCount = rsBlock[i * 3 + 1];
		var dataCount  = rsBlock[i * 3 + 2];

		for (var j = 0; j < count; j++) {
			list.push(new QRRSBlock(totalCount, dataCount) );	
		}
	}
	
	return list;
};

QRRSBlock.getRsBlockTable = function(typeNumber, errorCorrectLevel) {

	switch(errorCorrectLevel) {
	case QRErrorCorrectLevel.L :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0];
	case QRErrorCorrectLevel.M :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1];
	case QRErrorCorrectLevel.Q :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2];
	case QRErrorCorrectLevel.H :
		return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3];
	default :
		return undefined;
	}
};

module.exports = QRRSBlock;

},
        'QRUtil': function(module, exports, require) {
var QRMode = require('./QRMode');
var QRPolynomial = require('./QRPolynomial');
var QRMath = require('./QRMath');
var QRMaskPattern = require('./QRMaskPattern');

var QRUtil = {

    PATTERN_POSITION_TABLE : [
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
        [6, 30, 54],        
        [6, 32, 58],
        [6, 34, 62],
        [6, 26, 46, 66],
        [6, 26, 48, 70],
        [6, 26, 50, 74],
        [6, 30, 54, 78],
        [6, 30, 56, 82],
        [6, 30, 58, 86],
        [6, 34, 62, 90],
        [6, 28, 50, 72, 94],
        [6, 26, 50, 74, 98],
        [6, 30, 54, 78, 102],
        [6, 28, 54, 80, 106],
        [6, 32, 58, 84, 110],
        [6, 30, 58, 86, 114],
        [6, 34, 62, 90, 118],
        [6, 26, 50, 74, 98, 122],
        [6, 30, 54, 78, 102, 126],
        [6, 26, 52, 78, 104, 130],
        [6, 30, 56, 82, 108, 134],
        [6, 34, 60, 86, 112, 138],
        [6, 30, 58, 86, 114, 142],
        [6, 34, 62, 90, 118, 146],
        [6, 30, 54, 78, 102, 126, 150],
        [6, 24, 50, 76, 102, 128, 154],
        [6, 28, 54, 80, 106, 132, 158],
        [6, 32, 58, 84, 110, 136, 162],
        [6, 26, 54, 82, 110, 138, 166],
        [6, 30, 58, 86, 114, 142, 170]
    ],

    G15 : (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
    G18 : (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
    G15_MASK : (1 << 14) | (1 << 12) | (1 << 10)    | (1 << 4) | (1 << 1),

    getBCHTypeInfo : function(data) {
        var d = data << 10;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) {
            d ^= (QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) ) );    
        }
        return ( (data << 10) | d) ^ QRUtil.G15_MASK;
    },

    getBCHTypeNumber : function(data) {
        var d = data << 12;
        while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) {
            d ^= (QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) ) );    
        }
        return (data << 12) | d;
    },

    getBCHDigit : function(data) {

        var digit = 0;

        while (data !== 0) {
            digit++;
            data >>>= 1;
        }

        return digit;
    },

    getPatternPosition : function(typeNumber) {
        return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1];
    },

    getMask : function(maskPattern, i, j) {
        
        switch (maskPattern) {
            
        case QRMaskPattern.PATTERN000 : return (i + j) % 2 === 0;
        case QRMaskPattern.PATTERN001 : return i % 2 === 0;
        case QRMaskPattern.PATTERN010 : return j % 3 === 0;
        case QRMaskPattern.PATTERN011 : return (i + j) % 3 === 0;
        case QRMaskPattern.PATTERN100 : return (Math.floor(i / 2) + Math.floor(j / 3) ) % 2 === 0;
        case QRMaskPattern.PATTERN101 : return (i * j) % 2 + (i * j) % 3 === 0;
        case QRMaskPattern.PATTERN110 : return ( (i * j) % 2 + (i * j) % 3) % 2 === 0;
        case QRMaskPattern.PATTERN111 : return ( (i * j) % 3 + (i + j) % 2) % 2 === 0;

        default :
            throw new Error("bad maskPattern:" + maskPattern);
        }
    },

    getErrorCorrectPolynomial : function(errorCorrectLength) {

        var a = new QRPolynomial([1], 0);

        for (var i = 0; i < errorCorrectLength; i++) {
            a = a.multiply(new QRPolynomial([1, QRMath.gexp(i)], 0) );
        }

        return a;
    },

    getLengthInBits : function(mode, type) {

        if (1 <= type && type < 10) {

            // 1 - 9

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 10;
            case QRMode.MODE_ALPHA_NUM  : return 9;
            case QRMode.MODE_8BIT_BYTE  : return 8;
            case QRMode.MODE_KANJI      : return 8;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 27) {

            // 10 - 26

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 12;
            case QRMode.MODE_ALPHA_NUM  : return 11;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 10;
            default :
                throw new Error("mode:" + mode);
            }

        } else if (type < 41) {

            // 27 - 40

            switch(mode) {
            case QRMode.MODE_NUMBER     : return 14;
            case QRMode.MODE_ALPHA_NUM  : return 13;
            case QRMode.MODE_8BIT_BYTE  : return 16;
            case QRMode.MODE_KANJI      : return 12;
            default :
                throw new Error("mode:" + mode);
            }

        } else {
            throw new Error("type:" + type);
        }
    },

    getLostPoint : function(qrCode) {
        
        var moduleCount = qrCode.getModuleCount();
        var lostPoint = 0;
        var row = 0; 
        var col = 0;

        
        // LEVEL1
        
        for (row = 0; row < moduleCount; row++) {

            for (col = 0; col < moduleCount; col++) {

                var sameCount = 0;
                var dark = qrCode.isDark(row, col);

                for (var r = -1; r <= 1; r++) {

                    if (row + r < 0 || moduleCount <= row + r) {
                        continue;
                    }

                    for (var c = -1; c <= 1; c++) {

                        if (col + c < 0 || moduleCount <= col + c) {
                            continue;
                        }

                        if (r === 0 && c === 0) {
                            continue;
                        }

                        if (dark === qrCode.isDark(row + r, col + c) ) {
                            sameCount++;
                        }
                    }
                }

                if (sameCount > 5) {
                    lostPoint += (3 + sameCount - 5);
                }
            }
        }

        // LEVEL2

        for (row = 0; row < moduleCount - 1; row++) {
            for (col = 0; col < moduleCount - 1; col++) {
                var count = 0;
                if (qrCode.isDark(row,     col    ) ) count++;
                if (qrCode.isDark(row + 1, col    ) ) count++;
                if (qrCode.isDark(row,     col + 1) ) count++;
                if (qrCode.isDark(row + 1, col + 1) ) count++;
                if (count === 0 || count === 4) {
                    lostPoint += 3;
                }
            }
        }

        // LEVEL3

        for (row = 0; row < moduleCount; row++) {
            for (col = 0; col < moduleCount - 6; col++) {
                if (qrCode.isDark(row, col) && 
                        !qrCode.isDark(row, col + 1) && 
                         qrCode.isDark(row, col + 2) && 
                         qrCode.isDark(row, col + 3) && 
                         qrCode.isDark(row, col + 4) && 
                        !qrCode.isDark(row, col + 5) && 
                         qrCode.isDark(row, col + 6) ) {
                    lostPoint += 40;
                }
            }
        }

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount - 6; row++) {
                if (qrCode.isDark(row, col) &&
                        !qrCode.isDark(row + 1, col) &&
                         qrCode.isDark(row + 2, col) &&
                         qrCode.isDark(row + 3, col) &&
                         qrCode.isDark(row + 4, col) &&
                        !qrCode.isDark(row + 5, col) &&
                         qrCode.isDark(row + 6, col) ) {
                    lostPoint += 40;
                }
            }
        }

        // LEVEL4
        
        var darkCount = 0;

        for (col = 0; col < moduleCount; col++) {
            for (row = 0; row < moduleCount; row++) {
                if (qrCode.isDark(row, col) ) {
                    darkCount++;
                }
            }
        }
        
        var ratio = Math.abs(100 * darkCount / moduleCount / moduleCount - 50) / 5;
        lostPoint += ratio * 10;

        return lostPoint;       
    }

};

module.exports = QRUtil;

},
        'index': function(module, exports, require) {
//---------------------------------------------------------------------
// QRCode for JavaScript
//
// Copyright (c) 2009 Kazuhiko Arase
//
// URL: http://www.d-project.com/
//
// Licensed under the MIT license:
//   http://www.opensource.org/licenses/mit-license.php
//
// The word "QR Code" is registered trademark of 
// DENSO WAVE INCORPORATED
//   http://www.denso-wave.com/qrcode/faqpatent-e.html
//
//---------------------------------------------------------------------
// Modified to work in node for this project (and some refactoring)
//---------------------------------------------------------------------

var QR8bitByte = require('./QR8bitByte');
var QRUtil = require('./QRUtil');
var QRPolynomial = require('./QRPolynomial');
var QRRSBlock = require('./QRRSBlock');
var QRBitBuffer = require('./QRBitBuffer');

function QRCode(typeNumber, errorCorrectLevel) {
	this.typeNumber = typeNumber;
	this.errorCorrectLevel = errorCorrectLevel;
	this.modules = null;
	this.moduleCount = 0;
	this.dataCache = null;
	this.dataList = [];
}

QRCode.prototype = {
	
	addData : function(data) {
		var newData = new QR8bitByte(data);
		this.dataList.push(newData);
		this.dataCache = null;
	},
	
	isDark : function(row, col) {
		if (row < 0 || this.moduleCount <= row || col < 0 || this.moduleCount <= col) {
			throw new Error(row + "," + col);
		}
		return this.modules[row][col];
	},

	getModuleCount : function() {
		return this.moduleCount;
	},
	
	make : function() {
		// Calculate automatically typeNumber if provided is < 1
		if (this.typeNumber < 1 ){
			var typeNumber = 1;
			for (typeNumber = 1; typeNumber < 40; typeNumber++) {
				var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, this.errorCorrectLevel);

				var buffer = new QRBitBuffer();
				var totalDataCount = 0;
				for (var i = 0; i < rsBlocks.length; i++) {
					totalDataCount += rsBlocks[i].dataCount;
				}

				for (var x = 0; x < this.dataList.length; x++) {
					var data = this.dataList[x];
					buffer.put(data.mode, 4);
					buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
					data.write(buffer);
				}
				if (buffer.getLengthInBits() <= totalDataCount * 8)
					break;
			}
			this.typeNumber = typeNumber;
		}
		this.makeImpl(false, this.getBestMaskPattern() );
	},
	
	makeImpl : function(test, maskPattern) {
		
		this.moduleCount = this.typeNumber * 4 + 17;
		this.modules = new Array(this.moduleCount);
		
		for (var row = 0; row < this.moduleCount; row++) {
			
			this.modules[row] = new Array(this.moduleCount);
			
			for (var col = 0; col < this.moduleCount; col++) {
				this.modules[row][col] = null;//(col + row) % 3;
			}
		}
	
		this.setupPositionProbePattern(0, 0);
		this.setupPositionProbePattern(this.moduleCount - 7, 0);
		this.setupPositionProbePattern(0, this.moduleCount - 7);
		this.setupPositionAdjustPattern();
		this.setupTimingPattern();
		this.setupTypeInfo(test, maskPattern);
		
		if (this.typeNumber >= 7) {
			this.setupTypeNumber(test);
		}
	
		if (this.dataCache === null) {
			this.dataCache = QRCode.createData(this.typeNumber, this.errorCorrectLevel, this.dataList);
		}
	
		this.mapData(this.dataCache, maskPattern);
	},

	setupPositionProbePattern : function(row, col)  {
		
		for (var r = -1; r <= 7; r++) {
			
			if (row + r <= -1 || this.moduleCount <= row + r) continue;
			
			for (var c = -1; c <= 7; c++) {
				
				if (col + c <= -1 || this.moduleCount <= col + c) continue;
				
				if ( (0 <= r && r <= 6 && (c === 0 || c === 6) ) || 
                     (0 <= c && c <= 6 && (r === 0 || r === 6) ) || 
                     (2 <= r && r <= 4 && 2 <= c && c <= 4) ) {
					this.modules[row + r][col + c] = true;
				} else {
					this.modules[row + r][col + c] = false;
				}
			}		
		}		
	},
	
	getBestMaskPattern : function() {
	
		var minLostPoint = 0;
		var pattern = 0;
	
		for (var i = 0; i < 8; i++) {
			
			this.makeImpl(true, i);
	
			var lostPoint = QRUtil.getLostPoint(this);
	
			if (i === 0 || minLostPoint >  lostPoint) {
				minLostPoint = lostPoint;
				pattern = i;
			}
		}
	
		return pattern;
	},
	
	createMovieClip : function(target_mc, instance_name, depth) {
	
		var qr_mc = target_mc.createEmptyMovieClip(instance_name, depth);
		var cs = 1;
	
		this.make();

		for (var row = 0; row < this.modules.length; row++) {
			
			var y = row * cs;
			
			for (var col = 0; col < this.modules[row].length; col++) {
	
				var x = col * cs;
				var dark = this.modules[row][col];
			
				if (dark) {
					qr_mc.beginFill(0, 100);
					qr_mc.moveTo(x, y);
					qr_mc.lineTo(x + cs, y);
					qr_mc.lineTo(x + cs, y + cs);
					qr_mc.lineTo(x, y + cs);
					qr_mc.endFill();
				}
			}
		}
		
		return qr_mc;
	},

	setupTimingPattern : function() {
		
		for (var r = 8; r < this.moduleCount - 8; r++) {
			if (this.modules[r][6] !== null) {
				continue;
			}
			this.modules[r][6] = (r % 2 === 0);
		}
	
		for (var c = 8; c < this.moduleCount - 8; c++) {
			if (this.modules[6][c] !== null) {
				continue;
			}
			this.modules[6][c] = (c % 2 === 0);
		}
	},
	
	setupPositionAdjustPattern : function() {
	
		var pos = QRUtil.getPatternPosition(this.typeNumber);
		
		for (var i = 0; i < pos.length; i++) {
		
			for (var j = 0; j < pos.length; j++) {
			
				var row = pos[i];
				var col = pos[j];
				
				if (this.modules[row][col] !== null) {
					continue;
				}
				
				for (var r = -2; r <= 2; r++) {
				
					for (var c = -2; c <= 2; c++) {
					
						if (Math.abs(r) === 2 || 
                            Math.abs(c) === 2 ||
                            (r === 0 && c === 0) ) {
							this.modules[row + r][col + c] = true;
						} else {
							this.modules[row + r][col + c] = false;
						}
					}
				}
			}
		}
	},
	
	setupTypeNumber : function(test) {
	
		var bits = QRUtil.getBCHTypeNumber(this.typeNumber);
        var mod;
	
		for (var i = 0; i < 18; i++) {
			mod = (!test && ( (bits >> i) & 1) === 1);
			this.modules[Math.floor(i / 3)][i % 3 + this.moduleCount - 8 - 3] = mod;
		}
	
		for (var x = 0; x < 18; x++) {
			mod = (!test && ( (bits >> x) & 1) === 1);
			this.modules[x % 3 + this.moduleCount - 8 - 3][Math.floor(x / 3)] = mod;
		}
	},
	
	setupTypeInfo : function(test, maskPattern) {
	
		var data = (this.errorCorrectLevel << 3) | maskPattern;
		var bits = QRUtil.getBCHTypeInfo(data);
        var mod;
	
		// vertical		
		for (var v = 0; v < 15; v++) {
	
			mod = (!test && ( (bits >> v) & 1) === 1);
	
			if (v < 6) {
				this.modules[v][8] = mod;
			} else if (v < 8) {
				this.modules[v + 1][8] = mod;
			} else {
				this.modules[this.moduleCount - 15 + v][8] = mod;
			}
		}
	
		// horizontal
		for (var h = 0; h < 15; h++) {
	
			mod = (!test && ( (bits >> h) & 1) === 1);
			
			if (h < 8) {
				this.modules[8][this.moduleCount - h - 1] = mod;
			} else if (h < 9) {
				this.modules[8][15 - h - 1 + 1] = mod;
			} else {
				this.modules[8][15 - h - 1] = mod;
			}
		}
	
		// fixed module
		this.modules[this.moduleCount - 8][8] = (!test);
	
	},
	
	mapData : function(data, maskPattern) {
		
		var inc = -1;
		var row = this.moduleCount - 1;
		var bitIndex = 7;
		var byteIndex = 0;
		
		for (var col = this.moduleCount - 1; col > 0; col -= 2) {
	
			if (col === 6) col--;
	
			while (true) {
	
				for (var c = 0; c < 2; c++) {
					
					if (this.modules[row][col - c] === null) {
						
						var dark = false;
	
						if (byteIndex < data.length) {
							dark = ( ( (data[byteIndex] >>> bitIndex) & 1) === 1);
						}
	
						var mask = QRUtil.getMask(maskPattern, row, col - c);
	
						if (mask) {
							dark = !dark;
						}
						
						this.modules[row][col - c] = dark;
						bitIndex--;
	
						if (bitIndex === -1) {
							byteIndex++;
							bitIndex = 7;
						}
					}
				}
								
				row += inc;
	
				if (row < 0 || this.moduleCount <= row) {
					row -= inc;
					inc = -inc;
					break;
				}
			}
		}
		
	}

};

QRCode.PAD0 = 0xEC;
QRCode.PAD1 = 0x11;

QRCode.createData = function(typeNumber, errorCorrectLevel, dataList) {
	
	var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectLevel);
	
	var buffer = new QRBitBuffer();
	
	for (var i = 0; i < dataList.length; i++) {
		var data = dataList[i];
		buffer.put(data.mode, 4);
		buffer.put(data.getLength(), QRUtil.getLengthInBits(data.mode, typeNumber) );
		data.write(buffer);
	}

	// calc num max data.
	var totalDataCount = 0;
	for (var x = 0; x < rsBlocks.length; x++) {
		totalDataCount += rsBlocks[x].dataCount;
	}

	if (buffer.getLengthInBits() > totalDataCount * 8) {
		throw new Error("code length overflow. (" + 
            buffer.getLengthInBits() + 
            ">" +  
            totalDataCount * 8 + 
            ")");
	}

	// end code
	if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) {
		buffer.put(0, 4);
	}

	// padding
	while (buffer.getLengthInBits() % 8 !== 0) {
		buffer.putBit(false);
	}

	// padding
	while (true) {
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD0, 8);
		
		if (buffer.getLengthInBits() >= totalDataCount * 8) {
			break;
		}
		buffer.put(QRCode.PAD1, 8);
	}

	return QRCode.createBytes(buffer, rsBlocks);
};

QRCode.createBytes = function(buffer, rsBlocks) {

	var offset = 0;
	
	var maxDcCount = 0;
	var maxEcCount = 0;
	
	var dcdata = new Array(rsBlocks.length);
	var ecdata = new Array(rsBlocks.length);
	
	for (var r = 0; r < rsBlocks.length; r++) {

		var dcCount = rsBlocks[r].dataCount;
		var ecCount = rsBlocks[r].totalCount - dcCount;

		maxDcCount = Math.max(maxDcCount, dcCount);
		maxEcCount = Math.max(maxEcCount, ecCount);
		
		dcdata[r] = new Array(dcCount);
		
		for (var i = 0; i < dcdata[r].length; i++) {
			dcdata[r][i] = 0xff & buffer.buffer[i + offset];
		}
		offset += dcCount;
		
		var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount);
		var rawPoly = new QRPolynomial(dcdata[r], rsPoly.getLength() - 1);

		var modPoly = rawPoly.mod(rsPoly);
		ecdata[r] = new Array(rsPoly.getLength() - 1);
		for (var x = 0; x < ecdata[r].length; x++) {
            var modIndex = x + modPoly.getLength() - ecdata[r].length;
			ecdata[r][x] = (modIndex >= 0)? modPoly.get(modIndex) : 0;
		}

	}
	
	var totalCodeCount = 0;
	for (var y = 0; y < rsBlocks.length; y++) {
		totalCodeCount += rsBlocks[y].totalCount;
	}

	var data = new Array(totalCodeCount);
	var index = 0;

	for (var z = 0; z < maxDcCount; z++) {
		for (var s = 0; s < rsBlocks.length; s++) {
			if (z < dcdata[s].length) {
				data[index++] = dcdata[s][z];
			}
		}
	}

	for (var xx = 0; xx < maxEcCount; xx++) {
		for (var t = 0; t < rsBlocks.length; t++) {
			if (xx < ecdata[t].length) {
				data[index++] = ecdata[t][xx];
			}
		}
	}

	return data;

};

module.exports = QRCode;

}
    };
    const moduleCache = Object.create(null);
    function localRequire(request) {
        const id = String(request).replace(/^\.\//, '').replace(/\.js$/, '');
        if (moduleCache[id]) return moduleCache[id].exports;
        if (!factories[id]) throw new Error('Unknown bundled QR module: ' + id);
        const module = { exports: {} };
        moduleCache[id] = module;
        factories[id](module, module.exports, localRequire);
        return module.exports;
    }

    const CoreQRCode = localRequire('index');
    const ErrorLevels = localRequire('QRErrorCorrectLevel');

    function CircleOfflineQRCode(target, options) {
        if (!(this instanceof CircleOfflineQRCode)) return new CircleOfflineQRCode(target, options);
        options = options || {};
        const container = typeof target === 'string' ? document.getElementById(target) : target;
        if (!container) throw new Error('QR container was not found');

        const encoder = new CoreQRCode(0, options.correctLevel == null ? ErrorLevels.M : options.correctLevel);
        encoder.addData(String(options.text || ''));
        encoder.make();

        const moduleCount = encoder.getModuleCount();
        const outputWidth = Math.max(170, Number(options.width) || 170);
        const outputHeight = Math.max(170, Number(options.height) || 170);
        const pixelRatio = 2;
        const canvas = document.createElement('canvas');
        canvas.width = outputWidth * pixelRatio;
        canvas.height = outputHeight * pixelRatio;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'UPI payment QR code');
        canvas.style.width = outputWidth + 'px';
        canvas.style.height = outputHeight + 'px';

        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas is unavailable for QR rendering');
        const dark = options.colorDark || '#000000';
        const light = options.colorLight || '#ffffff';
        context.fillStyle = light;
        context.fillRect(0, 0, canvas.width, canvas.height);

        // Preserve the standard four-module quiet zone while using the full
        // white QR tile. Fractional module sizing avoids the extra blank bands
        // caused by flooring the cell size; snapped pixel boundaries keep modules crisp.
        const marginModules = 4;
        const totalModules = moduleCount + marginModules * 2;
        const cellSize = Math.min(canvas.width, canvas.height) / totalModules;
        const actualSize = cellSize * totalModules;
        const offsetX = (canvas.width - actualSize) / 2 + marginModules * cellSize;
        const offsetY = (canvas.height - actualSize) / 2 + marginModules * cellSize;
        context.fillStyle = dark;
        for (let row = 0; row < moduleCount; row++) {
            const y0 = Math.round(offsetY + row * cellSize);
            const y1 = Math.round(offsetY + (row + 1) * cellSize);
            for (let col = 0; col < moduleCount; col++) {
                if (encoder.isDark(row, col)) {
                    const x0 = Math.round(offsetX + col * cellSize);
                    const x1 = Math.round(offsetX + (col + 1) * cellSize);
                    context.fillRect(x0, y0, x1 - x0, y1 - y0);
                }
            }
        }

        container.replaceChildren(canvas);
        this._canvas = canvas;
        this._encoder = encoder;
    }

    CircleOfflineQRCode.CorrectLevel = ErrorLevels;
    CircleOfflineQRCode.prototype.clear = function () {
        if (this._canvas && this._canvas.parentNode) this._canvas.parentNode.removeChild(this._canvas);
    };
    window.QRCode = CircleOfflineQRCode;
})();


        const CIRCLE_DONATION_UPI_ID = 'contact.satyaprakashsamal-1@oksbi';
        const CIRCLE_DONATION_PAYEE = 'Satya Prakash Samal';
        const CIRCLE_DONATION_DEFAULT_AMOUNT = 50;
        const CIRCLE_DONATION_ESTABLISHED_AMOUNT = 100;
        const CIRCLE_DONATION_MIN_AMOUNT = 10;
        const CIRCLE_DONATION_MAX_AMOUNT = 100000;
        const CIRCLE_DONATION_ESTABLISHED_DAYS = 14;
        const CIRCLE_DONATION_ACTIVE_DAYS_KEY = 'circle_v2_donation_active_days_v1';
        const CIRCLE_DONATION_SUPPORT_COOLDOWN_KEY = 'circle_v2_donation_nudge_cooldown_until_v2';
        const CIRCLE_DONATION_LEGACY_SUPPORT_COOLDOWN_KEY = 'circle_v2_donation_nudge_cooldown_until';
        const CIRCLE_DONATION_COOLDOWN_MIGRATION_KEY = 'circle_v2_donation_support_cooldown_migration_v1';
        const CIRCLE_DONATION_NUDGE_SESSION_KEY = 'circle_v2_donation_nudge_shown_session_v1';
        const CIRCLE_DONATION_PERSONALIZED_SHOWN_DAY_KEY = 'circle_v2_donation_personalized_shown_day_v1';
        const CIRCLE_DONATION_USAGE_KEY = 'circle_v2_donation_usage_seconds_v1';
        const CIRCLE_DONATION_USAGE_TRACKING_STARTED_KEY = 'circle_v2_donation_usage_tracking_started_at_v1';
        const CIRCLE_DONATION_USAGE_IDLE_MS = 60000;
        const CIRCLE_DONATION_USAGE_PERSIST_MS = 15000;
        const CIRCLE_DONATION_PERSONALIZED_MIN_SECONDS = 10 * 60;
        const CIRCLE_DONATION_PERSONALIZED_BASELINE_MS = 14 * 24 * 60 * 60 * 1000;
        const CIRCLE_DONATION_SUPPORT_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
        const CIRCLE_DONATION_SUPPORT_ENGAGEMENT_MS = 5000;
        let circleDonationAmount = CIRCLE_DONATION_DEFAULT_AMOUNT;
        let circleDonationMinimumInputTimer = null;
        let circleDonationNudgeTimer = null;
        let circleDonationNudgeShownFallback = false;
        let circleDonationNudgeDeferredByBundle = false;
        let circleDonationNudgeWasVisibleBeforeBundle = false;
        let circleDonationSupportEngagementTimer = null;
        let circleDonationSupportEngagementPending = false;
        let circleDonationUsageTrackerStarted = false;
        let circleDonationUsageTrackerTimer = null;
        let circleDonationUsageLastTick = 0;
        let circleDonationUsageLastActivity = 0;
        let circleDonationUsageLastPersistAt = 0;
        let circleDonationUsageData = {};

        function getCircleLocalDateKey() {
            const now = new Date();
            const y = now.getFullYear();
            const m = String(now.getMonth() + 1).padStart(2, '0');
            const d = String(now.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
        }

        function recordCircleDonationActiveDay() {
            try {
                const today = getCircleLocalDateKey();
                const existing = JSON.parse(localStorage.getItem(CIRCLE_DONATION_ACTIVE_DAYS_KEY) || '[]');
                const days = Array.isArray(existing) ? existing.filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)) : [];
                if (!days.includes(today)) days.push(today);
                /* Keep only recent records; the list is used only to choose a first suggested amount. */
                const recentDays = [...new Set(days)].sort().slice(-60);
                localStorage.setItem(CIRCLE_DONATION_ACTIVE_DAYS_KEY, JSON.stringify(recentDays));
            } catch (_) {}
        }

        function hasSavedCircleLearningActivity() {
            const activityKeys = [
                'circle_v2_learn_progress_v2',
                'circle_v2_learn_course_stats_v1',
                'circle_v2_learn_notes_v1'
            ];
            for (const key of activityKeys) {
                try {
                    const raw = localStorage.getItem(key);
                    if (!raw) continue;
                    const value = JSON.parse(raw);
                    if (value && typeof value === 'object' && Object.keys(value).length > 0) return true;
                } catch (_) {}
            }
            return false;
        }

        function isEstablishedCircleDonationUser() {
            try {
                const registeredAt = Date.parse(localStorage.getItem('circle_v2_user_registered_at') || '');
                if (Number.isFinite(registeredAt) && Date.now() - registeredAt >= CIRCLE_DONATION_ESTABLISHED_DAYS * 86400000) {
                    return true;
                }
                const activeDays = JSON.parse(localStorage.getItem(CIRCLE_DONATION_ACTIVE_DAYS_KEY) || '[]');
                if (Array.isArray(activeDays) && new Set(activeDays).size >= 7) return true;
            } catch (_) {}
            /* Existing users predating the registration timestamp are treated as established
               when there is saved Learn progress, course activity, or a notes library. */
            return hasSavedCircleLearningActivity();
        }

        function getCircleDonationSavedAmount() {
            const raw = getPreference('circleDonationAmount', '');
            if (raw === '' || raw === null || raw === undefined) return null;
            const amount = Number(raw);
            return Number.isInteger(amount) && amount >= CIRCLE_DONATION_MIN_AMOUNT && amount <= CIRCLE_DONATION_MAX_AMOUNT ? amount : null;
        }

        function getCircleDonationInitialAmount() {
            const saved = getCircleDonationSavedAmount();
            if (saved !== null) return saved;
            return isEstablishedCircleDonationUser() ? CIRCLE_DONATION_ESTABLISHED_AMOUNT : CIRCLE_DONATION_DEFAULT_AMOUNT;
        }

        function saveCircleDonationAmount(amount) {
            try { setPreference('circleDonationAmount', String(amount)); } catch (_) {}
        }

        function buildCircleUpiUri(amount) {
            const numeric = Number(amount);
            const safeAmount = Math.max(CIRCLE_DONATION_MIN_AMOUNT, Math.min(CIRCLE_DONATION_MAX_AMOUNT, Math.round(Number.isFinite(numeric) ? numeric : CIRCLE_DONATION_DEFAULT_AMOUNT)));
            const params = new URLSearchParams({
                pa: CIRCLE_DONATION_UPI_ID,
                pn: CIRCLE_DONATION_PAYEE,
                am: String(safeAmount),
                cu: 'INR',
                tn: 'Support Circle AI'
            });
            return `upi://pay?${params.toString()}`;
        }

        // QRCode is bundled above, so generation is available without internet.
        function ensureQRCodeLibrary() {
            return window.QRCode
                ? Promise.resolve(window.QRCode)
                : Promise.reject(new Error('Bundled QRCode engine is unavailable'));
        }

        function renderDonationQr() {
            const qr = document.getElementById('donation-qr');
            if (!qr) return;
            qr.replaceChildren();
            const uri = buildCircleUpiUri(circleDonationAmount);

            if (window.QRCode) {
                const qrSize = Math.max(1, Math.floor(qr.clientWidth || 220));
                new QRCode(qr, {
                    text: uri,
                    width: qrSize,
                    height: qrSize,
                    colorDark: '#000000',
                    colorLight: '#ffffff',
                    correctLevel: QRCode.CorrectLevel.M
                });
            } else {
                const fallback = document.createElement('span');
                fallback.className = 'donation-qr-loading';
                fallback.setAttribute('role', 'status');
                fallback.setAttribute('aria-label', 'Loading QR');
                qr.appendChild(fallback);
            }
        }

        function updateDonationAmount(amount, options = {}) {
            const value = Math.round(Number(amount));
            if (!Number.isFinite(value) || value < CIRCLE_DONATION_MIN_AMOUNT || value > CIRCLE_DONATION_MAX_AMOUNT) return;
            if (circleDonationMinimumInputTimer) {
                clearTimeout(circleDonationMinimumInputTimer);
                circleDonationMinimumInputTimer = null;
            }
            circleDonationAmount = value;

            const presetButton = Array.from(document.querySelectorAll('.donation-amount-btn'))
                .find(button => Number(button.dataset.amount) === value);
            document.querySelectorAll('.donation-amount-btn').forEach(button => {
                button.classList.toggle('active', Number(button.dataset.amount) === value);
            });

            const custom = document.getElementById('donation-custom-amount');
            if (custom && !options.keepCustomValue) custom.value = presetButton ? '' : String(value);

            const amountText = `₹${value.toLocaleString('en-IN')}`;
            const selected = document.getElementById('donation-selected-amount');
            const pay = document.getElementById('donation-pay-btn');
            if (selected) selected.textContent = amountText;
            if (pay) pay.textContent = `Open UPI app to pay ${amountText}`;
            renderDonationQr();
            if (options.persist !== false) saveCircleDonationAmount(value);
        }

        function showDonationMaxLimitToast() {
            const name = String(userName || '').trim();
            const prefix = name ? `${name}, ` : '';
            showToast(`${prefix}thank you for your kindness 🫶 The maximum donation limit is ₹1,00,000.`, 5000);
        }

        function showDonationMinimumToast() {
            showToast('Satya, thank you for your kindness 🫶 The minimum donation amount is ₹10.', 5000);
        }

        function openDonationModal(fromNudge = false) {
            const modal = document.getElementById('donation-modal');
            if (!modal) return;
            closeMoreMenu();

            // Opening the donation window is an explicit action and consumes the
            // automatic donation reminder for this tab session.
            if (circleDonationNudgeTimer) {
                clearTimeout(circleDonationNudgeTimer);
                circleDonationNudgeTimer = null;
            }
            markDonationNudgeShownThisSession();

            if (circleDonationSupportEngagementTimer) {
                clearTimeout(circleDonationSupportEngagementTimer);
                circleDonationSupportEngagementTimer = null;
            }
            circleDonationSupportEngagementPending = Boolean(fromNudge);

            dismissDonationNudge();
            updateDonationAmount(getCircleDonationInitialAmount(), { persist: false });
            modal.classList.remove('hidden');
            void modal.offsetWidth;
            modal.classList.add('show');
            modal.setAttribute('aria-hidden', 'false');
            markCircleDonationActionThisSession();

            // Load the QR library only when the user opens Support Circle AI.
            ensureQRCodeLibrary().then(() => {
                if (modal.classList.contains('show')) renderDonationQr();
            }).catch(() => {
                const qr = document.getElementById('donation-qr');
                if (qr && modal.classList.contains('show')) {
                    qr.replaceChildren();
                    const fallback = document.createElement('div');
                    fallback.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;text-align:center;color:#111;font:600 11px Arial;padding:15px;box-sizing:border-box;';
                    fallback.textContent = 'QR could not load. Use the Open UPI app option instead.';
                    qr.appendChild(fallback);
                }
            });

            /* Count nudge-origin support interest only if the donation window remains open
               for five seconds. This is not payment verification. */
            if (fromNudge) {
                circleDonationSupportEngagementTimer = setTimeout(() => {
                    circleDonationSupportEngagementTimer = null;
                    if (!circleDonationSupportEngagementPending || !modal.classList.contains('show')) return;
                    try {
                        localStorage.setItem(
                            CIRCLE_DONATION_SUPPORT_COOLDOWN_KEY,
                            String(Date.now() + CIRCLE_DONATION_SUPPORT_COOLDOWN_MS)
                        );
                    } catch (_) {}
                    circleDonationSupportEngagementPending = false;
                }, CIRCLE_DONATION_SUPPORT_ENGAGEMENT_MS);
            }
        }

        function closeDonationModal() {
            const modal = document.getElementById('donation-modal');
            if (!modal) return;
            modal.classList.remove('show');
            modal.setAttribute('aria-hidden', 'true');

            /* Closing before the five-second threshold cancels engagement registration. */
            if (circleDonationSupportEngagementTimer) {
                clearTimeout(circleDonationSupportEngagementTimer);
                circleDonationSupportEngagementTimer = null;
            }
            circleDonationSupportEngagementPending = false;

            setTimeout(() => {
                if (!modal.classList.contains('show')) modal.classList.add('hidden');
                showCircleBundleNudgeIfPending();
            }, 250);
        }

        function dismissDonationNudge() {
            const nudge = document.getElementById('donation-reminder');
            if (!nudge) return;
            if (circleDonationNudgeTimer) {
                clearTimeout(circleDonationNudgeTimer);
                circleDonationNudgeTimer = null;
            }
            nudge.classList.remove('show');
            nudge.setAttribute('aria-hidden', 'true');
        }

        function markDonationNudgeShownThisSession() {
            try {
                sessionStorage.setItem(CIRCLE_DONATION_NUDGE_SESSION_KEY, 'true');
            } catch (_) {
                circleDonationNudgeShownFallback = true;
            }
        }

        function markCircleDonationActionThisSession() {
            try {
                sessionStorage.setItem(CIRCLE_DONATION_ACTION_SESSION_KEY, 'true');
            } catch (_) {
                circleDonationActionFallback = true;
            }
        }

        function migrateLegacyCircleDonationCooldown() {
            try {
                if (localStorage.getItem(CIRCLE_DONATION_COOLDOWN_MIGRATION_KEY) === 'true') return;
                const legacyUntil = Number(localStorage.getItem(CIRCLE_DONATION_LEGACY_SUPPORT_COOLDOWN_KEY) || 0);
                if (Number.isFinite(legacyUntil) && legacyUntil > 0) {
                    /* Older builds wrote 30 days immediately on click. Infer that click
                       timestamp and convert only the remaining portion of a 7-day cooldown. */
                    const legacySupportAt = legacyUntil - (30 * 24 * 60 * 60 * 1000);
                    const newUntil = legacySupportAt + CIRCLE_DONATION_SUPPORT_COOLDOWN_MS;
                    if (newUntil > Date.now()) {
                        localStorage.setItem(CIRCLE_DONATION_SUPPORT_COOLDOWN_KEY, String(newUntil));
                    }
                    localStorage.removeItem(CIRCLE_DONATION_LEGACY_SUPPORT_COOLDOWN_KEY);
                }
                localStorage.setItem(CIRCLE_DONATION_COOLDOWN_MIGRATION_KEY, 'true');
            } catch (_) {}
        }

        function shouldShowDonationNudgeForSession() {
            if (circleDonationNudgeShownFallback) return false;
            try {
                migrateLegacyCircleDonationCooldown();
                /* The automatic donation reminder is limited to one display per tab session. */
                if (sessionStorage.getItem(CIRCLE_DONATION_NUDGE_SESSION_KEY) === 'true') return false;
                const cooldownUntil = Number(localStorage.getItem(CIRCLE_DONATION_SUPPORT_COOLDOWN_KEY) || 0);
                if (Number.isFinite(cooldownUntil) && Date.now() < cooldownUntil) return false;
                if (Number.isFinite(cooldownUntil) && cooldownUntil > 0 && Date.now() >= cooldownUntil) {
                    localStorage.removeItem(CIRCLE_DONATION_SUPPORT_COOLDOWN_KEY);
                }
            } catch (_) {
                return !circleDonationNudgeShownFallback;
            }
            return true;
        }

        function isCircleBundleNudgeVisible() {
            const bundleNudge = document.getElementById('circle-bundle-nudge');
            return Boolean(bundleNudge && bundleNudge.classList.contains('show') &&
                bundleNudge.getAttribute('aria-hidden') !== 'true');
        }

        function deferDonationNudgeForBundle() {
            if (!circleReturningUser) return;
            /* Personalised support prompts use their own usage threshold and are not deferred here. */
            if (isCircleDonationPersonalizedModeReady()) return;

            const supportNudge = document.getElementById('donation-reminder');
            if (supportNudge && supportNudge.classList.contains('show')) {
                /* Pause an already-visible support banner so the two nudges never compete. */
                circleDonationNudgeWasVisibleBeforeBundle = true;
                supportNudge.classList.remove('show');
                supportNudge.setAttribute('aria-hidden', 'true');
            } else if (shouldShowDonationNudgeForSession()) {
                /* Hold a scheduled support banner until the notes banner is dismissed. */
                circleDonationNudgeDeferredByBundle = true;
            } else {
                return;
            }

            if (circleDonationNudgeTimer) {
                clearTimeout(circleDonationNudgeTimer);
                circleDonationNudgeTimer = null;
            }
        }

        function resumeDonationNudgeAfterBundleDismissal() {
            const restorePreviouslyVisible = circleDonationNudgeWasVisibleBeforeBundle;
            if (!circleDonationNudgeDeferredByBundle && !restorePreviouslyVisible) return;

            circleDonationNudgeDeferredByBundle = false;
            circleDonationNudgeWasVisibleBeforeBundle = false;
            if (!circleReturningUser) return;
            if (!restorePreviouslyVisible && !shouldShowDonationNudgeForSession()) return;

            if (circleDonationNudgeTimer) clearTimeout(circleDonationNudgeTimer);
            /* Wait five seconds after the notes banner closes before showing Support Circle AI. */
            circleDonationNudgeTimer = setTimeout(() => {
                circleDonationNudgeTimer = null;
                showDonationNudge(restorePreviouslyVisible);
            }, 5000);
        }

        function getCircleDonationDateKeyOffset(daysAgo) {
            const date = new Date();
            date.setHours(12, 0, 0, 0);
            date.setDate(date.getDate() - daysAgo);
            const y = date.getFullYear();
            const m = String(date.getMonth() + 1).padStart(2, '0');
            const d = String(date.getDate()).padStart(2, '0');
            return `${y}-${m}-${d}`;
        }

        function loadCircleDonationUsageData() {
            try {
                const parsed = JSON.parse(localStorage.getItem(CIRCLE_DONATION_USAGE_KEY) || '{}');
                const data = {};
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    Object.entries(parsed).forEach(([dateKey, seconds]) => {
                        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && Number.isFinite(Number(seconds)) && Number(seconds) >= 0) {
                            data[dateKey] = Number(seconds);
                        }
                    });
                }
                return data;
            } catch (_) {
                return {};
            }
        }

        function persistCircleDonationUsageData() {
            try {
                const cutoff = getCircleDonationDateKeyOffset(45);
                Object.keys(circleDonationUsageData).forEach(dateKey => {
                    if (dateKey < cutoff) delete circleDonationUsageData[dateKey];
                });
                localStorage.setItem(CIRCLE_DONATION_USAGE_KEY, JSON.stringify(circleDonationUsageData));
                circleDonationUsageLastPersistAt = Date.now();
            } catch (_) {}
        }

        function getCircleDonationUsageForDate(dateKey) {
            const value = Number(circleDonationUsageData[dateKey] || 0);
            return Number.isFinite(value) && value > 0 ? value : 0;
        }

        function getCircleDonationPersonalizedBaselineSeconds() {
            try {
                const trackingStart = Date.parse(localStorage.getItem(CIRCLE_DONATION_USAGE_TRACKING_STARTED_KEY) || '');
                if (!Number.isFinite(trackingStart) || Date.now() - trackingStart < CIRCLE_DONATION_PERSONALIZED_BASELINE_MS) {
                    return null;
                }

                /* Compare today's usage with this same weekday in each of the previous two weeks. */
                const previousWeekSeconds = getCircleDonationUsageForDate(getCircleDonationDateKeyOffset(7));
                const twoWeeksAgoSeconds = getCircleDonationUsageForDate(getCircleDonationDateKeyOffset(14));
                return (previousWeekSeconds + twoWeeksAgoSeconds) / 2;
            } catch (_) {
                return null;
            }
        }

        function getCircleDonationPersonalizedThresholdSeconds() {
            const baseline = getCircleDonationPersonalizedBaselineSeconds();
            if (baseline === null) return null;

            /* Choose the lower uplift (+25% or +5 minutes), with a 10-minute total-use floor. */
            return Math.max(
                CIRCLE_DONATION_PERSONALIZED_MIN_SECONDS,
                baseline + Math.min(baseline * 0.25, 5 * 60)
            );
        }

        function isCircleDonationPersonalizedModeReady() {
            return getCircleDonationPersonalizedBaselineSeconds() !== null;
        }

        function maybeOpenPersonalizedDonationWindow() {
            // Automatic personalized full-screen donation popups are disabled.
            // All automatic donation promotion now uses the single session-scoped reminder.
            return;
        }

        function recordCircleDonationUsageTick() {
            const now = Date.now();
            const lastTick = circleDonationUsageLastTick || now;
            circleDonationUsageLastTick = now;

            if (document.visibilityState !== 'hidden' && document.hasFocus && document.hasFocus() &&
                circleDonationUsageLastActivity > 0) {
                const activeUntil = Math.min(now, circleDonationUsageLastActivity + CIRCLE_DONATION_USAGE_IDLE_MS);
                const activeFrom = Math.max(lastTick, circleDonationUsageLastActivity);
                const activeMs = Math.max(0, activeUntil - activeFrom);
                if (activeMs > 0) {
                    const today = getCircleLocalDateKey();
                    circleDonationUsageData[today] = getCircleDonationUsageForDate(today) + activeMs / 1000;
                }
            }

            if (!circleDonationUsageLastPersistAt || now - circleDonationUsageLastPersistAt >= CIRCLE_DONATION_USAGE_PERSIST_MS) {
                persistCircleDonationUsageData();
            }
            maybeOpenPersonalizedDonationWindow();
        }

        function startCircleDonationUsageTracker() {
            if (circleDonationUsageTrackerStarted) return;
            if (localStorage.getItem('circle_v2_user_registered') !== 'true' || !String(userName || '').trim()) return;

            try {
                let trackingStartedAt = localStorage.getItem(CIRCLE_DONATION_USAGE_TRACKING_STARTED_KEY) || '';
                if (!Number.isFinite(Date.parse(trackingStartedAt))) {
                    trackingStartedAt = new Date().toISOString();
                    localStorage.setItem(CIRCLE_DONATION_USAGE_TRACKING_STARTED_KEY, trackingStartedAt);
                }
                circleDonationUsageData = loadCircleDonationUsageData();
                const today = getCircleLocalDateKey();
                if (!Object.prototype.hasOwnProperty.call(circleDonationUsageData, today)) {
                    circleDonationUsageData[today] = 0;
                    persistCircleDonationUsageData();
                }
            } catch (_) {
                return;
            }

            circleDonationUsageTrackerStarted = true;
            circleDonationUsageLastTick = Date.now();
            circleDonationUsageLastActivity = Date.now();

            const markActivity = () => {
                if (document.visibilityState !== 'hidden') circleDonationUsageLastActivity = Date.now();
            };
            ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll', 'input'].forEach(type => {
                document.addEventListener(type, markActivity, { passive: true, capture: true });
            });
            window.addEventListener('focus', markActivity);
            window.addEventListener('blur', () => {
                persistCircleDonationUsageData();
                circleDonationUsageLastTick = Date.now();
            });
            document.addEventListener('visibilitychange', () => {
                circleDonationUsageLastTick = Date.now();
                if (document.visibilityState === 'hidden') {
                    persistCircleDonationUsageData();
                } else {
                    markActivity();
                }
            });
            window.addEventListener('pagehide', persistCircleDonationUsageData);
            window.addEventListener('beforeunload', persistCircleDonationUsageData);

            circleDonationUsageTrackerTimer = setInterval(recordCircleDonationUsageTick, 1000);
        }

        function isCircleDonationPromptEligible() {
            return localStorage.getItem('circle_v2_user_registered') === 'true' && Boolean(String(userName || '').trim());
        }

        function showDonationNudge(restorePreviouslyVisible = false) {
            if (!isCircleDonationPromptEligible() || (!restorePreviouslyVisible && !shouldShowDonationNudgeForSession())) return;
            circleDonationNudgeTimer = null;
            /* Defensive guard: never stack the donation reminder over the notes banner. */
            if (isCircleBundleNudgeVisible()) {
                if (restorePreviouslyVisible) circleDonationNudgeWasVisibleBeforeBundle = true;
                else circleDonationNudgeDeferredByBundle = true;
                return;
            }

            const nudge = document.getElementById('donation-reminder');
            if (!nudge) return;

            /* Never stack the donation nudge over another modal or the profile reminder. */
            const profileReminder = document.getElementById('profile-reminder');
            const profileVisible = profileReminder && profileReminder.classList.contains('show');
            const donationModal = document.getElementById('donation-modal');
            const otherModalOpen = document.querySelector('.modal.show, .settings-modal.show, #profile-edit-modal.show, #profile-crop-modal.show');
            if (profileVisible || (otherModalOpen && otherModalOpen !== donationModal)) {
                circleDonationNudgeTimer = setTimeout(() => {
                    circleDonationNudgeTimer = null;
                    showDonationNudge(restorePreviouslyVisible);
                }, 2500);
                return;
            }

            markDonationNudgeShownThisSession();
            nudge.classList.add('show');
            nudge.setAttribute('aria-hidden', 'false');
        }

        function scheduleDonationNudge() {
            if (!isCircleDonationPromptEligible() || !shouldShowDonationNudgeForSession()) return;
            if (isCircleBundleNudgeVisible()) {
                circleDonationNudgeDeferredByBundle = true;
                if (circleDonationNudgeTimer) {
                    clearTimeout(circleDonationNudgeTimer);
                    circleDonationNudgeTimer = null;
                }
                return;
            }
            if (circleDonationNudgeTimer) clearTimeout(circleDonationNudgeTimer);
            circleDonationNudgeTimer = setTimeout(() => {
                circleDonationNudgeTimer = null;
                showDonationNudge();
            }, 7000);
        }

        function setupDonationUI() {
            const moreDonate = document.getElementById('more-donate');
            if (moreDonate) moreDonate.addEventListener('click', () => openDonationModal(false));

            const reminderAction = document.getElementById('donation-reminder-action');
            if (reminderAction) reminderAction.addEventListener('click', () => openDonationModal(true));
            const reminderClose = document.getElementById('donation-reminder-close');
            if (reminderClose) reminderClose.addEventListener('click', () => {
                dismissDonationNudge();
                markCircleDonationActionThisSession();
                showCircleBundleNudgeIfPending();
            });
            const modalClose = document.getElementById('donation-modal-close');
            if (modalClose) modalClose.addEventListener('click', closeDonationModal);

            document.querySelectorAll('.donation-amount-btn').forEach(button => {
                button.addEventListener('click', () => updateDonationAmount(button.dataset.amount));
            });

            const custom = document.getElementById('donation-custom-amount');
            if (custom) {
                /* Numeric keypad plus input filtering rejects signs, decimals and letters. */
                custom.addEventListener('beforeinput', event => {
                    if (event.data && /[^0-9]/.test(event.data) && event.inputType !== 'insertFromPaste') {
                        event.preventDefault();
                    }
                });

                custom.addEventListener('input', (event) => {
                    if (circleDonationMinimumInputTimer) {
                        clearTimeout(circleDonationMinimumInputTimer);
                        circleDonationMinimumInputTimer = null;
                    }

                    const raw = custom.value;
                    if (/[^0-9]/.test(raw)) {
                        custom.value = raw.replace(/[^0-9]/g, '');
                    }
                    const digits = custom.value;
                    if (digits === '') return; // Allow clearing the field while editing.
                    const value = Number(digits);
                    if (!Number.isFinite(value)) return;

                    if (value > CIRCLE_DONATION_MAX_AMOUNT) {
                        custom.value = String(CIRCLE_DONATION_MAX_AMOUNT);
                        updateDonationAmount(CIRCLE_DONATION_MAX_AMOUNT, { keepCustomValue: true });
                        showDonationMaxLimitToast();
                        return;
                    }

                    if (value < CIRCLE_DONATION_MIN_AMOUNT) {
                        // For normal typing, briefly allow the next digit so values
                        // such as 100 can be entered without the first digit becoming 10.
                        const completedReplacement = event.inputType === 'insertFromPaste' || event.inputType === 'insertReplacementText';
                        const clampMinimum = () => {
                            circleDonationMinimumInputTimer = null;
                            const currentValue = Number(custom.value);
                            if (custom.value.trim() !== '' && Number.isFinite(currentValue) && currentValue < CIRCLE_DONATION_MIN_AMOUNT) {
                                custom.value = String(CIRCLE_DONATION_MIN_AMOUNT);
                                updateDonationAmount(CIRCLE_DONATION_MIN_AMOUNT, { keepCustomValue: true });
                                showDonationMinimumToast();
                            }
                        };
                        if (completedReplacement) clampMinimum();
                        else circleDonationMinimumInputTimer = setTimeout(clampMinimum, 500);
                        return;
                    }

                    updateDonationAmount(value, { keepCustomValue: true });
                });

                custom.addEventListener('keydown', (event) => {
                    if (event.key !== 'Enter' || custom.value.trim() === '') return;
                    const value = Number(custom.value);
                    if (Number.isFinite(value) && value < CIRCLE_DONATION_MIN_AMOUNT) {
                        event.preventDefault();
                        if (circleDonationMinimumInputTimer) clearTimeout(circleDonationMinimumInputTimer);
                        circleDonationMinimumInputTimer = null;
                        custom.value = String(CIRCLE_DONATION_MIN_AMOUNT);
                        updateDonationAmount(CIRCLE_DONATION_MIN_AMOUNT, { keepCustomValue: true });
                        showDonationMinimumToast();
                    }
                });

                custom.addEventListener('blur', () => {
                    if (circleDonationMinimumInputTimer) {
                        clearTimeout(circleDonationMinimumInputTimer);
                        circleDonationMinimumInputTimer = null;
                    }
                    if (custom.value.trim() === '') return;
                    const value = Number(custom.value);
                    if (!Number.isFinite(value) || value < CIRCLE_DONATION_MIN_AMOUNT) {
                        custom.value = String(CIRCLE_DONATION_MIN_AMOUNT);
                        updateDonationAmount(CIRCLE_DONATION_MIN_AMOUNT, { keepCustomValue: true });
                        showDonationMinimumToast();
                    }
                });
            }

            const pay = document.getElementById('donation-pay-btn');
            if (pay) {
                pay.addEventListener('click', () => {
                    window.location.href = buildCircleUpiUri(circleDonationAmount);
                });
            }

        }

        /* =====================================================
         * CLIENT-SIDE PROTECTION DETERRENTS
         * These reduce casual copying/inspection. Browser-level
         * developer tools and source access cannot be technically
         * disabled by a web page.
         * ===================================================== */
        (function installClientProtectionDeterrents() {
            document.addEventListener('contextmenu', function(event) {
                event.preventDefault();
            }, { capture: true });

            document.addEventListener('dragstart', function(event) {
                event.preventDefault();
            }, { capture: true });

            document.addEventListener('selectstart', function(event) {
                const target = event.target;
                if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
                event.preventDefault();
            }, { capture: true });

            document.addEventListener('keydown', function(event) {
                const key = String(event.key || '').toLowerCase();
                const modifier = event.ctrlKey || event.metaKey;

                /* Common save / source / inspect shortcuts. */
                if (modifier && ['s', 'u', 'p'].includes(key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                const devtoolsCombo = event.shiftKey && ['i', 'j', 'c'].includes(key);
                const devtoolsMacCombo = event.altKey && ['i', 'j', 'c'].includes(key);
                const saveSourceCombo = ['s', 'u', 'p'].includes(key);
                const saveAsCombo = event.shiftKey && key === 's';

                if (key === 'f12' || (modifier && (devtoolsCombo || devtoolsMacCombo || saveSourceCombo || saveAsCombo))) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }, { capture: true });

            /* Prevent common Ctrl/Cmd + mouse-wheel browser zoom gestures. */
            window.addEventListener('wheel', function(event) {
                if (event.ctrlKey || event.metaKey) event.preventDefault();
            }, { passive: false, capture: true });

            /* Suppress Safari/iOS gesture zoom where the browser exposes it. */
            ['gesturestart', 'gesturechange', 'gestureend'].forEach(function(type) {
                document.addEventListener(type, function(event) {
                    event.preventDefault();
                }, { passive: false, capture: true });
            });

            /* Prevent Ctrl/Cmd +/-/= zoom shortcuts where the browser exposes the event. */
            window.addEventListener('keydown', function(event) {
                const key = String(event.key || '');
                if ((event.ctrlKey || event.metaKey) && ['+', '-', '=', '0'].includes(key)) {
                    event.preventDefault();
                }
            }, { capture: true });

            /* Additional common browser/devtools command variants. */
            window.addEventListener('keydown', function(event) {
                const key = String(event.key || '').toLowerCase();
                const modifier = event.ctrlKey || event.metaKey;
                const browserSource = modifier && key === 'u';
                const browserSave = modifier && (key === 's' || (event.shiftKey && key === 's'));
                const browserPrint = modifier && key === 'p';
                const chromeFirefoxDevTools = modifier && event.shiftKey && ['i', 'j', 'c'].includes(key);
                const macDevTools = event.metaKey && event.altKey && ['i', 'j', 'c'].includes(key);
                const devtoolsMenu = key === 'f12';

                if (browserSource || browserSave || browserPrint || chromeFirefoxDevTools || macDevTools || devtoolsMenu) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }, { capture: true });
        })();

        window.addEventListener('pagehide', function () { flushLearnNotesSave(); persistLearnProgress(); logLearnProgressToGoogleSheets('page_hidden'); });
        window.addEventListener('beforeunload', function () { flushLearnNotesSave(); persistLearnProgress(); logLearnProgressToGoogleSheets('page_unload'); });

    