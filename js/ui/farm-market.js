/** Siam Harvest 3D — 11H-04.07-G-R1 */
import {getSupabaseClient} from '../services/supabase-client.js';

const ID='sh-farm-market';
const MAX=2147483647;

const num=n=>Number.isSafeInteger(n)&&n>=0;

const uuid=s=>typeof s==='string'&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

const fmt=n=>num(n)?n.toLocaleString('th-TH'):'—';

const pause=ms=>new Promise(r=>setTimeout(r,ms));

const quantity=(s,id)=>
    s?.inventory?.find(r=>r.item_id===id)?.quantity??0;

const labels={
    silo:'ยุ้งฉาง',
    barn:'โรงเก็บสินค้า'
};

const errors={
    AUTH_REQUIRED:'กรุณาเข้าสู่เกมใหม่',
    PLAYER_NOT_INITIALIZED:'ยังไม่ได้สร้างผู้เล่น',
    ACCOUNT_NOT_ACTIVE:'บัญชีไม่พร้อมใช้งาน',
    GAME_UNDER_MAINTENANCE:'เกมกำลังปิดปรับปรุง',
    INVALID_REQUEST:'คำขอไม่ถูกต้อง',
    FARM_NOT_FOUND:'ไม่พบฟาร์ม',
    ITEM_NOT_FOUND:'ไม่พบสินค้า',
    ITEM_NOT_AVAILABLE:'สินค้าไม่เปิดให้ขาย',
    ITEM_NOT_SELLABLE:'สินค้านี้ขายไม่ได้',
    ITEM_NOT_IN_INVENTORY:'ไม่มีสินค้านี้ในคลัง',
    INSUFFICIENT_ITEMS:'สินค้าในคลังไม่เพียงพอ',
    INVALID_STORAGE_TYPE:'ประเภทคลังไม่ถูกต้อง',
    WALLET_NOT_FOUND:'ไม่พบกระเป๋าเงิน',
    REQUEST_ID_CONFLICT:'พบคำขอซ้ำที่ไม่ตรงกัน'
};

let controller=null;

function el(tag,text,cls){

    const n=document.createElement(tag);

    if(text!=null)n.textContent=text;

    if(cls)n.className=cls;

    return n;
}

function button(text,fn,disabled=false){

    const b=el('button',text);

    b.type='button';
    b.disabled=disabled;

    b.addEventListener('click',e=>{

        if(e.isTrusted&&!b.disabled)fn(e);
    });

    return b;
}

function current(c){

    const ctx=c.ui.getPlayerRuntimeContext();

    return c.running&&ctx&&c.ui.isPlayerRuntimeCurrent(ctx)
        ?ctx:null;
}

const owned=(c,ctx)=>
    !!ctx&&c.ctx===ctx&&current(c)===ctx;

function active(c){

    return owned(c,c.ctx)&&
        c.farm.context===c.ctx&&
        c.farm.valid(c.ctx)&&
        c.farm.root.isConnected&&
        !!c.farm.view?.canvas?.isConnected;
}

function snapshot(c){

    if(!owned(c,c.ctx))return null;

    const s=c.game.getSnapshot();

    return s?.userId===c.ctx.userId&&
        Array.isArray(s.inventory)&&
        num(s.wallet?.coins)
        ?s:null;
}

function lastSnapshot(c){

    const s=snapshot(c)||c.farm.snapshot;

    return owned(c,c.ctx)&&
        s?.userId===c.ctx.userId&&
        Array.isArray(s.inventory)&&
        num(s.wallet?.coins)
        ?s:null;
}

function idle(c){

    const a=c.actions.getInstantActionStatus();

    return a.running&&
        !a.blocked&&
        !a.busy&&
        !a.queued&&
        !a.dirty&&
        !a.syncing&&
        !a.drag?.strokeActive&&
        !c.game.getStatus().loading&&
        !c.binding.getStatus().loading;
}

