
/**
 * Siam Harvest 3D
 * Logout Service
 * Version: 1.0.0
 */

import {
    authService
} from './auth-service.js';


export class LogoutService {

    constructor(auth = authService) {

        this.auth = auth;

        this.processing = false;

        this.runtimeBlocked = false;

        this.generation = 0;

        this.cleanupHooks = new Map();

    }


    /**
     * Logout processing status
     */

    isProcessing() {

        return this.processing;

    }


    /**
     * Runtime access status
     */

    isRuntimeBlocked() {

        return this.runtimeBlocked;

    }


    /**
     * Current runtime generation
     */

    getGeneration() {

        return this.generation;

    }


    /**
     * Check whether a request still belongs
     * to the current runtime
     */

    isGenerationCurrent(generation) {

        return (

            !this.runtimeBlocked &&

            !this.processing &&

            generation === this.generation

        );

    }


    /**
     * Enable runtime after verified login
     */

    activateRuntime() {

        if (this.processing) {

            return false;

        }

        this.generation++;

        this.runtimeBlocked = false;

        return true;

    }


    /**
     * Register a cleanup callback
     */

    registerCleanup(name, callback) {

        if (

            typeof name !== 'string' ||

            !name.trim() ||

            typeof callback !== 'function'

        ) {

            throw new Error(
                'INVALID_CLEANUP_HOOK'
            );

        }

        if (

            this.processing ||

            this.runtimeBlocked

        ) {

            throw new Error(
                'RUNTIME_BLOCKED'
            );

        }

        const key = name.trim();

        if (this.cleanupHooks.has(key)) {

            throw new Error(
                'DUPLICATE_CLEANUP_HOOK'
            );

        }

        this.cleanupHooks.set(

            key,

            callback

        );

        return () => {

            if (

                this.cleanupHooks.get(key)
                    === callback

            ) {

                return this.cleanupHooks.delete(
                    key
                );

            }

            return false;

        };

    }


    /**
     * Remove a cleanup callback
     */

    unregisterCleanup(name) {

        return this.cleanupHooks.delete(name);

    }


    /**
     * Registered cleanup count
     */

    getCleanupCount() {

        return this.cleanupHooks.size;

    }


    /**
     * Execute cleanup callbacks
     */

    async runCleanup() {

        const hooks = Array.from(
            this.cleanupHooks.entries()
        );

        const failedHooks = [];

        let completed = 0;

        for (const [name, callback] of hooks) {

            try {

                await callback();

                completed++;

                this.cleanupHooks.delete(name);

            } catch {

                failedHooks.push(name);

            }

        }

        return {

            success:
                failedHooks.length === 0,

            total:
                hooks.length,

            completed,

            failedHooks

        };

    }


    /**
     * Standard failure result
     */

    failure(code, message, extra = {}) {

        return {

            ...extra,

            success: false,

            code,

            message

        };

    }


    /**
     * Secure logout
     */

    async logout() {

        if (this.processing) {

            return this.failure(

                'LOGOUT_IN_PROGRESS',

                'ระบบกำลังออกจากเกม'

            );

        }

        this.processing = true;

        this.runtimeBlocked = true;

        // Invalidate previous runtime requests

        this.generation++;

        let cleanup = null;

        try {

            // Stop game processes and clear state

            cleanup = await this.runCleanup();

            // Check existing authentication session

            const before =
                await this.auth.getSession();

            if (before.error) {

                throw before.error;

            }

            const hadSession =
                Boolean(before.data?.session);

            // Sign out only when a session exists

            if (hadSession) {

                const result =
                    await this.auth.logout();

                if (result.error) {

                    throw result.error;

                }

            }

            // Verify that the session is cleared

            const after =
                await this.auth.getSession();

            if (after.error) {

                throw after.error;

            }

            if (after.data?.session !== null) {

                return this.failure(

                    'SESSION_NOT_CLEARED',

                    'ไม่สามารถยืนยันการออกจากระบบได้',

                    {
                        sessionCleared: false,
                        cleanup
                    }

                );

            }

            // Authentication cleared but cleanup
            // may still require another attempt

            if (!cleanup.success) {

                return this.failure(

                    'LOGOUT_CLEANUP_INCOMPLETE',

                    'ออกจากบัญชีแล้ว แต่ยังล้างข้อมูลไม่ครบ กรุณาลองอีกครั้ง',

                    {
                        sessionCleared: true,
                        cleanup
                    }

                );

            }

            return {

                success: true,

                authenticated: false,

                sessionCleared: true,

                code: hadSession
                    ? 'LOGOUT_SUCCESS'
                    : 'ALREADY_LOGGED_OUT',

                message: hadSession
                    ? 'ออกจากเกมสำเร็จ'
                    : 'ไม่มีบัญชีที่เข้าสู่ระบบอยู่',

                cleanup

            };

        } catch (error) {

            const message = String(
                error?.message ?? ''
            ).toLowerCase();

            const networkError =

                error?.name ===
                    'AuthRetryableFetchError' ||

                error?.status === 0 ||

                error?.status >= 500 ||

                message.includes('failed to fetch') ||

                message.includes('network') ||

                message.includes('timeout');

            return this.failure(

                networkError
                    ? 'LOGOUT_NETWORK_ERROR'
                    : 'LOGOUT_FAILED',

                networkError
                    ? 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'
                    : 'ไม่สามารถออกจากระบบได้ กรุณาลองใหม่',

                {
                    sessionCleared: null,
                    cleanup
                }

            );

        } finally {

            this.processing = false;

        }

    }

}


export const logoutService =
    new LogoutService();
