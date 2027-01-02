/** Siam Harvest 3D — 12C-R2: SHOP + READ-ONLY 3D PREVIEW */
import {getSupabaseClient} from '../services/supabase-client.js';
import {startBuildingPreview} from './farm-building-preview.js?v=12C-R1';

const ID='sh-farm-construction';
const STARTER=new Set(['thai_house','barn','silo']);
const nat=n=>Number.isSafeInteger(n)&&n>=0;
const pos=n=>nat(n)&&n>0;
const fmt=n=>n.toLocaleString('th-TH');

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
        if(e.isTrusted)fn();
    });
    return n;
}

function context(){
    const x=c?.ui.getPlayerRuntimeContext();
    return c?.running&&x&&c.ui.isPlayerRuntimeCurrent(x)?x:null;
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

    return valid(c.farm.snapshot)?c.farm.snapshot:null;
}

function rows(s){
    if(!s||!c.catalog)return [];

    return c.catalog.map(m=>{
        const owned=s.buildings.filter(
            b=>b.buildingCode===m.code
        ).length;

        const rule=
            STARTER.has(m.code)||m.price===0?'STARTER':
            s.profile.level<m.level?'LEVEL_LOCKED':
            s.wallet.coins<m.price?'COINS_INSUFFICIENT':
            'AVAILABLE';

        return {...m,owned,rule};
    });
}

function idle(){
    const a=c?.actions.getInstantActionStatus();

    return !!(
        a?.running&&
        !a.busy&&
        !a.queued&&
        !a.dirty&&
        !a.syncing&&
        !a.blocked
    );
}

function previewValid(){
    const p=c?.preview;
    const v=c?.farm.view;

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
    stopPreview();
    draw();

    c?.body?.querySelector?.(
        '.shc-detail .shc-action'
    )?.focus();
}

function beginPreview(){
    if(!c?.node||c.preview||!snapshot())return;

    c.previewError='';

    if(!idle()){
        c.previewError=
            'กรุณารอให้การทำงานในฟาร์มเสร็จก่อน';

        draw();
        return;
    }

    const r=rows(snapshot()).find(
        x=>x.id===c.selected
    );

    if(!r)return;

    try{
        c.preview=startBuildingPreview(
            c.farm.view,r
        );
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

function close(){
    if(!c)return;

    stopPreview();

    c.node?.remove();

    c.node=null;
    c.body=null;
    c.selected=null;

    for(const [n,old] of c.inert){
        n.inert=old;
    }

    c.inert.clear();
}

function adopt(){
    const x=context();

    if(c.ctx===x)return;

    close();

    c.ctx=x;
    c.catalog=null;
    c.ticket=null;
    c.error='';
    c.reads=0;
}

async function load(){
    if(!snapshot()||c.catalog||c.ticket)return;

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
                'id,building_code,name_th,building_type,build_price,build_time_seconds,unlock_level,grid_width,grid_depth,storage_bonus,model_key,is_active'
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

        if(new Set(list.map(m=>m.id)).size!==list.length){
            throw Error('DUPLICATE_ID');
        }

        c.catalog=list.sort(
            (a,b)=>a.level-b.level||
                   a.price-b.price||
                   a.code.localeCompare(b.code)
        );

    }catch{
        if(valid()){
            c.error='โหลดข้อมูลสิ่งปลูกสร้างไม่สำเร็จ';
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

    LEVEL_LOCKED:'ปลดล็อก Level '+r.level,

    COINS_INSUFFICIENT:'Coins ไม่เพียงพอ',

    AVAILABLE:'พร้อมเลือก'

})[r.rule];

function duration(n){
    return n===0?'ทันที':
        n<60?n+' วินาที':
        Math.floor(n/60)+' นาที'+
        (n%60?' '+n%60+' วินาที':'');
}
function draw(){
    if(!c?.node)return;

    const s=snapshot();

    if(!s||!c.node.isConnected){
        close();
        return;
    }

    if(c.preview&&!previewValid()){
        stopPreview();

        c.previewError=
            'ฉากฟาร์มเปลี่ยนแปลง กรุณาเลือกตัวอย่างใหม่';
    }

    const all=rows(s);

    const selected=all.find(
        r=>r.id===c.selected
    );

    c.node.className=
        c.preview?'shc-preview-mode':'';

    if(c.preview&&selected){

        const signature=JSON.stringify([
            'preview',
            selected.id,
            selected.rule
        ]);

        if(c.signature===signature)return;

        c.signature=signature;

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

        p.append(
            top,

            el(
                'p',
                'ตัวอย่าง 3D • '+
                selected.width+' × '+
                selected.depth+' ช่อง'
            ),

            el(
                'small',
                'ยังไม่ก่อสร้างจริง • '+
                ruleText(selected)
            ),

            backButton
        );

        c.body.replaceChildren(p);
        backButton.focus();

        return;
    }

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
            '  •  '+fmt(s.wallet.coins)+' Coins',
            'shc-wallet'
        )
    );

    if(c.ticket){

        content.append(
            el('p','กำลังโหลดรายการอาคาร…')
        );

    }else if(c.error){

        content.append(
            el('p',c.error),
            button('ลองใหม่',()=>void load())
        );

    }else{

        const list=el(
            'div',null,'shc-list'
        );

        for(const r of all){

            const b=button('',()=>{
                c.selected=r.id;
                c.previewError='';
                draw();
            });

            b.className='shc-row';

            b.setAttribute(
                'aria-pressed',
                String(r.id===c.selected)
            );

            b.append(
                el('strong',r.name),

                el(
                    'small',
                    fmt(r.price)+' Coins • '+
                    r.width+' × '+r.depth+' ช่อง'
                ),

                el(
                    'span',
                    ruleText(r),
                    'shc-'+r.rule.toLowerCase()
                )
            );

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
    }

    if(selected){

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
                ' × '+selected.depth+' ช่อง'
            ),

            el(
                'p',
                'เวลาก่อสร้าง '+
                duration(selected.seconds)
            ),

            el('p',ruleText(selected)),

            el('small','ยังไม่เปิดก่อสร้างจริง')
        );

        const p=button(
            'ดูตัวอย่าง 3D',
            beginPreview
        );

        p.className='shc-action';

        d.append(p);

        if(c.previewError){
            d.append(
                el(
                    'p',
                    c.previewError,
                    'shc-coins_insufficient'
                )
            );
        }

        content.append(d);
    }

    const signature=JSON.stringify([
        s.profile.level,
        s.wallet.coins,
        all,
        c.selected,
        !!c.ticket,
        c.error,
        c.previewError
    ]);

    if(c.signature===signature)return;

    c.signature=signature;

    c.body.replaceChildren(content);
}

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

    c.body=el('div');

    box.append(c.body);
    n.append(box);

    n.addEventListener('click',e=>{
        if(e.target===n&&!c.preview)close();
    });

    for(const child of c.farm.root.children){
        c.inert.set(child,child.inert);
        child.inert=true;
    }

    c.node=n;
    c.signature=null;

    c.farm.root.append(n);

    draw();
    box.focus();

    void load();
}

