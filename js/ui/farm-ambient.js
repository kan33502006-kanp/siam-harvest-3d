/** Siam Harvest 3D — 11H-04.06-H Ambient Animation */

export const AMBIENT_PROFILE='THAI_AMBIENT_V1';

let controller=null;

// WIND MATERIAL AND DYNAMIC SHADOWS

function windMaterial(material,time,kind,item){

  material.name='SH3D_WIND_'+kind;

  material.customProgramCacheKey=()=>
    AMBIENT_PROFILE+'_'+kind;

  material.onBeforeCompile=shader=>{

    const common='#include <common>';

    const begin='#include <begin_vertex>';

    if(

      !shader.vertexShader.includes(common)||

      !shader.vertexShader.includes(begin)

    ){

      item.shaderError='WIND_SHADER_CHUNK_MISSING';

      throw new Error(item.shaderError);
    }

    shader.uniforms.uShWindTime=time;

    shader.vertexShader=shader.vertexShader.replace(

      common,

      common+'\nuniform float uShWindTime;'
    );

    shader.vertexShader=shader.vertexShader.replace(

      begin,

      `#include <begin_vertex>

      float windY=max(position.y,0.0);

      float windPhase=

        position.x*.37+

        position.z*.26+

        uShWindTime*1.65;

      float windStrength=

        .040*smoothstep(.015,.40,windY)+

        .085*smoothstep(.60,4.80,windY);

      transformed.x+=

        windStrength*sin(windPhase);

      transformed.z+=

        .60*windStrength*

        sin(windPhase*.83+1.1);

      `
    );

    if(kind==='COLOR'){

      item.colorHooks++;

    }else{

      item.depthHooks++;
    }
  };

  material.needsUpdate=true;

  return material;
}

// BUILD AMBIENT SCENE

