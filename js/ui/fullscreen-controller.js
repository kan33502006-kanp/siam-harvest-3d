
/* ==========================================
   SIAM HARVEST 3D
   Fullscreen & Landscape Controller
   Version: 1.0.0
   ========================================== */

export const FULLSCREEN_CONTROLLER_VERSION = '1.0.0';

const STYLE_ID = 'sh-orientation-controller-css';

const STYLE_URL = new URL(
    '../../css/orientation-controller.css',
    import.meta.url
).href;

const activeControllers = new WeakMap();

function failure(code, message = '') {

    return {
        success: false,
        code,
        message
    };
}

export function classifyOrientation(width, height) {

    if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0
    ) {
        return 'unknown';
    }

    if (width === height) {
        return 'square';
    }

    return width > height
        ? 'landscape'
        : 'portrait';
}

function getFullscreenElement() {

    return document.fullscreenElement ||
        document.webkitFullscreenElement ||
        null;
}

function createElement(tag, className, text = '') {

    const element = document.createElement(tag);

    element.className = className;

    if (text) {
        element.textContent = text;
    }

    return element;
}

export class FullscreenController {

    constructor() {

        this.root = null;
        this.events = null;
        this.resizeObserver = null;

        this.styleLink = null;
        this.ownsStyle = false;

        this.button = null;
        this.overlay = null;
        this.overlayButton = null;

        this.initialized = false;
        this.initializing = false;
        this.destroying = false;
        this.pending = false;

        this.generation = 0;
        this.lockOwned = false;
        this.portraitDismissed = false;

        this.previousOrientation = null;
        this.state = null;

        this.options = {
            preferLandscape: true,
            portraitProtection: true,
            autoLockLandscape: true
        };
    }

    isInitialized() {

        return this.initialized &&
            Boolean(this.root?.isConnected);
    }

    async loadStyles() {

        const existing =
            document.getElementById(STYLE_ID);

        if (existing) {

            if (
                existing.tagName !== 'LINK' ||
                existing.href !== STYLE_URL ||
                !existing.sheet
            ) {
                throw new Error(
                    'ORIENTATION_STYLE_CONFLICT'
                );
            }

            this.styleLink = existing;
            this.ownsStyle = false;

            return;
        }

        const link =
            document.createElement('link');

        link.id = STYLE_ID;
        link.rel = 'stylesheet';
        link.href = STYLE_URL;

        this.styleLink = link;
        this.ownsStyle = true;

        await new Promise((resolve, reject) => {

            const finish = error => {

                clearTimeout(timer);

                link.onload = null;
                link.onerror = null;

                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            };

            const timer = setTimeout(() => {

                finish(
                    new Error('ORIENTATION_STYLE_TIMEOUT')
                );

            }, 10000);

            link.onload = () => finish();

            link.onerror = () => finish(
                new Error('ORIENTATION_STYLE_FAILED')
            );

            document.head.append(link);
        });
    }

    getCapabilities() {

        const root = this.root;

        const requestSupported = Boolean(
            root &&
            (
                typeof root.requestFullscreen === 'function' ||
                typeof root.webkitRequestFullscreen === 'function'
            )
        );

        const exitSupported = Boolean(
            typeof document.exitFullscreen === 'function' ||
            typeof document.webkitExitFullscreen === 'function'
        );

        const enabled =
            document.fullscreenEnabled ??
            document.webkitFullscreenEnabled ??
            requestSupported;

        return Object.freeze({

            fullscreenSupported:
                requestSupported &&
                exitSupported &&
                Boolean(enabled),

            orientationLockSupported:
                typeof screen.orientation?.lock === 'function',

            orientationUnlockSupported:
                typeof screen.orientation?.unlock === 'function',

            visualViewportSupported:
                Boolean(window.visualViewport),

            resizeObserverSupported:
                typeof ResizeObserver === 'function',

            touchDevice:
                navigator.maxTouchPoints > 0 ||
                window.matchMedia('(pointer: coarse)').matches
        });
    }

    readViewport() {

        const rect =
            this.root?.getBoundingClientRect();

        const width =
            rect?.width || window.innerWidth;

        const height =
            rect?.height || window.innerHeight;

        return {

            width,
            height,

            orientation:
                classifyOrientation(width, height),

            pixelRatio:
                window.devicePixelRatio || 1
        };
    }

    getState() {

        return this.state;
    }

    emitState(reason) {

        if (!this.root) return;

        this.root.dispatchEvent(

            new CustomEvent(
                'sh:display-change',
                {
                    detail: Object.freeze({
                        reason,
                        ...this.state
                    })
                }
            )
        );
    }

