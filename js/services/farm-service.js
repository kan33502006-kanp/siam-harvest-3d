
/**
 * Siam Harvest 3D
 * Farm Service
 * Version: 1.0.0
 */

import { playerService }
    from './player-service.js';

import { sessionService }
    from './session-service.js';

import { logoutService }
    from './logout-service.js';


export class FarmService {

    constructor() {
        this.processing = false;
    }


    isProcessing() {
        return this.processing;
    }


    failure(code, message) {
        return {
            success: false,
            code,
            message
        };
    }


    isPositiveInteger(value) {
        return Number.isSafeInteger(value) &&
            value > 0;
    }


    isCoordinate(value) {
        return Number.isSafeInteger(value) &&
            value >= 0;
    }


    isValidId(value) {
        return typeof value === 'string' &&
            value.trim().length > 0;
    }


    isValidRotation(rotation) {
        return [0, 90, 180, 270]
            .includes(rotation);
    }


    getRotatedFootprint(
        width,
        depth,
        rotation = 0
    ) {

        if (
            !this.isPositiveInteger(width) ||
            !this.isPositiveInteger(depth) ||
            !this.isValidRotation(rotation)
        ) {
            return null;
        }

        const swapped =
            rotation === 90 ||
            rotation === 270;

        return Object.freeze({
            width: swapped ? depth : width,
            depth: swapped ? width : depth
        });

    }


    isWithinBounds(
        x,
        z,
        width,
        depth,
        gridWidth,
        gridDepth
    ) {

        return (

            this.isCoordinate(x) &&
            this.isCoordinate(z) &&

            this.isPositiveInteger(width) &&
            this.isPositiveInteger(depth) &&

            this.isPositiveInteger(gridWidth) &&
            this.isPositiveInteger(gridDepth) &&

            x <= gridWidth - width &&
            z <= gridDepth - depth

        );

    }


    rectanglesOverlap(a, b) {

        return (

            a.x < b.x + b.width &&
            a.x + a.width > b.x &&

            a.z < b.z + b.depth &&
            a.z + a.depth > b.z

        );

    }


    validateFarm(farm) {

        const errors = [];

        if (
            !farm ||
            typeof farm !== 'object' ||
            Array.isArray(farm)
        ) {
            return {
                valid: false,
                errors: ['FARM_MISSING']
            };
        }

        if (!this.isValidId(farm.id)) {
            errors.push('INVALID_FARM_ID');
        }

        if (
            typeof farm.farm_name !== 'string' ||
            !farm.farm_name.trim()
        ) {
            errors.push('INVALID_FARM_NAME');
        }

        if (
            !this.isPositiveInteger(
                farm.farm_level
            )
        ) {
            errors.push('INVALID_FARM_LEVEL');
        }

        if (
            !this.isPositiveInteger(
                farm.grid_width
            ) ||
            !this.isPositiveInteger(
                farm.grid_depth
            )
        ) {
            errors.push('INVALID_GRID_SIZE');
        }

        if (typeof farm.is_public !== 'boolean') {
            errors.push('INVALID_VISIBILITY');
        }

        return {
            valid: errors.length === 0,
            errors
        };

    }


