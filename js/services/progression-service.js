
/**
 * Siam Harvest 3D
 * Level & EXP Progression Service
 * Version: 1.0.0
 *
 * Read-only progression management.
 * Server remains authoritative.
 */

import { gameState }
    from '../core/game-state.js';

import { authService }
    from './auth-service.js';

import { getSupabaseClient }
    from './supabase-client.js';


export const MAX_PLAYER_LEVEL = 100;


export class ProgressionService {

    constructor({

        state = gameState,
        auth = authService,
        clientProvider = getSupabaseClient

    } = {}) {

        this.state = state;
        this.auth = auth;
        this.clientProvider = clientProvider;

    }


    failure(code, message) {

        return {
            success: false,
            code,
            message
        };

    }


    isAmount(value) {

        return Number.isSafeInteger(value) &&
            value >= 0;

    }


    isLevel(value) {

        return Number.isSafeInteger(value) &&
            value >= 1 &&
            value <= MAX_PLAYER_LEVEL;

    }


    normalizeProgression(snapshot) {

        const profile = snapshot?.profile;
        const farm = snapshot?.farm;

        if (
            !snapshot ||
            typeof snapshot.userId !== 'string' ||
            !snapshot.userId ||
            !profile ||
            !this.isLevel(profile.level) ||
            !this.isAmount(profile.exp)
        ) {

            return this.failure(
                'INVALID_PROGRESSION_STATE',
                'ข้อมูลระดับผู้เล่นไม่ถูกต้อง'
            );

        }

        const farmLevel =
            farm?.farmLevel ?? farm?.farm_level;

        if (
            farmLevel !== undefined &&
            farmLevel !== profile.level
        ) {

            return this.failure(
                'FARM_LEVEL_MISMATCH',
                'ระดับฟาร์มไม่ตรงกับระดับผู้เล่น'
            );

        }

        return {

            success: true,

            progression: Object.freeze({

                userId: snapshot.userId,

                level: profile.level,

                totalExp: profile.exp,

                maxLevel: MAX_PLAYER_LEVEL,

                isMaxLevel:
                    profile.level === MAX_PLAYER_LEVEL

            })

        };

    }


    getProgression() {

        const snapshot =
            this.state.getSnapshot();

        if (!snapshot) {

            return this.failure(
                'PROGRESSION_NOT_LOADED',
                'กรุณาโหลดข้อมูลผู้เล่นก่อน'
            );

        }

        return this.normalizeProgression(snapshot);

    }


    async load({ force = false } = {}) {

        try {

            const result =
                await this.state.load({ force });

            if (!result.success) {

                return this.failure(
                    result.code,
                    result.message
                );

            }

            const current =
                this.state.getSnapshot();

            if (
                !current ||
                current !== result.snapshot
            ) {

                return this.failure(
                    'PROGRESSION_REQUEST_CANCELLED',
                    'สถานะเกมหรือบัญชีเปลี่ยนแปลง'
                );

            }

            const normalized =
                this.normalizeProgression(current);

            if (!normalized.success) {

                return normalized;

            }

            return {

                ...normalized,

                code: 'PROGRESSION_LOADED',

                source: result.source

            };

        } catch {

            return this.failure(
                'PROGRESSION_LOAD_FAILED',
                'ไม่สามารถโหลดข้อมูลระดับผู้เล่นได้'
            );

        }

    }


    async refresh() {

        return this.load({ force: true });

    }


