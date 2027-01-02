/** Siam Harvest 3D — 11H-04.07-E-R7 (Harvest storage guard) */
import {getSupabaseClient} from '../services/supabase-client.js';

export const HARVEST_STORAGE_VERSION="11H-04.07-E-R7";
let a=null;
const P='sh-confirm-plant',W='sh-confirm-water';
const H='sh-instant-coins',N='sh-instant-status';
const loc=['x','z','width','depth'];
const now=()=>performance.now();
const empty=r=>r?.status==='empty'&&!r.cropId&&!r.cropCode;
const waterable=r=>r?.status==='growing'&&!!r.cropCode&&
    r.isWatered===false&&r.remainingSeconds>0;
const harvestable=r=>r?.status==='ready'&&!!r.cropId&&!!r.cropCode;
const current=s=>s.running&&s.ui.getPlayerRuntimeContext()&&
    s.ui.isPlayerRuntimeCurrent(s.ui.getPlayerRuntimeContext())
    ?s.ui.getPlayerRuntimeContext():null;
const owned=(s,ctx,epoch)=>current(s)===ctx&&s.ctx===ctx&&s.epoch===epoch;
const stat=()=>({accepted:0,requests:0,confirmed:0,last:null});

const natural=n=>Number.isSafeInteger(n)&&n>=0;
const storageName=t=>t==='silo'?'ยุ้งฉาง':'โกดัง';

// ======================================
// HARVEST STORAGE MASTER
// ======================================

async function loadHarvestCatalog(s){
    if(!s.ctx||s.harvestCatalog||s.harvestLoading)return;

    const ctx=s.ctx,epoch=s.epoch;

    s.harvestLoading=true;
    s.harvestError='';
    s.schedule();

    try{
        const client=await getSupabaseClient();

        if(!owned(s,ctx,epoch))return;

        const [crops,items]=await Promise.all([
            client.from('crop_master').select(
                'id,crop_code,harvest_item_id,harvest_quantity'
            ),
            client.from('item_master').select(
                'id,storage_type'
            )
        ]);

        if(!owned(s,ctx,epoch))return;

        if(
            crops.error||
            items.error||
            !Array.isArray(crops.data)||
            !Array.isArray(items.data)
        ){
            throw Error('HARVEST_MASTER_READ_FAILED');
        }

        const itemMap=new Map(
            items.data.map(r=>[r.id,r.storage_type])
        );

        const result=new Map();

        for(const r of crops.data){

            const type=itemMap.get(r.harvest_item_id);

            const quantity=Number(r.harvest_quantity);

            if(
                typeof r.id==='string'&&
                typeof r.crop_code==='string'&&
                ['silo','barn'].includes(type)&&
                natural(quantity)&&quantity>0
            ){
                result.set(r.id,{
                    code:r.crop_code,
                    type,
                    quantity
                });
            }

        }

        if(!result.size)
            throw Error('HARVEST_MASTER_EMPTY');

        s.harvestCatalog=result;

    }catch(e){

        if(owned(s,ctx,epoch)){

            s.harvestError=
                'ตรวจสอบข้อมูลผลผลิตไม่สำเร็จ กรุณาเลือกเคียวใหม่';

        }

    }finally{

        if(owned(s,ctx,epoch)){
            s.harvestLoading=false;
            s.schedule();
        }

    }

}

function harvestReward(s,row){

    const reward=s.harvestCatalog?.get(row.cropId);

    return reward?.code===row.cropCode?reward:null;

}

// ======================================
// STORAGE VALIDATION
// ======================================

export function evaluateHarvestStorage(
    snapshot,reward,reserved=0
){

    const slot=snapshot?.storage?.[reward?.type];

    if(
        !reward||
        !['silo','barn'].includes(reward.type)||
        !natural(reward.quantity)||
        reward.quantity===0||
        !natural(reserved)||
        !natural(slot?.used)||
        !natural(slot?.capacity)||
        !natural(slot?.available)||
        slot.available!==Math.max(
            0,slot.capacity-slot.used
        )
    ){
        return {
            allowed:false,
            reason:'STORAGE_DATA_UNAVAILABLE'
        };
    }

    const available=Math.max(
        0,slot.available-reserved
    );

    return {
        allowed:available>=reward.quantity,

        reason:available>=reward.quantity
            ?'AVAILABLE'
            :'STORAGE_FULL',

        type:reward.type,
        quantity:reward.quantity,
        available,
        reserved,
        used:slot.used,
        capacity:slot.capacity
    };

}

function reservedStorage(s,type){

    return s.queue.reduce(

        (n,j)=>n+(

            j.kind==='harvest'&&

            j.reward?.type===type

                ?j.reward.quantity

                :0

        ),0

    );

}

// ======================================
// STORAGE POPUP MESSAGE
// ======================================

function closeStoragePopup(s){

    const n=s.storagePopup;

    s.storagePopup=null;

    if(n){

        try{
            n.close?.();
        }catch{}

        n.remove();

    }

}

function showStoragePopup(s,q){

    if(!s.ctx||!owned(s,s.ctx,s.epoch))return;

    s.storageDenied++;

    s.lastStorageDenial={...q};

    stopStroke(s);

    if(s.mode==='harvest')
        s.mode='hand';

    if(s.storagePopup?.isConnected){

        s.schedule();
        return;

    }

    const n=document.createElement('dialog');

    n.id='sh-harvest-storage-popup';

    n.setAttribute(
        'aria-labelledby',
        'sh-harvest-storage-title'
    );

    const title=document.createElement('h2');

    title.id='sh-harvest-storage-title';

    const copy=document.createElement('p');

    const storage=q.reason==='STORAGE_FULL';

    title.textContent=storage

        ?(
            q.available===0&&q.reserved===0

                ?storageName(q.type)+'เต็ม'

                :'พื้นที่'+storageName(q.type)+
                    'ไม่เพียงพอ'
        )

        :'ยังตรวจสอบพื้นที่จัดเก็บไม่ได้';

    copy.textContent=storage

        ?'ต้องใช้ '+q.quantity+
            ' หน่วย เหลือ '+q.available+
            ' หน่วย'+

            (q.reserved
                ?' (รวมรายการที่รอเก็บเกี่ยวแล้ว)'
                :'')+

            ' กรุณาขายผลผลิตบางส่วนที่ตลาดก่อนเก็บเกี่ยวเพิ่มเติม'

        :'กรุณาอัปเดตข้อมูล หรือเลือกเคียวใหม่แล้วลองอีกครั้ง';

    const buttons=document.createElement('div');

    const ok=document.createElement('button');

    ok.type='button';

    ok.textContent='ตกลง';

    ok.addEventListener('click',e=>{

        if(e.isTrusted)
            closeStoragePopup(s);

    });

    buttons.append(ok);

    if(storage){

        const market=document.createElement('button');

        market.type='button';

        market.textContent='ไปตลาด';

        market.addEventListener('click',e=>{

            if(
                !e.isTrusted||
                s.storagePopup!==n||
                !current(s)
            ){
                return;
            }

            closeStoragePopup(s);

            s.farm.root.dispatchEvent(

                new CustomEvent(

                    'sh:menu-action',

                    {detail:{action:'market'}}

                )

            );

        });

        buttons.append(market);

    }

    n.addEventListener('cancel',e=>{

        e.preventDefault();

        closeStoragePopup(s);

    });

    n.append(title);
    n.append(copy);
    n.append(buttons);

    s.storagePopup=n;

    s.farm.root.append(n);

    try{

        n.showModal();

    }catch{

        n.setAttribute('open','');

    }

    ok.focus?.();

    s.schedule();

}