    validatePlots(plots, farm) {

        const errors = [];

        if (!Array.isArray(plots)) {
            return {
                valid: false,
                errors: ['INVALID_PLOTS']
            };
        }

        if (!this.validateFarm(farm).valid) {
            return {
                valid: false,
                errors: ['INVALID_FARM']
            };
        }

        const ids = new Set();
        const numbers = new Set();
        const positions = new Set();

        for (const p of plots) {

            if (!p || typeof p !== 'object') {
                errors.push('INVALID_PLOT');
                continue;
            }

            if (
                !this.isValidId(p.id) ||
                ids.has(p.id)
            ) {
                errors.push('INVALID_PLOT_ID');
            }

            ids.add(p.id);

            if (
                !this.isPositiveInteger(
                    p.plot_number
                ) ||
                numbers.has(p.plot_number)
            ) {
                errors.push('INVALID_PLOT_NUMBER');
            }

            numbers.add(p.plot_number);

            if (
                !this.isWithinBounds(
                    p.grid_x,
                    p.grid_z,
                    1,
                    1,
                    farm.grid_width,
                    farm.grid_depth
                )
            ) {
                errors.push('PLOT_OUT_OF_BOUNDS');
            }

            const key =
                `${p.grid_x}:${p.grid_z}`;

            if (positions.has(key)) {
                errors.push('DUPLICATE_PLOT_POSITION');
            }

            positions.add(key);

            if (
                !['empty', 'growing', 'ready']
                    .includes(p.status)
            ) {
                errors.push('INVALID_PLOT_STATUS');
            }

            if (!this.isCoordinate(p.version)) {
                errors.push('INVALID_PLOT_VERSION');
            }

            if (
                typeof p.is_watered !== 'boolean'
            ) {
                errors.push('INVALID_WATER_STATE');
            }

            if (
                !Number.isSafeInteger(
                    p.remaining_seconds
                ) ||
                p.remaining_seconds < 0
            ) {
                errors.push('INVALID_REMAINING_TIME');
            }

            if (
                !Number.isFinite(p.growth_percent) ||
                p.growth_percent < 0 ||
                p.growth_percent > 100
            ) {
                errors.push('INVALID_GROWTH_PERCENT');
            }

            if (p.status === 'empty') {

                if (
                    p.crop_id !== null ||
                    p.planted_at !== null ||
                    p.ready_at !== null ||
                    p.watered_at !== null ||
                    p.is_watered !== false ||
                    p.remaining_seconds !== 0 ||
                    p.growth_percent !== 0
                ) {
                    errors.push('INVALID_EMPTY_PLOT');
                }

            } else {

                const planted =
                    Date.parse(p.planted_at);

                const ready =
                    Date.parse(p.ready_at);

                if (
                    !this.isValidId(p.crop_id) ||
                    !Number.isFinite(planted) ||
                    !Number.isFinite(ready) ||
                    ready < planted
                ) {
                    errors.push('INVALID_CROP_STATE');
                }

                if (
                    p.is_watered &&
                    !Number.isFinite(
                        Date.parse(p.watered_at)
                    )
                ) {
                    errors.push('INVALID_WATER_TIME');
                }

                if (
                    !p.is_watered &&
                    p.watered_at !== null
                ) {
                    errors.push('INVALID_WATER_TIME');
                }

                if (
                    p.status === 'ready' &&
                    (
                        p.remaining_seconds !== 0 ||
                        p.growth_percent !== 100
                    )
                ) {
                    errors.push('INVALID_READY_PLOT');
                }

            }

        }

        return {
            valid: errors.length === 0,
            errors
        };

    }


    validateBuildings(buildings, farm) {

        const errors = [];

        if (!Array.isArray(buildings)) {
            return {
                valid: false,
                errors: ['INVALID_BUILDINGS']
            };
        }

        if (!this.validateFarm(farm).valid) {
            return {
                valid: false,
                errors: ['INVALID_FARM']
            };
        }

        const ids = new Set();
        const rectangles = [];

        for (const b of buildings) {

            if (!b || typeof b !== 'object') {
                errors.push('INVALID_BUILDING');
                continue;
            }

            if (
                !this.isValidId(b.id) ||
                ids.has(b.id)
            ) {
                errors.push('INVALID_BUILDING_ID');
            }

            ids.add(b.id);

            if (
                !this.isValidId(b.building_id) ||
                !this.isValidId(b.building_code)
            ) {
                errors.push('INVALID_BUILDING_TYPE');
            }

            if (
                !this.isPositiveInteger(
                    b.building_level
                )
            ) {
                errors.push('INVALID_BUILDING_LEVEL');
            }

            if (
                ![
                    'active',
                    'constructing',
                    'upgrading'
                ].includes(b.status)
            ) {
                errors.push('INVALID_BUILDING_STATUS');
            }

            const footprint =
                this.getRotatedFootprint(
                    b.grid_width,
                    b.grid_depth,
                    b.rotation
                );

            if (!footprint) {
                errors.push('INVALID_FOOTPRINT');
                continue;
            }

            if (
                !this.isWithinBounds(
                    b.grid_x,
                    b.grid_z,
                    footprint.width,
                    footprint.depth,
                    farm.grid_width,
                    farm.grid_depth
                )
            ) {
                errors.push('BUILDING_OUT_OF_BOUNDS');
                continue;
            }

            const rectangle = {
                x: b.grid_x,
                z: b.grid_z,
                width: footprint.width,
                depth: footprint.depth
            };

            if (
                rectangles.some(r =>
                    this.rectanglesOverlap(
                        rectangle,
                        r
                    )
                )
            ) {
                errors.push('BUILDING_OVERLAP');
            }

            rectangles.push(rectangle);

        }

        return {
            valid: errors.length === 0,
            errors
        };

    }


