/**
 * ==================================================
 * Siam Harvest 3D
 * Safe State Loader
 * Version: 1.0.0
 *
 * Phase: 11H-04.04-C
 * ==================================================
 */

import { gameState } from './game-state.js';

import {
    authService
} from '../services/auth-service.js';

import {
    logoutService
} from '../services/logout-service.js';


export const SAFE_STATE_LOADER_VERSION = '1.0.0';

export const SAFE_STATE_MAX_RETRIES = 1;

export const SAFE_STATE_CODES = Object.freeze({

    LOADED: 'SAFE_STATE_LOADED',

    AUTH_REQUIRED: 'AUTH_REQUIRED',

    AUTH_FAILED: 'SAFE_AUTH_FAILED',

    ACCOUNT_CHANGED: 'SAFE_ACCOUNT_CHANGED',

    GENERATION_CHANGED: 'SAFE_GENERATION_CHANGED',

    DISPOSED: 'SAFE_LOADER_DISPOSED',

    CONTEXT_CANCELLED: 'SAFE_CONTEXT_CANCELLED',

    PENDING_CONTEXT_MISMATCH:
        'SAFE_PENDING_CONTEXT_MISMATCH',

    SNAPSHOT_MISSING: 'SAFE_SNAPSHOT_MISSING',

    SNAPSHOT_OWNER_MISMATCH:
        'SAFE_SNAPSHOT_OWNER_MISMATCH',

    SNAPSHOT_STALE: 'SAFE_SNAPSHOT_STALE',

    LOAD_FAILED: 'STATE_LOAD_FAILED',

    REQUEST_CANCELLED: 'STATE_REQUEST_CANCELLED',

    INVALID_OPTIONS: 'SAFE_INVALID_OPTIONS',

    EXCEPTION: 'SAFE_STATE_EXCEPTION'

});


export class SafeStateLoader {

    #state;

    #auth;

    #logout;

    #pending = null;

    #disposed = false;

    #activeCalls = 0;


    constructor({

        state = gameState,

        auth = authService,

        logout = logoutService

    } = {}) {

        if (

            typeof state?.load !== 'function' ||

            typeof state?.getSnapshot !== 'function' ||

            typeof auth?.getUser !== 'function' ||

            typeof logout?.getGeneration !==
                'function' ||

            typeof logout?.isGenerationCurrent !==
                'function'

        ) {

            throw new TypeError(
                'SAFE_STATE_INVALID_DEPENDENCIES'
            );

        }

        this.#state = state;

        this.#auth = auth;

        this.#logout = logout;

    }


    // ==============================================
    // RESULT HELPERS
    // ==============================================

    failure(code, message = code, retries = 0) {

        return {

            success: false,

            code,

            message,

            retries,

            recovered: false

        };

    }


    extractUser(result) {

        if (

            !result ||

            result.success === false ||

            result.error

        ) {

            return null;

        }

        const user =

            result.user ??

            result.data?.user ??

            (result.id ? result : null);

        if (

            typeof user?.id !== 'string' ||

            user.id.trim().length === 0

        ) {

            return null;

        }

        return user;

    }


    // ==============================================
    // RUNTIME STATUS
    // ==============================================

    isLoading() {

        return (

            this.#activeCalls > 0 ||

            this.#pending !== null

        );

    }


    isDisposed() {

        return this.#disposed;

    }


    getStatus() {

        return Object.freeze({

            version: SAFE_STATE_LOADER_VERSION,

            disposed: this.#disposed,

            loading: this.isLoading(),

            activeCalls: this.#activeCalls,

            hasPendingRequest:
                this.#pending !== null,

            pendingForce:
                this.#pending?.force ?? false,

            maxRetries: SAFE_STATE_MAX_RETRIES

        });

    }


    dispose() {

        // In-flight network requests may finish.
        // Their results must not be delivered.

        this.#disposed = true;

    }


    // ==============================================
    // AUTHENTICATION CONTEXT
    // ==============================================

    #checkGeneration(generation) {

        if (this.#disposed) {

            return this.failure(
                SAFE_STATE_CODES.DISPOSED
            );

        }

