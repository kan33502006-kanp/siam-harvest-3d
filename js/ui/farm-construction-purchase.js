/** Siam Harvest 3D — 12D-02C-03: construction transaction and recovery */

import {getSupabaseClient} from '../services/supabase-client.js';

const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const nat=n=>Number.isSafeInteger(n)&&n>=0;

const keys=[
    'p_building_id',
    'p_grid_x',
    'p_grid_z',
    'p_rotation',
    'p_expected_price',
    'p_request_id'
];

const prefix='SH3D_CONSTRUCTION_PENDING_V1:';

const validRequest=p=>!!(
    p&&
    uuid(p.p_building_id)&&
    uuid(p.p_request_id)&&
    nat(p.p_grid_x)&&
    p.p_grid_x<256&&
    nat(p.p_grid_z)&&
    p.p_grid_z<256&&
    [0,90,180,270].includes(p.p_rotation)&&
    nat(p.p_expected_price)&&
    p.p_expected_price>0
);

const copyRequest=p=>

    Object.fromEntries(keys.map(k=>[k,p[k]]));

const same=(a,b)=>

    keys.every(k=>a?.[k]===b?.[k]);

const errors={

    AUTH_REQUIRED:'กรุณาเข้าสู่เกมใหม่',

    PLAYER_NOT_INITIALIZED:'ยังไม่ได้สร้างผู้เล่น',

    ACCOUNT_NOT_ACTIVE:'บัญชีไม่พร้อมใช้งาน',

    GAME_UNDER_MAINTENANCE:'เกมกำลังปิดปรับปรุง',

    INVALID_REQUEST:'คำขอไม่ถูกต้อง',

    FARM_NOT_FOUND:'ไม่พบฟาร์ม',

    BUILDING_NOT_FOUND:'ไม่พบอาคาร',

    BUILDING_NOT_AVAILABLE:'อาคารไม่เปิดขาย',

    STARTER_BUILDING_NOT_FOR_SALE:'อาคารเริ่มต้นไม่เปิดขาย',

    BUILDING_PRICE_CHANGED:'ราคาเปลี่ยนแปลง กรุณารีเฟรชเกม',

    INVALID_BUILDING_MASTER:'ข้อมูลอาคารผิดพลาด',

    STORAGE_BUILDING_NOT_SUPPORTED_YET:'อาคารประเภทนี้ยังไม่รองรับ',

    BUILDING_LEVEL_LOCKED:'ยังไม่ถึง Level ที่กำหนด',

    UNSUPPORTED_FARM_SIZE:'ขนาดฟาร์มยังไม่รองรับ',

    BUILDING_OUT_OF_BOUNDS:'ตำแหน่งอยู่นอกเขตฟาร์ม',

    FARM_OBJECT_LIMIT_REACHED:'ฟาร์มมีสิ่งปลูกสร้างถึงขีดจำกัด',

    BUILDING_PLOT_COLLISION:'ตำแหน่งทับแปลง',

    BUILDING_COLLISION:'ตำแหน่งทับอาคาร',

    WALLET_NOT_FOUND:'ไม่พบกระเป๋าเงิน',

    INSUFFICIENT_COINS:'Coins ไม่เพียงพอ'

};

// ==========================================
// RPC RECEIPT VALIDATION
// ==========================================

export function normalizeConstructionReceipt(r,p){

    if(

        !validRequest(p)||

        r?.success!==true||

        typeof r.duplicate_request!=='boolean'||

        !uuid(r.building_instance_id)||

        r.building_id!==p.p_building_id||

        r.request_id!==p.p_request_id||

        r.charged_coins!==p.p_expected_price||

        !nat(r.coins_after)||

        !Number.isFinite(Date.parse(r.server_time))

    )return null;

    if(!r.duplicate_request&&(

        r.grid_x!==p.p_grid_x||

        r.grid_z!==p.p_grid_z||

        r.rotation!==p.p_rotation||

        !['constructing','active'].includes(r.status)||

        !Number.isFinite(

            Date.parse(r.construction_started_at)

        )||

        !Number.isFinite(

            Date.parse(r.construction_ready_at)

        )

    ))return null;

    return {

        success:true,

        duplicate_request:r.duplicate_request,

        building_instance_id:r.building_instance_id,

        building_id:r.building_id,

        charged_coins:r.charged_coins,

        coins_after:r.coins_after,

        request_id:r.request_id,

        server_time:r.server_time,

        grid_x:r.grid_x,

        grid_z:r.grid_z,

        rotation:r.rotation,

        status:r.status,

        construction_started_at:r.construction_started_at,

        construction_ready_at:r.construction_ready_at

    };

}

