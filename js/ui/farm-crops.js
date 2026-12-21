/** Siam Harvest 3D — 11H-04.06-F Farm Soil & Crop Models */

export const CROP_PROFILE='THAI_CROP_VISUALS_V1';

let controller=null;

// Visual stage only; the backend remains the authority for harvesting.

export function cropVisualState(p){

  const code=String(p.cropCode??'').trim().toLowerCase();

  const tokens=code.split(/[^a-z0-9]+/);

  const species=tokens.includes('rice')||tokens.includes('paddy')
    ?'rice':tokens.includes('basil')?'basil':'generic';

  const growth=Math.max(0,Math.min(100,Number(p.growth)||0));

  if(p.status==='empty')return {
    species:'none',
    stage:'empty',
    growth:0,
    watered:false,
    ready:false
  };

  return {
    species,
    growth,
    watered:p.watered===true,
    ready:p.status==='ready',
    stage:p.status==='ready'
      ?'ready'
      :growth<25
        ?'seedling'
        :growth<60
          ?'young'
          :'mature'
  };
}

function build(view){

  const T=view.T,mobile=view.mobile;

  const entries=[],materials=[],records=[];

  const root=view.objects;

  const material=(hex,options={})=>{

    const m=view.mat(hex,options);

    m.color.convertSRGBToLinear();

    materials.push(m);

    return m;
  };

  try{

    const m={
      rice:material(0x54873a,{side:T.DoubleSide}),
      riceLight:material(0x86a84a,{side:T.DoubleSide}),
      riceGold:material(0xc6ad56),
      stem:material(0x78943e),
      basil:material(0x33804b,{side:T.DoubleSide}),
      basilLight:material(0x72a85b,{side:T.DoubleSide}),
      generic:material(0x64984c,{side:T.DoubleSide}),
      ready:material(0xe1b54b,{
        metalness:.1,
        roughness:.55
      })
    };

    const add=(g,geo,mat,x=0,y=0,z=0)=>{

      const mesh=new T.Mesh(geo,mat);

      mesh.position.set(x,y,z);

      mesh.castShadow=true;

      mesh.receiveShadow=true;

      g.add(mesh);

      return mesh;
    };

    // REALISTIC FARMLAND

    const bed=(g,p,s)=>{

      const w=p.width*.94,d=p.depth*.94;

      add(
        g,
        new T.BoxGeometry(w,.065,d),
        view.m.earth,
        0,.0325,0
      );

      const nx=mobile?18:24,nz=mobile?10:12;

      const positions=[],uv=[],indices=[];

      const scale=Math.min(p.width,p.depth);

      for(let j=0;j<=nz;j++){

        const v=j/nz;

        for(let i=0;i<=nx;i++){

          const u=i/nx;

          const taper=Math.min(
            1,
            u*10,
            (1-u)*10,
            v*10,
            (1-v)*10
          );

          const ridge=Math.pow(
            .5+.5*Math.cos(2*Math.PI*(u*3-.5)),
            1.35
          );

          const noise=
            .006*Math.sin(i*1.7+j*.79)+
            .004*Math.cos(j*2.15-i*.6);

          const y=
            .06+
            scale*taper*(.025+.065*ridge+noise);

          positions.push(
            (u-.5)*w,
            y,
            (v-.5)*d
          );

          uv.push(u,v);
        }
      }

      for(let j=0;j<nz;j++){

        for(let i=0;i<nx;i++){

          const a=j*(nx+1)+i,b=a+nx+1;

          indices.push(
            a,b,a+1,
            a+1,b,b+1
          );
        }
      }

      const geo=new T.BufferGeometry();

      geo.setAttribute(
        'position',
        new T.Float32BufferAttribute(positions,3)
      );

      geo.setAttribute(
        'uv',
        new T.Float32BufferAttribute(uv,2)
      );

      geo.setIndex(indices);

      geo.computeVertexNormals();

      add(
        g,
        geo,
        s.watered?view.m.wet:view.m.soil
      );

      return .13*scale+.06*(1-scale);
    };

    // PROCEDURAL LEAF GEOMETRY

    const blade=(
      g,x,y,z,length,width,
      angle,rise,drop,mat
    )=>{

      const positions=[],uv=[];

      const n=mobile?3:5;

      const ca=Math.cos(angle),
            sa=Math.sin(angle);

      const pt=(t,side)=>{

        const w=
          side*width*
          Math.max(
            .02,
            Math.pow(
              Math.sin(Math.PI*t),
              .8
            )
          );

        return [

          x+length*t*ca-w*sa,

          y+rise*t-drop*t*t-
            Math.abs(w)*.18,

          z+length*t*sa+w*ca

        ];
      };

      const triangle=(a,b,c)=>{

        positions.push(...a,...b,...c);

        uv.push(0,0,1,0,.5,1);
      };

      for(let i=0;i<n;i++){

        const t=i/n,u=(i+1)/n;

        const a=pt(t,0),b=pt(u,0);

        for(const side of [-1,1]){

          const c=pt(t,side),
                d=pt(u,side);

          triangle(a,c,d);

          triangle(a,d,b);
        }
      }

      const geo=new T.BufferGeometry();

      geo.setAttribute(
        'position',
        new T.Float32BufferAttribute(positions,3)
      );

      geo.setAttribute(
        'uv',
        new T.Float32BufferAttribute(uv,2)
      );

      geo.computeVertexNormals();

      add(g,geo,mat);
    };

    // PLANT STEM

    const stalk=(g,x,y,z,h,r,mat)=>{

      add(
        g,
        new T.CylinderGeometry(
          r*.55,
          r,
          h,
          mobile?5:7
        ),
        mat,
        x,y+h/2,z
      );
    };

    // THAI RICE MODEL

    const rice=(
      g,x,y,z,k,ready,scale,phase
    )=>{

      const h=(.10+.39*k)*scale;

      const radius=(.045+.105*k)*scale;

      const count=mobile?4:6;

      for(let i=0;i<count;i++){

        const a=phase+i*2*Math.PI/count;

        blade(

          g,x,y,z,

          radius*(.88+.09*(i%3)),

          (.006+.008*k)*scale,

          a,

          h*(1.02+.09*(i%2)),

          h*.24,

          i%3===0?m.riceLight:m.rice

        );
      }

      if(k>=.60||ready){

        for(let i=0;i<(mobile?1:2);i++){

          const a=phase+i*Math.PI;

          const dx=Math.cos(a)*.026*scale;

          const dz=Math.sin(a)*.026*scale;

          stalk(
            g,
            x+dx,
            y,
            z+dz,
            h,
            .008*scale,
            m.stem
          );

          if(ready){

            for(let j=0;j<3;j++){

              const geo=
                new T.IcosahedronGeometry(
                  .020*scale,0
                );

              geo.scale(.72,1.65,.72);

              const grain=add(

                g,
                geo,
                m.riceGold,

                x+dx,

                y+h-j*.026*scale,

                z+dz

              );

              grain.rotation.z=.32;
            }
          }
        }
      }
    };

    // BASIL AND GENERIC LEAFY CROPS

    const leafy=(
      g,x,y,z,k,scale,phase,basil
    )=>{

      const h=(.07+.28*k)*scale;

      const r=(.035+.082*k)*scale;

      const width=(.013+.035*k)*scale;

      stalk(
        g,x,y,z,h,
        .008*scale,
        m.stem
      );

      const levels=k<.25?1:2;

      for(let level=0;level<levels;level++){

        const yy=y+h*(.45+.45*level);

        const count=mobile?3:4;

        for(let i=0;i<count;i++){

          const a=
            phase+
            level*1.1+
            i*2*Math.PI/count;

          blade(

            g,x,yy,z,

            r*(1-.14*level),

            width,

            a,

            .053*scale,

            .017*scale,

            basil
              ?(i%3===0?m.basilLight:m.basil)
              :m.generic

          );
        }
      }
    };

    // CREATE PLOT VISUALS

    for(const plot of root.children){

      const p=plot.userData.placement;

      if(p?.kind!=='plot')continue;

      const s=cropVisualState(p);

      const g=new T.Group();

      g.name='SH3D_CROP_VISUAL_V1';

      const originals=plot.children.map(
        node=>({
          node,
          visible:node.visible
        })
      );

      entries.push({
        plot,
        g,
        originals
      });

      const soilY=bed(g,p,s);

      const scale=Math.min(p.width,p.depth);

      let plants=0;

      if(s.stage!=='empty'){

        const k=s.ready?1:s.growth/100;

        const n=s.species==='rice'
          ?(mobile?2:3)
          :2;

        for(let a=0;a<n;a++){

          for(let b=0;b<n;b++){

            const x=
              ((a+.5)/n-.5)*p.width*.68;

            const z=
              ((b+.5)/n-.5)*p.depth*.68;

            const phase=
              a*2.399+
              b*1.73+
              p.index*.7;

            if(s.species==='rice'){

              rice(
                g,x,soilY,z,
                k,s.ready,scale,phase
              );

            }else{

              leafy(
                g,x,soilY,z,
                k,scale,phase,
                s.species==='basil'
              );
            }

            plants++;
          }
        }

        // Ready marker — backend ready only.

        if(s.ready){

          const geo=
            new T.OctahedronGeometry(
              .038*scale,0
            );

          add(
            g,geo,m.ready,
            p.width*.36,
            .22*scale,
            p.depth*.36
          );
        }
      }

      const count=g.children.length;

      view.batchBuilding(g);

      const b=new T.Box3().setFromObject(g);

      const eps=1e-6;

      if(

        b.min.x< -p.width/2-eps ||

        b.max.x>p.width/2+eps ||

        b.min.z< -p.depth/2-eps ||

        b.max.z>p.depth/2+eps

      ){

        throw new Error(
          'CROP_FOOTPRINT_OVERFLOW'
        );
      }

      const vertices=g.children.reduce(

        (n,mesh)=>

          n+mesh.geometry
            .getAttribute('position').count,

        0
      );

      records.push({

        index:p.index,

        plotNumber:p.plotNumber,

        x:p.x,

        z:p.z,

        width:p.width,

        depth:p.depth,

        cropCode:p.cropCode??null,

        status:p.status,

        ...s,

        plants,

        sourceMeshes:count,

        batchedMeshes:g.children.length,

        vertices,

        bounds:{

          minX:b.min.x,

          maxX:b.max.x,

          minZ:b.min.z,

          maxZ:b.max.z,

          height:b.max.y

        }
      });
    }

    // ATOMIC VISUAL REPLACEMENT

    for(const item of entries){

      for(const original of item.originals){

        original.node.visible=false;
      }

      item.plot.add(item.g);
    }

    view.canvas.dataset.cropProfile=CROP_PROFILE;

    view.draw();

    return {
      view,
      root,
      entries,
      materials,
      records
    };

  }catch(error){

    for(const item of entries){

      view.clearGroup(item.g);

      for(const original of item.originals){

        original.node.visible=original.visible;
      }
    }

    for(const m of materials){

      if(view.materials.delete(m))m.dispose();
    }

    delete view.canvas.dataset.cropProfile;

    throw error;
  }
}

