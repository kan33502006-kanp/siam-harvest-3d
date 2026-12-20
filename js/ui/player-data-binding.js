
/**
 * Siam Harvest 3D - Player Data Binding
 * Version 1.0.0 | Phase 11H-04.04-D
 */
import { authUI } from './auth-ui.js';
import { gameState } from '../core/game-state.js';
import { gameLayout } from './game-layout.js';
import { gameHUD, validateHUDDisplay } from './game-hud.js';

export const PLAYER_DATA_BINDING_VERSION = '1.0.0';

const success = code => ({ success: true, code });
const failure = code => ({ success: false, code });
const validInt = value => Number.isSafeInteger(value) && value >= 0;
const requiredText = (...values) => values.find(
    value => typeof value === 'string' && value.trim().length > 0
)?.trim();
const number = value => value.toLocaleString('en-US');

// Existing level_master design: cumulative EXP = 25 * (L - 1) * L.
// HUD displays progress within the current level, not lifetime EXP.
export function mapPlayerHUD(snapshot) {
    const profile = snapshot?.profile;
    const farm = snapshot?.farm;
    const wallet = snapshot?.wallet;
    const storage = snapshot?.storage;
    const level = profile?.level;
    const totalExp = profile?.exp;
    const displayName = requiredText(
        profile?.displayName, profile?.display_name
    );
    const farmName = requiredText(
        farm?.farmName, farm?.farm_name, farm?.name
    );

    if (!Number.isSafeInteger(level) || level < 1 || level > 100 ||
        !validInt(totalExp) || !displayName || !farmName ||
        !validInt(wallet?.coins) || !validInt(wallet?.gems) ||
        !Array.isArray(snapshot?.plots) ||
        !Array.isArray(snapshot?.buildings) ||
        !validInt(storage?.barn?.used) ||
        !validInt(storage?.barn?.capacity) ||
        !validInt(storage?.silo?.used) ||
        !validInt(storage?.silo?.capacity)) {
        throw new Error('INVALID_PLAYER_HUD_SNAPSHOT');
    }

    const isMaxLevel = level === 100;
    const levelStart = 25 * (level - 1) * level;
    const currentExp = totalExp - levelStart;
    const requiredExp = isMaxLevel ? 0 : 50 * level;

    const display = {
        displayName, level, currentExp, requiredExp,
        coins: wallet.coins, gems: wallet.gems, isMaxLevel
    };
    const validated = validateHUDDisplay(display);
    if (!validated.success) throw new Error(validated.code);

    return {
        display: validated.display,
        details: {
            farm: farmName,
            barn: number(storage.barn.used) + '/' +
                number(storage.barn.capacity),
            silo: number(storage.silo.used) + '/' +
                number(storage.silo.capacity),
            plots: number(snapshot.plots.length),
            buildings: number(snapshot.buildings.length),
            totalExp: number(totalExp)
        }
    };
}

// ==========================================
// VIEW ADAPTER: keep existing HUD and dashboard
// ==========================================
class PlayerHUDView {
    constructor() {
        this.host = null;
        this.panel = null;
        this.fields = {};
        this.fallback = null;
        this.refreshButton = null;
        this.ownsLayout = false;
        this.ownsHUD = false;
    }

