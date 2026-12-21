/** Siam Harvest 3D - Real Farm Scene 1.4.0 (11H-04.06-D) */
import { authUI } from './auth-ui.js';
import { gameState } from '../core/game-state.js';
import { gameLayout } from './game-layout.js';
import { playerDataBinding } from './player-data-binding.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.module.js';
const THREE_FALLBACK = 'https://unpkg.com/three@0.128.0/build/three.module.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const int = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;

let threePromise;

function loadThree() {
  return threePromise ??= import(THREE_URL)
    .catch(() => import(THREE_FALLBACK))
    .catch(error => {
      threePromise = null;
      throw error;
    });
}

// FARM DATA NORMALIZATION

export function normalizeFarmScene(snapshot) {
  const W = snapshot?.farm?.gridWidth;
  const D = snapshot?.farm?.gridDepth;

  if (
    !int(W, 1, 256) ||
    !int(D, 1, 256) ||
    !Array.isArray(snapshot.plots) ||
    !Array.isArray(snapshot.buildings) ||
    snapshot.plots.length + snapshot.buildings.length > 1024
  ) {
    throw new Error('INVALID_FARM_SCENE_DATA');
  }

  const occupied = new Set();
  const objects = [];

  function placement(row, kind, index) {
    const { x, z, width, depth } = row;

    if (
      !int(x, 0, W - 1) ||
      !int(z, 0, D - 1) ||
      !int(width, 1, W) ||
      !int(depth, 1, D) ||
      x + width > W ||
      z + depth > D
    ) {
      throw new Error('FARM_OBJECT_OUT_OF_BOUNDS');
    }

    for (let i = x; i < x + width; i++) {
      for (let j = z; j < z + depth; j++) {
        const cell = i + ':' + j;

        if (occupied.has(cell)) {
          throw new Error('FARM_OBJECT_COLLISION');
        }

        occupied.add(cell);
      }
    }

    const p = {
      kind, index, x, z, width, depth,
      cx: x + width / 2,
      cz: z + depth / 2
    };

    if (kind === 'building') {
      const {
        baseWidth, baseDepth, rotation,
        buildingCode, modelKey, status
      } = row;

      if (
        !int(baseWidth, 1, 256) ||
        !int(baseDepth, 1, 256) ||
        ![0, 90, 180, 270].includes(rotation) ||
        width !== (rotation % 180 ? baseDepth : baseWidth) ||
        depth !== (rotation % 180 ? baseWidth : baseDepth)
      ) {
        throw new Error('INVALID_BUILDING_ROTATION');
      }

      return {
        ...p, baseWidth, baseDepth,
        rotation, buildingCode, modelKey, status
      };
    }

    const growth = row.growthPercent;

    if (
      !Number.isFinite(growth) ||
      growth < 0 ||
      growth > 100
    ) {
      throw new Error('INVALID_CROP_GROWTH');
    }

    return {
      ...p,
      plotNumber: row.plotNumber,
      status: row.status,
      cropCode: row.cropCode,
      growth,
      watered: row.isWatered === true
    };
  }

  snapshot.plots.forEach((row, i) =>
    objects.push(placement(row, 'plot', i))
  );

  snapshot.buildings.forEach((row, i) =>
    objects.push(placement(row, 'building', i))
  );

  const minX = objects.length
    ? Math.min(...objects.map(p => p.x)) : 0;

  const maxX = objects.length
    ? Math.max(...objects.map(p => p.x + p.width)) : W;

  const minZ = objects.length
    ? Math.min(...objects.map(p => p.z)) : 0;

  const maxZ = objects.length
    ? Math.max(...objects.map(p => p.z + p.depth)) : D;

  return {
    W, D, objects,

    focus: {
      x: (minX + maxX) / 2,
      z: (minZ + maxZ) / 2,

      span: Math.max(
        10,
        Math.hypot(maxX - minX, maxZ - minZ) * 1.15
      )
    }
  };
}

// FARM WORLD

class FarmWorld {

  constructor(T, world, plan, onLost) {
    this.T = T;
    this.world = world;
    this.plan = plan;
    this.onError = onLost;

    this.events = new AbortController();

    this.materials = new Set();
    this.textures = new Set();
    this.pointers = new Map();

    this.frame = 0;
    this.frames = 0;
    this.dead = false;
    this.grid = null;
    this.objects = null;

    this.scene = new T.Scene();
    this.scene.background = new T.Color(0xc5dfd2);
    this.scene.fog = new T.Fog(0xc5dfd2, 55, 150);

    this.camera = new T.OrthographicCamera(
      -10, 10, 10, -10, 0.1, 250
    );

    try {
      this.renderer = new T.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false
      });

      const mobile =
        matchMedia('(pointer: coarse)').matches;

      this.mobile = mobile;

      this.renderer.setPixelRatio(
        Math.min(devicePixelRatio || 1, mobile ? 1.25 : 1.5)
      );

      this.renderer.outputEncoding = T.sRGBEncoding;
      this.renderer.toneMapping = T.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;

      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = T.PCFSoftShadowMap;

      this.canvas = this.renderer.domElement;

      this.canvas.id = 'sh-farm-canvas';
      this.canvas.tabIndex = 0;

      this.canvas.setAttribute(
        'aria-label',
        'ฟาร์มสามมิติ ลากเพื่อหมุน เลื่อนหรือบีบนิ้วเพื่อซูม'
      );