function key(ctx){

    return 'SH3D_MARKET_PENDING_V1:'+ctx.userId;
}

function readPending(ctx){

    try{

        const v=JSON.parse(
            sessionStorage.getItem(key(ctx))||'null'
        );

        return v&&
            uuid(v.id)&&
            uuid(v.requestId)&&
            Number.isInteger(v.qty)&&
            v.qty>0&&
            v.qty<=MAX&&
            num(v.price)&&
            v.price>0&&
            num(v.qty*v.price)
            ?v:null;

    }catch{

        return null;
    }
}

function savePending(ctx,p){

    sessionStorage.setItem(
        key(ctx),
        JSON.stringify(p)
    );
}

function removePending(ctx){

    try{

        sessionStorage.removeItem(key(ctx));

    }catch{}
}

function close(c,force=false){

    if(!force&&(c.busy||c.receipt&&!c.synced))return;

    c.node?.remove();

    c.node=null;
    c.body=null;
    c.open=false;
    c.signature=null;

    for(const [n,old] of c.inert){

        n.inert=old;
    }

    c.inert.clear();
}

function adopt(c){

    const ctx=current(c);

    if(c.ctx===ctx)return;

    close(c,true);

    c.ctx=ctx;
    c.catalog=null;
    c.ticket=null;
    c.error='';
    c.selected=null;
    c.qty=1;

    c.pending=ctx?readPending(ctx):null;

    c.busy=false;
    c.receipt=null;
    c.synced=false;

    c.phase=c.pending?'UNCERTAIN':'IDLE';

    c.message=c.pending
        ?'พบรายการที่ยังไม่ยืนยันผล ตรวจสอบด้วย Request ID เดิม'
        :'';

    c.requests=0;
    c.confirmed=0;
    c.syncReads=0;
    c.last=null;
    c.timing=null;
}

function rows(c,s){

    if(!s||!c.catalog)return [];

    return s.inventory.flatMap(r=>{

        const m=c.catalog.get(r.item_id);

        if(!m||!num(r.quantity)||r.quantity===0)return [];

        const max=Math.min(
            r.quantity,
            MAX,
            Math.floor(Number.MAX_SAFE_INTEGER/m.price)
        );

        return max>=1
            ?[{...m,quantity:r.quantity,max}]
            :[];

    }).sort((a,b)=>a.name.localeCompare(b.name,'th'));
}

async function loadCatalog(c){

    const ctx=c.ctx;

    if(!owned(c,ctx)||c.ticket||c.catalog)return;

    const ticket={};

    c.ticket=ticket;
    c.error='';

    c.schedule();

    const valid=()=>
        owned(c,ctx)&&c.ticket===ticket;

    try{

        const client=await getSupabaseClient();

        if(!valid())return;

        const r=await client
            .from('item_master')
            .select(
                'id,item_code,name_th,storage_type,base_sell_price,is_active'
            )
            .order('name_th');

        if(!valid())return;

        if(r.error||!Array.isArray(r.data)){

            throw Error('CATALOG_READ_FAILED');
        }

        const map=new Map();

        for(const m of r.data){

            const price=Number(m.base_sell_price);

            if(

                uuid(m.id)&&

                m.is_active===true&&

                num(price)&&

                price>0&&

                typeof m.name_th==='string'&&

                m.name_th.trim()&&

                ['silo','barn'].includes(m.storage_type)

            ){

                map.set(m.id,{

                    id:m.id,

                    name:m.name_th,

                    price,

                    storage:m.storage_type
                });
            }
        }

        c.catalog=map;

    }catch{

        if(valid()){

            c.error='โหลดราคาสินค้าไม่สำเร็จ';
        }

    }finally{

        if(valid()){

            c.ticket=null;

            c.schedule();
        }
    }
}

