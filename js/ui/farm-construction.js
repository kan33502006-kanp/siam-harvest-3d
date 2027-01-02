
/** Siam Harvest 3D — 12D-02C-03-R1: level-locked catalog */
import {getSupabaseClient} from '../services/supabase-client.js';
import {playerDataBinding} from './player-data-binding.js';
import {createConstructionPurchase} from './farm-construction-purchase.js?v=12D-02C-03';
import {startBuildingPreview} from './farm-building-preview.js?v=12C-R1';
import {
    startBuildingPlacement,
    evaluateBuildingPlacement,
    PLACEMENT_VERSION
} from './farm-building-placement.js?v=12D-R1';
import {
    mountBuildingThumbnails,
    stopBuildingThumbnails
} from './farm-building-thumbnails.js?v=12D-R3';

export const CONSTRUCTION_UI_VERSION='12D-02C-03-R1';

const ID='sh-farm-construction';
const STARTER=new Set(['thai_house','barn','silo']);

const nat=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nat(n)&&n>0;
const fmt=n=>n.toLocaleString('th-TH');

const uuid=s=>typeof s==='string'&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

let c=null;

function el(tag,text,cls){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
}

function button(text,fn){
    const n=el('button',text);
    n.type='button';

    n.addEventListener('click',e=>{
        if(e.isTrusted&&!n.disabled)fn();
    });

    return n;
}

function context(){
    const x=c?.ui.getPlayerRuntimeContext();

    return c?.running&&x&&
        c.ui.isPlayerRuntimeCurrent(x)?x:null;
}

function active(){
    return !!(
        c?.ctx&&
        context()===c.ctx&&
        c.farm.context===c.ctx&&
        c.farm.valid(c.ctx)&&
        c.farm.root.isConnected&&
        c.farm.view?.canvas?.isConnected
    );
}

function snapshot(){
    if(!active())return null;

    const valid=s=>
        s?.userId===c.ctx.userId&&
        s.profile?.userId===c.ctx.userId&&
        pos(s.profile.level)&&
        nat(s.wallet?.coins)&&
        Array.isArray(s.buildings);

    const s=c.game.getSnapshot();

    if(valid(s))return s;

    return valid(c.farm.snapshot)
        ?c.farm.snapshot
        :null;
}

// ======================================
// BUILDING LEVEL LOCK
// ======================================

function rows(s){
    if(!s||!c.catalog)return [];

    return c.catalog.map(m=>{
        const owned=s.buildings.filter(
            b=>b.buildingCode===m.code
        ).length;

        const rule=
            s.profile.level<m.level
                ?'LEVEL_LOCKED'
                :STARTER.has(m.code)||m.price===0
                    ?'STARTER'
                    :s.wallet.coins<m.price
                        ?'COINS_INSUFFICIENT'
                        :'AVAILABLE';

        return {...m,owned,rule};
    });
}

function selectable(r){
    return !!r&&r.rule!=='LEVEL_LOCKED';
}

function idle(){
    const a=c?.actions.getInstantActionStatus();

    return !!(
        a?.running&&
        !a.busy&&
        !a.queued&&
        !a.dirty&&
        !a.syncing&&
        !a.blocked&&
        !a.drag?.strokeActive
    );
}

// ======================================
// CONSTRUCTION VALIDATION
// ======================================

export function evaluateConstructionConfirmation(
    s,r,plan,p,ready
){
    const deny=reason=>({allowed:false,reason});

    if(
        !s||
        !pos(s.profile?.level)||
        !nat(s.wallet?.coins)||
        !r||
        !uuid(r.id)||
        !nat(r.price)||
        !pos(r.level)
    ){
        return deny('DATA_NOT_READY');
    }

    if(STARTER.has(r.code)||r.price===0)
        return deny('STARTER');

    if(r.storageBonus!==0)
        return deny('STORAGE_UNSUPPORTED');

    if(plan?.objects?.length>=1024)
        return deny('OBJECT_LIMIT');

    if(s.profile.level<r.level)
        return deny('LEVEL_LOCKED');

    if(s.wallet.coins<r.price)
        return deny('COINS_INSUFFICIENT');

    if(!ready)
        return deny('FARM_BUSY');

    if(
        !p||
        p.code!==r.code||
        p.modelKey!==r.modelKey
    ){
        return deny('INVALID_PLACEMENT');
    }

    if(p.dragging)
        return deny('DRAGGING');

    const cell=evaluateBuildingPlacement(
        plan,r,p.x,p.z,p.rotation
    );

    if(!cell.valid)
        return deny(cell.reason);

    if(
        !p.valid||
        p.width!==cell.width||
        p.depth!==cell.depth
    ){
        return deny('INVALID_PLACEMENT');
    }

    return {
        allowed:true,
        reason:'AVAILABLE',
        price:r.price,
        coinsAfter:s.wallet.coins-r.price,

        payload:{
            p_building_id:r.id,
            p_grid_x:cell.x,
            p_grid_z:cell.z,
            p_rotation:cell.rotation,
            p_expected_price:r.price
        }
    };
}

