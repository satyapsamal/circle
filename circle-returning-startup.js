
        // Show an immediate branded startup cover for returning students while
        // their saved profile photo is checked. This avoids a blank 2–3 second pause.
        (function () {
            try {
                const hasReturningProfile = localStorage.getItem('circle_v2_user_registered') === 'true' &&
                    Boolean(localStorage.getItem('circle_v2_username')) &&
                    Boolean(localStorage.getItem('circle_v2_profile_photo_data_url')) &&
                    Boolean(localStorage.getItem('circle_v2_phone_number'));
                if (hasReturningProfile) {
                    // Start the returning-user splash clock before the main UI begins loading.
                    window.__circleReturningStartupStartedAt = performance.now();
                    document.documentElement.classList.add('circle-returning-startup');
                }
            } catch (_) {}
        })();
    