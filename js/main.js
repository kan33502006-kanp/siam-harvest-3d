/**
 * Siam Harvest 3D
 * Automatic Farm Startup
 * 11H-04.06-I-R1
 */

import { AppBootstrap } from './core/app-bootstrap.js';

const VERSION = '11H-04.06-I-R1';

const FARM_SCENE_MODULE =
    './ui/farm-scene.js?v=11H-04.06-D-R1';

const ENVIRONMENT_MODULE =
    './ui/farm-environment.js?v=11H-04.06-E-R1';

const CROP_MODULE =
    './ui/farm-crops.js?v=11H-04.06-F-R1';

const WATER_MODULE =
    './ui/farm-water.js?v=11H-04.06-G-R1';

const AMBIENT_MODULE =
    './ui/farm-ambient.js?v=11H-04.06-H-R1';

const GRAPHICS_MODULE =
    './ui/farm-graphics.js?v=11H-04.06-I-R1';

const app = new AppBootstrap();

let started = false;

function publish(stage, details = {}) {

    window.SH3D_FARM_BOOT = Object.freeze({

        version: VERSION,

        farmModule: new URL(
            FARM_SCENE_MODULE,
            import.meta.url
        ).href,

        environmentModule: new URL(
            ENVIRONMENT_MODULE,
            import.meta.url
        ).href,

        cropModule: new URL(
            CROP_MODULE,
            import.meta.url
        ).href,

        waterModule: new URL(
            WATER_MODULE,
            import.meta.url
        ).href,

        ambientModule: new URL(
            AMBIENT_MODULE,
            import.meta.url
        ).href,

        graphicsModule: new URL(
            GRAPHICS_MODULE,
            import.meta.url
        ).href,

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
                binding.code ||
                'BINDING_INIT_FAILED'
            );
        }

        const {
            farmScene,
            initializeFarmScene

        } = await import(FARM_SCENE_MODULE);

        const bridge = initializeFarmScene();

        if (
            !bridge.success ||
            !farmScene.getStatus().running
        ) {

            throw new Error(
                bridge.code ||
                'FARM_BRIDGE_INIT_FAILED'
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

        let environment = {

            success: false,

            code: 'ENVIRONMENT_IMPORT_FAILED'

        };

        try {

            const { initializeFarmEnvironment } =
                await import(ENVIRONMENT_MODULE);

            environment =
                initializeFarmEnvironment(
                    farmScene,
                    gameState,
                    authUI
                );

        } catch (error) {

            console.error(
                'SH3D_ENVIRONMENT_IMPORT',
                error
            );
        }

        if (!environment.success) {

            console.error(
                'SH3D_ENVIRONMENT_START',
                environment.code
            );
        }

        let crops = {

            success: false,

            code: 'CROP_IMPORT_FAILED'

        };

        try {

            const { initializeFarmCrops } =
                await import(CROP_MODULE);

            crops = initializeFarmCrops(
                farmScene,
                gameState,
                authUI
            );

        } catch (error) {

            console.error(
                'SH3D_CROP_IMPORT',
                error
            );
        }

        if (!crops.success) {

            console.error(
                'SH3D_CROP_START',
                crops.code
            );
        }

        let water = {

            success: false,

            code: 'WATER_IMPORT_FAILED'

        };

        try {

            const { initializeFarmWater } =
                await import(WATER_MODULE);

            water = initializeFarmWater(
                farmScene,
                gameState,
                authUI
            );

        } catch (error) {

            console.error(
                'SH3D_WATER_IMPORT',
                error
            );
        }

        if (!water.success) {

            console.error(
                'SH3D_WATER_START',
                water.code
            );
        }

        let ambient = {

            success: false,

            code: 'AMBIENT_IMPORT_FAILED'

        };

        try {

            const { initializeFarmAmbient } =
                await import(AMBIENT_MODULE);

            ambient = initializeFarmAmbient(
                farmScene,
                gameState,
                authUI
            );

        } catch (error) {

            console.error(
                'SH3D_AMBIENT_IMPORT',
                error
            );
        }

        if (!ambient.success) {

            console.error(
                'SH3D_AMBIENT_START',
                ambient.code
            );
        }

        let graphics = {

            success: false,

            code: 'GRAPHICS_IMPORT_FAILED'

        };

        try {

            const { initializeFarmGraphics } =
                await import(GRAPHICS_MODULE);

            graphics = initializeFarmGraphics(
                farmScene,
                gameState,
                authUI
            );

        } catch (error) {

            console.error(
                'SH3D_GRAPHICS_IMPORT',
                error
            );
        }

        if (!graphics.success) {

            console.error(
                'SH3D_GRAPHICS_START',
                graphics.code
            );
        }

        const context =
            authUI.getPlayerRuntimeContext();

        let recovery = 'NOT_REQUIRED';

        if (

            context &&

            authUI.isPlayerRuntimeCurrent(context) &&

            playerDataBinding.getStatus().status === 'READY' &&

            !playerDataBinding.getStatus().loading
        ) {

            const snapshot =
                gameState.getSnapshot();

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

            recovery,

            environmentCode: environment.code,

            cropCode: crops.code,

            waterCode: water.code,

            ambientCode: ambient.code,

            graphicsCode: graphics.code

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