const confirmationText={
    DATA_NOT_READY:'ข้อมูลยังไม่พร้อม',
    STARTER:'อาคารเริ่มต้นไม่เปิดขาย',
    STORAGE_UNSUPPORTED:'อาคารประเภทนี้ยังไม่รองรับ',
    OBJECT_LIMIT:'ฟาร์มมีสิ่งปลูกสร้างถึงขีดจำกัด',
    LEVEL_LOCKED:'ยังไม่ถึง Level ที่กำหนด',
    COINS_INSUFFICIENT:'Coins ไม่เพียงพอ',
    FARM_BUSY:'กรุณารอให้ฟาร์มทำงานเสร็จ',
    INVALID_PLACEMENT:'ตำแหน่งไม่ถูกต้อง',
    DRAGGING:'ปล่อยนิ้วเพื่อยืนยันตำแหน่ง',
    COLLISION:'พื้นที่มีสิ่งปลูกสร้างหรือแปลงอยู่',
    OUT_OF_BOUNDS:'ตำแหน่งอยู่นอกเขตฟาร์ม',
    INVALID_INPUT:'ตำแหน่งไม่ถูกต้อง',
    INVALID_PLAN:'ข้อมูลพื้นที่ไม่ถูกต้อง'
};

function readyToPurchase(){
    const t=c?.purchase?.status();

    return !!(
        t&&
        !t.busy&&
        !t.pending&&
        !t.storageError&&
        t.lockSupported&&idle()
    );
}

function confirmationFor(p){
    const s=snapshot();

    const r=rows(s).find(
        x=>x.id===c?.selected
    );

    return evaluateConstructionConfirmation(
        s,
        r,
        c?.farm.view?.plan,
        p,
        !!(
            c?.preview?.kind==='PLACEMENT'&&
            previewValid()&&
            readyToPurchase()&&
            !c.game.getStatus?.()?.loading
        )
    );
}

function validateRequest(p){
    const s=snapshot();

    const r=rows(s).find(
        x=>x.id===p.p_building_id
    );

    if(!r||!idle()||!active())
        return false;

    const loc=evaluateBuildingPlacement(
        c.farm.view.plan,
        r,
        p.p_grid_x,
        p.p_grid_z,
        p.p_rotation
    );

    const q=evaluateConstructionConfirmation(
        s,
        r,
        c.farm.view.plan,
        {
            ...loc,
            code:r.code,
            modelKey:r.modelKey,
            dragging:false
        },
        true
    );

    return q.allowed&&
        Object.entries(q.payload).every(
            ([k,v])=>p[k]===v
        );
}

function confirmPurchase(){
    if(
        !c?.preview||
        c.preview.kind!=='PLACEMENT'||
        !previewValid()
    ){
        return;
    }

    c.preview.refresh();

    const q=confirmationFor(
        c.preview.status()
    );

    if(!q.allowed){
        placementLabel(c.preview.status());
        return;
    }

    const purchase=c.purchase;

    stopPreview();

    void purchase.submit(q.payload);

    draw();
}

// ======================================
// PREVIEW SECURITY
// ======================================

function previewValid(){
    const p=c?.preview;
    const v=c?.farm.view;

    if(
        !p||
        !selectable(
            rows(snapshot()).find(
                r=>r.id===c.selected
            )
        )
    ){
        return false;
    }

    if(p?.kind==='PLACEMENT'){
        return !!(
            active()&&
            p.active()&&
            p.view===v&&
            p.group.parent===v.scene
        );
    }

    return !!(
        p&&
        active()&&
        c.node?.isConnected&&
        p.view===v&&
        !v.dead&&
        p.group.parent===v.scene&&

        v.plan.objects.every(o=>
            p.cell.x>=o.x+o.width||
            p.cell.x+p.width<=o.x||
            p.cell.z>=o.z+o.depth||
            p.cell.z+p.depth<=o.z
        )&&

        p.cell.x>=0&&
        p.cell.z>=0&&
        p.cell.x+p.width<=v.plan.W&&
        p.cell.z+p.depth<=v.plan.D
    );
}

