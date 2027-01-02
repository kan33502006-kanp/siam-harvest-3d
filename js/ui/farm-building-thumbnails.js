/** Siam Harvest 3D — 12D-R3: catalog thumbnails */

import {createBuildingModel} from './farm-building-preview.js?v=12C-R1';

export const THUMBNAIL_VERSION='12D-R3';

const W=192,H=144;

const STARTER_CODES=new Set([
    'barn',
    'silo',
    'thai_house'
]);

const caches=new WeakMap();

let batch=null;

// ======================================
// 01. THUMBNAIL CACHE
// ======================================

function key(r){

    return JSON.stringify([
        r.code,
        r.modelKey,
        r.width,
        r.depth
    ]);

}

function cacheFor(view){

    let c=caches.get(view);

    if(!c){

        c={
            images:new Map(),
            generated:0
        };

        caches.set(view,c);

    }

    return c;

}

// ======================================
// 02. THUMBNAIL RENDERING
// ======================================

function renderThumbnail(view,r){

    const T=view.T;
    const renderer=view.renderer;

    if(
        !renderer||
        view.dead||
        renderer.getContext().isContextLost()
    ){

        throw Error(
            'THUMBNAIL_RENDERER_UNAVAILABLE'
        );

    }

    const original={

        target:renderer.getRenderTarget(),

        face:renderer.getActiveCubeFace(),

        mip:renderer.getActiveMipmapLevel(),

        autoClear:renderer.autoClear,

        shadow:renderer.shadowMap.enabled,

        shadowUpdate:renderer.shadowMap.needsUpdate,

        clearColor:renderer.getClearColor(
            new T.Color()
        ),

        clearAlpha:renderer.getClearAlpha()

    };

    let model,target;

    try{

        // ======================================
        // CREATE REAL BUILDING MODEL
        // ======================================

        model=createBuildingModel(view,r);

        // ======================================
        // 12D-R3 MATERIAL COLOR CORRECTION
        // ======================================

        if(!STARTER_CODES.has(r.code)){

            const seen=new Set();

            model.group.traverse(n=>{

                if(!n.isMesh)return;

                const materials=Array.isArray(n.material)
                    ?n.material
                    :[n.material];

                for(const m of materials){

                    if(m?.color&&!seen.has(m)){

                        seen.add(m);

                        m.color.convertSRGBToLinear();

                    }

                }

            });

        }

        // ======================================
        // ISOLATED THUMBNAIL SCENE
        // ======================================

        const scene=new T.Scene();

        scene.background=new T.Color(
            0xf3ead5
        );

        scene.add(model.group);

        // ======================================
        // 12D-R3 STUDIO LIGHTING
        // ======================================

        const hemi=new T.HemisphereLight(
            0xe2efff,
            0x74624c,
            0.76
        );

        hemi.color.convertSRGBToLinear();

        hemi.groundColor.convertSRGBToLinear();

        scene.add(hemi);

        const sun=new T.DirectionalLight(
            0xffedcf,
            1.55
        );

        sun.color.convertSRGBToLinear();

        sun.position.set(-5,9,7);

        scene.add(sun);

        const fill=new T.DirectionalLight(
            0xffffff,
            0.30
        );

        fill.position.set(5,3,-4);

        scene.add(fill);

        // ======================================
        // CAMERA SETUP
        // ======================================

        const center=model.bounds.getCenter(
            new T.Vector3()
        );

        const radius=Math.max(
            1,
            model.bounds.getSize(
                new T.Vector3()
            ).length()/2
        );

        const camera=new T.OrthographicCamera(

            -1,
            1,
            1,
            -1,
            .01,
            radius*20

        );

        camera.position.copy(center).add(

            new T.Vector3(
                1,.83,1.3
            )
            .normalize()
            .multiplyScalar(radius*6)

        );

        camera.lookAt(center);

        camera.updateMatrixWorld(true);

        // ======================================
        // AUTOMATIC MODEL FITTING
        // ======================================

        const {min,max}=model.bounds;

        let left=Infinity;
        let right=-Infinity;
        let bottom=Infinity;
        let top=-Infinity;

        for(const x of [min.x,max.x]){

            for(const y of [min.y,max.y]){

                for(const z of [min.z,max.z]){

                    const p=new T.Vector3(x,y,z)
                        .applyMatrix4(
                            camera.matrixWorldInverse
                        );

                    left=Math.min(left,p.x);
                    right=Math.max(right,p.x);

                    bottom=Math.min(bottom,p.y);
                    top=Math.max(top,p.y);

                }

            }

        }

        const cx=(left+right)/2;
        const cy=(bottom+top)/2;

        const half=Math.max(

            (top-bottom)/2,

            (right-left)/2/(W/H),

            .01

        )*1.13;

        Object.assign(camera,{

            left:cx-half*W/H,

            right:cx+half*W/H,

            top:cy+half,

            bottom:cy-half

        });

        camera.updateProjectionMatrix();

        // ======================================
        // OFFSCREEN RENDER TARGET
        // ======================================

        target=new T.WebGLRenderTarget(

            W,
            H,

            {

                depthBuffer:true,

                stencilBuffer:false,

                minFilter:T.LinearFilter,

                magFilter:T.LinearFilter

            }

        );

        target.texture.encoding=T.sRGBEncoding;

        renderer.autoClear=true;

        renderer.shadowMap.enabled=false;

        renderer.setRenderTarget(target);

        renderer.clear(true,true,true);

        renderer.render(scene,camera);

        // ======================================
        // READ IMAGE PIXELS
        // ======================================

        const pixels=new Uint8Array(
            W*H*4
        );

        renderer.readRenderTargetPixels(

            target,

            0,
            0,

            W,
            H,

            pixels

        );

        const canvas=document.createElement(
            'canvas'
        );

        canvas.width=W;
        canvas.height=H;

        const ctx=canvas.getContext('2d');

        if(!ctx){

            throw Error(
                'THUMBNAIL_2D_UNAVAILABLE'
            );

        }

        const image=ctx.createImageData(W,H);

        const stride=W*4;

        for(let y=0;y<H;y++){

            const start=(H-1-y)*stride;

            image.data.set(

                pixels.subarray(
                    start,
                    start+stride
                ),

                y*stride

            );

        }

        ctx.putImageData(image,0,0);

        const src=canvas.toDataURL(
            'image/png'
        );

        if(
            !src.startsWith(
                'data:image/png;base64,'
            )
        ){

            throw Error(
                'THUMBNAIL_ENCODE_FAILED'
            );

        }

        return src;

    }finally{

        // ======================================
        // RESTORE ORIGINAL FARM RENDERER
        // ======================================

        renderer.setRenderTarget(

            original.target,

            original.face,

            original.mip

        );

        renderer.autoClear=original.autoClear;

        renderer.shadowMap.enabled=
            original.shadow;

        renderer.shadowMap.needsUpdate=
            original.shadowUpdate;

        renderer.setClearColor(

            original.clearColor,

            original.clearAlpha

        );

        target?.dispose();

        model?.dispose();

        if(!view.dead){

            view.draw();

        }

    }

}

