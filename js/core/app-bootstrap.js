
/**
 * Siam Harvest 3D
 * Application Bootstrap
 */

import { GAME_CONFIG }
    from '../config/game-config.js';

import { screenManager }
    from '../ui/screen-manager.js';

import { authUI }
    from '../ui/auth-ui.js';


export class AppBootstrap {

    constructor() {

        this.initialized = false;
        this.initializing = false;

    }


    async initialize() {

        if (

            this.initialized ||

            this.initializing

        ) return;

        this.initializing = true;

        try {

            screenManager.show('loading');

            screenManager.setLoading(

                20,

                'กำลังตรวจสอบระบบ...'

            );

            this.validateEnvironment();

            this.renderVersion();

            this.bindEvents();

            screenManager.setLoading(

                50,

                'กำลังเชื่อมต่อระบบบัญชี...'

            );

            await authUI.initialize();

            this.initialized = true;

            console.info(

                GAME_CONFIG.name +
                ' ' +
                GAME_CONFIG.version

            );

            console.info(
                'AUTH_UI_INITIALIZED'
            );

        } catch (error) {

            console.error(

                'APPLICATION_INIT_FAILED',

                error?.message

            );

            screenManager.showError(

                'ไม่สามารถเริ่มต้นเกมได้ กรุณาลองใหม่'

            );

        } finally {

            this.initializing = false;

        }

    }


    validateEnvironment() {

        if (

            typeof Promise !== 'function' ||

            !document.getElementById('app')

        ) {

            throw new Error(
                'INVALID_ENVIRONMENT'
            );

        }

        const screens = [

            'loading',
            'login',
            'register',
            'error',
            'player',
            'auth-recovery'

        ];

        for (const name of screens) {

            if (

                !document.querySelector(

                    '[data-screen="' +
                    name +
                    '"]'

                )

            ) {

                throw new Error(
                    'SCREEN_MISSING: ' + name
                );

            }

        }

    }


    renderVersion() {

        document.querySelectorAll(

            '[data-version]'

        ).forEach(element => {

            element.textContent =

                'Version ' +
                GAME_CONFIG.version;

        });

    }


    bindEvents() {

        const retry =
            document.getElementById(
                'retry-button'
            );

        if (retry) {

            retry.onclick = () => {

                window.location.reload();

            };

        }

    }

}