function build(view,isCurrent){

  const T=view.T;

  const grid=view.grid;

  const veg=view.vegetationGroup;

  const env=grid.children.find(

    g=>g.name==='SH3D_ENVIRONMENT_V1'
  );

  if(!veg||veg.parent!==grid||!env){

    throw new Error('AMBIENT_SCENE_NOT_READY');
  }

  const group=new T.Group();

  group.name='SH3D_AMBIENT_V1';

  const time={value:0};

  const item={

    view,

    grid,

    veg,

    env,

    group,

    time,

    entries:[],

    materials:[],

    geometries:[],

    butterflies:[],

    birds:[],

    colorHooks:0,

    depthHooks:0,

    shaderError:null,

    frames:0,

    last:0,

    mounted:false,

    hook:null,

    previous:view.scene.onBeforeRender
  };

  // RESOURCE OWNERSHIP

  const ownedMaterial=m=>{

    item.materials.push(m);

    view.materials.add(m);

    return m;
  };

  const material=hex=>{

    const m=view.mat(hex,{

      side:T.DoubleSide,

      roughness:.85
    });

    m.color.convertSRGBToLinear();

    item.materials.push(m);

    return m;
  };

  const mesh=(parent,geometry,mat,x=0,y=0,z=0)=>{

    item.geometries.push(geometry);

    const m=new T.Mesh(geometry,mat);

    m.position.set(x,y,z);

    m.castShadow=false;

    m.receiveShadow=false;

    parent.add(m);

    return m;
  };

  // WING GEOMETRY

  const wing=(parent,points,mat)=>{

    const shape=new T.Shape();

    points.forEach(([x,y],i)=>{

      if(i===0){

        shape.moveTo(x,y);

      }else{

        shape.lineTo(x,y);
      }
    });

    shape.closePath();

    const g=new T.ShapeGeometry(shape);

    g.rotateX(-Math.PI/2);

    return mesh(parent,g,mat);
  };

  try{

    // EXISTING VEGETATION AND REEDS

    const reedColors=[

      0x55783b,

      0x9b713a

    ].map(

      n=>new T.Color(n).convertSRGBToLinear()
    );

    const reeds=[];

    env.traverse(n=>{

      if(

        n.isMesh&&

        reedColors.some(c=>

          n.material?.color?.equals(c)
        )

      ){

        reeds.push(n);
      }
    });

    const targets=[

      ...veg.children,

      ...reeds
    ];

    for(const node of targets){

      if(

        !node.isMesh||

        !node.material?.isMeshStandardMaterial

      ){

        throw new Error(
          'WIND_MATERIAL_UNSUPPORTED'
        );
      }

      const original=node.material;

      const originalDepth=node.customDepthMaterial;

      const color=ownedMaterial(
        original.clone()
      );

      windMaterial(
        color,time,'COLOR',item
      );

      const depth=ownedMaterial(

        new T.MeshDepthMaterial({

          depthPacking:T.RGBADepthPacking,

          side:original.side
        })
      );

      windMaterial(
        depth,time,'DEPTH',item
      );

      item.entries.push({

        node,

        original,

        originalDepth,

        color,

        depth
      });
    }

    // BUTTERFLY MATERIALS

    const orange=material(0xf3a13a);

    const yellow=material(0xf6d35a);

    const dark=material(0x5f4932);

    const white=material(0xece6d2);

    const grey=material(0x727a79);

    // BUTTERFLY MODELS

    const butterflyCount=view.mobile?2:4;

    for(let i=0;i<butterflyCount;i++){

      const root=new T.Group();

      root.name='SH3D_BUTTERFLY';

      group.add(root);

      const left=new T.Group();

      const right=new T.Group();

      root.add(left,right);

      const body=mesh(

        root,

        new T.SphereGeometry(.065,6,4),

        dark
      );

      body.scale.set(.32,.42,1.4);

      const points=[

        [0,0],

        [.13,.09],

        [.25,.04],

        [.22,-.065],

        [.12,-.13],

        [0,-.035]
      ];

      const mat=i%2?yellow:orange;

      wing(left,points,mat);

      wing(right,points,mat);

      right.scale.x=-1;

      item.butterflies.push({

        root,

        left,

        right,

        i
      });
    }

    // BIRD MODELS

    const birdCount=view.mobile?2:3;

    for(let i=0;i<birdCount;i++){

      const root=new T.Group();

      root.name='SH3D_BIRD';

      group.add(root);

      const body=mesh(

        root,

        new T.SphereGeometry(.20,8,5),

        white
      );

      body.scale.set(.52,.62,1.25);

      const left=new T.Group();

      const right=new T.Group();

      root.add(left,right);

      left.position.x=.055;

      right.position.x=-.055;

      const points=[

        [0,.065],

        [.29,.02],

        [.57,-.105],

        [.31,-.19],

        [.10,-.12],

        [0,-.055]
      ];

      wing(left,points,white);

      wing(right,points,white);

      right.scale.x=-1;

      wing(

        root,

        [

          [-.09,-.11],

          [.09,-.11],

          [.12,-.28],

          [0,-.24],

          [-.12,-.28]
        ],

        grey
      );

      item.birds.push({

        root,

        left,

        right,

        i
      });
    }

    // WILDLIFE ANIMATION

    const animate=t=>{

      const {W,D}=view.plan;

      // BUTTERFLY FLIGHT

      for(const b of item.butterflies){

        const a=t*.70+b.i*2.39;

        b.root.position.set(

          -1.25-.40*Math.sin(a),

          .95+.25*Math.sin(a*1.8),

          (b.i+1)*D/(butterflyCount+1)+
            1.15*Math.cos(a)
        );

        b.root.rotation.y=Math.atan2(

          .40*Math.cos(a),

          1.15*Math.sin(a)
        );

        const flap=.76*Math.sin(

          t*13+b.i*1.2
        );

        b.left.rotation.z=flap;

        b.right.rotation.z=-flap;
      }

      // BIRD FLOCK FLIGHT

      for(const b of item.birds){

        const a=t*.19+b.i*.20;

        const rx=W*.62;

        const rz=D*.64;

        b.root.position.set(

          W*.5+rx*Math.cos(a),

          6.8+b.i*.35+
            .20*Math.sin(a*3),

          D*.5+rz*Math.sin(a)
        );

        b.root.rotation.y=Math.atan2(

          rx*Math.sin(a),

          -rz*Math.cos(a)
        );

        const flap=.55*Math.sin(

          t*5.8+b.i*.6
        );

        b.left.rotation.z=flap;

        b.right.rotation.z=-flap;
      }

      group.updateMatrixWorld(true);
    };

    // APPLY WIND MATERIALS

    for(const entry of item.entries){

      entry.node.material=entry.color;

      entry.node.customDepthMaterial=entry.depth;
    }

    grid.add(group);

    item.mounted=true;

    animate(0);

    // SHARED SCENE RENDER HOOK
    // No additional requestAnimationFrame or timer.

    item.hook=function(...args){

      if(typeof item.previous==='function'){

        item.previous.apply(this,args);
      }

      if(

        !isCurrent()||

        document.hidden

      )return;

      const now=performance.now();

      const dt=item.last

        ?Math.min(

          .15,

          Math.max(
            0,
            (now-item.last)/1000
          )
        )

        :0;

      item.last=now;

      time.value+=dt;

      animate(time.value);

      item.frames++;
    };

    view.scene.onBeforeRender=item.hook;

    view.canvas.dataset.ambientProfile=
      AMBIENT_PROFILE;

    view.draw();

    return item;

  }catch(error){

    release(item);

    throw error;
  }
}

