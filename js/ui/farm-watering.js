/** Siam Harvest 3D — 11H-04.07-E-R1 */
import {getSupabaseClient} from '../services/supabase-client.js';

export const WATERING_PROFILE='THAI_REAL_WATERING_V1';
const BUTTON='sh-confirm-water', NOTICE='sh-watering-notice';
let controller=null;

export function wateringEligibility(row){
    if(!row || row.status==='empty' || !row.cropId || !row.cropCode)
        return 'EMPTY_PLOT';
    if(row.isWatered===true) return 'ALREADY_WATERED';
    if(row.status==='ready' || row.remainingSeconds===0)
        return 'CROP_READY';
    if(row.status!=='growing' || row.isWatered!==false ||
        row.wateredAt!==null || !Number.isSafeInteger(row.version) ||
        row.version<0 || !Number.isSafeInteger(row.remainingSeconds) ||
        row.remainingSeconds<1 || !Number.isFinite(Date.parse(row.plantedAt)) ||
        !Number.isFinite(Date.parse(row.readyAt))) return 'INVALID_PLOT';
    return 'AVAILABLE';
}

function current(c){
    const ctx=c.ui.getPlayerRuntimeContext();
    return c.running && ctx && c.ui.isPlayerRuntimeCurrent(ctx) ? ctx:null;
}

function target(c){
    const ctx=current(c), snap=c.farm.snapshot;
    const s=c.selection.getFarmSelectionStatus().selected;
    const panel=document.getElementById('sh-object-panel');
    if(!ctx || c.farm.context!==ctx || !c.farm.valid(ctx) ||
        !c.farm.view?.canvas?.isConnected ||
        !c.game.getStatus().hasSnapshot || snap?.userId!==ctx.userId ||
        s?.kind!=='plot' || panel?.dataset.code!=='plot' ||
        !panel.isConnected) return null;
    const row=snap.plots?.[s.index];
    if(!row?.id || row.plotNumber!==s.plotNumber ||
        ['x','z','width','depth'].some(k=>row[k]!==s[k]) ||
        wateringEligibility(row)!=='AVAILABLE') return null;
    return {ctx,row,panel};
}

function sameCrop(a,b){
    return !!a && !!b && a.id===b.id &&
        a.plotNumber===b.plotNumber && a.cropId===b.cropId &&
        a.cropCode===b.cropCode && a.plantedAt===b.plantedAt;
}

export function freshWateringMatches(snap,t){
    if(snap?.userId!==t.ctx.userId) return false;
    const row=snap.plots?.find(p=>p.id===t.row.id);
    return sameCrop(row,t.row) && row.version===t.row.version &&
        row.readyAt===t.row.readyAt && wateringEligibility(row)==='AVAILABLE';
}

export function wateringEffectMatches(snap,t){
    if(snap?.userId!==t.ctx.userId) return false;
    const row=snap.plots?.find(p=>p.id===t.row.id);
    return sameCrop(row,t.row) && row.isWatered===true &&
        Number.isFinite(Date.parse(row.wateredAt)) &&
        ['growing','ready'].includes(row.status) &&
        Number.isSafeInteger(row.version) && row.version>t.row.version;
}

function removeUI(c){
    c.button?.remove();c.button=null;
    c.notice?.remove();c.notice=null;
}
function reset(c,ctx){
    removeUI(c);c.ctx=ctx;c.phase='IDLE';c.message='';
    c.requests=0;c.confirmed=0;c.prewriteVerified=0;
    c.blocked=false;c.reason=null;c.rpcCode=null;
    c.lastPlot=null;
}

function sync(c){
    const ctx=current(c);
    if(c.ctx!==ctx) reset(c,ctx);
    if(!ctx) return;
    const t=target(c);
    if(!t){c.button?.remove();c.button=null;}
    else{
        if(c.button?.parentNode!==t.panel){
            c.button?.remove();
            const b=document.createElement('button');
            b.id=BUTTON;b.type='button';
            b.addEventListener('click',e=>{if(e.isTrusted)void water(c);});
            t.panel.append(b);c.button=b;
        }
        const label=c.job?'กำลังตรวจสอบการรดน้ำ...':
            c.blocked?'หยุดไว้เพื่อตรวจสอบผล':
                'รดน้ำแปลง #'+t.row.plotNumber;
        if(c.button.textContent!==label)c.button.textContent=label;
        const disabled=!!c.job||c.blocked||c.planting.getFarmPlantingStatus().pending;
        if(c.button.disabled!==disabled)c.button.disabled=disabled;
    }
    if(c.message){
        if(!c.notice?.isConnected){
            c.notice=document.createElement('div');
            c.notice.id=NOTICE;c.notice.setAttribute('role','status');
            c.farm.root.append(c.notice);
        }
        if(c.notice.textContent!==c.message)c.notice.textContent=c.message;
    }else{c.notice?.remove();c.notice=null;}
}