function normalizeReceipt(r,p){

    if(

        r?.success!==true||

        r.item_id!==p.id||

        r.sold_quantity!==p.qty||

        !num(r.total_price)||

        r.total_price<=0

    )return null;

    if(r.duplicate_request===true){

        return {

            id:p.id,

            qty:p.qty,

            total:r.total_price,

            duplicate:true
        };
    }

    if(

        r.duplicate_request!==false||

        r.request_id!==p.requestId||

        !num(r.unit_price)||

        r.unit_price<=0||

        r.total_price!==r.unit_price*p.qty||

        !num(r.coins)||

        !num(r.remaining_quantity)||

        !num(r.storage_used)||

        !num(r.storage_capacity)||

        !['silo','barn'].includes(r.storage_type)||

        !Number.isFinite(Date.parse(r.server_time))

    )return null;

    return {

        id:p.id,

        qty:p.qty,

        total:r.total_price,

        unit:r.unit_price,

        coins:r.coins,

        remaining:r.remaining_quantity,

        storage:r.storage_type,

        used:r.storage_used,

        capacity:r.storage_capacity,

        time:Date.parse(r.server_time),

        duplicate:false
    };
}

async function waitIdle(c,ctx,limit=20000){

    const end=performance.now()+limit;

    while(

        owned(c,ctx)&&

        performance.now()<end

    ){

        if(idle(c))return true;

        await pause(100);
    }

    return false;
}

function matches(s,r){

    return !!s&&(

        r.duplicate||

        (

            s.wallet.coins===r.coins&&

            quantity(s,r.id)===r.remaining&&

            s.storage?.[r.storage]?.used===r.used&&

            s.storage?.[r.storage]?.capacity===r.capacity
        )
    );
}

async function refresh(c,ctx,receipt=null){

    // Read authoritative state after selling.
    // Never automatically replay a mutation.

    for(let i=0;i<(receipt?2:1);i++){

        if(!await waitIdle(c,ctx)||!owned(c,ctx)){

            return false;
        }

        c.syncReads++;

        const result=await c.binding.refresh({
            force:true
        });

        if(!owned(c,ctx))return false;

        if(!result?.success)continue;

        c.farm.sync();

        const s=snapshot(c);

        const projected=c.projected.snapshot;

        if(

            !s||

            !projected||

            projected.userId!==ctx.userId||

            !num(s.unixTimestampMs)||

            !idle(c)

        )continue;

        if(

            receipt?.time&&

            s.unixTimestampMs<receipt.time

        )continue;

        if(

            projected.wallet.coins!==s.wallet.coins||

            JSON.stringify(projected.inventory)!==
                JSON.stringify(s.inventory)

        )continue;

        if(receipt&&!matches(s,receipt)&&i===0){

            continue;
        }

        c.synced=true;

        if(receipt){

            c.phase='SYNCED';

            c.message=
                'ขายสำเร็จ +'+fmt(receipt.total)+' Coins'+

                (!matches(s,receipt)
                    ?' • มียอดล่าสุดเปลี่ยนเพิ่มเติม'
                    :'');
        }

        return true;
    }

    return false;
}

async function refreshOnly(c){

    const ctx=c.ctx;

    if(c.busy||!owned(c,ctx))return;

    c.busy=true;

    c.schedule();

    try{

        const ok=await refresh(

            c,

            ctx,

            c.receipt&&!c.synced
                ?c.receipt
                :null
        );

        if(owned(c,ctx)&&!ok){

            c.message=c.receipt

                ?'ขายสำเร็จแล้ว แต่ยังอัปเดตยอดไม่ได้ กรุณาตรวจสอบยอดใหม่'

                :'อัปเดตข้อมูลไม่สำเร็จ ลองใหม่';
        }

    }catch{

        if(owned(c,ctx)){

            c.message='อัปเดตข้อมูลไม่สำเร็จ ลองใหม่';
        }

    }finally{

        if(owned(c,ctx)){

            c.busy=false;

            c.schedule();
        }
    }
}

