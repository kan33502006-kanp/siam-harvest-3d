/** Siam Harvest 3D — 11H-04.07-E-R2 */
import {getSupabaseClient} from '../services/supabase-client.js';

export const PLANTING_PROFILE='THAI_REAL_PLANTING_FAST_V1';
export const WATERING_PROFILE='THAI_REAL_WATERING_FAST_V1';

let c=null;

const PB='sh-confirm-plant',
      WB='sh-confirm-water',
      NB='sh-action-feedback',
      CF='sh-action-coin-forecast';

const gridKeys=['x','z','width','depth'];

const stats=()=>({
    phase:'IDLE',
    requests:0,
    confirmed:0,
    prewriteVerified:0,
    cacheExpiredAtConfirm:null,
    lastPlot:null,
    reason:null,
    rpcCode:null,
    timing:null
});

export function wateringEligibility(r){
    if(!r || r.status==='empty' || !r.cropId || !r.cropCode)
        return 'EMPTY_PLOT';

    if(r.isWatered===true)
        return 'ALREADY_WATERED';

    if(r.status==='ready'||r.remainingSeconds===0)
        return 'CROP_READY';

    if(r.status!=='growing'||r.isWatered!==false||
        r.wateredAt!==null||
        !Number.isSafeInteger(r.version)||r.version<0||
        !Number.isSafeInteger(r.remainingSeconds)||
        r.remainingSeconds<1||
        !Number.isFinite(Date.parse(r.plantedAt))||
        !Number.isFinite(Date.parse(r.readyAt)))
        return 'INVALID_PLOT';

    return 'AVAILABLE';
}

const sameCrop=(a,b)=>!!a&&!!b&&
    a.id===b.id&&
    a.plotNumber===b.plotNumber&&
    a.cropId===b.cropId&&
    a.cropCode===b.cropCode&&
    a.plantedAt===b.plantedAt;

export function freshPlantingMatches(s,t){
    const r=s?.plots?.find(p=>p.id===t.row.id);
    const level=Number(s?.profile?.level);

    return s?.userId===t.ctx.userId&&
        s.wallet?.coins===t.coins&&
        Number.isSafeInteger(level)&&
        level>=t.crop.level&&
        t.coins>=t.crop.price&&
        !!r&&
        r.plotNumber===t.row.plotNumber&&
        r.version===t.row.version&&
        r.status==='empty'&&!r.cropId&&!r.cropCode;
}

export function plantingEffectMatches(s,t){
    const r=s?.plots?.find(p=>p.id===t.row.id);

    return s?.userId===t.ctx.userId&&
        !!r&&
        r.cropCode===t.crop.code&&
        !!r.cropId&&
        ['growing','ready'].includes(r.status)&&
        !!r.plantedAt&&!!r.readyAt&&
        Number.isSafeInteger(r.version)&&
        r.version>t.row.version&&
        s.wallet?.coins===t.coins-t.crop.price;
}

export function freshWateringMatches(s,t){
    const r=s?.plots?.find(p=>p.id===t.row.id);

    return s?.userId===t.ctx.userId&&
        sameCrop(r,t.row)&&
        r.version===t.row.version&&
        r.readyAt===t.row.readyAt&&
        wateringEligibility(r)==='AVAILABLE';
}

export function wateringEffectMatches(s,t){
    const r=s?.plots?.find(p=>p.id===t.row.id);

    return s?.userId===t.ctx.userId&&
        sameCrop(r,t.row)&&
        r.isWatered===true&&
        Number.isFinite(Date.parse(r.wateredAt))&&
        ['growing','ready'].includes(r.status)&&
        Number.isSafeInteger(r.version)&&
        r.version>t.row.version;
}

function current(a){
    const x=a.ui.getPlayerRuntimeContext();

    return a.running&&x&&
        a.ui.isPlayerRuntimeCurrent(x)?x:null;
}

