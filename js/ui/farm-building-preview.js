/** Siam Harvest 3D — 12C-R1: shared-scene building preview */

const STARTER={
    thai_house:'thaiHouse',
    barn:'barn',
    silo:'silo'
};

const EXTRA=new Set([
    'chicken_coop',
    'feed_mill',
    'rice_mill',
    'canal_shop',
    'order_board',
    'buffalo_pen',
    'spirit_house',
    'thai_kitchen',
    'boat_dock',
    'fish_cage',
    'homestay'
]);

const validSize=n=>
    Number.isSafeInteger(n)&&n>0&&n<=256;

export function createBuildingModel(view,r){

    if(
        !view?.T||
        typeof view.batchBuilding!=='function'||
        !validSize(r?.width)||
        !validSize(r?.depth)||
        r.modelKey!=='building_'+r.code||
        !(
            Object.prototype.hasOwnProperty.call(
                STARTER,r.code
            )||
            EXTRA.has(r.code)
        )
    ){
        throw Error('UNSUPPORTED_BUILDING_MODEL');
    }

    const T=view.T;

    const g=new T.Group();

    const materials=new Map();

    let disposed=false;

    const dispose=()=>{

        if(disposed)return;

        disposed=true;

        g.parent?.remove(g);

        g.traverse(n=>n.geometry?.dispose());

        g.clear();

        for(const m of materials.values()){
            m.dispose();
        }
    };

    const mat=color=>{

        if(!materials.has(color)){

            materials.set(
                color,
                new T.MeshStandardMaterial({
                    color,
                    roughness:.88
                })
            );
        }

        return materials.get(color);
    };

    const wood=0xa56c39;
    const dark=0x694827;
    const light=0xdbb77b;

    const red=0xb95f39;
    const tile=0x9d492d;
    const stone=0x9b9783;

    const cream=0xe5d4a1;
    const green=0x69834a;
    const water=0x68afba;

    function mesh(geo,col,x,y,z){

        const m=new T.Mesh(
            geo,
            mat(col)
        );

        m.position.set(x,y,z);

        m.castShadow=true;
        m.receiveShadow=true;

        g.add(m);

        return m;
    }

    const box=(w,h,d,col,x,y,z)=>

        mesh(
            new T.BoxGeometry(w,h,d),
            col,x,y,z
        );

    const cyl=(a,b,h,col,x,y,z)=>

        mesh(
            new T.CylinderGeometry(a,b,h,12),
            col,x,y,z
        );

    const ball=(
        a,col,x,y,z,
        sx=1,sy=1,sz=1
    )=>{

        const m=mesh(

            new T.SphereGeometry(a,10,7),

            col,x,y,z
        );

        m.scale.set(sx,sy,sz);

        return m;
    };

    const pad=(col=stone)=>

        box(
            .94,.035,.94,
            col,
            0,.018,0
        );

    const post=(x,z,y,h=.25)=>

        box(
            .035,h,.035,
            dark,
            x,y+h/2,z
        );

    function roof(
        x,z,w,d,y,rise,col=red
    ){

        const shape=new T.Shape();

        shape.moveTo(-w/2,0);
        shape.lineTo(0,rise);
        shape.lineTo(w/2,0);
        shape.closePath();

        mesh(

            new T.ExtrudeGeometry(shape,{
                depth:d*.90,
                bevelEnabled:false
            }),

            wood,

            x,y,z-d*.45
        );

        const angle=Math.atan2(
            rise,w/2
        );

        const len=Math.hypot(
            w/2,rise
        );

        for(const side of [-1,1]){

            box(

                len,.025,d,

                col,

                x+side*w/4,

                y+rise/2,

                z

            ).rotation.z=-side*angle;

            for(let i=1;i<=4;i++){

                const t=i/5;

                box(

                    .018,.029,d*.99,

                    tile,

                    x+side*w/2*t,

                    y+rise*(1-t)+.015,

                    z

                ).rotation.z=-side*angle;
            }
        }

        box(
            .035,.035,d,
            tile,
            x,y+rise+.015,z
        );
    }

    function hut(
        x,z,w,d,lift,h,col=wood
    ){

        const top=lift+h;

        box(
            w,h,d,col,
            x,lift+h/2,z
        );

        box(
            w+.025,.03,d+.02,dark,
            x,lift,z
        );

        for(const a of [-1,1]){

            box(
                .035,h+.02,.035,dark,
                x+a*w*.47,
                lift+h/2,
                z+d/2
            );

            box(
                .035,h+.02,.035,dark,
                x+a*w*.47,
                lift+h/2,
                z-d/2
            );
        }

        for(let i=1;i<5;i++){

            box(
                w,.012,.012,light,
                x,
                lift+h*i/5,
                z+d/2+.008
            );
        }

        box(
            w*.25,h*.72,.025,dark,
            x,lift+h*.36,z+d/2+.015
        );

        box(
            w*.15,h*.28,.028,cream,
            x-w*.29,lift+h*.64,z+d/2+.016
        );

        box(
            .014,h*.28,.03,dark,
            x-w*.29,lift+h*.64,z+d/2+.031
        );

        roof(
            x,z,w+.09,d+.10,
            top,h*.42
        );
    }

    function fence(x0,x1,z0,z1){

        for(const x of [x0,x1]){

            for(const z of [
                z0,(z0+z1)/2,z1
            ]){
                post(x,z,.035,.23);
            }

            for(const h of [.12,.22]){

                box(
                    .025,.025,z1-z0,
                    light,
                    x,h,(z0+z1)/2
                );
            }
        }

        for(const z of [z0,z1]){

            for(const h of [.12,.22]){

                box(
                    x1-x0,.025,.025,
                    light,
                    (x0+x1)/2,h,z
                );
            }
        }
    }

    function shelter(
        x,z,w,d,y,col=red
    ){

        for(const a of [-1,1]){

            for(const b of [-1,1]){

                post(
                    x+a*w*.42,
                    z+b*d*.42,
                    .04,
                    y-.04
                );
            }
        }

        roof(
            x,z,w,d,y,.12,col
        );
    }

    function sack(x,z,y=.10){

        ball(
            .075,cream,x,y,z,1,1.3,.8
        );

        box(
            .07,.015,.06,dark,
            x,y+.08,z
        );
    }
        try{

        if(
            Object.prototype.hasOwnProperty.call(
                STARTER,r.code
            )
        ){

            view[STARTER[r.code]](
                g,r.width,r.depth
            );

        }else{

            g.scale.set(
                r.width,
                Math.min(r.width,r.depth),
                r.depth
            );

            switch(r.code){

                // 01 — CHICKEN COOP

                case 'chicken_coop':

                    pad(0xc3ad78);

                    fence(
                        -.42,.42,-.10,.42
                    );

                    hut(
                        0,-.24,.58,.35,.15,.23
                    );

                    for(const x of [-.22,.22]){
                        post(x,-.24,.035,.12);
                    }

                    for(const x of [-.18,.16]){

                        ball(
                            .055,cream,
                            x,.11,.20,
                            1.1,1,.9
                        );

                        ball(
                            .028,cream,
                            x+.035,.16,.20
                        );

                        ball(
                            .013,red,
                            x+.035,.19,.20
                        );

                        ball(
                            .012,0xe8a439,
                            x+.060,.16,.20
                        );
                    }

                    box(
                        .19,.04,.13,wood,
                        0,.06,.33
                    );

                    break;

                // 02 — FEED MILL

                case 'feed_mill':

                    pad();

                    hut(
                        -.15,-.04,.47,.62,
                        .06,.42,0xb68a54
                    );

                    cyl(
                        .13,.15,.55,
                        0xc7c8aa,
                        .27,.315,-.17
                    );

                    cyl(
                        0,.13,.14,red,
                        .27,.66,-.17
                    );

                    box(
                        .14,.07,.30,dark,
                        .25,.09,.25
                    );

                    sack(-.31,.34);
                    sack(-.10,.34);
                    sack(.12,.34);

                    break;

                // 03 — RICE MILL

                case 'rice_mill':

                    pad();

                    hut(
                        0,-.08,.72,.60,
                        .07,.52,wood
                    );

                    box(
                        .32,.17,.19,dark,
                        0,.16,.32
                    );

                    box(
                        .25,.07,.15,light,
                        0,.28,.33
                    );

                    for(const x of [-.28,.27]){
                        sack(x,.32);
                    }

                    cyl(
                        .055,.055,.45,stone,
                        .31,.43,-.25
                    );

                    break;

                // 04 — CANAL SHOP

                case 'canal_shop':

                    pad(wood);

                    shelter(
                        0,-.07,.80,.68,.34,red
                    );

                    box(
                        .67,.13,.20,wood,
                        0,.14,.22
                    );

                    box(
                        .72,.035,.24,light,
                        0,.225,.22
                    );

                    for(const x of [-.23,0,.23]){

                        box(
                            .15,.065,.13,dark,
                            x,.27,.22
                        );

                        for(const k of [-1,1]){

                            ball(
                                .034,
                                x===0?red:green,
                                x+k*.037,
                                .32,.22
                            );
                        }
                    }

                    break;

                // 05 — ORDER BOARD

                case 'order_board':

                    pad(0xc6af7b);

                    post(-.31,0,.035,.57);
                    post(.31,0,.035,.57);

                    box(
                        .72,.37,.065,dark,
                        0,.38,0
                    );

                    box(
                        .62,.28,.015,cream,
                        0,.38,.042
                    );

                    for(const x of [-.2,0,.2]){

                        box(
                            .14,.18,.012,0xffefcf,
                            x,.38,.055
                        );

                        box(
                            .09,.015,.012,wood,
                            x,.40,.063
                        );
                    }

                    roof(
                        0,0,.80,.24,.58,.10
                    );

                    break;

                // 06 — BUFFALO PEN

                case 'buffalo_pen':

                    pad(0xbca77b);

                    fence(
                        -.42,.42,-.42,.42
                    );

                    shelter(
                        0,-.24,.78,.34,.34,
                        0x936443
                    );

                    box(
                        .29,.10,.14,dark,
                        .26,.10,.12
                    );

                    box(
                        .25,.012,.10,green,
                        .26,.16,.12
                    );

                    ball(
                        .13,0x555653,
                        -.15,.18,.13,
                        1.4,1,.8
                    );

                    ball(
                        .08,0x555653,
                        .02,.20,.13
                    );

                    for(const z of [.07,.19]){

                        box(
                            .034,.13,.034,0x555653,
                            -.24,.08,z
                        );

                        box(
                            .034,.13,.034,0x555653,
                            -.05,.08,z
                        );
                    }

                    break;

                // 07 — SPIRIT HOUSE

                case 'spirit_house':

                    pad();

                    box(
                        .58,.08,.55,cream,
                        0,.08,0
                    );

                    box(
                        .17,.36,.17,0xc39b56,
                        0,.27,0
                    );

                    box(
                        .58,.07,.56,cream,
                        0,.48,0
                    );

                    hut(
                        0,-.03,.35,.34,
                        .52,.28,0xd8ac65
                    );

                    cyl(
                        0,.045,.20,0xc99a31,
                        0,1.06,0
                    );

                    for(const x of [-.19,.19]){

                        ball(
                            .055,0xf2bf40,
                            x,.56,.19
                        );
                    }

                    break;

                // 08 — THAI KITCHEN

                case 'thai_kitchen':

                    pad();

                    shelter(
                        0,-.06,.82,.70,.40,red
                    );

                    box(
                        .23,.19,.48,stone,
                        -.24,.13,0
                    );

                    box(
                        .26,.03,.51,dark,
                        -.24,.24,0
                    );

                    for(const z of [-.14,.14]){

                        cyl(
                            .11,.08,.08,0x534b3b,
                            -.24,.30,z
                        );

                        cyl(
                            .10,.10,.018,stone,
                            -.24,.35,z
                        );
                    }

                    box(
                        .18,.18,.28,wood,
                        .25,.13,.13
                    );

                    cyl(
                        .035,.035,.48,stone,
                        -.28,.57,-.23
                    );

                    break;

                // 09 — BOAT DOCK

                case 'boat_dock':

                    pad(water);

                    for(let i=0;i<6;i++){

                        box(
                            .45,.055,.14,wood,
                            -.21,.10,
                            -.37+i*.145
                        );
                    }

                    for(const z of [-.35,.35]){

                        post(-.40,z,.035,.20);

                        post(.02,z,.035,.20);
                    }

                    ball(
                        .19,dark,
                        .23,.105,0,
                        .58,.38,2.05
                    );

                    box(
                        .15,.035,.54,light,
                        .23,.17,0
                    );

                    for(const z of [-.15,.15]){

                        box(
                            .19,.025,.05,wood,
                            .23,.20,z
                        );
                    }

                    break;

                // 10 — FISH CAGE

                case 'fish_cage':

                    pad(water);

                    fence(
                        -.40,.40,-.40,.40
                    );

                    for(let i=0;i<5;i++){

                        box(
                            .76,.014,.017,dark,
                            0,.15,
                            -.34+i*.17
                        );

                        box(
                            .017,.014,.76,dark,
                            -.34+i*.17,
                            .15,0
                        );
                    }

                    for(const x of [-.30,.30]){

                        cyl(
                            .045,.045,.06,cream,
                            x,.16,.30
                        );
                    }

                    break;

                // 11 — HOMESTAY

                case 'homestay':

                    pad(0xb5a078);

                    hut(
                        -.22,-.10,.34,.54,
                        .13,.38
                    );

                    hut(
                        .22,-.10,.34,.54,
                        .13,.38,0xb27b46
                    );

                    box(
                        .80,.045,.24,light,
                        0,.14,.29
                    );

                    for(const x of [-.33,.33]){
                        post(x,.32,.035,.10);
                    }

                    for(const x of [-.25,.25]){

                        box(
                            .16,.04,.14,wood,
                            x,.07,.42
                        );

                        box(
                            .16,.04,.08,light,
                            x,.11,.38
                        );
                    }

                    break;
            }
        }

        view.batchBuilding(g);

        const bounds=new T.Box3().setFromObject(g);

        const meshes=g.children.length;

        const vertices=g.children.reduce(

            (n,m)=>

                n+m.geometry.getAttribute(
                    'position'
                ).count,

            0
        );

        if(

            !meshes||

            vertices>45000||

            !Number.isFinite(bounds.max.y)||

            bounds.min.x<-r.width/2-.05||

            bounds.max.x>r.width/2+.05||

            bounds.min.z<-r.depth/2-.05||

            bounds.max.z>r.depth/2+.05

        ){

            throw Error(
                'MODEL_BUDGET_OR_BOUNDS'
            );
        }

        g.userData.previewModelKey=r.modelKey;

        return {

            group:g,

            dispose,

            meshes,

            vertices,

            bounds
        };

    }catch(e){

        dispose();

        throw e;
    }
}
export function findPreviewCell(plan,w,d){

    if(

        !validSize(plan?.W)||

        !validSize(plan?.D)||

        !validSize(w)||

        !validSize(d)||

        !Array.isArray(plan.objects)

    )return null;

    let best=null;

    let score=Infinity;

    const fx=
        plan.focus?.x??plan.W/2;

    const fz=
        plan.focus?.z??plan.D/2;

    for(let z=0;z+d<=plan.D;z++){

        for(let x=0;x+w<=plan.W;x++){

            if(

                plan.objects.some(p=>

                    x<p.x+p.width&&

                    x+w>p.x&&

                    z<p.z+p.depth&&

                    z+d>p.z
                )

            )continue;

            const s=

                (x+w/2-fx)**2+

                (z+d/2-fz)**2;

            if(s<score){

                score=s;

                best={x,z};
            }
        }
    }

    return best;
}