    makeButton(text, action, id) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = id;
        button.className = 'btn btn-secondary';
        button.textContent = text;
        Object.assign(button.style, {
            width: 'auto',
            padding: '5px 9px',
            fontSize: '12px',
            flex: '1 1 auto'
        });
        button.addEventListener('click', action);
        return button;
    }

    async mount(binding) {
        const screen = document.getElementById('player-screen');
        const card = screen?.querySelector('.player-card');

        if (!screen || !card || gameLayout.isMounted() ||
            gameHUD.isInitialized() ||
            document.getElementById('sh-player-hud-host')) {
            return failure('HUD_BINDING_MOUNT_CONFLICT');
        }

        const host = document.createElement('div');
        host.id = 'sh-player-hud-host';
        host.hidden = true;
        host.style.display = 'none';
        this.host = host;
        screen.append(host);

        try {
            const mounted = await gameLayout.mount({
                container: host
            });

            if (!mounted.success) {
                throw new Error(mounted.code);
            }

            this.ownsLayout = true;

            const initialized = await gameHUD.initialize(gameLayout);

            if (!initialized.success) {
                throw new Error(initialized.code);
            }

            this.ownsHUD = true;

            const panel = document.createElement('section');
            panel.id = 'sh-player-farm-details';
            panel.className = 'sh-hud-panel';
            panel.setAttribute('aria-label', 'ข้อมูลฟาร์ม');

            Object.assign(panel.style, {
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 'min(300px, calc(100% - 112px))',
                maxHeight: '52%',
                overflow: 'auto',
                padding: '10px',
                boxSizing: 'border-box',
                pointerEvents: 'auto',
                zIndex: '3',
                background: '#f4e8cc',
                color: '#3c2c1d',
                border: '1px solid #8b6944',
                borderRadius: '10px',
                fontSize: '13px'
            });

            this.panel = panel;

            const labels = {
                farm: 'ฟาร์ม',
                barn: 'Barn',
                silo: 'Silo',
                plots: 'แปลง',
                buildings: 'สิ่งปลูกสร้าง',
                totalExp: 'EXP รวม'
            };

            for (const [key, label] of Object.entries(labels)) {
                const row = document.createElement('div');

                Object.assign(row.style, {
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '8px',
                    marginBottom: '3px'
                });

                const title = document.createElement('span');
                title.textContent = label;

                const value = document.createElement('strong');
                value.id = 'sh-bound-' + key;
                value.textContent = '—';
                value.style.overflowWrap = 'anywhere';

                row.append(title, value);
                panel.append(row);

                this.fields[key] = value;
            }

            const controls = document.createElement('div');

            Object.assign(controls.style, {
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                marginTop: '7px'
            });

            this.refreshButton = this.makeButton(
                'อัปเดต',
                () => {
                    void binding.refresh({ force: true });
                },
                'sh-hud-refresh'
            );

            const logout = this.makeButton(
                'ออกจากเกม',
                () => {
                    void authUI.handleLogout();
                },
                'sh-hud-logout'
            );

            controls.append(this.refreshButton, logout);
            panel.append(controls);

            gameLayout.getElements().hud.append(panel);

            // Preserve the legacy dashboard as a safe fallback.
            const fallback = document.createElement('div');
            fallback.id = 'sh-hud-binding-fallback';
            fallback.hidden = true;
            fallback.style.display = 'none';

            const message = document.createElement('p');

            message.textContent =
                'ยังไม่สามารถแสดง HUD เกมได้ กรุณาลองโหลดข้อมูลอีกครั้ง';

            fallback.append(
                message,
                this.makeButton(
                    'ลองโหลด HUD',
                    () => {
                        void binding.refresh({ force: true });
                    },
                    'sh-hud-retry'
                )
            );

            card.append(fallback);
            this.fallback = fallback;

            this.clear();

            return success('PLAYER_HUD_VIEW_READY');

        } catch (error) {
            this.destroy();

            return failure(
                error?.message || 'HUD_VIEW_INITIALIZATION_FAILED'
            );
        }
    }

    setLoading(value) {
        if (this.refreshButton) {
            this.refreshButton.disabled = value;
        }
    }

    clear() {
        // Hide before touching any old account's DOM.
        if (this.host) {
            this.host.hidden = true;
            this.host.style.display = 'none';
        }

        if (this.fallback) {
            this.fallback.hidden = true;
            this.fallback.style.display = 'none';
        }

        if (gameHUD.isInitialized() && this.ownsHUD) {
            gameHUD.clearDisplay();
        }

        for (const field of Object.values(this.fields)) {
            field.textContent = '—';
        }

        this.setLoading(false);
    }

    render(snapshot) {
        const model = mapPlayerHUD(snapshot);

        if (!this.host?.isConnected || !this.ownsHUD) {
            throw new Error('PLAYER_HUD_VIEW_NOT_READY');
        }

        const result = gameHUD.setPlayerDisplay(model.display);

        if (!result.success) {
            throw new Error(result.code);
        }

        for (const [key, value] of Object.entries(model.details)) {
            this.fields[key].textContent = value;
        }

        if (this.fallback) {
            this.fallback.hidden = true;
            this.fallback.style.display = 'none';
        }

        this.host.hidden = false;
        this.host.style.display = 'block';

        this.setLoading(false);
    }

    error() {
        this.clear();

        if (this.fallback) {
            this.fallback.hidden = false;
            this.fallback.style.display = 'block';
        }
    }

    destroy() {
        this.clear();

        if (this.ownsHUD) {
            gameHUD.destroy();
        }

        if (this.ownsLayout) {
            gameLayout.destroy();
        }

        this.fallback?.remove();
        this.host?.remove();

        this.host = null;
        this.panel = null;
        this.fallback = null;
        this.refreshButton = null;
        this.fields = {};
        this.ownsHUD = false;
        this.ownsLayout = false;
    }
}