    normalizeLevelMaster(rows) {

        if (
            !Array.isArray(rows) ||
            rows.length !== MAX_PLAYER_LEVEL
        ) {

            return this.failure(
                'INVALID_LEVEL_MASTER',
                'ข้อมูลระดับผู้เล่นไม่ครบถ้วน'
            );

        }

        const sorted = [...rows].sort(
            (a, b) => a?.level - b?.level
        );

        const levels = [];

        let previousExp = -1;

        for (let i = 0; i < sorted.length; i++) {

            const row = sorted[i];

            if (
                !row ||
                row.level !== i + 1 ||
                !this.isAmount(row.required_exp) ||
                !this.isAmount(row.reward_coins) ||
                !this.isAmount(row.reward_gems) ||
                row.required_exp <= previousExp ||
                (
                    i === 0 &&
                    (
                        row.required_exp !== 0 ||
                        row.reward_coins !== 0 ||
                        row.reward_gems !== 0
                    )
                )
            ) {

                return this.failure(
                    'INVALID_LEVEL_MASTER',
                    'พบข้อมูลระดับหรือรางวัลผิดปกติ'
                );

            }

            levels.push(Object.freeze({

                level: row.level,

                requiredExp: row.required_exp,

                rewardCoins: row.reward_coins,

                rewardGems: row.reward_gems

            }));

            previousExp = row.required_exp;

        }

        return {

            success: true,

            levels: Object.freeze(levels)

        };

    }


    validateLevels(levels) {

        if (!Array.isArray(levels)) {

            return this.failure(
                'INVALID_LEVEL_MASTER',
                'ข้อมูลระดับผู้เล่นไม่ถูกต้อง'
            );

        }

        return this.normalizeLevelMaster(

            levels.map(row => ({

                level: row?.level,

                required_exp: row?.requiredExp,

                reward_coins: row?.rewardCoins,

                reward_gems: row?.rewardGems

            }))

        );

    }


    calculateProgress(totalExp, levels) {

        if (!this.isAmount(totalExp)) {

            return this.failure(
                'INVALID_EXP',
                'จำนวน EXP ไม่ถูกต้อง'
            );

        }

        const validated =
            this.validateLevels(levels);

        if (!validated.success) {

            return validated;

        }

        const master = validated.levels;

        let index = 0;

        for (let i = 0; i < master.length; i++) {

            if (totalExp >= master[i].requiredExp) {

                index = i;

            } else {

                break;

            }

        }

        const current = master[index];

        const next = master[index + 1] ?? null;

        const isMaxLevel = next === null;

        const expIntoLevel =
            totalExp - current.requiredExp;

        const expRequiredForLevel = next

            ? next.requiredExp - current.requiredExp

            : null;

        const expRemaining = next

            ? next.requiredExp - totalExp

            : 0;

        const progressPercent = next

            ? Number(
                (
                    expIntoLevel /
                    expRequiredForLevel * 100
                ).toFixed(2)
            )

            : 100;

        return {

            success: true,

            progress: Object.freeze({

                level: current.level,

                totalExp,

                currentLevelExp:
                    current.requiredExp,

                nextLevelExp:
                    next?.requiredExp ?? null,

                nextLevel:
                    next?.level ?? null,

                expIntoLevel,

                expRequiredForLevel,

                expRemaining,

                progressPercent,

                isMaxLevel,

                nextReward: next

                    ? Object.freeze({

                        coins: next.rewardCoins,

                        gems: next.rewardGems

                    })

                    : null

            })

        };

    }


    getCurrentProgress(levels) {

        const current = this.getProgression();

        if (!current.success) {

            return current;

        }

        const calculated =
            this.calculateProgress(
                current.progression.totalExp,
                levels
            );

        if (!calculated.success) {

            return calculated;

        }

        if (
            calculated.progress.level !==
                current.progression.level
        ) {

            return this.failure(
                'LEVEL_EXP_MISMATCH',
                'ระดับผู้เล่นไม่ตรงกับ EXP สะสม'
            );

        }

        return {

            success: true,

            userId: current.progression.userId,

            progress: calculated.progress

        };

    }