function target(a,kind){
    const ctx=current(a);
    const s=a.farm.snapshot;
    const sel=a.selection.getFarmSelectionStatus().selected;
    const panel=document.getElementById('sh-object-panel');

    if(!ctx||a.farm.context!==ctx||
        !a.farm.valid(ctx)||
        !a.farm.view?.canvas?.isConnected||
        !a.game.getStatus().hasSnapshot||
        s?.userId!==ctx.userId||
        sel?.kind!=='plot'||
        !panel?.isConnected||
        panel.dataset.code!=='plot')
        return null;

    const row=s.plots?.[sel.index];

    if(!row?.id||
        row.plotNumber!==sel.plotNumber||
        gridKeys.some(k=>row[k]!==sel[k]))
        return null;

    if(kind==='water'){
        return wateringEligibility(row)==='AVAILABLE'
            ?{ctx,row,panel}:null;
    }

    const p=a.picker.getFarmCropPickerStatus();
    const crop=p.options.find(o=>o.code===p.selectedCode);

    const coins=s.wallet?.coins;
    const level=Number(s.profile?.level);

    if(!p.active||!p.ready||
        p.plotNumber!==row.plotNumber||
        row.status!=='empty'||row.cropId||row.cropCode||
        !Number.isSafeInteger(row.version)||
        !crop||crop.eligibility!=='AVAILABLE'||
        !Number.isSafeInteger(crop.price)||crop.price<0||
        !Number.isSafeInteger(coins)||coins<crop.price||
        !Number.isSafeInteger(level)||level<crop.level)
        return null;

    return {ctx,row,crop,coins,panel};
}

function samePlant(a,b){
    return !!a&&!!b&&
        a.ctx===b.ctx&&
        a.row.id===b.row.id&&
        a.row.version===b.row.version&&
        a.crop.code===b.crop.code&&
        a.crop.price===b.crop.price&&
        a.coins===b.coins;
}

function clearNotice(a){
    clearTimeout(a.hideTimer);
    a.hideTimer=null;
    a.notice?.remove();
    a.notice=null;
}

function clearForecast(a){
    if(a.coinNode)
        delete a.coinNode.dataset.actionPending;

    a.coinNode=null;
    a.forecast?.remove();
    a.forecast=null;
}

function syncForecast(a){
    const j=a.job;

    if(!j||j.kind!=='plant'||
        j.ctx!==a.ctx||current(a)!==j.ctx){
        clearForecast(a);
        return;
    }

    const coin=a.farm.root.querySelector('.sh-coin-value');

    if(!coin?.parentNode){
        clearForecast(a);
        return;
    }

    if(a.coinNode!==coin||!a.forecast?.isConnected){
        clearForecast(a);

        const n=document.createElement('span');
        n.id=CF;

        const value=document.createElement('span');
        value.textContent='≈'+j.forecast;

        const label=document.createElement('small');
        label.textContent='รอยืนยัน';

        n.append(value);
        n.append(label);

        coin.parentNode.append(n);

        coin.dataset.actionPending='true';

        a.forecast=n;
        a.coinNode=coin;
    }
}

function reset(a,ctx){
    a.buttons.plant?.remove();
    a.buttons.water?.remove();

    a.buttons={plant:null,water:null};

    clearNotice(a);
    clearForecast(a);

    a.ctx=ctx;

    a.result={
        plant:stats(),
        water:stats()
    };

    a.blocked=false;
}

function sync(a){
    const ctx=current(a);

    if(a.ctx!==ctx)reset(a,ctx);

    if(!ctx)return;

    syncForecast(a);

    for(const kind of ['plant','water']){
        const t=target(a,kind);

        const parent=kind==='plant'
            ?document.querySelector(
                '#sh-crop-picker .sh-seed-summary'
            )
            :t?.panel;

        if(!t||!parent||
            (kind==='water'&&!a.waterReady)){

            a.buttons[kind]?.remove();
            a.buttons[kind]=null;
            continue;
        }

        let b=a.buttons[kind];

        if(b?.parentNode!==parent){
            b?.remove();

            b=document.createElement('button');
            b.id=kind==='plant'?PB:WB;
            b.type='button';

            b.addEventListener('click',e=>{
                if(e.isTrusted)void run(a,kind);
            });

            parent.append(b);
            a.buttons[kind]=b;
        }

        const label=a.job
            ?'กำลังยืนยันคำสั่ง...'
            :a.blocked
                ?'กรุณาตรวจสอบผลก่อน'
                :kind==='plant'
                    ?'ยืนยันปลูก '+t.crop.name+
                        ' ('+t.crop.price+' Coins)'
                    :'รดน้ำแปลง #'+t.row.plotNumber;

        if(b.textContent!==label)
            b.textContent=label;

        const disabled=!!a.job||a.blocked;

        if(b.disabled!==disabled)
            b.disabled=disabled;
    }
}

function feedback(a,kind,phase,message,hide=false){
    clearTimeout(a.hideTimer);

    let n=a.notice;

    if(!n?.isConnected){
        n=document.createElement('div');
        n.id=NB;
        n.setAttribute('role','status');
        a.farm.root.append(n);
        a.notice=n;
    }

    n.dataset.kind=kind;
    n.dataset.phase=phase;

    if(n.textContent!==message)
        n.textContent=message;

    if(hide){
        a.hideTimer=setTimeout(()=>{
            if(a.notice===n)clearNotice(a);
        },2200);
    }
}

