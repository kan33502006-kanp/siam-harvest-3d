/** Siam Harvest 3D — 11H-04.07-H-R2 */
import {getSupabaseClient} from '../services/supabase-client.js';

let c=null;
const ID='sh-farm-progression', FX='sh-level-up-effect';
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const fmt=n=>n.toLocaleString('th-TH');

const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(cls)n.className=cls;
    return n;
};

const current=s=>{
    const x=s.ui.getPlayerRuntimeContext();
    return s.running&&x&&s.ui.isPlayerRuntimeCurrent(x)?x:null;
};

function close(s){
    s.panel?.remove();
    s.panel=null;
    s.badge.setAttribute('aria-expanded','false');
}

function clearEffect(s){
    clearTimeout(s.timer);
    s.timer=null;
    s.fx?.remove();
    s.fx=null;
}

function adopt(s){
    const ctx=current(s);

    if(ctx!==s.ctx){

        close(s);
        clearEffect(s);

        s.ctx=ctx;
        s.last=null;
        s.high=0;
        s.catalog=null;
        s.ticket=null;
        s.error=null;
        s.up=null;
        s.events=0;
        s.reads=0;

    }

    return ctx;
}

function confirmed(s){

    const ctx=adopt(s);

    const v=s.game.getSnapshot();

    const p=v?.profile;

    if(
        !ctx||
        v?.userId!==ctx.userId||
        p?.userId!==ctx.userId||
        !integer(p.level)||
        p.level<1||
        !integer(p.exp)||
        !integer(v.wallet?.coins)||
        !integer(v.wallet?.gems)||
        !integer(v.unixTimestampMs)
    )return null;

    return {

        level:p.level,
        exp:p.exp,
        coins:v.wallet.coins,
        gems:v.wallet.gems,
        time:v.unixTimestampMs

    };

}

function unlocked(s,from,to){

    return (s.catalog||[]).filter(
        r=>r.level>from&&r.level<=to
    );

}

function renderEffect(s){

    if(!s.fx||!s.up)return;

    const rows=unlocked(s,s.up.from,s.up.to);

    s.fx.querySelector('.shp-unlocks').textContent=
        rows.length
            ?'ปลดล็อก: '+rows.map(r=>r.name).join(' · ')
            :'';

}

function celebrate(s,from,to){

    clearEffect(s);

    s.events++;

    s.up={from,to};

    if(
        s.farm.context===s.ctx&&
        s.farm.valid(s.ctx)&&
        s.farm.view?.canvas?.isConnected
    ){

        const f=node('div');

        f.id=FX;

        f.setAttribute('role','status');

        f.append(

            node('div','✦  LEVEL UP  ✦','shp-kicker'),

            node('strong','Level '+to),

            node('div','','shp-unlocks')

        );

        s.farm.root.append(f);

        s.fx=f;

        renderEffect(s);

        s.timer=setTimeout(
            ()=>clearEffect(s),
            4200
        );

    }

    void loadCatalog(s);

}

function observe(s){

    const next=confirmed(s);

    if(!next)return;

    if(
        s.last&&(
            next.time<s.last.time||
            Object.keys(next).every(
                k=>next[k]===s.last[k]
            )
        )
    )return;

    const old=s.high;

    s.last=next;

    s.high=Math.max(s.high,next.level);

    if(old>0&&next.level>old){

        celebrate(s,old,next.level);

    }

    render(s);

}

async function loadCatalog(s){

    if(
        !s.ctx||
        !s.last||
        s.catalog||
        s.ticket
    )return;

    const ctx=s.ctx;

    const ticket={};

    s.ticket=ticket;

    s.error=null;

    const valid=()=>

        current(s)===ctx&&

        s.ctx===ctx&&

        s.ticket===ticket;

    render(s);

    try{

        const client=await getSupabaseClient();

        if(!valid())return;

        s.reads++;

        const {data,error}=await client

            .from('crop_master')

            .select(
                'crop_code,name_th,seed_price,grow_time_seconds,harvest_quantity,exp_reward,unlock_level,is_active'
            )

            .eq('is_active',true)

            .order('unlock_level')

            .order('crop_code');

        if(!valid())return;

        if(error){

            throw Error('CROP_CATALOG_READ_FAILED');

        }

        s.catalog=s.picker.normalizeCropCatalog(data);

    }catch{

        if(valid()){

            s.error='CROP_CATALOG_READ_FAILED';

        }

    }finally{

        if(valid()){

            s.ticket=null;

            render(s);

            renderEffect(s);

        }

    }

}

