/** Siam Harvest 3D — 12D-02B: real farm building models */

import {createBuildingModel} from './farm-building-preview.js?v=12C-R1';

export const BUILDING_WORLD_VERSION='12D-02B';

const STARTER=new Set([
    'thai_house',
    'barn',
    'silo'
]);

const TAG='SH3D_REAL_BUILDING_MODEL';

let controller=null;

function materialsOf(group){

    const result=new Set();

    group.traverse(node=>{

        if(!node.isMesh)return;

        for(const m of Array.isArray(node.material)
            ?node.material:[node.material]){

            if(m)result.add(m);

        }

    });

    return result;

}

function redraw(view){

    if(view.dead)return;

    if(view.renderer?.shadowMap){

        view.renderer.shadowMap.needsUpdate=true;

    }

    view.draw();

}

export function decorateFarmBuildingObjects(view){

    const root=view?.objects;

    if(!root||!view.T||!view.materials||view.dead){

        throw Error('BUILDING_WORLD_VIEW_NOT_READY');

    }

    const entries=[];
    const records=[];

    let starterCount=0;
    let released=false;

    function release(){

        if(released)return;

        released=true;

        const rootAlive=
            !view.dead&&!!root.parent;

        for(const e of entries){

            if(!e.mounted||rootAlive){

                for(const m of e.materials){

                    view.materials.delete(m);

                }

                e.model.dispose();

                if(e.mounted){

                    for(const old of e.originals){

                        old.node.visible=old.visible;

                    }

                }

            }else{

                // Original renderer already released geometry.

                e.model.group.parent?.remove(
                    e.model.group
                );

                e.model.group.clear();

                if(!view.dead){

                    for(const m of e.materials){

                        if(view.materials.delete(m)){

                            m.dispose();

                        }

                    }

                }

            }

        }

        if(rootAlive&&entries.length){

            redraw(view);

        }

    }

    try{

        // Prepare models before changing the visible scene.

        for(const parent of root.children){

            const p=parent.userData.placement;

            if(p?.kind!=='building')continue;

            if(STARTER.has(p.buildingCode)){

                starterCount++;
                continue;

            }

            if(parent.children.some(n=>n.name===TAG)){

                throw Error(
                    'BUILDING_MODEL_ALREADY_MOUNTED'
                );

            }

            const model=createBuildingModel(view,{

                code:p.buildingCode,

                modelKey:p.modelKey,

                width:p.baseWidth,

                depth:p.baseDepth

            });

            const e={

                parent,

                model,

                mounted:false,

                materials:new Set(),

                originals:parent.children.map(node=>({

                    node,

                    visible:node.visible

                }))

            };

            entries.push(e);

            e.materials=materialsOf(model.group);

            for(const material of e.materials){

                material.color?.convertSRGBToLinear();

                view.materials.add(material);

            }

            model.group.name=TAG;

            model.group.userData.buildingCode=
                p.buildingCode;

            records.push({

                index:p.index,

                code:p.buildingCode,

                modelKey:p.modelKey,

                x:p.x,

                z:p.z,

                width:p.width,

                depth:p.depth,

                rotation:p.rotation,

                status:p.status,

                meshes:model.meshes,

                vertices:model.vertices

            });

        }

        // Mount prepared models.

        for(const e of entries){

            e.mounted=true;

            e.parent.add(e.model.group);

            for(const old of e.originals){

                old.node.visible=false;

            }

        }

        if(entries.length){

            redraw(view);

        }

        return {

            view,

            root,

            records,

            starterCount,

            release

        };

    }catch(error){

        release();

        throw error;

    }

}

export function initializeFarmBuildingWorld(
    farm,
    game,
    ui
){

    if(controller?.running){

        return {

            success:true,

            code:'BUILDING_WORLD_ALREADY_RUNNING'

        };

    }

    if(!farm?.running||!farm.world?.isConnected){

        return {

            success:false,

            code:'FARM_SCENE_NOT_READY'

        };

    }

    const c={

        farm,

        game,

        ui,

        running:true,

        current:null,

        error:null,

        queued:false,

        observer:null,

        unsubState:null,

        unsubAuth:null

    };

    controller=c;

    function sync(){

        c.queued=false;

        if(!c.running)return;

        const context=ui.getPlayerRuntimeContext();

        const view=farm.view;

        const valid=!!(

            context&&

            ui.isPlayerRuntimeCurrent(context)&&

            farm.context===context&&

            farm.valid(context)&&

            farm.snapshot?.userId===context.userId&&

            view&&

            !view.dead&&

            view.objects&&

            view.canvas?.isConnected

        );

        if(!valid){

            c.current?.release();

            c.current=null;

            c.error=null;

            return;

        }

        if(

            c.current?.view===view&&

            c.current.root===view.objects

        ){

            return;

        }

        c.current?.release();

        c.current=null;

        try{

            c.current=decorateFarmBuildingObjects(view);

            c.error=null;

        }catch(error){

            c.error=
                error?.message||
                'BUILDING_WORLD_RENDER_FAILED';

            console.error(

                'SH3D_BUILDING_WORLD',

                c.error

            );

        }

    }

    function schedule(){

        if(!c.running||c.queued)return;

        c.queued=true;

        queueMicrotask(sync);

    }

    try{

        c.observer=new MutationObserver(schedule);

        c.observer.observe(

            farm.world,

            {childList:true}

        );

        c.unsubState=game.subscribe(schedule);

        c.unsubAuth=ui.subscribePlayerRuntime(schedule);

        schedule();

        return {

            success:true,

            code:'BUILDING_WORLD_READY'

        };

    }catch{

        destroyFarmBuildingWorld();

        return {

            success:false,

            code:'BUILDING_WORLD_START_FAILED'

        };

    }

}

export function getFarmBuildingWorldStatus(){

    const c=controller;

    const item=c?.current;

    const ctx=c?.ui.getPlayerRuntimeContext();

    const active=!!(

        c?.running&&

        ctx&&

        c.ui.isPlayerRuntimeCurrent(ctx)&&

        c.farm.context===ctx&&

        c.farm.snapshot?.userId===ctx.userId&&

        item&&

        item.view===c.farm.view&&

        !item.view.dead&&

        item.view.canvas?.isConnected&&

        item.root===item.view.objects

    );

    const records=active

        ?item.records.map(r=>({...r}))

        :[];

    return {

        version:BUILDING_WORLD_VERSION,

        running:!!c?.running,

        active,

        error:c?.error??null,

        starterCount:active

            ?item.starterCount

            :0,

        extraCount:records.length,

        records,

        mode:'READ_ONLY'

    };

}

export function destroyFarmBuildingWorld(){

    const c=controller;

    if(!c)return;

    c.running=false;

    c.observer?.disconnect();

    c.unsubState?.();

    c.unsubAuth?.();

    c.current?.release();

    c.current=null;

    controller=null;

}