async function sell(c,retry=false){

    const ctx=c.ctx;

    if(

        !active(c)||

        c.busy||

        !idle(c)||

        !owned(c,ctx)||

        (c.receipt&&!c.synced)||

        (!retry&&c.pending)

    )return;

    let p=c.pending;

    if(!retry){

        const s=snapshot(c);

        const m=rows(c,s).find(
            x=>x.id===c.selected
        );

        if(

            !m||

            !Number.isInteger(c.qty)||

            c.qty<1||

            c.qty>m.max

        )return;

        p={

            id:m.id,

            qty:c.qty,

            price:m.price,

            requestId:crypto.randomUUID()
        };
    }

    if(!p)return;

    c.busy=true;
    c.phase='SENDING';
    c.message='';
    c.synced=false;
    c.receipt=null;

    const started=performance.now();

    let dispatched=false;

    c.schedule();

    try{

        const client=await getSupabaseClient();

        if(!owned(c,ctx))return;

        const session=await client.auth.getSession();

        if(!owned(c,ctx))return;

        if(

            session.error||

            session.data?.session?.user?.id!==ctx.userId

        ){

            throw Error('SESSION_MISMATCH');
        }

        if(

            !await waitIdle(c,ctx)||

            !active(c)||

            !owned(c,ctx)

        ){

            throw Error('FARM_BUSY');
        }

        if(!retry){

            const m=rows(c,snapshot(c)).find(

                x=>x.id===p.id
            );

            if(

                !m||

                p.qty>m.max||

                m.price!==p.price

            ){

                throw Error('STOCK_CHANGED');
            }

            savePending(ctx,p);

            c.pending=p;
        }

        dispatched=true;

        c.requests++;

        const rpcStart=performance.now();

        const {data,error}=await client.rpc(

            'sell_item',

            {

                p_item_id:p.id,

                p_quantity:p.qty,

                p_request_id:p.requestId
            }
        );

        const rpcMs=performance.now()-rpcStart;

        if(!owned(c,ctx))return;

        if(error){

            if(

                !retry&&

                error.code==='P0001'&&

                Object.hasOwn(errors,error.message)&&

                error.message!=='REQUEST_ID_CONFLICT'

            ){

                removePending(ctx);

                c.pending=null;

                c.phase='REJECTED';

                c.message=errors[error.message];

                return;
            }

            throw Error('SELL_RESULT_UNCERTAIN');
        }

        const r=normalizeReceipt(data,p);

        if(!r){

            throw Error('SELL_RECEIPT_INVALID');
        }

        removePending(ctx);

        c.pending=null;

        c.receipt=r;

        c.confirmed++;

        c.last={

            ...r,

            requestId:p.requestId
        };

        c.phase='CONFIRMED';

        c.message='ขายสำเร็จ +'+fmt(r.total)+' Coins';

        c.timing={

            rpcMs,

            confirmedMs:performance.now()-started
        };

        // Display the confirmed receipt before full-state sync.

        c.schedule();

        let ok=false;

        try{

            ok=await refresh(c,ctx,r);

        }catch{}

        if(!owned(c,ctx))return;

        if(!ok){

            c.phase='SYNC_ERROR';

            c.message=
                'ขายสำเร็จแล้ว +'+fmt(r.total)+
                ' Coins • กรุณาตรวจสอบยอดใหม่';
        }

        c.timing.totalMs=performance.now()-started;

    }catch{

        if(owned(c,ctx)){

            c.phase=c.pending
                ?'UNCERTAIN'
                :'REJECTED';

            c.message=c.pending

                ?'ผลการขายยังไม่แน่นอน ตรวจสอบด้วยคำขอเดิมเท่านั้น'

                :dispatched

                    ?'ไม่สามารถยืนยันผล'

                    :'ยังไม่ได้ส่งคำสั่งขาย กรุณาตรวจสอบข้อมูล';
        }

    }finally{

        if(owned(c,ctx)){

            c.busy=false;

            c.schedule();
        }
    }
}

