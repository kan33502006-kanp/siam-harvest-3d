
/* ==========================================
   SIAM HARVEST 3D
   Game Layout Foundation
   Version: 1.0.0
   ========================================== */

export const GAME_LAYOUT_VERSION = '1.0.0';

const ROOT_ID = 'sh-game-root';

const STYLE_ID = 'sh-fullscreen-game-css';

const STYLE_URL = new URL(

    '../../css/fullscreen-game.css',

    import.meta.url

).href;

const MENU_CONFIG = Object.freeze({

    left: Object.freeze([

        {
            id: 'quests',
            icon: '📜',
            label: 'ภารกิจ'
        },

        {
            id: 'friends',
            icon: '👥',
            label: 'เพื่อน'
        }

    ]),

    right: Object.freeze([

        {
            id: 'settings',
            icon: '⚙️',
            label: 'ตั้งค่า'
        },

        {
            id: 'camera',
            icon: '🎥',
            label: 'กล้อง'
        }

    ]),

    bottom: Object.freeze([

        {
            id: 'farming',
            icon: '🌾',
            label: 'ปลูกพืช'
        },

        {
            id: 'inventory',
            icon: '🧺',
            label: 'คลังสินค้า'
        },

        {
            id: 'building',
            icon: '🏠',
            label: 'ก่อสร้าง'
        },

        {
            id: 'market',
            icon: '🛒',
            label: 'ตลาด'
        },

        {
            id: 'map',
            icon: '🗺️',
            label: 'แผนที่'
        }

    ])

});


function createElement(

    tag,

    className = '',

    text = ''

) {

    const element =
        document.createElement(tag);

    if (className) {

        element.className = className;

    }

    if (text !== '') {

        element.textContent = text;

    }

    return element;

}


export class GameLayout {

    constructor() {

        this.root = null;

        this.elements = {};

        this.styleLink = null;

        this.ownsStyle = false;

        this.mounting = false;

        this.generation = 0;

        this.events = null;

        this.previousFocus = null;

    }


