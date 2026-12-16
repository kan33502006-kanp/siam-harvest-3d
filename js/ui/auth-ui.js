
/**
 * Siam Harvest 3D
 * Authentication UI Controller
 * Version: 1.0.0
 */

import { screenManager }
    from './screen-manager.js';

import { authService }
    from '../services/auth-service.js';

import { registerService }
    from '../services/register-service.js';

import { loginService }
    from '../services/login-service.js';

import { sessionService }
    from '../services/session-service.js';

import { logoutService }
    from '../services/logout-service.js';


export class AuthUI {

    constructor() {

        this.bound = false;
        this.busy = false;
        this.playerState = null;
        this.activeUserId = null;
        this.retryAction = 'restore';
        this.subscription = null;
        this.authRevision = 0;
        this.authEventPending = false;
        this.authEventTimer = null;

    }


    element(id) {

        const element =
            document.getElementById(id);

        if (!element) {

            throw new Error(
                'UI_ELEMENT_MISSING: ' + id
            );

        }

        return element;

    }


    setBusy(value) {

        this.busy = value;

        document.querySelectorAll(

            '#login-form input, ' +
            '#login-form button, ' +
            '#register-form input, ' +
            '#register-form button, ' +
            '[data-navigate], ' +
            '#logout-button, ' +
            '#auth-retry-button, ' +
            '#auth-recovery-logout'

        ).forEach(element => {

            element.disabled = value;

        });

    }


    clearPasswords() {

        [

            'login-password',
            'register-password',
            'register-confirm-password'

        ].forEach(id => {

            this.element(id).value = '';

        });

    }


    clearPlayer() {

        this.playerState = null;
        this.activeUserId = null;

        [

            'player-name',
            'player-farm-name',
            'player-level',
            'player-coins',
            'player-gems',
            'player-exp',
            'player-plots',
            'player-barn',
            'player-silo'

        ].forEach(id => {

            this.element(id).textContent = '—';

        });

    }


    showGuest() {

        this.clearPlayer();

        this.clearPasswords();

        screenManager.show('login');

    }


    showRecovery(message, action = 'restore') {

        this.clearPlayer();

        this.retryAction = action;

        this.element(
            'auth-recovery-message'
        ).textContent = message;

        screenManager.show('auth-recovery');

    }


    showLoading(message) {

        screenManager.show('loading');

        screenManager.setLoading(
            50,
            message
        );

    }


    async execute(task) {

        if (this.busy) return;

        this.setBusy(true);

        try {

            await task();

        } catch {

            this.showRecovery(

                'ระบบเกิดข้อผิดพลาด กรุณาลองใหม่',

                this.retryAction

            );

        } finally {

            this.setBusy(false);

            if (this.authEventPending) {

                this.scheduleAuthCheck();

            }

        }

    }


    renderPlayer(result) {

        const state = result.gameState;

        const generation =
            logoutService.getGeneration();

        if (

            !logoutService.isGenerationCurrent(
                generation
            ) ||

            state?.profile?.id !== result.userId

        ) {

            throw new Error(
                'PLAYER_RENDER_BLOCKED'
            );

        }

        this.playerState = state;
        this.activeUserId = result.userId;

        const values = {

            'player-name':
                state.profile.display_name,

            'player-farm-name':
                state.farm.farm_name,

            'player-level':
                state.profile.level,

            'player-coins':
                state.wallet.coins,

            'player-gems':
                state.wallet.gems,

            'player-exp':
                state.profile.exp,

            'player-plots':
                state.plots.length,

            'player-barn':
                state.storage.barn.used +
                '/' +
                state.storage.barn.capacity,

            'player-silo':
                state.storage.silo.used +
                '/' +
                state.storage.silo.capacity

        };

        for (const [id, value]
            of Object.entries(values)) {

            this.element(id).textContent =
                String(value);

        }

        screenManager.show('player');

    }


    async restorePlayer(expectedUserId = null) {

        this.retryAction = 'restore';

        this.clearPlayer();

        this.showLoading(
            'กำลังตรวจสอบบัญชีและโหลดฟาร์ม...'
        );

        const revision = this.authRevision;

        const result =
            await sessionService.restoreSession();

        if (revision !== this.authRevision) {

            this.showRecovery(
                'สถานะบัญชีเปลี่ยนแปลง กรุณาลองใหม่'
            );

            return;

        }

        if (!result.success) {

            this.showRecovery(result.message);

            return;

        }

        if (!result.authenticated) {

            this.showGuest();

            return;

        }

        if (

            expectedUserId &&

            result.userId !== expectedUserId

        ) {

            this.showRecovery(
                'ข้อมูลบัญชีไม่ตรงกัน'
            );

            return;

        }

        // Remove previous runtime before activation

        if (logoutService.getCleanupCount() > 0) {

            const cleanup =
                await logoutService.runCleanup();

            if (!cleanup.success) {

                this.showRecovery(

                    'ไม่สามารถล้างข้อมูลเดิมได้',

                    'logout'

                );

                return;

            }

        }

        if (

            revision !== this.authRevision ||

            !logoutService.activateRuntime()

        ) {

            this.showRecovery(
                'ไม่สามารถเปิดระบบผู้เล่นได้'
            );

            return;

        }

        logoutService.registerCleanup(

            'auth-ui-player-state',

            () => this.clearPlayer()

        );

        this.renderPlayer(result);

        screenManager.notify(

            'เข้าสู่ฟาร์มสำเร็จ',

            'success'

        );

    }