// ======================================
// INSTANT FARM PROJECTION
// ======================================

function projected(s){

    const b=s.base;

    if(!b||b.userId!==current(s)?.userId)
        return null;

    let coins=b.wallet.coins;

    const rows=b.plots.map(r=>({...r}));

    for(const j of s.queue){

        const r=rows.find(x=>x.id===j.id);

        if(!r)continue;

        if(j.kind==='plant'){

            Object.assign(r,{
                status:'growing',
                cropCode:j.crop.code,
                cropName:j.crop.name,
                growthPercent:0,
                isWatered:false,
                remainingSeconds:j.crop.seconds
            });

            coins-=j.crop.price;

        }else if(j.kind==='water'){

            r.isWatered=true;

        }else{

            Object.assign(r,{
                status:'empty',
                cropId:null,
                cropCode:null,
                cropName:null,
                modelKey:null,
                plantedAt:null,
                readyAt:null,
                wateredAt:null,
                isWatered:false,
                remainingSeconds:0,
                growthPercent:0
            });

        }

    }

    return {
        ...b,
        plots:rows,
        wallet:{
            ...b.wallet,
            coins:Math.max(0,coins)
        }
    };

}

function clearHud(s){

    if(s.coin)delete s.coin.dataset.instantPending;

    s.coin=null;

    s.hud?.remove();

    s.hud=null;

}

function dropVisual(e){

    if(e.group){

        const live=!!e.root.parent;

        e.group.parent?.remove(e.group);

        e.group.traverse(n=>{

            if(n.isInstancedMesh)n.dispose();

            if(live)n.geometry?.dispose();

        });

    }

    if(e.root.parent){

        for(const m of e.wet)
            m.node.material=m.old;

        for(const m of e.hidden)
            m.node.visible=m.old;

    }

}

function clearVisual(s){

    const changed=s.visual.size>0;

    for(const e of s.visual.values())
        dropVisual(e);

    s.visual.clear();

    if(changed&&!s.farm.view?.dead)
        s.farm.view?.draw();

}

function visualFlags(p,row){

    const replace=p.status!=='empty'&&(

        row.status==='empty'||

        p.cropCode!==row.cropCode||

        (
            p.status==='ready'&&
            row.status==='growing'
        )

    );

    const plant=row.status!=='empty'&&
        !!row.cropCode&&
        (p.status==='empty'||replace);

    const water=!!p.watered!==!!row.isWatered;

    return {
        replace,
        plant,
        water,

        key:[
            replace,
            plant,
            water,
            row.cropCode,
            row.isWatered
        ].join('|')
    };

}

function syncVisual(s){

    const v=s.farm.view;

    const snap=projected(s);

    if(!snap||!v||v.dead||!v.canvas?.isConnected){

        clearVisual(s);

        return;

    }

    let changed=false,missing=false;

    for(const [id,e] of s.visual){

        const row=snap.plots.find(
            r=>r.id===id
        );

        const p=e.plot.userData.placement;

        const f=row&&visualFlags(p,row);

        if(
            e.root!==v.objects||
            !f||
            e.key!==f.key||
            !(f.replace||f.plant||f.water)
        ){

            dropVisual(e);

            s.visual.delete(id);

            changed=true;

        }

    }

    for(const row of snap.plots){

        if(s.visual.has(row.id))continue;

        const plot=v.objects.children.find(g=>{

            const p=g.userData.placement;

            return p?.kind==='plot'&&
                p.plotNumber===row.plotNumber&&
                loc.every(k=>p[k]===row[k]);

        });

        const p=plot?.userData.placement;

        if(!plot||!p)continue;

        const {replace,plant,water,key}=
            visualFlags(p,row);

        if(!replace&&!plant&&!water)continue;

        const bed=plot.children.find(
            n=>n.name==='SH3D_CROP_VISUAL_V1'
        );

        if(!bed){

            missing=true;

            continue;

        }

        const e={
            root:v.objects,
            plot,
            view:v,
            key,
            group:null,
            wet:[],
            hidden:[]
        };

        s.visual.set(row.id,e);

        if(replace)bed.traverse(n=>{

            if(
                n.isMesh&&
                n.material!==v.m.wet&&
                n.material!==v.m.soil&&
                n.material!==v.m.earth
            ){

                e.hidden.push({
                    node:n,
                    old:n.visible
                });

                n.visible=false;

            }

        });

        if(plant){

            const T=v.T,g=new T.Group();

            g.name='SH3D_INSTANT_SEEDLINGS';

            e.group=g;

            const scale=Math.min(
                row.width,row.depth
            );

            const geo=new T.ConeGeometry(
                .045*scale,.23*scale,5
            );

            const mesh=new T.InstancedMesh(
                geo,v.m.crop,9
            );

            const o=new T.Object3D();

            for(let i=0;i<9;i++){

                o.position.set(

                    (i%3-1)*row.width*.24,

                    .23*scale,

                    (Math.floor(i/3)-1)*row.depth*.24

                );

                o.rotation.z=(i%2?.18:-.18);

                o.updateMatrix();

                mesh.setMatrixAt(i,o.matrix);

            }

            mesh.instanceMatrix.needsUpdate=true;

            mesh.castShadow=true;

            mesh.receiveShadow=true;

            g.add(mesh);

            plot.add(g);

        }

        if(water)bed.traverse(n=>{

            if(
                n.isMesh&&
                (
                    n.material===v.m.soil||
                    n.material===v.m.wet
                )
            ){

                e.wet.push({
                    node:n,
                    old:n.material
                });

                n.material=row.isWatered
                    ?v.m.wet
                    :v.m.soil;

            }

        });

        changed=true;

    }

    if(changed){

        v.renderer.shadowMap.needsUpdate=true;

        v.draw();

    }

    if(missing&&s.visualRetries<8){

        s.visualRetries++;

        if(!s.raf)s.raf=requestAnimationFrame(()=>{

            s.raf=0;

            if(s.running)syncVisual(s);

        });

    }

}

// ======================================
// ACCOUNT RUNTIME
// ======================================

function reset(s,ctx){

    s.epoch++;
    s.ctx=ctx;
    s.queue=[];
    s.base=null;
    s.baseAt=0;

    s.busy=false;
    s.flushing=false;
    s.dirty=false;
    s.blocked=false;

    s.blockAt=null;
    s.message='';

    s.count={
        plant:stat(),
        water:stat(),
        harvest:stat()
    };

    resetDrag(s);

    closeStoragePopup(s);

    s.harvestCatalog=null;
    s.harvestLoading=false;
    s.harvestError='';

    s.storageDenied=0;
    s.lastStorageDenial=null;

    s.flushes=0;
    s.directReads=0;

    clearTimeout(s.timer);

    s.timer=null;

    if(s.raf)cancelAnimationFrame(s.raf);

    s.raf=0;

    clearVisual(s);
    clearHud(s);

    for(const b of Object.values(s.buttons))
        b?.remove();

    s.buttons={
        plant:null,
        water:null
    };

    s.notice?.remove();

    s.notice=null;

}

function adopt(s){

    const ctx=current(s);

    if(s.ctx!==ctx)reset(s,ctx);

    const f=s.farm.snapshot;

    if(
        ctx&&
        !s.dirty&&
        !s.busy&&
        !s.flushing&&
        f?.userId===ctx.userId
    ){

        if(
            s.blocked&&
            f!==s.blockAt&&
            s.game.getSnapshot()===f
        ){

            s.blocked=false;

            s.message=
                'ตรวจสอบข้อมูลแล้ว กรุณาเลือกใหม่';

        }

        if(!s.blocked&&s.base!==f){

            s.base=f;

            const age=s.game.getStatus().cacheAgeMs;

            s.baseAt=now()-(

                Number.isFinite(age)

                    ?age

                    :30001

            );

        }

    }

}