function stopPreview(){
    if(!c)return;

    const p=c.preview;

    c.preview=null;

    if(p)p.dispose();

    c.previewError='';
    c.signature=null;
}

function back(){
    if(c?.purchase?.status().busy)return;

    stopPreview();
    draw();

    c?.cards.get(c.selected)?.focus({
        preventScroll:true
    });
}

function placementLabel(s){
    const n=c?.body?.querySelector(
        '#sh-placement-status'
    );

    if(!n)return;

    n.textContent=(
        s.valid
            ?'วางได้'
            :s.reason==='COLLISION'
                ?'ตำแหน่งทับอาคารหรือแปลง'
                :'ตำแหน่งไม่ถูกต้อง / นอกเขตฟาร์ม'
    )+
        ' • '+s.width+
        ' × '+s.depth+
        ' • '+s.rotation+'°';

    n.style.color=s.valid
        ?'#356d2d'
        :'#a33824';

    const q=confirmationFor(s);

    const send=c.body.querySelector(
        '#sh-confirm-building'
    );

    const info=c.body.querySelector(
        '#sh-building-confirm-info'
    );

    if(send){
        send.disabled=!q.allowed;
        send.textContent='ยืนยันก่อสร้าง';
    }

    if(info){
        info.textContent=q.allowed
            ?'ราคา '+fmt(q.price)+
                ' Coins • คงเหลือประมาณ '+
                fmt(q.coinsAfter)

            :confirmationText[q.reason]||
                'ยังไม่สามารถก่อสร้างได้';
    }
}

function beginPreview(placement=false){
    if(!c?.node||c.preview)return;

    // Recheck the current level before creating any 3D model.
    const r=rows(snapshot()).find(
        x=>x.id===c.selected
    );

    if(!selectable(r)){
        draw();
        return;
    }

    c.previewError='';

    const t=c.purchase.status();

    if(t.busy||placement&&t.pending){
        c.previewError=
            'กรุณาตรวจสอบรายการก่อสร้างเดิมหรือความพร้อมของเบราว์เซอร์';

        draw();
        return;
    }

    if(!idle()){
        c.previewError=
            'กรุณารอให้การทำงานในฟาร์มเสร็จก่อน';

        draw();
        return;
    }

    try{
        if(placement){
            const owner=c;
            const overlay=c.node;
            const ctx=c.ctx;

            c.preview=startBuildingPlacement(
                c.farm.view,
                r,
                overlay,

                ()=>c===owner&&
                    c.ctx===ctx&&
                    c.node===overlay&&
                    active()&&
                    idle()&&
                    selectable(
                        rows(snapshot()).find(
                            x=>x.id===r.id
                        )
                    ),

                placementLabel
            );

        }else{
            c.preview=startBuildingPreview(
                c.farm.view,r
            );
        }

    }catch(e){
        c.previewError=
            e?.message==='NO_FREE_PREVIEW_SPACE'
                ?'ไม่มีพื้นที่ว่างสำหรับแสดงตัวอย่าง'
                :'ไม่สามารถแสดงตัวอย่างอาคารได้';

        console.warn(
            'SH3D_BUILDING_PREVIEW',
            e?.message
        );
    }

    c.signature=null;

    draw();
}

// ======================================
// SHOP SCROLL AND CLEANUP
// ======================================

function rememberShopScroll(){
    if(!c?.list?.isConnected)return;

    c.listScroll=c.list.scrollTop;
    c.shopScroll=c.section?.scrollTop||0;
}

function restoreShopScroll(){
    if(!c?.list?.isConnected)return;

    c.list.scrollTop=c.listScroll;

    if(c.section)
        c.section.scrollTop=c.shopScroll;
}

function forgetShopDOM(){
    c.shopContent=null;
    c.catalogSignature=null;
    c.list=null;
    c.listView=null;
    c.detail=null;

    c.cards.clear();
}

function close(force=false){
    if(!c||!force&&c.purchase?.status().busy)
        return;

    stopBuildingThumbnails();
    stopPreview();

    c.node?.remove();

    c.node=null;
    c.body=null;
    c.selected=null;
    c.section=null;

    forgetShopDOM();

    c.listScroll=0;
    c.shopScroll=0;

    for(const [n,old] of c.inert){
        n.inert=old;
    }

    c.inert.clear();
}

