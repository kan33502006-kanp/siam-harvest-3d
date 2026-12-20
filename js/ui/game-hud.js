
/* ==========================================
   SIAM HARVEST 3D
   Authentic Thai Farm - Game HUD Controller
   Version: 1.0.0
   ========================================== */

import {
    createHUDIcon,
    hasHUDIcon
} from './hud-icons.js';

export const GAME_HUD_VERSION = '1.0.0';

const STYLE_ID = 'sh-game-hud-css';

const STYLE_URL = new URL(
    '../../css/game-hud.css',
    import.meta.url
).href;

const THEME_CLASS = 'sh-authentic-hud';

const activeRoots = new WeakMap();

const MENU_ACTIONS = Object.freeze([
    'quests',
    'friends',
    'settings',
    'camera',
    'farming',
    'inventory',
    'building',
    'market',
    'map'
]);

let styleRecord = null;

function failure(code, message = '') {

    return {
        success: false,
        code,
        message
    };
}

function validInteger(value, min = 0) {

    return Number.isSafeInteger(value) &&
        value >= min;
}

/* ==========================================
   SHARED STYLESHEET MANAGEMENT
   ========================================== */

async function acquireStyles() {

    if (styleRecord) {

        const record = styleRecord;

        record.users++;

        try {

            await record.ready;

            return record;

        } catch (error) {

            releaseStyles(record);

            throw error;
        }
    }

    const existing =
        document.getElementById(STYLE_ID);

    if (existing) {

        if (
            existing.tagName !== 'LINK' ||
            existing.href !== STYLE_URL ||
            !existing.sheet
        ) {

            throw new Error(
                'HUD_STYLE_CONFLICT'
            );
        }

        styleRecord = {

            link: existing,

            owned: false,

            users: 1,

            ready: Promise.resolve()
        };

        return styleRecord;
    }

    const link =
        document.createElement('link');

    link.id = STYLE_ID;

    link.rel = 'stylesheet';

    link.href = STYLE_URL;

    const record = {

        link,

        owned: true,

        users: 1,

        ready: null
    };

    record.ready = new Promise(
        (resolve, reject) => {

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
                    new Error('HUD_STYLE_TIMEOUT')
                );

            }, 10000);

            link.onload = () => finish();

            link.onerror = () => finish(
                new Error('HUD_STYLE_LOAD_FAILED')
            );
        }
    );

    styleRecord = record;

    document.head.append(link);

    try {

        await record.ready;

        return record;

    } catch (error) {

        releaseStyles(record);

        throw error;
    }
}

function releaseStyles(record) {

    if (!record) return;

    record.users--;

    if (record.users <= 0) {

        if (record.owned) {

            record.link.remove();
        }

        if (styleRecord === record) {

            styleRecord = null;
        }
    }
}

/* ==========================================
   DISPLAY VALIDATION
   ========================================== */

export function validateHUDDisplay(data) {

    if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data)
    ) {

        return failure('INVALID_HUD_DATA');
    }

    const {

        displayName,
        level,
        currentExp,
        requiredExp,
        coins,
        gems,
        isMaxLevel = false

    } = data;

    if (
        typeof displayName !== 'string' ||
        displayName.trim().length < 1 ||
        displayName.trim().length > 50
    ) {

        return failure('INVALID_DISPLAY_NAME');
    }

    if (
        !validInteger(level, 1) ||
        level > 100
    ) {

        return failure('INVALID_LEVEL');
    }

    if (
        !validInteger(currentExp) ||
        !validInteger(requiredExp)
    ) {

        return failure('INVALID_EXP');
    }

    if (
        typeof isMaxLevel !== 'boolean' ||
        isMaxLevel !== (level === 100)
    ) {

        return failure('INVALID_MAX_LEVEL');
    }

    if (
        !isMaxLevel &&
        (
            requiredExp === 0 ||
            currentExp >= requiredExp
        )
    ) {

        return failure('INVALID_EXP_RANGE');
    }

    if (
        isMaxLevel &&
        requiredExp !== 0
    ) {

        return failure('INVALID_MAX_LEVEL_EXP');
    }

    if (
        !validInteger(coins) ||
        !validInteger(gems)
    ) {

        return failure('INVALID_CURRENCY');
    }

    const progressPercent = isMaxLevel

        ? 100

        : Math.round(
            currentExp / requiredExp * 10000
        ) / 100;

    return {

        success: true,

        code: 'HUD_DISPLAY_VALIDATED',

        display: Object.freeze({

            displayName: displayName.trim(),

            level,

            currentExp,

            requiredExp,

            coins,

            gems,

            isMaxLevel,

            progressPercent
        })
    };
}

