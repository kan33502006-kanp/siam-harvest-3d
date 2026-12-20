
/**
 * Siam Harvest 3D
 * Automatic Farm Startup R2
 */

import { AppBootstrap } from './core/app-bootstrap.js';

const VERSION = '11H-04.05-R2';

const app = new AppBootstrap();

let started = false;

function publish(stage, details = {}) {
    window.SH3D_FARM_BOOT = Object.freeze({
        version: VERSION,
        stage,
        ...details
    });

    console.info(
        'SH3D_FARM_BOOT',
        window.SH3D_FARM_BOOT
    );
}

async function startApplication() {
    if (started) return;

    started = true;

    publish('STARTING');

    try {
        await app.initialize();

        if (!app.initialized) {
            throw new Error('APP_INIT_FAILED');
        }

        const {
            playerDataBinding,
            initializePlayerDataBinding
        } = await import('./ui/player-data-binding.js');

        const binding =
            await initializePlayerDataBinding();

        if (!binding.success) {
            throw new Error(
                binding.code || 'BINDING_INIT_FAILED'
            );
        }

        const {
            farmScene,
            initializeFarmScene
        } = await import('./ui/farm-scene.js');

        const bridge = initializeFarmScene();

        if (
            !bridge.success ||
            !farmScene.getStatus().running
        ) {
            throw new Error(
                bridge.code || 'FARM_BRIDGE_INIT_FAILED'
            );
        }

        publish('BRIDGE_STARTED', {
            bridgeCode: bridge.code
        });

        const [
            { authUI },
            { gameState }
        ] = await Promise.all([
            import('./ui/auth-ui.js'),
            import('./core/game-state.js')
        ]);

        const context =
            authUI.getPlayerRuntimeContext();

        let recovery = 'NOT_REQUIRED';

        // Recover only when the HUD is ready
        // but the authorized snapshot is missing.
        if (
            context &&
            authUI.isPlayerRuntimeCurrent(context) &&
            playerDataBinding.getStatus().status === 'READY' &&
            !playerDataBinding.getStatus().loading
        ) {
            const snapshot = gameState.getSnapshot();

            if (
                !snapshot ||
                snapshot.userId !== context.userId
            ) {
                const result =
                    await playerDataBinding.refresh({
                        force: true
                    });

                recovery =
                    !authUI.isPlayerRuntimeCurrent(context)
                        ? 'CONTEXT_CHANGED'
                        : result?.success === true
                            ? 'SAFE_REFRESH_OK'
                            : result?.code ||
                              'SAFE_REFRESH_FAILED';
            }
        }

        publish('READY', {
            bridgeCode: bridge.code,
            recovery
        });

    } catch (error) {
        publish('ERROR', {
            code:
                error?.message ||
                'UNKNOWN_BOOT_ERROR'
        });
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
