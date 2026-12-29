/** Siam Harvest 3D — 11H-04.07-D-R2 */
import { getSupabaseClient } from '../services/supabase-client.js';

export const PLANTING_PROFILE = 'THAI_REAL_PLANTING_V2';
let controller = null;
const BUTTON = 'sh-confirm-plant';
const NOTICE = 'sh-planting-notice';

function current(c) {
    const ctx=c.ui.getPlayerRuntimeContext();
    return c.running && ctx && c.ui.isPlayerRuntimeCurrent(ctx) ? ctx:null;
}

function target(c) {
    // Preview may remain visible after the 30-second cache expires.
    // Never use this display snapshot as final write authorization.
    const ctx=current(c), snap=c.farm.snapshot;
    const p=c.picker.getFarmCropPickerStatus();
    const s=c.selection.getFarmSelectionStatus().selected;
    if(!ctx || c.farm.context!==ctx || !c.farm.valid(ctx) ||
        !c.farm.view?.canvas?.isConnected ||
        !c.game.getStatus().hasSnapshot || snap?.userId!==ctx.userId ||
        !p.active || !p.ready || s?.kind!=='plot') return null;
    const row=snap.plots?.[s.index];
    const crop=p.options.find(o=>o.code===p.selectedCode);
    const coins=snap.wallet?.coins, level=Number(snap.profile?.level);
    if(!row?.id || row.status!=='empty' || row.cropId || row.cropCode ||
        row.plotNumber!==p.plotNumber || row.plotNumber!==s.plotNumber ||
        !Number.isSafeInteger(row.version) ||
        !crop || crop.eligibility!=='AVAILABLE' ||
        !Number.isSafeInteger(coins) || coins<crop.price ||
        !Number.isSafeInteger(level) || level<crop.level) return null;
    return {ctx,row,crop,coins};
}

function same(a,b) {
    return !!a && !!b && a.ctx===b.ctx &&
        a.row.id===b.row.id && a.row.version===b.row.version &&
        a.crop.code===b.crop.code && a.crop.price===b.crop.price &&
        a.coins===b.coins;
}

// The current server snapshot must still match the confirmed preview.
export function freshPlantingMatches(snap,t) {
    if(!snap || snap.userId!==t.ctx.userId ||
        snap.wallet?.coins!==t.coins) return false;
    const level=Number(snap.profile?.level);
    const row=snap.plots?.find(p=>p.id===t.row.id);
    return Number.isSafeInteger(level) && level>=t.crop.level &&
        t.coins>=t.crop.price && !!row &&
        row.plotNumber===t.row.plotNumber &&
        row.version===t.row.version &&
        row.status==='empty' && !row.cropId && !row.cropCode;
}

// Success requires a new authoritative snapshot, not an RPC label.
export function plantingEffectMatches(snap,before) {
    if(!snap || snap.userId!==before.ctx.userId) return false;
    const row=snap.plots?.find(p=>p.id===before.row.id);
    return !!row && row.cropCode===before.crop.code &&
        !!row.cropId && ['growing','ready'].includes(row.status) &&
        !!row.plantedAt && !!row.readyAt &&
        Number.isSafeInteger(row.version) && row.version>before.row.version &&
        snap.wallet?.coins===before.coins-before.crop.price;
}

function removeUI(c) {
    c.button?.remove();c.button=null;
    c.notice?.remove();c.notice=null;
}

function reset(c,ctx) {
    removeUI(c);
    c.ctx=ctx;c.phase='IDLE';c.message='';
    c.requests=0;c.confirmed=0;c.blocked=false;
    c.prewriteVerified=0;c.cacheExpiredAtConfirm=null;c.reason=null;c.rpcCode=null;
}

function sync(c) {
    const ctx=current(c);
    if(c.ctx!==ctx) reset(c,ctx);
    if(!ctx) return;
    const t=target(c);
    const summary=document.querySelector('#sh-crop-picker .sh-seed-summary');
    if(!t || !summary) {
        c.button?.remove();c.button=null;
    } else {
        if(c.button?.parentNode!==summary) {
            c.button?.remove();
            const b=document.createElement('button');
            b.id=BUTTON;b.type='button';
            b.addEventListener('click',event=>{
                if(event.isTrusted) void plant(c);
            });
            summary.append(b);c.button=b;
        }
        const label=c.job?'กำลังตรวจสอบและปลูก...':
            c.blocked?'หยุดไว้เพื่อตรวจสอบผล':
            'ยืนยันปลูก '+t.crop.name+' ('+t.crop.price+' Coins)';
        if(c.button.textContent!==label) c.button.textContent=label;
        c.button.disabled=!!c.job || c.blocked;
    }

    if(c.message) {
        if(!c.notice?.isConnected) {
            c.notice=document.createElement('div');
            c.notice.id=NOTICE;c.notice.setAttribute('role','status');
            c.farm.root.append(c.notice);
        }
        if(c.notice.textContent!==c.message)
            c.notice.textContent=c.message;
    } else {
        c.notice?.remove();c.notice=null;
    }
}

