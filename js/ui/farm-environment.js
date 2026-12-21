/** Siam Harvest 3D — 11H-04.06-E Environmental Decoration */
export const ENVIRONMENT_PROFILE='THAI_ENVIRONMENT_V1';

let controller=null;

function build(view){
  const T=view.T,{W,D}=view.plan;
  const group=new T.Group();
  group.name='SH3D_ENVIRONMENT_V1';
  const solids=new T.Group(),flat=new T.Group();
  group.add(solids,flat);
  const materials=[],records=[];
  let seed=(27183+W*71+D*131)>>>0;

  const rng=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };

  const material=(hex,options={})=>{
    const m=view.mat(hex,options);
    m.color.convertSRGBToLinear();
    materials.push(m);
    return m;
  };

  const bounds=mesh=>{
    mesh.updateMatrixWorld(true);
    return new T.Box3().setFromObject(mesh);
  };

  const add=(kind,geometry,mat,x=0,y=0,z=0,cast=true,rotation=0)=>{
    const mesh=new T.Mesh(geometry,mat);
    mesh.position.set(x,y,z);
    mesh.rotation.y=rotation;
    mesh.castShadow=cast;
    mesh.receiveShadow=true;
    const b=bounds(mesh);

    if(!(b.max.x<=0||b.min.x>=W||b.max.z<=0||b.min.z>=D)){
      geometry.dispose();
      throw new Error('ENVIRONMENT_GRID_INTERSECTION:'+kind);
    }

    records.push({
      kind,
      minX:b.min.x,
      maxX:b.max.x,
      minZ:b.min.z,
      maxZ:b.max.z
    });

    (cast?solids:flat).add(mesh);

    return mesh;
  };

  const segment=(kind,a,b,r0,r1,m)=>{
    const p=new T.Vector3(...a),q=new T.Vector3(...b);
    const delta=q.clone().sub(p),length=delta.length();
    const g=new T.CylinderGeometry(r1,r0,length,view.mobile?6:8);
    const middle=p.clone().add(q).multiplyScalar(.5);

    // Apply orientation to geometry before validating actual bounds.

    g.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0,1,0),delta.normalize())));

    return add(kind,g,m,middle.x,middle.y,middle.z);
  };

  const upright=(kind,r1,r0,h,m,x,y,z,cast=true)=>{
    return add(
      kind,
      new T.CylinderGeometry(r1,r0,h,view.mobile?6:10),
      m,x,y,z,cast
    );
  };

  try{
    const m={
      trailEdge:material(0x9a9460,{side:T.DoubleSide}),
      trail:material(0xb69a69,{side:T.DoubleSide}),
      bamboo:material(0xb29350),
      bambooDark:material(0x78623b),
      bank:material(0x847d53,{side:T.DoubleSide}),
      sand:material(0xb8a77c,{side:T.DoubleSide}),
      rock:material(0x8e8a77),
      reed:material(0x55783b,{side:T.DoubleSide}),
      reedTip:material(0x9b713a),
      ripple:material(0x8bbfc1,{
        roughness:.55,
        side:T.DoubleSide
      }),
      lily:material(0x4e7946,{side:T.DoubleSide}),
      petal:material(0xe5a5b4,{side:T.DoubleSide}),
      jar:material(0x946043),
      rim:material(0x70442e)
    };

    const mob=view.mobile;
    const pondZ=Math.min(D/2,9);

    // Narrow, curved paths outside the playable grid.

    const ribbon=(back,width,y,mat)=>{
      const n=back===null
        ?16
        :Math.min(
          mob?56:96,
          Math.max(12,Math.ceil((back?W:D)*2))
        );

      const positions=[],uv=[],indices=[];

      for(let i=0;i<=n;i++){
        const t=i/n;
        const offset=.13*Math.sin(t*Math.PI*5)+.07*Math.sin(t*Math.PI*13);
        const half=width*(.9+.1*Math.sin(t*Math.PI*9));
        const c=-1.08+offset;

        for(const side of [-1,1]){

          if(back===null){

            const a=-Math.PI/2-t*Math.PI/2;
            const r=1.08+side*half;

            positions.push(
              Math.min(0,r*Math.cos(a)),
              y,
              Math.min(0,r*Math.sin(a))
            );

          }else{

            positions.push(
              back?t*W:c+side*half,
              y,
              back?c+side*half:t*D
            );
          }

          uv.push(side===-1?0:1,t);
        }

        if(i<n){
          const a=i*2;
          indices.push(a,a+1,a+2,a+1,a+3,a+2);
        }
      }

      const g=new T.BufferGeometry();

      g.setAttribute(
        'position',
        new T.Float32BufferAttribute(positions,3)
      );

      g.setAttribute(
        'uv',
        new T.Float32BufferAttribute(uv,2)
      );

      g.setIndex(indices);
      g.computeVertexNormals();

      add('path',g,mat,0,0,0,false);
    };

    for(const back of [true,false,null]){
      ribbon(back,.44,.005,m.trailEdge);
      ribbon(back,.34,.011,m.trail);
    }

    // Short bamboo fence sections with open access gaps.

    const fence=(back,start,end)=>{

      if(end-start<.65)return;

      const count=Math.min(
        12,
        Math.max(
          2,
          Math.ceil((end-start)/(mob?1.9:1.65))+1
        )
      );

      const point=t=>back?[t,-.24]:[-.24,t];

      let last=null;

      for(let i=0;i<count;i++){

        const t=start+(end-start)*i/(count-1);
        const [x,z]=point(t);
        const h=.82+rng()*.14;

        upright(
          'fence',.072,.09,h,
          m.bamboo,x,h/2,z
        );

        for(const y of [.25,.65])
          upright(
            'fence',.082,.082,.035,
            m.bambooDark,x,y,z
          );

        if(last){

          for(const y of [.30,.65]){

            segment(
              'fence',
              [last[0],y,last[1]],
              [x,y+.025,z],
              .043,.043,m.bamboo
            );
          }
        }

        last=[x,z];
      }
    };

    fence(true,.45,W*.23);
    fence(true,W*.33,W*.58);
    fence(true,W*.73,W-.45);
    fence(false,.5,D*.12);
    fence(false,D*.54,D*.72);

    // Irregular shoreline bands around the existing pond.

    const shore=(inner,outer,y,mat)=>{

      const n=mob?48:80;

      const positions=[],uv=[],indices=[];

      for(let i=0;i<=n;i++){

        const a=2*Math.PI*i/n;

        const wobble=.014*Math.sin(7*a)+.012*Math.cos(11*a);

        for(const r of [inner,outer+wobble]){

          positions.push(
            -6+2.6*r*Math.cos(a),
            y,
            pondZ+4.2*r*Math.sin(a)
          );

          uv.push(
            (Math.cos(a)+1)/2,
            (Math.sin(a)+1)/2
          );
        }

        if(i<n){
          const j=i*2;
          indices.push(j,j+1,j+2,j+1,j+3,j+2);
        }
      }

      const g=new T.BufferGeometry();

      g.setAttribute(
        'position',
        new T.Float32BufferAttribute(positions,3)
      );

      g.setAttribute(
        'uv',
        new T.Float32BufferAttribute(uv,2)
      );

      g.setIndex(indices);

      g.computeVertexNormals();

      add('shore',g,mat,0,0,0,false);
    };

    shore(.965,1.04,.022,m.bank);
    shore(.985,1.018,.028,m.sand);

    // Shore rocks and reed clusters.

    for(let i=0;i<(mob?9:14);i++){

      const a=2*Math.PI*i/(mob?9:14)+.12;

      const x=-6+2.57*Math.cos(a);

      const z=pondZ+4.12*Math.sin(a);

      const r=.11+rng()*.07;

      const g=new T.IcosahedronGeometry(r,0);

      g.scale(1.3,.68,.85);

      add(
        'rock',g,m.rock,
        x,.095,z,true,rng()*6.28
      );
    }

    for(let i=0;i<(mob?5:7);i++){

      const a=.5+i*2.399;

      const x=-6+2.46*Math.cos(a);

      const z=pondZ+3.96*Math.sin(a);

      for(let j=0;j<3;j++){

        const dx=(j-1)*.067;

        const h=.3+rng()*.28;

        segment(
          'reed',
          [x+dx,.02,z],
          [x+dx+.04,h,z+.04],
          .018,.009,m.reed
        );

        upright(
          'reed',.028,.028,.10,
          m.reedTip,x+dx+.04,h,z+.04
        );
      }
    }

    // Shallow water detail: ripple arcs and floating lily pads.

    const ripples=mob?3:5;

    for(let i=0;i<ripples;i++){

      const r=.19+i*.09;

      const g=new T.RingGeometry(
        r,r+.013,18,1,
        .3+i*.7,
        Math.PI*1.25
      );

      g.rotateX(-Math.PI/2);

      add(
        'ripple',g,m.ripple,
        -6.45,.039,pondZ+.45,false
      );
    }

    for(let i=0;i<(mob?4:7);i++){

      const a=i*2.399,r=.65+rng()*.38;

      const x=-6.15+Math.cos(a)*r;

      const z=pondZ-.65+Math.sin(a)*r;

      const g=new T.CircleGeometry(
        .14+rng()*.045,
        12,.28,Math.PI*2-.4
      );

      g.rotateX(-Math.PI/2);

      add('lily',g,m.lily,x,.045,z,false,a);

      if(i%3===0){

        for(let j=0;j<5;j++){

          const q=j*Math.PI*2/5;

          const petal=new T.SphereGeometry(.045,6,4);

          petal.scale(1,.65,1.35);

          add(
            'lily',petal,m.petal,
            x+Math.cos(q)*.048,
            .078,
            z+Math.sin(q)*.048,
            false,q
          );
        }
      }
    }

    // Terracotta jars in clear spaces beside, not inside, the farm.

    const plants=view.vegetationGroup.userData.records;

    const free=(x,z,r)=>(

      x+r<-.05 &&

      (
        x+r< -8.8||
        x-r> -3.2||
        z+r<pondZ-4.4||
        z-r>pondZ+4.4
      ) &&

      plants.every(p=>
        x+r<p.minX||
        x-r>p.maxX||
        z+r<p.minZ||
        z-r>p.maxZ
      )
    );

    let jars=0;

    for(const x of [-2.25,-2.7,-3.05]){

      for(let j=0;j<18&&jars<2;j++){

        const z=.6+j*Math.max(.35,(D-1.2)/17);

        if(z>D-.2||!free(x,z,.28))continue;

        // Keep the jars separate from one another.

        if(records.some(r=>
          r.kind==='jar'&&
          x+.4>r.minX&&
          x-.4<r.maxX&&
          z+.4>r.minZ&&
          z-.4<r.maxZ
        ))continue;

        const points=[
          [0,0],
          [.14,0],
          [.21,.08],
          [.25,.23],
          [.23,.37],
          [.15,.46],
          [.15,.50],
          [.12,.50],
          [.12,.43],
          [.17,.34],
          [.19,.22],
          [.14,.08],
          [0,.06]
        ].map(p=>new T.Vector2(...p));

        add(
          'jar',
          new T.LatheGeometry(points,mob?10:16),
          m.jar,x,.005,z
        );

        const rim=new T.TorusGeometry(
          .135,.022,5,mob?10:16
        );

        rim.rotateX(-Math.PI/2);

        add('jar',rim,m.rim,x,.505,z);

        jars++;
      }

      if(jars===2)break;
    }

    const sourceMeshes=records.length;

    view.batchBuilding(solids);

    view.batchBuilding(flat);

    for(const mesh of flat.children)
      mesh.castShadow=false;

    const merged=[
      ...solids.children,
      ...flat.children
    ];

    const vertices=merged.reduce(
      (n,v)=>n+v.geometry.getAttribute('position').count,
      0
    );

    const counts={};

    for(const r of records)
      counts[r.kind]=(counts[r.kind]||0)+1;

    const status={
      profile:ENVIRONMENT_PROFILE,
      sourceMeshes,
      batchedMeshes:merged.length,
      vertices,
      counts,
      jars,
      mobile:mob,
      records
    };

    group.userData.environment=status;

    view.grid.add(group);

    view.canvas.dataset.environmentProfile=ENVIRONMENT_PROFILE;

    view.draw();

    return {
      view,
      group,
      materials,
      status
    };

  }catch(error){

    view.clearGroup(group);

    for(const m of materials){

      if(view.materials.delete(m))
        m.dispose();
    }

    throw error;
  }
}