// RESOURCE CLEANUP

function release(item){

  if(!item)return;

  const {
    view,
    root,
    entries,
    materials
  }=item;

  if(!view.dead){

    // Original renderer handles replaced roots.

    if(root.parent){

      for(const e of entries){

        if(e.g.parent)view.clearGroup(e.g);

        for(const original of e.originals){

          original.node.visible=
            original.visible;
        }
      }
    }

    for(const m of materials){

      if(view.materials.delete(m))m.dispose();
    }

    delete view.canvas.dataset.cropProfile;

    view.draw();
  }
}

// INITIALIZATION

export function initializeFarmCrops(
  farmScene,
  gameState,
  authUI
){

  if(controller?.running){

    return {
      success:true,
      code:'CROPS_ALREADY_RUNNING'
    };
  }

  if(
    !farmScene?.running ||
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

  const sync=()=>{

    c.queued=false;

    if(!c.running)return;

    const view=farmScene.view;

    if(

      !view ||

      view.dead ||

      !view.canvas?.isConnected ||

      !farmScene.valid(farmScene.context)

    ){

      release(c.current);

      c.current=null;

      c.error=null;

      return;
    }

    if(

      c.current?.view===view &&

      c.current.root===view.objects

    )return;

    release(c.current);

    c.current=null;

    try{

      c.current=build(view);

      c.error=null;

    }catch(error){

      c.error=
        error?.message||
        'CROP_BUILD_FAILED';

      console.error(
        'SH3D_CROPS',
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

    c.observer=new MutationObserver(schedule);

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
      code:'CROPS_READY'
    };

  }catch(error){

    destroyFarmCrops();

    return {
      success:false,
      code:'CROP_START_FAILED'
    };
  }
}

// DIAGNOSTIC STATUS

export function getFarmCropStatus(){

  const c=controller,item=c?.current;

  const active=Boolean(

    c?.running &&

    item &&

    !item.view.dead &&

    item.view.canvas.isConnected &&

    item.root===item.view.objects

  );

  const records=active

    ?item.records.map(
      r=>({
        ...r,
        bounds:{...r.bounds}
      })
    )

    :[];

  return {

    running:!!c?.running,

    active,

    error:c?.error??null,

    profile:active?CROP_PROFILE:null,

    mobile:active?item.view.mobile:null,

    plotCount:records.length,

    planted:records.filter(
      r=>r.stage!=='empty'
    ).length,

    ready:records.filter(r=>r.ready).length,

    watered:records.filter(r=>r.watered).length,

    sourceMeshes:records.reduce(
      (n,r)=>n+r.sourceMeshes,0
    ),

    batchedMeshes:records.reduce(
      (n,r)=>n+r.batchedMeshes,0
    ),

    vertices:records.reduce(
      (n,r)=>n+r.vertices,0
    ),

    records
  };
}

// DESTROY MODULE

export function destroyFarmCrops(){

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