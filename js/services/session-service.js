
/**
 * Siam Harvest 3D
 * Session Persistence Service
 * Version: 1.0.0
 */

import {
    authService
} from './auth-service.js';

import {
    playerService
} from './player-service.js';


export class SessionService {

    constructor() {

        this.processing = false;

    }


    /**
     * Recovery processing status
     */

    isProcessing() {

        return this.processing;

    }


    /**
     * Create guest result
     */

    guestResult() {

        return {

            success: true,

            authenticated: false,

            code: 'NO_ACTIVE_SESSION',

            message:
                'กรุณาเข้าสู่ระบบ'

        };

    }


    /**
     * Classify authentication errors
     */

    classifyError(error) {

        const code =
            String(error?.code ?? '');

        const name =
            String(error?.name ?? '');

        const message =
            String(error?.message ?? '')
                .toLowerCase();


        if (

            code === 'session_not_found' ||

            code === 'session_expired' ||

            code === 'refresh_token_not_found' ||

            code === 'refresh_token_already_used' ||

            code === 'bad_jwt' ||

            code === 'invalid_jwt' ||

            name === 'AuthSessionMissingError' ||

            error?.status === 401

        ) {

            return 'SESSION_INVALID';

        }


        if (

            code === 'user_banned' ||

            code === 'ACCOUNT_NOT_ACTIVE'

        ) {

            return 'ACCOUNT_NOT_ACTIVE';

        }


        if (

            name === 'AuthRetryableFetchError' ||

            message.includes('failed to fetch') ||

            message.includes('network') ||

            message.includes('fetch failed') ||

            message.includes('timeout') ||

            error?.status === 0 ||

            error?.status >= 500

        ) {

            return 'NETWORK_ERROR';

        }


        return 'SESSION_CHECK_FAILED';

    }


    /**
     * Create failure result
     */

    failure(code, message) {

        return {

            success: false,

            authenticated: false,

            code,

            message

        };

    }


    /**
     * Convert session errors
     */

    handleError(error) {

        const code =
            this.classifyError(error);

        const messages = {

            SESSION_INVALID:
                'Session ไม่สามารถใช้งานได้ กรุณาเข้าสู่ระบบใหม่',

            ACCOUNT_NOT_ACTIVE:
                'บัญชีนี้ไม่สามารถเข้าเล่นเกมได้',

            NETWORK_ERROR:
                'ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',

            SESSION_CHECK_FAILED:
                'ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้'

        };

        return this.failure(

            code,

            messages[code]

        );

    }


    /**
     * Check existing session
     * Never return access or refresh tokens
     */

    async checkSession() {

        try {

            const { data, error } =
                await authService.getSession();

            if (error) throw error;


            const session =
                data?.session;


            if (!session) {

                return this.guestResult();

            }


            const sessionUserId =
                session.user?.id;


            if (!sessionUserId) {

                return this.failure(

                    'SESSION_INVALID',

                    'ข้อมูล Session ไม่สมบูรณ์'

                );

            }


            // Verify identity with Auth Server

            const userResult =
                await authService.getUser();


            if (userResult.error) {

                throw userResult.error;

            }


            const user =
                userResult.data?.user;


            if (!user?.id) {

                return this.failure(

                    'SESSION_INVALID',

                    'ไม่สามารถยืนยันตัวตนผู้เล่นได้'

                );

            }


            if (user.id !== sessionUserId) {

                return this.failure(

                    'SESSION_CHANGED',

                    'สถานะบัญชีเปลี่ยนแปลง กรุณาลองใหม่'

                );

            }


            return {

                success: true,

                authenticated: true,

                code: 'SESSION_VALID',

                userId: user.id

            };


        } catch (error) {

            return this.handleError(error);

        }

    }


    /**
     * Recover player session and game state
     */

    async restoreSession() {

        if (this.processing) {

            return this.failure(

                'SESSION_RESTORE_IN_PROGRESS',

                'ระบบกำลังกู้คืนสถานะผู้เล่น'

            );

        }


        this.processing = true;


        try {

            const session =
                await this.checkSession();


            if (

                !session.success ||

                !session.authenticated

            ) {

                return session;

            }


            const player =
                await playerService.initializePlayer();


            if (!player.success) {

                return this.failure(

                    player.code ??
                        'PLAYER_RECOVERY_FAILED',

                    player.message ??
                        'ไม่สามารถโหลดข้อมูลผู้เล่นได้'

                );

            }


            if (

                player.userId !== session.userId ||

                player.gameState?.profile?.id !==
                    session.userId

            ) {

                return this.failure(

                    'PLAYER_IDENTITY_MISMATCH',

                    'ข้อมูลผู้เล่นไม่ตรงกับบัญชีที่เข้าสู่ระบบ'

                );

            }


            // Verify current identity again

            const currentSession =
                await this.checkSession();


            if (!currentSession.success) {

                return currentSession;

            }


            if (

                !currentSession.authenticated ||

                currentSession.userId !== session.userId

            ) {

                return this.failure(

                    'SESSION_CHANGED',

                    'สถานะบัญชีเปลี่ยนแปลงระหว่างโหลดข้อมูล'

                );

            }


            return {

                success: true,

                authenticated: true,

                code: 'SESSION_RESTORED',

                message:
                    'กู้คืนสถานะผู้เล่นสำเร็จ',

                userId:
                    player.userId,

                farmId:
                    player.farmId,

                newPlayer:
                    player.newPlayer,

                gameState:
                    player.gameState

            };


        } catch (error) {

            return this.handleError(error);


        } finally {

            this.processing = false;

        }

    }

}


export const sessionService =
    new SessionService();