    estimateLevelUp({

        totalExp,

        additionalExp,

        levels

    } = {}) {

        if (
            !this.isAmount(totalExp) ||
            !this.isAmount(additionalExp)
        ) {

            return this.failure(
                'INVALID_EXP',
                'จำนวน EXP ไม่ถูกต้อง'
            );

        }

        const newExp = totalExp + additionalExp;

        if (!Number.isSafeInteger(newExp)) {

            return this.failure(
                'EXP_OVERFLOW',
                'จำนวน EXP เกินขอบเขตที่รองรับ'
            );

        }

        const validated =
            this.validateLevels(levels);

        if (!validated.success) {

            return validated;

        }

        const master = validated.levels;

        const before =
            this.calculateProgress(
                totalExp, master
            );

        const after =
            this.calculateProgress(
                newExp, master
            );

        const oldLevel = before.progress.level;
        const newLevel = after.progress.level;

        const unlockedLevels = master.filter(

            row => row.level > oldLevel &&
                row.level <= newLevel

        );

        let rewardCoins = 0;
        let rewardGems = 0;

        for (const row of unlockedLevels) {

            rewardCoins += row.rewardCoins;
            rewardGems += row.rewardGems;

            if (
                !this.isAmount(rewardCoins) ||
                !this.isAmount(rewardGems)
            ) {

                return this.failure(
                    'REWARD_OVERFLOW',
                    'จำนวนรางวัลเกินขอบเขตที่รองรับ'
                );

            }

        }

        return {

            success: true,

            estimate: Object.freeze({

                oldLevel,

                newLevel,

                levelsGained:
                    newLevel - oldLevel,

                oldExp: totalExp,

                newExp,

                expGained: additionalExp,

                levelUp: newLevel > oldLevel,

                rewardCoins,

                rewardGems,

                unlockedLevels: Object.freeze(

                    unlockedLevels.map(
                        row => row.level
                    )

                ),

                isMaxLevel:
                    after.progress.isMaxLevel,

                estimateOnly: true

            })

        };

    }


    checkUnlock(requiredLevel) {

        if (!this.isLevel(requiredLevel)) {

            return this.failure(
                'INVALID_REQUIRED_LEVEL',
                'ระดับที่ต้องการไม่ถูกต้อง'
            );

        }

        const current = this.getProgression();

        if (!current.success) {

            return current;

        }

        const level = current.progression.level;

        return {

            success: true,

            currentLevel: level,

            requiredLevel,

            unlocked: level >= requiredLevel,

            levelsRemaining:
                Math.max(0, requiredLevel - level)

        };

    }


    async readMasterData(kind = 'levels') {

        const definitions = {

            levels: {

                table: 'level_master',

                columns:
                    'level,required_exp,' +
                    'reward_coins,reward_gems',

                order: 'level'

            },

            crops: {

                table: 'crop_master',

                columns:
                    'crop_code,name_th,' +
                    'unlock_level,exp_reward',

                order: 'crop_code'

            },

            buildings: {

                table: 'building_master',

                columns:
                    'building_code,name_th,unlock_level',

                order: 'building_code'

            },

            items: {

                table: 'item_master',

                columns:
                    'item_code,name_th,unlock_level',

                order: 'item_code'

            }

        };

        if (!Object.hasOwn(definitions, kind)) {

            return this.failure(
                'INVALID_MASTER_TYPE',
                'ประเภทข้อมูล Master ไม่ถูกต้อง'
            );

        }

        const definition = definitions[kind];

        try {

            const initial =
                await this.auth.getUser();

            if (
                initial.error ||
                !initial.data?.user?.id
            ) {

                const missingSession =

                    initial.error?.name ===
                        'AuthSessionMissingError' ||

                    initial.error?.status === 401 ||

                    (
                        !initial.error &&
                        !initial.data?.user
                    );

                return this.failure(

                    missingSession
                        ? 'AUTH_REQUIRED'
                        : 'AUTH_VERIFICATION_FAILED',

                    'ไม่สามารถยืนยันบัญชีผู้เล่นได้'

                );

            }

            const userId = initial.data.user.id;

            const snapshot =
                this.state.getSnapshot();

            if (
                !snapshot ||
                snapshot.userId !== userId
            ) {

                return this.failure(
                    'PROGRESSION_NOT_LOADED',
                    'กรุณาโหลดข้อมูลผู้เล่นก่อน'
                );

            }

            const client =
                await this.clientProvider();

            let query = client

                .from(definition.table)

                .select(definition.columns);

            if (kind !== 'levels') {

                query = query.eq('is_active', true);

            }

            const { data, error } =
                await query.order(
                    definition.order,
                    { ascending: true }
                );

            const verified =
                await this.auth.getUser();

            if (
                verified.error ||
                verified.data?.user?.id !== userId ||
                this.state.getSnapshot() !== snapshot
            ) {

                return this.failure(
                    'PROGRESSION_REQUEST_CANCELLED',
                    'สถานะเกมหรือบัญชีเปลี่ยนแปลง'
                );

            }

            if (error || !Array.isArray(data)) {

                return this.failure(
                    'MASTER_DATA_LOAD_FAILED',
                    'ไม่สามารถโหลดข้อมูล Master ได้'
                );

            }

            if (kind === 'levels') {

                return this.normalizeLevelMaster(data);

            }

            const codeKey = {

                crops: 'crop_code',

                buildings: 'building_code',

                items: 'item_code'

            }[kind];

            const codes = new Set();
            const entries = [];

            for (const row of data) {

                if (
                    !row ||
                    typeof row[codeKey] !== 'string' ||
                    !row[codeKey].trim() ||
                    codes.has(row[codeKey]) ||
                    typeof row.name_th !== 'string' ||
                    !row.name_th.trim() ||
                    !this.isLevel(row.unlock_level) ||
                    (
                        kind === 'crops' &&
                        !this.isAmount(row.exp_reward)
                    )
                ) {

                    return this.failure(
                        'INVALID_UNLOCK_MASTER',
                        'ข้อมูลการปลดล็อกไม่ถูกต้อง'
                    );

                }

                codes.add(row[codeKey]);

                entries.push(Object.freeze({

                    code: row[codeKey],

                    name: row.name_th,

                    requiredLevel: row.unlock_level,

                    ...(kind === 'crops'

                        ? { expReward: row.exp_reward }

                        : {})

                }));

            }

            return {

                success: true,

                userId,

                entries: Object.freeze(entries)

            };

        } catch {

            return this.failure(
                'MASTER_DATA_LOAD_FAILED',
                'ไม่สามารถโหลดข้อมูล Master ได้'
            );

        }

    }