    normalizeFarm(state, expectedUserId) {

        if (
            !this.isValidId(expectedUserId) ||
            state?.success !== true ||
            state?.profile?.id !== expectedUserId
        ) {
            return this.failure(
                'FARM_IDENTITY_MISMATCH',
                'ข้อมูลฟาร์มไม่ตรงกับบัญชีผู้เล่น'
            );
        }

        const farm = state.farm;

        const farmValidation =
            this.validateFarm(farm);

        if (!farmValidation.valid) {
            return {
                ...this.failure(
                    'INVALID_FARM',
                    'ข้อมูลฟาร์มไม่ถูกต้อง'
                ),
                errors: farmValidation.errors
            };
        }

        const plotValidation =
            this.validatePlots(
                state.plots,
                farm
            );

        const buildingValidation =
            this.validateBuildings(
                state.buildings,
                farm
            );

        const errors = [
            ...plotValidation.errors,
            ...buildingValidation.errors
        ];

        if (errors.length > 0) {
            return {
                ...this.failure(
                    'INVALID_FARM_OBJECTS',
                    'ข้อมูลวัตถุในฟาร์มไม่ถูกต้อง'
                ),
                errors
            };
        }

        const plots = state.plots.map(p =>
            Object.freeze({

                id: p.id,
                plotNumber: p.plot_number,

                x: p.grid_x,
                z: p.grid_z,

                width: 1,
                depth: 1,

                cropId: p.crop_id,
                cropCode: p.crop_code ?? null,
                cropName: p.crop_name ?? null,
                modelKey: p.model_key ?? null,

                status: p.status,

                plantedAt: p.planted_at,
                readyAt: p.ready_at,
                wateredAt: p.watered_at,

                isWatered: p.is_watered,

                remainingSeconds:
                    p.remaining_seconds,

                growthPercent:
                    p.growth_percent,

                version: p.version

            })
        );

        const buildings = state.buildings.map(b => {

            const footprint =
                this.getRotatedFootprint(
                    b.grid_width,
                    b.grid_depth,
                    b.rotation
                );

            return Object.freeze({

                id: b.id,
                buildingId: b.building_id,
                buildingCode: b.building_code,

                name: b.name_th ?? '',
                type: b.building_type ?? '',
                modelKey: b.model_key ?? null,

                x: b.grid_x,
                z: b.grid_z,

                baseWidth: b.grid_width,
                baseDepth: b.grid_depth,

                width: footprint.width,
                depth: footprint.depth,

                rotation: b.rotation,
                level: b.building_level,
                status: b.status,

                constructionStartedAt:
                    b.construction_started_at,

                constructionReadyAt:
                    b.construction_ready_at,

                remainingSeconds:
                    b.remaining_seconds

            });

        });

        const overlap = plots.some(p =>
            buildings.some(b =>
                this.rectanglesOverlap(p, b)
            )
        );

        if (overlap) {
            return this.failure(
                'FARM_OBJECT_OVERLAP',
                'แปลงปลูกทับซ้อนสิ่งปลูกสร้าง'
            );
        }

        return {

            success: true,
            code: 'FARM_NORMALIZED',

            farm: Object.freeze({

                id: farm.id,
                ownerId: expectedUserId,

                name: farm.farm_name.trim(),
                level: farm.farm_level,

                gridWidth: farm.grid_width,
                gridDepth: farm.grid_depth,

                isPublic: farm.is_public,

                plots: Object.freeze(plots),

                buildings:
                    Object.freeze(buildings)

            })

        };

    }


    getPlotById(farm, plotId) {

        return farm?.plots?.find(
            p => p.id === plotId
        ) ?? null;

    }


    getBuildingById(farm, buildingId) {

        return farm?.buildings?.find(
            b => b.id === buildingId
        ) ?? null;

    }


    getPlotsByStatus(farm, status) {

        return Object.freeze(

            (farm?.plots ?? []).filter(
                p => p.status === status
            )

        );

    }


    getObjectsAt(farm, x, z) {

        const cell = {
            x,
            z,
            width: 1,
            depth: 1
        };

        if (
            !farm ||
            !this.isWithinBounds(
                x,
                z,
                1,
                1,
                farm.gridWidth,
                farm.gridDepth
            )
        ) {
            return Object.freeze([]);
        }

        return Object.freeze(

            [
                ...farm.plots,
                ...farm.buildings
            ].filter(object =>
                this.rectanglesOverlap(
                    cell,
                    object
                )
            )

        );

    }


