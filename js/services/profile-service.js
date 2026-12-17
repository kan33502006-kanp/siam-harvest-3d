
/**
 * Siam Harvest 3D
 * Player Profile Service
 * Version: 1.0.0
 */

import { playerService }
    from './player-service.js';

import { sessionService }
    from './session-service.js';

import { logoutService }
    from './logout-service.js';


export class ProfileService {

    constructor() {

        this.processing = false;

    }


    isProcessing() {

        return this.processing;

    }


    validateProfile(profile, expectedUserId) {

        const errors = [];

        if (
            !profile ||
            typeof profile !== 'object' ||
            Array.isArray(profile)
        ) {

            return {
                valid: false,
                errors: ['PROFILE_MISSING']
            };

        }

        if (
            typeof profile.id !== 'string' ||
            !profile.id.trim()
        ) {

            errors.push('INVALID_USER_ID');

        }

        if (
            expectedUserId &&
            profile.id !== expectedUserId
        ) {

            errors.push('PROFILE_ID_MISMATCH');

        }

        if (
            typeof profile.display_name !== 'string' ||
            !profile.display_name.trim() ||
            [...profile.display_name].length > 50
        ) {

            errors.push('INVALID_DISPLAY_NAME');

        }

        if (
            !Number.isSafeInteger(profile.level) ||
            profile.level < 1
        ) {

            errors.push('INVALID_LEVEL');

        }

        if (
            !Number.isSafeInteger(profile.exp) ||
            profile.exp < 0
        ) {

            errors.push('INVALID_EXPERIENCE');

        }

        if (
            profile.avatar_url !== null &&
            typeof profile.avatar_url !== 'string'
        ) {

            errors.push('INVALID_AVATAR');

        }

        if (
            typeof profile.created_at !== 'string' ||
            !Number.isFinite(
                Date.parse(profile.created_at)
            )
        ) {

            errors.push('INVALID_CREATED_AT');

        }

        return {

            valid: errors.length === 0,
            errors

        };

    }


    normalizeProfile(profile, expectedUserId) {

        const validation =
            this.validateProfile(
                profile,
                expectedUserId
            );

        if (!validation.valid) {

            return {

                success: false,
                code: 'INVALID_PROFILE',
                message: 'ข้อมูลผู้เล่นไม่ถูกต้อง',
                errors: validation.errors

            };

        }

        return {

            success: true,
            code: 'PROFILE_NORMALIZED',

            profile: Object.freeze({

                userId: profile.id,

                displayName:
                    profile.display_name.trim(),

                level: profile.level,

                exp: profile.exp,

                avatarUrl:
                    profile.avatar_url?.trim() ||
                    null,

                createdAt:
                    new Date(
                        profile.created_at
                    ).toISOString()

            })

        };

    }


    getDisplayName(profile) {

        return profile?.displayName ?? null;

    }


    getLevel(profile) {

        return profile?.level ?? null;

    }


    getExperience(profile) {

        return profile?.exp ?? null;

    }


    getAvatar(profile) {

        return profile?.avatarUrl ?? null;

    }


    getAccountAge(profile, serverTime) {

        const createdAt =
            Date.parse(profile?.createdAt);

        const currentTime =
            Date.parse(serverTime);

        if (
            !Number.isFinite(createdAt) ||
            !Number.isFinite(currentTime) ||
            currentTime < createdAt
        ) {

            return null;

        }

        return Math.floor(

            (currentTime - createdAt) /
            86400000

        );

    }


    failure(code, message) {

        return {

            success: false,
            code,
            message

        };

    }


    async getProfile() {

        if (this.processing) {

            return this.failure(

                'PROFILE_REQUEST_IN_PROGRESS',

                'ระบบกำลังโหลดข้อมูลผู้เล่น'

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

                    'PROFILE_REQUEST_CANCELLED',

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

                    'PROFILE_ID_MISMATCH',

                    'ข้อมูลบัญชีไม่ตรงกัน'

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

                    'PROFILE_REQUEST_CANCELLED',

                    'สถานะบัญชีเปลี่ยนแปลง'

                );

            }

            const normalized =
                this.normalizeProfile(

                    result.gameState.profile,

                    session.userId

                );

            if (!normalized.success) {

                return normalized;

            }

            return {

                success: true,

                code: 'PROFILE_LOADED',

                profile: normalized.profile,

                serverTime:
                    result.gameState.server_time

            };

        } catch {

            return this.failure(

                'PROFILE_LOAD_FAILED',

                'ไม่สามารถโหลดข้อมูลผู้เล่นได้'

            );

        } finally {

            this.processing = false;

        }

    }

}


export const profileService =
    new ProfileService();
