
/**
 * Siam Harvest 3D
 * Application Entry Point
 */

import { AppBootstrap }
    from './core/app-bootstrap.js';

const app = new AppBootstrap();

function startApplication() {

    app.initialize();

}

if (document.readyState === 'loading') {

    document.addEventListener(
        'DOMContentLoaded',
        startApplication,
        { once: true }
    );

} else {

    startApplication();

}