function render(s){

    if(!s.panel||!s.last)return;

    const v=s.last;

    const body=s.panel.querySelector('.shp-body');

    const rows=s.catalog;

    body.replaceChildren(

        node(
            'strong',
            'Level '+v.level+'  ·  '+fmt(v.exp)+' EXP สะสม',
            'shp-level'
        ),

        node(
            'small',
            'ข้อมูลล่าสุดที่ยืนยันจากเซิร์ฟเวอร์'
        )

    );

    if(s.ticket){

        body.append(

            node('p','กำลังอ่านรายการพืช…')

        );

        return;

    }

    if(s.error){

        const b=node('button','ลองใหม่');

        b.type='button';

        b.addEventListener(
            'click',
            ()=>void loadCatalog(s)
        );

        body.append(

            node('p','อ่านรายการพืชไม่สำเร็จ'),

            b

        );

        return;

    }

    if(!rows)return;

    const next=rows.find(
        r=>r.level>v.level
    );

    body.append(

        node(
            'h4',
            next
                ?'ปลดล็อกถัดไป · Level '+next.level
                :'ปลดล็อกพืชครบแล้ว'
        )

    );

    if(next){

        body.append(

            node(
                'p',
                rows
                    .filter(r=>r.level===next.level)
                    .map(r=>r.name)
                    .join(' · ')
            )

        );

    }

    body.append(
        node('h4','เมล็ดพันธุ์ทั้งหมด')
    );

    for(const r of rows){

        const free=v.level>=r.level;

        const row=node(

            'div',

            undefined,

            'shp-row'+(free?'':' shp-locked')

        );

        row.append(

            node('span',r.name),

            node(
                'small',
                free
                    ?'ปลดล็อกแล้ว · '+fmt(r.price)+' Coins'
                    :'Level '+r.level
            )

        );

        body.append(row);

    }

}

function open(s){

    observe(s);

    if(
        !s.last||
        !s.ctx||
        s.farm.context!==s.ctx||
        !s.farm.valid(s.ctx)||
        !s.farm.view?.canvas?.isConnected
    )return;

    if(s.panel){

        close(s);

        return;

    }

    const p=node('section');

    p.id=ID;

    p.setAttribute(
        'aria-label',
        'ความก้าวหน้าฟาร์ม'
    );

    const head=node('header');

    const b=node('button','✕');

    b.type='button';

    b.setAttribute('aria-label','ปิด');

    b.addEventListener(
        'click',
        ()=>close(s)
    );

    head.append(

        node('strong','ความก้าวหน้าฟาร์ม'),

        b

    );

    p.append(

        head,

        node(
            'div',
            undefined,
            'shp-body'
        )

    );

    s.farm.root.append(p);

    s.panel=p;

    s.badge.setAttribute(
        'aria-expanded',
        'true'
    );

    render(s);

    void loadCatalog(s);

}

const CSS=`

.sh-level[aria-controls="${ID}"]{

    cursor:pointer;

}

.sh-level[aria-controls="${ID}"]:focus-visible{

    outline:2px solid #fff2a0;

}

#${ID}{

    position:absolute;
    top:114px;
    left:12px;
    z-index:85;

    width:min(330px,calc(100% - 24px));

    box-sizing:border-box;

    max-height:52%;

    overflow:auto;

    overscroll-behavior:contain;

    touch-action:pan-y;

    background:#f7ebcd;
    color:#513717;

    border:1px solid #ba9353;

    border-radius:14px;

    box-shadow:0 4px 12px #39280c55;

    padding:12px;

    font-size:13px;

}

#${ID} header{

    display:flex;

    align-items:center;

    justify-content:space-between;

    gap:8px;

    border-bottom:1px solid #d6bc89;

    padding-bottom:6px;

}

#${ID} button{

    border:1px solid #b9975d;

    background:#fff6df;

    color:#513717;

    border-radius:7px;

    padding:6px 12px;

    min-height:34px;

    cursor:pointer;

}

#${ID} .shp-body{

    padding-top:8px;

}

#${ID} .shp-level{

    display:block;

    color:#426332;

    font-size:19px;

}

#${ID} small{

    color:#785e3d;

    font-size:11px;

}

#${ID} h4{

    margin:10px 0 5px;

}

#${ID} p{

    margin:4px 0;

}

#${ID} .shp-row{

    display:flex;

    align-items:center;

    justify-content:space-between;

    gap:6px;

    border-top:1px solid #ddcda7;

    padding:8px 0;

}

#${ID} .shp-locked{

    opacity:.65;

}

#${FX}{

    position:absolute;

    top:23%;

    left:50%;

    transform:translateX(-50%);

    width:max-content;

    max-width:84%;

    z-index:90;

    pointer-events:none;

    text-align:center;

    padding:12px 22px;

    color:#ffefaa;

    background:#51391ee8;

    border:2px solid #edca70;

    border-radius:16px;

    box-shadow:0 0 26px #ffe08e99;

    font-weight:700;

    animation:sh-level-rise .45s ease-out both;

}

#${FX} strong{

    display:block;

    font-size:34px;

    line-height:1.2;

}

#${FX} .shp-kicker{

    font-size:13px;

    letter-spacing:.12em;

}

#${FX} .shp-unlocks{

    font-size:12px;

    margin-top:5px;

}

@keyframes sh-level-rise{

    from{

        opacity:0;

        transform:
            translate(-50%,14px)
            scale(.85);

    }

    to{

        opacity:1;

        transform:
            translate(-50%,0)
            scale(1);

    }

}

@media(prefers-reduced-motion:reduce){

    #${FX}{

        animation:none;

    }

}

@media(max-height:450px){

    #${ID}{

        top:84px;

        max-height:57%;

    }

}

`;