function emit(s){

    for(const f of [...s.listeners]){

        try{
            f({event:'LOCAL_FARM_VIEW_UPDATED'});
        }catch{}

    }

    s.visualRetries=0;

    s.schedule();

}

function target(s,kind){

    const ctx=current(s),b=projected(s);

    const sel=
        s.selection?.getFarmSelectionStatus().selected;

    const panel=
        document.getElementById('sh-object-panel');

    if(
        !ctx||
        !b||
        !s.farm.valid(ctx)||
        s.farm.context!==ctx||
        !s.farm.view?.canvas?.isConnected||
        sel?.kind!=='plot'||
        !panel?.isConnected||
        panel.dataset.code!=='plot'
    )return null;

    const row=b.plots[sel.index];

    if(
        !row?.id||
        row.plotNumber!==sel.plotNumber||
        loc.some(k=>row[k]!==sel[k])
    )return null;

    if(kind==='water'){

        return waterable(row)
            ?{row,panel}
            :null;

    }

    const p=s.picker?.getFarmCropPickerStatus();

    const crop=p?.options.find(
        x=>x.code===p.selectedCode
    );

    if(
        !empty(row)||
        !p?.active||
        !p.ready||
        p.plotNumber!==row.plotNumber||
        crop?.eligibility!=='AVAILABLE'||
        !Number.isSafeInteger(crop.price)||
        crop.price<0||
        b.wallet.coins<crop.price
    )return null;

    return {row,crop,panel};

}

function sync(s){

    adopt(s);

    if(!s.ctx)return;

    if(
        s.harvestReady&&
        !s.harvestCatalog&&
        !s.harvestLoading&&
        !s.harvestError
    ){

        void loadHarvestCatalog(s);

    }

    syncVisual(s);

    syncTools(s);

    const snap=projected(s);

    const pending=
        s.dirty||s.queue.length>0||s.flushing;

    const coin=s.farm.root.querySelector(
        '.sh-coin-value'
    );

    if(snap&&pending&&coin?.parentNode){

        if(
            s.coin!==coin||
            !s.hud?.isConnected
        ){

            clearHud(s);

            s.coin=coin;

            const h=document.createElement('span');

            h.id=H;

            coin.parentNode.append(h);

            coin.dataset.instantPending='true';

            s.hud=h;

        }

        const msg='≈'+snap.wallet.coins;

        if(s.hud.textContent!==msg)
            s.hud.textContent=msg;

        s.hud.title='ยอดระหว่างซิงค์ข้อมูล';

    }else{

        clearHud(s);

    }

    const label=s.message||(

        pending

            ?'กำลังซิงค์ • คิว '+s.queue.length+' รายการ'

            :''

    );

    if(label){

        if(!s.notice?.isConnected){

            s.notice=document.createElement('div');

            s.notice.id=N;

            s.notice.setAttribute('role','status');

            s.farm.root.append(s.notice);

        }

        if(s.notice.textContent!==label)
            s.notice.textContent=label;

    }else{

        s.notice?.remove();

        s.notice=null;

    }

    for(const k of ['plant','water']){

        const t=target(s,k);

        const parent=k==='plant'

            ?document.querySelector(
                '#sh-crop-picker .sh-seed-summary'
            )

            :t?.panel;

        if(!t||!parent||!s[k+'Ready']){

            s.buttons[k]?.remove();

            s.buttons[k]=null;

            continue;

        }

        let b=s.buttons[k];

        if(b?.parentNode!==parent){

            b?.remove();

            b=document.createElement('button');

            b.id=k==='plant'?P:W;

            b.type='button';

            b.addEventListener('click',e=>{

                if(e.isTrusted)accept(s,k);

            });

            parent.append(b);

            s.buttons[k]=b;

        }

        const txt=k==='plant'

            ?'ปลูก '+t.crop.name+
                ' ('+t.crop.price+' Coins)'

            :'รดน้ำแปลง #'+t.row.plotNumber;

        if(b.textContent!==txt)b.textContent=txt;

        const disabled=
            s.blocked||s.queue.length>=12;

        if(b.disabled!==disabled)
            b.disabled=disabled;

    }

}

function accept(s,kind){

    adopt(s);

    const t=target(s,kind);

    if(t)enqueue(s,kind,t);

}

// ======================================
// ACTION QUEUE
// ======================================

function enqueue(s,kind,t){

    const t0=now();

    adopt(s);

    const b=projected(s);

    if(
        !s.ctx||
        !b||
        s.blocked||
        s.storagePopup?.isConnected||
        s.queue.length>=12||
        !s.farm.valid(s.ctx)||
        s.farm.context!==s.ctx||
        !s.farm.view?.canvas?.isConnected
    )return false;

    const row=b.plots.find(
        r=>r.id===t.row.id
    );

    if(!row||loc.some(k=>row[k]!==t.row[k]))
        return false;

    if(
        kind==='plant'&&(
            !empty(row)||
            !t.crop||
            s.picker.cropEligibility(
                t.crop,b.profile.level,b.wallet.coins
            )!=='AVAILABLE'
        )
    )return false;

    if(kind==='water'&&!waterable(row))
        return false;

    let reward=null;

    if(kind==='harvest'){

        if(!harvestable(row))return false;

        if(s.harvestLoading){

            s.schedule();

            return false;

        }

        reward=harvestReward(s,row);

        const q=evaluateHarvestStorage(

            b,
            reward,

            reservedStorage(s,reward?.type)

        );

        if(!q.allowed){

            showStoragePopup(s,q);

            return false;

        }

    }

    t={...t,row};

    const j={

        kind,

        id:t.row.id,

        plot:t.row.plotNumber,

        crop:kind==='plant'?{...t.crop}:null,

        code:t.row.cropCode,

        cropId:t.row.cropId,

        reward,

        plantedAt:t.row.plantedAt,

        grid:loc.map(k=>t.row[k]),

        requestId:crypto.randomUUID(),

        acceptedAt:t0

    };

    s.queue.push(j);

    s.count[kind].accepted++;

    s.dirty=true;

    s.message='';

    clearTimeout(s.timer);

    s.timer=null;

    emit(s);

    try{

        sync(s);

    }catch(error){

        s.queue.pop();

        s.count[kind].accepted--;

        s.message=
            'แสดงผลไม่สำเร็จ ยังไม่ได้ส่งคำสั่ง';

        s.dirty=s.dirty&&(

            s.queue.length>0||
            s.busy||
            s.flushing||
            s.directReads>0

        );

        emit(s);

        console.warn(
            'SH3D_INSTANT_VISUAL',
            error?.message
        );

        return false;

    }

    j.feedbackMs=now()-t0;

    s.count[kind].last={

        plot:j.plot,

        feedbackMs:j.feedbackMs

    };

    void pump(s);

    return true;

}

async function read(s,client,ctx,epoch){

    s.directReads++;

    const r=await client.rpc('get_game_state');

    if(!owned(s,ctx,epoch))
        throw Error('CONTEXT_CHANGED');

    if(r.error)
        throw Error('DIRECT_READ_FAILED');

    const normalized=s.game.normalizeState(
        r.data,ctx.userId
    );

    if(
        !normalized?.success||
        normalized.snapshot?.userId!==ctx.userId
    )throw Error('STATE_VALIDATION_FAILED');

    return normalized.snapshot;

}