// Binding may deliver a state event while the scene is still LOADING.
// Synchronize after READY and notify the existing world observers
// (crop visuals, selection, environment) without replacing the canvas.
function syncScene(c,ctx) {
    if(current(c)!==ctx || !c.farm.valid(ctx)) return;
    c.farm.sync();
    if(c.farm.world?.isConnected) {
        const signal=document.createComment('SH3D_STATE_SYNC');
        c.farm.world.append(signal);
        signal.remove();
    }
}

function setPhase(c,phase,message) {
    c.phase=phase;c.message=message;c.schedule();
}

async function plant(c) {
    if(c.job || c.blocked) return;
    const t=target(c);
    if(!t) {
        if(current(c)) {
            c.reason='PREVIEW_UNAVAILABLE';
            setPhase(c,'PRECHECK_FAILED',
                'กรุณาเลือกแปลงและพืชใหม่');
        }
        return;
    }
    if(c.ctx!==t.ctx) return;
    const job={ctx:t.ctx,dispatched:false};
    c.job=job;
    c.reason=null;c.rpcCode=null;
    c.cacheExpiredAtConfirm=!c.game.getSnapshot();
    const valid=()=>c.running && c.job===job &&
        c.ctx===t.ctx && current(c)===t.ctx;
    const stop=reason=>{
        c.reason=reason;
        setPhase(c,'PRECHECK_FAILED','ยังไม่ได้ส่งคำสั่ง: กรุณาตรวจสอบข้อมูลแล้วเลือกใหม่');
    };
    setPhase(c,'PENDING','กำลังโหลดข้อมูลล่าสุดก่อนปลูก...');
    try {
        const requestId=crypto.randomUUID();
        const client=await getSupabaseClient();
        if(!valid()) return;
        const {data,error}=await client.auth.getSession();
        if(!valid()) return;
        if(error || data?.session?.user?.id!==t.ctx.userId) {
            stop('SESSION_MISMATCH');return;
        }
        if(!same(t,target(c))) {
            stop('PREVIEW_CHANGED');return;
        }

        // Always refresh before a write, even when the original cache is valid.
        // This is a read-only operation through the existing binding.
        const preflight=await c.binding.refresh({force:true});
        if(!valid()) return;
        if(preflight?.success!==true) {
            stop('PREWRITE_REFRESH_FAILED');return;
        }

        syncScene(c,t.ctx);
        if(!valid()) return;

        // Refresh can rebuild the scene or change the selected plot.
        // Never send a command for a changed or invalid preview.
        if(!same(t,target(c))) {
            stop('PREVIEW_CHANGED_AFTER_REFRESH');return;
        }
        if(!freshPlantingMatches(c.game.getSnapshot(),t)) {
            stop('FRESH_STATE_MISMATCH');return;
        }

        c.prewriteVerified++;
        job.dispatched=true;
        c.requests++;
        let rpcFailed=false;
        try {
            const result=await client.rpc('plant_crop',{
                p_plot_id:t.row.id,
                p_crop_code:t.crop.code,
                p_request_id:requestId
            });
            if(!valid()) return;
            rpcFailed=!!result?.error || result?.data?.success===false;
            const code=result?.error?.code ?? result?.data?.code;
            c.rpcCode=typeof code==='string' ? code.slice(0,80):null;
        } catch {
            if(!valid()) return;
            rpcFailed=true;c.rpcCode='RPC_EXCEPTION';
        }
        if(!valid()) return;

        // Even a network failure can hide a committed transaction.
        // Do not retry a write. Refresh through the existing binding.
        setPhase(c,'RECONCILING','กำลังตรวจสอบผลจากเซิร์ฟเวอร์...');
        const refreshed=await c.binding.refresh({force:true});
        if(!valid()) return;
        if(refreshed?.success===true &&
            plantingEffectMatches(c.game.getSnapshot(),t)) {
            c.confirmed++;
            try {syncScene(c,t.ctx);}
            catch {c.reason='VISUAL_SYNC_FAILED';}
            if(!valid()) return;
            setPhase(c,'CONFIRMED',rpcFailed
                ? 'ตรวจสอบแล้ว พบผลปลูกและ Coins ถูกต้อง'
                : 'ปลูก '+t.crop.name+' สำเร็จ');
        } else {
            c.blocked=true;c.reason='POSTWRITE_EFFECT_UNVERIFIED';
            setPhase(c,'UNCERTAIN',
                'ยังยืนยันผลการปลูกไม่ได้ ห้ามกดปลูกซ้ำ กรุณาตรวจสอบข้อมูลก่อน');
        }
    } catch {
        if(valid()) {
            c.blocked=job.dispatched;
            c.reason=job.dispatched?'POSTWRITE_EXCEPTION':'PREWRITE_EXCEPTION';
            setPhase(c,job.dispatched?'UNCERTAIN':'PRECHECK_FAILED',
                job.dispatched?'ยังยืนยันผลไม่ได้ ห้ามปลูกซ้ำ':
                    'ยังไม่ได้ส่งคำสั่ง กรุณากดอัปเดตแล้วลองใหม่');
        }
    } finally {
        if(c.job===job) c.job=null;
        c.schedule();
    }
}