function adopt(){
    const x=context();

    if(c.ctx===x)return;

    close(true);

    c.ctx=x;
    c.catalog=null;
    c.ticket=null;
    c.error='';
    c.reads=0;

    c.purchase?.adopt();
}

// ======================================
// BUILDING MASTER DATA
// ======================================

async function load(){
    if(!snapshot()||c.catalog||c.ticket)
        return;

    const owner=c;
    const ctx=c.ctx;
    const ticket={};

    c.ticket=ticket;
    c.error='';
    c.reads++;

    draw();

    const valid=()=>
        c===owner&&
        c.running&&
        context()===ctx&&
        c.ctx===ctx&&
        c.ticket===ticket;

    try{
        const client=await getSupabaseClient();

        if(!valid())return;

        const r=await client
            .from('building_master')
            .select(
                'id,building_code,name_th,building_type,'+
                'build_price,build_time_seconds,unlock_level,'+
                'grid_width,grid_depth,storage_bonus,'+
                'model_key,is_active'
            )
            .eq('is_active',true)
            .order('unlock_level');

        if(!valid())return;

        if(r.error||!Array.isArray(r.data)){
            throw Error('CATALOG_READ_FAILED');
        }

        const list=r.data.map(m=>{
            const price=Number(m.build_price);

            if(
                m.is_active!==true||
                typeof m.id!=='string'||!m.id||
                typeof m.building_code!=='string'||
                !m.building_code||
                typeof m.name_th!=='string'||
                !m.name_th.trim()||
                m.build_price==null||
                !nat(price)||
                !pos(m.unlock_level)||
                !pos(m.grid_width)||
                !pos(m.grid_depth)||
                !nat(m.build_time_seconds)
            ){
                throw Error('INVALID_BUILDING_MASTER');
            }

            return {
                id:m.id,
                code:m.building_code,
                name:m.name_th,
                type:m.building_type,
                price,
                seconds:m.build_time_seconds,
                level:m.unlock_level,
                width:m.grid_width,
                depth:m.grid_depth,
                storageBonus:m.storage_bonus,
                modelKey:m.model_key
            };
        });

        if(
            new Set(list.map(m=>m.id)).size
                !==list.length
        ){
            throw Error('DUPLICATE_ID');
        }

        c.catalog=list.sort(
            (a,b)=>a.level-b.level||
                a.price-b.price||
                a.code.localeCompare(b.code)
        );

    }catch{
        if(valid()){
            c.error=
                'โหลดข้อมูลสิ่งปลูกสร้างไม่สำเร็จ';
        }

    }finally{
        if(valid()){
            c.ticket=null;
            draw();
        }
    }
}

const ruleText=r=>({

    STARTER:r.owned
        ?'อาคารเริ่มต้น • มีแล้ว'
        :'อาคารเริ่มต้น • ไม่เปิดขาย',

    LEVEL_LOCKED:'🔒 ปลดล็อก Level '+r.level,

    COINS_INSUFFICIENT:'Coins ไม่เพียงพอ',

    AVAILABLE:'พร้อมเลือก'

})[r.rule];

function duration(n){
    return n===0
        ?'ทันที'
        :n<60
            ?n+' วินาที'
            :Math.floor(n/60)+' นาที'+
                (n%60?' '+n%60+' วินาที':'');
}

// ======================================
// DRAW CONSTRUCTION SHOP
// ======================================

