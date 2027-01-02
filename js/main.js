/** Siam Harvest 3D — 12D-02B */

import { AppBootstrap } from './core/app-bootstrap.js';

const VERSION = '12D-02B';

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

const SELECTION_MODULE =
    './ui/farm-selection.js?v=11H-04.07-A-R1';

const PANEL_MODULE =
    './ui/farm-object-panel.js?v=11H-04.07-B-R2';

const PICKER_MODULE =
    './ui/farm-crop-picker.js?v=11H-04.07-C-R1';

const PLANTING_MODULE =
    './ui/farm-actions-drag.js?v=11H-04.07-E-R6';

const WATERING_MODULE =
    './ui/farm-actions-drag.js?v=11H-04.07-E-R6';

const INVENTORY_MODULE =
    './ui/farm-inventory.js?v=11H-04.07-F-R1';

const MARKET_MODULE =
    './ui/farm-market.js?v=11H-04.07-G-R1';

const PROGRESSION_MODULE =
    './ui/farm-progression.js?v=11H-04.07-H-R2';

const CONSTRUCTION_MODULE =
    './ui/farm-construction.js?v=12D-R4';

const BUILDING_WORLD_MODULE =
    './ui/farm-building-world.js?v=12D-02B';

const app = new AppBootstrap();

let started = false;

const absolute = path =>
    new URL(path,import.meta.url).href;

function publish(stage,details={}) {

    window.SH3D_FARM_BOOT = Object.freeze({

        version:VERSION,

        farmModule:absolute(FARM_SCENE_MODULE),

        environmentModule:absolute(ENVIRONMENT_MODULE),

        cropModule:absolute(CROP_MODULE),

        waterModule:absolute(WATER_MODULE),

        ambientModule:absolute(AMBIENT_MODULE),

        graphicsModule:absolute(GRAPHICS_MODULE),

        selectionModule:absolute(SELECTION_MODULE),

        panelModule:absolute(PANEL_MODULE),

        pickerModule:absolute(PICKER_MODULE),

        plantingModule:absolute(PLANTING_MODULE),

        wateringModule:absolute(WATERING_MODULE),

        inventoryModule:absolute(INVENTORY_MODULE),

        marketModule:absolute(MARKET_MODULE),

        progressionModule:absolute(PROGRESSION_MODULE),

        constructionModule:absolute(CONSTRUCTION_MODULE),

        buildingWorldModule:absolute(BUILDING_WORLD_MODULE),

        stage,

        ...details

    });

    console.info(

        'SH3D_FARM_BOOT',

        window.SH3D_FARM_BOOT

    );

}

async function startOptional(
    path,
    method,
    label,
    args
) {

    let result = {

        success:false,

        code:label+'_IMPORT_FAILED'

    };

    try {

        const mod = await import(path);

        result = mod[method](...args);

    } catch (error) {

        console.error(

            'SH3D_'+label+'_IMPORT',

            error

        );

    }

    if (!result.success){

        console.error(

            'SH3D_'+label+'_START',

            result.code

        );

    }

    return result;

}