function validate(j,b){

    const r=b.plots.find(x=>x.id===j.id);

    if(
        !r||
        r.plotNumber!==j.plot||
        loc.some((k,i)=>r[k]!==j.grid[i])||
        !Number.isSafeInteger(r.version)
    )throw Error('PLOT_CHANGED');

    if(j.kind==='plant'){

        if(
            !empty(r)||
            b.wallet.coins<j.crop.price||
            Number(b.profile.level)<j.crop.level
        )throw Error('PLANT_NOT_AVAILABLE');

    }else if(

        !(j.kind==='water'?waterable(r):harvestable(r))||

        !r.cropId||

        (j.cropId&&r.cropId!==j.cropId)||

        r.cropCode!==j.code||

        (j.plantedAt&&r.plantedAt!==j.plantedAt)||

        !Number.isFinite(Date.parse(r.plantedAt))||

        !Number.isFinite(Date.parse(r.readyAt))

    ){

        throw Error(

            j.kind==='water'

                ?'WATER_NOT_AVAILABLE'

                :'HARVEST_NOT_AVAILABLE'

        );

    }

    return r;

}

function effect(j,before,after,r){

    const x=after.plots.find(p=>p.id===j.id);

    if(!x||x.version<=r.version)return false;

    if(j.kind==='harvest')return empty(x);

    if(!['growing','ready'].includes(x.status))
        return false;

    if(j.kind==='plant'){

        return x.cropCode===j.crop.code&&
            !!x.cropId&&
            !!x.plantedAt&&
            !!x.readyAt&&

            after.wallet.coins===

                before.wallet.coins-j.crop.price;

    }

    return x.cropId===r.cropId&&

        x.cropCode===r.cropCode&&

        x.plantedAt===r.plantedAt&&

        x.isWatered===true&&

        !!x.wateredAt&&

        after.wallet.coins===before.wallet.coins;

}

function scheduleFlush(s){

    clearTimeout(s.timer);

    s.timer=setTimeout(()=>{

        s.timer=null;

        void flush(s);

    },1200);

}
async function pump(s){

    if(
        s.busy||
        s.flushing||
        s.blocked||
        !s.queue.length
    )return;

    const ctx=s.ctx,epoch=s.epoch;

    s.busy=true;

    try{

        const client=await getSupabaseClient();

        if(!owned(s,ctx,epoch))return;

        while(s.queue.length&&owned(s,ctx,epoch)){

            const j=s.queue[0],start=now();

            const session=await client.auth.getSession();

            if(!owned(s,ctx,epoch))return;

            if(
                session.error||
                session.data?.session?.user?.id!==ctx.userId
            )throw Error('SESSION_MISMATCH');

            if(now()-s.baseAt>15000){

                s.base=await read(
                    s,client,ctx,epoch
                );

                s.baseAt=now();

                emit(s);

            }

            const before=s.base,r=validate(j,before);

            // Recheck actual storage before dispatch.

            if(j.kind==='harvest'){

                const q=evaluateHarvestStorage(
                    before,j.reward
                );

                if(!q.allowed){

                    s.queue.shift();

                    showStoragePopup(s,q);

                    emit(s);

                    continue;

                }

            }

            const params=j.kind==='plant'

                ?{
                    p_plot_id:r.id,
                    p_crop_code:j.crop.code,
                    p_request_id:j.requestId
                }

                :{
                    p_plot_id:r.id,
                    p_expected_version:r.version
                };

            const st=s.count[j.kind];

            st.requests++;

            const t=now();

            let rpcError=null;

            try{

                const reply=await client.rpc(({

                    plant:'plant_crop',

                    water:'water_crop',

                    harvest:'harvest_crop'

                })[j.kind],params);

                rpcError=reply?.error;

            }catch{}

            const rpcMs=now()-t;

            if(!owned(s,ctx,epoch))return;

            const readStart=now();

            const after=await read(

                s,client,ctx,epoch

            );

            const verifyMs=now()-readStart;

            if(!owned(s,ctx,epoch))return;

            s.base=after;

            s.baseAt=now();

            if(!effect(j,before,after,r)){

                if(

                    j.kind==='harvest'&&

                    rpcError?.code==='P0001'

                ){

                    const q=evaluateHarvestStorage(

                        after,j.reward

                    );

                    const samePlot=after.plots.find(

                        x=>x.id===r.id

                    );

                    if(

                        q.reason==='STORAGE_FULL'&&

                        samePlot?.version===r.version&&

                        samePlot.cropId===r.cropId&&

                        harvestable(samePlot)

                    ){

                        s.queue.shift();

                        showStoragePopup(s,q);

                        emit(s);

                        continue;

                    }

                }

                throw Error('SERVER_EFFECT_UNVERIFIED');

            }

            if(j.kind==='plant'){

                const planted=after.plots.find(
                    x=>x.id===j.id
                );

                for(const q of s.queue.slice(1)){

                    if(q.kind==='water'&&q.id===j.id){

                        q.plantedAt=planted.plantedAt;

                        q.cropId=planted.cropId;

                    }

                }

            }

            s.queue.shift();

            st.confirmed++;

            st.last={

                plot:j.plot,

                feedbackMs:j.feedbackMs,

                rpcMs,

                verifyMs,

                queueWaitMs:start-j.acceptedAt,

                totalMs:now()-j.acceptedAt

            };

            emit(s);

        }

    }catch(e){

        if(owned(s,ctx,epoch)){

            s.queue=[];

            s.blocked=true;

            s.message=
                'หยุดคิวเพื่อตรวจสอบข้อมูล ห้ามกดซ้ำ';

            console.warn(

                'SH3D_INSTANT_ACTION',

                e?.message

            );

            emit(s);

        }

    }finally{

        if(owned(s,ctx,epoch)){

            s.busy=false;

            if(s.queue.length&&!s.blocked){

                void pump(s);

            }else{

                scheduleFlush(s);

            }

        }

    }

}

// ======================================
// BACKGROUND SYNCHRONIZATION
// ======================================

async function flush(s){

    if(
        s.busy||
        s.flushing||
        s.queue.length||
        !s.dirty||
        !s.ctx
    )return;

    if(s.stroke){

        scheduleFlush(s);

        return;

    }

    const ctx=s.ctx,epoch=s.epoch;

    s.flushing=true;

    s.flushes++;

    try{

        const expected=s.base;

        let r=await s.binding.refresh({
            force:true
        });

        if(!owned(s,ctx,epoch))return;

        let b=s.game.getSnapshot();

        const fresh=()=>r?.success&&
            b?.userId===ctx.userId&&

            (!expected||(

                b.unixTimestampMs>=

                    expected.unixTimestampMs&&

                expected.plots.every(x=>

                    b.plots.some(y=>

                        y.id===x.id&&

                        y.version>=x.version

                    )

                )

            ));

        if(r?.success&&!fresh()){

            s.flushes++;

            r=await s.binding.refresh({
                force:true
            });

            if(!owned(s,ctx,epoch))return;

            b=s.game.getSnapshot();

        }

        if(!fresh())
            throw Error('BACKGROUND_SYNC_FAILED');

        s.base=b;

        s.baseAt=now();

        s.farm.sync();

        if(s.farm.world?.isConnected){

            const n=document.createComment(

                'SH3D_INSTANT_SYNC'

            );

            s.farm.world.append(n);

            n.remove();

        }

        s.dirty=s.queue.length>0;

        if(s.blocked){

            s.blocked=false;

            s.message=
                'ตรวจสอบข้อมูลแล้ว กรุณาเลือกใหม่';

        }

    }catch(e){

        if(owned(s,ctx,epoch)){

            s.queue=[];

            s.dirty=false;

            s.base=null;

            s.blocked=true;

            s.blockAt=s.farm.snapshot;

            s.message=
                'ซิงค์ไม่สำเร็จ กรุณากดอัปเดตข้อมูลก่อนเล่นต่อ';

            console.warn(

                'SH3D_INSTANT_SYNC',

                e?.message

            );

        }

    }finally{

        if(owned(s,ctx,epoch)){

            s.flushing=false;

            emit(s);

            if(s.queue.length&&!s.blocked)

                void pump(s);

        }

    }

}