/* ==========================================
   GAME HUD CONTROLLER
   ========================================== */

export class GameHUD {

    constructor() {

        this.layout = null;

        this.root = null;

        this.elements = null;

        this.initialized = false;

        this.initializing = false;

        this.style = null;

        this.originalIcons = [];

        this.originalDisplay = null;

        this.display = null;

        this.themeOwned = false;
    }

    isInitialized() {

        return this.initialized &&
            Boolean(this.root?.isConnected) &&
            this.layout?.getElements()?.root ===
                this.root;
    }

    getDisplay() {

        return this.isInitialized()
            ? this.display
            : null;
    }

    inspectLayout(layout) {

        if (
            !layout ||
            typeof layout.isMounted !== 'function' ||
            typeof layout.getElements !== 'function' ||
            !layout.isMounted()
        ) {

            return failure('INVALID_GAME_LAYOUT');
        }

        const elements = layout.getElements();

        const required = [

            'root',
            'hud',
            'playerName',
            'playerLevel',
            'expTrack',
            'expFill',
            'expText',
            'coinValue',
            'gemValue'

        ];

        if (
            !elements ||
            required.some(key =>

                !(elements[key] instanceof HTMLElement) ||

                !elements[key].isConnected ||

                !elements.root?.contains(elements[key])
            )
        ) {

            return failure('HUD_ELEMENTS_MISSING');
        }

        const buttons = [

            ...elements.root.querySelectorAll(
                '.sh-hud button[data-action]'
            )

        ];

        const actions = buttons.map(
            button => button.dataset.action
        );

        if (
            buttons.length !== MENU_ACTIONS.length ||
            new Set(actions).size !== MENU_ACTIONS.length ||
            MENU_ACTIONS.some(
                action => !actions.includes(action)
            )
        ) {

            return failure('HUD_MENU_MISMATCH');
        }

        const iconTargets = [];

        for (const button of buttons) {

            const target =
                button.querySelector('.sh-button-icon');

            const name = button.dataset.action;

            if (!target || !hasHUDIcon(name)) {

                return failure('HUD_ICON_TARGET_MISSING');
            }

            iconTargets.push({
                target,
                name
            });
        }

        const coinTarget =
            elements.root.querySelector(
                '.sh-coin-icon'
            );

        const gemTarget =
            elements.root.querySelector(
                '.sh-gem-icon'
            );

        if (!coinTarget || !gemTarget) {

            return failure('CURRENCY_ICON_MISSING');
        }

        iconTargets.push(

            {
                target: coinTarget,
                name: 'coins'
            },

            {
                target: gemTarget,
                name: 'gems'
            }
        );

        return {

            success: true,

            elements,

            iconTargets
        };
    }

    saveOriginalDisplay() {

        const e = this.elements;

        this.originalDisplay = {

            playerName: e.playerName.textContent,

            playerLevel: e.playerLevel.textContent,

            expText: e.expText.textContent,

            expWidth: e.expFill.style.width,

            expNow:
                e.expTrack.getAttribute('aria-valuenow'),

            expValueText:
                e.expTrack.getAttribute('aria-valuetext'),

            coins: e.coinValue.textContent,

            gems: e.gemValue.textContent
        };
    }

    restoreOriginalDisplay() {

        if (
            !this.elements ||
            !this.originalDisplay
        ) return;

        const e = this.elements;

        const original = this.originalDisplay;

        e.playerName.textContent =
            original.playerName;

        e.playerLevel.textContent =
            original.playerLevel;

        e.expText.textContent =
            original.expText;

        e.expFill.style.width =
            original.expWidth;

        e.coinValue.textContent =
            original.coins;

        e.gemValue.textContent =
            original.gems;

        if (original.expNow === null) {

            e.expTrack.removeAttribute(
                'aria-valuenow'
            );

        } else {

            e.expTrack.setAttribute(
                'aria-valuenow',
                original.expNow
            );
        }

        if (original.expValueText === null) {

            e.expTrack.removeAttribute(
                'aria-valuetext'
            );

        } else {

            e.expTrack.setAttribute(
                'aria-valuetext',
                original.expValueText
            );
        }
    }

