/** Siam Harvest 3D — 11H-04.07-B */
export const OBJECT_PANEL_PROFILE = 'THAI_OBJECT_PANEL_V1';

const ID = 'sh-object-panel';
let controller = null;

const css = `
#sh-object-panel {
 position:absolute; z-index:40; left:50%;
 bottom:clamp(60px,15vh,130px); transform:translateX(-50%);
 width:min(310px,calc(100% - 112px));
 max-height:calc(100% - 145px); overflow:auto;
 box-sizing:border-box; pointer-events:auto;
 background:#f7ebcd; color:#49331d;
 border:2px solid #b98a43; border-radius:14px;
 box-shadow:0 5px 0 #684629,0 9px 24px #2c25194d;
 font-family:inherit; font-size:14px; line-height:1.35;
 padding:12px; touch-action:pan-y;
}
#sh-object-panel * {box-sizing:border-box;}
#sh-object-panel header {
 display:flex; gap:8px; align-items:center;
 justify-content:space-between; padding-bottom:8px;
 border-bottom:1px solid #d4b788;
}
#sh-object-panel h2 {
 margin:0; font-size:17px; color:#49331d;
}
#sh-object-panel button {
 flex:0 0 36px; min-height:36px; border:1px solid #b98a43;
 border-radius:9px; background:#73502d; color:#fff7df;
 font:inherit; font-size:22px; cursor:pointer;
}
#sh-object-panel dl {
 display:grid;gap:5px;margin:10px 0 0;
}
#sh-object-panel dl div {
 display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);
 align-items:start; gap:8px;
}
#sh-object-panel dt {color:#756046;}
#sh-object-panel dd {
 margin:0;text-align:right;overflow-wrap:anywhere;font-weight:600;
}
#sh-object-panel progress {
 width:100%;height:10px;accent-color:#657f37;margin-top:9px;
}
@media(max-height:450px) {
 #sh-object-panel {
  padding:8px;bottom:58px;max-height:calc(100% - 110px);font-size:12px;
 }
 #sh-object-panel h2 {font-size:15px;}
 #sh-object-panel button {min-height:30px;flex-basis:32px;}
 #sh-object-panel dl {gap:3px;margin-top:5px;}
}
`;

const text = value =>
    value === null || value === undefined || value === ''
        ? '—' : String(value);

const states = {
    empty:'แปลงว่าง',
    planted:'กำลังเติบโต',
    growing:'กำลังเติบโต',
    ready:'พร้อมเก็บเกี่ยว',
    active:'ใช้งานได้',
    completed:'สร้างเสร็จ',
    building:'กำลังก่อสร้าง',
    constructing:'กำลังก่อสร้าง',
    under_construction:'กำลังก่อสร้าง'
};

function allowed(c) {
    const ctx = c.ui.getPlayerRuntimeContext();

    return Boolean(c.running && ctx &&
        c.ui.isPlayerRuntimeCurrent(ctx) &&
        c.farm.context === ctx && c.farm.valid(ctx) &&
        c.farm.view && !c.farm.view.dead &&
        c.farm.view.canvas.isConnected &&
        c.farm.root?.isConnected &&
        c.farm.snapshot?.userId === ctx.userId &&
        c.game.getStatus().hasSnapshot);
}

// Match selected geometry to the same rendered snapshot.
function model(c) {
    if (!allowed(c)) return null;

    const selected =
        c.selection.getFarmSelectionStatus().selected;

    if (!selected ||
        !['plot','building'].includes(selected.kind))
        return null;

    const snap = c.farm.snapshot;

    const rows = selected.kind === 'plot'
        ? snap.plots
        : snap.buildings;

    const row = rows?.[selected.index];

    if (!row ||
        ['x','z','width','depth'].some(
            k => row[k] !== selected[k]
        ))
        return null;

    const result = {
        kind:selected.kind,
        index:selected.index,
        code:null,
        title:'',
        fields:[],
        progress:null
    };

    const add = (key,label,value) =>
        result.fields.push({
            key,label,value:text(value)
        });

    if (selected.kind === 'plot') {

        if (row.plotNumber !== selected.plotNumber)
            return null;

        result.code = 'plot';
        result.title = 'แปลงเกษตร #' + row.plotNumber;

        add('status','สถานะ',
            states[row.status] || row.status);

        add('crop','พืช',
            row.cropName || row.cropCode || 'ยังไม่ได้ปลูก');

        add('water','การรดน้ำ',
            row.status === 'empty' ? '—' :
            row.isWatered === true
                ? 'รดน้ำแล้ว'
                : 'ยังไม่ได้รดน้ำ');

        if (Number.isFinite(row.growthPercent)) {

            result.progress = Math.min(
                100,
                Math.max(0,row.growthPercent)
            );

            add('growth','ความคืบหน้า',
                Math.round(result.progress)+'%');
        }

    } else {

        if (row.buildingCode !== selected.buildingCode)
            return null;

        result.code = row.buildingCode;

        const titles = {
            thai_house:'บ้านไทย',
            barn:'โรงเก็บสินค้า',
            silo:'ยุ้งฉาง'
        };

        result.title =
            titles[row.buildingCode] ||
            row.name || 'อาคาร';

        add('level','ระดับอาคาร',row.level);

        add('status','สถานะ',
            states[row.status] || row.status);

        if (row.buildingCode === 'thai_house') {

            add('farmer','เกษตรกร',
                snap.profile?.displayName ||
                snap.profile?.display_name);

            add('farm','ชื่อฟาร์ม',
                snap.farm?.name || snap.farm?.farm_name);
        }

        if (row.buildingCode === 'barn' ||
            row.buildingCode === 'silo') {

            const capacity =
                snap.storage?.[row.buildingCode];

            if (
                Number.isFinite(capacity?.used) &&
                Number.isFinite(capacity?.capacity) &&
                capacity.capacity >= 0
            ) {

                add('storage','พื้นที่ใช้งาน',
                    capacity.used+' / '+capacity.capacity);

                add('free','พื้นที่เหลือ',
                    Math.max(
                        0,
                        capacity.capacity-capacity.used
                    ));

                if (capacity.capacity > 0)
                    result.progress = Math.min(
                        100,
                        Math.max(
                            0,
                            capacity.used/capacity.capacity*100
                        )
                    );

            } else {

                add('storage','พื้นที่ใช้งาน','—');
            }
        }
    }

    return result;
}