    refresh(reason = 'manual') {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        const viewport = this.readViewport();

        const capabilities = this.getCapabilities();

        if (
            viewport.orientation !==
            this.previousOrientation
        ) {
            this.portraitDismissed = false;
        }

        this.previousOrientation =
            viewport.orientation;

        const fullscreen =
            getFullscreenElement() === this.root;

        const portraitWarning =

            this.options.preferLandscape &&
            this.options.portraitProtection &&
            capabilities.touchDevice &&
            viewport.orientation === 'portrait' &&
            !this.portraitDismissed;

        const nextState = Object.freeze({

            ...viewport,

            fullscreen,

            fullscreenSupported:
                capabilities.fullscreenSupported,

            orientationLockSupported:
                capabilities.orientationLockSupported,

            orientationLocked:
                this.lockOwned,

            touchDevice:
                capabilities.touchDevice,

            portraitWarning
        });

        const changed =
            JSON.stringify(this.state) !==
            JSON.stringify(nextState);

        this.state = nextState;

        this.root.dataset.orientation =
            viewport.orientation;

        this.root.dataset.fullscreen =
            String(fullscreen);

        this.button.textContent =
            fullscreen ? '↙' : '⛶';

        const label = fullscreen
            ? 'ออกจากโหมดเต็มหน้าจอ'
            : 'เปิดโหมดเต็มหน้าจอ';

        this.button.title = label;

        this.button.setAttribute(
            'aria-label',
            label
        );

        this.button.setAttribute(
            'aria-pressed',
            String(fullscreen)
        );

        this.button.hidden =
            !capabilities.fullscreenSupported;

        this.overlay.hidden =
            !portraitWarning;

        if (changed) {
            this.emitState(reason);
        }

        return {
            success: true,
            code: 'DISPLAY_STATE_UPDATED',
            state: this.state
        };
    }

    createControls() {

        this.button = createElement(
            'button',
            'sh-fullscreen-toggle',
            '⛶'
        );

        this.button.type = 'button';

        this.overlay = createElement(
            'section',
            'sh-orientation-overlay'
        );

        this.overlay.hidden = true;

        this.overlay.setAttribute(
            'role',
            'region'
        );

        this.overlay.setAttribute(
            'aria-label',
            'คำแนะนำการหมุนหน้าจอ'
        );

        const content = createElement(
            'div',
            'sh-orientation-content'
        );

        const icon = createElement(
            'div',
            'sh-rotate-icon'
        );

        icon.setAttribute('aria-hidden', 'true');

        icon.innerHTML = `
            <svg viewBox="0 0 100 100"
                 width="100%" height="100%"
                 fill="none"
                 stroke="currentColor"
                 stroke-width="4"
                 stroke-linecap="round"
                 stroke-linejoin="round">

                <rect x="32" y="14"
                      width="36" height="72"
                      rx="7"/>

                <path d="M44 21 H56"/>
                <path d="M46 79 H54"/>

                <path d="M15 48
                         A35 35 0 0 1 48 10"/>

                <path d="M37 8 L48 10 L43 21"/>

                <path d="M85 52
                         A35 35 0 0 1 52 90"/>

                <path d="M63 92 L52 90 L57 79"/>

            </svg>
        `;

        const title = createElement(
            'h2',
            'sh-rotate-title',
            'กรุณาหมุนหน้าจอ'
        );

        const description = createElement(
            'p',
            'sh-rotate-description',
            'วิถีเกษตรไทยออกแบบสำหรับการเล่นแนวนอน เพื่อให้เห็นพื้นที่ฟาร์มได้เต็มหน้าจอ'
        );

        this.overlayButton = createElement(
            'button',
            'sh-rotate-button',
            'เล่นต่อในแนวตั้ง'
        );

        this.overlayButton.type = 'button';

        content.append(
            icon,
            title,
            description,
            this.overlayButton
        );

        this.overlay.append(content);

        this.root.append(
            this.button,
            this.overlay
        );
    }

    bindEvents() {

        this.events = new AbortController();

        const options = {
            signal: this.events.signal
        };

        const refresh = () => {

            this.refresh('viewport-change');
        };

        const fullscreenChanged = () => {

            if (
                getFullscreenElement() !== this.root
            ) {
                this.unlockLandscape();
            }

            this.refresh('fullscreen-change');
        };

        window.addEventListener(
            'resize',
            refresh,
            options
        );

        window.addEventListener(
            'orientationchange',
            refresh,
            options
        );

        window.visualViewport?.addEventListener(
            'resize',
            refresh,
            options
        );

        screen.orientation?.addEventListener(
            'change',
            refresh,
            options
        );

        document.addEventListener(
            'fullscreenchange',
            fullscreenChanged,
            options
        );

        document.addEventListener(
            'webkitfullscreenchange',
            fullscreenChanged,
            options
        );

        this.button.addEventListener(
            'click',
            async () => {

                const result =
                    await this.toggleFullscreen();

                if (!result.success) {

                    console.warn(
                        'FULLSCREEN_ACTION:',
                        result
                    );
                }
            },
            options
        );

        this.overlayButton.addEventListener(
            'click',
            () => {

                this.dismissPortraitWarning();
            },
            options
        );

        if (
            typeof ResizeObserver === 'function'
        ) {

            this.resizeObserver =
                new ResizeObserver(refresh);

            this.resizeObserver.observe(this.root);
        }
    }