      Object.assign(this.canvas.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        display: 'block',
        touchAction: 'none',
        outline: 'none'
      });

      world.append(this.canvas);

      const hemi =
        new T.HemisphereLight(0xfff2d6, 0x536849, 1.1);

      this.scene.add(hemi);

      this.sun = new T.DirectionalLight(0xffead1, 2.0);
      this.sun.castShadow = true;

      this.sun.shadow.mapSize.set(
        mobile ? 1024 : 2048,
        mobile ? 1024 : 2048
      );

      this.sun.shadow.bias = -0.00025;
      this.sun.shadow.normalBias = 0.035;

      this.scene.add(this.sun, this.sun.target);

      this.makeMaterials();
      this.buildTerrain(plan);
      this.update(plan, true);
      this.controls(onLost);

      this.resizeObserver =
        new ResizeObserver(() => this.draw());

      this.resizeObserver.observe(world);

      this.draw();

    } catch (error) {

      this.dispose();

      throw error;
    }
  }

  mat(color, options = {}) {

    const m = new this.T.MeshStandardMaterial({
      color,
      roughness: 0.88,
      ...options
    });

    this.materials.add(m);

    return m;
  }

  // TERRAIN TEXTURES

  terrainTexture(kind, size) {

    const T = this.T;

    const c = document.createElement('canvas');

    c.width = c.height = size;

    const ctx = c.getContext('2d');

    if (!ctx) {
      throw new Error('TERRAIN_TEXTURE_CANVAS_FAILED');
    }

    const seeds = {
      grass: 14591,
      outside: 29271,
      soil: 37831,
      wet: 48611
    };

    let seed = seeds[kind] >>> 0;

    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const field = n => ({
      n,

      values: Float32Array.from(
        { length: n * n },
        random
      )
    });

    const sample = (f, u, v) => {

      const n = f.n;
      const x = u * n;
      const y = v * n;
      const ix = Math.floor(x);
      const iy = Math.floor(y);

      let a = x - ix;
      let b = y - iy;

      a = a * a * (3 - 2 * a);
      b = b * b * (3 - 2 * b);

      const x0 = ix % n;
      const y0 = iy % n;
      const x1 = (x0 + 1) % n;
      const y1 = (y0 + 1) % n;

      const p = f.values[y0*n+x0];
      const q = f.values[y0*n+x1];
      const r = f.values[y1*n+x0];
      const s = f.values[y1*n+x1];

      return (p+(q-p)*a)*(1-b) + (r+(s-r)*a)*b;
    };

    const turf =
      kind === 'grass' || kind === 'outside';

    const low = field(5);
    const medium = field(19);
    const fine = field(79);
    const patch = field(11);

    const data = ctx.createImageData(size, size);

    const palettes = {
      grass: [109, 137, 71],
      outside: [125, 145, 80],
      soil: [145, 91, 52],
      wet: [96, 62, 39]
    };

    const base = palettes[kind];

    for (let y = 0; y < size; y++) {

      const v = y / size;

      for (let x = 0; x < size; x++) {

        const u = x / size;

        const a = sample(low, u, v);
        const b = sample(medium, u, v);
        const f = sample(fine, u, v);

        const grain = random() - 0.5;

        const variation =
          (a-0.5)*22 +
          (b-0.5)*20 +
          (f-0.5)*14 +
          grain*12;

        let dry = turf
          ? clamp(
            (sample(patch,u,v)-0.68)*2.1,
            0, 0.48
          )
          : 0;

        if (kind === 'grass') {

          const edge = Math.min(u,v,1-u,1-v);

          dry = Math.max(
            dry,
            clamp(
              (0.033+(b-0.5)*0.018-edge)*12,
              0, 0.36
            )
          );
        }

        const dryColor = [141, 121, 72];

        const off = (y*size+x)*4;
        const k = turf ? dry : 0;

        for (let ch=0; ch<3; ch++) {

          const value =
            base[ch]*(1-k)+dryColor[ch]*k;

          data.data[off+ch] = clamp(
            value +
            variation*(ch===2 ? .75 : 1),
            0, 255
          );
        }

        data.data[off+3] = 255;
      }
    }

    ctx.putImageData(data,0,0);

    if (turf) {

      const count = Math.floor(size*size/38);

      const palette = [
        'rgba(43,71,27,0.30)',
        'rgba(168,180,93,0.30)',
        'rgba(200,181,111,0.23)',
        'rgba(75,108,43,0.34)'
      ];

      for (let i=0; i<palette.length; i++) {

        ctx.strokeStyle = palette[i];
        ctx.lineWidth = 0.75;

        ctx.beginPath();

        for (let j=0; j<count/4; j++) {

          const x = random()*size;
          const y = random()*size;
          const angle = random()*Math.PI*2;
          const len = 1 + random()*3;

          ctx.moveTo(x,y);

          ctx.lineTo(
            x+Math.cos(angle)*len,
            y+Math.sin(angle)*len
          );
        }

        ctx.stroke();
      }

    } else {

      for (let i=0; i<Math.floor(size*size/80); i++) {

        const x=random()*size;
        const y=random()*size;
        const r=.4+random()*1.2;

        ctx.fillStyle = i%3===0
          ? 'rgba(220,178,115,0.20)'
          : 'rgba(45,28,16,0.24)';

        ctx.fillRect(x,y,r*1.7,r);
      }
    }

    const t = new T.CanvasTexture(c);

    t.encoding = T.sRGBEncoding;

    t.wrapS = t.wrapT = kind === 'grass'
      ? T.ClampToEdgeWrapping
      : T.RepeatWrapping;

    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;

    t.anisotropy = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      this.mobile ? 4 : 8
    );

    t.name = 'SH3D_TERRAIN_' + kind.toUpperCase();

    this.textures.add(t);

    return t;
  }

  makeTerrainTextures() {

    return {

      grass: this.terrainTexture(
        'grass', this.mobile ? 512 : 1024
      ),

      outside: this.terrainTexture('outside', 512),

      soil: this.terrainTexture('soil', 256),

      wet: this.terrainTexture('wet', 256)
    };
  }

  // LIGHTING AND MATERIALS

  makeMaterials() {

    const hemi = this.scene.children.find(
      light => light.isHemisphereLight ||
        light.type === 'HemisphereLight'
    );

    if (!hemi || !this.sun) {
      throw new Error('FARM_LIGHTS_NOT_READY');
    }

    this.renderer.toneMappingExposure = 0.95;

    this.sun.intensity = 1.55;

    this.sun.color
      .setHex(0xffedcf)
      .convertSRGBToLinear();

    hemi.intensity = 0.76;

    hemi.color
      .setHex(0xe2efff)
      .convertSRGBToLinear();

    hemi.groundColor
      .setHex(0x74624c)
      .convertSRGBToLinear();

    this.scene.background.setHex(0x9eb8c8);

    this.scene.fog.color.copy(this.scene.background);

    const terrain = this.makeTerrainTextures();

    const color = (hex, options = {}) => {

      const m = this.mat(hex, options);

      m.color.convertSRGBToLinear();

      return m;
    };

    this.m = {

      grass: color(0xffffff, {
        map: terrain.grass,
        roughness: 0.97
      }),

      outside: color(0xffffff, {
        map: terrain.outside,
        roughness: 0.97
      }),

      earth: color(0x79502d),

      soil: color(0xffffff, {
        map: terrain.soil,
        roughness: 0.96
      }),

      wet: color(0xffffff, {
        map: terrain.wet,
        roughness: 0.83
      }),

      ridge: color(0xb7854d),
      wood: color(0x996338),
      woodWeather: color(0x855a36),
      trimWood: color(0x624128),
      roofWeather: color(0xb65c3d),
      lightWood: color(0xc29a65),
      darkWood: color(0x594027),
      window: color(0x344846),
      roof: color(0xa9482d),
      roofDark: color(0x783c27),

      metal: color(0x87918b, {
        metalness: 0.22
      }),

      stone: color(0x9b907c),
      leaf: color(0x4b792f),
      lightLeaf: color(0x74a449),
      crop: color(0x609b3a),

      vegBark: color(0x63482e),
      vegBarkLight: color(0x997956),
      vegStem: color(0x78904b),

      vegMango: color(0x3d672d, {
        side:this.T.DoubleSide
      }),

      vegMangoDark: color(0x2d5427, {
        side:this.T.DoubleSide
      }),

      vegMangoLight: color(0x72954a, {
        side:this.T.DoubleSide
      }),

      vegBanana: color(0x5b8a37, {
        side:this.T.DoubleSide
      }),

      vegPalm: color(0x467a36, {
        side:this.T.DoubleSide
      }),

      vegGrass: color(0x719447, {
        side:this.T.DoubleSide
      }),

      vegCoconut: color(0x82703b),

      water: color(0x4b969a, {
        roughness: 0.33
      })
    };

    this.canvas.dataset.lightingProfile =
      'THAI_DAYLIGHT_V1';

    this.canvas.dataset.terrainProfile =
      'THAI_TERRAIN_V1';

    this.canvas.dataset.buildingProfile =
      'THAI_BUILDINGS_V1';

    this.canvas.dataset.vegetationProfile =
      'THAI_VEGETATION_V1';
  }

  configureFarmFog(plan) {

    const diagonal = Math.hypot(plan.W, plan.D);

    const cameraDistance =
      Math.max(45, diagonal * 1.5);

    this.scene.fog.near = Math.max(
      90,
      cameraDistance + diagonal * 0.65 + 6
    );

    this.scene.fog.far =
      this.scene.fog.near + 100;
  }

  // GEOMETRY HELPERS

  mesh(g, geometry, material, x=0,y=0,z=0,cast=true) {

    const mesh = new this.T.Mesh(geometry, material);

    mesh.position.set(x,y,z);

    mesh.castShadow = cast;

    mesh.receiveShadow = true;

    g.add(mesh);

    return mesh;
  }

  box(g,w,h,d,m,x=0,y=0,z=0,cast=true) {

    return this.mesh(
      g,
      new this.T.BoxGeometry(w,h,d),
      m,x,y,z,cast
    );
  }

  cylinder(g,r1,r2,h,m,x,y,z,n=16) {

    return this.mesh(
      g,
      new this.T.CylinderGeometry(r1,r2,h,n),
      m,x,y,z
    );
  }

  sphere(g,r,m,x,y,z,sx=1,sy=1,sz=1) {

    const obj = this.mesh(
      g,
      new this.T.SphereGeometry(r,12,8),
      m,x,y,z
    );

    obj.scale.set(sx,sy,sz);

    return obj;
  }

  

  // 11H-04.06-D — deterministic tropical vegetation, outside the farm grid.

    vegSegment(g,a,b,r0,r1,material) {
    const T=this.T;
    const p=new T.Vector3(...a), q=new T.Vector3(...b);
    const delta=q.clone().sub(p), length=delta.length();
    if(length<1e-6)return;
    const m=this.mesh(g,new T.CylinderGeometry(r1,r0,length,this.mobile?6:8),material);
    m.position.copy(p.clone().add(q).multiplyScalar(.5));
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    return m;
  }

  vegClump(g,x,y,z,r,material,sx=1,sy=1,sz=1) {
    const T=this.T;
    const geo=new T.IcosahedronGeometry(r,this.mobile?1:2);
    const p=geo.getAttribute('position');

    // Same coordinates get the same deformation, including duplicate vertices.
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)/r,b=p.getY(i)/r,c=p.getZ(i)/r;
      const noise=1+.13*Math.sin(8*a+4*b+3*c)+.065*Math.cos(13*c-6*b);
      p.setXYZ(i,p.getX(i)*noise,p.getY(i)*noise,p.getZ(i)*noise);
    }

    p.needsUpdate=true;
    geo.computeBoundingSphere();

    const mesh=this.mesh(g,geo,material,x,y,z);

    mesh.scale.set(sx,sy,sz);

    return mesh;
  }

  vegBlade(g,x,y,z,length,width,angle,material,palm=false,rise=.28,drop=.26) {
    const T=this.T, positions=[],uv=[];

    const tri=(a,b,c)=>{
      positions.push(...a,...b,...c);
      uv.push(0,0,1,0,.5,1);
    };

    const cy=t=>length*(rise*Math.sin(Math.PI*t)-drop*t*t);

    const center=t=>[length*t,cy(t),0];

    const segments=this.mobile?8:12;

    if(palm){

      // A thin rachis and tapered paired pinnae form a recognizable palm frond.
      for(let i=0;i<segments;i++){
        const t=i/segments,n=(i+1)/segments;

        const a=[length*t,cy(t),-.015*width];
        const b=[length*t,cy(t),.015*width];
        const c=[length*n,cy(n),.015*width];
        const d=[length*n,cy(n),-.015*width];

        tri(a,b,c);
        tri(a,c,d);
      }

      for(let i=1;i<=segments;i++){

        const t=i/(segments+1);

        const span=width*Math.pow(Math.sin(Math.PI*t),.72);

        for(const side of [-1,1]){

          const a=center(t-.024), b=center(t+.032);

          const tip=[
            length*t+length*.105,
            cy(t)-span*.27,
            side*span
          ];

          const mid=[
            length*t+length*.055,
            cy(t)-span*.09,
            side*span*.58
          ];

          tri(a,b,mid);
          tri(b,tip,mid);
          tri(mid,tip,a);
        }
      }

    }else{

      // Broad curved banana/mango blade with an arched midrib and split edges.
      const edge=(t,side)=>{

        const wave=1-.15*(Math.round(t*segments)%2);

        const w=width*Math.max(.018,Math.pow(Math.sin(Math.PI*t),.73))*wave;

        return [length*t,cy(t)-w*.21,side*w];
      };

      for(let i=0;i<segments;i++){

        const t=i/segments,n=(i+1)/segments;

        const a=center(t), b=center(n);

        for(const side of [-1,1]){

          const c=edge(t,side),d=edge(n,side);

          tri(a,c,d);
          tri(a,d,b);
        }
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

    const m=this.mesh(g,geo,material,x,y,z);

    m.rotation.y=-angle;

    return m;
  }

  vegMango(g,rng) {
    const m=this.m;
    const sway=(rng()-.5)*.28;

    this.vegSegment(
      g,[0,0,0],[sway,1.55,0],
      .20,.125,m.vegBark
    );

    this.vegSegment(
      g,[sway,1.52,0],[sway*.7,2.65,.12],
      .13,.065,m.vegBarkLight
    );

    const lobes=this.mobile?5:7;

    const phase=rng()*Math.PI*2;

    for(let i=0;i<lobes;i++){

      const angle=phase+i*Math.PI*2/lobes+(rng()-.5)*.5;

      const radial=.72+rng()*.36;

      const x=Math.cos(angle)*radial+sway*.7;
      const z=Math.sin(angle)*radial;
      const y=2.45+rng()*.62;

      this.vegSegment(
        g,[sway,1.42+i%2*.32,0],[x,y,z],
        .078,.025,m.vegBark
      );

      this.vegClump(
        g,x,y+.32,z,.73+rng()*.22,
        [m.vegMango,m.vegMangoLight,m.vegMangoDark][i%3],
        1.05,.9,.98
      );
    }

    this.vegClump(
      g,sway,3.14,.08,.88,m.vegMango,1,.83,.94
    );

    for(let i=0;i<(this.mobile?7:12);i++){

      const a=phase+i*Math.PI*2/(this.mobile?7:12);

      this.vegBlade(
        g,Math.cos(a)*1.20+sway,
        2.70+rng()*.52,
        Math.sin(a)*1.20,
        .46+rng()*.20,.15,a,
        i%3?m.vegMangoLight:m.vegMangoDark,
        false,.10,.12
      );
    }
  }

  vegBanana(g,rng) {
    const m=this.m;

    const count=this.mobile?2:3;

    for(let j=0;j<count;j++){

      const a=j*2.399, radius=j===0?0:.43;

      const x=Math.cos(a)*radius,z=Math.sin(a)*radius;

      const h=1.65+rng()*.65-j*.12;

      this.vegSegment(
        g,[x,0,z],[x+.08,h,z],
        .13,.067,m.vegStem
      );

      const leaves=this.mobile?5:7;

      const phase=rng()*Math.PI*2;

      for(let i=0;i<leaves;i++){

        const angle=phase+i*Math.PI*2/leaves;

        this.vegBlade(
          g,x+.08,h-.05+i%2*.11,z,
          1.20+rng()*.48,
          .28+rng()*.09,angle,
          i%3===0?m.vegMangoLight:m.vegBanana,
          false,.30,.42
        );
      }
    }
  }

  vegPalm(g,rng) {
    const m=this.m;

    const h=4.45+rng()*.8, lean=(rng()-.5)*.78;

    const nodes=6;

    for(let i=0;i<nodes;i++){

      const a=i/nodes,b=(i+1)/nodes;

      const p=[lean*a*a,h*a,0],q=[lean*b*b,h*b,0];

      this.vegSegment(
        g,p,q,.17-.075*a,.17-.075*b,
        i%2?m.vegBark:m.vegBarkLight
      );

      if(i>0){

        this.vegSegment(
          g,
          [p[0],p[1]-.022,p[2]],
          [p[0],p[1]+.022,p[2]],
          .177-.075*a,.177-.075*a,m.vegBark
        );
      }
    }

    const count=this.mobile?8:10, phase=rng()*Math.PI*2;

    for(let i=0;i<count;i++){

      const a=phase+i*Math.PI*2/count;

      this.vegBlade(
        g,lean,h-i%3*.09,0,
        1.85+rng()*.4,
        .42+rng()*.12,a,
        i%3===0?m.vegMangoLight:m.vegPalm,
        true,.24,.28
      );
    }

    for(let i=0;i<3;i++){

      const a=i*Math.PI*2/3;

      this.vegClump(
        g,lean+Math.cos(a)*.19,
        h-.26,
        Math.sin(a)*.19,
        .16,m.vegCoconut,1,1.2,1
      );
    }
  }

  vegShrub(g,rng) {

    const m=this.m;

    for(let i=0;i<5;i++){

      const a=i*2.399,r=.17+rng()*.26;

      this.vegClump(
        g,Math.cos(a)*r,
        .28+rng()*.24,
        Math.sin(a)*r,
        .27+rng()*.20,
        [m.vegMango,m.vegMangoLight,m.vegMangoDark][i%3],
        1,.82,1
      );
    }
  }

  vegGrass(g,rng) {

    for(let i=0;i<6;i++){

      const a=i*2.399+rng()*.3;

      this.vegBlade(
        g,0,.04,0,
        .25+rng()*.28,
        .036+rng()*.022,
        a,
        i%2?this.m.vegGrass:this.m.vegBanana,
        false,1.15,-.17
      );
    }
  }

  buildVegetation(grid,plan) {

    const T=this.T,{W,D}=plan;

    const veg=new T.Group();

    veg.name='SH3D_TROPICAL_VEGETATION';

    grid.add(veg);

    this.vegetationGroup=veg;

    let seed=(9127+W*37+D*101)>>>0;

    const rng=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    };

    const records=[],pondZ=Math.min(D/2,9);

    const factory={
      mango:'vegMango',
      banana:'vegBanana',
      palm:'vegPalm',
      shrub:'vegShrub',
      grass:'vegGrass'
    };

    const spawn=(kind,x,z,scale)=>{

      const plant=new T.Group();

      plant.position.set(x,0,z);

      plant.rotation.y=rng()*Math.PI*2;

      plant.scale.setScalar(scale);

      try{

        this[factory[kind]](plant,rng);

        plant.updateMatrixWorld(true);

        let bound=new T.Box3().setFromObject(plant);

        // Keep every decorative geometry outside the playable rectangle.

        const pad=.22;

        if(z<0&&bound.max.z> -pad)
          plant.position.z-=bound.max.z+pad;

        else if(z>D&&bound.min.z<D+pad)
          plant.position.z+=D+pad-bound.min.z;

        else if(x<0&&bound.max.x> -pad)
          plant.position.x-=bound.max.x+pad;

        else if(x>W&&bound.min.x<W+pad)
          plant.position.x+=W+pad-bound.min.x;

        plant.updateMatrixWorld(true);

        bound=new T.Box3().setFromObject(plant);

        // Preserve the existing decorative pond.

        if(
          x<0&&bound.max.x> -8.8&&bound.min.x< -3.2&&
          bound.max.z>pondZ-4.4&&bound.min.z<pondZ+4.4
        ){

          plant.position.x-=bound.max.x+9.1;

          plant.updateMatrixWorld(true);

          bound=new T.Box3().setFromObject(plant);
        }

        const outside=
          bound.max.x<=0||
          bound.min.x>=W||
          bound.max.z<=0||
          bound.min.z>=D;

        if(!outside)
          throw new Error('VEGETATION_GRID_INTERSECTION');

        plant.updateMatrix();

        for(const mesh of [...plant.children]){

          mesh.updateMatrix();

          const matrix=plant.matrix.clone().multiply(mesh.matrix);

          matrix.decompose(
            mesh.position,
            mesh.quaternion,
            mesh.scale
          );

          plant.remove(mesh);

          veg.add(mesh);
        }

        records.push({
          kind,
          x:plant.position.x,
          z:plant.position.z,
          minX:bound.min.x,
          maxX:bound.max.x,
          minZ:bound.min.z,
          maxZ:bound.max.z,
          outside
        });

      }finally{

        // Dispose any untransferred local meshes if construction fails.
        this.clearGroup(plant);
      }
    };

    const pattern=[
      'mango','banana','palm','mango',
      'mango','palm','mango','banana'
    ];

    const back=Math.min(
      12,Math.max(3,Math.floor(W/3.6)+1)
    );

    for(let i=0;i<back;i++){

      const x=.5+i*(Math.max(1,W-1))/Math.max(1,back-1);

      spawn(
        pattern[i%pattern.length],
        x,-4.15-(rng()-.5)*.65,
        .83+rng()*.26
      );

      if(i%2===0)
        spawn('shrub',x+.72,-1.62,.76+rng()*.28);

      spawn('grass',x-.4,-.95,.8+rng()*.35);
    }

    const side=Math.min(
      8,Math.max(3,Math.floor(D/4.5)+1)
    );

    for(let i=0;i<side;i++){

      const z=.6+i*Math.max(1,D-1.2)/Math.max(1,side-1);

      spawn(
        pattern[(i+3)%pattern.length],
        -4.1-(rng()-.5)*.40,
        z,.82+rng()*.26
      );

      if(i%2===0){

        spawn(
          pattern[(i+2)%pattern.length],
          W+4.2,z,.84+rng()*.24
        );

        spawn('shrub',W+1.6,z+.55,.9);
      }

      spawn('grass',-1.05,z,.86+rng()*.25);
    }

    this.batchBuilding(veg);

    const vertices=veg.children.reduce(
      (n,m)=>n+m.geometry.getAttribute('position').count,0
    );

    veg.userData.records=records;

    veg.userData.vertices=vertices;

    veg.userData.profile='THAI_VEGETATION_V1';
  }

  clearGroup(g) {

    if (!g) return;

    g.traverse(node => node.geometry?.dispose());

    g.parent?.remove(g);

    g.clear();
  }

  buildTerrain(plan) {

    this.configureFarmFog(plan);

    this.clearGroup(this.grid);

    this.grid = new this.T.Group();

    this.scene.add(this.grid);

    const {W,D} = plan;

    const g = this.grid;

    this.m.outside.map.repeat.set(
      (W+100)/26,
      (D+100)/26
    );

    this.box(
      g,W+100,.2,D+100,
      this.m.outside,
      W/2,-.13,D/2,false
    );

    this.ground = this.box(
      g,W,.10,D,
      this.m.grass,
      W/2,-.05,D/2,false
    );

    this.buildVegetation(g,plan);

    const pond = this.cylinder(
      g,1,1,.06,this.m.water,
      -6,-.015,Math.min(D/2,9),40
    );

    pond.scale.set(2.6,1,4.2);

    const r = Math.hypot(W,D)/2+5;

    const lightHeight = Math.max(38,r*1.2);

    this.sun.position.set(
      W/2-lightHeight*.58,
      lightHeight,
      D/2+lightHeight*.47
    );

    this.sun.target.position.set(W/2,0,D/2);

    Object.assign(this.sun.shadow.camera,{
      left:-r,
      right:r,
      top:r,
      bottom:-r,
      near:.5,
      far:Math.max(120,lightHeight*3)
    });

    this.sun.shadow.camera.updateProjectionMatrix();
  }

  // ==================================================
  // 11H-04.06-C AUTHENTIC THAI BUILDING MODELS
  // ==================================================

  roof(g,w,d,y,rise,z=0) {

    const s = Math.min(w,d);

    const half = w/2;

    const shape = new this.T.Shape();

    shape.moveTo(-half,0);
    shape.lineTo(0,rise);
    shape.lineTo(half,0);
    shape.closePath();

    this.mesh(
      g,
      new this.T.ExtrudeGeometry(shape,{
        depth:d*.93,
        bevelEnabled:false
      }),
      this.m.wood,
      0,y,z-d*.465
    );

    const angle = Math.atan2(rise,half);

    const len = Math.hypot(half,rise);

    for (const side of [-1,1]) {

      const tilt = -side*angle;

      this.box(
        g,len,.027*s,d,this.m.roof,
        side*half/2,y+rise/2,z
      ).rotation.z = tilt;

      for(let i=0;i<7;i++) {

        const t=(i+.5)/7;

        const m=i%3===0
          ? this.m.roofWeather
          : this.m.roof;

        this.box(
          g,len/7*1.055,.029*s,d*.985,m,
          side*half*t,
          y+rise*(1-t)+.017*s,
          z
        ).rotation.z=tilt;
      }

      for(const edge of [-1,1]) {

        this.box(
          g,len,.035*s,.022*s,
          this.m.trimWood,
          side*half/2,
          y+rise/2+.019*s,
          z+edge*d*.493
        ).rotation.z=tilt;
      }

      for(let j=1;j<6;j++) {

        this.box(
          g,len*.96,.012*s,.009*s,
          this.m.roofDark,
          side*half/2,
          y+rise/2+.035*s,
          z+(j/6-.5)*d
        ).rotation.z=tilt;
      }

      this.box(
        g,.028*s,.038*s,d,
        this.m.trimWood,
        side*(half-.014*s),y,z
      );
    }

    this.box(
      g,.045*s,.046*s,d,
      this.m.roofDark,
      0,y+rise+.018*s,z
    );

    for(const end of [-1,1]) {

      for(let i=-2;i<=2;i++) {

        const x=i*w*.11;

        const height=
          rise*(1-Math.abs(x)/half)*.66;

        this.box(
          g,.018*s,height,.018*s,
          this.m.trimWood,
          x,y+height/2,z+end*d*.475
        );
      }
    }
  }

  wallPlanks(g,w,d,h,y,z=0) {

    const s=Math.min(w,d);

    this.box(
      g,w,h,d,this.m.wood,
      0,y+h/2,z
    );

    const count=8;

    for(let i=0;i<count;i++) {

      const yy=y+h*(i+.5)/count;

      const mat=i%3===1
        ? this.m.woodWeather
        : this.m.wood;

      for(const side of [-1,1]) {

        this.box(
          g,w,h/count*.88,.008*s,
          mat,0,yy,z+side*(d/2+.004*s)
        );

        this.box(
          g,.008*s,h/count*.88,d,
          mat,side*(w/2+.004*s),yy,z
        );
      }
    }

    for(const x of [-w/2,w/2]) {

      for(const zz of [-d/2,d/2]) {

        this.box(
          g,.027*s,h,.027*s,
          this.m.trimWood,x,y+h/2,z+zz
        );
      }
    }
  }

  frontWindow(g,x,y,z,w,h,s) {

    this.box(
      g,w,h,.019*s,
      this.m.darkWood,x,y,z
    );

    this.box(
      g,w*.79,h*.78,.016*s,
      this.m.window,x,y,z+.011*s
    );

    for(const side of [-1,1]) {

      this.box(
        g,.022*s,h,.025*s,
        this.m.lightWood,
        x+side*w*.48,y,z+.018*s
      );

      this.box(
        g,w,.022*s,.025*s,
        this.m.lightWood,
        x,y+side*h*.48,z+.018*s
      );

      this.box(
        g,w*.17,h*.83,.013*s,
        this.m.woodWeather,
        x+side*w*.36,y,z+.024*s
      );
    }

    this.box(
      g,.014*s,h*.8,.02*s,
      this.m.lightWood,x,y,z+.021*s
    );

    this.box(
      g,w*.8,.014*s,.02*s,
      this.m.lightWood,x,y,z+.021*s
    );

    this.box(
      g,w*1.08,.022*s,.036*s,
      this.m.trimWood,x,y-h*.53,z+.015*s
    );
  }

  stairs(g,w,baseY,front,end,s,steps=6) {

    const stepD=(end-front)/steps;

    for(let i=0;i<steps;i++) {

      const h=baseY*(steps-i)/steps;

      this.box(
        g,w,h,stepD*.985,
        this.m.woodWeather,
        0,h/2,front+(i+.5)*stepD
      );

      this.box(
        g,w,.025*s,stepD*.99,
        this.m.lightWood,
        0,h+.012*s,front+(i+.5)*stepD
      );
    }
  }

  // THAI TRADITIONAL RAISED HOUSE
    thaiHouse(g,w,d) {
    const s=Math.min(w,d);
    const bw=w*.66;
    const bd=d*.53;
    const cz=-d*.10;
    const deck=.27*s;
    const wallY=deck+.045*s;
    const h=.39*s;
    const px=w*.31;
    const pz=d*.25;

    for(const x of [-px,px]) {
      for(const z of [-pz,0,pz]) {
        this.box(
          g,.068*s,.055*s,.068*s,
          this.m.stone,x,.0275*s,z
        );

        this.box(
          g,.037*s,deck,.037*s,
          this.m.darkWood,
          x,deck/2+.035*s,z
        );
      }

      this.box(
        g,.042*s,.035*s,d*.67,
        this.m.trimWood,
        x,deck-.025*s,0
      );
    }

    for(const z of [-pz,pz]) {
      this.box(
        g,w*.68,.035*s,.035*s,
        this.m.trimWood,
        0,deck*.77,z
      );
    }

    for(let i=0;i<12;i++) {
      this.box(
        g,w*.81/12*.982,.045*s,d*.74,
        i%3===0
          ? this.m.woodWeather
          : this.m.lightWood,
        -w*.405+(i+.5)*w*.81/12,
        deck,-d*.025
      );
    }

    this.wallPlanks(g,bw,bd,h,wallY,cz);

    const front=cz+bd/2+.012*s;
    const doorW=w*.16;
    const doorH=h*.86;

    this.box(
      g,doorW,doorH,.024*s,
      this.m.darkWood,
      0,wallY+doorH/2,front
    );

    for(let i=-2;i<=2;i++) {
      this.box(
        g,doorW/5*.9,doorH*.94,.012*s,
        this.m.woodWeather,
        i*doorW/5,
        wallY+doorH/2,
        front+.014*s
      );
    }

    this.box(
      g,.018*s,.018*s,.03*s,
      this.m.metal,
      doorW*.32,
      wallY+doorH*.45,
      front+.022*s
    );

    for(const x of [-w*.22,w*.22]) {
      this.frontWindow(
        g,x,wallY+h*.57,front,
        w*.145,h*.47,s
      );
    }

    const railZ=d*.33;
    const railY=deck+.135*s;

    for(const side of [-1,1]) {
      for(let i=0;i<4;i++) {
        const x=side*(w*.155+i*w*.078);

        this.box(
          g,.023*s,.205*s,.023*s,
          this.m.trimWood,
          x,deck+.112*s,railZ
        );
      }

      this.box(
        g,w*.259,.025*s,.032*s,
        this.m.lightWood,
        side*w*.27,railY+.086*s,railZ
      );
    }

    this.stairs(
      g,w*.24,deck+.022*s,
      d*.345,d*.495,s,6
    );

    this.roof(
      g,w*.94,d*.73,
      wallY+h,.33*s,cz
    );

    g.userData.visualModel='THAI_HOUSE_V1';
  }

  // THAI WOODEN BARN

  barn(g,w,d) {
    const s=Math.min(w,d);
    const bw=w*.74;
    const bd=d*.64;
    const cz=-d*.05;
    const lift=.065*s;
    const h=.53*s;

    this.box(
      g,w*.83,lift,d*.74,
      this.m.stone,0,lift/2,cz
    );

    this.box(
      g,w*.79,.035*s,d*.69,
      this.m.darkWood,0,lift+.012*s,cz
    );

    const y=lift+.035*s;

    this.wallPlanks(g,bw,bd,h,y,cz);

    const front=cz+bd/2+.012*s;
    const dw=bw*.48;
    const dh=h*.84;

    this.box(
      g,dw,dh,.02*s,
      this.m.darkWood,0,y+dh/2,front
    );

    for(let i=0;i<8;i++) {
      this.box(
        g,dw/8*.90,dh*.94,.012*s,
        i%3===0
          ? this.m.lightWood
          : this.m.woodWeather,
        -dw/2+(i+.5)*dw/8,
        y+dh/2,front+.014*s
      );
    }

    for(const yy of [y+dh*.21,y+dh*.79]) {
      this.box(
        g,dw,.035*s,.023*s,
        this.m.trimWood,0,yy,front+.023*s
      );
    }

    for(const x of [-dw/2,0,dw/2]) {
      this.box(
        g,.025*s,dh,.026*s,
        this.m.trimWood,x,y+dh/2,front+.022*s
      );
    }

    this.frontWindow(
      g,-bw*.35,y+h*.66,front,bw*.17,h*.26,s
    );

    this.frontWindow(
      g,bw*.35,y+h*.66,front,bw*.17,h*.26,s
    );

    this.stairs(
      g,dw*.91,y,d*.29,d*.475,s,3
    );

    this.roof(
      g,w*.94,d*.85,y+h,.31*s,cz
    );

    g.userData.visualModel='THAI_BARN_V1';
  }

  // THAI RICE GRANARY

  silo(g,w,d) {

    const s=Math.min(w,d);
    const bw=w*.66;
    const bd=d*.62;
    const cz=-d*.07;
    const lift=.26*s;
    const h=.48*s;

    for(const x of [-bw*.40,bw*.40]) {

      for(const z of [
        cz-bd*.39,
        cz+bd*.39
      ]) {

        this.box(
          g,.075*s,.04*s,.075*s,
          this.m.stone,x,.02*s,z
        );

        this.box(
          g,.048*s,lift,.048*s,
          this.m.darkWood,
          x,lift/2+.025*s,z
        );
      }
    }

    this.box(
      g,w*.78,.05*s,d*.73,
      this.m.lightWood,
      0,lift,cz
    );

    const y=lift+.025*s;

    this.wallPlanks(g,bw,bd,h,y,cz);

    const front=cz+bd/2+.012*s;

    const dw=bw*.38;

    const dh=h*.73;

    this.box(
      g,dw,dh,.022*s,
      this.m.darkWood,
      0,y+dh/2,front
    );

    for(let i=0;i<5;i++) {
      this.box(
        g,dw/5*.91,dh*.94,.012*s,
        this.m.woodWeather,
        -dw/2+(i+.5)*dw/5,
        y+dh/2,front+.014*s
      );
    }

    for(const yy of [y+dh*.22,y+dh*.77]) {
      this.box(
        g,dw,.027*s,.022*s,
        this.m.trimWood,0,yy,front+.024*s
      );
    }

    this.box(
      g,.025*s,.023*s,.026*s,
      this.m.metal,
      dw*.30,y+dh*.45,front+.028*s
    );

    this.stairs(
      g,w*.29,lift+.02*s,
      d*.295,d*.49,s,5
    );

    this.roof(
      g,w*.94,d*.84,y+h,.36*s,cz
    );

    g.userData.visualModel=
      'THAI_RICE_GRANARY_V1';
  }

  // BUILDING MESH OPTIMIZATION

  batchBuilding(g) {

    const T=this.T;

    const originals=[...g.children];

    const buckets=new Map();

    const prepared=[];

    try {

      for(const mesh of originals) {

        if(
          !mesh.isMesh ||
          Array.isArray(mesh.material)
        ) {
          throw new Error('BUILDING_BATCH_UNSUPPORTED');
        }

        mesh.updateMatrix();

        const geom=mesh.geometry.index
          ? mesh.geometry.toNonIndexed()
          : mesh.geometry.clone();

        try {

          geom.applyMatrix4(mesh.matrix);

          if(!buckets.has(mesh.material)) {
            buckets.set(mesh.material,{
              position:[],
              normal:[],
              uv:[]
            });
          }

          const b=buckets.get(mesh.material);

          for(const key of [
            'position','normal','uv'
          ]) {

            const a=geom.getAttribute(key);

            if(!a) {
              throw new Error(
                'BUILDING_ATTRIBUTE_MISSING'
              );
            }

            b[key].push(
              new Float32Array(a.array)
            );
          }

        } finally {

          geom.dispose();
        }
      }

      for(const [material,b] of buckets) {

        const geometry=new T.BufferGeometry();

        try {

          for(const key of [
            'position','normal','uv'
          ]) {

            const list=b[key];

            const size=list.reduce(
              (n,a)=>n+a.length,0
            );

            const merged=new Float32Array(size);

            let offset=0;

            for(const a of list) {

              merged.set(a,offset);

              offset+=a.length;
            }

            geometry.setAttribute(
              key,
              new T.BufferAttribute(
                merged,key==='uv'?2:3
              )
            );
          }

          geometry.computeBoundingBox();

          geometry.computeBoundingSphere();

          const m=new T.Mesh(geometry,material);

          m.castShadow=true;

          m.receiveShadow=true;

          prepared.push(m);

        } catch(error) {

          geometry.dispose();

          throw error;
        }
      }

    } catch(error) {

      for(const mesh of prepared) {
        mesh.geometry.dispose();
      }

      throw error;
    }

    for(const mesh of originals) {

      g.remove(mesh);

      mesh.geometry.dispose();
    }

    for(const mesh of prepared) g.add(mesh);

    g.userData.sourceMeshes=originals.length;

    g.userData.batchedMeshes=prepared.length;

    const bounds=new T.Box3();

    for(const mesh of prepared) {
      bounds.union(mesh.geometry.boundingBox);
    }

    g.userData.modelBounds={
      minX:bounds.min.x,
      maxX:bounds.max.x,
      minZ:bounds.min.z,
      maxZ:bounds.max.z,
      height:bounds.max.y
    };
  }

  // CROP PLOTS

  plot(g,p) {

    const w=p.width*.93;
    const d=p.depth*.93;

    this.box(
      g,w,.13,d,this.m.earth,
      0,.065,0
    );

    this.box(
      g,w*.9,.08,d*.9,
      p.watered?this.m.wet:this.m.soil,
      0,.16,0
    );

    for(let i=-1;i<=1;i++) {
      this.box(
        g,w*.13,.035,d*.84,
        p.watered?this.m.soil:this.m.ridge,
        i*w*.25,.213,0
      );
    }

    if(p.status!=='empty' && p.cropCode) {

      const height=.14+.46*p.growth/100;

      for(let a=-1;a<=1;a++) {

        for(let b=-1;b<=1;b++) {

          const x=a*w*.25;
          const z=b*d*.25;

          this.cylinder(
            g,0,.09,height,this.m.crop,
            x,.23+height/2,z,6
          );

          this.sphere(
            g,.11,this.m.lightLeaf,
            x,.22+height*.66,z,
            1.2,.65,1
          );
        }
      }
    }
  }

  // SCENE UPDATE

  update(plan,first=false) {

    const geometryChanged=
      plan.W!==this.plan.W ||
      plan.D!==this.plan.D;

    if(geometryChanged) this.buildTerrain(plan);

    const key=JSON.stringify(plan.objects);

    if(key!==this.objectKey || geometryChanged) {

      this.clearGroup(this.objects);

      this.objects=new this.T.Group();

      this.scene.add(this.objects);

      for(const p of plan.objects) {

        const g=new this.T.Group();

        g.position.set(p.cx,0,p.cz);

        g.userData.placement={...p};

        this.objects.add(g);

        if(p.kind==='plot') {

          this.plot(g,p);

        } else {

          g.rotation.y=-p.rotation*Math.PI/180;

          const w=p.baseWidth;
          const d=p.baseDepth;
          const code=p.buildingCode;

          if(code==='thai_house') {

            this.thaiHouse(g,w,d);

          } else if(code==='barn') {

            this.barn(g,w,d);

          } else if(code==='silo') {

            this.silo(g,w,d);

          } else {

            this.barn(g,w,d);
          }

          this.batchBuilding(g);
        }
      }

      this.objectKey=key;
    }

    this.plan=plan;

    if(first || geometryChanged) this.reset();

    this.draw();
  }

  // CAMERA CONTROLS

  reset() {

    const f=this.plan.focus;

    this.orbit={
      azimuth:Math.PI/4,
      elevation:Math.PI*44/180,
      span:f.span,x:f.x,z:f.z
    };

    this.draw();
  }

  rotate(degrees) {

    this.orbit.azimuth+=degrees*Math.PI/180;

    this.draw();
  }

  zoom(factor) {

    const max=
      Math.hypot(this.plan.W,this.plan.D)*1.55;

    this.orbit.span=clamp(
      this.orbit.span*factor,
      5,Math.max(10,max)
    );

    this.draw();
  }

  pan(dx,dy) {

    const o=this.orbit;

    const h=Math.max(1,this.world.clientHeight);

    const s=o.span/h;

    o.x=clamp(
      o.x+(-dx*Math.cos(o.azimuth)-dy*Math.sin(o.azimuth))*s,
      -2,this.plan.W+2
    );

    o.z=clamp(
      o.z+(dx*Math.sin(o.azimuth)-dy*Math.cos(o.azimuth))*s,
      -2,this.plan.D+2
    );

    this.draw();
  }

  controls(onLost) {

    const c=this.canvas;

    const signal=this.events.signal;

    const end=e=>{
      this.pointers.delete(e.pointerId);
    };

    c.addEventListener('pointerdown',e=>{

      this.pointers.set(e.pointerId,{
        x:e.clientX,y:e.clientY
      });

      c.setPointerCapture(e.pointerId);

      c.focus({preventScroll:true});

    },{signal});

    c.addEventListener('pointermove',e=>{

      const prev=this.pointers.get(e.pointerId);

      if(!prev)return;

      const next={
        x:e.clientX,y:e.clientY
      };

      const other=[...this.pointers]
        .find(([id])=>id!==e.pointerId)?.[1];

      this.pointers.set(e.pointerId,next);

      if(other) {

        const a=Math.hypot(
          prev.x-other.x,
          prev.y-other.y
        );

        const b=Math.hypot(
          next.x-other.x,
          next.y-other.y
        );

        if(a>5 && b>5)this.zoom(a/b);

        this.pan(
          (next.x-prev.x)/2,
          (next.y-prev.y)/2
        );

      } else if(e.shiftKey || (e.buttons & 2)) {

        this.pan(
          next.x-prev.x,
          next.y-prev.y
        );

      } else {

        this.orbit.azimuth-=
          (next.x-prev.x)*.008;

        this.orbit.elevation=clamp(
          this.orbit.elevation+
          (next.y-prev.y)*.006,
          .48,1.28
        );

        this.draw();
      }

    },{signal});

    for(const event of [
      'pointerup',
      'pointercancel',
      'lostpointercapture'
    ]) {

      c.addEventListener(event,end,{signal});
    }

    c.addEventListener(
      'contextmenu',
      e=>e.preventDefault(),
      {signal}
    );

    c.addEventListener('wheel',e=>{

      e.preventDefault();

      this.zoom(
        Math.exp(clamp(e.deltaY,-250,250)*.0018)
      );

    },{signal,passive:false});

    c.addEventListener('keydown',e=>{

      if(e.key==='ArrowLeft')this.rotate(-10);

      else if(e.key==='ArrowRight')this.rotate(10);

      else if(e.key==='+' || e.key==='=')this.zoom(.85);

      else if(e.key==='-')this.zoom(1.15);

      else if(e.key==='Home')this.reset();

      else return;

      e.preventDefault();

    },{signal});

    c.addEventListener('webglcontextlost',e=>{

      e.preventDefault();

      if(!this.dead)onLost('WEBGL_CONTEXT_LOST');

    },{signal});
  }

  // RENDERING

  draw() {

    if(this.dead || this.frame)return;

    this.frame=requestAnimationFrame(()=>{

      this.frame=0;

      if(this.dead)return;

      const w=this.world.clientWidth;

      const h=this.world.clientHeight;

      if(w<2 || h<2)return;

      if(w!==this.w || h!==this.h) {

        this.renderer.setSize(w,h,false);

        this.w=w;

        this.h=h;
      }

      const o=this.orbit;

      const a=w/h;

      const half=o.span/2/Math.min(1,a);

      Object.assign(this.camera,{
        left:-half*a,
        right:half*a,
        top:half,
        bottom:-half
      });

      this.camera.updateProjectionMatrix();

      const distance=Math.max(
        45,
        Math.hypot(this.plan.W,this.plan.D)*1.5
      );

      this.camera.position.set(
        o.x+distance*Math.cos(o.elevation)*Math.sin(o.azimuth),
        distance*Math.sin(o.elevation),
        o.z+distance*Math.cos(o.elevation)*Math.cos(o.azimuth)
      );

      this.camera.far=Math.max(250,distance*3);

      this.camera.updateProjectionMatrix();

      this.camera.lookAt(o.x,0,o.z);

      try {

        this.renderer.render(this.scene,this.camera);

        this.frames++;

      } catch {

        if(!this.dead) {
          this.onError('FARM_RENDER_FAILED');
        }
      }

    });
  }

  status() {

    let casters=0;

    this.scene.traverse(n=>{

      if(n.isMesh&&n.castShadow)casters++;
    });

    return {

      revision:this.T.REVISION,

      terrain:{

        profile:this.canvas.dataset.terrainProfile,

        groundWidth:
          this.ground.geometry.parameters.width,

        groundDepth:
          this.ground.geometry.parameters.depth,

        groundTop:
          this.ground.position.y+
          this.ground.geometry.parameters.height/2,

        textures:[
          'grass','outside','soil','wet'
        ].map(key=>{

          const t=this.m[key].map;

          return {
            key,
            name:t.name,
            width:t.image.width,
            height:t.image.height,
            srgb:t.encoding===this.T.sRGBEncoding,
            mipmaps:t.generateMipmaps
          };
        })
      },

      vegetation: {
        profile: this.vegetationGroup.userData.profile,
        sourceMeshes: this.vegetationGroup.userData.sourceMeshes,
        batchedMeshes: this.vegetationGroup.userData.batchedMeshes,
        vertices: this.vegetationGroup.userData.vertices,
        mobile: this.mobile,
        records: this.vegetationGroup.userData.records.map(r=>({...r}))
      },

      buildingProfile:
        this.canvas.dataset.buildingProfile,

      buildingVisuals:
        this.objects.children
        .filter(g=>g.userData.placement.kind==='building')
        .map(g=>({
          code:g.userData.placement.buildingCode,
          model:g.userData.visualModel,
          sourceMeshes:g.userData.sourceMeshes,
          batchedMeshes:g.userData.batchedMeshes,
          baseWidth:g.userData.placement.baseWidth,
          baseDepth:g.userData.placement.baseDepth,
          bounds:{...g.userData.modelBounds}
        })),

      frames:this.frames,

      drawCalls:this.renderer.info.render.calls,

      shaderShadowEnabled:
        this.renderer.shadowMap.enabled &&
        this.sun.castShadow,

      groundReceivesShadow:
        this.ground.receiveShadow,

      shadowCasters:casters,

      placements:
        this.objects.children.map(g=>({
          ...g.userData.placement,
          renderedX:g.position.x,
          renderedZ:g.position.z,
          renderedRotation:g.rotation.y
        })),

      camera:{...this.orbit},

      canvasConnected:
        this.canvas.isConnected
    };
  }

  // GPU RESOURCE CLEANUP

  dispose() {

    if(this.dead)return;

    this.dead=true;

    cancelAnimationFrame(this.frame);

    this.frame=0;

    this.events.abort();

    this.resizeObserver?.disconnect();

    this.pointers.clear();

    this.clearGroup(this.objects);

    this.clearGroup(this.grid);

    this.materials.forEach(m=>m.dispose());

    this.textures.forEach(t=>t.dispose());

    this.sun?.shadow.map?.dispose();

    this.scene.clear();

    this.renderer?.dispose();

    this.renderer?.forceContextLoss();

    this.canvas?.remove();
  }
}