    getGridStatistics(farm) {

        const totalCells =
            farm.gridWidth * farm.gridDepth;

        const occupiedCells =

            farm.plots.length +

            farm.buildings.reduce(
                (sum, b) =>
                    sum + b.width * b.depth,
                0
            );

        return Object.freeze({

            totalCells,
            occupiedCells,

            freeCells:
                totalCells - occupiedCells,

            occupancyPercent:
                Math.round(
                    occupiedCells /
                    totalCells * 10000
                ) / 100

        });

    }


    checkPlacement(farm, candidate) {

        if (!farm || !candidate) {
            return this.failure(
                'INVALID_PLACEMENT',
                'ข้อมูลตำแหน่งไม่ถูกต้อง'
            );
        }

        const footprint =
            this.getRotatedFootprint(
                candidate.width,
                candidate.depth,
                candidate.rotation ?? 0
            );

        if (!footprint) {
            return this.failure(
                'INVALID_FOOTPRINT',
                'ขนาดหรือมุมหมุนไม่ถูกต้อง'
            );
        }

        const rectangle = {

            x: candidate.x,
            z: candidate.z,

            width: footprint.width,
            depth: footprint.depth

        };

        if (
            !this.isWithinBounds(
                rectangle.x,
                rectangle.z,
                rectangle.width,
                rectangle.depth,
                farm.gridWidth,
                farm.gridDepth
            )
        ) {
            return this.failure(
                'OUT_OF_BOUNDS',
                'ตำแหน่งเกินขอบเขตฟาร์ม'
            );
        }

        if (
            farm.plots.some(p =>
                this.rectanglesOverlap(
                    rectangle,
                    p
                )
            )
        ) {
            return this.failure(
                'PLOT_COLLISION',
                'ตำแหน่งทับซ้อนแปลงปลูก'
            );
        }

        if (
            farm.buildings.some(b =>
                this.rectanglesOverlap(
                    rectangle,
                    b
                )
            )
        ) {
            return this.failure(
                'BUILDING_COLLISION',
                'ตำแหน่งทับซ้อนสิ่งปลูกสร้าง'
            );
        }

        return {

            success: true,
            code: 'PLACEMENT_AVAILABLE',

            footprint:
                Object.freeze(rectangle)

        };

    }


    async getFarm() {

        if (this.processing) {
            return this.failure(
                'FARM_REQUEST_IN_PROGRESS',
                'ระบบกำลังโหลดข้อมูลฟาร์ม'
            );
        }

        this.processing = true;

        try {

            const generation =
                logoutService.getGeneration();

            const session =
                await sessionService.checkSession();

            if (!session.success) {
                return this.failure(
                    session.code,
                    session.message
                );
            }

            if (
                !session.authenticated ||
                !session.userId
            ) {
                return this.failure(
                    'AUTH_REQUIRED',
                    'กรุณาเข้าสู่ระบบก่อน'
                );
            }

            if (
                !logoutService.isGenerationCurrent(
                    generation
                )
            ) {
                return this.failure(
                    'FARM_REQUEST_CANCELLED',
                    'สถานะบัญชีเปลี่ยนแปลง'
                );
            }

            const result =
                await playerService.loadGameState();

            if (!result.success) {
                return this.failure(
                    result.code,
                    result.message
                );
            }

            if (
                result.userId !== session.userId ||
                result.gameState?.profile?.id !==
                    session.userId
            ) {
                return this.failure(
                    'FARM_IDENTITY_MISMATCH',
                    'ข้อมูลฟาร์มไม่ตรงกับบัญชี'
                );
            }

            const current =
                await sessionService.checkSession();

            if (
                !current.success ||
                !current.authenticated ||
                current.userId !== session.userId ||
                !logoutService.isGenerationCurrent(
                    generation
                )
            ) {
                return this.failure(
                    'FARM_REQUEST_CANCELLED',
                    'สถานะบัญชีเปลี่ยนแปลง'
                );
            }

            const normalized =
                this.normalizeFarm(
                    result.gameState,
                    session.userId
                );

            if (!normalized.success) {
                return normalized;
            }

            return {

                success: true,
                code: 'FARM_LOADED',

                farm: normalized.farm,

                serverTime:
                    result.gameState.server_time

            };

        } catch {

            return this.failure(
                'FARM_LOAD_FAILED',
                'ไม่สามารถโหลดข้อมูลฟาร์มได้'
            );

        } finally {

            this.processing = false;

        }

    }

}


export const farmService =
    new FarmService();
