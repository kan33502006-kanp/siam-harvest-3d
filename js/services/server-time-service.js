
/**
 * Siam Harvest 3D
 * Server Time Synchronization Service
 * Version: 1.0.0
 *
 * Server-authoritative time estimation.
 * No database mutations.
 */

import { authService }
    from './auth-service.js';

import { getSupabaseClient }
    from './supabase-client.js';


export const TIME_CONFIG = Object.freeze({

    cacheTTL: 60000,

    maxRTT: 5000,

    maxOfflineAge: 300000,

    clockJumpTolerance: 2000

});


export class ServerTimeService {

    constructor({

        auth = authService,

        clientProvider = getSupabaseClient,

        monotonicNow = () => performance.now(),

        wallNow = () => Date.now()

    } = {}) {

        this.auth = auth;

        this.clientProvider = clientProvider;

        this.monotonicNow = monotonicNow;

        this.wallNow = wallNow;

        this.anchor = null;

        this.pending = null;

        this.generation = 0;

        this.subscription = null;

        this.listenerPromise = null;

    }


    failure(code, message) {

        return {
            success: false,
            code,
            message
        };

    }


    clear() {

        this.generation++;

        this.anchor = null;

        this.pending = null;

    }


    isSyncing() {

        return this.pending !== null;

    }


    async start() {

        if (this.subscription) {

            return { success: true };

        }

        if (!this.listenerPromise) {

            this.listenerPromise = (async () => {

                this.subscription =
                    await this.auth.onAuthStateChange(
                        (event, session) => {

                            const userId =
                                session?.user?.id;

                            if (
                                event === 'SIGNED_OUT' ||

                                (
                                    this.anchor &&
                                    this.anchor.userId !== userId
                                ) ||

                                (
                                    this.pending &&
                                    this.pending.userId !== userId
                                )
                            ) {

                                this.clear();

                            }

                        }
                    );

                return { success: true };

            })().catch(() => {

                return this.failure(
                    'TIME_LISTENER_FAILED',
                    'ไม่สามารถติดตามสถานะบัญชีได้'
                );

            }).finally(() => {

                this.listenerPromise = null;

            });

        }

        return this.listenerPromise;

    }


    parseTimestamp(value) {

        if (
            typeof value === 'number' &&
            Number.isSafeInteger(value) &&
            value >= 0 &&
            value <= 8640000000000000
        ) {

            return value;

        }

        if (
            typeof value !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
        ) {

            return null;

        }

        const parsed = Date.parse(value);

        return Number.isSafeInteger(parsed) &&
            parsed >= 0

            ? parsed

            : null;

    }


    validateServerTime(data) {

        const timestamp =
            this.parseTimestamp(data?.server_time);

        const unix = data?.unix_timestamp_ms;

        if (
            timestamp === null ||
            !Number.isSafeInteger(unix) ||
            unix <= 0 ||
            data?.timezone !== 'UTC' ||
            Math.abs(timestamp - unix) > 1
        ) {

            return this.failure(
                'INVALID_SERVER_TIME',
                'ข้อมูลเวลาจาก Server ไม่ถูกต้อง'
            );

        }

        return {

            success: true,

            timestampMs: unix,

            timezone: 'UTC'

        };

    }


    calculateSample({

        serverTimeMs,

        sentAt,

        receivedAt

    } = {}) {

        if (
            !Number.isSafeInteger(serverTimeMs) ||
            serverTimeMs <= 0 ||
            !Number.isFinite(sentAt) ||
            !Number.isFinite(receivedAt) ||
            sentAt < 0 ||
            receivedAt < sentAt
        ) {

            return this.failure(
                'INVALID_TIME_SAMPLE',
                'ข้อมูลการวัดเวลาไม่ถูกต้อง'
            );

        }

        const rtt = receivedAt - sentAt;

        if (rtt > TIME_CONFIG.maxRTT) {

            return this.failure(
                'TIME_LATENCY_TOO_HIGH',
                'การเชื่อมต่อล่าช้าเกินกำหนด'
            );

        }

        return {

            success: true,

            sample: Object.freeze({

                serverTimeMs,

                rttMs: rtt,

                estimatedServerTimeMs:
                    serverTimeMs + rtt / 2,

                monotonicAnchorMs:
                    receivedAt

            })

        };

    }