// FARM SCENE CONTROLLER
class FarmSceneController {

  constructor() {
    this.running=false;
    this.context=null;
    this.view=null;
    this.epoch=0;
    this.pending=null;
    this.queued=false;
    this.snapshot=null;
    this.status='STOPPED';
    this.lastError=null;
    this.disposed=0;
    this.notice=null;
  }

  valid(context) {
    return Boolean(
      this.running &&
      context &&
      authUI.isPlayerRuntimeCurrent(context)
    );
  }

  clear() {

    this.epoch++;

    this.pending=null;

    this.snapshot=null;

    this.notice?.remove();

    this.notice=null;

    if(this.view) {

      const old=this.view;

      this.view=null;

      try {

        old.dispose();

        this.disposed++;

      } catch {

        old.canvas?.remove();

        console.warn('FARM_SCENE_DISPOSE_FAILED');
      }
    }

    this.lastError=null;

    this.status='WAITING_RUNTIME';
  }

  changed() {

    const context=authUI.getPlayerRuntimeContext();

    if(!this.valid(context)) {

      if(
        this.context ||
        this.view ||
        this.pending ||
        this.notice
      )this.clear();

      this.context=null;

      return;
    }

    if(this.context!==context) {

      this.clear();

      this.context=context;
    }

    this.schedule();
  }