    async initialize(root, options = {}) {

        if (
            this.initializing ||
            this.destroying
        ) {
            return failure('CONTROLLER_BUSY');
        }

        if (this.isInitialized()) {

            return root === this.root
                ? {
                    success: true,
                    code: 'CONTROLLER_ALREADY_READY'
                }
                : failure('CONTROLLER_ROOT_CONFLICT');
        }

        if (
            !(root instanceof HTMLElement) ||
            !root.isConnected ||
            !root.classList.contains('sh-game-root')
        ) {
            return failure('INVALID_GAME_ROOT');
        }

        if (activeControllers.has(root)) {

            return failure(
                'DUPLICATE_CONTROLLER_BLOCKED'
            );
        }

        if (
            options === null ||
            typeof options !== 'object'
        ) {
            return failure('INVALID_OPTIONS');
        }

        const allowedOptions = [
            'preferLandscape',
            'portraitProtection',
            'autoLockLandscape'
        ];

        for (const key of Object.keys(options)) {

            if (
                !allowedOptions.includes(key) ||
                typeof options[key] !== 'boolean'
            ) {
                return failure('INVALID_OPTIONS');
            }
        }

        this.initializing = true;

        this.root = root;

        activeControllers.set(root, this);

        this.options = {

            preferLandscape: true,
            portraitProtection: true,
            autoLockLandscape: true,

            ...options
        };

        const generation = ++this.generation;

        try {

            await this.loadStyles();

            if (
                generation !== this.generation ||
                !root.isConnected
            ) {
                throw new Error(
                    'CONTROLLER_INITIALIZATION_CANCELLED'
                );
            }

            this.createControls();
            this.bindEvents();

            this.initialized = true;

            this.refresh('initialized');

            return {

                success: true,

                code: 'FULLSCREEN_CONTROLLER_READY',

                state: this.state,

                capabilities:
                    this.getCapabilities()
            };

        } catch (error) {

            this.cleanup();

            return failure(
                'CONTROLLER_INITIALIZATION_FAILED',
                error.message
            );

        } finally {

            this.initializing = false;
        }
    }

    async lockLandscape() {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        if (
            !this.options.preferLandscape
        ) {
            return failure('LANDSCAPE_NOT_REQUESTED');
        }

        if (
            typeof screen.orientation?.lock !== 'function' ||
            typeof screen.orientation?.unlock !== 'function'
        ) {
            return failure('ORIENTATION_LOCK_UNSUPPORTED');
        }

        if (
            getFullscreenElement() !== this.root
        ) {
            return failure('FULLSCREEN_REQUIRED');
        }

        const generation = this.generation;

        try {

            await screen.orientation.lock('landscape');

            if (
                generation !== this.generation ||
                getFullscreenElement() !== this.root
            ) {

                screen.orientation.unlock();

                return failure(
                    'ORIENTATION_LOCK_CANCELLED'
                );
            }

            this.lockOwned = true;

            this.refresh('landscape-locked');

            return {
                success: true,
                code: 'LANDSCAPE_LOCKED'
            };

        } catch (error) {

            return failure(
                'ORIENTATION_LOCK_DENIED',
                error.message
            );
        }
    }

    unlockLandscape() {

        if (!this.lockOwned) {

            return {
                success: true,
                code: 'NO_OWNED_ORIENTATION_LOCK'
            };
        }

        try {

            screen.orientation.unlock();

            this.lockOwned = false;

            return {
                success: true,
                code: 'ORIENTATION_UNLOCKED'
            };

        } catch (error) {

            return failure(
                'ORIENTATION_UNLOCK_FAILED',
                error.message
            );
        }
    }

