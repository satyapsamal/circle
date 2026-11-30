
        // Show a branded startup cover for returning students while the live
        // connection is verified and the Ask interface is prepared behind it.
        (function () {
            try {
                const hasReturningProfile = localStorage.getItem('circle_v2_user_registered') === 'true' &&
                    Boolean(localStorage.getItem('circle_v2_username')) &&
                    Boolean(localStorage.getItem('circle_v2_profile_photo_data_url')) &&
                    Boolean(localStorage.getItem('circle_v2_phone_number'));
                if (hasReturningProfile) {
                    document.documentElement.classList.add('circle-returning-startup');
                }
            } catch (_) {}
        })();
    