  schedule() {

    if(!this.running || this.queued)return;

    this.queued=true;

    queueMicrotask(()=>{

      this.queued=false;

      if(this.running)this.sync();

    });
  }

  problem(code) {

    this.clear();

    this.lastError=code;

    this.status='ERROR';

    if(
      !this.valid(this.context) ||
      this.host.hidden
    )return;

    const node=document.createElement('button');

    node.type='button';

    node.textContent='โหลดฉาก 3D อีกครั้ง';

    node.title=code;

    Object.assign(node.style,{
      position:'absolute',
      top:'42%',
      left:'50%',
      transform:'translateX(-50%)',
      padding:'12px',
      borderRadius:'8px',
      background:'#fff1d5',
      color:'#403421',
      zIndex:'1',
      pointerEvents:'auto'
    });

    node.addEventListener('click',()=>{

      this.clear();

      this.schedule();

    },{once:true});

    this.world.append(node);

    this.notice=node;
  }

  sync() {

    const context=this.context;

    if(!this.valid(context)) {

      this.changed();

      return;
    }

    const snapshot=gameState.getSnapshot();

    if(
      !snapshot ||
      snapshot.userId!==context.userId ||
      this.host.hidden
    ) {

      if(
        this.view ||
        this.pending ||
        this.notice
      )this.clear();

      return;
    }

    if(
      playerDataBinding.getStatus().status!=='READY' ||
      this.status==='ERROR'
    )return;

    if(
      this.view &&
      this.snapshot===snapshot
    )return;

    try {

      const plan=normalizeFarmScene(snapshot);

      if(this.view) {

        this.view.update(plan);

        this.snapshot=snapshot;

        this.status='READY';

        return;
      }

      if(this.pending)return;

      const ticket={epoch:this.epoch};

      this.pending=ticket;

      this.status='LOADING';

      loadThree().then(T=>{

        if(
          this.pending!==ticket ||
          ticket.epoch!==this.epoch ||
          !this.valid(context)
        )return;

        this.pending=null;

        const latest=gameState.getSnapshot();

        if(
          !latest ||
          latest.userId!==context.userId ||
          this.host.hidden ||
          playerDataBinding.getStatus().status!=='READY'
        ) {

          this.schedule();

          return;
        }

        const realPlan=normalizeFarmScene(latest);

        this.view=new FarmWorld(

          T,this.world,realPlan,

          code=>{

            if(this.valid(context)) {

              this.problem(code);
            }
          }
        );

        this.snapshot=latest;

        this.status='READY';

      }).catch(error=>{

        if(
          ticket.epoch===this.epoch &&
          this.valid(context)
        ) {

          this.problem(
            error?.message || 'THREE_LOAD_FAILED'
          );
        }
      });

    } catch(error) {

      this.problem(
        error?.message || 'FARM_SCENE_FAILED'
      );
    }
  }

