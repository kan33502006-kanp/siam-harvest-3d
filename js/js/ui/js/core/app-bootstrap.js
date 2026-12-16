
import { GAME_CONFIG }
    from '../config/game-config.js';

import { screenManager }
    from '../ui/screen-manager.js';

export class AppBootstrap {

    constructor() {
        this.initialized = false;
        this.eventsBound = false;
    }

    async initialize() {

        if (this.initialized) return;

        try {

            screenManager.show('loading');

            screenManager.setLoading(
                20,
                'กำลังตรวจสอบระบบ...'
            );

            this.validateEnvironment();

            screenManager.setLoading(
                50,
                'กำลังเตรียมหน้าจอเกม...'
            );

            this.bindEvents();
            this.renderVersion();

            screenManager.setLoading(
                100,
                'ระบบพร้อมใช้งาน'
            );

            await new Promise(resolve => {
                requestAnimationFrame(() => {
                    requestAnimationFrame(resolve);
                });
            });

            screenManager.show(
                GAME_CONFIG.ui.defaultScreen
            );

            this.initialized = true;

            console.info(
                `${GAME_CONFIG.name} ${GAME_CONFIG.version}`
            );

            console.info('Application initialized.');

        } catch (error) {

            console.error(error);

            screenManager.showError(
                'ไม่สามารถเริ่มต้นเกมได้ กรุณาลองใหม่'
            );

        }

    }

    validateEnvironment() {

        if (typeof Promise === 'undefined') {
            throw new Error('Browser not supported');
        }

        if (!document.getElementById('app')) {
            throw new Error('Application root not found');
        }

        const requiredScreens = [
            'loading',
            'login',
            'register',
            'error'
        ];

        requiredScreens.forEach(name => {

            if (!document.querySelector(
                `[data-screen="${name}"]`
            )) {
                throw new Error(
                    `Missing screen: ${name}`
                );
            }

        });

    }

    renderVersion() {

        document.querySelectorAll('[data-version]')
            .forEach(element => {

                element.textContent =
                    `Version ${GAME_CONFIG.version}`;

            });

    }

    bindEvents() {

        if (this.eventsBound) return;

        document.querySelectorAll('[data-navigate]')
            .forEach(button => {

                button.addEventListener('click', () => {

                    screenManager.show(
                        button.dataset.navigate
                    );

                });

            });

        const loginForm =
            document.getElementById('login-form');

        const registerForm =
            document.getElementById('register-form');

        loginForm.addEventListener('submit', event => {

            event.preventDefault();

            screenManager.notify(
                'ระบบ Login จะเชื่อมต่อ Supabase ในขั้นตอนถัดไป',
                'info'
            );

        });

        registerForm.addEventListener('submit', event => {

            event.preventDefault();

            const password =
                document.getElementById(
                    'register-password'
                ).value;

            const confirmPassword =
                document.getElementById(
                    'register-confirm-password'
                ).value;

            const displayName =
                document.getElementById(
                    'register-name'
                ).value.trim();

            if (!displayName) {

                screenManager.notify(
                    'กรุณาระบุชื่อผู้เล่น',
                    'error'
                );

                return;

            }

            if (
                password.length <
                GAME_CONFIG.authentication.minPasswordLength
            ) {

                screenManager.notify(
                    'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร',
                    'error'
                );

                return;

            }

            if (password !== confirmPassword) {

                screenManager.notify(
                    'รหัสผ่านทั้งสองช่องไม่ตรงกัน',
                    'error'
                );

                return;

            }

            screenManager.notify(
                'ระบบ Register จะเชื่อมต่อ Supabase ในขั้นตอนถัดไป',
                'info'
            );

        });

        document.getElementById('retry-button')
            .addEventListener('click', () => {
                window.location.reload();
            });

        this.eventsBound = true;

    }

}