// ======================================
// 03. DISPLAY THUMBNAIL
// ======================================

function showImage(box,r,src){

    const img=document.createElement('img');

    img.alt=r.name;

    img.width=W;
    img.height=H;

    img.decoding='async';

    img.draggable=false;

    img.style.cssText=`
        display:block;
        width:100%;
        height:100%;
        object-fit:contain;
        pointer-events:none;
    `;

    img.src=src;

    box.dataset.thumbState='ready';

    box.replaceChildren(img);

}

// ======================================
// 04. STOP THUMBNAIL GENERATION
// ======================================

export function stopBuildingThumbnails(){

    if(!batch)return;

    const b=batch;

    batch=null;

    if(b.frame!==null){

        cancelAnimationFrame(b.frame);

    }

}

// ======================================
// 05. MOUNT BUILDING THUMBNAILS
// ======================================

export function mountBuildingThumbnails(

    view,

    list,

    rows

){

    stopBuildingThumbnails();

    if(

        !view||

        view.dead||

        !list?.isConnected||

        !Array.isArray(rows)

    )return;

    const cards=Array.from(

        list.querySelectorAll(
            '.shc-row'
        )

    );

    if(cards.length!==rows.length)return;

    const cache=cacheFor(view);

    const b={

        view,

        list,

        cache,

        queue:[],

        frame:null,

        total:rows.length,

        failed:0

    };

    batch=b;

    rows.forEach((r,i)=>{

        const box=document.createElement('div');

        box.dataset.buildingThumb=r.code;

        box.dataset.thumbState='pending';

        box.style.cssText=`
            width:100%;
            aspect-ratio:4/3;
            overflow:hidden;
            border-radius:6px;
            background:#f3ead5;
            display:grid;
            place-items:center;
        `;

        cards[i].prepend(box);

        const src=cache.images.get(
            key(r)
        );

        if(src){

            showImage(box,r,src);

        }else{

            b.queue.push({
                r,
                box
            });

        }

    });

    // ======================================
    // ONE THUMBNAIL PER FRAME
    // ======================================

    function step(){

        b.frame=null;

        if(

            batch!==b||

            view.dead||

            !list.isConnected

        ){

            if(batch===b){

                stopBuildingThumbnails();

            }

            return;

        }

        const item=b.queue.shift();

        if(!item)return;

        try{

            const src=renderThumbnail(

                view,

                item.r

            );

            if(cache.images.size>=64){

                cache.images.delete(

                    cache.images.keys().next().value

                );

            }

            cache.images.set(

                key(item.r),

                src

            );

            cache.generated++;

            showImage(

                item.box,

                item.r,

                src

            );

        }catch(error){

            b.failed++;

            item.box.dataset.thumbState='failed';

            item.box.textContent=
                'ไม่มีภาพตัวอย่าง';

            item.box.style.fontSize='12px';

            console.warn(

                'SH3D_BUILDING_THUMBNAIL',

                item.r.code,

                error?.message

            );

        }

        if(batch===b&&b.queue.length){

            b.frame=requestAnimationFrame(step);

        }

    }

    if(b.queue.length){

        b.frame=requestAnimationFrame(step);

    }

}

// ======================================
// 06. THUMBNAIL STATUS
// ======================================

export function getBuildingThumbnailStatus(){

    const b=batch;

    if(

        !b||

        !b.list.isConnected||

        b.view.dead

    ){

        return {

            version:THUMBNAIL_VERSION,

            active:false,

            ready:0,

            pending:0,

            failed:0,

            cached:0,

            generated:0

        };

    }

    const ready=b.list.querySelectorAll(

        '[data-thumb-state="ready"]'

    ).length;

    return {

        version:THUMBNAIL_VERSION,

        active:true,

        total:b.total,

        ready,

        pending:b.total-ready-b.failed,

        failed:b.failed,

        cached:b.cache.images.size,

        generated:b.cache.generated

    };

}