const CSS=`
#${ID}{
    position:absolute;
    inset:0;
    z-index:1000;
    background:#16241488;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:12px;
}

#${ID} section{
    width:min(540px,100%);
    max-height:88%;
    overflow:auto;
    overscroll-behavior:contain;
    background:#f7ecd1;
    border:2px solid #b7985b;
    border-radius:18px;
    padding:14px;
    color:#4b3823;
    box-shadow:0 5px 0 #66482c;
    font:inherit;
}

#${ID} header{
    display:flex;
    align-items:center;
    justify-content:space-between;
    font-size:20px;
}

#${ID} button{
    font:inherit;
    cursor:pointer;
    border:1px solid #b49c69;
    border-radius:9px;
    padding:8px;
    background:#fff8e7;
    color:#4b3823;
}

#${ID} header button{
    background:#79532e;
    color:white;
    min-width:42px;
}

#${ID} .shc-wallet,
#${ID} .shc-detail{
    background:#e8dec0;
    padding:10px;
    border-radius:9px;
    margin:10px 0;
}

#${ID} .shc-list{
    display:grid;
    grid-template-columns:
        repeat(auto-fit,minmax(135px,1fr));
    gap:8px;
    max-height:40vh;
    overflow:auto;
}

#${ID} .shc-row{
    text-align:left;
    display:grid;
    gap:5px;
}

#${ID} .shc-row[aria-pressed=true]{
    border:2px solid #69864a;
    background:#e2edc3;
}

#${ID} .shc-level_locked,
#${ID} .shc-starter{
    color:#765e42;
}

#${ID} .shc-available{
    color:#3a713b;
    font-weight:700;
}

#${ID} .shc-coins_insufficient{
    color:#a44b32;
}

#${ID} small{
    display:block;
    font-size:12px;
}

#${ID} p{
    margin:6px 0;
}

#${ID} .shc-action{
    width:100%;
    margin-top:9px;
    background:#567843;
    color:#fff;
    border-color:#405e32;
    font-weight:700;
}

#${ID}.shc-preview-mode{
    background:transparent;
    align-items:flex-end;
    padding:
        10px 12px
        max(12px,env(safe-area-inset-bottom));
}

#${ID}.shc-preview-mode section{
    width:min(340px,100%);
    max-height:45%;
    padding:10px;
}

#${ID} .shc-preview-panel header{
    font-size:17px;
}
`;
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
        ticket:null,
        error:'',
        node:null,
        selected:null,
        reads:0,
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

        adopt();

        c.offAuth=ui.subscribePlayerRuntime(update);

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

export function getFarmConstructionStatus(){

    if(!c){
        return {
            running:false,
            open:false
        };
    }

    adopt();

    if(c.preview&&!previewValid())draw();

    const s=snapshot();
    const all=rows(s);

    return {
        running:c.running,
        activeOwner:!!s,
        open:!!(s&&c.node?.isConnected),
        catalogReady:!!(s&&c.catalog),
        loading:!!(s&&c.ticket),
        error:s?c.error:null,
        reads:c.reads,
        level:s?.profile.level??null,
        coins:s?.wallet.coins??null,
        items:all,
        selected:s?c.selected:null,
        mode:'READ_ONLY',

        previewActive:!!(s&&previewValid()),

        preview:s&&previewValid()?{
            code:c.preview.code,
            modelKey:c.preview.modelKey,
            width:c.preview.width,
            depth:c.preview.depth,
            meshes:c.preview.meshes,
            vertices:c.preview.vertices,
            cell:{...c.preview.cell}
        }:null,

        previewError:s?c.previewError:null
    };
}

export function destroyFarmConstruction(){

    if(!c)return;

    c.running=false;

    close();

    c.events.abort();
    c.obs?.disconnect();
    c.offAuth?.();
    c.offState?.();
    c.style?.remove();

    c=null;
}