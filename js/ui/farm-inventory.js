/** Siam Harvest 3D — 11H-04.07-F-R1 */
import {getSupabaseClient} from '../services/supabase-client.js';

const ID='sh-farm-inventory';
const PROFILE='SERVER_CONFIRMED_INVENTORY_V1';
const labels={
    all:'ทั้งหมด',
    silo:'ยุ้งฉาง',
    barn:'โรงเก็บสินค้า'
};
const number=n=>Number.isSafeInteger(n)&&n>=0;
const fmt=n=>number(n)?n.toLocaleString('th-TH'):'—';

let controller=null;

function el(tag,text,className){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(className)n.className=className;
    return n;
}

function button(text,fn){
    const b=el('button',text);
    b.type='button';
    b.addEventListener('click',fn);
    return b;
}

function current(c){
    const ctx=c.ui.getPlayerRuntimeContext();

    return c.running&&ctx&&c.ui.isPlayerRuntimeCurrent(ctx)
        ?ctx:null;
}

function snapshot(c){
    const ctx=current(c);

    if(!ctx||
       ctx!==c.ctx||
       c.farm.context!==ctx||
       !c.farm.valid(ctx)||
       !c.farm.root.isConnected||
       !c.farm.view?.canvas?.isConnected
    )return null;

    const s=c.farm.snapshot;

    return s?.userId===ctx.userId&&Array.isArray(s.inventory)
        ?s:null;
}

function close(c){
    c.node?.remove();
    c.node=null;
    c.body=null;
    c.open=false;
    c.signature=null;
    c.filter='all';
}

function adopt(c){
    const ctx=current(c);

    if(ctx!==c.ctx){
        close(c);
        c.ctx=ctx;
        c.ticket=null;
        c.catalog=null;
        c.error=null;
    }
}

function capacity(s,key){
    const v=s.storage?.[key];

    return number(v?.used)&&number(v?.capacity)
        ?{used:v.used,capacity:v.capacity}
        :null;
}

function model(c,s){
    const items=[];

    for(const r of s.inventory){

        if(!number(r.quantity)||
           !r.quantity||
           typeof r.item_id!=='string'
        )continue;

        const m=c.catalog?.get(r.item_id);

        items.push({
            id:r.item_id,
            name:m?.name||'สินค้า ('+r.item_id.slice(0,8)+')',
            storage:m?.storage||null,
            quantity:r.quantity
        });
    }

    items.sort((a,b)=>a.name.localeCompare(b.name,'th'));

    return {
        items,
        total:items.reduce((n,r)=>n+r.quantity,0),
        barn:capacity(s,'barn'),
        silo:capacity(s,'silo')
    };
}

async function loadCatalog(c){

    if(!snapshot(c)||c.catalog||c.ticket||c.error)return;

    const ctx=c.ctx;
    const ticket={};

    c.ticket=ticket;

    const valid=()=>
        c.running&&
        c.ctx===ctx&&
        current(c)===ctx&&
        c.ticket===ticket;

    c.schedule();

    try{

        const client=await getSupabaseClient();

        if(!valid())return;

        const {data,error}=await client
            .from('item_master')
            .select('id,item_code,name_th,storage_type')
            .order('name_th');

        if(!valid())return;

        if(error||!Array.isArray(data)){
            throw Error('ITEM_CATALOG_READ_FAILED');
        }

        const map=new Map();

        for(const r of data){

            if(typeof r.id!=='string'||
               !r.id||
               typeof r.name_th!=='string'||
               !r.name_th.trim()
            )continue;

            map.set(r.id,{
                name:r.name_th,
                storage:['barn','silo'].includes(r.storage_type)
                    ?r.storage_type
                    :null
            });
        }

        c.catalog=map;

    }catch{

        if(valid()){
            c.error='ITEM_CATALOG_READ_FAILED';
        }

    }finally{

        if(valid()){
            c.ticket=null;
            c.schedule();
        }
    }
}