function draw(){
    if(!c?.node)return;

    const s=snapshot();

    if(!c.node.isConnected){
        close(true);
        return;
    }

    if(!s){
        if(!c.purchase.status().busy)
            close();

        return;
    }

    const all=rows(s);

    // Remove stale selection and previews when locked.
    if(
        c.selected&&
        !selectable(
            all.find(r=>r.id===c.selected)
        )
    ){
        stopPreview();

        c.selected=null;
        c.signature=null;
    }

    if(c.preview&&!previewValid()){
        stopPreview();

        c.previewError=
            'ฉากฟาร์มเปลี่ยนแปลง กรุณาเลือกตัวอย่างใหม่';
    }

    rememberShopScroll();

    const selected=all.find(
        r=>r.id===c.selected
    );

    const t=c.purchase.status();

    c.node.className=c.preview
        ?(
            c.preview.kind==='PLACEMENT'
                ?'shc-preview-mode shc-placement-mode'
                :'shc-preview-mode'
        )
        :'';

    // ======================================
    // ACTIVE 3D PREVIEW / PLACEMENT
    // ======================================

    if(c.preview&&selected){
        stopBuildingThumbnails();

        const placement=
            c.preview.kind==='PLACEMENT';

        const signature=JSON.stringify([
            'preview',
            selected.id,
            selected.rule,
            selected.price,
            s.wallet.coins,
            placement
        ]);

        if(placement)c.preview.refresh();

        if(c.signature===signature){
            if(placement)
                placementLabel(c.preview.status());

            return;
        }

        c.signature=signature;

        forgetShopDOM();

        const p=el(
            'div',null,'shc-preview-panel'
        );

        const top=el('header');

        top.append(
            el('strong',selected.name),
            button('✕',close)
        );

        const backButton=button(
            'กลับหน้าร้าน',back
        );

        backButton.className='shc-action';

        if(placement){
            const label=el('p');
            label.id='sh-placement-status';

            const controls=el(
                'div',null,
                'shc-placement-controls'
            );

            controls.append(
                button(
                    'หมุน 90°',
                    ()=>c.preview?.rotate()
                ),

                button(
                    'ซูม +',
                    ()=>c.preview?.zoom(.8)
                ),

                button(
                    'ซูม −',
                    ()=>c.preview?.zoom(1.25)
                ),

                button(
                    'เริ่มใหม่',
                    ()=>c.preview?.reset()
                )
            );

            const info=el('p');
            info.id='sh-building-confirm-info';

            const confirm=button(
                'ยืนยันก่อสร้าง',
                confirmPurchase
            );

            confirm.id='sh-confirm-building';
            confirm.className='shc-action';
            confirm.disabled=true;

            p.append(
                top,

                el(
                    'small',
                    'แตะหรือลากบนฟาร์มเพื่อเลือกตำแหน่ง'
                ),

                label,
                controls,
                info,
                confirm,
                backButton
            );

        }else{
            p.append(
                top,

                el(
                    'p',
                    'ตัวอย่าง 3D • '+
                    selected.width+
                    ' × '+selected.depth+
                    ' ช่อง'
                ),

                el(
                    'small',
                    'ยังไม่ก่อสร้างจริง • '+
                    ruleText(selected)
                ),

                backButton
            );
        }

        c.body.replaceChildren(p);

        if(placement)
            placementLabel(c.preview.status());

        backButton.focus({
            preventScroll:true
        });

        return;
    }

    // ======================================
    // CATALOG AND PURCHASE STATE
    // ======================================

    const catalogSignature=JSON.stringify([
        s.profile.level,
        s.wallet.coins,
        all,
        !!c.ticket,
        c.error,
        t
    ]);

    const signature=JSON.stringify([
        catalogSignature,
        c.selected,
        c.previewError
    ]);

    if(
        c.signature===signature&&
        c.listView===c.farm.view
    ){
        return;
    }

    const reuse=
        c.shopContent?.isConnected&&
        c.catalogSignature===catalogSignature&&
        c.listView===c.farm.view;

    if(!reuse){
        forgetShopDOM();

        const content=el('div');
        const top=el('header');

        top.append(
            el('strong','ก่อสร้าง'),
            button('✕',close)
        );

        content.append(
            top,

            el(
                'p',
                'Level '+s.profile.level+
                '  •  '+fmt(s.wallet.coins)+
                ' Coins',
                'shc-wallet'
            )
        );

        if(t.message){
            content.append(
                el(
                    'p',
                    t.message,
                    'shc-purchase-message'
                )
            );
        }

        if(t.pending&&!t.busy){
            const recover=button(
                t.hasReceipt
                    ?'อัปเดตข้อมูล'
                    :'ตรวจสอบรายการเดิม',

                ()=>void c.purchase.recover()
            );

            recover.className='shc-action';

            content.append(recover);

            if(!t.hasReceipt){
                const retry=button(
                    'ส่งคำขอเดิมอีกครั้ง',

                    ()=>{
                        if(window.confirm(
                            'หากคำขอเดิมยังไม่สำเร็จ จะก่อสร้างจริงตามตำแหน่งเดิมและหัก Coins หนึ่งครั้ง ยืนยันหรือไม่?'
                        )){
                            void c.purchase.retry();
                        }
                    }
                );

                retry.className='shc-action';

                content.append(
                    el(
                        'small',
                        'ระบบจะใช้ Request ID เดิมเท่านั้น'
                    ),
                    retry
                );
            }
        }

        if(c.ticket){
            content.append(
                el(
                    'p',
                    'กำลังโหลดรายการอาคาร…'
                )
            );

        }else if(c.error){
            content.append(
                el('p',c.error),

                button(
                    'ลองใหม่',
                    ()=>void load()
                )
            );

        }else{
            const list=el(
                'div',null,'shc-list'
            );

            // ======================================
            // LEVEL-LOCKED BUILDING CARDS
            // ======================================

            for(const r of all){
                const b=button('',()=>{

                    // Prevent stale card events.
                    if(
                        !c?.node||
                        c.cards.get(r.id)!==b||
                        !b.isConnected||

                        !selectable(
                            rows(snapshot()).find(
                                x=>x.id===r.id
                            )
                        )
                    ){
                        return;
                    }

                    c.selected=r.id;
                    c.previewError='';

                    draw();
                });

                b.className='shc-row';

                // A locked building is visible but cannot be selected.
                b.disabled=!selectable(r);

                if(b.disabled){
                    b.setAttribute(
                        'aria-label',
                        r.name+' • '+ruleText(r)
                    );
                }

                b.setAttribute(
                    'aria-pressed',
                    String(r.id===c.selected)
                );

                b.append(
                    el('strong',r.name),

                    el(
                        'small',
                        fmt(r.price)+' Coins • '+
                        r.width+' × '+r.depth+
                        ' ช่อง'
                    ),

                    el(
                        'span',
                        ruleText(r),
                        'shc-'+r.rule.toLowerCase()
                    )
                );

                c.cards.set(r.id,b);

                list.append(b);
            }

            if(!all.length){
                list.append(
                    el(
                        'p',
                        'ไม่มีสิ่งปลูกสร้างที่เปิดใช้งาน'
                    )
                );
            }

            content.append(list);

            c.list=list;
        }

        c.shopContent=content;
        c.catalogSignature=catalogSignature;
        c.listView=c.farm.view;

        c.body.replaceChildren(content);

        mountBuildingThumbnails(
            c.farm.view,
            c.list,
            all
        );
    }

    // Keep existing list and thumbnails when selecting.
    for(const [id,card] of c.cards){
        card.setAttribute(
            'aria-pressed',
            String(id===c.selected)
        );
    }

    c.detail?.remove();
    c.detail=null;

    // Locked buildings never get a detail panel.
    if(selectable(selected)){
        const d=el(
            'div',null,'shc-detail'
        );

        d.append(
            el('strong',selected.name),

            el(
                'p',
                'ราคา '+fmt(selected.price)+
                ' Coins • Level '+selected.level
            ),

            el(
                'p',
                'พื้นที่ '+selected.width+
                ' × '+selected.depth+
                ' ช่อง'
            ),

            el(
                'p',
                'เวลาก่อสร้าง '+
                duration(selected.seconds)
            ),

            el(
                'p',
                ruleText(selected)
            )
        );

        const p=button(
            'ดูตัวอย่าง 3D',
            beginPreview
        );

        p.className='shc-action';
        p.disabled=t.busy;

        d.append(p);

        if(selected.rule!=='STARTER'){
            const place=button(
                selected.rule==='AVAILABLE'
                    ?'เลือกตำแหน่งก่อสร้าง'
                    :'ทดลองวางในฟาร์ม',

                ()=>beginPreview(true)
            );

            place.className='shc-action';

            place.disabled=t.busy||t.pending;

            d.append(place);
        }

        if(c.previewError){
            d.append(
                el(
                    'p',
                    c.previewError,
                    'shc-coins_insufficient'
                )
            );
        }

        c.shopContent.append(d);
        c.detail=d;
    }

    c.signature=signature;

    restoreShopScroll();
}

