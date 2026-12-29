/** Siam Harvest 3D — 11H-04.07-C.02 */

import { getSupabaseClient }
    from '../services/supabase-client.js';

export const CROP_PICKER_PROFILE =
    'THAI_CROP_PICKER_V1';

const ID = 'sh-crop-picker';

let controller = null;

const CSS = `
#sh-crop-picker {
    margin-top:9px;
    border-top:1px solid #d4b788;
    padding-top:9px;
}
#sh-crop-picker h3 {
    margin:0 0 6px;
    font-size:15px;
    color:#49331d;
}
#sh-crop-picker .sh-seed-list {
    display:grid;
    gap:5px;
    max-height:180px;
    overflow:auto;
    overscroll-behavior:contain;
}
#sh-crop-picker button {
    display:block;
    width:100%;
    min-height:40px;
    text-align:left;
    font-size:13px;
    padding:6px 9px;
    background:#fff7df;
    color:#49331d;
    border:1px solid #c7a66e;
    border-radius:8px;
    cursor:pointer;
}
#sh-crop-picker button[aria-pressed=true] {
    background:#e4edc5;
    border-color:#657f37;
}
#sh-crop-picker button:disabled {
    opacity:.65;
    cursor:not-allowed;
    background:#e8e2d1;
}
#sh-crop-picker small {
    display:block;
    color:#756046;
    font-size:11px;
}
#sh-crop-picker .sh-seed-summary {
    margin-top:7px;
    padding:7px;
    border-radius:8px;
    background:#e4edc5;
}
#sh-crop-picker .sh-seed-summary p {
    margin:3px 0;
    font-size:12px;
}
#sh-crop-picker [data-role=cancel] {
    text-align:center;
    min-height:32px;
    margin-top:6px;
}
@media(max-height:450px) {
    #sh-crop-picker .sh-seed-list {
        max-height:100px;
    }
}
`;

const el = (tag,text) => {

    const n = document.createElement(tag);

    if(text!==undefined)
        n.textContent=text;

    return n;
};

const number = v => {

    if(
        typeof v==='string' &&
        /^\d+$/.test(v)
    )
        v=Number(v);

    return Number.isSafeInteger(v) && v>=0
        ? v
        : null;
};

export function normalizeCropCatalog(rows) {

    if(!Array.isArray(rows))
        throw Error('INVALID_CROP_CATALOG');

    const seen = new Set();

    return Object.freeze(rows.map(r=>{

        const cropCode =
            typeof r.crop_code==='string'
            ? r.crop_code.trim()
            : '';

        const name =
            typeof r.name_th==='string'
            ? r.name_th.trim()
            : '';

        const price = number(r.seed_price);

        const seconds = number(r.grow_time_seconds);

        const amount = number(r.harvest_quantity);

        const exp = number(r.exp_reward);

        const level = number(r.unlock_level);

        if(
            !cropCode ||
            seen.has(cropCode) ||
            !name ||
            r.is_active!==true ||

            [price,seconds,amount,exp,level]
                .some(v=>v===null) ||

            amount<1 ||

            level<1
        )
            throw Error('INVALID_CROP_ROW');

        seen.add(cropCode);

        return Object.freeze({

            code:cropCode,

            name,

            price,

            seconds,

            amount,

            exp,

            level
        });
    }));
}

export function cropEligibility(crop,level,coins) {

    if(
        !crop ||
        number(level)===null ||
        number(coins)===null
    )
        return 'PLAYER_DATA_UNAVAILABLE';

    if(Number(level)<crop.level)
        return 'LEVEL_LOCKED';

    if(Number(coins)<crop.price)
        return 'COINS_INSUFFICIENT';

    return 'AVAILABLE';
}

function current(c) {

    const ctx = c.ui.getPlayerRuntimeContext();

    return c.running &&
        ctx &&
        c.ui.isPlayerRuntimeCurrent(ctx)

        ? ctx

        : null;
}

function target(c) {

    const ctx = current(c);

    const snap = c.farm.snapshot;

    const s =
        c.selection.getFarmSelectionStatus().selected;

    if(
        !ctx ||
        c.farm.context!==ctx ||
        !c.farm.valid(ctx) ||
        !c.farm.view ||
        c.farm.view.dead ||
        !c.farm.view.canvas.isConnected ||
        !c.game.getStatus().hasSnapshot ||
        snap?.userId!==ctx.userId ||
        s?.kind!=='plot'
    )
        return null;

    const row = snap.plots?.[s.index];

    const parent =
        document.getElementById('sh-object-panel');

    if(
        !row?.id ||
        row.status!=='empty' ||
        row.cropId ||
        row.cropCode ||
        row.plotNumber!==s.plotNumber ||

        ['x','z','width','depth'].some(
            k=>row[k]!==s[k]
        ) ||

        !parent?.isConnected ||
        parent.dataset.code!=='plot'
    )
        return null;

    const level = number(snap.profile?.level);

    const coins = number(snap.wallet?.coins);

    return {
        ctx,
        row,
        parent,
        level,
        coins
    };
}

