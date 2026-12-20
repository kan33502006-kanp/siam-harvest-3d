
/**
 * Siam Harvest 3D - Application Entry Point
 * Phase 11H-04.04-D
 */
import { AppBootstrap } from './core/app-bootstrap.js';

const app = new AppBootstrap();

async function startApplication() {
    await app.initialize();

    if (!app.initialized) return;

    try {
        const { initializePlayerDataBinding } = await import(
            './ui/player-data-binding.js'
        );

        const result = await initializePlayerDataBinding();

        if (result.success) {
            console.info('PLAYER_DATA_BINDING_STARTED');
        } else {
            console.warn(
                'PLAYER_DATA_BINDING_FAILED',
                result.code
            );
        }

    } catch {
        console.warn('PLAYER_DATA_BINDING_FAILED');
    }
}

if (document.readyState === 'loading') {
    document.addEventListener(
        'DOMContentLoaded',
        startApplication,
        { once: true }
    );
} else {
    void startApplication();
}