// ==========================================
// WALLET TRANSACTION RECOVERY
// ==========================================

export function receiptFromLedger(row,p,owner){

    if(

        !validRequest(p)||

        !row||

        row.user_id!==owner||

        row.request_id!==p.p_request_id||

        row.transaction_type!=='construct_building'||

        row.currency!=='coins'||

        Number(row.amount)!==-p.p_expected_price

    )return null;

    let d;

    try{

        d=JSON.parse(row.description);

    }catch{

        return null;

    }

    if(

        !d||

        d.building_id!==p.p_building_id||

        d.grid_x!==p.p_grid_x||

        d.grid_z!==p.p_grid_z||

        d.rotation!==p.p_rotation||

        d.expected_price!==p.p_expected_price

    )return null;

    return normalizeConstructionReceipt({

        success:true,

        duplicate_request:true,

        building_instance_id:row.reference_id,

        building_id:p.p_building_id,

        charged_coins:-Number(row.amount),

        coins_after:Number(row.balance_after),

        request_id:row.request_id,

        server_time:row.created_at

    },p);

}

function hasBuilding(s,p,r,owner){

    return s?.userId===owner&&

        Array.isArray(s.buildings)&&

        nat(s.wallet?.coins)&&

        s.buildings.some(b=>

            b.id===r.building_instance_id&&

            b.buildingId===p.p_building_id&&

            b.x===p.p_grid_x&&

            b.z===p.p_grid_z&&

            b.rotation===p.p_rotation

        );

}

// ==========================================
// REQUEST TIMEOUT
// ==========================================

async function bounded(builder,ms=15000){

    const controller=new AbortController();

    let timer;

    try{

        const task=

            typeof builder?.abortSignal==='function'

            ?builder.abortSignal(controller.signal)

            :builder;

        return await Promise.race([

            Promise.resolve(task),

            new Promise((_,reject)=>{

                timer=setTimeout(()=>{

                    controller.abort();

                    reject(Error('TIMEOUT'));

                },ms);

            })

        ]);

    }finally{

        clearTimeout(timer);

    }

}

// ==========================================
// CONSTRUCTION PURCHASE CONTROLLER
// ==========================================

