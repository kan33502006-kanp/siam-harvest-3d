/** Siam Harvest 3D — 11H-04.06-G Realistic Pond Water */

export const WATER_PROFILE='THAI_POND_WATER_V1';

let controller=null;

// Standard PBR lighting and shadows are retained from Three.js r128.

function build(view){

  const T=view.T;

  const grid=view.grid;

  const candidates=grid.children.filter(

    n=>n.isMesh&&
      n.material===view.m.water&&
      n.geometry?.type==='CylinderGeometry'
  );

  if(candidates.length!==1){

    throw new Error('POND_MESH_NOT_UNIQUE');
  }

  const pond=candidates[0];

  const original=pond.material;

  const originalCast=pond.castShadow;

  const originalReceive=pond.receiveShadow;

  const material=original.clone();

  const time={value:0};

  const item={

    view,

    grid,

    pond,

    original,

    originalCast,

    originalReceive,

    material,

    time,

    ticks:0,

    shaderHooks:0,

    shaderError:null
  };

  const color=hex=>

    new T.Color(hex).convertSRGBToLinear();

  const uniforms={

    uShWaterTime:time,

    uShWaterScale:{
      value:new T.Vector2(
        pond.scale.x,
        pond.scale.z
      )
    },

    uShDeep:{
      value:color(0x2b7773)
    },

    uShShallow:{
      value:color(0x7bc5ad)
    },

    uShSand:{
      value:color(0xb4ba83)
    },

    uShSky:{
      value:color(0xb7deeb)
    }
  };

  // PBR WATER MATERIAL

  material.name='SH3D_POND_WATER_V1';

  material.color.setHex(0xffffff);

  material.roughness=.26;

  material.metalness=.04;

  material.transparent=false;

  material.depthWrite=true;

  material.customProgramCacheKey=()=>WATER_PROFILE;

  // SHADER INTEGRATION

  material.onBeforeCompile=shader=>{

    const replace=(source,token,code)=>{

      if(!source.includes(token)){

        throw new Error(
          'WATER_SHADER_CHUNK_MISSING:'+token
        );
      }

      return source.replace(token,code);
    };

    try{

      Object.assign(shader.uniforms,uniforms);

      // VERTEX SHADER

      shader.vertexShader=replace(

        shader.vertexShader,

        '#include <common>',

        '#include <common>\nvarying vec3 vShPondLocal;'
      );

      shader.vertexShader=replace(

        shader.vertexShader,

        '#include <begin_vertex>',

        '#include <begin_vertex>\nvShPondLocal=position;'
      );

      // FRAGMENT SHADER UNIFORMS

      shader.fragmentShader=replace(

        shader.fragmentShader,

        '#include <common>',

        `#include <common>

        varying vec3 vShPondLocal;

        uniform float uShWaterTime;

        uniform vec2 uShWaterScale;

        uniform vec3 uShDeep;

        uniform vec3 uShShallow;

        uniform vec3 uShSand;

        uniform vec3 uShSky;`
      );

      // WATER COLOR AND ANIMATION

      shader.fragmentShader=replace(

        shader.fragmentShader,

        '#include <color_fragment>',

        `#include <color_fragment>

        vec2 p=vShPondLocal.xz*uShWaterScale;

        float t=uShWaterTime;

        float radius=length(vShPondLocal.xz);

        float shore=smoothstep(.48,.98,radius);

        float a=dot(p,vec2(3.5,2.1))+t*1.32;

        float b=dot(p,vec2(-2.4,4.6))-t*.94;

        float c=dot(p,vec2(7.8,-5.0))+t*.52;

        float wave=
          .5*sin(a)+
          .32*sin(b)+
          .18*sin(c);

        // Deep and shallow water.

        vec3 water=mix(
          uShDeep,
          uShShallow,
          shore
        );

        water=mix(
          water,
          uShSand,
          .32*smoothstep(.92,1.0,radius)
        );

        // Animated shallow-water caustics.

        float caustic=pow(
          .5+.5*sin(a+b+sin(c)*.6),
          7.0
        );

        water+=uShShallow*(
          .16*caustic*shore+
          .07*wave
        );

        // Expanding ripple rings.

        float r=length(
          p-vec2(-.45,.45)
        );

        float ring=.5+.5*sin(r*19.0-t*3.0);

        float ripple=pow(ring,12.0)*
          smoothstep(.12,.25,r)*
          (1.0-smoothstep(.7,1.35,r));

        water=mix(
          water,
          uShSky,
          .20*ripple
        );

        // Shoreline highlight.

        float edge=
          smoothstep(.935,.975,radius)*
          (1.0-smoothstep(.975,1.0,radius));

        water=mix(
          water,
          uShSky,
          .17*edge
        );

        diffuseColor.rgb=water;`
      );

      // WAVE NORMALS AND FRESNEL

      shader.fragmentShader=replace(

        shader.fragmentShader,

        '#include <normal_fragment_maps>',

        `#include <normal_fragment_maps>

        if(vShPondLocal.y>0.025){

          vec2 slope=

            .018*cos(a)*vec2(3.5,2.1)+

            .009*cos(b)*vec2(-2.4,4.6)+

            .004*cos(c)*vec2(7.8,-5.0);

          vec3 waterNormal=normalize(

            vec3(-slope.x,1.0,-slope.y)
          );

          normal=normalize(
            mat3(viewMatrix)*waterNormal
          );

          vec3 eye=isOrthographic

            ?vec3(0.0,0.0,1.0)

            :normalize(vViewPosition);

          float fresnel=.04+.96*pow(

            1.0-clamp(
              dot(normal,eye),
              0.0,
              1.0
            ),

            5.0
          );

          // Stylized sky tint.

          diffuseColor.rgb=mix(

            diffuseColor.rgb,

            uShSky,

            min(.38,fresnel*.8)
          );
        }`
      );

      item.shaderHooks++;

      item.shaderError=null;

    }catch(error){

      item.shaderError=error.message;

      throw error;
    }
  };

  // APPLY WATER MATERIAL

  try{

    view.materials.add(material);

    pond.material=material;

    pond.castShadow=false;

    pond.receiveShadow=true;

    material.needsUpdate=true;

    view.canvas.dataset.waterProfile=WATER_PROFILE;

    view.draw();

    return item;

  }catch(error){

    pond.material=original;

    pond.castShadow=originalCast;

    pond.receiveShadow=originalReceive;

    view.materials.delete(material);

    material.dispose();

    delete view.canvas.dataset.waterProfile;

    throw error;
  }
}