const CSS=`
#${ID}{
    position:absolute;
    inset:0;
    z-index:1000;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:12px;
    box-sizing:border-box;
    background:#1d271b77;
    touch-action:manipulation
}

#${ID} .shi-box{
    width:min(440px,100%);
    max-height:90%;
    overflow:auto;
    box-sizing:border-box;
    padding:16px;
    border:2px solid #ac8950;
    border-radius:18px;
    background:#f8edcf;
    color:#4c371f;
    box-shadow:0 6px 0 #72502b,0 14px 32px #0004;
    overscroll-behavior:contain;
    touch-action:pan-y
}

#${ID} .shi-head{
    display:flex;
    align-items:center;
    justify-content:space-between;
    font-size:21px;
    font-weight:700;
    gap:10px;
    margin-bottom:12px
}

#${ID} button{
    font:inherit;
    min-height:44px;
    cursor:pointer;
    border:1px solid #bea477;
    border-radius:9px;
    background:#fff6de;
    color:#4c371f;
    padding:6px 10px
}

#${ID} button[aria-pressed=true]{
    background:#476c32;
    color:#fff;
    border-color:#38552a
}

#${ID} .shi-tabs,
#${ID} .shi-capacity{
    display:flex;
    gap:7px;
    margin:10px 0
}

#${ID} .shi-tabs button,
#${ID} .shi-capacity>div{
    flex:1;
    min-width:0
}

#${ID} .shi-capacity>div{
    background:#e9e3c0;
    padding:9px;
    border-radius:9px;
    border:1px solid #c8b68c;
    font-size:13px
}

#${ID} progress{
    display:block;
    width:100%;
    height:9px;
    margin-top:6px;
    accent-color:#60853b
}

#${ID} .shi-row{
    display:flex;
    align-items:center;
    justify-content:space-between;
    gap:8px;
    border-bottom:1px solid #d8c7a0;
    padding:11px 2px
}

#${ID} .shi-row strong{
    font-size:18px;
    color:#38552a;
    white-space:nowrap
}

#${ID} .shi-note{
    font-size:13px;
    color:#736044;
    margin:8px 0
}
`;

function mount(c){

    const overlay=el('div');
    overlay.id=ID;

    const box=el('section',null,'shi-box');

    box.setAttribute('role','dialog');
    box.setAttribute('aria-modal','true');
    box.setAttribute('aria-label','คลังสินค้า');

    const head=el('div','คลังสินค้า','shi-head');

    const x=button('✕',()=>close(c));

    x.setAttribute('aria-label','ปิดคลังสินค้า');

    head.append(x);

    c.body=el('div');

    box.append(head,c.body);
    overlay.append(box);

    overlay.addEventListener('click',e=>{
        if(e.target===overlay)close(c);
    });

    c.node=overlay;

    c.farm.root.append(overlay);
}

function draw(c){

    adopt(c);

    if(!c.open)return;

    const s=snapshot(c);

    if(!s){
        close(c);
        return;
    }

    const m=model(c,s);

    const signature=JSON.stringify([
        m,
        c.filter,
        !!c.ticket,
        c.error,
        !!c.catalog
    ]);

    if(!c.node?.isConnected){
        c.signature=null;
        mount(c);
    }

    if(signature===c.signature)return;

    c.signature=signature;

    const contents=el('div');

    const caps=el('div',null,'shi-capacity');

    for(const key of ['silo','barn']){

        const v=m[key];
        const card=el('div');

        card.append(
            el('div',labels[key]),
            el(
                'strong',
                v?fmt(v.used)+' / '+fmt(v.capacity):'—'
            )
        );

        if(v&&v.capacity>0){

            const bar=el('progress');

            bar.max=v.capacity;
            bar.value=Math.min(v.used,v.capacity);

            card.append(bar);

            if(v.used>=v.capacity){
                card.append(el('div','คลังเต็ม'));
            }
        }

        caps.append(card);
    }

    contents.append(caps);

    const tabs=el('div',null,'shi-tabs');

    for(const key of ['all','silo','barn']){

        const b=button(labels[key],()=>{

            if(!snapshot(c)){
                close(c);
                return;
            }

            c.filter=key;
            draw(c);
        });

        b.setAttribute(
            'aria-pressed',
            String(key===c.filter)
        );

        b.disabled=key!=='all'&&!c.catalog;

        tabs.append(b);
    }

    contents.append(
        tabs,
        el(
            'div',
            'มีสินค้า '+fmt(m.total)+' หน่วย',
            'shi-note'
        )
    );

    if(c.ticket){

        contents.append(
            el(
                'div',
                'กำลังโหลดชื่อสินค้า',
                'shi-note'
            )
        );
    }

    if(c.error){

        contents.append(
            el(
                'div',
                'โหลดชื่อสินค้าไม่สำเร็จ ยอดคงเหลือยังแสดงได้',
                'shi-note'
            ),
            button('โหลดชื่อสินค้าใหม่',()=>{
                c.error=null;
                void loadCatalog(c);
            })
        );
    }

    const rows=m.items.filter(
        r=>c.filter==='all'||r.storage===c.filter
    );

    if(!rows.length){

        contents.append(
            el(
                'div',
                'ไม่มีสินค้าในหมวดนี้',
                'shi-note'
            )
        );
    }

    for(const r of rows){

        const row=el('div',null,'shi-row');

        const name=el('div');

        name.append(
            el('div',r.name),
            el(
                'div',
                labels[r.storage]||'ไม่ระบุคลัง',
                'shi-note'
            )
        );

        row.append(
            name,
            el('strong','× '+fmt(r.quantity))
        );

        contents.append(row);
    }

    c.body.replaceChildren(contents);
}