export function createConstructionPurchase({

    farm,

    game,

    ui,

    binding,

    actions,

    validate,

    onChange=()=>{},

    getClient=getSupabaseClient,

    storage={

        getItem:k=>globalThis.localStorage.getItem(k),

        setItem:(k,v)=>globalThis.localStorage.setItem(k,v),

        removeItem:k=>globalThis.localStorage.removeItem(k)

    },

    locks=globalThis.navigator?.locks

}){

    let ctx=null,

        epoch=0,

        dead=false,

        busy=false,

        pending=null,

        storageError=false,

        phase='IDLE',

        message='',

        requests=0,

        confirmed=0,

        reads=0;

    const notify=()=>{

        if(!dead)onChange();

    };

    const current=()=>{

        const x=ui.getPlayerRuntimeContext();

        return !dead&&x&&uuid(x.userId)&&

            ui.isPlayerRuntimeCurrent(x)

            ?x:null;

    };

    const key=x=>prefix+x.userId;

    const owns=(x,e)=>

        !dead&&

        ctx===x&&

        epoch===e&&

        current()===x;

    // ======================================
    // PERSISTENT REQUEST JOURNAL
    // ======================================

    function read(x){

        const raw=storage.getItem(key(x));

        if(raw===null)return null;

        const p=JSON.parse(raw);

        if(!validRequest(p?.request)){

            throw Error('INVALID_JOURNAL');

        }

        const receipt=p.receipt

            ?normalizeConstructionReceipt(

                p.receipt,p.request

            )

            :null;

        if(p.receipt&&!receipt){

            throw Error('INVALID_JOURNAL_RECEIPT');

        }

        return {

            request:copyRequest(p.request),

            receipt

        };

    }

    function write(x,record){

        storage.setItem(

            key(x),

            JSON.stringify(record)

        );

        const saved=read(x);

        if(!saved||!same(saved.request,record.request)){

            throw Error('JOURNAL_WRITE_FAILED');

        }

        pending=saved;

    }

    function remove(x,p){

        const old=read(x);

        if(old&&!same(old.request,p)){

            throw Error('JOURNAL_CHANGED');

        }

        storage.removeItem(key(x));

        pending=null;

    }

    function reload(){

        try{

            pending=ctx?read(ctx):null;

            storageError=false;

            if(pending){

                phase=pending.receipt

                    ?'SYNC_ERROR'

                    :'UNCERTAIN';

                message=pending.receipt

                    ?'มีอาคารที่ยืนยันแล้ว กรุณาอัปเดตข้อมูล'

                    :'มีคำขอก่อสร้างค้างอยู่ กรุณาตรวจสอบรายการเดิม';

            }else{

                phase='IDLE';

                message='';

            }

        }catch{

            storageError=true;

            phase='STORAGE_ERROR';

            message='ไม่สามารถอ่านข้อมูลคำขอที่บันทึกไว้';

        }

    }

    function adopt(){

        const x=current();

        if(ctx===x)return;

        ctx=x;

        epoch++;

        busy=false;

        pending=null;

        requests=0;

        confirmed=0;

        reads=0;

        reload();

    }

    const idle=()=>{

        const a=actions.getInstantActionStatus();

        return !!(

            a?.running&&

            !a.busy&&

            !a.queued&&

            !a.dirty&&

            !a.syncing&&

            !a.blocked&&

            !a.drag?.strokeActive&&

            !game.getStatus?.()?.loading&&

            !binding.getStatus?.()?.loading

        );

    };

    // ======================================
    // CANONICAL STATE SYNCHRONIZATION
    // ======================================

    async function sync(x,e){

        if(!owns(x,e)||!pending?.receipt||!idle()){

            return false;

        }

        const {

            request:p,

            receipt:r

        }=pending;

        phase='SYNCING';

        message='เริ่มก่อสร้างแล้ว';

        notify();

        reads++;

        const result=await bounded(

            binding.refresh({force:true}),

            20000

        );

        if(!owns(x,e)||!result?.success){

            return false;

        }

        const s=game.getSnapshot();

        if(!hasBuilding(s,p,r,x.userId)){

            return false;

        }

        farm.sync();

        await Promise.resolve();

        if(

            !owns(x,e)||

            !hasBuilding(

                farm.snapshot,p,r,x.userId

            )

        )return false;

        remove(x,p);

        phase='SYNCED';

        message=

            'เริ่มก่อสร้างแล้ว • -'+

            r.charged_coins.toLocaleString('th-TH')+

            ' Coins';

        return true;

    }

    async function rememberReceipt(x,e,r){

        if(!owns(x,e))return;

        write(x,{

            request:pending.request,

            receipt:r

        });

        confirmed++;

        phase='CONFIRMED';

        message='เริ่มก่อสร้างแล้ว';

        notify();

        if(!await sync(x,e)&&owns(x,e)){

            phase='SYNC_ERROR';

            message='เริ่มก่อสร้างแล้ว กรุณาอัปเดตข้อมูล';

        }

    }

    // ======================================
    // EXECUTE OR RECOVER REQUEST
    // ======================================

    async function run(kind,draft){

        adopt();

        const x=ctx;

        const e=epoch;

        if(!x||busy||storageError||!idle())return;

        if(!locks?.request){

            phase='LOCK_UNAVAILABLE';

            message='เบราว์เซอร์ไม่รองรับการล็อกคำขออย่างปลอดภัย';

            notify();

            return;

        }

        busy=true;

        message='';

        notify();

        let dispatched=false;

        try{

            await locks.request(

                key(x),

                {ifAvailable:true},

                async lock=>{

                    if(!owns(x,e))return;

                    if(!lock){

                        phase='TAB_BUSY';

                        message='กำลังทำรายการในอีกแท็บ';

                        return;

                    }

                    pending=read(x);

                    if(kind==='new'&&pending){

                        phase='UNCERTAIN';

                        message='กรุณาตรวจสอบคำขอเดิมก่อน';

                        return;

                    }

                    if(kind!=='new'&&!pending){

                        phase='IDLE';

                        message='ไม่มีคำขอค้าง';

                        return;

                    }

                    if(!idle()){

                        throw Error('FARM_BUSY');

                    }

                    const client=await bounded(getClient());

                    if(!owns(x,e))return;

                    const session=await bounded(

                        client.auth.getSession()

                    );

                    if(!owns(x,e))return;

                    if(

                        session.error||

                        session.data?.session?.user?.id!==x.userId

                    ){

                        throw Error('SESSION_MISMATCH');

                    }

                    if(!idle())throw Error('FARM_BUSY');

                    // READ-ONLY RECOVERY

                    if(kind==='recover'){

                        if(pending.receipt){

                            if(!await sync(x,e)&&owns(x,e)){

                                phase='SYNC_ERROR';

                                message='อัปเดตข้อมูลไม่สำเร็จ กรุณาลองใหม่';

                            }

                            return;

                        }

                        phase='CHECKING';

                        message='ตรวจสอบรายการเดิม';

                        notify();

                        reads++;

                        const p=pending.request;

                        const r=await bounded(

                            client.from('wallet_transactions')

                                .select(

                                    'user_id,request_id,transaction_type,currency,amount,balance_after,reference_id,description,created_at'

                                )

                                .eq('user_id',x.userId)

                                .eq('request_id',p.p_request_id)

                                .maybeSingle()

                        );

                        if(!owns(x,e))return;

                        if(r.error){

                            throw Error('LEDGER_READ_FAILED');

                        }

                        if(!r.data){

                            phase='UNCERTAIN';

                            message='ยังไม่พบรายการยืนยัน สามารถส่งคำขอเดิมอีกครั้งได้';

                            return;

                        }

                        const receipt=receiptFromLedger(

                            r.data,p,x.userId

                        );

                        if(!receipt){

                            throw Error('LEDGER_MISMATCH');

                        }

                        await rememberReceipt(x,e,receipt);

                        return;

                    }

                    // CONFIRMED RECEIPT: REFRESH ONLY

                    if(kind==='retry'&&pending.receipt){

                        if(!await sync(x,e)&&owns(x,e)){

                            phase='SYNC_ERROR';

                            message='อัปเดตข้อมูลไม่สำเร็จ กรุณาลองใหม่';

                        }

                        return;

                    }

                    // NEW REQUEST

                    if(kind==='new'){

                        const p={

                            ...draft,

                            p_request_id:crypto.randomUUID()

                        };

                        if(!validRequest(p)||!validate(p)){

                            throw Error('QUOTE_CHANGED');

                        }

                        write(x,{

                            request:copyRequest(p),

                            receipt:null

                        });

                    }

                    const p=pending.request;

                    if(!owns(x,e)||!idle()){

                        throw Error('CONTEXT_OR_QUEUE_CHANGED');

                    }

                    phase='SENDING';

                    message='กำลังส่งคำขอก่อสร้าง';

                    notify();

                    // JOURNAL MUST EXIST BEFORE DISPATCH

                    dispatched=true;

                    requests++;

                    const r=await bounded(

                        client.rpc(

                            'construct_building',

                            copyRequest(p)

                        )

                    );

                    if(!owns(x,e))return;

                    if(r.error){

                        const business=

                            r.error.code==='P0001'&&

                            Object.hasOwn(

                                errors,r.error.message

                            );

                        const acl=

                            r.error.code==='42501';

                        if(kind==='new'&&(business||acl)){

                            remove(x,p);

                            phase='REJECTED';

                            message=acl

                                ?'ระบบก่อสร้างยังไม่เปิดใช้งาน'

                                :errors[r.error.message];

                            return;

                        }

                        throw Error('RPC_UNCERTAIN');

                    }

                    const receipt=

                        normalizeConstructionReceipt(

                            r.data,p

                        );

                    if(!receipt){

                        throw Error('RECEIPT_INVALID');

                    }

                    await rememberReceipt(x,e,receipt);

                }

            );

        }catch{

            if(owns(x,e)){

                try{

                    pending=read(x);

                }catch{

                    storageError=true;

                }

                phase=pending?.receipt

                    ?'SYNC_ERROR'

                    :pending

                        ?'UNCERTAIN'

                        :'REJECTED';

                message=pending?.receipt

                    ?'เริ่มก่อสร้างแล้ว กรุณาอัปเดตข้อมูล'

                    :pending

                        ?'ผลการก่อสร้างยังไม่แน่นอน กรุณาตรวจสอบคำขอเดิม'

                        :dispatched

                            ?'ไม่สามารถยืนยันผล กรุณาตรวจสอบข้อมูล'

                            :'ยังไม่ได้ก่อสร้าง กรุณาตรวจสอบข้อมูลแล้วลองใหม่';

            }

        }finally{

            if(owns(x,e)){

                busy=false;

                notify();

            }

        }

    }

    const onStorage=e=>{

        if(

            ctx&&

            !busy&&

            (e.key===key(ctx)||e.key===null)

        ){

            reload();

            notify();

        }

    };

    globalThis.addEventListener?.(

        'storage',onStorage

    );

    adopt();

    return {

        adopt,

        submit:draft=>run('new',draft),

        recover:()=>run('recover'),

        retry:()=>run('retry'),

        status(){

            adopt();

            return {

                busy,

                pending:!!pending,

                hasReceipt:!!pending?.receipt,

                storageError,

                phase,

                message,

                requests,

                confirmed,

                reads,

                lockSupported:!!locks?.request

            };

        },

        dispose(){

            dead=true;

            epoch++;

            globalThis.removeEventListener?.(

                'storage',onStorage

            );

        }

    };

}