    async handleLogin() {

        if (this.busy) return;

        const email =
            this.element('login-email').value;

        const password =
            this.element('login-password').value;

        this.clearPasswords();

        await this.execute(async () => {

            this.retryAction = 'restore';

            const result =
                await loginService.login({

                    email,
                    password

                });

            if (!result.success) {

                screenManager.show('login');

                screenManager.notify(

                    result.message,

                    'error'

                );

                return;

            }

            this.element('login-form').reset();

            await this.restorePlayer(
                result.userId
            );

        });

    }


    async handleRegister() {

        if (this.busy) return;

        const values = {

            displayName:
                this.element(
                    'register-name'
                ).value,

            email:
                this.element(
                    'register-email'
                ).value,

            password:
                this.element(
                    'register-password'
                ).value,

            confirmPassword:
                this.element(
                    'register-confirm-password'
                ).value

        };

        this.clearPasswords();

        await this.execute(async () => {

            this.retryAction = 'restore';

            const result =
                await registerService.register(
                    values
                );

            if (!result.success) {

                screenManager.show('register');

                screenManager.notify(

                    result.message,

                    'error'

                );

                return;

            }

            this.element('register-form').reset();

            if (

                result.requiresEmailConfirmation ||

                !result.sessionExists

            ) {

                this.showGuest();

                screenManager.notify(

                    'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ',

                    'success'

                );

                return;

            }

            await this.restorePlayer(
                result.userId
            );

        });

    }


    async handleLogout() {

        await this.execute(async () => {

            this.retryAction = 'logout';

            this.authRevision++;

            this.clearPlayer();

            this.clearPasswords();

            this.showLoading(
                'กำลังออกจากเกม...'
            );

            const result =
                await logoutService.logout();

            if (!result.success) {

                this.showRecovery(

                    result.message,

                    'logout'

                );

                return;

            }

            this.element('login-form').reset();

            this.element('register-form').reset();

            this.retryAction = 'restore';

            this.showGuest();

            screenManager.notify(

                'ออกจากเกมสำเร็จ',

                'success'

            );

        });

    }


    scheduleAuthCheck() {

        this.authEventPending = true;

        if (

            this.busy ||

            this.authEventTimer !== null

        ) return;

        // Run outside the Supabase auth callback

        this.authEventTimer = setTimeout(() => {

            this.authEventTimer = null;

            if (this.busy) return;

            this.authEventPending = false;

            this.execute(async () => {

                if (this.retryAction === 'logout') {

                    return;

                }

                const current =
                    await sessionService.checkSession();

                if (!current.success) {

                    this.showRecovery(
                        current.message
                    );

                    return;

                }

                if (!current.authenticated) {

                    const result =
                        await logoutService.logout();

                    if (!result.success) {

                        this.showRecovery(

                            result.message,

                            'logout'

                        );

                        return;

                    }

                    // Keep an open registration form

                    if (

                        screenManager.currentScreen
                            !== 'register'

                    ) {

                        this.showGuest();

                    }

                    return;

                }

                if (

                    current.userId !==
                        this.activeUserId ||

                    screenManager.currentScreen
                        !== 'player'

                ) {

                    await this.restorePlayer(
                        current.userId
                    );

                }

            });

        }, 0);

    }


    bindEvents() {

        if (this.bound) return;

        this.element('login-form')
            .addEventListener('submit', event => {

                event.preventDefault();

                this.handleLogin();

            });

        this.element('register-form')
            .addEventListener('submit', event => {

                event.preventDefault();

                this.handleRegister();

            });

        this.element('logout-button')
            .addEventListener('click', () => {

                this.handleLogout();

            });

        this.element('auth-recovery-logout')
            .addEventListener('click', () => {

                this.handleLogout();

            });

        this.element('auth-retry-button')
            .addEventListener('click', () => {

                if (this.retryAction === 'logout') {

                    this.handleLogout();

                } else {

                    this.execute(
                        () => this.restorePlayer()
                    );

                }

            });

        document.querySelectorAll(
            '[data-navigate]'
        ).forEach(button => {

            button.addEventListener(
                'click',
                () => {

                    if (this.busy) return;

                    const target =
                        button.dataset.navigate;

                    if (

                        target === 'login' ||

                        target === 'register'

                    ) {

                        this.clearPasswords();

                        screenManager.show(target);

                    }

                }
            );

        });

        this.bound = true;

    }


    async initialize() {

        this.bindEvents();

        await this.execute(async () => {

            if (!this.subscription) {

                this.subscription =
                    await authService.onAuthStateChange(

                        (event, session) => {

                            if (

                                event === 'SIGNED_OUT' ||

                                (

                                    this.activeUserId &&

                                    session?.user?.id !==
                                        this.activeUserId

                                )

                            ) {

                                this.authRevision++;

                                this.clearPlayer();

                                this.showLoading(
                                    'กำลังตรวจสอบสถานะบัญชี...'
                                );

                            }

                            if (

                                event === 'SIGNED_OUT' ||

                                event === 'SIGNED_IN' ||

                                event === 'USER_UPDATED'

                            ) {

                                this.scheduleAuthCheck();

                            }

                        }

                    );

            }

            await this.restorePlayer();

        });

    }

}


export const authUI = new AuthUI();
