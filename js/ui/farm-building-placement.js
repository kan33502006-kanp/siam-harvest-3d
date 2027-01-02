/** Siam Harvest 3D — 12D-R1: read-only building placement */

import {
    createBuildingModel,
    findPreviewCell
} from './farm-building-preview.js?v=12C-R1';

export const PLACEMENT_VERSION='12D-R1';

const size=n=>Number.isSafeInteger(n)&&n>0&&n<=256;

export function evaluateBuildingPlacement(
    plan,r,x,z,rotation=0
){
    if(
        !size(plan?.W)||
        !size(plan?.D)||
        !Array.isArray(plan.objects)||
        !size(r?.width)||
        !size(r?.depth)||
        !Number.isSafeInteger(x)||
        !Number.isSafeInteger(z)||
        ![0,90,180,270].includes(rotation)
    ){
        return {
            valid:false,
            reason:'INVALID_INPUT'
        };
    }

    const width=rotation%180?r.depth:r.width;
    const depth=rotation%180?r.width:r.depth;

    const result={x,z,width,depth,rotation};

    if(
        x<0||z<0||
        x+width>plan.W||
        z+depth>plan.D
    ){
        return {
            ...result,
            valid:false,
            reason:'OUT_OF_BOUNDS'
        };
    }

    for(const o of plan.objects){

        if(
            !Number.isSafeInteger(o.x)||
            !Number.isSafeInteger(o.z)||
            !size(o.width)||
            !size(o.depth)
        ){
            return {
                ...result,
                valid:false,
                reason:'INVALID_PLAN'
            };
        }

        if(
            x<o.x+o.width&&
            x+width>o.x&&
            z<o.z+o.depth&&
            z+depth>o.z
        ){
            return {
                ...result,
                valid:false,
                reason:'COLLISION'
            };
        }
    }

    return {
        ...result,
        valid:true,
        reason:'AVAILABLE'
    };
}