// ==========================================
// CONTEXT-SAFE DATA BINDING
// ==========================================
export class PlayerDataBinding {
    #auth;
    #state;
    #view;
    #active = null;
    #pending = null;
    #running = false;
    #unsubRuntime = null;
    #unsubState = null;
    #status = 'STOPPED';
    #lastError = null;

    constructor({ auth, state, view }) {
        this.#auth = auth;
        this.#state = state;
        this.#view = view;
    }

    #current(active) {
        return Boolean(
            this.#running &&
            active &&
            this.#active === active &&
            this.#auth.isPlayerRuntimeCurrent(active.context)
        );
    }

    #onRuntime(context) {
        if (!this.#running) return;

        if (this.#active?.context === context &&
            this.#current(this.#active)) return;

        this.#active = null;
        this.#pending = null;
        this.#status = 'WAITING_RUNTIME';
        this.#lastError = null;

        this.#view.clear();

        if (!context ||
            !this.#auth.isPlayerRuntimeCurrent(context)) return;

        // Private identity protects stop/start and account changes.
        const active = { context };
        this.#active = active;

        queueMicrotask(() => {
            if (this.#current(active) && !this.#pending) {
                void this.#refresh(active, false);
            }
        });
    }

    #onState(event) {
        const active = this.#active;

        if (!this.#current(active)) {
            if (this.#running) {
                this.#view.clear();
            }
            return;
        }

        if (event?.event !== 'STATE_UPDATED') {
            if (!this.#state.getSnapshot() &&
                (this.#status === 'READY' ||
                this.#status === 'LOADING')) {
                this.#view.clear();
                this.#status = 'WAITING_STATE';
            }
            return;
        }

        // Own requests emit STATE_UPDATED too. Avoid recursion.
        if (this.#pending) {
            this.#pending.changed = true;
            return;
        }

        queueMicrotask(() => {
            if (this.#current(active) && !this.#pending) {
                void this.#refresh(active, false);
            }
        });
    }

    #problem(active, code) {
        if (!this.#current(active)) {
            return failure('PLAYER_RUNTIME_CHANGED');
        }

        this.#status = 'ERROR';
        this.#lastError = code;

        this.#view.error();

        return failure(code);
    }

    async #load(active, request) {
        const context = active.context;

        try {
            if (!this.#current(active)) {
                return failure('PLAYER_RUNTIME_CHANGED');
            }

            let result = await this.#auth.loadPlayerState(
                { force: request.force },
                context
            );

            if (!this.#current(active)) {
                return failure('PLAYER_RUNTIME_CHANGED');
            }

            // Limit recovery to one additional normal read.
            const stale =
                result?.code === 'SAFE_SNAPSHOT_STALE' ||
                (
                    result?.success === true &&
                    this.#state.getSnapshot() !== result.snapshot
                );

            if (stale && request.changed) {
                result = await this.#auth.loadPlayerState(
                    { force: false },
                    context
                );
            }

            if (!this.#current(active)) {
                return failure('PLAYER_RUNTIME_CHANGED');
            }

            if (!result?.success) {
                return this.#problem(
                    active,
                    result?.code || 'PLAYER_STATE_LOAD_FAILED'
                );
            }

            if (result.runtimeContext !== context ||
                result.userId !== context.userId ||
                result.snapshot?.userId !== context.userId) {
                return this.#problem(
                    active,
                    'PLAYER_STATE_OWNER_MISMATCH'
                );
            }

            if (this.#state.getSnapshot() !== result.snapshot) {
                return this.#problem(
                    active,
                    'PLAYER_SNAPSHOT_STALE'
                );
            }

            this.#view.render(result.snapshot);

            if (!this.#current(active)) {
                return failure('PLAYER_RUNTIME_CHANGED');
            }

            this.#status = 'READY';
            this.#lastError = null;

            return success('PLAYER_DATA_BOUND');

        } catch (error) {
            return this.#problem(
                active,
                error?.message || 'PLAYER_BINDING_EXCEPTION'
            );
        }
    }

    #refresh(active, force) {
        if (!this.#current(active)) {
            return Promise.resolve(
                failure('PLAYER_RUNTIME_NOT_READY')
            );
        }

        if (this.#pending?.active === active) {
            const pending = this.#pending;

            // Do not discard a requested force refresh.
            if (force && !pending.force) {
                pending.followup ??= pending.promise.then(
                    () => this.#current(active)
                        ? this.#refresh(active, true)
                        : failure('PLAYER_RUNTIME_CHANGED')
                );

                return pending.followup;
            }

            return pending.promise;
        }

        this.#status = 'LOADING';
        this.#view.setLoading(true);

        const request = {
            active,
            force,
            changed: false,
            promise: null,
            followup: null
        };

        this.#pending = request;

        request.promise = Promise.resolve()
            .then(() => this.#load(active, request))
            .finally(() => {
                if (this.#pending === request) {
                    this.#pending = null;
                    this.#view.setLoading(false);
                }
            });

        return request.promise;
    }

    refresh(options = {}) {
        if (!options ||
            typeof options !== 'object' ||
            Array.isArray(options) ||
            (
                options.force !== undefined &&
                typeof options.force !== 'boolean'
            )) {
            return Promise.resolve(
                failure('PLAYER_BINDING_INVALID_OPTIONS')
            );
        }

        return this.#refresh(
            this.#active,
            options.force ?? false
        );
    }

    start() {
        if (this.#running) {
            return success('PLAYER_BINDING_ALREADY_STARTED');
        }

        this.#running = true;
        this.#status = 'WAITING_RUNTIME';
        this.#lastError = null;

        try {
            this.#unsubState = this.#state.subscribe(
                event => this.#onState(event)
            );

            this.#unsubRuntime = this.#auth.subscribePlayerRuntime(
                context => this.#onRuntime(context)
            );

            return success('PLAYER_BINDING_STARTED');

        } catch {
            this.stop();

            return failure('PLAYER_BINDING_START_FAILED');
        }
    }

    stop() {
        this.#running = false;
        this.#active = null;
        this.#pending = null;

        this.#unsubRuntime?.();
        this.#unsubState?.();

        this.#unsubRuntime = null;
        this.#unsubState = null;
        this.#lastError = null;
        this.#status = 'STOPPED';

        this.#view.clear();

        return success('PLAYER_BINDING_STOPPED');
    }

    getStatus() {
        return Object.freeze({
            version: PLAYER_DATA_BINDING_VERSION,
            running: this.#running,
            status: this.#status,
            runtimeReady: this.#current(this.#active),
            loading: this.#pending !== null,
            lastError: this.#lastError
        });
    }
}

const view = new PlayerHUDView();

export const playerDataBinding = new PlayerDataBinding({
    auth: authUI,
    state: gameState,
    view
});

let initialization = null;

export function initializePlayerDataBinding() {
    if (playerDataBinding.getStatus().running) {
        return Promise.resolve(
            success('PLAYER_BINDING_ALREADY_STARTED')
        );
    }

    if (initialization) return initialization;

    initialization = (async () => {
        const mounted = await view.mount(playerDataBinding);

        if (!mounted.success) return mounted;

        const started = playerDataBinding.start();

        if (!started.success) {
            view.destroy();
        }

        return started;

    })().finally(() => {
        initialization = null;
    });

    return initialization;
}

export function destroyPlayerDataBinding() {
    if (initialization) {
        return failure('PLAYER_BINDING_INITIALIZING');
    }

    playerDataBinding.stop();
    view.destroy();

    return success('PLAYER_BINDING_DESTROYED');
}