function syncScene(a,ctx){
    if(current(a)!==ctx||!a.farm.valid(ctx))
        return;

    a.farm.sync();

    if(a.farm.world?.isConnected){
        const signal=document.createComment(
            'SH3D_FAST_ACTION_SYNC'
        );

        a.farm.world.append(signal);
        signal.remove();
    }
}

// CACHE FAST PATH
function cacheMatches(a,kind,t){
    const g=a.game.getStatus();
    const b=a.binding.getStatus();

    if(!g.cacheValid||g.loading||
        b.loading||b.status!=='READY')
        return false;

    const s=a.game.getSnapshot();

    if(kind==='water'){
        if(!Number.isFinite(g.cacheAgeMs)||
            t.row.remainingSeconds*1000<=g.cacheAgeMs+1000)
            return false;

        return freshWateringMatches(s,t);
    }

    return freshPlantingMatches(s,t);
}

// SHARED ACTION CONTROLLER
async function run(a,kind){
    if(!a.running||a.job||a.blocked||
        (kind==='water'&&!a.waterReady))
        return;

    const t=target(a,kind);

    if(!t||a.ctx!==t.ctx)return;

    const r=a.result[kind];
    const start=performance.now();

    const m={
        path:null,
        preReads:0,
        postReads:0,
        feedbackMs:null,
        sessionMs:null,
        preReadMs:0,
        rpcMs:null,
        postReadMs:null,
        totalMs:null
    };

    const j={
        ctx:t.ctx,
        kind,
        row:t.row,
        dispatched:false,
        cancelled:false,
        forecast:kind==='plant'
            ?t.coins-t.crop.price:null
    };

    a.job=j;

    r.phase='PENDING';
    r.reason=null;
    r.rpcCode=null;
    r.timing=m;
    r.lastPlot=t.row.plotNumber;

    r.cacheExpiredAtConfirm=!a.game.getSnapshot();

    const valid=()=>a.running&&
        a.job===j&&
        a.ctx===t.ctx&&
        current(a)===t.ctx;

    const name=kind==='plant'
        ?'ปลูก '+t.crop.name:'รดน้ำ';

    const pending=name+' แปลง #'+t.row.plotNumber+
        (kind==='plant'
            ?' • คาดว่าเหลือ '+
                (t.coins-t.crop.price)+' Coins'
            :'')+' • รอยืนยัน';

    const stop=reason=>{
        r.reason=reason;
        r.phase='PRECHECK_FAILED';

        feedback(
            a,kind,r.phase,
            'ยังไม่ได้ส่งคำสั่ง กรุณาอัปเดตแล้วเลือกใหม่'
        );
    };

    try{
        // แสดงผลทันที ก่อนเรียก API
        feedback(a,kind,'PENDING',pending);
        sync(a);

        m.feedbackMs=performance.now()-start;

        const sessionStart=performance.now();

        const client=await getSupabaseClient();

        if(!valid())return;

        const {data,error}=await client.auth.getSession();

        m.sessionMs=performance.now()-sessionStart;

        if(!valid())return;

        if(error||data?.session?.user?.id!==t.ctx.userId){
            stop('SESSION_MISMATCH');
            return;
        }

        if(j.cancelled||
            (kind==='plant'&&!samePlant(t,target(a,kind)))){

            stop('PREVIEW_CHANGED');
            return;
        }

        const matches=kind==='plant'
            ?freshPlantingMatches
            :freshWateringMatches;

        // ใช้ Cache ที่ผ่านการตรวจสอบ
        if(cacheMatches(a,kind,t)){
            m.path='CACHE_FAST_PATH';
        }else{
            // โหลดใหม่เฉพาะกรณีจำเป็น
            m.path='SAFE_REFRESH_PATH';
            m.preReads++;

            const tick=performance.now();

            const pre=await a.binding.refresh({
                force:true
            });

            m.preReadMs=performance.now()-tick;

            if(!valid())return;

            if(pre?.success!==true){
                stop('PREWRITE_REFRESH_FAILED');
                return;
            }

            syncScene(a,t.ctx);

            if(!valid())return;
        }

        if(j.cancelled||
            (kind==='plant'&&!samePlant(t,target(a,kind)))||
            !matches(a.game.getSnapshot(),t)){

            stop('PREWRITE_STATE_CHANGED');
            return;
        }

        const params=kind==='plant'
            ?{
                p_plot_id:t.row.id,
                p_crop_code:t.crop.code,
                p_request_id:crypto.randomUUID()
            }
            :{
                p_plot_id:t.row.id,
                p_expected_version:t.row.version
            };

        r.prewriteVerified++;
        r.requests++;
        j.dispatched=true;

        const rpcStart=performance.now();

        try{
            const reply=await client.rpc(
                kind==='plant'?'plant_crop':'water_crop',
                params
            );

            if(!valid())return;

            const code=reply?.error?.code??
                reply?.data?.code;

            r.rpcCode=typeof code==='string'
                ?code.slice(0,80):null;

        }catch{
            if(!valid())return;

            r.rpcCode='RPC_EXCEPTION';
        }

        m.rpcMs=performance.now()-rpcStart;

        if(!valid())return;

        // โหลดข้อมูลจาก Server เพื่อยืนยันผลจริง
        r.phase='RECONCILING';

        feedback(
            a,kind,r.phase,
            pending+' • ซิงค์ข้อมูล'
        );

        m.postReads++;

        const tick=performance.now();

        const refreshed=await a.binding.refresh({
            force:true
        });

        m.postReadMs=performance.now()-tick;

        if(!valid())return;

        const effect=kind==='plant'
            ?plantingEffectMatches
            :wateringEffectMatches;

        if(refreshed?.success===true&&
            effect(a.game.getSnapshot(),t)){

            r.confirmed++;

            try{
                syncScene(a,t.ctx);
            }catch{
                r.reason='VISUAL_SYNC_FAILED';
            }

            if(!valid())return;

            r.phase='CONFIRMED';

            feedback(
                a,kind,r.phase,
                name+' แปลง #'+t.row.plotNumber+' สำเร็จ',
                true
            );

        }else{
            a.blocked=true;
            r.reason='POSTWRITE_EFFECT_UNVERIFIED';
            r.phase='UNCERTAIN';

            feedback(
                a,kind,r.phase,
                'ยังยืนยันผลไม่ได้ ห้ามส่งคำสั่งซ้ำ กรุณาตรวจสอบข้อมูล'
            );
        }

    }catch{
        if(valid()){
            a.blocked=j.dispatched;

            r.reason=j.dispatched
                ?'POSTWRITE_EXCEPTION'
                :'PREWRITE_EXCEPTION';

            r.phase=j.dispatched
                ?'UNCERTAIN'
                :'PRECHECK_FAILED';

            feedback(
                a,kind,r.phase,
                j.dispatched
                    ?'ยังยืนยันผลไม่ได้ ห้ามทำซ้ำ'
                    :'ยังไม่ได้ส่งคำสั่ง'
            );
        }

    }finally{
        m.totalMs=performance.now()-start;

        if(a.job===j){
            a.job=null;
            clearForecast(a);
        }

        a.schedule();
    }
}

