
/**
 * Siam Harvest 3D
 * Central Game State
 * Version: 1.0.0
 */

import { authService }
    from '../services/auth-service.js';

import { playerService }
    from '../services/player-service.js';

import { sessionService }
    from '../services/session-service.js';

import { logoutService }
    from '../services/logout-service.js';

import { profileService }
    from '../services/profile-service.js';

import { farmService }
    from '../services/farm-service.js';


export const GAME_STATE_CACHE_TTL = 30000;


export class GameState {

    #snapshot = null;
    #loadedAt = null;
    #generation = null;
    #revision = 0;
    #pending = null;
    #listeners = new Set();
    #authSubscription = null;
    #initializing = null;
    #authUserId = null;
    #disposed = false;


    constructor({
        ttl = GAME_STATE_CACHE_TTL,
        clock = () => performance.now(),
        auth = authService,
        session = sessionService,
        player = playerService,
        logout = logoutService
    } = {}) {

        if (
            !Number.isSafeInteger(ttl) ||
            ttl < 0
        ) {
            throw new Error('INVALID_CACHE_TTL');
        }

        this.ttl = ttl;
        this.clock = clock;

        this.auth = auth;
        this.session = session;
        this.player = player;
        this.logout = logout;

    }


    failure(code, message) {

        return {
            success: false,
            code,
            message
        };

    }


    deepFreeze(value) {

        if (
            value !== null &&
            typeof value === 'object'
        ) {

            for (const child of Object.values(value)) {
                this.deepFreeze(child);
            }

            Object.freeze(value);

        }

        return value;

    }