function phase(c,value,message){
    c.phase=value;c.message=message;c.schedule();
}

// The original scene can rebuild its object root when growth changes.
function syncScene(c,ctx){
    if(current(c)!==ctx || !c.farm.valid(ctx))return;
    c.farm.sync();
    if(c.farm.world?.isConnected){
        const signal=document.createComment('SH3D_WATERING_SYNC');
        c.farm.world.append(signal);signal.remove();
    }
}

async function water(c){
    if(c.job || c.blocked || c.planting.getFarmPlantingStatus().pending)return;
    const t=target(c);
    if(!t || c.ctx!==t.ctx)return;
    // Capture the actual user-approved plot. Do not retarget during refresh.
    const job={ctx:t.ctx,row:t.row,cancelled:false,dispatched:false};
    c.job=job;c.reason=null;c.rpcCode=null;c.lastPlot=t.row.plotNumber;
    const valid=()=>c.running && c.job===job &&
        c.ctx===t.ctx && current(c)===t.ctx;
    const stop=reason=>{
        c.reason=reason;
        phase(c,'PRECHECK_FAILED','ยังไม่ได้ส่งคำสั่งรดน้ำแปลง #'+t.row.plotNumber+' กรุณาตรวจสอบข้อมูล');
    };
    phase(c,'PENDING','กำลังตรวจสอบแปลง #'+t.row.plotNumber+'...');
    try{
        const client=await getSupabaseClient();
        if(!valid())return;
        const {data,error}=await client.auth.getSession();
        if(!valid())return;
        if(error || data?.session?.user?.id!==t.ctx.userId){
            stop('SESSION_MISMATCH');return;
        }
        if(job.cancelled){stop('SELECTION_CHANGED');return;}
        const read=await c.binding.refresh({force:true});
        if(!valid())return;
        if(read?.success!==true){stop('PREWRITE_REFRESH_FAILED');return;}

        // A normal selection reset caused by rebuilding the scene is allowed.
        // A different explicit selection before dispatch cancels the intent.
        syncScene(c,t.ctx);
        if(!valid())return;
        if(job.cancelled || c.planting.getFarmPlantingStatus().pending){
            stop('SELECTION_OR_ACTION_CHANGED');return;
        }
        if(!freshWateringMatches(c.game.getSnapshot(),t)){
            stop('FRESH_PLOT_NOT_WATERABLE');return;
        }

        c.prewriteVerified++;job.dispatched=true;c.requests++;
        try{
            const r=await client.rpc('water_crop',{
                p_plot_id:t.row.id,
                p_expected_version:t.row.version
            });
            if(!valid())return;
            const code=r?.error?.code??r?.data?.code;
            c.rpcCode=typeof code==='string'?code.slice(0,80):null;
        }catch{
            if(!valid())return;
            c.rpcCode='RPC_EXCEPTION';
        }
        if(!valid())return;

        // Reconcile from server state even if the RPC response was lost.
        // Never automatically resend a write.
        phase(c,'RECONCILING','กำลังตรวจสอบผลรดน้ำ...');
        const result=await c.binding.refresh({force:true});
        if(!valid())return;
        if(result?.success===true && wateringEffectMatches(c.game.getSnapshot(),t)){
            c.confirmed++;
            try{syncScene(c,t.ctx);}catch{c.reason='VISUAL_SYNC_FAILED';}
            if(!valid())return;
            phase(c,'CONFIRMED','รดน้ำแปลง #'+t.row.plotNumber+' สำเร็จ');
        }else{
            c.blocked=true;c.reason='POSTWRITE_EFFECT_UNVERIFIED';
            phase(c,'UNCERTAIN','ยังยืนยันผลรดน้ำไม่ได้ ห้ามรดน้ำซ้ำ');
        }
    }catch{
        if(valid()){
            c.blocked=job.dispatched;
            c.reason=job.dispatched?'POSTWRITE_EXCEPTION':'PREWRITE_EXCEPTION';
            phase(c,job.dispatched?'UNCERTAIN':'PRECHECK_FAILED',
                job.dispatched?'ยังยืนยันผลไม่ได้ ห้ามรดน้ำซ้ำ':'ยังไม่ได้ส่งคำสั่งรดน้ำ');
        }
    }finally{
        if(c.job===job)c.job=null;
        c.schedule();
    }
}