function remove(c) {

    c.node?.remove();

    c.node = null;

    c.plot = null;

    c.selected = null;

    c.signature = null;
}

function reset(c,ctx=null) {

    remove(c);

    c.ctx = ctx;

    c.rows = null;

    c.pending = null;

    c.error = null;
}

async function load(c,ctx) {

    if(c.pending || c.rows!==null || c.error)
        return;

    const ticket = {};

    c.pending = ticket;

    const valid = () =>

        c.running &&
        c.ctx===ctx &&
        c.pending===ticket &&
        current(c)===ctx;

    try {

        const client =
            await getSupabaseClient();

        if(!valid()) return;

        const {data,error} = await client
            .from('crop_master')

            .select(
                'crop_code,name_th,seed_price,'+
                'grow_time_seconds,harvest_quantity,'+
                'exp_reward,unlock_level,is_active'
            )

            .eq('is_active',true)

            .order('unlock_level')

            .order('crop_code');

        if(!valid()) return;

        if(error)
            throw Error('CROP_CATALOG_READ_FAILED');

        c.rows = normalizeCropCatalog(data);

    } catch(e) {

        if(valid())
            c.error =
                e?.message || 'CROP_CATALOG_READ_FAILED';

    } finally {

        if(valid()) {

            c.pending = null;

            c.schedule();
        }
    }
}

const duration = sec => sec>=3600

    ? Math.floor(sec/3600)+' ชม. '+
      Math.floor(sec%3600/60)+' นาที'

    : Math.floor(sec/60)+' นาที '+
      sec%60+' วินาที';

function sync(c) {

    if(!c.running) return;

    const ctx = current(c);

    if(c.ctx!==ctx)
        reset(c,ctx);

    const t = target(c);

    if(!t) {

        remove(c);

        return;
    }

    if(
        c.plot!==t.row.id ||
        c.node?.parentNode!==t.parent
    )
        remove(c);

    c.plot = t.row.id;

    if(!c.node) {

        c.node = el('section');

        c.node.id = ID;

        c.node.setAttribute(
            'aria-label',
            'เลือกพืชที่จะปลูก'
        );

        t.parent.append(c.node);
    }

    const options = (c.rows||[]).map(r=>({

        ...r,

        eligibility:
            cropEligibility(r,t.level,t.coins)
    }));

    if(!options.some(
        r=>r.code===c.selected &&
        r.eligibility==='AVAILABLE'
    ))
        c.selected=null;

    const signature = JSON.stringify([

        c.plot,

        c.selected,

        t.level,

        t.coins,

        c.rows,

        c.error
    ]);

    if(signature===c.signature)
        return;

    c.signature = signature;

    const n = c.node;

    n.replaceChildren(
        el('h3','เลือกพืชที่จะปลูก')
    );

    if(c.error) {

        n.append(
            el('small','โหลดรายการพืชไม่สำเร็จ')
        );

        const retry = el('button','ลองใหม่');

        retry.type = 'button';

        retry.addEventListener('click',()=>{

            if(
                target(c)?.ctx!==ctx ||
                c.ctx!==ctx
            )
                return;

            c.error = null;

            c.signature = null;

            c.schedule();
        });

        n.append(retry);

        return;
    }

    if(c.rows===null) {

        n.append(
            el('small','กำลังโหลดเมล็ดพันธุ์...')
        );

        void load(c,ctx);

        return;
    }

    if(!options.length) {

        n.append(
            el('small','ยังไม่มีพืชที่เปิดใช้งาน')
        );

        return;
    }

    const list = el('div');

    list.className = 'sh-seed-list';

    const plot = t.row.id;

    for(const r of options) {

        const button = el(
            'button',
            r.name+' — '+r.price+' Coins'
        );

        button.type = 'button';

        button.dataset.cropCode = r.code;

        button.disabled =
            r.eligibility!=='AVAILABLE';

        button.setAttribute(
            'aria-pressed',
            String(r.code===c.selected)
        );

        const info =

            r.eligibility==='LEVEL_LOCKED'

            ? 'ปลดล็อก Level '+r.level

            : r.eligibility==='COINS_INSUFFICIENT'

            ? 'Coins ไม่เพียงพอ'

            : r.eligibility==='PLAYER_DATA_UNAVAILABLE'

            ? 'ข้อมูลผู้เล่นไม่พร้อม'

            : 'เติบโต '+duration(r.seconds);

        button.append(el('small',info));

        button.addEventListener('click',()=>{

            const now = target(c);

            if(
                !now ||
                now.ctx!==ctx ||
                now.row.id!==plot ||
                c.ctx!==ctx ||

                cropEligibility(
                    r,now.level,now.coins
                )!=='AVAILABLE'
            )
                return;

            c.selected = r.code;

            c.schedule();
        });

        list.append(button);
    }

    n.append(list);

    const chosen = options.find(
        r=>r.code===c.selected
    );

    if(chosen) {

        const summary = el('div');

        summary.className = 'sh-seed-summary';

        summary.append(

            el('p','เลือก: '+chosen.name),

            el(
                'p',
                'ค่าเมล็ดพันธุ์ '+chosen.price+
                ' Coins • เติบโต '+duration(chosen.seconds)
            ),

            el(
                'p',
                'ผลผลิต '+chosen.amount+
                ' หน่วย • EXP +'+chosen.exp
            ),

            el(
                'p',
                'Coins หลังปลูก (ประมาณการ): '+
                (t.coins-chosen.price)
            ),

            el('small','ยังไม่ได้ปลูกพืช')
        );

        const cancel = el(
            'button',
            'ยกเลิกการเลือกพืช'
        );

        cancel.type = 'button';

        cancel.dataset.role = 'cancel';

        cancel.addEventListener('click',()=>{

            const now = target(c);

            if(
                now?.ctx!==ctx ||
                now?.row.id!==plot
            )
                return;

            c.selected = null;

            c.schedule();
        });

        summary.append(cancel);

        n.append(summary);
    }
}