// INITIALIZATION
export function initializeFarmPlanting(
    farm,game,ui,selection,picker,binding
){
    if(c?.running){
        return {
            success:true,
            code:'PLANTING_ALREADY_RUNNING'
        };
    }

    if(!farm?.root?.isConnected||
        typeof farm.sync!=='function'||
        !selection?.getFarmSelectionStatus().running||
        !picker?.getFarmCropPickerStatus().running||
        typeof binding?.refresh!=='function'||
        typeof binding?.getStatus!=='function'||
        [
            PB,WB,NB,CF,
            'sh-action-style',
            'sh-planting-style',
            'sh-watering-style'
        ].some(id=>document.getElementById(id))){

        return {
            success:false,
            code:'ACTION_PRECONDITION_FAILED'
        };
    }

    const a={
        running:true,
        waterReady:false,
        farm,
        game,
        ui,
        selection,
        picker,
        binding,
        ctx:null,
        job:null,
        blocked:false,

        buttons:{
            plant:null,
            water:null
        },

        result:{
            plant:stats(),
            water:stats()
        },

        notice:null,
        hideTimer:null,
        coinNode:null,
        forecast:null,
        queued:false
    };

    c=a;

    a.schedule=()=>{
        if(!a.running||a.queued)return;

        a.queued=true;

        queueMicrotask(()=>{
            a.queued=false;

            if(a.running)sync(a);
        });
    };

    try{
        a.style=document.createElement('style');
        a.style.id='sh-action-style';

        a.style.textContent=`
#sh-crop-picker #sh-confirm-plant,
#sh-object-panel #sh-confirm-water{
    display:block;
    width:100%;
    min-height:44px;
    margin-top:8px;
    padding:8px;
    border:1px solid #365529;
    border-radius:9px;
    background:#476c32;
    color:white;
    font-weight:700;
    text-align:center;
    cursor:pointer;
}

#sh-object-panel #sh-confirm-water{
    background:#337985;
    border-color:#245861;
}

#sh-confirm-plant:disabled,
#sh-confirm-water:disabled{
    opacity:.65;
    cursor:not-allowed;
}

.sh-coin-value[data-action-pending="true"]{
    display:none!important;
}

#sh-action-coin-forecast{
    display:flex;
    flex-direction:column;
    align-items:center;
    color:#fff0b6;
    font-size:inherit;
    font-weight:700;
    line-height:1.1;
}

#sh-action-coin-forecast small{
    font-size:10px;
    font-weight:500;
}

#sh-action-feedback{
    position:absolute;
    z-index:50;
    top:12%;
    left:50%;
    transform:translateX(-50%);
    max-width:70%;
    padding:9px 14px;
    border-radius:11px;
    background:#344a28;
    color:white;
    font-size:13px;
    text-align:center;
    pointer-events:none;
    box-shadow:0 3px 12px #0004;
}

#sh-action-feedback[data-kind="water"]{
    background:#285b63;
}

#sh-action-feedback[data-phase="PENDING"],
#sh-action-feedback[data-phase="RECONCILING"]{
    border:2px solid #f0d289;
}

#sh-action-feedback[data-phase="UNCERTAIN"],
#sh-action-feedback[data-phase="PRECHECK_FAILED"]{
    background:#855229;
}
`;

        document.head.append(a.style);

        a.observer=new MutationObserver(a.schedule);

        a.observer.observe(farm.root,{
            childList:true,
            subtree:true
        });

        a.offSelection=selection.subscribeFarmSelection(s=>{
            const j=a.job;
            const state=selection.getFarmSelectionStatus();

            if(j&&!j.dispatched&&
                current(a)===j.ctx&&
                state.active&&
                (
                    !s||
                    s.kind!=='plot'||
                    s.plotNumber!==j.row.plotNumber||
                    gridKeys.some(k=>s[k]!==j.row[k])
                )){
                j.cancelled=true;
            }

            a.schedule();
        });

        a.offState=game.subscribe(a.schedule);

        a.offAuth=ui.subscribePlayerRuntime(()=>{
            const ctx=current(a);

            if(a.ctx!==ctx)reset(a,ctx);

            a.schedule();
        });

        a.schedule();

        return {
            success:true,
            code:'PLANTING_READY'
        };

    }catch{
        destroyFarmPlanting();

        return {
            success:false,
            code:'ACTION_START_FAILED'
        };
    }
}