export function startBuildingPlacement(
    view,r,overlay,isCurrent,onChange
){

    if(
        !view?.camera||
        !view.orbit||
        !view.canvas?.isConnected||
        view.dead||
        !overlay?.isConnected||
        !isCurrent()
    ){
        throw Error('PLACEMENT_NOT_READY');
    }

    const T=view.T;
    const plan=view.plan;
    const scene=view.scene;

    if(scene.getObjectByName('sh-building-placement')){
        throw Error('PLACEMENT_EXISTS');
    }

    const cell=findPreviewCell(
        plan,r.width,r.depth
    );

    if(!cell){
        throw Error('NO_FREE_PREVIEW_SPACE');
    }

    const model=createBuildingModel(view,r);
    const group=new T.Group();

    const footprint=new T.Group();
    const resources=[];
    const ghostMaterials=new Map();

    const original={...view.orbit};

    const events=new AbortController();
    const signal=events.signal;

    const ray=new T.Raycaster();
    const point=new T.Vector3();

    const plane=new T.Plane(
        new T.Vector3(0,1,0),0
    );

    let state=evaluateBuildingPlacement(
        plan,r,cell.x,cell.z,0
    );

    let pointer=null;
    let disposed=false;
    let moves=0;
    let dragMoves=0;
    let rotations=0;
    let strokes=0;

    let validSeen=false;
    let collisionSeen=false;
    let boundsSeen=false;

    const own=o=>{
        resources.push(o);
        return o;
    };

    const previousTouch=overlay.style.touchAction;

    const active=()=>
        !disposed&&
        !view.dead&&
        view.scene===scene&&
        view.plan.W===plan.W&&
        view.plan.D===plan.D&&
        overlay.isConnected&&
        isCurrent();

    const repaint=()=>{
        if(!view.dead)view.draw();
    };

    let fill,border;

    function status(){
        return {
            ...state,
            code:r.code,
            modelKey:r.modelKey,
            baseWidth:r.width,
            baseDepth:r.depth,
            moves,
            dragMoves,
            rotations,
            strokes,
            validSeen,
            collisionSeen,
            boundsSeen,
            dragging:pointer!==null
        };
    }

    function update(x,z,rotation,notify=true){

        if(!active())return false;

        const next=evaluateBuildingPlacement(
            view.plan,r,x,z,rotation
        );

        if(!Number.isSafeInteger(next.width)){
            return false;
        }

        const changed=
            next.x!==state.x||
            next.z!==state.z||
            next.rotation!==state.rotation||
            next.reason!==state.reason||
            !validSeen&&!collisionSeen&&!boundsSeen;

        state=next;

        validSeen||=state.valid;

        collisionSeen||=
            state.reason==='COLLISION';

        boundsSeen||=
            state.reason==='OUT_OF_BOUNDS';

        group.position.set(
            x+state.width/2,
            0,
            z+state.depth/2
        );

        model.group.rotation.y=
            -rotation*Math.PI/180;

        footprint.scale.set(
            state.width,1,state.depth
        );

        const color=
            state.valid?0x4bdb66:0xef4141;

        fill.color.setHex(color);
        border.color.setHex(color);

        if(changed)repaint();

        if(notify)onChange(status());

        return true;
    }

    function sample(e){

        if(!active())return;

        const b=
            view.canvas.getBoundingClientRect();

        if(b.width<1||b.height<1)return;

        if(
            e.clientX<b.left||
            e.clientX>b.right||
            e.clientY<b.top||
            e.clientY>b.bottom
        )return;

        ray.setFromCamera(

            new T.Vector2(
                (e.clientX-b.left)/b.width*2-1,
                1-(e.clientY-b.top)/b.height*2
            ),

            view.camera
        );

        if(!ray.ray.intersectPlane(plane,point)){
            return;
        }

        const x=Math.floor(
            point.x-state.width/2+.5
        );

        const z=Math.floor(
            point.z-state.depth/2+.5
        );

        if(x!==state.x||z!==state.z){

            moves++;

            return update(x,z,state.rotation);
        }

        return false;
    }

    function stop(){

        const id=pointer;

        pointer=null;

        if(id!==null){
            try{
                if(overlay.hasPointerCapture(id)){
                    overlay.releasePointerCapture(id);
                }
            }catch{}
        }
    }

    function dispose(){

        if(disposed)return;

        disposed=true;

        stop();

        events.abort();

        overlay.style.touchAction=previousTouch;

        group.parent?.remove(group);

        model.dispose();

        group.clear();

        for(const m of ghostMaterials.values()){
            m.dispose();
        }

        resources.forEach(o=>o.dispose());

        if(!view.dead&&view.scene===scene){

            Object.assign(view.orbit,original);

            repaint();
        }
    }
        try{

        group.name='sh-building-placement';

        model.group.traverse(n=>{

            if(!n.isMesh)return;

            const clone=m=>{

                if(!ghostMaterials.has(m)){

                    const g=m.clone();

                    g.transparent=true;
                    g.opacity=.6;
                    g.depthWrite=false;

                    ghostMaterials.set(m,g);
                }

                return ghostMaterials.get(m);
            };

            n.material=
                Array.isArray(n.material)
                ?n.material.map(clone)
                :clone(n.material);

            n.castShadow=false;
        });

        model.group.position.y=.05;

        fill=own(
            new T.MeshBasicMaterial({
                transparent:true,
                opacity:.30,
                depthWrite:false,
                side:T.DoubleSide
            })
        );

        border=own(
            new T.LineBasicMaterial({
                depthTest:false,
                transparent:true,
                opacity:.95
            })
        );

        const tile=new T.Mesh(

            own(new T.PlaneGeometry(1,1)),

            fill
        );

        tile.rotation.x=-Math.PI/2;
        tile.position.y=.06;

        const edge=new T.LineLoop(

            own(
                new T.BufferGeometry().setFromPoints([
                    new T.Vector3(-.5,.08,-.5),
                    new T.Vector3(.5,.08,-.5),
                    new T.Vector3(.5,.08,.5),
                    new T.Vector3(-.5,.08,.5)
                ])
            ),

            border
        );

        edge.renderOrder=999;

        footprint.add(tile,edge);

        group.add(footprint,model.group);

        scene.add(group);

        const gridPoints=[];

        for(let x=0;x<=plan.W;x++){
            gridPoints.push(
                x,.035,0,
                x,.035,plan.D
            );
        }

        for(let z=0;z<=plan.D;z++){
            gridPoints.push(
                0,.035,z,
                plan.W,.035,z
            );
        }

        const gridGeo=own(
            new T.BufferGeometry()
        );

        gridGeo.setAttribute(
            'position',
            new T.Float32BufferAttribute(
                gridPoints,3
            )
        );

        const grid=new T.LineSegments(

            gridGeo,

            own(
                new T.LineBasicMaterial({
                    color:0xf6edc6,
                    transparent:true,
                    opacity:.35,
                    depthWrite:false
                })
            )
        );

        grid.name='sh-building-placement-grid';

        scene.add(grid);

        signal.addEventListener(
            'abort',
            ()=>grid.parent?.remove(grid),
            {once:true}
        );

        Object.assign(view.orbit,{

            x:plan.W/2,
            z:plan.D/2,

            span:Math.hypot(plan.W,plan.D)*1.12,

            azimuth:Math.PI/4,

            elevation:Math.PI*55/180
        });

        overlay.style.touchAction='none';

        const consume=e=>{
            if(e.cancelable)e.preventDefault();
            e.stopPropagation();
        };

        overlay.addEventListener(

            'pointerdown',

            e=>{

                if(
                    e.target!==overlay||
                    !active()||
                    !e.isTrusted||
                    e.button!==0
                )return;

                consume(e);

                if(pointer!==null){
                    stop();
                    return;
                }

                if(e.isPrimary===false)return;

                pointer=e.pointerId;

                try{
                    overlay.setPointerCapture(pointer);
                }catch{
                    stop();
                    return;
                }

                strokes++;

                sample(e);

                onChange(status());
            },

            {signal,passive:false}
        );

        overlay.addEventListener(

            'pointermove',

            e=>{

                if(pointer!==e.pointerId)return;

                consume(e);

                if(e.isTrusted&&sample(e)){
                    dragMoves++;
                }
            },

            {signal,passive:false}
        );

        for(const type of [
            'pointerup',
            'pointercancel',
            'lostpointercapture'
        ]){

            overlay.addEventListener(

                type,

                e=>{

                    if(pointer!==e.pointerId)return;

                    consume(e);

                    if(
                        e.isTrusted&&
                        type==='pointerup'
                    ){
                        sample(e);
                    }

                    stop();

                    if(active())onChange(status());
                },

                {signal,passive:false}
            );
        }

        window.addEventListener(

            'blur',

            ()=>{
                stop();
                if(active())onChange(status());
            },

            {signal}
        );

        document.addEventListener(

            'visibilitychange',

            ()=>{
                if(document.hidden){
                    stop();
                    if(active())onChange(status());
                }
            },

            {signal}
        );

        update(cell.x,cell.z,0,false);

        return {

            kind:'PLACEMENT',
            view,
            group,
            dispose,
            code:r.code,
            modelKey:r.modelKey,
            meshes:model.meshes,
            vertices:model.vertices,

            get width(){
                return state.width;
            },

            get depth(){
                return state.depth;
            },

            get cell(){
                return {
                    x:state.x,
                    z:state.z
                };
            },

            status,
            active,

            refresh(){
                if(active()){
                    update(
                        state.x,
                        state.z,
                        state.rotation,
                        false
                    );
                }
            },

            rotate(){

                if(!active()||pointer!==null)return;

                const rotation=
                    (state.rotation+90)%360;

                const w=
                    rotation%180?r.depth:r.width;

                const d=
                    rotation%180?r.width:r.depth;

                const x=Math.round(
                    state.x+(state.width-w)/2
                );

                const z=Math.round(
                    state.z+(state.depth-d)/2
                );

                rotations++;

                update(x,z,rotation);
            },

            zoom(factor){

                if(!active()||pointer!==null)return;

                if(factor<1){
                    view.orbit.x=group.position.x;
                    view.orbit.z=group.position.z;
                }

                view.orbit.span=Math.max(
                    6,
                    Math.min(
                        Math.hypot(plan.W,plan.D)*1.12,
                        view.orbit.span*factor
                    )
                );

                if(
                    view.orbit.span>=
                    Math.hypot(plan.W,plan.D)*1.12
                ){
                    view.orbit.x=plan.W/2;
                    view.orbit.z=plan.D/2;
                }

                repaint();
            },

            reset(){

                if(!active()||pointer!==null)return;

                const next=findPreviewCell(
                    view.plan,r.width,r.depth
                );

                if(next){

                    Object.assign(view.orbit,{

                        x:plan.W/2,
                        z:plan.D/2,

                        span:Math.hypot(
                            plan.W,plan.D
                        )*1.12
                    });

                    update(next.x,next.z,0);

                    repaint();
                }
            }
        };

    }catch(e){

        dispose();

        throw e;
    }
}