    async initialize(layout) {

        if (this.initializing) {

            return failure('HUD_INITIALIZING');
        }

        if (this.isInitialized()) {

            return layout === this.layout

                ? {
                    success: true,
                    code: 'HUD_ALREADY_READY'
                }

                : failure('HUD_LAYOUT_CONFLICT');
        }

        if (this.root) {

            this.cleanup();
        }

        const inspection =
            this.inspectLayout(layout);

        if (!inspection.success) {

            return inspection;
        }

        const root =
            inspection.elements.root;

        if (
            activeRoots.has(root) ||
            root.classList.contains(THEME_CLASS)
        ) {

            return failure(
                'DUPLICATE_HUD_BLOCKED'
            );
        }

        this.initializing = true;

        this.layout = layout;

        this.root = root;

        this.elements = inspection.elements;

        activeRoots.set(root, this);

        try {

            this.style =
                await acquireStyles();

            if (
                !layout.isMounted() ||
                layout.getElements()?.root !== root
            ) {

                throw new Error(
                    'HUD_LAYOUT_CHANGED'
                );
            }

            this.saveOriginalDisplay();

            for (
                const item of inspection.iconTargets
            ) {

                const icon =
                    createHUDIcon(item.name);

                this.originalIcons.push({

                    target: item.target,

                    nodes: [
                        ...item.target.childNodes
                    ]
                });

                item.target.replaceChildren(icon);
            }

            root.classList.add(THEME_CLASS);

            this.themeOwned = true;

            this.initialized = true;

            return {

                success: true,

                code: 'GAME_HUD_READY',

                iconCount:
                    this.originalIcons.length
            };

        } catch (error) {

            this.cleanup();

            return failure(
                'HUD_INITIALIZATION_FAILED',
                error.message
            );

        } finally {

            this.initializing = false;
        }
    }

    setPlayerDisplay(data) {

        if (!this.isInitialized()) {

            return failure('HUD_NOT_READY');
        }

        const result =
            validateHUDDisplay(data);

        if (!result.success) {

            return result;
        }

        const d = result.display;

        const e = this.elements;

        e.playerName.textContent =
            d.displayName;

        e.playerLevel.textContent =
            String(d.level);

        e.expFill.style.width =
            `${d.progressPercent}%`;

        e.expTrack.setAttribute(

            'aria-valuenow',

            String(d.progressPercent)
        );

        const expLabel = d.isMaxLevel

            ? 'MAX LEVEL'

            : `${d.currentExp.toLocaleString('en-US')} / ${
                d.requiredExp.toLocaleString('en-US')
            } EXP`;

        e.expText.textContent = expLabel;

        e.expTrack.setAttribute(

            'aria-valuetext',

            expLabel
        );

        e.coinValue.textContent =
            d.coins.toLocaleString('en-US');

        e.gemValue.textContent =
            d.gems.toLocaleString('en-US');

        this.display = d;

        return {

            success: true,

            code: 'HUD_DISPLAY_UPDATED',

            display: d
        };
    }

    clearDisplay() {

        if (!this.isInitialized()) {

            return failure('HUD_NOT_READY');
        }

        const e = this.elements;

        e.playerName.textContent =
            'กำลังโหลดผู้เล่น';

        e.playerLevel.textContent = '—';

        e.expText.textContent = 'EXP — / —';

        e.expFill.style.width = '0%';

        e.expTrack.setAttribute(
            'aria-valuenow',
            '0'
        );

        e.expTrack.removeAttribute(
            'aria-valuetext'
        );

        e.coinValue.textContent = '—';

        e.gemValue.textContent = '—';

        this.display = null;

        return {

            success: true,

            code: 'HUD_DISPLAY_CLEARED'
        };
    }

    getStatus() {

        const ready = this.isInitialized();

        return Object.freeze({

            version: GAME_HUD_VERSION,

            initialized: ready,

            initializing: this.initializing,

            theme: ready
                ? 'authentic-thai-farm'
                : null,

            iconCount: ready

                ? this.root.querySelectorAll(
                    '.sh-art-icon'
                ).length

                : 0,

            hasDisplay:
                ready && this.display !== null
        });
    }

    cleanup() {

        this.restoreOriginalDisplay();

        for (const original of this.originalIcons) {

            original.target.replaceChildren(
                ...original.nodes
            );
        }

        this.originalIcons = [];

        if (this.root) {

            if (this.themeOwned) {

                this.root.classList.remove(
                    THEME_CLASS
                );
            }

            if (
                activeRoots.get(this.root) === this
            ) {

                activeRoots.delete(this.root);
            }
        }

        releaseStyles(this.style);

        this.style = null;

        this.themeOwned = false;

        this.originalDisplay = null;

        this.display = null;

        this.elements = null;

        this.root = null;

        this.layout = null;

        this.initialized = false;
    }

    destroy() {

        if (this.initializing) {

            return failure('HUD_INITIALIZING');
        }

        this.cleanup();

        return {

            success: true,

            code: 'GAME_HUD_DESTROYED'
        };
    }
}

export const gameHUD = new GameHUD();