function release(item){

  if(!item)return;

  const {view,group,materials}=item;

  if(!view.dead){

    if(group.parent)
      view.clearGroup(group);

    for(const m of materials){

      if(view.materials.delete(m))
        m.dispose();
    }

    delete view.canvas.dataset.environmentProfile;

    view.draw();
  }
}

export function initializeFarmEnvironment(
  farmScene,
  gameState,
  authUI
){

  if(controller?.running)
    return {
      success:true,
      code:'ENVIRONMENT_ALREADY_RUNNING'
    };

  if(!farmScene?.running||!farmScene.world?.isConnected)
    return {
      success:false,
      code:'FARM_SCENE_NOT_READY'
    };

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

  const sync=()=>{

    c.queued=false;

    if(!c.running)return;

    const view=farmScene.view;

    if(
      !view||
      view.dead||
      !view.canvas?.isConnected||
      !farmScene.valid(farmScene.context)
    ){

      release(c.current);

      c.current=null;
      c.error=null;

      return;
    }

    if(
      c.current?.view===view&&
      c.current.group.parent===view.grid
    )return;

    release(c.current);

    c.current=null;

    try{

      c.current=build(view);

      c.error=null;

    }catch(error){

      c.error=error?.message||'ENVIRONMENT_BUILD_FAILED';

      console.error('SH3D_ENVIRONMENT',c.error);
    }
  };

  const schedule=()=>{

    if(!c.running||c.queued)return;

    c.queued=true;

    queueMicrotask(sync);
  };

  try{

    c.observer=new MutationObserver(schedule);

    c.observer.observe(
      farmScene.world,
      {childList:true}
    );

    c.unsubState=gameState.subscribe(schedule);

    c.unsubAuth=authUI.subscribePlayerRuntime(schedule);

    schedule();

    return {
      success:true,
      code:'ENVIRONMENT_READY'
    };

  }catch(error){

    destroyFarmEnvironment();

    return {
      success:false,
      code:'ENVIRONMENT_START_FAILED'
    };
  }
}

export function getFarmEnvironmentStatus(){

  const c=controller,item=c?.current;

  const active=Boolean(
    c?.running&&
    item&&
    !item.view.dead&&
    item.view.canvas.isConnected&&
    item.group.parent===item.view.grid
  );

  return {

    running:!!c?.running,

    active,

    error:c?.error??null,

    ...(active?{

      ...item.status,

      counts:{...item.status.counts},

      records:item.status.records.map(
        r=>({...r})
      )

    }:{})
  };
}

export function destroyFarmEnvironment(){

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