    isMounted() {

        return Boolean(

            this.root?.isConnected

        );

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
                    'GAME_STYLE_CONFLICT'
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

            const timeout = setTimeout(() => {

                finish(

                    new Error(
                        'GAME_STYLE_TIMEOUT'
                    )

                );

            }, 10000);

            const finish = error => {

                clearTimeout(timeout);

                link.onload = null;

                link.onerror = null;

                if (error) {

                    reject(error);

                } else {

                    resolve();

                }

            };

            link.onload = () => finish();

            link.onerror = () => finish(

                new Error(
                    'GAME_STYLE_LOAD_FAILED'
                )

            );

            document.head.append(link);

        });

    }


    createMenuButton(config) {

        const button = createElement(

            'button',

            'sh-game-button sh-hud-panel'

        );

        button.type = 'button';

        button.dataset.action = config.id;

        button.setAttribute(

            'aria-label',

            config.label

        );

        const icon = createElement(

            'span',

            'sh-button-icon',

            config.icon

        );

        icon.setAttribute(

            'aria-hidden',

            'true'

        );

        const label = createElement(

            'span',

            'sh-button-label',

            config.label

        );

        button.append(icon, label);

        return button;

    }


    createNavigation(

        className,

        items,

        label

    ) {

        const nav = createElement(

            'nav',

            className

        );

        nav.setAttribute(

            'aria-label',

            label

        );

        items.forEach(config => {

            nav.append(

                this.createMenuButton(config)

            );

        });

        return nav;

    }


    createPlayerHUD() {

        const panel = createElement(

            'section',

            'sh-player-hud sh-hud-panel'

        );

        panel.setAttribute(

            'aria-label',

            'ข้อมูลผู้เล่น'

        );

        const level = createElement(

            'div',

            'sh-level',

            '—'

        );

        const details = createElement(

            'div',

            'sh-player-details'

        );

        const name = createElement(

            'div',

            'sh-player-name',

            'กำลังโหลดผู้เล่น'

        );

        const expTrack = createElement(

            'div',

            'sh-exp-track'

        );

        expTrack.setAttribute(

            'role',

            'progressbar'

        );

        expTrack.setAttribute(
            'aria-label', 'EXP'
        );

        expTrack.setAttribute(
            'aria-valuemin', '0'
        );

        expTrack.setAttribute(
            'aria-valuemax', '100'
        );

        expTrack.setAttribute(
            'aria-valuenow', '0'
        );

        const expFill = createElement(

            'div',

            'sh-exp-fill'

        );

        const expText = createElement(

            'div',

            'sh-exp-text',

            'EXP — / —'

        );

        expTrack.append(expFill);

        details.append(

            name,

            expTrack,

            expText

        );

        panel.append(

            level,

            details

        );

        Object.assign(this.elements, {

            playerHUD: panel,

            playerName: name,

            playerLevel: level,

            expTrack,

            expFill,

            expText

        });

        return panel;

    }


    createCurrencyHUD() {

        const panel = createElement(

            'section',

            'sh-currency-hud'

        );

        const coins = createElement(

            'div',

            'sh-currency sh-hud-panel'

        );

        coins.setAttribute(

            'aria-label',

            'Coins'

        );

        const coinIcon = createElement(

            'span',

            'sh-coin-icon'

        );

        const coinValue = createElement(

            'span',

            'sh-coin-value',

            '—'

        );

        coins.append(

            coinIcon,

            coinValue

        );

        const gems = createElement(

            'div',

            'sh-currency sh-hud-panel'

        );

        gems.setAttribute(

            'aria-label',

            'Gems'

        );

        const gemIcon = createElement(

            'span',

            'sh-gem-icon'

        );

        const gemValue = createElement(

            'span',

            'sh-gem-value',

            '—'

        );

        gems.append(

            gemIcon,

            gemValue

        );

        panel.append(coins, gems);

        Object.assign(this.elements, {

            currencyHUD: panel,

            coinValue,

            gemValue

        });

        return panel;

    }


    async mount({

        container = document.body

    } = {}) {

        if (this.mounting) {

            return {

                success: false,

                code: 'LAYOUT_MOUNT_IN_PROGRESS'

            };

        }

        if (this.isMounted()) {

            return {

                success: true,

                code: 'LAYOUT_ALREADY_MOUNTED'

            };

        }

        if (

            !(container instanceof HTMLElement) ||

            !container.isConnected

        ) {

            return {

                success: false,

                code: 'INVALID_LAYOUT_CONTAINER'

            };

        }

        if (document.getElementById(ROOT_ID)) {

            return {

                success: false,

                code: 'LAYOUT_ROOT_CONFLICT'

            };

        }

        this.mounting = true;

        const generation = ++this.generation;

        try {

            await this.loadStyles();

            if (

                generation !== this.generation

            ) {

                return {

                    success: false,

                    code: 'LAYOUT_MOUNT_CANCELLED'

                };

            }

            if (

                !container.isConnected ||

                document.getElementById(ROOT_ID)

            ) {

                throw new Error(
                    'LAYOUT_CONTAINER_CHANGED'
                );

            }

            this.previousFocus =
                document.activeElement;

            this.events =
                new AbortController();

            const root = createElement(

                'section',

                'sh-game-root'

            );

            root.id = ROOT_ID;

            root.tabIndex = -1;

            root.setAttribute(

                'aria-label',

                'Siam Harvest 3D'

            );

            this.root = root;

            const world = createElement(

                'div',

                'sh-world'

            );

            world.setAttribute(

                'aria-label',

                'พื้นที่โลกสามมิติ'

            );

            const hud = createElement(

                'div',

                'sh-hud'

            );

            const playerHUD =
                this.createPlayerHUD();

            const currencyHUD =
                this.createCurrencyHUD();

            const leftNav =
                this.createNavigation(

                    'sh-side-nav sh-side-left',

                    MENU_CONFIG.left,

                    'เมนูด้านซ้าย'

                );

            const rightNav =
                this.createNavigation(

                    'sh-side-nav sh-side-right',

                    MENU_CONFIG.right,

                    'เมนูด้านขวา'

                );

            const bottomNav =
                this.createNavigation(

                    'sh-bottom-nav',

                    MENU_CONFIG.bottom,

                    'เมนูหลัก'

                );

            hud.append(

                playerHUD,

                currencyHUD,

                leftNav,

                rightNav,

                bottomNav

            );

            const dialogLayer = createElement(

                'div',

                'sh-dialog-layer'

            );

            const notificationLayer =
                createElement(

                    'div',

                    'sh-notification-layer'

                );

            notificationLayer.setAttribute(

                'aria-live',

                'polite'

            );

            const loadingLayer = createElement(

                'div',

                'sh-loading-layer',

                'กำลังโหลดเกม...'

            );

            loadingLayer.hidden = true;

            root.append(

                world,

                hud,

                dialogLayer,

                notificationLayer,

                loadingLayer

            );

            Object.assign(this.elements, {

                root,

                world,

                hud,

                leftNav,

                rightNav,

                bottomNav,

                dialogLayer,

                notificationLayer,

                loadingLayer

            });

            root.addEventListener(

                'click',

                event => {

                    const button =
                        event.target.closest(

                            'button[data-action]'

                        );

                    if (

                        !button ||

                        !root.contains(button)

                    ) return;

                    root.dispatchEvent(

                        new CustomEvent(

                            'sh:menu-action',

                            {

                                detail: {

                                    action:
                                        button.dataset.action

                                },

                                bubbles: false

                            }

                        )

                    );

                },

                {

                    signal:
                        this.events.signal

                }

            );

            container.append(root);

            root.focus({

                preventScroll: true

            });

            return {

                success: true,

                code: 'GAME_LAYOUT_MOUNTED'

            };

        } catch (error) {

            this.destroy();

            return {

                success: false,

                code: 'GAME_LAYOUT_MOUNT_FAILED',

                message: error.message

            };

        } finally {

            this.mounting = false;

        }

    }


    getWorldContainer() {

        return this.isMounted()

            ? this.elements.world

            : null;

    }


    getElements() {

        return this.isMounted()

            ? Object.freeze({

                ...this.elements

            })

            : null;

    }


    setLoading(visible) {

        if (

            !this.isMounted() ||

            typeof visible !== 'boolean'

        ) {

            return false;

        }

        this.elements.loadingLayer.hidden =

            !visible;

        return true;

    }


    getStatus() {

        return Object.freeze({

            version: GAME_LAYOUT_VERSION,

            mounted: this.isMounted(),

            mounting: this.mounting,

            hasWorld: Boolean(

                this.elements.world?.isConnected

            ),

            hasHUD: Boolean(

                this.elements.hud?.isConnected

            ),

            menuCount:

                this.root?.querySelectorAll(

                    'button[data-action]'

                ).length ?? 0

        });

    }


    destroy() {

        this.generation++;

        this.events?.abort();

        this.events = null;

        this.root?.remove();

        this.root = null;

        this.elements = {};

        if (this.ownsStyle) {

            this.styleLink?.remove();

        }

        this.styleLink = null;

        this.ownsStyle = false;

        if (

            this.previousFocus?.isConnected

        ) {

            this.previousFocus.focus({

                preventScroll: true

            });

        }

        this.previousFocus = null;

        return {

            success: true,

            code: 'GAME_LAYOUT_DESTROYED'

        };

    }

}


export const gameLayout = new GameLayout();