// ======================================
// INITIALIZE INSTANT FARM
// ======================================

export function createInstantFarmProjection(
    farm,game,ui,binding
){

    if(a?.running)
        throw Error('INSTANT_ALREADY_RUNNING');

    if(

        typeof game.normalizeState!=='function'||

        typeof binding.refresh!=='function'

    ){

        throw Error('INSTANT_CONTRACT_MISSING');

    }

    const s={

        running:true,

        farm,

        game,

        ui,

        binding,

        ctx:null,

        epoch:0,

        base:null,

        baseAt:0,

        queue:[],

        busy:false,

        flushing:false,

        dirty:false,

        blocked:false,

        blockAt:null,

        message:'',

        count:{

            plant:stat(),

            water:stat(),

            harvest:stat()

        },

        flushes:0,

        directReads:0,

        listeners:new Set(),

        visual:new Map(),

        visualRetries:0,

        raf:0,

        coin:null,

        hud:null,

        notice:null,

        timer:null,

        buttons:{

            plant:null,

            water:null

        },

        queued:false

    };

    a=s;

    s.schedule=()=>{

        if(!s.running||s.queued)return;

        s.queued=true;

        queueMicrotask(()=>{

            s.queued=false;

            if(s.running&&s.selection&&s.picker){

                try{

                    sync(s);

                }catch(e){

                    console.warn(

                        'SH3D_INSTANT_RENDER',

                        e?.message

                    );

                }

            }

        });

    };

    const farmView={

        get root(){

            return farm.root;

        },

        get world(){

            return farm.world;

        },

        get view(){

            return farm.view;

        },

        get context(){

            return farm.context;

        },

        get snapshot(){

            adopt(s);

            return projected(s);

        },

        valid:ctx=>farm.valid(ctx)

    };

    const gameView={

        getStatus:()=>game.getStatus(),

        subscribe:f=>{

            s.listeners.add(f);

            return ()=>s.listeners.delete(f);

        }

    };

    s.farmView=farmView;

    s.gameView=gameView;

    s.offState=game.subscribe(()=>{

        adopt(s);

        emit(s);

    });

    s.offAuth=ui.subscribePlayerRuntime(()=>{

        adopt(s);

        emit(s);

    });

    s.observer=new MutationObserver(s.schedule);

    s.observer.observe(farm.root,{

        childList:true,

        subtree:true

    });

    s.style=document.createElement('style');

    s.style.id='sh-instant-style';

    s.style.textContent=`

#sh-crop-picker #sh-confirm-plant,
#sh-object-panel #sh-confirm-water{
    display:block;
    width:100%;
    min-height:44px;
    margin-top:8px;
    border:1px solid #365529;
    border-radius:9px;
    background:#476c32;
    color:white;
    font-weight:700
}

#sh-object-panel #sh-confirm-water{
    background:#337985;
    border-color:#245861
}

#sh-confirm-plant:disabled,
#sh-confirm-water:disabled{
    opacity:.6
}

.sh-coin-value[data-instant-pending="true"]{
    display:none!important
}

#sh-instant-coins{
    color:#ffe5a0;
    font-weight:700
}

#sh-instant-status{
    position:absolute;
    top:12%;
    left:50%;
    transform:translateX(-50%);
    z-index:50;
    background:#344a28;
    color:white;
    border-radius:9px;
    padding:6px 12px;
    font-size:12px;
    pointer-events:none
}

`;

    s.style.textContent+=`

#sh-harvest-storage-popup{
    position:fixed;
    inset:0;
    margin:auto;
    z-index:2000;
    width:min(340px,calc(100vw - 32px));
    max-height:85%;
    overflow:auto;
    box-sizing:border-box;
    border:2px solid #b7985b;
    border-radius:16px;
    padding:18px;
    background:#f7ecd1;
    color:#4b3823;
    box-shadow:0 5px 0 #66482c;
    font:inherit
}

#sh-harvest-storage-popup::backdrop{
    background:#16241488
}

#sh-harvest-storage-popup h2{
    font-size:20px;
    margin:0 0 10px
}

#sh-harvest-storage-popup p{
    line-height:1.6;
    font-size:15px;
    margin:8px 0 16px
}

#sh-harvest-storage-popup div{
    display:flex;
    gap:8px
}

#sh-harvest-storage-popup button{
    flex:1;
    min-height:44px;
    border:1px solid #9d7746;
    border-radius:8px;
    background:#fff8e7;
    color:#4b3823;
    font:inherit;
    font-weight:700
}

#sh-harvest-storage-popup button+button{
    background:#567843;
    border-color:#405e32;
    color:#fff
}

`;

    document.head.append(s.style);

    adopt(s);

    return {

        farm:farmView,

        game:gameView

    };

}

// ======================================
// FARM MODULE INITIALIZATION
// ======================================

export function initializeFarmPlanting(
    farm,game,ui,selection,picker,binding
){

    if(

        !a?.running||

        farm!==a.farmView||

        game!==a.gameView||

        ui!==a.ui||

        binding!==a.binding

    ){

        return {

            success:false,

            code:'INSTANT_INIT_FAILED'

        };

    }

    a.selection=selection;

    a.picker=picker;

    a.plantReady=true;

    a.offSelection=

        selection.subscribeFarmSelection(a.schedule);

    a.schedule();

    return {

        success:true,

        code:'PLANTING_READY'

    };

}

export function initializeFarmWatering(
    farm,game,ui,selection,binding,planting
){

    if(

        !a?.plantReady||

        farm!==a.farmView||

        game!==a.gameView||

        ui!==a.ui||

        binding!==a.binding||

        selection!==a.selection

    ){

        return {

            success:false,

            code:'INSTANT_WATER_INIT_FAILED'

        };

    }

    a.waterReady=true;

    startDrag(a);

    a.harvestReady=true;

    a.schedule();

    return {

        success:true,

        code:'WATERING_READY'

    };

}

// ======================================
// ACTION STATUS
// ======================================

function status(kind){

    const active=!!a?.running&&!!a[kind+'Ready'];

    const c=a?.ctx&&current(a)===a.ctx

        ?a.count[kind]

        :stat();

    return {

        running:active,

        ...c,

        pending:!!a?.queue.some(
            j=>j.kind===kind
        ),

        phase:a?.blocked

            ?'UNCERTAIN'

            :a?.queue.some(j=>j.kind===kind)

                ?'PENDING'

                :c.confirmed

                    ?'CONFIRMED'

                    :'IDLE',

        blocked:!!a?.blocked

    };

}

export const getFarmPlantingStatus=
    ()=>status('plant');

export const getFarmWateringStatus=
    ()=>status('water');

export function getInstantActionStatus(){

    return {

        running:!!a?.running,

        queued:a?.queue.length??0,

        busy:!!a?.busy,

        syncing:!!a?.flushing,

        blocked:!!a?.blocked,

        dirty:!!a?.dirty,

        projectedCoins:
            a&&projected(a)?.wallet.coins,

        visuals:a?.visual.size??0,

        directReads:a?.directReads??0,

        backgroundSyncs:a?.flushes??0,

        plant:status('plant'),

        water:status('water'),

        harvest:status('harvest'),

        drag:getFarmDragStatus()

    };

}