export function initializeFarmWatering(farm,game,ui,selection,binding,planting){
    if(controller?.running)return {success:true,code:'WATERING_ALREADY_RUNNING'};
    if(!farm?.root?.isConnected || typeof farm.sync!=='function' ||
        typeof binding?.refresh!=='function' ||
        !selection?.getFarmSelectionStatus().running ||
        !planting?.getFarmPlantingStatus().running ||
        document.getElementById(BUTTON) || document.getElementById(NOTICE) ||
        document.getElementById('sh-watering-style'))
        return {success:false,code:'WATERING_PRECONDITION_FAILED'};
    const c={running:true,farm,game,ui,selection,binding,planting,
        ctx:null,job:null,button:null,notice:null,queued:false,
        phase:'IDLE',message:'',requests:0,confirmed:0,prewriteVerified:0,
        reason:null,rpcCode:null,lastPlot:null,blocked:false};
    controller=c;
    c.schedule=()=>{
        if(!c.running||c.queued)return;
        c.queued=true;
        queueMicrotask(()=>{c.queued=false;if(c.running)sync(c);});
    };
    try{
        c.style=document.createElement('style');
        c.style.id='sh-watering-style';
        c.style.textContent=`
#sh-object-panel #sh-confirm-water {
 display:block;width:100%;margin-top:10px;min-height:44px;
 background:#337985;color:#fff;border:1px solid #245861;
 border-radius:9px;font-size:14px;font-weight:700;
}
#sh-object-panel #sh-confirm-water:disabled {opacity:.6;cursor:not-allowed;}
#sh-watering-notice {
 position:absolute;z-index:41;top:20%;left:50%;
 transform:translateX(-50%);max-width:65%;padding:9px 15px;
 border-radius:10px;background:#285b63;color:white;
 font-size:13px;text-align:center;pointer-events:none;
 box-shadow:0 3px 10px #0003;
}`;
        document.head.append(c.style);
        c.observer=new MutationObserver(c.schedule);
        c.observer.observe(farm.root,{childList:true,subtree:true});
        c.offSelection=selection.subscribeFarmSelection(selected=>{
            const j=c.job;
            if(j && !j.dispatched && current(c)===j.ctx){
                const state=selection.getFarmSelectionStatus();
                // On scene replacement the selection module is temporarily inactive.
                if(state.active && (!selected || selected.kind!=='plot' ||
                    selected.plotNumber!==j.row.plotNumber ||
                    ['x','z','width','depth'].some(k=>selected[k]!==j.row[k])))
                    j.cancelled=true;
            }
            c.schedule();
        });
        c.offState=game.subscribe(c.schedule);
        c.offAuth=ui.subscribePlayerRuntime(()=>{
            const ctx=current(c);if(c.ctx!==ctx)reset(c,ctx);c.schedule();
        });
        c.schedule();
        return {success:true,code:'WATERING_READY'};
    }catch{
        destroyFarmWatering();
        return {success:false,code:'WATERING_START_FAILED'};
    }
}

export function getFarmWateringStatus(){
    const c=controller, owned=!!c&&!!current(c)&&c.ctx===current(c);
    return {
        running:!!c?.running,profile:c?.running?WATERING_PROFILE:null,
        phase:owned?c.phase:'IDLE',
        pending:!!(owned&&c.job?.ctx===c.ctx),
        blocked:!!(owned&&c.blocked),
        requests:owned?c.requests:0,confirmed:owned?c.confirmed:0,
        prewriteVerified:owned?c.prewriteVerified:0,
        lastPlot:owned?c.lastPlot:null,reason:owned?c.reason:null,
        rpcCode:owned?c.rpcCode:null,
        buttonVisible:!!(owned&&c.button?.isConnected)
    };
}

export function destroyFarmWatering(){
    const c=controller;if(!c)return;
    c.running=false;c.observer?.disconnect();
    c.offSelection?.();c.offState?.();c.offAuth?.();
    reset(c,null);c.style?.remove();controller=null;
}