export function initializeFarmProgression(
    farm,game,ui,picker
){

    if(c?.running){

        return {

            success:true,

            code:'FARM_PROGRESSION_ALREADY_RUNNING'

        };

    }

    const badge=farm?.root?.querySelector('.sh-level');

    if(
        !badge||
        typeof game?.subscribe!=='function'||
        typeof picker?.normalizeCropCatalog!=='function'
    ){

        return {

            success:false,

            code:'PROGRESSION_CONTRACT_MISSING'

        };

    }

    const s={

        running:true,

        farm,
        game,
        ui,
        picker,
        badge,

        ctx:null,
        last:null,
        high:0,
        catalog:null,
        ticket:null,
        error:null,

        panel:null,
        fx:null,
        timer:null,
        up:null,

        events:0,
        reads:0,

        controller:new AbortController()

    };

    c=s;

    s.oldAttrs=new Map(

        [

            'role',

            'tabindex',

            'aria-label',

            'aria-controls',

            'aria-expanded'

        ].map(k=>[k,badge.getAttribute(k)])

    );

    badge.setAttribute('role','button');

    badge.setAttribute('tabindex','0');

    badge.setAttribute(
        'aria-label',
        'ดูความก้าวหน้าฟาร์ม'
    );

    badge.setAttribute(
        'aria-controls',
        ID
    );

    badge.setAttribute(
        'aria-expanded',
        'false'
    );

    const opts={

        signal:s.controller.signal

    };

    badge.addEventListener(

        'click',

        ()=>open(s),

        opts

    );

    badge.addEventListener(

        'keydown',

        e=>{

            if(e.key==='Enter'||e.key===' '){

                e.preventDefault();

                open(s);

            }

        },

        opts

    );

    farm.root.addEventListener(

        'pointerdown',

        e=>{

            if(
                s.panel&&
                !s.panel.contains(e.target)&&
                !badge.contains(e.target)
            ){

                close(s);

            }

        },

        {...opts,capture:true}

    );

    farm.root.addEventListener(

        'sh:menu-action',

        ()=>close(s),

        opts

    );

    s.style=node('style',CSS);

    document.head.append(s.style);

    s.offState=game.subscribe(
        ()=>observe(s)
    );

    s.offAuth=ui.subscribePlayerRuntime(
        ()=>observe(s)
    );

    observe(s);

    return {

        success:true,

        code:'FARM_PROGRESSION_READY'

    };

}

export function getFarmProgressionStatus(){

    if(!c?.running)return {running:false};

    observe(c);

    const s=c;

    const v=s.last;

    return {

        running:true,

        activeOwner:!!s.ctx&&!!v,

        open:!!s.panel,

        catalogReady:!!s.catalog,

        catalogReads:s.reads,

        level:v?.level??null,

        exp:v?.exp??null,

        coins:v?.coins??null,

        gems:v?.gems??null,

        levelUpEvents:s.events,

        lastLevelUp:s.up?{...s.up}:null,

        effectVisible:!!s.fx,

        error:s.error,

        crops:v

            ?(s.catalog||[]).map(r=>({

                code:r.code,

                name:r.name,

                price:r.price,

                level:r.level,

                unlocked:v.level>=r.level

            }))

            :[]

    };

}

export function destroyFarmProgression(){

    if(!c)return;

    const s=c;

    s.running=false;

    adopt(s);

    close(s);

    clearEffect(s);

    s.controller.abort();

    s.offState?.();

    s.offAuth?.();

    s.style.remove();

    for(const [k,v] of s.oldAttrs){

        if(v===null){

            s.badge.removeAttribute(k);

        }else{

            s.badge.setAttribute(k,v);

        }

    }

    c=null;

}