const CSS=`

#${ID}{
    position:absolute;
    inset:0;
    z-index:1100;
    display:flex;
    align-items:center;
    justify-content:center;
    padding:12px;
    background:#17241888;
    box-sizing:border-box
}

#${ID} .shm-box{
    width:min(460px,100%);
    max-height:90%;
    overflow:auto;
    background:#f8edcf;
    color:#523b22;
    border:2px solid #ad8950;
    border-radius:16px;
    padding:16px;
    box-sizing:border-box;
    box-shadow:0 5px 0 #74532c,0 12px 30px #0005;
    touch-action:pan-y;
    overscroll-behavior:contain
}

#${ID} button{
    min-height:44px;
    font:inherit;
    color:#523b22;
    background:#fff6de;
    border:1px solid #bda276;
    border-radius:8px;
    padding:7px 10px;
    cursor:pointer
}

#${ID} button:disabled{
    opacity:.5;
    cursor:default
}

#${ID} .shm-head,
#${ID} .shm-row,
#${ID} .shm-qty{
    display:flex;
    align-items:center;
    justify-content:space-between;
    gap:8px;
    margin-bottom:8px
}

#${ID} .shm-row{
    width:100%;
    text-align:left
}

#${ID} .shm-row[aria-pressed=true]{
    background:#e2edc3;
    border-color:#698b46
}

#${ID} .shm-coin{
    background:#e9dfb8;
    border-radius:8px;
    padding:9px;
    margin:8px 0
}

#${ID} .shm-detail{
    background:#eee2bd;
    border-radius:10px;
    padding:10px;
    margin-top:10px
}

#${ID} .shm-sell{
    width:100%;
    background:#4c7436;
    color:white;
    font-weight:700;
    border-color:#365628
}

#${ID} .shm-message{
    color:#365628;
    font-weight:700;
    margin:10px 0;
    overflow-wrap:anywhere
}

#${ID} small{
    display:block;
    font-size:12px;
    color:#765f41;
    margin:5px 0
}

`;

function mount(c){

    const overlay=el('div');

    overlay.id=ID;

    const box=el('section',null,'shm-box');

    box.setAttribute('role','dialog');

    box.setAttribute('aria-modal','true');

    box.setAttribute('aria-label','ตลาด');

    box.tabIndex=-1;

    c.body=el('div');

    box.append(c.body);

    overlay.append(box);

    overlay.addEventListener('click',e=>{

        if(e.target===overlay)close(c);
    });

    c.node=overlay;

    c.farm.root.append(overlay);

    box.focus?.();
}