async function startApplication() {

    if (started) return;

    started = true;

    publish('STARTING');

    try {

        await app.initialize();

        if (!app.initialized){

            throw new Error('APP_INIT_FAILED');

        }

        const {

            playerDataBinding,

            initializePlayerDataBinding

        } = await import('./ui/player-data-binding.js');

        const binding =
            await initializePlayerDataBinding();

        if (!binding.success){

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

            !bridge.success||

            !farmScene.getStatus().running

        ){

            throw new Error(

                bridge.code||

                'FARM_BRIDGE_INIT_FAILED'

            );

        }

        publish('BRIDGE_STARTED',{

            bridgeCode:bridge.code

        });

        const [{authUI},{gameState}] =
            await Promise.all([

                import('./ui/auth-ui.js'),

                import('./core/game-state.js')

            ]);

        const args = [

            farmScene,

            gameState,

            authUI

        ];

        const environment = await startOptional(

            ENVIRONMENT_MODULE,

            'initializeFarmEnvironment',

            'ENVIRONMENT',

            args

        );

        const crops = await startOptional(

            CROP_MODULE,

            'initializeFarmCrops',

            'CROP',

            args

        );

        const water = await startOptional(

            WATER_MODULE,

            'initializeFarmWater',

            'WATER',

            args

        );

        const ambient = await startOptional(

            AMBIENT_MODULE,

            'initializeFarmAmbient',

            'AMBIENT',

            args

        );

        const graphics = await startOptional(

            GRAPHICS_MODULE,

            'initializeFarmGraphics',

            'GRAPHICS',

            args

        );

        const selection = await startOptional(

            SELECTION_MODULE,

            'initializeFarmSelection',

            'SELECTION',

            args

        );

        const instantModule =
            await import(PLANTING_MODULE);

        const instant =
            instantModule.createInstantFarmProjection(

                farmScene,

                gameState,

                authUI,

                playerDataBinding

            );

        const interactionArgs = [

            instant.farm,

            instant.game,

            authUI

        ];

        const panel = selection.success

            ? await startOptional(

                PANEL_MODULE,

                'initializeFarmObjectPanel',

                'OBJECT_PANEL',

                [

                    ...interactionArgs,

                    await import(SELECTION_MODULE)

                ]

            )

            : {

                success:false,

                code:'SELECTION_NOT_READY'

            };

        const picker = panel.success

            ? await startOptional(

                PICKER_MODULE,

                'initializeFarmCropPicker',

                'CROP_PICKER',

                [

                    ...interactionArgs,

                    await import(SELECTION_MODULE)

                ]

            )

            : {

                success:false,

                code:'OBJECT_PANEL_NOT_READY'

            };

        const planting = picker.success

            ? await startOptional(

                PLANTING_MODULE,

                'initializeFarmPlanting',

                'PLANTING',

                [

                    ...interactionArgs,

                    await import(SELECTION_MODULE),

                    await import(PICKER_MODULE),

                    playerDataBinding

                ]

            )

            : {

                success:false,

                code:'CROP_PICKER_NOT_READY'

            };

        const watering = planting.success

            ? await startOptional(

                WATERING_MODULE,

                'initializeFarmWatering',

                'WATERING',

                [

                    ...interactionArgs,

                    await import(SELECTION_MODULE),

                    playerDataBinding,

                    await import(PLANTING_MODULE)

                ]

            )

            : {

                success:false,

                code:'PLANTING_NOT_READY'

            };

        const plotSeed = watering.success

            ? await startOptional(

                PLANTING_MODULE,

                'initializeFarmPlotSeedDrag',

                'PLOT_SEED_DRAG',

                []

            )

            : {

                success:false,

                code:'WATERING_NOT_READY'

            };

        const inventory = plotSeed.success

            ? await startOptional(

                INVENTORY_MODULE,

                'initializeFarmInventory',

                'INVENTORY',

                [

                    ...interactionArgs,

                    await import(SELECTION_MODULE)

                ]

            )

            : {

                success:false,

                code:'PLOT_SEED_NOT_READY'

            };

        const market = inventory.success

            ? await startOptional(

                MARKET_MODULE,

                'initializeFarmMarket',

                'MARKET',

                [

                    farmScene,

                    gameState,

                    authUI,

                    playerDataBinding,

                    instantModule,

                    instant.farm,

                    await import(SELECTION_MODULE)

                ]

            )

            : {

                success:false,

                code:'INVENTORY_NOT_READY'

            };

        const progression = market.success

            ? await startOptional(

                PROGRESSION_MODULE,

                'initializeFarmProgression',

                'PROGRESSION',

                [

                    farmScene,

                    gameState,

                    authUI,

                    await import(PICKER_MODULE)

                ]

            )

            : {

                success:false,

                code:'MARKET_NOT_READY'

            };

        const construction = progression.success

            ? await startOptional(

                CONSTRUCTION_MODULE,

                'initializeFarmConstruction',

                'CONSTRUCTION',

                [

                    farmScene,

                    gameState,

                    authUI,

                    await import(SELECTION_MODULE),

                    instantModule

                ]

            )

            : {

                success:false,

                code:'PROGRESSION_NOT_READY'

            };

        const buildingWorld = await startOptional(

            BUILDING_WORLD_MODULE,

            'initializeFarmBuildingWorld',

            'BUILDING_WORLD',

            args

        );

        const context =
            authUI.getPlayerRuntimeContext();

        let recovery = 'NOT_REQUIRED';

        if (

            context&&

            authUI.isPlayerRuntimeCurrent(context)&&

            playerDataBinding.getStatus().status==='READY'&&

            !playerDataBinding.getStatus().loading

        ) {

            const snapshot = gameState.getSnapshot();

            if (

                !snapshot||

                snapshot.userId!==context.userId

            ) {

                const result =
                    await playerDataBinding.refresh({

                        force:true

                    });

                recovery =

                    !authUI.isPlayerRuntimeCurrent(context)

                    ? 'CONTEXT_CHANGED'

                    : result?.success===true

                        ? 'SAFE_REFRESH_OK'

                        : result?.code||

                            'SAFE_REFRESH_FAILED';

            }

        }

        publish('READY',{

            bridgeCode:bridge.code,

            recovery,

            environmentCode:environment.code,

            cropCode:crops.code,

            waterCode:water.code,

            ambientCode:ambient.code,

            graphicsCode:graphics.code,

            selectionCode:selection.code,

            panelCode:panel.code,

            pickerCode:picker.code,

            plantingCode:planting.code,

            wateringCode:watering.code,

            plotSeedCode:plotSeed.code,

            inventoryCode:inventory.code,

            marketCode:market.code,

            progressionCode:progression.code,

            constructionCode:construction.code,

            buildingWorldCode:buildingWorld.code

        });

    } catch (error) {

        publish('ERROR',{

            code:error?.message||

                'UNKNOWN_BOOT_ERROR'

        });

    }

}

if (document.readyState==='loading') {

    document.addEventListener(

        'DOMContentLoaded',

        startApplication,

        {once:true}

    );

} else {

    void startApplication();

}