// RESOURCE CLEANUP

function release(item){

  if(!item)return;

  const {

    view,

    grid,

    pond,

    original,

    material,

    originalCast,

    originalReceive

  }=item;

  // Original scene owns the pond geometry.

  if(!view.dead){

    if(

      grid===view.grid&&

      pond.parent===grid

    ){

      pond.material=original;

      pond.castShadow=originalCast;

      pond.receiveShadow=originalReceive;
    }

    if(view.materials.delete(material)){

      material.dispose();
    }

    delete view.canvas.dataset.waterProfile;

    view.draw();
  }
}

// INITIALIZE MODULE

export function initializeFarmWater(

  farmScene,

  gameState,

  authUI

){

  if(controller?.running){

    return {

      success:true,

      code:'WATER_ALREADY_RUNNING'
    };
  }

  if(

    !farmScene?.running||

    !farmScene.world?.isConnected

  ){

    return {

      success:false,

      code:'FARM_SCENE_NOT_READY'
    };
  }

  const c={

    running:true,

    current:null,

    error:null,

    queued:false,

    timer:null,

    last:0,

    observer:null,

    unsubState:null,

    unsubAuth:null,

    onVisibility:null
  };

  controller=c;

  // STOP ANIMATION

  const stopTimer=()=>{

    if(c.timer!==null){

      clearTimeout(c.timer);
    }

    c.timer=null;

    c.last=0;
  };

  // RUNTIME VALIDATION

  const valid=item=>

    item&&

    !item.view.dead&&

    item.view.canvas.isConnected&&

    item.view===farmScene.view&&

    item.grid===item.view.grid&&

    item.pond.parent===item.grid&&

    farmScene.valid(farmScene.context);

  // ANIMATION CONTROLLER

  const startTimer=()=>{

    if(

      !c.running||

      document.hidden||

      c.timer!==null||

      !valid(c.current)

    )return;

    const item=c.current;

    // Mobile: approximately 12 updates/sec.
    // Desktop: approximately 20 updates/sec.

    const delay=item.view.mobile?83:50;

    c.last=performance.now();

    const tick=()=>{

      c.timer=null;

      if(

        !c.running||

        document.hidden

      )return;

      if(

        !valid(item)||

        c.current!==item

      ){

        schedule();

        return;
      }

      const now=performance.now();

      const elapsed=Math.min(

        .15,

        Math.max(
          0,
          (now-c.last)/1000
        )
      );

      c.last=now;

      item.time.value+=elapsed;

      item.ticks++;

      item.view.draw();

      c.timer=setTimeout(
        tick,
        delay
      );
    };

    c.timer=setTimeout(
      tick,
      delay
    );
  };

  // SCENE SYNCHRONIZATION

  const sync=()=>{

    c.queued=false;

    if(!c.running)return;

    if(valid(c.current)){

      startTimer();

      return;
    }

    stopTimer();

    release(c.current);

    c.current=null;

    const view=farmScene.view;

    if(

      !view||

      view.dead||

      !view.canvas?.isConnected||

      !farmScene.valid(farmScene.context)

    ){

      c.error=null;

      return;
    }

    try{

      c.current=build(view);

      c.error=null;

      startTimer();

    }catch(error){

      c.error=

        error?.message||

        'WATER_BUILD_FAILED';

      console.error(
        'SH3D_WATER',
        c.error
      );
    }
  };

  const schedule=()=>{

    if(!c.running||c.queued)return;

    c.queued=true;

    queueMicrotask(sync);
  };

  // PAUSE WHEN PAGE IS HIDDEN

  c.onVisibility=()=>{

    if(document.hidden){

      stopTimer();

    }else{

      schedule();
    }
  };

  // EVENT SUBSCRIPTIONS

  try{

    c.observer=

      new MutationObserver(schedule);

    c.observer.observe(

      farmScene.world,

      {childList:true}
    );

    c.unsubState=

      gameState.subscribe(schedule);

    c.unsubAuth=

      authUI.subscribePlayerRuntime(schedule);

    document.addEventListener(

      'visibilitychange',

      c.onVisibility
    );

    schedule();

    return {

      success:true,

      code:'WATER_READY'
    };

  }catch(error){

    destroyFarmWater();

    return {

      success:false,

      code:'WATER_START_FAILED'
    };
  }
}