function remove(c) {

    c.panelEvents?.abort();
    c.panelEvents = null;

    c.node?.remove();
    c.node = null;

    c.signature = null;
}

function close(c) {

    remove(c);

    if (allowed(c))
        c.selection.clearFarmSelection();
}

function el(tag,value) {

    const node = document.createElement(tag);

    if (value !== undefined)
        node.textContent = value;

    return node;
}

function sync(c) {

    if (!c.running) return;

    const data = model(c);

    if (!data) {
        remove(c);
        return;
    }

    if (!c.node?.isConnected) {

        remove(c);

        c.panelEvents = new AbortController();

        const opts = {
            signal:c.panelEvents.signal
        };

        const node = el('section');

        node.id = ID;

        node.setAttribute('role','region');

        node.setAttribute(
            'aria-label',
            'รายละเอียดวัตถุในฟาร์ม'
        );

        const header = el('header');
        const title = el('h2');
        const button = el('button','×');

        button.type = 'button';

        button.setAttribute(
            'aria-label','ปิดรายละเอียด'
        );

        button.dataset.close = 'true';

        button.addEventListener(
            'click',() => close(c),opts
        );

        header.append(title,button);

        node.append(header,el('dl'));

        c.farm.root.append(node);

        c.node = node;
    }

    const signature = JSON.stringify(data);

    if (signature === c.signature) return;

    c.signature = signature;

    c.node.dataset.kind = data.kind;
    c.node.dataset.code = data.code;

    c.node.querySelector('h2').textContent =
        data.title;

    const dl = c.node.querySelector('dl');

    dl.replaceChildren();

    for (const field of data.fields) {

        const div = el('div');
        const dd = el('dd',field.value);

        dd.dataset.field = field.key;

        div.append(
            el('dt',field.label),
            dd
        );

        dl.append(div);
    }

    c.node.querySelector('progress')?.remove();

    if (data.progress !== null) {

        const meter = el('progress');

        meter.max = 100;
        meter.value = data.progress;

        meter.setAttribute(
            'aria-label','ความคืบหน้า'
        );

        c.node.append(meter);
    }
}

export function initializeFarmObjectPanel(
    farm,game,ui,selection
) {

    if (controller?.running)
        return {
            success:true,
            code:'OBJECT_PANEL_ALREADY_RUNNING'
        };

    if (
        !farm?.root?.isConnected ||
        !selection?.getFarmSelectionStatus().running ||
        document.getElementById(ID) ||
        document.getElementById(ID+'-style')
    )
        return {
            success:false,
            code:'OBJECT_PANEL_PRECONDITION_FAILED'
        };

    const c = {
        running:true,
        farm,
        game,
        ui,
        selection,
        node:null,
        signature:null,
        error:null,
        events:new AbortController(),
        panelEvents:null,
        queued:false
    };

    controller = c;

    const run = () => {

        if (!c.running) return;

        try {

            sync(c);
            c.error = null;

        } catch(e) {

            remove(c);

            c.error =
                e?.message || 'OBJECT_PANEL_RENDER_FAILED';

            console.error(
                'SH3D_OBJECT_PANEL',c.error
            );
        }
    };

    const schedule = () => {

        if (!c.running || c.queued) return;

        c.queued = true;

        queueMicrotask(() => {

            c.queued = false;

            run();
        });
    };

    try {

        c.style = el('style',css);

        c.style.id = ID+'-style';

        document.head.append(c.style);

        c.offSelection =
            selection.subscribeFarmSelection(run);

        c.offState =
            game.subscribe(schedule);

        c.offAuth =
            ui.subscribePlayerRuntime(() => {

                if (!allowed(c)) remove(c);

                schedule();
            });

        c.observer = new MutationObserver(schedule);

        c.observer.observe(
            farm.world,
            {childList:true}
        );

        document.addEventListener('keydown',e => {

            if (
                e.key === 'Escape' &&
                c.node?.isConnected
            )
                close(c);

        },{signal:c.events.signal});

        return {
            success:true,
            code:'OBJECT_PANEL_READY'
        };

    } catch(e) {

        destroyFarmObjectPanel();

        return {
            success:false,
            code:'OBJECT_PANEL_START_FAILED'
        };
    }
}

export function getFarmObjectPanelStatus() {

    const c = controller;

    const active = Boolean(
        c &&
        allowed(c) &&
        c.node?.isConnected &&
        model(c)
    );

    return {

        running:!!c?.running,

        active,

        profile:c?.running
            ? OBJECT_PANEL_PROFILE
            : null,

        kind:active
            ? c.node.dataset.kind
            : null,

        code:active
            ? c.node.dataset.code
            : null,

        error:c?.error ?? null
    };
}

export function destroyFarmObjectPanel() {

    const c = controller;

    if (!c) return;

    c.running = false;

    c.events.abort();
    c.observer?.disconnect();

    c.offSelection?.();
    c.offState?.();
    c.offAuth?.();

    remove(c);

    c.style?.remove();

    controller = null;
}