export function startBuildingPreview(view,r){

    if(

        !view?.scene||

        !view.orbit||

        view.dead

    ){

        throw Error('SCENE_NOT_READY');
    }

    const cell=findPreviewCell(

        view.plan,

        r.width,

        r.depth
    );

    if(!cell){

        throw Error('NO_FREE_PREVIEW_SPACE');
    }

    const model=createBuildingModel(view,r);

    const T=view.T;

    const group=new T.Group();

    const original={...view.orbit};

    const markGeo=new T.PlaneGeometry(

        r.width,

        r.depth
    );

    const markMat=new T.MeshBasicMaterial({

        color:0xe9d598,

        transparent:true,

        opacity:.35,

        depthWrite:false,

        side:T.DoubleSide
    });

    const mark=new T.Mesh(

        markGeo,

        markMat
    );

    mark.rotation.x=-Math.PI/2;

    mark.position.y=.022;

    group.add(

        mark,

        model.group
    );

    model.group.position.y=.035;

    group.name='sh-building-preview';

    group.position.set(

        cell.x+r.width/2,

        0,

        cell.z+r.depth/2
    );

    let disposed=false;

    const repaint=()=>{

        if(view.dead)return;

        if(view.sun?.shadow){

            view.sun.shadow.needsUpdate=true;
        }

        view.draw();
    };

    const dispose=()=>{

        if(disposed)return;

        disposed=true;

        group.parent?.remove(group);

        model.dispose();

        markGeo.dispose();

        markMat.dispose();

        group.clear();

        if(!view.dead){

            Object.assign(

                view.orbit,

                original
            );

            repaint();
        }
    };

    try{

        view.scene.add(group);

        Object.assign(view.orbit,{

            x:group.position.x,

            z:group.position.z,

            azimuth:Math.PI/4,

            elevation:Math.PI*44/180,

            span:Math.max(

                4.5,

                Math.max(
                    r.width,
                    r.depth
                )*2.8,

                model.bounds.max.y*2.8
            )
        });

        repaint();

        return {

            view,

            group,

            dispose,

            code:r.code,

            modelKey:r.modelKey,

            width:r.width,

            depth:r.depth,

            cell,

            meshes:model.meshes,

            vertices:model.vertices
        };

    }catch(e){

        dispose();

        throw e;
    }
}
