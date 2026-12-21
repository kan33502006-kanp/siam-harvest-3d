/**
 * Siam Harvest 3D
 * 11H-04.06-I Graphics Optimization
 */

export const GRAPHICS_PROFILE =
    'THAI_GRAPHICS_ADAPTIVE_V1';

const TIERS = ['low', 'balanced', 'high'];

let controller = null;

export function getGraphicsPreset(
    mobile,
    tier,
    dpr = 1,
    maxTexture = 2048
) {
    if (!TIERS.includes(tier)) {
        throw new Error('INVALID_GRAPHICS_TIER');
    }

    const desktop = {
        low: [.85, 512, 250],
        balanced: [1.25, 1024, 125],
        high: [1.5, 2048, 0]
    };

    const phone = {
        low: [.75, 512, 250],
        balanced: [1, 1024, 167],
        high: [1.25, 1024, 0]
    };

    const [
        cap,
        requestedShadow,
        shadowInterval
    ] = (mobile ? phone : desktop)[tier];

    const limit = Math.max(
        1,
        Number(maxTexture) || 2048
    );

    const shadowSize = 2 ** Math.floor(
        Math.log2(
            Math.min(requestedShadow, limit)
        )
    );

    return {
        tier,

        pixelRatio: Math.min(
            cap,
            Math.max(.25, Number(dpr) || 1)
        ),

        shadowSize,
        shadowInterval,

        targetHz: mobile ? 12 : 20
    };
}

export function nextGraphicsTier(
    tier,
    mobile,
    fps,
    targetHz,
    poor,
    good
) {
    const max = mobile ? 1 : 2;

    const index = TIERS.indexOf(tier);

    if (fps < targetHz * .70) {

        poor++;
        good = 0;

        if (poor >= 2 && index > 0) {
            return {
                tier: TIERS[index - 1],
                poor: 0,
                good: 0
            };
        }

    } else if (fps >= targetHz * .85) {

        good++;
        poor = 0;

        if (good >= 4 && index < max) {
            return {
                tier: TIERS[index + 1],
                poor: 0,
                good: 0
            };
        }

    } else {

        poor = 0;
        good = 0;

    }

    return {
        tier,
        poor: Math.min(poor, 2),
        good: Math.min(good, 4)
    };
}

const defaultTier = mobile =>
    mobile ? 'balanced' : 'high';

function resetWindow(item) {

    item.sampleStart = null;
    item.sampleFrames = 0;
    item.fps = null;
    item.poor = 0;
    item.good = 0;

}

function resizeShadow(shadow, x, y) {

    if (
        shadow.mapSize.x === x &&
        shadow.mapSize.y === y
    ) {
        return false;
    }

    shadow.map?.dispose();
    shadow.mapPass?.dispose();

    shadow.map = null;
    shadow.mapPass = null;

    shadow.mapSize.set(x, y);
    shadow.needsUpdate = true;

    return true;
}

function applyTier(item, tier) {

    const { view } = item;

    const renderer = view.renderer;
    const shadow = view.sun.shadow;

    const preset = getGraphicsPreset(
        view.mobile,
        tier,
        globalThis.devicePixelRatio || 1,
        renderer.capabilities.maxTextureSize
    );

    if (
        renderer.getPixelRatio() !==
        preset.pixelRatio
    ) {
        renderer.setPixelRatio(
            preset.pixelRatio
        );
    }

    resizeShadow(
        shadow,
        preset.shadowSize,
        preset.shadowSize
    );

    shadow.autoUpdate =
        preset.shadowInterval === 0;

    shadow.needsUpdate = true;

    item.tier = tier;
    item.preset = preset;

    item.lastShadowRequest =
        performance.now();

    item.lastChange =
        item.lastShadowRequest;

    item.changes++;

    resetWindow(item);

    view.canvas.dataset.graphicsProfile =
        GRAPHICS_PROFILE;

    view.canvas.dataset.graphicsQuality =
        tier;

    view.draw();
}

function release(item) {

    if (!item) return;

    const { view, original } = item;

    if (
        view.scene.onAfterRender ===
        item.hook
    ) {
        view.scene.onAfterRender =
            item.previous;
    }

    if (view.dead) return;

    const renderer = view.renderer;
    const shadow = view.sun.shadow;

    if (
        renderer.getPixelRatio() !==
        original.pixelRatio
    ) {
        renderer.setPixelRatio(
            original.pixelRatio
        );
    }

    resizeShadow(
        shadow,
        original.shadowX,
        original.shadowY
    );

    shadow.autoUpdate =
        original.shadowAutoUpdate;

    shadow.needsUpdate = true;

    delete view.canvas.dataset.graphicsProfile;
    delete view.canvas.dataset.graphicsQuality;

    view.draw();
}

