/**
 * Siam Harvest 3D
 * 11H-04.07-A Object Selection & Raycasting
 */

export const SELECTION_PROFILE =
    'THAI_FARM_SELECTION_V1';

let controller = null;

// ==========================================
// TAP & GESTURE PROTECTION
// ==========================================

export class FarmTapTracker {

    constructor() {
        this.ids = new Set();
        this.candidate = null;
    }

    down(id, x, y, time, eligible = true, touch = false) {

        this.ids.add(id);

        this.candidate =
            this.ids.size === 1 && eligible
                ? {
                    id, x, y, time,
                    slop: touch ? 12 : 7
                }
                : null;
    }

    move(id, x, y) {

        const c = this.candidate;

        if (
            c?.id === id &&
            Math.hypot(x-c.x, y-c.y) > c.slop
        ) {
            this.candidate = null;
        }
    }

    up(id, x, y, time) {

        this.move(id, x, y);

        const c = this.candidate;

        const tap =
            this.ids.size === 1 &&
            c?.id === id &&
            time >= c.time &&
            time-c.time <= 650;

        this.ids.delete(id);

        this.candidate = null;

        return Boolean(tap);
    }

    cancel(id) {
        this.ids.delete(id);
        this.candidate = null;
    }

    invalidate() {
        this.candidate = null;
    }

    reset() {
        this.ids.clear();
        this.candidate = null;
    }
}

// ==========================================
// RUNTIME PROTECTION
// ==========================================

function available(c, item = c?.current) {

    return Boolean(

        c?.running &&
        item &&

        c.current === item &&

        item.view === c.farm.view &&

        !item.view.dead &&

        item.view.canvas.isConnected &&

        item.root === item.view.objects &&

        item.context === c.farm.context &&

        c.farm.valid(item.context) &&

        c.ui.isPlayerRuntimeCurrent(item.context)

    );
}

function current() {

    const c = controller;

    return available(c)
        ? c.current
        : null;
}

function publish(c) {

    const selected =
        available(c) && c.current.selected
            ? {...c.current.selected}
            : null;

    for (const listener of [...c.listeners]) {

        try {

            listener(
                selected
                    ? {...selected}
                    : null
            );

        } catch (error) {

            console.error(
                'SH3D_SELECTION_LISTENER',
                error
            );
        }
    }
}

// ==========================================
// THREE.JS RAYCASTING
// ==========================================

function visibleMesh(node, scene) {

    if (
        !node.isMesh ||
        !node.geometry ||
        !node.material
    ) return false;

    for (let p=node; p; p=p.parent) {

        if (!p.visible) return false;

        if (p === scene) return true;
    }

    return false;
}

function pick(item, x, y) {

    const {
        view, root, highlight, ray, ndc
    } = item;

    const rect =
        view.canvas.getBoundingClientRect();

    if (

        !Number.isFinite(x) ||
        !Number.isFinite(y) ||

        rect.width <= 0 ||
        rect.height <= 0 ||

        x < rect.left ||
        y < rect.top ||

        x >= rect.right ||
        y >= rect.bottom

    ) {
        return {
            valid:false,
            group:null
        };
    }

    ndc.set(

        (x-rect.left)/rect.width*2-1,

        -(y-rect.top)/rect.height*2+1

    );

    view.scene.updateMatrixWorld(true);

    view.camera.updateMatrixWorld(true);

    ray.setFromCamera(
        ndc,
        view.camera
    );

    const meshes = [];

    view.scene.traverse(n => {

        if (
            visibleMesh(n,view.scene) &&
            n.parent !== highlight
        ) {
            meshes.push(n);
        }
    });

    const intersections =
        ray.intersectObjects(meshes,false);

    for (const hit of intersections) {

        const materials =
            hit.object.material;

        const material =
            Array.isArray(materials)

                ? materials[
                    hit.face?.materialIndex ?? 0
                ]

                : materials;

        if (

            !material ||

            material.visible === false ||

            (
                material.transparent &&
                material.opacity < .1
            )

        ) continue;

        let g = hit.object;

        while (
            g &&
            g.parent !== root
        ) {
            g = g.parent;
        }

        const p =
            g?.userData?.placement;

        if (

            g &&

            g.parent === root &&

            (
                p?.kind === 'plot' ||
                p?.kind === 'building'
            )

        ) {
            return {
                valid:true,
                group:g
            };
        }

        return {
            valid:true,
            group:null
        };
    }

    return {
        valid:true,
        group:null
    };
}

function describe(g) {

    const p = g.userData.placement;

    return {

        kind:p.kind,
        index:p.index,

        x:p.x,
        z:p.z,

        width:p.width,
        depth:p.depth,

        plotNumber:p.plotNumber ?? null,

        buildingCode:p.buildingCode ?? null,

        cropCode:p.cropCode ?? null,

        status:p.status ?? null,

        rotation:p.rotation ?? 0

    };
}

// ==========================================
// SELECTION HIGHLIGHT
// ==========================================