  start() {

    if(this.running) {

      return {
        success:true,
        code:'FARM_SCENE_ALREADY_STARTED'
      };
    }

    this.host=document.getElementById('sh-player-hud-host');

    this.world=gameLayout.getWorldContainer();

    this.root=gameLayout.getElements()?.root;

    this.panel=document.getElementById('sh-player-farm-details');

    if(
      !this.host ||
      !this.world?.isConnected ||
      !this.root ||
      !this.panel ||
      this.world.querySelector('canvas')
    ) {

      return {
        success:false,
        code:'FARM_SCENE_MOUNT_CONFLICT'
      };
    }

    this.running=true;

    this.status='WAITING_RUNTIME';

    try {

      this.panelStyle=this.panel.getAttribute('style');

      const children=[...this.panel.children];

      const controls=children.at(-1);

      if(controls?.querySelector('#sh-hud-logout')) {

        this.details=document.createElement('details');

        const summary=document.createElement('summary');

        summary.textContent='ข้อมูลฟาร์ม';

        summary.style.cursor='pointer';

        this.details.append(
          summary,...children.slice(0,-1)
        );

        this.panel.prepend(this.details);
      }

      Object.assign(this.panel.style,{
        top:'auto',
        bottom:'82px',
        left:'10px',
        right:'auto',
        transform:'none',
        width:'min(210px, 32%)',
        maxHeight:'36%',
        overflow:'auto',
        padding:'7px'
      });

      this.menu=e=>{

        if(e.detail?.action==='camera') {

          this.view?.reset();
        }
      };

      this.root.addEventListener(
        'sh:menu-action',
        this.menu
      );

      this.observer=new MutationObserver(
        ()=>this.changed()
      );

      this.observer.observe(this.host,{
        attributes:true,
        attributeFilter:['hidden','style']
      });

      this.unsubState=gameState.subscribe(
        ()=>this.changed()
      );

      this.unsubAuth=authUI.subscribePlayerRuntime(
        ()=>this.changed()
      );

      this.changed();

      return {
        success:true,
        code:'FARM_SCENE_BRIDGE_READY'
      };

    } catch(error) {

      this.stop();

      return {
        success:false,
        code:'FARM_SCENE_START_FAILED'
      };
    }
  }