function build(view, c, isCurrent) {

    const renderer = view.renderer;
    const shadow = view.sun.shadow;

    const item = {

        view,

        grid: view.grid,
        objects: view.objects,

        original: {
            pixelRatio:
                renderer.getPixelRatio(),

            shadowX:
                shadow.mapSize.x,

            shadowY:
                shadow.mapSize.y,

            shadowAutoUpdate:
                shadow.autoUpdate
        },

        previous: view.scene.onAfterRender,

        hook: null,
        tier: null,
        preset: null,

        frames: 0,
        fps: null,
        sampleStart: null,
        sampleFrames: 0,

        poor: 0,
        good: 0,
        changes: 0,
        lastChange: 0,

        lastShadowRequest: 0,
        shadowRequests: 0,

        pending: false
    };

    try {

        applyTier(
            item,
            c.mode === 'auto'
                ? defaultTier(view.mobile)
                : c.mode
        );

        item.hook = function (...args) {

            if (
                typeof item.previous ===
                'function'
            ) {
                item.previous.apply(
                    this,
                    args
                );
            }

            if (
                !isCurrent() ||
                document.hidden
            ) {
                return;
            }

            const now = performance.now();

            const interval =
                item.preset.shadowInterval;

            item.frames++;

            // Shadow Update Optimization

            if (
                interval > 0 &&
                (
                    !shadow.map ||
                    now - item.lastShadowRequest >=
                    interval
                )
            ) {
                shadow.needsUpdate = true;

                item.lastShadowRequest = now;

                item.shadowRequests++;
            }

            // Actual Rendered Frame Monitoring

            if (item.sampleStart === null) {

                item.sampleStart = now;
                item.sampleFrames = 0;

                return;
            }

            item.sampleFrames++;

            const elapsed =
                now - item.sampleStart;

            if (elapsed < 2000) return;

            item.fps =
                item.sampleFrames * 1000 /
                elapsed;

            item.sampleStart = now;
            item.sampleFrames = 0;

            if (
                c.mode !== 'auto' ||
                item.pending ||
                now - item.lastChange < 4000
            ) {
                return;
            }

            const next = nextGraphicsTier(
                item.tier,
                view.mobile,
                item.fps,
                item.preset.targetHz,
                item.poor,
                item.good
            );

            item.poor = next.poor;
            item.good = next.good;

            if (next.tier === item.tier) {
                return;
            }

            item.pending = true;

            // Do not resize inside render pass

            queueMicrotask(() => {

                item.pending = false;

                if (
                    !isCurrent() ||
                    c.mode !== 'auto' ||
                    document.hidden
                ) {
                    return;
                }

                try {

                    applyTier(
                        item,
                        next.tier
                    );

                } catch (error) {

                    c.error =
                        error?.message ||
                        'AUTO_QUALITY_FAILED';

                    console.error(
                        'SH3D_GRAPHICS',
                        c.error
                    );

                }

            });

        };

        view.scene.onAfterRender =
            item.hook;

        return item;

    } catch (error) {

        release(item);

        throw error;

    }
}

export function initializeFarmGraphics(
    farmScene,
    gameState,
    authUI
) {
    if (controller?.running) {

        return {
            success: true,
            code: 'GRAPHICS_ALREADY_RUNNING'
        };

    }

    if (
        !farmScene?.running ||
        !farmScene.world?.isConnected
    ) {
        return {
            success: false,
            code: 'FARM_SCENE_NOT_READY'
        };
    }

    const c = {

        running: true,

        current: null,
        mode: 'auto',

        error: null,
        queued: false,

        observer: null,

        unsubState: null,
        unsubAuth: null,
        onVisibility: null

    };

    controller = c;

    const valid = item =>

        item &&
        !item.view.dead &&
        item.view.canvas.isConnected &&
        item.view === farmScene.view &&
        farmScene.valid(farmScene.context);

    const sync = () => {

        c.queued = false;

        if (!c.running) return;

        if (valid(c.current)) {

            const item = c.current;

            // Refresh shadow after farm changes

            if (
                item.grid !== item.view.grid ||
                item.objects !== item.view.objects
            ) {

                item.grid = item.view.grid;

                item.objects =
                    item.view.objects;

                item.view.sun.shadow.needsUpdate =
                    true;

                item.lastShadowRequest =
                    performance.now();

                resetWindow(item);

            }

            return;
        }

        release(c.current);

        c.current = null;

        const view = farmScene.view;

        if (
            !view ||
            view.dead ||
            !view.canvas?.isConnected ||
            !farmScene.valid(farmScene.context)
        ) {
            c.error = null;
            return;
        }

        try {

            c.current = build(
                view,
                c,
                () =>
                    c.running &&
                    valid(c.current)
            );

            c.error = null;

        } catch (error) {

            c.error =
                error?.message ||
                'GRAPHICS_BUILD_FAILED';

            console.error(
                'SH3D_GRAPHICS',
                c.error
            );

        }

    };

    const schedule = () => {

        if (!c.running || c.queued) {
            return;
        }

        c.queued = true;

        queueMicrotask(sync);

    };

    c.onVisibility = () => {

        if (!c.current) return;

        resetWindow(c.current);

        c.current.lastChange =
            performance.now();

        if (!document.hidden) {

            c.current.view.sun.shadow.needsUpdate =
                true;

        }

    };

    try {

        c.observer =
            new MutationObserver(schedule);

        c.observer.observe(
            farmScene.world,
            { childList: true }
        );

        c.unsubState =
            gameState.subscribe(schedule);

        c.unsubAuth =
            authUI.subscribePlayerRuntime(
                schedule
            );

        document.addEventListener(
            'visibilitychange',
            c.onVisibility
        );

        schedule();

        return {
            success: true,
            code: 'GRAPHICS_READY'
        };

    } catch (error) {

        destroyFarmGraphics();

        return {
            success: false,
            code: 'GRAPHICS_START_FAILED'
        };

    }
}

