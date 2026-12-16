
/**
 * Siam Harvest 3D
 * Player Service
 * Version: 1.0.0
 */

import {
    authService
} from './auth-service.js';

import {
    getSupabaseClient
} from './supabase-client.js';


export class PlayerService {

    constructor() {

        this.processing = false;

    }


    /**
     * Processing status
     */

    isProcessing() {

        return this.processing;

    }


    /**
     * Convert backend errors
     */

    mapError(error) {

        const message = String(
            error?.message ?? ''
        ).toUpperCase();

        const code = error?.code ?? '';

        const messages = {

            AUTH_REQUIRED:
                'กรุณาเข้าสู่ระบบก่อน',

            PLAYER_NOT_INITIALIZED:
                'ยังไม่ได้สร้างข้อมูลผู้เล่น',

            ACCOUNT_NOT_ACTIVE:
                'บัญชีนี้ไม่สามารถเข้าเล่นเกมได้',

            GAME_UNDER_MAINTENANCE:
                'เกมกำลังปิดปรับปรุงชั่วคราว',

            FARM_NOT_FOUND:
                'ไม่พบข้อมูลฟาร์ม',

            WALLET_NOT_FOUND:
                'ไม่พบข้อมูลกระเป๋าเงิน',

            SESSION_CHANGED:
                'สถานะบัญชีเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่',

            PLAYER_IDENTITY_MISMATCH:
                'ข้อมูลผู้เล่นไม่ตรงกับบัญชีที่เข้าสู่ระบบ',

            INVALID_GAME_STATE:
                'ข้อมูลเกมไม่สมบูรณ์',

            INVALID_INITIALIZATION_RESULT:
                'ไม่สามารถยืนยันข้อมูลเริ่มต้นของผู้เล่นได้'

        };

        for (const key of Object.keys(messages)) {

            if (
                code === key ||
                message.includes(key)
            ) {

                return messages[key];

            }

        }

        if (code === '42501') {

            return 'คุณไม่มีสิทธิ์เข้าถึงข้อมูลนี้';

        }

        if (
            message.includes('FAILED TO FETCH') ||
            message.includes('NETWORK')
        ) {

            return 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบอินเทอร์เน็ต';

        }

        return 'ไม่สามารถโหลดข้อมูลผู้เล่นได้ กรุณาลองใหม่';

    }


    /**
     * Create a standard failure result
     */

    failure(error) {

        return {

            success: false,

            code:
                error?.code ??
                error?.message ??
                'PLAYER_SERVICE_ERROR',

            message:
                this.mapError(error)

        };

    }


    /**
     * Verify authenticated user
     */

    async requireUser() {

        const authenticated =
            await authService.isAuthenticated();

        if (!authenticated) {

            throw new Error('AUTH_REQUIRED');

        }

        const { data, error } =
            await authService.getUser();

        if (error) throw error;

        if (!data?.user?.id) {

            throw new Error('AUTH_REQUIRED');

        }

        return data.user;

    }


    /**
     * Validate backend game state
     */

    validateGameState(state, userId) {

        if (
            !state ||
            state.success !== true ||
            !state.profile ||
            !state.wallet ||
            !state.farm ||
            !state.storage ||
            !state.progression ||
            !state.world ||
            !Array.isArray(state.plots) ||
            !Array.isArray(state.inventory) ||
            !Array.isArray(state.buildings) ||
            !Number.isFinite(state.unix_timestamp_ms)
        ) {

            throw new Error('INVALID_GAME_STATE');

        }

        if (state.profile.id !== userId) {

            throw new Error(
                'PLAYER_IDENTITY_MISMATCH'
            );

        }

        if (!state.farm.id) {

            throw new Error('FARM_NOT_FOUND');

        }

        return true;

    }


    /**
     * Read game state from backend
     */

    async fetchGameState(client, userId) {

        const { data, error } =
            await client.rpc('get_game_state');

        if (error) throw error;

        this.validateGameState(data, userId);

        return data;

    }


    /**
     * Initialize new or existing player
     */

    async initializePlayer() {

        if (this.processing) {

            return {

                success: false,

                code: 'PLAYER_INIT_IN_PROGRESS',

                message:
                    'ระบบกำลังเตรียมข้อมูลผู้เล่น'

            };

        }

        this.processing = true;

        try {

            const user =
                await this.requireUser();

            const client =
                await getSupabaseClient();

            const rawName =
                user.user_metadata?.display_name;

            const displayName =
                typeof rawName === 'string'
                    ? rawName.trim()
                    : '';

            const { data, error } =
                await client.rpc(
                    'initialize_player',
                    {
                        p_display_name:
                            displayName || null
                    }
                );

            if (error) throw error;

            if (
                !data ||
                data.success !== true ||
                typeof data.new_player !== 'boolean' ||
                !data.farm_id
            ) {

                throw new Error(
                    'INVALID_INITIALIZATION_RESULT'
                );

            }

            if (data.user_id !== user.id) {

                throw new Error(
                    'PLAYER_IDENTITY_MISMATCH'
                );

            }

            const state =
                await this.fetchGameState(
                    client,
                    user.id
                );

            if (state.farm.id !== data.farm_id) {

                throw new Error(
                    'PLAYER_IDENTITY_MISMATCH'
                );

            }

            const currentUser =
                await this.requireUser();

            if (currentUser.id !== user.id) {

                throw new Error('SESSION_CHANGED');

            }

            return {

                success: true,

                code: data.new_player
                    ? 'PLAYER_INITIALIZED'
                    : 'PLAYER_ALREADY_INITIALIZED',

                message: data.new_player
                    ? 'สร้างฟาร์มของคุณสำเร็จ'
                    : 'โหลดข้อมูลฟาร์มเดิมสำเร็จ',

                newPlayer:
                    data.new_player,

                userId:
                    user.id,

                farmId:
                    state.farm.id,

                gameState:
                    state

            };

        } catch (error) {

            return this.failure(error);

        } finally {

            this.processing = false;

        }

    }


    /**
     * Refresh existing game state
     */

    async loadGameState() {

        try {

            const user =
                await this.requireUser();

            const client =
                await getSupabaseClient();

            const state =
                await this.fetchGameState(
                    client,
                    user.id
                );

            const currentUser =
                await this.requireUser();

            if (currentUser.id !== user.id) {

                throw new Error('SESSION_CHANGED');

            }

            return {

                success: true,

                code: 'GAME_STATE_LOADED',

                userId: user.id,

                farmId: state.farm.id,

                gameState: state

            };

        } catch (error) {

            return this.failure(error);

        }

    }

}


export const playerService =
    new PlayerService();