  getStatus() {

    return {

      running:this.running,

      status:this.status,

      lastError:this.lastError,

      active:Boolean(this.view),

      runtimeReady:this.valid(this.context),

      snapshotCurrent:Boolean(
        this.view &&
        this.snapshot===gameState.getSnapshot() &&
        this.valid(this.context)
      ),

      disposedScenes:this.disposed,

      canvasCount:
        this.world?.querySelectorAll('canvas').length ?? 0,

      ...(this.view?.status() ?? {})
    };
  }

  rotate(degrees) {

    if(this.valid(this.context)) {

      this.view?.rotate(degrees);
    }
  }

  zoom(factor) {

    if(
      this.valid(this.context) &&
      Number.isFinite(factor) &&
      factor>0
    ) {

      this.view?.zoom(factor);
    }
  }

  resetCamera() {

    if(this.valid(this.context)) {

      this.view?.reset();
    }
  }

  stop() {

    this.running=false;

    this.clear();

    this.context=null;

    this.unsubAuth?.();

    this.unsubState?.();

    this.observer?.disconnect();

    this.root?.removeEventListener(
      'sh:menu-action',
      this.menu
    );

    if(this.panel) {

      if(this.details) {

        for(const child of [
          ...this.details.children
        ].slice(1)) {

          this.panel.insertBefore(
            child,this.details
          );
        }

        this.details.remove();

        this.details=null;
      }

      if(this.panelStyle===null) {

        this.panel.removeAttribute('style');

      } else if(this.panelStyle!==undefined) {

        this.panel.setAttribute(
          'style',this.panelStyle
        );
      }
    }

    this.unsubAuth=null;

    this.unsubState=null;

    this.observer=null;

    this.status='STOPPED';

    return {
      success:true,
      code:'FARM_SCENE_STOPPED'
    };
  }
}

export const farmScene=new FarmSceneController();

export const initializeFarmScene=()=>farmScene.start();

export const destroyFarmScene=()=>farmScene.stop();

