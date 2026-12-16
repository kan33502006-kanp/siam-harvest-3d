
/**
 * Siam Harvest 3D
 * วิถีเกษตรไทย
 *
 * Application Entry Point
 * Version: 1.0.0-dev
 */

const APP_NAME = 'Siam Harvest 3D';
const APP_VERSION = '1.0.0-dev';

function initializeApp() {

    console.info(
        `${APP_NAME} ${APP_VERSION}`
    );

    console.info(
        'Application initialized.'
    );

    const loadingStatus =
        document.getElementById('loading-status');

    if (loadingStatus) {

        loadingStatus.textContent =
            'Frontend Structure Ready';

    }

}

if (document.readyState === 'loading') {

    document.addEventListener(
        'DOMContentLoaded',
        initializeApp,
        { once: true }
    );

} else {

    initializeApp();

}