// RESOURCE CLEANUP

function release(item){

  if(!item)return;

  const {

    view,

    grid,

    group,

    entries,

    materials,

    geometries

  }=item;

  if(view.scene.onBeforeRender===item.hook){

    view.scene.onBeforeRender=item.previous;
  }

  if(view.dead)return;

  for(const e of entries){

    if(e.node.material===e.color){

      e.node.material=e.original;
    }

    if(e.node.customDepthMaterial===e.depth){

      e.node.customDepthMaterial=
        e.originalDepth;
    }
  }

  // The original scene owns disposed terrain geometry.

  if(

    group.parent===grid||

    !item.mounted

  ){

    group.parent?.remove(group);

    for(const geo of geometries){

      geo.dispose();
    }
  }

  group.clear();

  for(const m of materials){

    if(view.materials.delete(m)){

      m.dispose();
    }
  }

  delete view.canvas.dataset.ambientProfile;

  view.draw();
}

// INITIALIZE MODULE

export function initializeFarmAmbient(

  farmScene,

  gameState,

  authUI

){

  if(controller?.running){

    return {

      success:true,

      code:'AMBIENT_ALREADY_RUNNING'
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

    observer:null,

    unsubState:null,

    unsubAuth:null
  };

  controller=c;

  // RUNTIME VALIDATION

  const valid=item=>

    item&&

    !item.view.dead&&

    item.view.canvas.isConnected&&

    item.view===farmScene.view&&

    item.grid===item.view.grid&&

    item.group.parent===item.grid&&

    item.env.parent===item.grid&&

    farmScene.valid(farmScene.context);

  // SAFE SCENE SYNCHRONIZATION

  const sync=()=>{

    c.queued=false;

    if(!c.running)return;

    if(valid(c.current))return;

    release(c.current);

    c.current=null;

    const v=farmScene.view;

    if(

      !v||

      v.dead||

      !v.canvas?.isConnected||

      !farmScene.valid(farmScene.context)

    ){

      c.error=null;

      return;
    }

    try{

      c.current=build(

        v,

        ()=>c.running&&valid(c.current)
      );

      c.error=null;

    }catch(error){

      c.error=

        error?.message||

        'AMBIENT_BUILD_FAILED';

      console.error(

        'SH3D_AMBIENT',

        c.error
      );
    }
  };

  const schedule=()=>{

    if(!c.running||c.queued)return;

    c.queued=true;

    queueMicrotask(sync);
  };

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

    schedule();

    return {

      success:true,

      code:'AMBIENT_READY'
    };

  }catch(error){

    destroyFarmAmbient();

    return {

      success:false,

      code:'AMBIENT_START_FAILED'
    };
  }
}

// DIAGNOSTIC STATUS

export function getFarmAmbientStatus(){

  const c=controller;

  const item=c?.current;

  const active=Boolean(

    c?.running&&

    item&&

    !item.view.dead&&

    item.view.canvas.isConnected&&

    item.grid===item.view.grid&&

    item.group.parent===item.grid&&

    item.view.scene.onBeforeRender===item.hook
  );

  const snapshot=b=>({

    x:b.root.position.x,

    y:b.root.position.y,

    z:b.root.position.z,

    wing:b.left.rotation.z
  });

  return {

    running:!!c?.running,

    active,

    error:c?.error??item?.shaderError??null,

    profile:active?AMBIENT_PROFILE:null,

    mobile:active?item.view.mobile:null,

    frames:active?item.frames:0,

    elapsed:active?item.time.value:0,

    colorHooks:active?item.colorHooks:0,

    depthHooks:active?item.depthHooks:0,

    windMeshes:active?item.entries.length:0,

    butterflies:active

      ?item.butterflies.map(snapshot)

      :[],

    birds:active

      ?item.birds.map(snapshot)

      :[],

    addedVertices:active

      ?item.geometries.reduce(

        (n,g)=>n+g.attributes.position.count,

        0

      )

      :0,

    addedMeshes:active

      ?item.geometries.length

      :0,

    renderMode:'SHARED_SCENE_RENDER_HOOK'
  };
}

// DESTROY MODULE

export function destroyFarmAmbient(){

  const c=controller;

  if(!c)return;

  c.running=false;

  c.observer?.disconnect();

  c.unsubState?.();

  c.unsubAuth?.();

  release(c.current);

  c.current=null;

  controller=null;
}