export function getFarmHarvestStorageStatus(){

    const s=a;

    return {

        version:HARVEST_STORAGE_VERSION,

        running:!!s?.running,

        catalogReady:!!s?.harvestCatalog,

        loading:!!s?.harvestLoading,

        error:s?.harvestError??'',

        denied:s?.storageDenied??0,

        popupOpen:!!s?.storagePopup?.isConnected,

        lastDenial:s?.lastStorageDenial??null,

        reserved:{

            silo:s

                ?reservedStorage(s,'silo')

                :0,

            barn:s

                ?reservedStorage(s,'barn')

                :0

        }

    };

}

export function destroyFarmPlanting(){

    if(!a)return;

    const s=a;

    s.running=false;

    s.dragEvents?.abort();

    s.observer?.disconnect();

    s.offState?.();

    s.offAuth?.();

    s.offSelection?.();

    reset(s,null);

    s.listeners.clear();

    s.style?.remove();

    a=null;

}

export const destroyFarmWatering=
    destroyFarmPlanting;

// ======================================
// CONTEXTUAL FARM TOOLBELT
// ======================================

const TOOLS={

    hand:'มือ',

    plant:'เมล็ด',

    water:'บัวรดน้ำ',

    harvest:'เคียว'

};

const create=(tag,txt)=>{

    const n=document.createElement(tag);

    if(txt!==undefined)

        n.textContent=txt;

    return n;

};

function stopStroke(s){

    const d=s.stroke;

    s.stroke=null;

    if(d?.canvas?.hasPointerCapture?.(d.id)){

        try{

            d.canvas.releasePointerCapture(d.id);

        }catch{}

    }

}

function resetDrag(s){

    stopStroke(s);

    s.mode='hand';

    s.catalog=null;

    s.catalogPending=false;

    s.seed='';

    s.toolError='';

    s.readyReadAt=0;

    s.tools?.remove();

    s.tools=null;

    s.toolNodes=null;

    s.strokeCount=0;

    s.dragPlots=0;

}

async function loadCatalog(s){

    if(s.catalog||s.catalogPending||!s.ctx)
        return;

    const ctx=s.ctx,epoch=s.epoch;

    s.catalogPending=true;

    s.toolError='';

    s.schedule();

    try{

        const client=await getSupabaseClient();

        if(!owned(s,ctx,epoch))return;

        const r=await client

            .from('crop_master')

            .select(

                'crop_code,name_th,seed_price,grow_time_seconds,'+

                'harvest_quantity,exp_reward,unlock_level,is_active'

            )

            .eq('is_active',true)

            .order('unlock_level')

            .order('crop_code');

        if(!owned(s,ctx,epoch))return;

        if(r.error)
            throw Error('CATALOG_UNAVAILABLE');

        s.catalog=s.picker.normalizeCropCatalog(
            r.data
        );

    }catch(e){

        if(owned(s,ctx,epoch)){

            s.toolError=
                'โหลดเมล็ดไม่ได้ เลือกเครื่องมือเมล็ดอีกครั้ง';

        }

    }finally{

        if(owned(s,ctx,epoch)){

            s.catalogPending=false;

            s.schedule();

        }

    }

}

async function refreshHarvest(s,force=false){

    if(

        s.mode!=='harvest'||

        !s.ctx||

        s.busy||

        s.flushing||

        s.queue.length||

        s.blocked||

        !projected(s)

    )return;

    if(!force){

        if(now()-s.readyReadAt<5000)return;

        const elapsed=now()-s.baseAt;

        const estimated=s.base.unixTimestampMs+elapsed;

        if(!s.base.plots.some(r=>

            r.status==='growing'&&

            Number.isFinite(Date.parse(r.readyAt))&&

            Date.parse(r.readyAt)<=estimated

        ))return;

    }

    const ctx=s.ctx,epoch=s.epoch;

    s.busy=true;

    s.readyReadAt=now();

    try{

        const client=await getSupabaseClient();

        if(!owned(s,ctx,epoch))return;

        const session=await client.auth.getSession();

        if(!owned(s,ctx,epoch))return;

        if(

            session.error||

            session.data?.session?.user?.id!==ctx.userId

        )throw Error('SESSION_MISMATCH');

        const b=await read(s,client,ctx,epoch);

        if(!owned(s,ctx,epoch))return;

        s.base=b;

        s.baseAt=now();

        s.dirty=true;

        s.toolError='';

        emit(s);

    }catch(e){

        if(owned(s,ctx,epoch)){

            s.toolError=
                'ตรวจสอบเวลาพืชไม่สำเร็จ ลองเลือกเคียวอีกครั้ง';

        }

    }finally{

        if(owned(s,ctx,epoch)){

            s.busy=false;

            if(s.queue.length){

                void pump(s);

            }else if(s.dirty){

                scheduleFlush(s);

            }

            s.schedule();

        }

    }

}

function setMode(s,mode){

    if(!current(s)||!(mode in TOOLS))return;

    const selected=
        s.selection.getFarmSelectionStatus().selected;

    if(

        s.plotSeedEnabled&&

        s.mode==='hand'&&

        mode!=='hand'&&

        selected?.kind!=='plot'

    )return;

    stopStroke(s);

    s.mode=mode;

    s.toolError='';

    if(

        mode!=='hand'||(

            s.plotSeedEnabled&&

            mode==='hand'&&

            selected?.kind==='plot'

        )

    ){

        s.selection.clearFarmSelection();

    }

    if(mode==='plant')

        void loadCatalog(s);

    if(mode==='harvest'){

        void loadHarvestCatalog(s);

        void refreshHarvest(s,true);

    }

    s.schedule();

}