    getStatus() {

        const anchor = this.anchor;

        if (!anchor) {

            return Object.freeze({

                synchronized: false,

                fresh: false,

                usable: false,

                syncing: this.isSyncing(),

                ageMs: null,

                rttMs: null,

                clockChanged: false

            });

        }

        const age =
            this.monotonicNow() -
            anchor.monotonicAnchorMs;

        const wallElapsed =
            this.wallNow() -
            anchor.wallAnchorMs;

        const validAge =
            Number.isFinite(age) &&
            age >= 0;

        const clockChanged =

            !validAge ||

            !Number.isFinite(wallElapsed) ||

            Math.abs(wallElapsed - age) >
                TIME_CONFIG.clockJumpTolerance;

        return Object.freeze({

            synchronized: true,

            fresh:
                validAge &&
                !clockChanged &&
                age < TIME_CONFIG.cacheTTL,

            usable:
                validAge &&
                !clockChanged &&
                age <= TIME_CONFIG.maxOfflineAge,

            syncing: this.isSyncing(),

            ageMs: validAge ? age : null,

            rttMs: anchor.rttMs,

            clockChanged

        });

    }


    isCacheValid() {

        return this.getStatus().fresh;

    }


    now() {

        const status = this.getStatus();

        if (!this.anchor || !status.usable) {

            return this.failure(

                status.clockChanged
                    ? 'TIME_RESYNC_REQUIRED'
                    : 'TIME_NOT_SYNCHRONIZED',

                'กรุณาซิงค์เวลากับ Server ใหม่'

            );

        }

        const timestampMs = Math.floor(

            this.anchor.estimatedServerTimeMs +

            status.ageMs

        );

        if (this.parseTimestamp(timestampMs) === null) {

            return this.failure(
                'INVALID_ESTIMATED_TIME',
                'เวลาประมาณการไม่ถูกต้อง'
            );

        }

        return {

            success: true,

            timestampMs,

            isoTime:
                new Date(timestampMs).toISOString(),

            timezone: 'UTC',

            estimated: true,

            stale: !status.fresh,

            rttMs: status.rttMs

        };

    }


    async sync({ force = false } = {}) {

        try {

            const started = await this.start();

            if (!started.success) {

                return started;

            }

            const generation = this.generation;

            const verified = await this.auth.getUser();

            if (generation !== this.generation) {

                return this.failure(
                    'TIME_REQUEST_CANCELLED',
                    'สถานะบัญชีเปลี่ยนแปลง'
                );

            }

            const userId = verified.data?.user?.id;

            if (verified.error || !userId) {

                const missingSession =

                    verified.error?.name ===
                        'AuthSessionMissingError' ||

                    verified.error?.status === 401 ||

                    (!verified.error && !userId);

                if (missingSession) {

                    this.clear();

                }

                return this.failure(

                    missingSession
                        ? 'AUTH_REQUIRED'
                        : 'AUTH_VERIFICATION_FAILED',

                    'ไม่สามารถยืนยันบัญชีได้'

                );

            }

            if (
                (this.anchor &&
                    this.anchor.userId !== userId) ||

                (this.pending &&
                    this.pending.userId !== userId)
            ) {

                this.clear();

            }

            if (this.pending) {

                return this.pending.promise;

            }

            if (!force && this.isCacheValid()) {

                return {

                    ...this.now(),

                    source: 'cache'

                };

            }

            const request = {

                userId,

                generation: this.generation,

                promise: null

            };

            this.pending = request;

            request.promise = this.performSync(request)

                .finally(() => {

                    if (this.pending === request) {

                        this.pending = null;

                    }

                });

            return request.promise;

        } catch {

            return this.failure(
                'TIME_SYNC_FAILED',
                'ไม่สามารถซิงค์เวลากับ Server ได้'
            );

        }

    }