function draw(c){

    adopt(c);

    if(!c.open)return;

    if(!owned(c,c.ctx)){

        close(c,true);

        return;
    }

    if(!c.node?.isConnected){

        c.signature=null;

        mount(c);
    }

    // Suspend interaction with other farm controls.

    for(const n of c.farm.root.children){

        if(n!==c.node&&!c.inert.has(n)){

            c.inert.set(n,!!n.inert);

            n.inert=true;
        }
    }

    const s=lastSnapshot(c);

    const r=c.receipt&&!c.synced
        ?c.receipt:null;

    const items=rows(c,s).map(m=>{

        if(r?.id!==m.id||!num(r.remaining))return m;

        return {

            ...m,

            quantity:r.remaining,

            max:Math.min(m.max,r.remaining)
        };

    }).filter(m=>m.quantity>0);

    let item=items.find(

        x=>x.id===c.selected
    );

    if(!item){

        item=items[0];

        c.selected=item?.id??null;

        c.qty=1;
    }

    if(item){

        c.qty=Math.max(

            1,

            Math.min(item.max,c.qty)
        );
    }

    const ready=

        active(c)&&

        !!snapshot(c)&&

        idle(c);

    const locked=

        c.busy||

        !!c.pending||

        !!r;

    const coins=r&&num(r.coins)

        ?r.coins

        :s?.wallet.coins;

    const signature=JSON.stringify([

        items,

        c.selected,

        c.qty,

        coins,

        ready,

        locked,

        c.busy,

        c.phase,

        c.message,

        c.error,

        !!c.catalog,

        !!c.ticket,

        c.pending,

        r
    ]);

    if(signature===c.signature)return;

    c.signature=signature;

    const content=el('div');

    const head=el('div',null,'shm-head');

    head.append(

        el('strong','ตลาดผลผลิต'),

        button(
            '✕',
            ()=>close(c),
            c.busy||!!r
        )
    );

    content.append(

        head,

        el('div','Coins: '+fmt(coins),'shm-coin')
    );

    if(c.message){

        content.append(

            el('div',c.message,'shm-message')
        );
    }

    if(c.pending&&!c.busy){

        content.append(

            el(
                'small',
                'รายการเดิม: '+fmt(c.pending.qty)+
                ' หน่วย • ประมาณ '+
                fmt(c.pending.price*c.pending.qty)+' Coins'
            ),

            el(
                'small',
                'หากยังไม่สำเร็จ การส่งคำขอเดิมจะขายจริง แต่จะไม่หักซ้ำหากสำเร็จแล้ว'
            ),

            button(

                'ส่งคำขอขายเดิมอีกครั้ง',

                ()=>void sell(c,true),

                !active(c)||!idle(c)
            )
        );
    }

    if(r&&!c.busy){

        content.append(

            button(
                'ตรวจสอบยอดใหม่',
                ()=>void refreshOnly(c)
            )
        );
    }

    if(c.ticket){

        content.append(

            el('small','กำลังโหลดราคาสินค้า')
        );
    }

    if(c.error){

        content.append(

            el('small',c.error),

            button(
                'โหลดราคาใหม่',
                ()=>void loadCatalog(c),
                locked
            )
        );
    }

    if((!ready||c.phase==='REJECTED')&&!locked){

        content.append(

            button(

                'อัปเดตข้อมูล',

                ()=>void refreshOnly(c),

                !idle(c)
            )
        );
    }

    if(!items.length&&c.catalog){

        content.append(

            el('small','ไม่มีสินค้าที่ขายได้')
        );
    }

    for(const m of items){

        const b=button('',()=>{

            c.selected=m.id;

            c.qty=1;

            draw(c);

        },locked);

        b.className='shm-row';

        b.setAttribute(

            'aria-pressed',

            String(m.id===c.selected)
        );

        const name=el('span',m.name);

        name.append(

            el(
                'small',
                labels[m.storage]+
                ' • มี '+fmt(m.quantity)+' หน่วย'
            )
        );

        b.append(

            name,

            el('strong',fmt(m.price)+' Coins')
        );

        content.append(b);
    }

    if(item){

        const box=el('div',null,'shm-detail');

        const q=el('div',null,'shm-qty');

        q.append(

            button('−',()=>{

                c.qty--;

                draw(c);

            },locked||c.qty<=1),

            el(
                'strong',
                fmt(c.qty)+' / '+fmt(item.quantity)
            ),

            button('+',()=>{

                c.qty++;

                draw(c);

            },locked||c.qty>=item.max),

            button('ทั้งหมด',()=>{

                c.qty=item.max;

                draw(c);

            },locked)
        );

        const send=button(

            c.phase==='SENDING'

                ?'กำลังขาย…'

                :'ขาย • +'+fmt(item.price*c.qty)+' Coins',

            ()=>void sell(c),

            locked||!ready||!c.catalog
        );

        send.id='sh-market-sell';

        send.className='shm-sell';

        box.append(

            el('strong',item.name),

            q,

            el(
                'small',
                'ราคาประเมินจากข้อมูลสินค้าปัจจุบัน'
            ),

            send
        );

        content.append(box);
    }

    c.body.replaceChildren(content);
}