export function setFarmGraphicsQuality(mode) {

    const c = controller;

    if (
        !c?.running ||
        !c.current ||
        c.current.view.dead ||
        !c.current.view.canvas.isConnected
    ) {
        return {
            success: false,
            code: 'GRAPHICS_NOT_ACTIVE'
        };
    }

    if (
        mode !== 'auto' &&
        !TIERS.includes(mode)
    ) {
        return {
            success: false,
            code: 'INVALID_GRAPHICS_MODE'
        };
    }

    const item = c.current;

    try {

        const tier = mode === 'auto'
            ? defaultTier(item.view.mobile)
            : mode;

        applyTier(item, tier);

        c.mode = mode;
        c.error = null;

        return {
            success: true,
            mode,
            tier
        };

    } catch (error) {

        c.error =
            error?.message ||
            'GRAPHICS_QUALITY_FAILED';

        return {
            success: false,
            code: c.error
        };

    }
}

export function getFarmGraphicsStatus() {

    const c = controller;

    const item = c?.current;

    const active = Boolean(

        c?.running &&
        item &&
        !item.view.dead &&
        item.view.canvas.isConnected &&

        item.view.scene.onAfterRender ===
        item.hook

    );

    if (!active) {

        return {

            running: !!c?.running,
            active: false,
            error: c?.error ?? null,
            mode: c?.mode ?? null,
            profile: null

        };
    }

    const view = item.view;

    const r = view.renderer;

    const shadow = view.sun.shadow;

    const size = r.getDrawingBufferSize(
        new view.T.Vector2()
    );

    return {

        running: true,
        active,

        error: c.error,

        mode: c.mode,

        profile: GRAPHICS_PROFILE,

        tier: item.tier,

        mobile: view.mobile,

        targetHz: item.preset.targetHz,

        measuredFps: item.fps === null
            ? null
            : Number(item.fps.toFixed(2)),

        renderedFrames: item.frames,

        qualityChanges: item.changes,

        pixelRatio: r.getPixelRatio(),

        bufferWidth: size.x,
        bufferHeight: size.y,

        shadowSize: shadow.mapSize.x,

        shadowMapWidth:
            shadow.map?.width ?? null,

        shadowMapHeight:
            shadow.map?.height ?? null,

        shadowAutoUpdate:
            shadow.autoUpdate,

        shadowInterval:
            item.preset.shadowInterval,

        shadowRequests:
            item.shadowRequests,

        shadowEnabled:
            r.shadowMap.enabled &&
            view.sun.castShadow,

        drawCalls:
            r.info.render.calls,

        triangles:
            r.info.render.triangles,

        geometries:
            r.info.memory.geometries,

        textures:
            r.info.memory.textures,

        programs:
            r.info.programs?.length ?? 0,

        renderMode:
            'SHARED_SCENE_AFTER_RENDER'

    };
}

export function destroyFarmGraphics() {

    const c = controller;

    if (!c) return;

    c.running = false;

    c.observer?.disconnect();

    c.unsubState?.();

    c.unsubAuth?.();

    document.removeEventListener(
        'visibilitychange',
        c.onVisibility
    );

    release(c.current);

    c.current = null;

    controller = null;
}