    async initialize() {

        if (this.#disposed) {
            throw new Error('GAME_STATE_DISPOSED');
        }

        if (this.#authSubscription) {
            return true;
        }

        if (this.#initializing) {
            return this.#initializing;
        }

        this.#initializing = (async () => {

            const subscription =
                await this.auth.onAuthStateChange(
                    (event, session) => {

                        const userId =
                            session?.user?.id ?? null;

                        const changed =
                            this.#authUserId !== userId;

                        this.#authUserId = userId;

                        if (
                            event === 'SIGNED_OUT' ||
                            changed
                        ) {
                            this.clear('AUTH_CHANGED');
                        }

                    }
                );

            if (this.#disposed) {

                subscription.unsubscribe();

                throw new Error(
                    'GAME_STATE_DISPOSED'
                );

            }

            this.#authSubscription = subscription;

            return true;

        })();

        try {

            return await this.#initializing;

        } finally {

            this.#initializing = null;

        }

    }


    isLoading() {

        return this.#pending !== null;

    }


    getCacheAge() {

        if (this.#loadedAt === null) {
            return null;
        }

        return Math.max(
            0,
            this.clock() - this.#loadedAt
        );

    }


    isCacheValid() {

        const age = this.getCacheAge();

        return (

            !this.#disposed &&

            this.#snapshot !== null &&

            this.#snapshot.userId ===
                this.#authUserId &&

            this.logout.isGenerationCurrent(
                this.#generation
            ) &&

            age !== null &&

            age < this.ttl

        );

    }


    getSnapshot() {

        return this.isCacheValid()
            ? this.#snapshot
            : null;

    }


    getSection(section) {

        const snapshot = this.getSnapshot();

        const allowed = [

            'profile',
            'farm',
            'plots',
            'buildings',
            'inventory',
            'wallet',
            'storage',
            'progression',
            'world',
            'serverTime',
            'unixTimestampMs'

        ];

        if (
            !snapshot ||
            !allowed.includes(section)
        ) {
            return null;
        }

        return snapshot[section] ?? null;

    }


    getStatus() {

        return Object.freeze({

            loading: this.isLoading(),

            hasSnapshot:
                this.#snapshot !== null,

            cacheValid:
                this.isCacheValid(),

            cacheAgeMs:
                this.getCacheAge(),

            ttlMs: this.ttl,

            revision: this.#revision,

            disposed: this.#disposed

        });

    }


    subscribe(listener) {

        if (
            this.#disposed ||
            typeof listener !== 'function'
        ) {
            throw new Error('INVALID_STATE_LISTENER');
        }

        this.#listeners.add(listener);

        return () => {

            this.#listeners.delete(listener);

        };

    }


    #notify(event) {

        const message = Object.freeze({

            event,
            revision: this.#revision

        });

        for (const listener of [...this.#listeners]) {

            try {

                listener(message);

            } catch {

                console.warn(
                    'GAME_STATE_LISTENER_FAILED'
                );

            }

        }

    }


    clear(reason = 'MANUAL_CLEAR') {

        this.#revision++;

        this.#snapshot = null;
        this.#loadedAt = null;
        this.#generation = null;
        this.#pending = null;

        this.#notify(reason);

    }


    invalidate() {

        this.clear('STATE_INVALIDATED');

    }


    dispose() {

        this.#disposed = true;

        this.#authSubscription?.unsubscribe();

        this.#authSubscription = null;
        this.#authUserId = null;

        this.#listeners.clear();

        this.clear('STATE_DISPOSED');

    }


    normalizeState(raw, expectedUserId) {

        if (
            raw?.success !== true ||
            typeof expectedUserId !== 'string' ||
            !expectedUserId ||
            raw.profile?.id !== expectedUserId
        ) {

            return this.failure(
                'STATE_IDENTITY_MISMATCH',
                'ข้อมูลเกมไม่ตรงกับบัญชี'
            );

        }

        const profile =
            profileService.normalizeProfile(
                raw.profile,
                expectedUserId
            );

        if (!profile.success) {
            return profile;
        }

        const farm =
            farmService.normalizeFarm(
                raw,
                expectedUserId
            );

        if (!farm.success) {
            return farm;
        }

        const validNumber = value =>
            Number.isSafeInteger(value) &&
            value >= 0;

        const isRecord = value =>
            value !== null &&
            typeof value === 'object' &&
            !Array.isArray(value);

        if (
            !isRecord(raw.wallet) ||
            !validNumber(raw.wallet.coins) ||
            !validNumber(raw.wallet.gems)
        ) {

            return this.failure(
                'INVALID_WALLET',
                'ข้อมูลเงินไม่ถูกต้อง'
            );

        }

        if (
            !Array.isArray(raw.inventory) ||
            !raw.inventory.every(item =>

                isRecord(item) &&
                typeof item.item_id === 'string' &&
                item.item_id.length > 0 &&
                validNumber(item.quantity)

            )
        ) {

            return this.failure(
                'INVALID_INVENTORY',
                'ข้อมูลคลังสินค้าไม่ถูกต้อง'
            );

        }

        if (
            !isRecord(raw.storage) ||
            !isRecord(raw.progression) ||
            !isRecord(raw.world)
        ) {

            return this.failure(
                'INVALID_STATE_SECTIONS',
                'ข้อมูลเกมไม่ครบถ้วน'
            );

        }

        if (
            typeof raw.server_time !== 'string' ||
            !Number.isFinite(
                Date.parse(raw.server_time)
            ) ||
            !validNumber(raw.unix_timestamp_ms)
        ) {

            return this.failure(
                'INVALID_SERVER_TIME',
                'เวลา Server ไม่ถูกต้อง'
            );

        }

        const snapshot = {

            userId: expectedUserId,

            profile: profile.profile,

            farm: farm.farm,

            plots: farm.farm.plots,

            buildings: farm.farm.buildings,

            inventory:
                structuredClone(raw.inventory),

            wallet: {

                coins: raw.wallet.coins,
                gems: raw.wallet.gems

            },

            storage:
                structuredClone(raw.storage),

            progression:
                structuredClone(raw.progression),

            world:
                structuredClone(raw.world),

            serverTime: raw.server_time,

            unixTimestampMs:
                raw.unix_timestamp_ms

        };

        return {

            success: true,
            code: 'STATE_NORMALIZED',

            snapshot:
                this.deepFreeze(snapshot)

        };

    }


    #isCurrent(revision, generation, userId) {

        return (

            !this.#disposed &&

            this.#revision === revision &&

            this.#authUserId === userId &&

            this.logout.isGenerationCurrent(
                generation
            )

        );

    }


    async load({ force = false } = {}) {

        try {

            await this.initialize();

            const generation =
                this.logout.getGeneration();

            const revisionBeforeSession =
                this.#revision;

            const session =
                await this.session.checkSession();

            if (
                this.#disposed ||
                this.#revision !==
                    revisionBeforeSession ||
                !this.logout.isGenerationCurrent(
                    generation
                )
            ) {

                return this.failure(
                    'STATE_REQUEST_CANCELLED',
                    'สถานะเกมเปลี่ยนแปลง'
                );

            }

            if (!session.success) {

                this.clear('SESSION_CHECK_FAILED');

                return this.failure(
                    session.code,
                    session.message
                );

            }

            if (
                !session.authenticated ||
                !session.userId
            ) {

                this.#authUserId = null;

                this.clear('AUTH_REQUIRED');

                return this.failure(
                    'AUTH_REQUIRED',
                    'กรุณาเข้าสู่ระบบก่อน'
                );

            }

            const userId = session.userId;

            if (this.#authUserId !== userId) {

                this.#authUserId = userId;

                this.clear('ACCOUNT_CHANGED');

            }

            if (
                !force &&
                this.isCacheValid() &&
                this.#snapshot.userId === userId
            ) {

                return {

                    success: true,
                    code: 'STATE_CACHE_HIT',
                    source: 'cache',
                    snapshot: this.#snapshot

                };

            }

            if (
                this.#pending &&
                this.#pending.userId === userId &&
                this.#pending.generation === generation
            ) {

                return await this.#pending.promise;

            }

            const revision = this.#revision;

            const request = {
                userId,
                generation,
                promise: null
            };

            this.#pending = request;

            request.promise = Promise.resolve().then(
                () => this.#fetchState(
                    revision,
                    generation,
                    userId
                )
            );

            try {

                return await request.promise;

            } finally {

                if (this.#pending === request) {

                    this.#pending = null;

                }

            }

        } catch {

            return this.failure(
                'STATE_LOAD_FAILED',
                'ไม่สามารถโหลดข้อมูลเกมได้'
            );

        }

    }


    async #fetchState(
        revision,
        generation,
        userId
    ) {

        const cancelled = () => this.failure(

            'STATE_REQUEST_CANCELLED',

            'สถานะบัญชีหรือข้อมูลเกมเปลี่ยนแปลง'

        );

        try {

            if (!this.#isCurrent(
                revision, generation, userId
            )) {
                return cancelled();
            }

            const result =
                await this.player.loadGameState();

            if (!this.#isCurrent(
                revision, generation, userId
            )) {
                return cancelled();
            }

            if (!result.success) {

                this.clear('STATE_FETCH_FAILED');

                return this.failure(
                    result.code,
                    result.message
                );

            }

            if (result.userId !== userId) {

                this.clear('IDENTITY_MISMATCH');

                return this.failure(
                    'STATE_IDENTITY_MISMATCH',
                    'ข้อมูลเกมไม่ตรงกับบัญชี'
                );

            }

            const normalized =
                this.normalizeState(
                    result.gameState,
                    userId
                );

            if (!normalized.success) {

                this.clear('INVALID_SERVER_STATE');

                return normalized;

            }

            const current =
                await this.session.checkSession();

            if (!this.#isCurrent(
                revision, generation, userId
            )) {
                return cancelled();
            }

            if (
                !current.success ||
                !current.authenticated ||
                current.userId !== userId
            ) {

                this.clear('SESSION_CHANGED');

                return cancelled();

            }

            this.#snapshot = normalized.snapshot;
            this.#loadedAt = this.clock();
            this.#generation = generation;

            this.#notify('STATE_UPDATED');

            if (!this.#isCurrent(
                revision, generation, userId
            )) {
                return cancelled();
            }

            return {

                success: true,
                code: 'STATE_LOADED',
                source: 'server',
                snapshot: this.#snapshot

            };

        } catch {

            if (!this.#isCurrent(
                revision, generation, userId
            )) {
                return cancelled();
            }

            this.clear('STATE_FETCH_FAILED');

            return this.failure(
                'STATE_LOAD_FAILED',
                'ไม่สามารถโหลดข้อมูลเกมได้'
            );

        }

    }


    async refresh() {

        return this.load({ force: true });

    }

}


export const gameState = new GameState();