    async performSync(request) {

        const cancelled = () =>

            request.generation !== this.generation ||

            this.pending !== request;

        try {

            const client =
                await this.clientProvider();

            if (cancelled()) {

                return this.failure(
                    'TIME_REQUEST_CANCELLED',
                    'สถานะบัญชีเปลี่ยนแปลง'
                );

            }

            const sentAt =
                this.monotonicNow();

            const response =
                await client.rpc('get_server_time');

            const receivedAt =
                this.monotonicNow();

            const wallAnchorMs =
                this.wallNow();

            const verified =
                await this.auth.getUser();

            if (
                cancelled() ||
                verified.error ||
                verified.data?.user?.id !== request.userId
            ) {

                return this.failure(
                    'TIME_REQUEST_CANCELLED',
                    'สถานะบัญชีเปลี่ยนแปลง'
                );

            }

            if (response.error) {

                return this.failure(
                    'TIME_RPC_FAILED',
                    'ไม่สามารถอ่านเวลาจาก Server ได้'
                );

            }

            const validated =
                this.validateServerTime(response.data);

            if (!validated.success) {

                return validated;

            }

            const calculated = this.calculateSample({

                serverTimeMs:
                    validated.timestampMs,

                sentAt,

                receivedAt

            });

            if (!calculated.success) {

                return calculated;

            }

            this.anchor = Object.freeze({

                ...calculated.sample,

                wallAnchorMs,

                userId: request.userId

            });

            return {

                ...this.now(),

                source: 'server'

            };

        } catch {

            return this.failure(
                'TIME_SYNC_FAILED',
                'ไม่สามารถซิงค์เวลากับ Server ได้'
            );

        }

    }


    async refresh() {

        return this.sync({ force: true });

    }


    formatDuration(seconds) {

        if (
            !Number.isSafeInteger(seconds) ||
            seconds < 0
        ) {

            return null;

        }

        const days =
            Math.floor(seconds / 86400);

        const hours =
            Math.floor(seconds % 86400 / 3600);

        const minutes =
            Math.floor(seconds % 3600 / 60);

        const secs = seconds % 60;

        const pad = value =>
            String(value).padStart(2, '0');

        const clock =

            `${pad(hours)}:` +
            `${pad(minutes)}:` +
            `${pad(secs)}`;

        return days > 0

            ? `${days}d ${clock}`

            : clock;

    }


    calculateCountdown({

        readyAt,

        nowMs

    } = {}) {

        const target =
            this.parseTimestamp(readyAt);

        if (
            target === null ||
            this.parseTimestamp(nowMs) === null ||
            typeof nowMs !== 'number'
        ) {

            return this.failure(
                'INVALID_COUNTDOWN_TIME',
                'ข้อมูลเวลานับถอยหลังไม่ถูกต้อง'
            );

        }

        const remainingMs =
            Math.max(0, target - nowMs);

        const remainingSeconds =
            Math.ceil(remainingMs / 1000);

        return {

            success: true,

            remainingMs,

            remainingSeconds,

            formatted:
                this.formatDuration(remainingSeconds),

            readyEstimate:
                remainingMs === 0,

            estimateOnly: true

        };

    }


    getCountdown(readyAt) {

        const current = this.now();

        if (!current.success) {

            return current;

        }

        return {

            ...this.calculateCountdown({

                readyAt,

                nowMs: current.timestampMs

            }),

            stale: current.stale

        };

    }


    calculateProgress({

        startedAt,

        readyAt,

        nowMs

    } = {}) {

        const start =
            this.parseTimestamp(startedAt);

        const end =
            this.parseTimestamp(readyAt);

        if (
            start === null ||
            end === null ||
            end < start ||
            typeof nowMs !== 'number' ||
            this.parseTimestamp(nowMs) === null
        ) {

            return this.failure(
                'INVALID_PROGRESS_TIME',
                'ข้อมูลระยะเวลาไม่ถูกต้อง'
            );

        }

        const durationMs = end - start;

        const elapsedMs = Math.min(

            durationMs,

            Math.max(0, nowMs - start)

        );

        const progressPercent =

            durationMs === 0

                ? (nowMs >= end ? 100 : 0)

                : Number(
                    (
                        elapsedMs /
                        durationMs * 100
                    ).toFixed(2)
                );

        const countdown =
            this.calculateCountdown({

                readyAt: end,

                nowMs

            });

        return {

            ...countdown,

            durationMs,

            elapsedMs,

            progressPercent

        };

    }


    getProgress({ startedAt, readyAt } = {}) {

        const current = this.now();

        if (!current.success) {

            return current;

        }

        return {

            ...this.calculateProgress({

                startedAt,

                readyAt,

                nowMs: current.timestampMs

            }),

            stale: current.stale

        };

    }

}


export const serverTimeService =
    new ServerTimeService();