export function initializeFarmInventory(
    farm,
    game,
    ui,
    selection
){

    if(controller?.running){

        return {
            success:true,
            code:'INVENTORY_ALREADY_RUNNING'
        };
    }

    if(!farm?.root?.isConnected||
       typeof game?.subscribe!=='function'||
       typeof ui?.subscribePlayerRuntime!=='function'||
       document.getElementById(ID)||
       document.getElementById(ID+'-style')
    ){

        return {
            success:false,
            code:'INVENTORY_PRECONDITION_FAILED'
        };
    }

    const c={
        running:true,
        farm,
        game,
        ui,
        selection,
        ctx:null,
        node:null,
        body:null,
        open:false,
        filter:'all',
        catalog:null,
        ticket:null,
        error:null,
        signature:null,
        queued:false,
        events:new AbortController()
    };

    controller=c;

    c.schedule=()=>{

        if(!c.running||c.queued)return;

        c.queued=true;

        queueMicrotask(()=>{

            c.queued=false;

            if(!c.running)return;

            try{
                draw(c);
            }catch{
                close(c);
                console.warn('SH3D_INVENTORY_RENDER_FAILED');
            }
        });
    };

    try{

        c.style=el('style',CSS);

        c.style.id=ID+'-style';

        document.head.append(c.style);

        adopt(c);

        c.offAuth=ui.subscribePlayerRuntime(()=>{
            adopt(c);
            c.schedule();
        });

        c.offState=game.subscribe(c.schedule);

        c.observer=new MutationObserver(c.schedule);

        c.observer.observe(farm.root,{
            childList:true
        });

        if(farm.world){

            c.observer.observe(farm.world,{
                childList:true
            });
        }

        farm.root.addEventListener(
            'sh:menu-action',
            e=>{

                if(e.detail?.action!=='inventory')return;

                adopt(c);

                if(!snapshot(c))return;

                if(c.open){
                    close(c);
                    return;
                }

                c.selection?.clearFarmSelection();

                c.open=true;

                draw(c);

                void loadCatalog(c);
            },
            {signal:c.events.signal}
        );

        document.addEventListener(
            'keydown',
            e=>{

                if(c.open&&e.key==='Escape'){
                    e.preventDefault();
                    close(c);
                }
            },
            {signal:c.events.signal}
        );

        return {
            success:true,
            code:'FARM_INVENTORY_READY'
        };

    }catch{

        destroyFarmInventory();

        return {
            success:false,
            code:'FARM_INVENTORY_START_FAILED'
        };
    }
}

export function getFarmInventoryStatus(){

    const c=controller;

    const s=c&&snapshot(c);

    const m=s?model(c,s):null;

    return {
        running:!!c?.running,

        profile:c?.running?PROFILE:null,

        activeOwner:!!s,

        open:!!(
            s&&
            c.node?.isConnected&&
            c.open
        ),

        catalogReady:!!(s&&c.catalog),

        loading:!!(s&&c.ticket),

        error:s?c.error:null,

        filter:s?c.filter:null,

        itemCount:m?.items.length??0,

        totalUnits:m?.total??0,

        items:m?.items??[],

        barn:m?.barn??null,

        silo:m?.silo??null
    };
}

export function destroyFarmInventory(){

    const c=controller;

    if(!c)return;

    c.running=false;

    close(c);

    c.ticket=null;
    c.catalog=null;
    c.ctx=null;

    c.events.abort();

    c.observer?.disconnect();

    c.offAuth?.();
    c.offState?.();

    c.style?.remove();

    controller=null;
}