export function initializeFarmPlanting(farm,game,ui,selection,picker,binding) {
    if(controller?.running)
        return {success:true,code:'PLANTING_ALREADY_RUNNING'};
    if(!farm?.root?.isConnected || typeof game?.getStatus!=='function' ||
        typeof farm?.sync!=='function' || !picker?.getFarmCropPickerStatus().running ||
        typeof binding?.refresh!=='function' ||
        document.getElementById(BUTTON) || document.getElementById(NOTICE) ||
        document.getElementById('sh-planting-style'))
        return {success:false,code:'PLANTING_PRECONDITION_FAILED'};

    const c={running:true,farm,game,ui,selection,picker,binding,
        ctx:null,job:null,button:null,notice:null,queued:false,
        requests:0,confirmed:0,phase:'IDLE',message:'',blocked:false,
        prewriteVerified:0,cacheExpiredAtConfirm:null,reason:null,rpcCode:null};
    controller=c;
    c.schedule=()=>{
        if(!c.running || c.queued) return;
        c.queued=true;
        queueMicrotask(()=>{
            c.queued=false;
            if(c.running) sync(c);
        });
    };
    try {
        c.style=document.createElement('style');
        c.style.id='sh-planting-style';
        c.style.textContent=`
#sh-crop-picker #sh-confirm-plant {
    background:#476b32;color:white;border-color:#355326;
    text-align:center;font-weight:bold;margin-top:7px;min-height:42px;
}
#sh-crop-picker #sh-confirm-plant:disabled {background:#817e69;}
#sh-planting-notice {
    position:absolute;z-index:40;top:12%;left:50%;
    transform:translateX(-50%);max-width:64%;padding:9px 15px;
    border-radius:10px;background:#344a28;color:white;
    font-size:13px;text-align:center;pointer-events:none;
    box-shadow:0 3px 10px #0003;
}`;
        document.head.append(c.style);
        c.observer=new MutationObserver(c.schedule);
        c.observer.observe(farm.root,{childList:true,subtree:true});
        c.offSelection=selection.subscribeFarmSelection(c.schedule);
        c.offState=game.subscribe(c.schedule);
        c.offAuth=ui.subscribePlayerRuntime(()=>{
            const ctx=current(c);
            if(c.ctx!==ctx) reset(c,ctx);
            c.schedule();
        });
        c.schedule();
        return {success:true,code:'PLANTING_READY'};
    } catch {
        destroyFarmPlanting();
        return {success:false,code:'PLANTING_START_FAILED'};
    }
}

export function getFarmPlantingStatus() {
    const c=controller;
    const owned=!!c && !!current(c) && c.ctx===current(c);
    return {
        running:!!c?.running,
        profile:c?.running?PLANTING_PROFILE:null,
        phase:owned?c.phase:'IDLE',
        pending:!!(owned && c.job?.ctx===c.ctx),
        blocked:!!(owned && c.blocked),
        requests:owned?c.requests:0,
        confirmed:owned?c.confirmed:0,
        prewriteVerified:owned?c.prewriteVerified:0,
        cacheExpiredAtConfirm:owned?c.cacheExpiredAtConfirm:null,
        reason:owned?c.reason:null,
        rpcCode:owned?c.rpcCode:null,
        confirmVisible:!!(owned && c.button?.isConnected)
    };
}

export function destroyFarmPlanting() {
    const c=controller;if(!c)return;
    c.running=false;c.observer?.disconnect();
    c.offSelection?.();c.offState?.();c.offAuth?.();
    reset(c,null);c.style?.remove();controller=null;
}