function syncTools(s){

    const b=projected(s),v=s.farm.view;

    if(

        !s.dragEvents||

        !b||

        !v||

        v.dead||

        !v.canvas?.isConnected||

        !s.farm.valid(s.ctx)||

        s.farm.context!==s.ctx

    ){

        stopStroke(s);

        s.tools?.remove();

        s.tools=null;

        s.toolNodes=null;

        return;

    }

    if(s.stroke&&s.stroke.canvas!==v.canvas)

        stopStroke(s);

    if(

        s.plotSeedEnabled&&

        s.mode==='hand'&&

        s.selection.getFarmSelectionStatus().selected?.kind!=='plot'

    ){

        s.tools?.remove();

        s.tools=null;

        s.toolNodes=null;

        return;

    }

    if(!s.tools?.isConnected){

        const box=create('section');

        box.id='sh-farm-toolbelt';

        box.setAttribute(
            'aria-label','เครื่องมือฟาร์ม'
        );

        const row=create('div');

        row.className='sh-tool-row';

        const buttons={};

        for(const [mode,label] of Object.entries(TOOLS)){

            const button=create('button',label);

            button.type='button';

            button.dataset.tool=mode;

            button.addEventListener('click',e=>{

                if(e.isTrusted)setMode(s,mode);

            });

            buttons[mode]=button;

            row.append(button);

        }

        const seed=create('select');

        seed.id='sh-drag-seed';

        seed.setAttribute(
            'aria-label','เลือกเมล็ดพันธุ์'
        );

        seed.addEventListener('change',e=>{

            if(!e.isTrusted)return;

            stopStroke(s);

            s.seed=seed.value;

            s.schedule();

        });

        const hint=create('small');

        hint.setAttribute('role','status');

        box.append(row);

        box.append(seed);

        box.append(hint);

        s.farm.root.append(box);

        s.tools=box;

        s.toolNodes={

            buttons,

            seed,

            hint,

            key:''

        };

    }

    const {buttons,seed,hint}=s.toolNodes;

    for(const [mode,button] of Object.entries(buttons)){

        if(

            button.getAttribute?.('aria-pressed')!==

                String(s.mode===mode)

        ){

            button.setAttribute(

                'aria-pressed',

                String(s.mode===mode)

            );

        }

    }

    seed.hidden=s.mode!=='plant';

    const rows=s.catalog??[];

    const key=JSON.stringify([

        rows.map(r=>r.code),

        b.profile.level,

        b.wallet.coins,

        s.catalogPending

    ]);

    if(key!==s.toolNodes.key){

        s.toolNodes.key=key;

        seed.replaceChildren();

        const first=create(

            'option',

            s.catalogPending

                ?'กำลังโหลดเมล็ด…'

                :'เลือกเมล็ดพันธุ์'

        );

        first.value='';

        seed.append(first);

        for(const r of rows){

            const ok=s.picker.cropEligibility(

                r,b.profile.level,b.wallet.coins

            )==='AVAILABLE';

            const option=create(

                'option',

                r.name+' • '+r.price+' Coins'+

                (ok?'':' (ยังใช้ไม่ได้)')

            );

            option.value=r.code;

            option.disabled=!ok;

            seed.append(option);

        }

        seed.value=s.seed;

    }

    seed.disabled=

        s.catalogPending||!rows.length||s.blocked;

    const label=s.toolError||(

        s.blocked

            ?'ตรวจสอบข้อมูลก่อนเล่นต่อ'

            :s.mode==='hand'

                ?'หมุน / ซูมฟาร์ม'

                :s.mode==='plant'

                    ?(

                        s.seed

                            ?(

                                s.picker.cropEligibility(

                                    rows.find(r=>r.code===s.seed),

                                    b.profile.level,

                                    b.wallet.coins

                                )==='AVAILABLE'

                                    ?'ลากผ่านแปลงว่าง'

                                    :'Coins ไม่พอหรือยังไม่ปลดล็อก'

                            )

                            :'เลือกเมล็ดก่อนลาก'

                    )

                    :s.mode==='water'

                        ?'ลากผ่านพืชที่ยังไม่ได้รดน้ำ'

                        :s.harvestLoading

                            ?'กำลังตรวจสอบพื้นที่จัดเก็บ'

                            :s.harvestError||

                                'ลากผ่านพืชที่พร้อมเก็บเกี่ยว'

    );

    if(hint.textContent!==label)
        hint.textContent=label;

}
// ======================================
// FARM TOUCH AND DRAG
// ======================================

function hitPlot(s,x,y){

    const v=s.farm.view;

    const rect=v.canvas.getBoundingClientRect();

    if(

        !Number.isFinite(x)||

        !Number.isFinite(y)||

        rect.width<=0||

        rect.height<=0||

        x<rect.left||

        x>=rect.right||

        y<rect.top||

        y>=rect.bottom

    )return null;

    if(document.elementFromPoint(x,y)!==v.canvas)

        return null;

    const T=v.T;

    const ray=new T.Raycaster();

    v.camera.updateMatrixWorld(true);

    ray.setFromCamera(

        new T.Vector2(

            (x-rect.left)/rect.width*2-1,

            -(y-rect.top)/rect.height*2+1

        ),

        v.camera

    );

    const point=ray.ray.intersectPlane(

        new T.Plane(

            new T.Vector3(0,1,0),

            -.12

        ),

        new T.Vector3()

    );

    if(!point)return null;

    const candidates=projected(s)?.plots.filter(r=>

        point.x>=r.x-.65&&

        point.x<=r.x+r.width+.65&&

        point.z>=r.z-.65&&

        point.z<=r.z+r.depth+.65

    );

    if(!candidates?.length)return null;

    if(candidates.every(r=>s.stroke?.seen.has(r.id)))

        return null;

    const hit=s.selection.hitTestFarmAt(x,y);

    const sel=hit.success&&hit.selected;

    if(sel?.kind!=='plot')return null;

    return candidates.find(r=>

        r.plotNumber===sel.plotNumber&&

        loc.every(k=>r[k]===sel[k])

    )??null;

}

function sample(s,x,y){

    const d=s.stroke;

    if(

        !d||

        s.mode!==d.mode||

        !owned(s,d.ctx,d.epoch)||

        s.blocked||

        s.farm.view?.canvas!==d.canvas

    )return;

    let row;

    try{

        row=hitPlot(s,x,y);

    }catch(e){

        stopStroke(s);

        s.toolError=
            'ตรวจจับแปลงไม่สำเร็จ ลองใหม่';

        s.schedule();

        return;

    }

    if(!row||d.seen.has(row.id))

        return;

    d.seen.add(row.id);

    if(enqueue(s,d.mode,{

        row,

        crop:d.crop

    })){

        s.dragPlots++;

        d.count++;

    }

}

function trace(s,x,y){

    const d=s.stroke;

    if(!d)return;

    const dx=x-d.x;

    const dy=y-d.y;

    const n=Math.max(

        1,

        Math.min(

            96,

            Math.ceil(Math.hypot(dx,dy)/10)

        )

    );

    for(let i=1;i<=n&&s.stroke===d;i++){

        sample(

            s,

            d.x+dx*i/n,

            d.y+dy*i/n

        );

    }

    d.x=x;

    d.y=y;

}

function startDrag(s){

    if(s.dragEvents)return;

    const events=new AbortController();

    s.dragEvents=events;

    const opts={

        capture:true,

        passive:false,

        signal:events.signal

    };

    const consume=e=>{

        if(e.cancelable)e.preventDefault();

        e.stopImmediatePropagation();

    };

    document.addEventListener(

        'pointerdown',

        e=>{

            const v=s.farm.view;

            if(

                s.mode==='hand'||

                s.storagePopup?.isConnected||

                e.target!==v?.canvas||

                !current(s)

            )return;

            consume(e);

            if(!e.isTrusted)return;

            if(s.stroke){

                stopStroke(s);

                return;

            }

            if(

                e.button!==0||

                e.isPrimary===false||

                v.pointers?.size||

                s.blocked

            )return;

            adopt(s);

            const crop=s.catalog?.find(

                r=>r.code===s.seed

            );

            if(s.mode==='plant'&&!crop)return;

            if(!projected(s)||s.mode==='hand')return;

            s.stroke={

                id:e.pointerId,

                canvas:v.canvas,

                mode:s.mode,

                ctx:s.ctx,

                epoch:s.epoch,

                crop,

                x:e.clientX,

                y:e.clientY,

                seen:new Set(),

                count:0

            };

            s.strokeCount++;

            try{

                v.canvas.setPointerCapture(
                    e.pointerId
                );

            }catch{

                stopStroke(s);

                return;

            }

            sample(s,e.clientX,e.clientY);

        },

        opts

    );

    document.addEventListener(

        'pointermove',

        e=>{

            if(

                !s.stroke||

                e.pointerId!==s.stroke.id

            )return;

            consume(e);

            if(e.isTrusted)

                trace(s,e.clientX,e.clientY);

        },

        opts

    );

    for(const name of [

        'pointerup',

        'pointercancel',

        'lostpointercapture'

    ]){

        document.addEventListener(

            name,

            e=>{

                if(

                    !s.stroke||

                    s.stroke.id!==e.pointerId

                )return;

                consume(e);

                if(

                    e.isTrusted&&

                    name==='pointerup'

                ){

                    trace(s,e.clientX,e.clientY);

                }

                stopStroke(s);

            },

            opts

        );

    }

    document.addEventListener(

        'wheel',

        e=>{

            if(

                s.stroke&&

                e.target===s.stroke.canvas

            )consume(e);

        },

        opts

    );

    document.addEventListener(

        'visibilitychange',

        ()=>{

            if(document.hidden)

                stopStroke(s);

        },

        {signal:events.signal}

    );

    window.addEventListener(

        'blur',

        ()=>stopStroke(s),

        {signal:events.signal}

    );

    const timer=setInterval(

        ()=>void refreshHarvest(s),

        1500

    );

    events.signal.addEventListener(

        'abort',

        ()=>clearInterval(timer),

        {once:true}

    );

    s.style.textContent+=`

#sh-farm-toolbelt{
    position:absolute;
    z-index:45;
    top:clamp(64px,12vh,108px);
    left:50%;
    transform:translateX(-50%);
    max-width:calc(100% - 130px);
    background:#f5e6bf;
    color:#48371e;
    border:1px solid #b28b4e;
    border-radius:12px;
    padding:5px;
    box-shadow:0 3px 0 #6a4d2c,0 5px 12px #0003;
    box-sizing:border-box
}

#sh-farm-toolbelt .sh-tool-row{
    display:flex;
    gap:4px;
    white-space:nowrap
}

#sh-farm-toolbelt button{
    flex:1;
    min-height:40px;
    padding:4px 9px;
    border:1px solid #9d7746;
    border-radius:7px;
    background:#fff5d9;
    color:#4f351e;
    font-size:clamp(11px,1.5vw,14px);
    font-weight:700;
    touch-action:manipulation
}

#sh-farm-toolbelt button[aria-pressed=true]{
    background:#4d7038;
    border-color:#365529;
    color:#fff
}

#sh-farm-toolbelt select{
    width:100%;
    min-height:34px;
    margin-top:5px;
    background:#fff8e3;
    color:#48371e;
    border:1px solid #b28b4e;
    border-radius:7px;
    font-size:13px
}

#sh-farm-toolbelt [hidden]{
    display:none!important
}

#sh-farm-toolbelt small{
    display:block;
    text-align:center;
    font-size:11px;
    margin-top:3px
}

#sh-instant-status{
    top:auto;
    bottom:16%;
    z-index:46
}

@media(max-height:450px){

    #sh-farm-toolbelt{
        top:53px;
        padding:3px
    }

    #sh-farm-toolbelt button{
        min-height:32px;
        padding:3px 6px
    }

    #sh-farm-toolbelt small{
        font-size:10px
    }

}

`;

}