    async enterFullscreen() {

        if (
            !this.isInitialized() ||
            this.destroying
        ) {
            return failure('CONTROLLER_NOT_READY');
        }

        if (this.pending) {

            return failure(
                'FULLSCREEN_REQUEST_IN_PROGRESS'
            );
        }

        if (
            getFullscreenElement() === this.root
        ) {
            return {
                success: true,
                code: 'ALREADY_FULLSCREEN'
            };
        }

        if (getFullscreenElement()) {

            return failure(
                'OTHER_FULLSCREEN_ELEMENT_ACTIVE'
            );
        }

        if (
            !this.getCapabilities().fullscreenSupported
        ) {
            return failure('FULLSCREEN_UNSUPPORTED');
        }

        const root = this.root;
        const generation = this.generation;

        this.pending = true;
        this.button.disabled = true;

        try {

            const request =
                root.requestFullscreen ||
                root.webkitRequestFullscreen;

            // Must originate from a user interaction.
            await request.call(root);

            if (
                generation !== this.generation
            ) {
                return failure(
                    'FULLSCREEN_REQUEST_CANCELLED'
                );
            }

            if (
                getFullscreenElement() !== root
            ) {
                return failure(
                    'FULLSCREEN_NOT_CONFIRMED'
                );
            }

            let orientationResult = null;

            if (
                this.options.autoLockLandscape &&
                this.getCapabilities().touchDevice
            ) {

                orientationResult =
                    await this.lockLandscape();
            }

            this.refresh('fullscreen-entered');

            return {

                success: true,

                code: 'FULLSCREEN_ENTERED',

                orientationResult,

                state: this.state
            };

        } catch (error) {

            return failure(
                'FULLSCREEN_REQUEST_DENIED',
                error.message
            );

        } finally {

            this.pending = false;

            if (this.button) {
                this.button.disabled = false;
            }
        }
    }

    async exitFullscreen() {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        if (this.pending) {

            return failure(
                'FULLSCREEN_REQUEST_IN_PROGRESS'
            );
        }

        if (
            getFullscreenElement() !== this.root
        ) {
            return {
                success: true,
                code: 'NOT_IN_GAME_FULLSCREEN'
            };
        }

        this.pending = true;
        this.button.disabled = true;

        try {

            const exit =
                document.exitFullscreen ||
                document.webkitExitFullscreen;

            if (typeof exit !== 'function') {

                return failure(
                    'FULLSCREEN_EXIT_UNSUPPORTED'
                );
            }

            await exit.call(document);

            if (
                getFullscreenElement() === this.root
            ) {
                return failure(
                    'FULLSCREEN_EXIT_NOT_CONFIRMED'
                );
            }

            const unlockResult =
                this.unlockLandscape();

            this.refresh('fullscreen-exited');

            return {

                success: true,

                code: 'FULLSCREEN_EXITED',

                unlockResult,

                state: this.state
            };

        } catch (error) {

            return failure(
                'FULLSCREEN_EXIT_FAILED',
                error.message
            );

        } finally {

            this.pending = false;

            if (this.button) {
                this.button.disabled = false;
            }
        }
    }

    async toggleFullscreen() {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        return getFullscreenElement() === this.root

            ? this.exitFullscreen()

            : this.enterFullscreen();
    }

    dismissPortraitWarning() {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        this.portraitDismissed = true;

        return this.refresh('portrait-dismissed');
    }

    setPortraitProtection(enabled) {

        if (!this.isInitialized()) {

            return failure('CONTROLLER_NOT_READY');
        }

        if (typeof enabled !== 'boolean') {

            return failure('INVALID_PROTECTION_VALUE');
        }

        this.options.portraitProtection = enabled;

        this.portraitDismissed = false;

        return this.refresh(
            'portrait-protection-changed'
        );
    }

    cleanup() {

        this.generation++;

        this.events?.abort();

        this.resizeObserver?.disconnect();

        this.events = null;
        this.resizeObserver = null;

        this.button?.remove();
        this.overlay?.remove();

        this.button = null;
        this.overlay = null;
        this.overlayButton = null;

        if (this.root) {

            delete this.root.dataset.orientation;
            delete this.root.dataset.fullscreen;

            if (
                activeControllers.get(this.root) === this
            ) {
                activeControllers.delete(this.root);
            }
        }

        if (this.ownsStyle) {
            this.styleLink?.remove();
        }

        this.styleLink = null;
        this.ownsStyle = false;

        this.root = null;
        this.state = null;

        this.initialized = false;
        this.pending = false;

        this.previousOrientation = null;
        this.portraitDismissed = false;
    }

    async destroy() {

        if (
            this.initializing ||
            this.pending ||
            this.destroying
        ) {
            return failure('CONTROLLER_BUSY');
        }

        this.destroying = true;

        try {

            if (
                this.root &&
                getFullscreenElement() === this.root
            ) {

                const result =
                    await this.exitFullscreen();

                if (!result.success) {
                    return result;
                }
            }

            const unlockResult =
                this.unlockLandscape();

            if (!unlockResult.success) {
                return unlockResult;
            }

            this.cleanup();

            return {

                success: true,

                code: 'FULLSCREEN_CONTROLLER_DESTROYED'
            };

        } finally {

            this.destroying = false;
        }
    }
}

export const fullscreenController =
    new FullscreenController();