// ======================================
// OPEN CONSTRUCTION SHOP
// ======================================

function open(){
    adopt();

    if(!snapshot()||c.node)return;

    if([
        'sh-farm-market',
        'sh-farm-inventory',
        'sh-farm-progression'
    ].some(id=>document.getElementById(id))){
        return;
    }

    c.selection.clearFarmSelection();

    const n=el('div');
    n.id=ID;

    const box=el('section');

    box.setAttribute('role','dialog');
    box.setAttribute('aria-modal','true');
    box.setAttribute('aria-label','ก่อสร้าง');

    box.tabIndex=-1;

    c.section=box;
    c.body=el('div');

    box.append(c.body);
    n.append(box);

    n.addEventListener('click',e=>{
        if(e.target===n&&!c.preview)
            close();
    });

    for(const child of c.farm.root.children){
        c.inert.set(child,child.inert);
        child.inert=true;
    }

    c.node=n;
    c.signature=null;

    c.farm.root.append(n);

    draw();

    box.focus({
        preventScroll:true
    });

    void load();
}

// ======================================
// CONSTRUCTION UI STYLES
// ======================================

const CSS=`
#${ID}{
    position:absolute;
    inset:0;
    z-index:1000;
    background:#16241488;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:12px
}

#${ID} section{
    width:min(540px,100%);
    max-height:88%;
    overflow:auto;
    overflow-anchor:none;
    scrollbar-gutter:stable;
    overscroll-behavior:contain;
    background:#f7ecd1;
    border:2px solid #b7985b;
    border-radius:18px;
    padding:14px;
    color:#4b3823;
    box-shadow:0 5px 0 #66482c;
    font:inherit
}

#${ID} header{
    display:flex;
    align-items:center;
    justify-content:space-between;
    font-size:20px
}

#${ID} button{
    font:inherit;
    cursor:pointer;
    border:1px solid #b49c69;
    border-radius:9px;
    padding:8px;
    background:#fff8e7;
    color:#4b3823
}

#${ID} button:disabled{
    opacity:.55;
    cursor:default
}

#${ID} header button{
    background:#79532e;
    color:white;
    min-width:42px
}

#${ID} .shc-wallet,
#${ID} .shc-detail{
    background:#e8dec0;
    padding:10px;
    border-radius:9px;
    margin:10px 0
}

#${ID} .shc-list{
    display:grid;
    grid-template-columns:
        repeat(auto-fit,minmax(135px,1fr));
    gap:8px;
    max-height:40vh;
    overflow:auto;
    overflow-anchor:none
}

#${ID} .shc-row{
    text-align:left;
    display:grid;
    gap:5px
}

/* Locked building cards remain readable and scrollable. */
#${ID} .shc-row:disabled{
    opacity:1;
    cursor:default;
    pointer-events:none;
    background:#f1eadb;
    border-color:#c5bba2
}

#${ID} .shc-row[aria-pressed=true]{
    border-color:#69864a;
    box-shadow:inset 0 0 0 1px #69864a;
    background:#e2edc3
}

#${ID} .shc-level_locked,
#${ID} .shc-starter{
    color:#765e42
}

#${ID} .shc-available{
    color:#3a713b;
    font-weight:700
}

#${ID} .shc-coins_insufficient{
    color:#a44b32
}

#${ID} small{
    display:block;
    font-size:12px
}

#${ID} p{
    margin:6px 0
}

#${ID} .shc-action{
    width:100%;
    margin-top:9px;
    background:#567843;
    color:#fff;
    border-color:#405e32;
    font-weight:700
}

#${ID}.shc-preview-mode{
    background:transparent;
    align-items:flex-end;
    padding:10px 12px
        max(12px,env(safe-area-inset-bottom))
}

#${ID}.shc-preview-mode section{
    width:min(340px,100%);
    max-height:45%;
    padding:10px
}

#${ID} .shc-preview-panel header{
    font-size:17px
}

#${ID}.shc-placement-mode section{
    max-height:80%
}

#${ID} .shc-placement-controls{
    display:grid;
    grid-template-columns:repeat(4,1fr);
    gap:4px
}

#${ID} .shc-placement-controls button{
    padding:6px 3px;
    font-size:12px
}

#${ID} .shc-purchase-message{
    color:#3a713b;
    font-weight:700;
    overflow-wrap:anywhere
}

#${ID} #sh-placement-status{
    font-weight:700;
    font-size:13px
}
`;