export function getFarmDragStatus(){

    return {

        running:!!a?.running&&!!a?.dragEvents,

        visible:!!a?.tools?.isConnected,

        mode:a?.mode??'hand',

        catalogReady:!!a?.catalog,

        strokeActive:!!a?.stroke,

        strokes:a?.strokeCount??0,

        acceptedPlots:a?.dragPlots??0,

        selectedSeed:a?.seed??'',

        queued:a?.queue.length??0

    };

}

// ======================================
// PLOT BASED SEED SELECTION
// ======================================

export function initializeFarmPlotSeedDrag(){

    const s=a;

    if(

        !s?.running||

        !s.plantReady||

        !s.waterReady||

        !s.dragEvents||

        s.dragEvents.signal.aborted||

        !s.selection||

        !s.picker

    ){

        return {

            success:false,

            code:'PLOT_SEED_DRAG_PRECONDITION_FAILED'

        };

    }

    if(s.plotSeedEnabled){

        return {

            success:true,

            code:'PLOT_SEED_DRAG_READY'

        };

    }

    function chooseSeed(e){

        const button=e.target?.closest?.(

            '#sh-crop-picker button[data-crop-code]'

        );

        const picker=document.getElementById(

            'sh-crop-picker'

        );

        if(

            !button||

            !picker?.isConnected||

            !picker.contains(button)

        )return;

        e.preventDefault();

        e.stopImmediatePropagation();

        if(

            !e.isTrusted||

            button.disabled||

            !s.running||

            s.mode!=='hand'||

            s.blocked

        )return;

        adopt(s);

        const ctx=current(s);

        const snap=projected(s);

        const sel=s.selection.getFarmSelectionStatus().selected;

        const panel=document.getElementById(

            'sh-object-panel'

        );

        const p=s.picker.getFarmCropPickerStatus();

        if(

            !ctx||

            s.ctx!==ctx||

            s.farm.context!==ctx||

            !s.farm.valid(ctx)||

            !s.farm.view?.canvas?.isConnected||

            !snap||

            snap.userId!==ctx.userId||

            sel?.kind!=='plot'||

            !panel?.isConnected||

            panel.dataset.code!=='plot'||

            !panel.contains(picker)||

            !p.active||

            !p.ready||

            p.plotNumber!==sel.plotNumber||

            !Array.isArray(p.options)

        )return;

        const row=snap.plots[sel.index];

        if(

            !row?.id||

            !empty(row)||

            row.plotNumber!==sel.plotNumber||

            loc.some(k=>row[k]!==sel[k])

        )return;

        const chosen=p.options.find(

            r=>r.code===button.dataset.cropCode

        );

        if(

            !chosen||

            chosen.eligibility!=='AVAILABLE'||

            s.picker.cropEligibility(

                chosen,

                snap.profile.level,

                snap.wallet.coins

            )!=='AVAILABLE'

        )return;

        s.catalog=Object.freeze(

            p.options.map(r=>Object.freeze({...r}))

        );

        s.seed=chosen.code;

        try{

            setMode(s,'plant');

            if(s.tools?.isConnected)

                s.tools.dataset.activeSeed=chosen.name;

            s.schedule();

        }catch(error){

            stopStroke(s);

            s.mode='hand';

            s.seed='';

            s.toolError=
                'เลือกเมล็ดไม่สำเร็จ ลองใหม่';

            s.schedule();

            console.warn(

                'SH3D_PLOT_SEED_DRAG',

                error?.message

            );

        }

    }

    document.addEventListener(

        'click',

        chooseSeed,

        {

            capture:true,

            signal:s.dragEvents.signal

        }

    );

    s.style.textContent+=`

#sh-farm-toolbelt button[data-tool="plant"][aria-pressed="false"]{
    display:none!important;
}

#sh-farm-toolbelt button[data-tool="plant"][aria-pressed="true"]{
    pointer-events:none;
    cursor:default;
}

#sh-farm-toolbelt #sh-drag-seed,
#sh-crop-picker #sh-confirm-plant,
#sh-crop-picker .sh-seed-summary{
    display:none!important;
}

#sh-object-panel[data-code="plot"]:has(#sh-crop-picker) > dl,
#sh-object-panel[data-code="plot"]:has(#sh-crop-picker) > progress{
    display:none;
}

#sh-farm-toolbelt[data-active-seed]:has(button[data-tool="plant"][aria-pressed="true"])::after{
    content:attr(data-active-seed);
    display:block;
    text-align:center;
    color:#41652d;
    font-weight:700;
    font-size:12px;
    padding-top:3px;
}

`;

    s.plotSeedEnabled=true;

    s.schedule();

    return {

        success:true,

        code:'PLOT_SEED_DRAG_READY'

    };

}

export function getFarmPlotSeedDragStatus(){

    const s=a;

    const drag=getFarmDragStatus();

    return {

        running:!!s?.running&&

            !!s?.plotSeedEnabled&&

            !!s.dragEvents&&

            !s.dragEvents.signal.aborted,

        mode:drag.mode,

        selectedSeed:drag.mode==='plant'

            ?drag.selectedSeed

            :'',

        pickerVisible:!!currentForPlotSeed(s)&&

            !!document.getElementById(

                'sh-crop-picker'

            )?.isConnected,

        queued:drag.queued,

        acceptedPlots:drag.acceptedPlots

    };

}

function currentForPlotSeed(s){

    return s?current(s):null;

}