export function initializeFarmCropPicker(
    farm,game,ui,selection
) {

    if(controller?.running)
        return {
            success:true,
            code:'CROP_PICKER_ALREADY_RUNNING'
        };

    if(
        !farm?.root?.isConnected ||
        !selection?.getFarmSelectionStatus().running ||
        document.getElementById(ID) ||
        document.getElementById(ID+'-style')
    )
        return {
            success:false,
            code:'CROP_PICKER_PRECONDITION_FAILED'
        };

    const c = {

        running:true,

        farm,
        game,
        ui,
        selection,

        ctx:null,
        node:null,
        rows:null,
        plot:null,
        selected:null,
        pending:null,
        error:null,
        signature:null,
        queued:false
    };

    controller = c;

    const run = () => {

        if(!c.running) return;

        try {

            sync(c);

        } catch(e) {

            reset(c,current(c));

            c.error =
                e?.message || 'CROP_PICKER_RENDER_FAILED';
        }
    };

    c.schedule = () => {

        if(!c.running || c.queued)
            return;

        c.queued = true;

        queueMicrotask(()=>{

            c.queued = false;

            run();
        });
    };

    try {

        c.style = el('style',CSS);

        c.style.id = ID+'-style';

        document.head.append(c.style);

        c.offSelection =
            selection.subscribeFarmSelection(run);

        c.offState =
            game.subscribe(c.schedule);

        c.offAuth =
            ui.subscribePlayerRuntime(()=>{

                const ctx = current(c);

                if(c.ctx!==ctx)
                    reset(c,ctx);

                c.schedule();
            });

        c.observer =
            new MutationObserver(c.schedule);

        c.observer.observe(
            farm.root,
            {childList:true}
        );

        c.observer.observe(
            farm.world,
            {childList:true}
        );

        return {

            success:true,

            code:'CROP_PICKER_READY'
        };

    } catch(e) {

        destroyFarmCropPicker();

        return {

            success:false,

            code:'CROP_PICKER_START_FAILED'
        };
    }
}

export function getFarmCropPickerStatus() {

    const c = controller;

    const ctx = c ? current(c) : null;

    const same = !!ctx && c.ctx===ctx;

    const t = same ? target(c) : null;

    const active =
        !!t &&
        c.node?.isConnected &&
        c.plot===t.row.id;

    return {

        running:!!c?.running,

        profile:c?.running
            ? CROP_PICKER_PROFILE
            : null,

        active:!!active,

        loading:same && !!c.pending,

        ready:same && c.rows!==null,

        cropCount:same
            ? c.rows?.length||0
            : 0,

        options:active

            ? (c.rows||[]).map(r=>({

                ...r,

                eligibility:
                    cropEligibility(r,t.level,t.coins)
            }))

            : [],

        selectedCode:active
            ? c.selected
            : null,

        plotNumber:active
            ? t.row.plotNumber
            : null,

        error:same
            ? c.error
            : null
    };
}

export function destroyFarmCropPicker() {

    const c = controller;

    if(!c) return;

    c.running = false;

    c.observer?.disconnect();

    c.offSelection?.();

    c.offState?.();

    c.offAuth?.();

    reset(c);

    c.style?.remove();

    controller = null;
}