// ======================================
// INITIALIZE CONSTRUCTION MODULE
// ======================================

export function initializeFarmConstruction(
    farm,game,ui,selection,actions
){
    if(c?.running){
        return {
            success:true,
            code:'CONSTRUCTION_ALREADY_RUNNING'
        };
    }

    if(
        !farm?.root?.isConnected||
        typeof game?.subscribe!=='function'||
        typeof ui?.subscribePlayerRuntime!=='function'||
        typeof selection?.clearFarmSelection!=='function'||
        typeof actions?.getInstantActionStatus!=='function'||
        document.getElementById(ID+'-style')
    ){
        return {
            success:false,
            code:'CONSTRUCTION_PRECONDITION_FAILED'
        };
    }

    c={
        running:true,
        farm,
        game,
        ui,
        selection,
        actions,

        ctx:null,
        catalog:null,
        preview:null,
        previewError:'',
        purchase:null,

        ticket:null,
        error:'',
        node:null,
        selected:null,
        reads:0,

        section:null,
        shopContent:null,
        catalogSignature:null,
        list:null,
        listView:null,
        detail:null,

        cards:new Map(),

        listScroll:0,
        shopScroll:0,

        inert:new Map(),
        events:new AbortController()
    };

    const owner=c;

    const update=()=>{
        if(c!==owner||!c.running)return;

        adopt();
        draw();
    };

    try{
        c.style=el('style',CSS);
        c.style.id=ID+'-style';

        document.head.append(c.style);

        c.purchase=createConstructionPurchase({
            farm,
            game,
            ui,
            binding:playerDataBinding,
            actions,

            validate:validateRequest,

            onChange:()=>queueMicrotask(()=>{
                if(c===owner&&c.running){
                    adopt();
                    draw();
                }
            })
        });

        adopt();

        c.offAuth=ui.subscribePlayerRuntime(
            update
        );

        c.offState=game.subscribe(
            ()=>queueMicrotask(update)
        );

        c.obs=new MutationObserver(update);

        c.obs.observe(
            farm.root,
            {childList:true}
        );

        if(farm.world){
            c.obs.observe(
                farm.world,
                {childList:true}
            );
        }

        farm.root.addEventListener(
            'sh:menu-action',

            e=>{
                if(e.detail?.action==='building'){
                    if(c.node)close();
                    else open();
                }
            },

            {signal:c.events.signal}
        );

        document.addEventListener(
            'keydown',

            e=>{
                if(c.node&&e.key==='Escape'){
                    e.preventDefault();

                    if(c.preview)back();
                    else close();
                }
            },

            {signal:c.events.signal}
        );

        return {
            success:true,
            code:'FARM_CONSTRUCTION_READY'
        };

    }catch{
        destroyFarmConstruction();

        return {
            success:false,
            code:'CONSTRUCTION_START_FAILED'
        };
    }
}