function apply(c,item,g,source) {

    if (!available(c,item)) return false;

    item.selected =
        g ? describe(g) : null;

    item.source = source;

    item.changes++;

    const mark = item.highlight;

    mark.visible = !!g;

    if (g) {

        const p = g.userData.placement;

        const w = p.width-.07;

        const d = p.depth-.07;

        const t = Math.min(
            .065,
            w/3,
            d/3
        );

        mark.position.set(

            p.cx,

            p.kind==='plot' ? .24 : .035,

            p.cz

        );

        const [n,s,e,wBar] = mark.children;

        n.position.set(0,0,-d/2+t/2);

        s.position.set(0,0,d/2-t/2);

        e.position.set(w/2-t/2,0,0);

        wBar.position.set(-w/2+t/2,0,0);

        n.scale.set(w,t,1);

        s.scale.set(w,t,1);

        e.scale.set(t,d,1);

        wBar.scale.set(t,d,1);
    }

    item.view.draw();

    publish(c);

    return true;
}

// ==========================================
// RESOURCE CLEANUP
// ==========================================

function release(item) {

    if (!item) return;

    item.events.abort();

    item.tap.reset();

    item.highlight.parent?.remove(
        item.highlight
    );

    item.geometry.dispose();

    item.material.dispose();

    delete item.view.canvas.dataset.selectionProfile;

    if (!item.view.dead) {

        item.view.canvas.setAttribute(
            'aria-label',
            item.previousLabel
        );

        item.view.draw();
    }
}

// ==========================================
// POINTER CONTROLLER
// ==========================================

function mount(c,view) {

    const T = view.T;

    const geometry =
        new T.PlaneGeometry(1,1);

    const material =
        new T.MeshBasicMaterial({

            color:0xffdf58,

            side:T.DoubleSide,

            toneMapped:false,

            depthWrite:false

        });

    const highlight = new T.Group();

    highlight.name =
        'SH3D_SELECTION_V1';

    highlight.visible = false;

    for (let i=0;i<4;i++) {

        const m = new T.Mesh(
            geometry,
            material
        );

        m.rotation.x = -Math.PI/2;

        m.renderOrder = 20;

        m.castShadow = false;

        m.receiveShadow = false;

        highlight.add(m);
    }

    const item = {

        view,

        root:view.objects,

        context:c.farm.context,

        geometry,
        material,
        highlight,

        ray:new T.Raycaster(),

        ndc:new T.Vector2(),

        events:new AbortController(),

        tap:new FarmTapTracker(),

        selected:null,

        source:null,

        changes:0,

        pointerTaps:0,

        previousLabel:
            view.canvas.getAttribute(
                'aria-label'
            ) || ''

    };

    const canvas = view.canvas;

    const opts = {
        capture:true,
        signal:item.events.signal
    };

    try {

        view.scene.add(highlight);

        canvas.dataset.selectionProfile =
            SELECTION_PROFILE;

        canvas.setAttribute(

            'aria-label',

            'ฟาร์มสามมิติ แตะเพื่อเลือก ลากเพื่อหมุน บีบนิ้วเพื่อซูม'

        );

        canvas.addEventListener(
            'pointerdown',
            e => {

                if (!available(c,item)) return;

                item.tap.down(

                    e.pointerId,

                    e.clientX,

                    e.clientY,

                    performance.now(),

                    e.button===0 &&
                    e.isPrimary!==false,

                    e.pointerType==='touch'

                );

            },
            opts
        );

        canvas.addEventListener(
            'pointermove',
            e => {

                item.tap.move(

                    e.pointerId,

                    e.clientX,

                    e.clientY

                );

            },
            opts
        );

        canvas.addEventListener(
            'pointerup',
            e => {

                if (

                    !item.tap.up(

                        e.pointerId,

                        e.clientX,

                        e.clientY,

                        performance.now()

                    ) ||

                    !available(c,item)

                ) return;

                // Block pointer released over HUD

                if (

                    document.elementFromPoint(

                        e.clientX,
                        e.clientY

                    ) !== canvas

                ) return;

                try {

                    const result = pick(

                        item,

                        e.clientX,

                        e.clientY

                    );

                    if (!result.valid) return;

                    item.pointerTaps++;

                    apply(

                        c,

                        item,

                        result.group,

                        'pointer'

                    );

                } catch (error) {

                    c.error =

                        error?.message ||

                        'RAYCAST_FAILED';

                    console.error(

                        'SH3D_SELECTION',

                        c.error

                    );
                }

            },
            opts
        );

        for (const name of [

            'pointercancel',

            'lostpointercapture'

        ]) {

            canvas.addEventListener(

                name,

                e => item.tap.cancel(
                    e.pointerId
                ),

                opts

            );
        }

        canvas.addEventListener(

            'wheel',

            () => item.tap.invalidate(),

            opts

        );

        canvas.addEventListener(

            'keydown',

            e => {

                if (

                    e.key==='Escape' &&

                    available(c,item)

                ) {
                    apply(c,item,null,'keyboard');
                }

            },

            opts

        );

        window.addEventListener(

            'blur',

            () => item.tap.reset(),

            opts

        );

        document.addEventListener(

            'visibilitychange',

            () => item.tap.reset(),

            opts

        );

        view.draw();

        return item;

    } catch (error) {

        release(item);

        throw error;
    }
}