// DIAGNOSTIC STATUS

export function getFarmWaterStatus(){

  const c=controller;

  const item=c?.current;

  const active=Boolean(

    c?.running&&

    item&&

    !item.view.dead&&

    item.view.canvas.isConnected&&

    item.grid===item.view.grid&&

    item.pond.parent===item.grid&&

    item.pond.material===item.material
  );

  return {

    running:!!c?.running,

    active,

    error:c?.error??item?.shaderError??null,

    timerActive:c?.timer!=null,

    profile:active?WATER_PROFILE:null,

    mobile:active?item.view.mobile:null,

    targetHz:active
      ?(item.view.mobile?12:20)
      :0,

    elapsed:active?item.time.value:0,

    ticks:active?item.ticks:0,

    shaderHooks:active?item.shaderHooks:0,

    materialName:active?item.material.name:null,

    center:active?{

      x:item.pond.position.x,

      y:item.pond.position.y,

      z:item.pond.position.z

    }:null,

    radius:active?{

      x:item.pond.scale.x,

      z:item.pond.scale.z

    }:null,

    vertices:active
      ?item.pond.geometry.attributes.position.count
      :0,

    receivesShadow:
      active&&item.pond.receiveShadow,

    castsShadow:
      active&&item.pond.castShadow
  };
}

// DESTROY MODULE

export function destroyFarmWater(){

  const c=controller;

  if(!c)return;

  c.running=false;

  if(c.timer!==null){

    clearTimeout(c.timer);
  }

  c.timer=null;

  c.observer?.disconnect();

  c.unsubState?.();

  c.unsubAuth?.();

  document.removeEventListener(

    'visibilitychange',

    c.onVisibility
  );

  release(c.current);

  c.current=null;

  controller=null;
}