// ======================================
// CONSTRUCTION DIAGNOSTIC STATUS
// ======================================

export function getFarmConstructionStatus(){
    if(!c){
        return {
            running:false,
            open:false
        };
    }

    adopt();

    if(c.preview&&!previewValid())
        draw();

    if(c.preview?.kind==='PLACEMENT')
        c.preview.refresh();

    const s=snapshot();
    const all=rows(s);

    const placement=
        s&&
        c.preview?.kind==='PLACEMENT'&&
        previewValid()
            ?c.preview.status()
            :null;

    const q=placement
        ?confirmationFor(placement)
        :null;

    return {
        running:c.running,

        activeOwner:!!s,

        open:!!(
            s&&c.node?.isConnected
        ),

        catalogReady:!!(
            s&&c.catalog
        ),

        loading:!!(
            s&&c.ticket
        ),

        error:s?c.error:null,

        reads:c.reads,

        level:s?.profile.level??null,

        coins:s?.wallet.coins??null,

        items:all,

        selected:s?c.selected:null,

        mode:'RPC_READY',

        purchaseMode:'LIVE',

        writesEnabled:true,

        purchase:c.purchase.status(),

        confirmation:q,

        placementVersion:PLACEMENT_VERSION,

        uiVersion:CONSTRUCTION_UI_VERSION,

        placement,

        previewActive:!!(
            s&&previewValid()
        ),

        preview:s&&previewValid()
            ?{
                code:c.preview.code,
                modelKey:c.preview.modelKey,
                width:c.preview.width,
                depth:c.preview.depth,
                meshes:c.preview.meshes,
                vertices:c.preview.vertices,
                cell:{...c.preview.cell}
            }
            :null,

        previewError:s?c.previewError:null
    };
}

// ======================================
// DESTROY MODULE
// ======================================

export function destroyFarmConstruction(){
    if(!c)return;

    c.running=false;

    close(true);

    c.purchase?.dispose();

    c.events.abort();

    c.obs?.disconnect();

    c.offAuth?.();
    c.offState?.();

    c.style?.remove();

    c=null;
}
