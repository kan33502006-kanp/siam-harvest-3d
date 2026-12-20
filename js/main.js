
/**
 * Siam Harvest 3D
 * Application Entry Point
 * Phase 11H-04.05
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

        const binding = await initializePlayerDataBinding();

        if (!binding.success) {
            console.warn(
                'PLAYER_DATA_BINDING_FAILED',
                binding.code
            );
            return;
        }

        console.info('PLAYER_DATA_BINDING_STARTED');

        try {
            const { initializeFarmScene } = await import(
                './ui/farm-scene.js'
            );

            const result = initializeFarmScene();

            if (result.success) {
                console.info(result.code);
            } else {
                console.warn(
                    'FARM_SCENE_FAILED',
                    result.code
                );
            }

        } catch {
            console.warn('FARM_SCENE_MODULE_FAILED');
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