    async loadLevelMaster() {

        return this.readMasterData('levels');

    }


    async getUnlockCatalog() {

        const snapshot =
            this.state.getSnapshot();

        const current =
            this.getProgression();

        if (!current.success) {

            return current;

        }

        const [crops, buildings, items] =
            await Promise.all([

                this.readMasterData('crops'),

                this.readMasterData('buildings'),

                this.readMasterData('items')

            ]);

        for (const result of [
            crops, buildings, items
        ]) {

            if (!result.success) {

                return result;

            }

        }

        if (
            this.state.getSnapshot() !== snapshot ||
            [crops, buildings, items].some(

                result => result.userId !==
                    current.progression.userId

            )
        ) {

            return this.failure(
                'PROGRESSION_REQUEST_CANCELLED',
                'สถานะเกมหรือบัญชีเปลี่ยนแปลง'
            );

        }

        const level = current.progression.level;

        const decorate = entries =>
            Object.freeze(entries.map(

                entry => Object.freeze({

                    ...entry,

                    unlocked:
                        level >= entry.requiredLevel,

                    levelsRemaining:
                        Math.max(
                            0,
                            entry.requiredLevel - level
                        )

                })

            ));

        return {

            success: true,

            catalog: Object.freeze({

                userId: current.progression.userId,

                level,

                crops: decorate(crops.entries),

                buildings: decorate(buildings.entries),

                items: decorate(items.entries)

            })

        };

    }


    estimateHarvestExp({

        expPerPlot,

        plots = 1

    } = {}) {

        if (
            !this.isAmount(expPerPlot) ||
            !Number.isSafeInteger(plots) ||
            plots < 1
        ) {

            return this.failure(
                'INVALID_HARVEST_EXP',
                'ข้อมูลการประเมิน EXP ไม่ถูกต้อง'
            );

        }

        const totalExp = expPerPlot * plots;

        if (!Number.isSafeInteger(totalExp)) {

            return this.failure(
                'EXP_OVERFLOW',
                'จำนวน EXP เกินขอบเขตที่รองรับ'
            );

        }

        return {

            success: true,

            expPerPlot,

            plots,

            totalExp,

            estimateOnly: true

        };

    }

}


export const progressionService =
    new ProgressionService();