export function initializeFarmWatering(
    farm,game,ui,selection,binding,planting
){
    if(!c?.running||
        c.farm!==farm||
        c.game!==game||
        c.ui!==ui||
        c.selection!==selection||
        c.binding!==binding||
        !planting?.getFarmPlantingStatus().running){

        return {
            success:false,
            code:'WATERING_PRECONDITION_FAILED'
        };
    }

    if(c.waterReady){
        return {
            success:true,
            code:'WATERING_ALREADY_RUNNING'
        };
    }

    c.waterReady=true;
    c.schedule();

    return {
        success:true,
        code:'WATERING_READY'
    };
}

// PUBLIC STATUS API
function status(kind){
    const a=c;

    const owned=!!a&&!!current(a)&&
        a.ctx===current(a);

    const active=!!a?.running&&
        (kind==='plant'||a.waterReady);

    const r=owned&&active
        ?a.result[kind]:stats();

    return {
        ...r,

        timing:r.timing
            ?{...r.timing}:null,

        running:active,

        profile:active
            ?(
                kind==='plant'
                    ?PLANTING_PROFILE
                    :WATERING_PROFILE
            ):null,

        pending:!!(
            owned&&active&&
            a.job?.ctx===a.ctx&&
            a.job.kind===kind
        ),

        blocked:!!(
            owned&&active&&a.blocked
        ),

        confirmVisible:!!(
            owned&&active&&
            a.buttons[kind]?.isConnected
        ),

        buttonVisible:!!(
            owned&&active&&
            a.buttons[kind]?.isConnected
        )
    };
}

export const getFarmPlantingStatus=()=>status('plant');

export const getFarmWateringStatus=()=>status('water');

export function destroyFarmWatering(){
    if(!c)return;

    destroyFarmPlanting();
}

export function destroyFarmPlanting(){
    const a=c;

    if(!a)return;

    a.running=false;

    a.observer?.disconnect();

    a.offSelection?.();
    a.offState?.();
    a.offAuth?.();

    reset(a,null);

    a.style?.remove();

    c=null;
}