// ==========================================
// INITIALIZATION
// ==========================================

export function initializeFarmSelection(
    farm,
    game,
    ui
) {

    if (controller?.running) {

        return {

            success:true,

            code:'SELECTION_ALREADY_RUNNING'

        };
    }

    if (
        !farm?.running ||
        !farm.world?.isConnected
    ) {
        return {

            success:false,

            code:'FARM_SCENE_NOT_READY'

        };
    }

    const c = {

        running:true,

        farm,
        game,
        ui,

        current:null,

        error:null,

        queued:false,

        observer:null,

        offState:null,

        offAuth:null,

        listeners:new Set()

    };

    controller = c;

    const sync = () => {

        c.queued = false;

        if (!c.running) return;

        if (available(c)) return;

        const hadSelection =
            !!c.current?.selected;

        release(c.current);

        c.current = null;

        if (hadSelection) publish(c);

        const view = farm.view;

        const context = farm.context;

        if (

            !view ||

            view.dead ||

            !view.canvas?.isConnected ||

            !view.objects ||

            !farm.valid(context) ||

            !ui.isPlayerRuntimeCurrent(context)

        ) {

            c.error = null;

            return;
        }

        try {

            c.current = mount(c,view);

            c.error = null;

        } catch (error) {

            c.error =

                error?.message ||

                'SELECTION_MOUNT_FAILED';

            console.error(

                'SH3D_SELECTION',

                c.error

            );
        }
    };

    const schedule = () => {

        if (!c.running || c.queued) return;

        c.queued = true;

        queueMicrotask(sync);
    };

    try {

        c.observer =
            new MutationObserver(schedule);

        c.observer.observe(

            farm.world,

            {childList:true}

        );

        c.offState =
            game.subscribe(schedule);

        c.offAuth =
            ui.subscribePlayerRuntime(schedule);

        schedule();

        return {

            success:true,

            code:'SELECTION_READY'

        };

    } catch (error) {

        destroyFarmSelection();

        return {

            success:false,

            code:'SELECTION_START_FAILED'

        };
    }
}

// ==========================================
// PUBLIC API
// ==========================================

export function getFarmSelectionStatus() {

    const c = controller;

    const item = current();

    return {

        running:!!c?.running,

        active:!!item,

        profile:item
            ? SELECTION_PROFILE
            : null,

        error:c?.error ?? null,

        selected:item?.selected
            ? {...item.selected}
            : null,

        highlightVisible:
            !!item?.highlight.visible,

        pointerTaps:
            item?.pointerTaps ?? 0,

        changes:
            item?.changes ?? 0,

        source:
            item?.source ?? null,

        targetCount:

            item?.root.children.filter(g =>

                ['plot','building'].includes(

                    g.userData.placement?.kind

                )

            ).length ?? 0

    };
}

export function hitTestFarmAt(x,y) {

    const item = current();

    if (!item) {

        return {

            success:false,

            code:'SELECTION_NOT_ACTIVE'

        };
    }

    const result = pick(item,x,y);

    if (!result.valid) {

        return {

            success:false,

            code:'OUTSIDE_CANVAS'

        };
    }

    return {

        success:true,

        selected:result.group
            ? describe(result.group)
            : null

    };
}

export function selectFarmAt(x,y) {

    const c = controller;

    const item = current();

    if (!item) {

        return {

            success:false,

            code:'SELECTION_NOT_ACTIVE'

        };
    }

    const result = pick(item,x,y);

    if (!result.valid) {

        return {

            success:false,

            code:'OUTSIDE_CANVAS'

        };
    }

    apply(c,item,result.group,'api');

    return {

        success:true,

        selected:
            getFarmSelectionStatus().selected

    };
}

export function clearFarmSelection() {

    const c = controller;

    const item = current();

    if (!item) {

        return {

            success:false,

            code:'SELECTION_NOT_ACTIVE'

        };
    }

    apply(c,item,null,'api');

    return {success:true};
}

export function subscribeFarmSelection(listener) {

    const c = controller;

    if (

        !c?.running ||

        typeof listener !== 'function'

    ) {

        throw new Error(
            'INVALID_SELECTION_SUBSCRIPTION'
        );
    }

    c.listeners.add(listener);

    try {

        listener(
            getFarmSelectionStatus().selected
        );

    } catch (error) {

        c.listeners.delete(listener);

        throw error;
    }

    return () => c.listeners.delete(listener);
}

export function destroyFarmSelection() {

    const c = controller;

    if (!c) return;

    c.running = false;

    c.observer?.disconnect();

    c.offState?.();

    c.offAuth?.();

    release(c.current);

    c.current = null;

    publish(c);

    c.listeners.clear();

    controller = null;
}