        if (

            !this.#logout.isGenerationCurrent(
                generation
            )

        ) {

            return this.failure(
                SAFE_STATE_CODES.GENERATION_CHANGED
            );

        }

        return { success: true };

    }


    async #captureContext() {

        if (this.#disposed) {

            return this.failure(
                SAFE_STATE_CODES.DISPOSED
            );

        }

        const generation =
            this.#logout.getGeneration();

        const result =
            await this.#auth.getUser();

        const guard =
            this.#checkGeneration(generation);

        if (!guard.success) {

            return guard;

        }

        const user =
            this.extractUser(result);

        if (!user) {

            return this.failure(

                result?.error ||
                result?.success === false

                    ? SAFE_STATE_CODES.AUTH_FAILED

                    : SAFE_STATE_CODES.AUTH_REQUIRED

            );

        }

        return {

            success: true,

            context: Object.freeze({

                userId: user.id,

                generation

            })

        };

    }


    async #verifyContext(context) {

        let guard = this.#checkGeneration(
            context.generation
        );

        if (!guard.success) {

            return guard;

        }

        const result =
            await this.#auth.getUser();

        guard = this.#checkGeneration(
            context.generation
        );

        if (!guard.success) {

            return guard;

        }

        if (

            result?.error ||

            result?.success === false

        ) {

            return this.failure(
                SAFE_STATE_CODES.AUTH_FAILED
            );

        }

        const user =
            this.extractUser(result);

        if (user?.id !== context.userId) {

            return this.failure(
                SAFE_STATE_CODES.ACCOUNT_CHANGED
            );

        }

        return { success: true };

    }


    // ==============================================
    // SNAPSHOT VALIDATION
    // ==============================================

    #validateSnapshot(snapshot, context) {

        const guard =
            this.#checkGeneration(
                context.generation
            );

        if (!guard.success) {

            return guard;

        }

        if (

            !snapshot ||

            typeof snapshot !== 'object'

        ) {

            return this.failure(
                SAFE_STATE_CODES.SNAPSHOT_MISSING
            );

        }

        if (

            snapshot.userId !== context.userId

        ) {

            return this.failure(
                SAFE_STATE_CODES
                    .SNAPSHOT_OWNER_MISMATCH
            );

        }

        const current =
            this.#state.getSnapshot();

        if (

            current !== snapshot ||

            current?.userId !== context.userId

        ) {

            return this.failure(
                SAFE_STATE_CODES.SNAPSHOT_STALE
            );

        }

        return { success: true };

    }


    // ==============================================
    // SAFE EXECUTION
    // ==============================================

    async #execute(context, force) {

        let retries = 0;

        try {

            let verification =
                await this.#verifyContext(context);

            if (!verification.success) {

                return verification;

            }

            let guard = this.#checkGeneration(
                context.generation
            );

            if (!guard.success) {

                return guard;

            }

            let result =
                await this.#state.load({ force });


            while (true) {

                verification =
                    await this.#verifyContext(
                        context
                    );

                if (!verification.success) {

                    return {

                        ...verification,

                        retries

                    };

                }

                guard = this.#checkGeneration(
                    context.generation
                );

                if (!guard.success) {

                    return {

                        ...guard,

                        retries

                    };

                }

                const retryAllowed =

                    result?.success !== true &&

                    result?.code ===
                        SAFE_STATE_CODES
                            .REQUEST_CANCELLED &&

                    retries <
                        SAFE_STATE_MAX_RETRIES;

                if (!retryAllowed) {

                    break;

                }

                retries++;

                result = await this.#state.load({

                    force: true

                });

            }


            if (result?.success !== true) {

                return this.failure(

                    result?.code ??
                        SAFE_STATE_CODES.LOAD_FAILED,

                    result?.message ??
                        'Unable to load game state',

                    retries

                );

            }

            const validation =
                this.#validateSnapshot(

                    result.snapshot,

                    context

                );

            if (!validation.success) {

                return {

                    ...validation,

                    retries

                };

            }

            return Object.freeze({

                success: true,

                code: SAFE_STATE_CODES.LOADED,

                source: result.source ?? null,

                userId: context.userId,

                snapshot: result.snapshot,

                retries,

                recovered: retries > 0

            });

        } catch (error) {

            return this.failure(

                SAFE_STATE_CODES.EXCEPTION,

                error?.message ??
                    'Unknown state loader error',

                retries

            );

        }

    }


    // ==============================================
    // REQUEST COORDINATION
    // ==============================================

    async #loadForContext(context, force) {

        while (true) {

            const guard =
                this.#checkGeneration(
                    context.generation
                );

            if (!guard.success) {

                return guard;

            }

            const pending = this.#pending;

            if (pending) {

                if (

                    pending.userId !==
                        context.userId ||

                    pending.generation !==
                        context.generation

                ) {

                    return this.failure(
                        SAFE_STATE_CODES
                            .PENDING_CONTEXT_MISMATCH
                    );

                }

                const sharedResult =
                    await pending.promise;

                const verification =
                    await this.#verifyContext(
                        context
                    );

                if (!verification.success) {

                    return verification;

                }

                // A force request must not be
                // downgraded to a normal request.

                if (force && !pending.force) {

                    // Keep the original account
                    // context across the wait.

                    continue;

                }

                if (!sharedResult.success) {

                    return sharedResult;

                }

                const validation =
                    this.#validateSnapshot(

                        sharedResult.snapshot,

                        context

                    );

                if (!validation.success) {

                    return validation;

                }

                return sharedResult;

            }


            const request = {

                userId: context.userId,

                generation: context.generation,

                force,

                promise: null

            };

            this.#pending = request;

            request.promise = Promise.resolve()

                .then(() =>

                    this.#execute(context, force)

                )

                .finally(() => {

                    if (this.#pending === request) {

                        this.#pending = null;

                    }

                });


            const result =
                await request.promise;

            if (!result.success) {

                return result;

            }

            const verification =
                await this.#verifyContext(
                    context
                );

            if (!verification.success) {

                return verification;

            }

            const validation =
                this.#validateSnapshot(

                    result.snapshot,

                    context

                );

            if (!validation.success) {

                return validation;

            }

            return result;

        }

    }


    // ==============================================
    // PUBLIC API
    // ==============================================

    async load(options = {}) {

        if (

            !options ||

            typeof options !== 'object' ||

            Array.isArray(options) ||

            (

                options.force !== undefined &&

                typeof options.force !== 'boolean'

            )

        ) {

            return this.failure(
                SAFE_STATE_CODES.INVALID_OPTIONS
            );

        }

        if (this.#disposed) {

            return this.failure(
                SAFE_STATE_CODES.DISPOSED
            );

        }

        this.#activeCalls++;

        try {

            const captured =
                await this.#captureContext();

            if (!captured.success) {

                return captured;

            }

            return await this.#loadForContext(

                captured.context,

                options.force ?? false

            );

        } catch (error) {

            return this.failure(

                SAFE_STATE_CODES.EXCEPTION,

                error?.message ??
                    'Unknown state loader error'

            );

        } finally {

            this.#activeCalls--;

        }

    }


    refresh() {

        return this.load({

            force: true

        });

    }

}


// ==============================================
// SINGLETON INSTANCE
// ==============================================

export const safeStateLoader =
    new SafeStateLoader();