export function initializeFarmMarket(

    farm,

    game,

    ui,

    binding,

    actions,

    projected,

    selection

){

    if(controller?.running){

        return {

            success:true,

            code:'MARKET_ALREADY_RUNNING'
        };
    }

    if(

        !farm?.root?.isConnected||

        typeof game?.getSnapshot!=='function'||

        typeof binding?.refresh!=='function'||

        typeof binding?.getStatus!=='function'||

        typeof actions?.getInstantActionStatus!=='function'||

        document.getElementById(ID)||

        document.getElementById(ID+'-style')

    ){

        return {

            success:false,

            code:'MARKET_PRECONDITION_FAILED'
        };
    }

    const c={

        running:true,

        farm,

        game,

        ui,

        binding,

        actions,

        projected,

        selection,

        ctx:null,

        open:false,

        node:null,

        body:null,

        signature:null,

        inert:new Map(),

        catalog:null,

        ticket:null,

        error:'',

        selected:null,

        qty:1,

        busy:false,

        pending:null,

        receipt:null,

        synced:false,

        phase:'IDLE',

        message:'',

        requests:0,

        confirmed:0,

        syncReads:0,

        last:null,

        timing:null,

        events:new AbortController(),

        queued:false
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

                console.warn('SH3D_MARKET_RENDER_FAILED');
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

        c.observer.observe(

            farm.root,

            {childList:true}
        );

        farm.root.addEventListener(

            'sh:menu-action',

            e=>{

                if(e.detail?.action!=='market')return;

                adopt(c);

                if(!active(c))return;

                if(c.open){

                    close(c);

                    return;
                }

                if(document.getElementById('sh-farm-inventory')){

                    return;
                }

                selection.clearFarmSelection();

                c.open=true;

                draw(c);

                void loadCatalog(c);

                if(!snapshot(c)&&!c.pending&&idle(c)){

                    void refreshOnly(c);
                }
            },

            {signal:c.events.signal}
        );

        document.addEventListener(

            'keydown',

            e=>{

                if(!c.open)return;

                if(e.key==='Escape'){

                    e.preventDefault();

                    close(c);

                }else if(

                    e.key==='Tab'&&

                    !c.node?.contains(document.activeElement)

                ){

                    e.preventDefault();

                    c.node?.querySelector('section')?.focus();
                }
            },

            {signal:c.events.signal}
        );

        c.timer=setInterval(()=>{

            if(c.open)c.schedule();

        },250);

        return {

            success:true,

            code:'FARM_MARKET_READY'
        };

    }catch{

        destroyFarmMarket();

        return {

            success:false,

            code:'MARKET_START_FAILED'
        };
    }
}

export function getFarmMarketStatus(){

    const c=controller;

    if(!c){

        return {

            running:false,

            open:false
        };
    }

    adopt(c);

    const s=lastSnapshot(c);

    const valid=owned(c,c.ctx);

    return {

        running:c.running,

        open:valid&&c.open,

        activeOwner:valid,

        catalogReady:valid&&!!c.catalog,

        phase:c.phase,

        busy:c.busy,

        pending:!!c.pending,

        synced:c.synced,

        requests:c.requests,

        confirmed:c.confirmed,

        syncReads:c.syncReads,

        coins:s?.wallet.coins??null,

        items:valid?rows(c,s):[],

        selected:c.selected,

        quantity:c.qty,

        last:c.last?{...c.last}:null,

        timing:c.timing?{...c.timing}:null
    };
}

export function destroyFarmMarket(){

    const c=controller;

    if(!c)return;

    c.running=false;

    close(c,true);

    c.events.abort();

    clearInterval(c.timer);

    c.observer?.disconnect();

    c.offAuth?.();

    c.offState?.();

    c.style?.remove();

    controller=null;
}