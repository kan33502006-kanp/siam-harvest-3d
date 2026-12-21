/** Siam Harvest 3D - Real Farm Scene 1.2.0 (11H-04.06-B) */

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
            kind,
            index,
            x,
            z,
            width,
            depth,
            cx: x + width / 2,
            cz: z + depth / 2
        };

        if (kind === 'building') {

            const {
                baseWidth,
                baseDepth,
                rotation,
                buildingCode,
                modelKey,
                status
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
                ...p,
                baseWidth,
                baseDepth,
                rotation,
                buildingCode,
                modelKey,
                status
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
        ? Math.min(...objects.map(p => p.x))
        : 0;

    const maxX = objects.length
        ? Math.max(...objects.map(p => p.x + p.width))
        : W;

    const minZ = objects.length
        ? Math.min(...objects.map(p => p.z))
        : 0;

    const maxZ = objects.length
        ? Math.max(...objects.map(p => p.z + p.depth))
        : D;

    return {
        W,
        D,
        objects,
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
                Math.min(
                    devicePixelRatio || 1,
                    mobile ? 1.25 : 1.5
                )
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

            const hemi = new T.HemisphereLight(
                0xfff2d6,
                0x536849,
                1.1
            );

            this.scene.add(hemi);

            this.sun = new T.DirectionalLight(
                0xffead1,
                2.0
            );

            this.sun.castShadow = true;

            this.sun.shadow.mapSize.set(
                mobile ? 1024 : 2048,
                mobile ? 1024 : 2048
            );

            this.sun.shadow.bias = -0.00025;
            this.sun.shadow.normalBias = 0.035;

            this.scene.add(
                this.sun,
                this.sun.target
            );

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

    // 11H-04.06-B
    // PROCEDURAL TERRAIN TEXTURE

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

            seed = (
                Math.imul(seed, 1664525) + 1013904223
            ) >>> 0;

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

            const p = f.values[y0 * n + x0];
            const q = f.values[y0 * n + x1];
            const r = f.values[y1 * n + x0];
            const s = f.values[y1 * n + x1];

            return (
                (p + (q - p) * a) * (1 - b) +
                (r + (s - r) * a) * b
            );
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
                    (a - 0.5) * 22 +
                    (b - 0.5) * 20 +
                    (f - 0.5) * 14 +
                    grain * 12;

                let dry = turf
                    ? clamp(
                        (sample(patch, u, v) - 0.68) * 2.1,
                        0,
                        0.48
                    )
                    : 0;

                if (kind === 'grass') {

                    const edge = Math.min(
                        u, v, 1 - u, 1 - v
                    );

                    dry = Math.max(
                        dry,
                        clamp(
                            (0.033 + (b - 0.5) * 0.018 - edge) * 12,
                            0,
                            0.36
                        )
                    );
                }

                const dryColor = [141, 121, 72];

                const off = (y * size + x) * 4;

                const k = turf ? dry : 0;

                for (let ch = 0; ch < 3; ch++) {

                    const value =
                        base[ch] * (1 - k) +
                        dryColor[ch] * k;

                    data.data[off + ch] = clamp(
                        value +
                        variation * (ch === 2 ? 0.75 : 1),
                        0,
                        255
                    );
                }

                data.data[off + 3] = 255;
            }
        }

        ctx.putImageData(data, 0, 0);

        // BAKED GRASS DETAILS

        if (turf) {

            const count = Math.floor(size * size / 38);

            const palette = [
                'rgba(43,71,27,0.30)',
                'rgba(168,180,93,0.30)',
                'rgba(200,181,111,0.23)',
                'rgba(75,108,43,0.34)'
            ];

            for (let i = 0; i < palette.length; i++) {

                ctx.strokeStyle = palette[i];
                ctx.lineWidth = 0.75;
                ctx.beginPath();

                for (let j = 0; j < count / 4; j++) {

                    const x = random() * size;
                    const y = random() * size;

                    const angle =
                        random() * Math.PI * 2;

                    const len = 1 + random() * 3;

                    ctx.moveTo(x, y);

                    ctx.lineTo(
                        x + Math.cos(angle) * len,
                        y + Math.sin(angle) * len
                    );
                }

                ctx.stroke();
            }

        } else {

            // BAKED SOIL DETAILS

            for (
                let i = 0;
                i < Math.floor(size * size / 80);
                i++
            ) {

                const x = random() * size;
                const y = random() * size;
                const r = 0.4 + random() * 1.2;

                ctx.fillStyle = i % 3 === 0
                    ? 'rgba(220,178,115,0.20)'
                    : 'rgba(45,28,16,0.24)';

                ctx.fillRect(
                    x, y, r * 1.7, r
                );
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

        t.name =
            'SH3D_TERRAIN_' + kind.toUpperCase();

        this.textures.add(t);

        return t;
    }

    makeTerrainTextures() {

        return {

            grass: this.terrainTexture(
                'grass',
                this.mobile ? 512 : 1024
            ),

            outside: this.terrainTexture(
                'outside',
                512
            ),

            soil: this.terrainTexture(
                'soil',
                256
            ),

            wet: this.terrainTexture(
                'wet',
                256
            )
        };
    }

    // LIGHTING & COLOR CORRECTION

    makeMaterials() {

        const hemi = this.scene.children.find(
            light =>
                light.isHemisphereLight ||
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

        this.scene.fog.color.copy(
            this.scene.background
        );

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

            water: color(0x4b969a, {
                roughness: 0.33
            })
        };

        this.canvas.dataset.lightingProfile =
            'THAI_DAYLIGHT_V1';

        this.canvas.dataset.terrainProfile =
            'THAI_TERRAIN_V1';
    }

    configureFarmFog(plan) {

        const diagonal =
            Math.hypot(plan.W, plan.D);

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

    mesh(
        g,
        geometry,
        material,
        x = 0,
        y = 0,
        z = 0,
        cast = true
    ) {

        const mesh = new this.T.Mesh(
            geometry,
            material
        );

        mesh.position.set(x, y, z);

        mesh.castShadow = cast;
        mesh.receiveShadow = true;

        g.add(mesh);

        return mesh;
    }

    box(
        g, w, h, d, m,
        x = 0, y = 0, z = 0,
        cast = true
    ) {

        return this.mesh(
            g,
            new this.T.BoxGeometry(w, h, d),
            m,
            x, y, z,
            cast
        );
    }

    cylinder(
        g, r1, r2, h, m,
        x, y, z,
        n = 16
    ) {

        return this.mesh(
            g,
            new this.T.CylinderGeometry(r1, r2, h, n),
            m,
            x, y, z
        );
    }

    sphere(
        g, r, m, x, y, z,
        sx = 1, sy = 1, sz = 1
    ) {

        const obj = this.mesh(
            g,
            new this.T.SphereGeometry(r, 12, 8),
            m,
            x, y, z
        );

        obj.scale.set(sx, sy, sz);

        return obj;
    }

    tree(g, x, z, scale = 1) {

        const t = new this.T.Group();

        t.position.set(x, 0, z);
        t.scale.setScalar(scale);

        g.add(t);

        this.cylinder(
            t, 0.11, 0.2, 2.2,
            this.m.darkWood,
            0, 1.1, 0, 8
        );

        this.sphere(
            t, 1.35,
            this.m.leaf,
            -0.38, 2.5, 0,
            1, 0.86, 1
        );

        this.sphere(
            t, 1.18,
            this.m.lightLeaf,
            0.55, 2.8, 0.18,
            1, 0.91, 1
        );

        this.sphere(
            t, 0.95,
            this.m.leaf,
            0, 3.45, -0.2
        );
    }

    clearGroup(g) {

        if (!g) return;

        g.traverse(
            node => node.geometry?.dispose()
        );

        g.parent?.remove(g);

        g.clear();
    }

    // FARM TERRAIN

    buildTerrain(plan) {

        this.configureFarmFog(plan);

        this.clearGroup(this.grid);

        this.grid = new this.T.Group();

        this.scene.add(this.grid);

        const { W, D } = plan;
        const g = this.grid;

        this.m.outside.map.repeat.set(
            (W + 100) / 26,
            (D + 100) / 26
        );

        this.box(
            g,
            W + 100,
            0.2,
            D + 100,
            this.m.outside,
            W / 2,
            -0.13,
            D / 2,
            false
        );

        this.ground = this.box(
            g,
            W,
            0.10,
            D,
            this.m.grass,
            W / 2,
            -0.05,
            D / 2,
            false
        );

        for (
            let i = 0;
            i < Math.min(12, Math.ceil(W / 3));
            i++
        ) {

            const x =
                1 + i * (W - 2) /
                Math.max(
                    1,
                    Math.min(11, Math.ceil(W / 3) - 1)
                );

            this.tree(
                g,
                x,
                -2.6,
                0.85 + (i % 3) * 0.15
            );
        }

        for (
            let i = 0;
            i < Math.min(8, Math.ceil(D / 4));
            i++
        ) {

            const z =
                2 + i * (D - 4) /
                Math.max(
                    1,
                    Math.min(7, Math.ceil(D / 4) - 1)
                );

            this.tree(
                g,
                -3,
                z,
                0.9 + (i % 2) * 0.2
            );

            if (i % 2 === 0) {

                this.tree(g, W + 3, z, 1);
            }
        }

        const pond = this.cylinder(
            g,
            1,
            1,
            0.06,
            this.m.water,
            -6,
            -0.015,
            Math.min(D / 2, 9),
            40
        );

        pond.scale.set(2.6, 1, 4.2);

        const r = Math.hypot(W, D) / 2 + 5;

        const lightHeight =
            Math.max(38, r * 1.2);

        this.sun.position.set(
            W / 2 - lightHeight * 0.58,
            lightHeight,
            D / 2 + lightHeight * 0.47
        );

        this.sun.target.position.set(
            W / 2,
            0,
            D / 2
        );

        Object.assign(this.sun.shadow.camera, {

            left: -r,
            right: r,
            top: r,
            bottom: -r,
            near: 0.5,

            far: Math.max(
                120,
                lightHeight * 3
            )
        });

        this.sun.shadow.camera
            .updateProjectionMatrix();
    }

    // BUILDING MODELS

    roof(g, w, d, y, rise) {

        const shape = new this.T.Shape();

        shape.moveTo(-w / 2, 0);
        shape.lineTo(0, rise);
        shape.lineTo(w / 2, 0);
        shape.closePath();

        this.mesh(
            g,
            new this.T.ExtrudeGeometry(shape, {
                depth: d,
                bevelEnabled: false
            }),
            this.m.wood,
            0,
            y,
            -d / 2
        );

        const angle =
            Math.atan2(rise, w / 2);

        const length =
            Math.hypot(w / 2, rise);

        this.box(
            g, length, 0.11, d + 0.06,
            this.m.roof,
            -w / 4,
            y + rise / 2,
            0
        ).rotation.z = angle;

        this.box(
            g, length, 0.11, d + 0.06,
            this.m.roof,
            w / 4,
            y + rise / 2,
            0
        ).rotation.z = -angle;

        this.box(
            g, 0.12, 0.14, d + 0.18,
            this.m.roofDark,
            0, y + rise, 0
        );

        for (const sign of [-1, 1]) {
            for (let i = 1; i < 5; i++) {

                const x = sign * w * i / 10;

                this.box(
                    g,
                    0.045,
                    0.05,
                    d + 0.08,
                    this.m.roofDark,
                    x,
                    y + rise * (1 - i / 5) + 0.055,
                    0
                );
            }
        }
    }

    thaiHouse(g, w, d) {

        const bw = w * 0.76;
        const bd = d * 0.61;

        const floor = 0.86;
        const h = 1.42;

        for (const x of [-bw * 0.39, bw * 0.39]) {
            for (const z of [-bd * 0.35, bd * 0.35]) {

                this.box(
                    g, 0.16, floor, 0.16,
                    this.m.darkWood,
                    x, floor / 2, z
                );
            }
        }

        this.box(
            g, w * 0.86, 0.18, d * 0.76,
            this.m.lightWood,
            0, floor, 0
        );

        this.box(
            g, bw, h, bd,
            this.m.wood,
            0,
            floor + 0.09 + h / 2,
            -d * 0.06
        );

        const front = bd / 2 - d * 0.06;

        this.box(
            g, bw * 0.22, h * 0.84, 0.08,
            this.m.darkWood,
            0,
            floor + 0.09 + h * 0.42,
            front + 0.045
        );

        for (const side of [-1, 1]) {

            this.box(
                g, bw * 0.2, 0.62, 0.08,
                this.m.window,
                side * bw * 0.31,
                floor + 0.92,
                front + 0.045
            );

            this.box(
                g, 0.06, 0.65, 0.11,
                this.m.lightWood,
                side * bw * 0.31,
                floor + 0.92,
                front + 0.05
            );
        }

        for (let i = 0; i < 5; i++) {

            const height =
                (5 - i) * floor / 5;

            this.box(
                g,
                w * 0.22,
                height,
                d * 0.055,
                this.m.lightWood,
                0,
                height / 2,
                d * (0.25 + i * 0.045)
            );
        }

        this.roof(
            g,
            w * 0.95,
            d * 0.79,
            floor + 0.09 + h,
            h * 0.9
        );

        this.box(
            g, 0.19, 0.32, 0.10,
            this.m.roofDark,
            0,
            floor + 0.09 + h + h * 0.9 + 0.12,
            -d * 0.395
        );
    }

    barn(g, w, d) {

        const bw = w * 0.79;
        const bd = d * 0.77;
        const h = 1.85;

        this.box(
            g, w * 0.9, 0.18, d * 0.88,
            this.m.stone,
            0, 0.09, 0
        );

        this.box(
            g, bw, h, bd,
            this.m.wood,
            0, 0.18 + h / 2, 0
        );

        const z = bd / 2 + 0.04;

        this.box(
            g, bw * 0.48, h * 0.83, 0.08,
            this.m.darkWood,
            0, 0.18 + h * 0.415, z
        );

        for (let i = -2; i <= 2; i++) {

            this.box(
                g, 0.045, h * 0.8, 0.065,
                this.m.lightWood,
                i * bw * 0.09,
                0.18 + h * 0.415,
                z + 0.04
            );
        }

        this.box(
            g, bw * 0.48, 0.07, 0.09,
            this.m.lightWood,
            0, 0.18 + h * 0.41,
            z + 0.04
        );

        for (const x of [-bw * 0.35, bw * 0.35]) {

            this.box(
                g, 0.34, 0.4, 0.09,
                this.m.window,
                x, 1.38, z
            );
        }

        this.roof(
            g,
            w * 0.94,
            d * 0.92,
            0.18 + h,
            0.82
        );
    }

    silo(g, w, d) {

        const r = Math.min(w, d) * 0.38;
        const h = 2.1;

        this.cylinder(
            g,
            r * 1.12,
            r * 1.12,
            0.19,
            this.m.stone,
            0, 0.095, 0
        );

        this.cylinder(
            g, r, r, h,
            this.m.lightWood,
            0, 0.19 + h / 2, 0,
            22
        );

        for (const y of [0.35, 1.15, 2.05]) {

            this.cylinder(
                g,
                r * 1.035,
                r * 1.035,
                0.075,
                this.m.darkWood,
                0, y, 0,
                22
            );
        }

        this.cylinder(
            g, 0, r * 1.18, 0.95,
            this.m.roof,
            0, 0.19 + h + 0.475, 0,
            24
        );

        this.box(
            g, r * 0.6, 0.6, 0.08,
            this.m.darkWood,
            0, 0.54, r + 0.04
        );
    }

    plot(g, p) {

        const w = p.width * 0.93;
        const d = p.depth * 0.93;

        this.box(
            g, w, 0.13, d,
            this.m.earth,
            0, 0.065, 0
        );

        this.box(
            g, w * 0.9, 0.08, d * 0.9,
            p.watered ? this.m.wet : this.m.soil,
            0, 0.16, 0
        );

        for (let i = -1; i <= 1; i++) {

            this.box(
                g,
                w * 0.13,
                0.035,
                d * 0.84,
                p.watered
                    ? this.m.soil
                    : this.m.ridge,
                i * w * 0.25,
                0.213,
                0
            );
        }

        if (p.status !== 'empty' && p.cropCode) {

            const height =
                0.14 + 0.46 * p.growth / 100;

            for (let a = -1; a <= 1; a++) {
                for (let b = -1; b <= 1; b++) {

                    const x = a * w * 0.25;
                    const z = b * d * 0.25;

                    this.cylinder(
                        g, 0, 0.09, height,
                        this.m.crop,
                        x,
                        0.23 + height / 2,
                        z,
                        6
                    );

                    this.sphere(
                        g, 0.11,
                        this.m.lightLeaf,
                        x,
                        0.22 + height * 0.66,
                        z,
                        1.2, 0.65, 1
                    );
                }
            }
        }
    }

    // SCENE UPDATE

    update(plan, first = false) {

        const geometryChanged =
            plan.W !== this.plan.W ||
            plan.D !== this.plan.D;

        if (geometryChanged) {

            this.buildTerrain(plan);
        }

        const key = JSON.stringify(plan.objects);

        if (key !== this.objectKey || geometryChanged) {

            this.clearGroup(this.objects);

            this.objects = new this.T.Group();

            this.scene.add(this.objects);

            for (const p of plan.objects) {

                const g = new this.T.Group();

                g.position.set(
                    p.cx,
                    0,
                    p.cz
                );

                g.userData.placement = { ...p };

                this.objects.add(g);

                if (p.kind === 'plot') {

                    this.plot(g, p);

                } else {

                    g.rotation.y =
                        -p.rotation * Math.PI / 180;

                    const w = p.baseWidth;
                    const d = p.baseDepth;
                    const code = p.buildingCode;

                    if (code === 'thai_house') {

                        this.thaiHouse(g, w, d);

                    } else if (code === 'barn') {

                        this.barn(g, w, d);

                    } else if (code === 'silo') {

                        this.silo(g, w, d);

                    } else {

                        this.barn(g, w, d);
                    }
                }
            }

            this.objectKey = key;
        }

        this.plan = plan;

        if (first || geometryChanged) {

            this.reset();
        }

        this.draw();
    }

    // CAMERA CONTROLS

    reset() {

        const f = this.plan.focus;

        this.orbit = {

            azimuth: Math.PI / 4,

            elevation:
                Math.PI * 44 / 180,

            span: f.span,

            x: f.x,

            z: f.z
        };

        this.draw();
    }

    rotate(degrees) {

        this.orbit.azimuth +=
            degrees * Math.PI / 180;

        this.draw();
    }

    zoom(factor) {

        const max =
            Math.hypot(this.plan.W, this.plan.D) * 1.55;

        this.orbit.span = clamp(
            this.orbit.span * factor,
            5,
            Math.max(10, max)
        );

        this.draw();
    }

    pan(dx, dy) {

        const o = this.orbit;

        const h = Math.max(
            1,
            this.world.clientHeight
        );

        const s = o.span / h;

        o.x = clamp(
            o.x +
            (
                -dx * Math.cos(o.azimuth) -
                dy * Math.sin(o.azimuth)
            ) * s,
            -2,
            this.plan.W + 2
        );

        o.z = clamp(
            o.z +
            (
                dx * Math.sin(o.azimuth) -
                dy * Math.cos(o.azimuth)
            ) * s,
            -2,
            this.plan.D + 2
        );

        this.draw();
    }

    controls(onLost) {

        const c = this.canvas;

        const signal = this.events.signal;

        const end = e => {

            this.pointers.delete(e.pointerId);
        };

        c.addEventListener('pointerdown', e => {

            this.pointers.set(e.pointerId, {
                x: e.clientX,
                y: e.clientY
            });

            c.setPointerCapture(e.pointerId);

            c.focus({
                preventScroll: true
            });

        }, { signal });

        c.addEventListener('pointermove', e => {

            const prev =
                this.pointers.get(e.pointerId);

            if (!prev) return;

            const next = {
                x: e.clientX,
                y: e.clientY
            };

            const other = [...this.pointers].find(
                ([id]) => id !== e.pointerId
            )?.[1];

            this.pointers.set(
                e.pointerId,
                next
            );

            if (other) {

                const a = Math.hypot(
                    prev.x - other.x,
                    prev.y - other.y
                );

                const b = Math.hypot(
                    next.x - other.x,
                    next.y - other.y
                );

                if (a > 5 && b > 5) {

                    this.zoom(a / b);
                }

                this.pan(
                    (next.x - prev.x) / 2,
                    (next.y - prev.y) / 2
                );

            } else if (
                e.shiftKey || (e.buttons & 2)
            ) {

                this.pan(
                    next.x - prev.x,
                    next.y - prev.y
                );

            } else {

                this.orbit.azimuth -=
                    (next.x - prev.x) * 0.008;

                this.orbit.elevation = clamp(
                    this.orbit.elevation +
                    (next.y - prev.y) * 0.006,
                    0.48,
                    1.28
                );

                this.draw();
            }

        }, { signal });

        for (const event of [
            'pointerup',
            'pointercancel',
            'lostpointercapture'
        ]) {

            c.addEventListener(
                event,
                end,
                { signal }
            );
        }

        c.addEventListener(
            'contextmenu',
            e => e.preventDefault(),
            { signal }
        );

        c.addEventListener('wheel', e => {

            e.preventDefault();

            this.zoom(
                Math.exp(
                    clamp(e.deltaY, -250, 250) * 0.0018
                )
            );

        }, {
            signal,
            passive: false
        });

        c.addEventListener('keydown', e => {

            if (e.key === 'ArrowLeft') {

                this.rotate(-10);

            } else if (e.key === 'ArrowRight') {

                this.rotate(10);

            } else if (
                e.key === '+' || e.key === '='
            ) {

                this.zoom(0.85);

            } else if (e.key === '-') {

                this.zoom(1.15);

            } else if (e.key === 'Home') {

                this.reset();

            } else {

                return;
            }

            e.preventDefault();

        }, { signal });

        c.addEventListener('webglcontextlost', e => {

            e.preventDefault();

            if (!this.dead) {

                onLost('WEBGL_CONTEXT_LOST');
            }

        }, { signal });
    }

    // RENDERING

    draw() {

        if (this.dead || this.frame) return;

        this.frame = requestAnimationFrame(() => {

            this.frame = 0;

            if (this.dead) return;

            const w = this.world.clientWidth;
            const h = this.world.clientHeight;

            if (w < 2 || h < 2) return;

            if (w !== this.w || h !== this.h) {

                this.renderer.setSize(
                    w, h, false
                );

                this.w = w;
                this.h = h;
            }

            const o = this.orbit;

            const a = w / h;

            const half =
                o.span / 2 / Math.min(1, a);

            Object.assign(this.camera, {

                left: -half * a,
                right: half * a,
                top: half,
                bottom: -half
            });

            this.camera.updateProjectionMatrix();

            const distance = Math.max(
                45,
                Math.hypot(
                    this.plan.W,
                    this.plan.D
                ) * 1.5
            );

            this.camera.position.set(

                o.x +
                distance *
                Math.cos(o.elevation) *
                Math.sin(o.azimuth),

                distance *
                Math.sin(o.elevation),

                o.z +
                distance *
                Math.cos(o.elevation) *
                Math.cos(o.azimuth)
            );

            this.camera.far = Math.max(
                250,
                distance * 3
            );

            this.camera.updateProjectionMatrix();

            this.camera.lookAt(o.x, 0, o.z);

            try {

                this.renderer.render(
                    this.scene,
                    this.camera
                );

                this.frames++;

            } catch {

                if (!this.dead) {

                    this.onError(
                        'FARM_RENDER_FAILED'
                    );
                }
            }
        });
    }

    status() {

        let casters = 0;

        this.scene.traverse(n => {

            if (n.isMesh && n.castShadow) {

                casters++;
            }
        });

        return {

            revision: this.T.REVISION,

            terrain: {

                profile:
                    this.canvas.dataset.terrainProfile,

                groundWidth:
                    this.ground.geometry.parameters.width,

                groundDepth:
                    this.ground.geometry.parameters.depth,

                groundTop:
                    this.ground.position.y +
                    this.ground.geometry.parameters.height / 2,

                textures: [
                    'grass',
                    'outside',
                    'soil',
                    'wet'
                ].map(key => {

                    const t = this.m[key].map;

                    return {

                        key,

                        name: t.name,

                        width: t.image.width,

                        height: t.image.height,

                        srgb:
                            t.encoding === this.T.sRGBEncoding,

                        mipmaps:
                            t.generateMipmaps
                    };
                })
            },

            frames: this.frames,

            drawCalls:
                this.renderer.info.render.calls,

            shaderShadowEnabled:
                this.renderer.shadowMap.enabled &&
                this.sun.castShadow,

            groundReceivesShadow:
                this.ground.receiveShadow,

            shadowCasters: casters,

            placements:
                this.objects.children.map(g => ({

                    ...g.userData.placement,

                    renderedX: g.position.x,

                    renderedZ: g.position.z,

                    renderedRotation: g.rotation.y
                })),

            camera: { ...this.orbit },

            canvasConnected:
                this.canvas.isConnected
        };
    }

    // RESOURCE CLEANUP

    dispose() {

        if (this.dead) return;

        this.dead = true;

        cancelAnimationFrame(this.frame);

        this.frame = 0;

        this.events.abort();

        this.resizeObserver?.disconnect();

        this.pointers.clear();

        this.clearGroup(this.objects);
        this.clearGroup(this.grid);

        this.materials.forEach(
            m => m.dispose()
        );

        this.textures.forEach(
            t => t.dispose()
        );

        this.sun?.shadow.map?.dispose();

        this.scene.clear();

        this.renderer?.dispose();

        this.renderer?.forceContextLoss();

        this.canvas?.remove();
    }
}

// FARM SCENE CONTROLLER
// READ-ONLY BRIDGE

class FarmSceneController {

    constructor() {

        this.running = false;

        this.context = null;
        this.view = null;

        this.epoch = 0;

        this.pending = null;
        this.queued = false;

        this.snapshot = null;

        this.status = 'STOPPED';
        this.lastError = null;

        this.disposed = 0;
        this.notice = null;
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

        this.pending = null;
        this.snapshot = null;

        this.notice?.remove();

        this.notice = null;

        if (this.view) {

            const old = this.view;

            this.view = null;

            try {

                old.dispose();

                this.disposed++;

            } catch {

                old.canvas?.remove();

                console.warn(
                    'FARM_SCENE_DISPOSE_FAILED'
                );
            }
        }

        this.lastError = null;

        this.status = 'WAITING_RUNTIME';
    }

    changed() {

        const context =
            authUI.getPlayerRuntimeContext();

        if (!this.valid(context)) {

            if (
                this.context ||
                this.view ||
                this.pending ||
                this.notice
            ) {

                this.clear();
            }

            this.context = null;

            return;
        }

        if (this.context !== context) {

            this.clear();

            this.context = context;
        }

        this.schedule();
    }

    schedule() {

        if (!this.running || this.queued) return;

        this.queued = true;

        queueMicrotask(() => {

            this.queued = false;

            if (this.running) {

                this.sync();
            }
        });
    }

    problem(code) {

        this.clear();

        this.lastError = code;

        this.status = 'ERROR';

        if (
            !this.valid(this.context) ||
            this.host.hidden
        ) {

            return;
        }

        const node =
            document.createElement('button');

        node.type = 'button';

        node.textContent =
            'โหลดฉาก 3D อีกครั้ง';

        node.title = code;

        Object.assign(node.style, {

            position: 'absolute',
            top: '42%',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '12px',
            borderRadius: '8px',
            background: '#fff1d5',
            color: '#403421',
            zIndex: '1',
            pointerEvents: 'auto'
        });

        node.addEventListener('click', () => {

            this.clear();

            this.schedule();

        }, { once: true });

        this.world.append(node);

        this.notice = node;
    }

    sync() {

        const context = this.context;

        if (!this.valid(context)) {

            this.changed();

            return;
        }

        const snapshot =
            gameState.getSnapshot();

        if (
            !snapshot ||
            snapshot.userId !== context.userId ||
            this.host.hidden
        ) {

            if (
                this.view ||
                this.pending ||
                this.notice
            ) {

                this.clear();
            }

            return;
        }

        if (
            playerDataBinding.getStatus().status !== 'READY' ||
            this.status === 'ERROR'
        ) {

            return;
        }

        if (
            this.view &&
            this.snapshot === snapshot
        ) {

            return;
        }

        try {

            const plan =
                normalizeFarmScene(snapshot);

            if (this.view) {

                this.view.update(plan);

                this.snapshot = snapshot;

                this.status = 'READY';

                return;
            }

            if (this.pending) return;

            const ticket = {
                epoch: this.epoch
            };

            this.pending = ticket;

            this.status = 'LOADING';

            loadThree().then(T => {

                if (
                    this.pending !== ticket ||
                    ticket.epoch !== this.epoch ||
                    !this.valid(context)
                ) {

                    return;
                }

                this.pending = null;

                const latest =
                    gameState.getSnapshot();

                if (
                    !latest ||
                    latest.userId !== context.userId ||
                    this.host.hidden ||
                    playerDataBinding.getStatus().status !== 'READY'
                ) {

                    this.schedule();

                    return;
                }

                const realPlan =
                    normalizeFarmScene(latest);

                this.view = new FarmWorld(

                    T,
                    this.world,
                    realPlan,

                    code => {

                        if (this.valid(context)) {

                            this.problem(code);
                        }
                    }
                );

                this.snapshot = latest;

                this.status = 'READY';

            }).catch(error => {

                if (
                    ticket.epoch === this.epoch &&
                    this.valid(context)
                ) {

                    this.problem(
                        error?.message ||
                        'THREE_LOAD_FAILED'
                    );
                }
            });

        } catch (error) {

            this.problem(
                error?.message ||
                'FARM_SCENE_FAILED'
            );
        }
    }

    start() {

        if (this.running) {

            return {

                success: true,

                code: 'FARM_SCENE_ALREADY_STARTED'
            };
        }

        this.host =
            document.getElementById(
                'sh-player-hud-host'
            );

        this.world =
            gameLayout.getWorldContainer();

        this.root =
            gameLayout.getElements()?.root;

        this.panel =
            document.getElementById(
                'sh-player-farm-details'
            );

        if (
            !this.host ||
            !this.world?.isConnected ||
            !this.root ||
            !this.panel ||
            this.world.querySelector('canvas')
        ) {

            return {

                success: false,

                code: 'FARM_SCENE_MOUNT_CONFLICT'
            };
        }

        this.running = true;

        this.status = 'WAITING_RUNTIME';

        try {

            this.panelStyle =
                this.panel.getAttribute('style');

            const children = [
                ...this.panel.children
            ];

            const controls =
                children.at(-1);

            if (
                controls?.querySelector('#sh-hud-logout')
            ) {

                this.details =
                    document.createElement('details');

                const summary =
                    document.createElement('summary');

                summary.textContent =
                    'ข้อมูลฟาร์ม';

                summary.style.cursor =
                    'pointer';

                this.details.append(
                    summary,
                    ...children.slice(0, -1)
                );

                this.panel.prepend(
                    this.details
                );
            }

            Object.assign(this.panel.style, {

                top: 'auto',
                bottom: '82px',
                left: '10px',
                right: 'auto',
                transform: 'none',
                width: 'min(210px, 32%)',
                maxHeight: '36%',
                overflow: 'auto',
                padding: '7px'
            });

            this.menu = e => {

                if (
                    e.detail?.action === 'camera'
                ) {

                    this.view?.reset();
                }
            };

            this.root.addEventListener(
                'sh:menu-action',
                this.menu
            );

            this.observer =
                new MutationObserver(
                    () => this.changed()
                );

            this.observer.observe(this.host, {

                attributes: true,

                attributeFilter: [
                    'hidden',
                    'style'
                ]
            });

            this.unsubState =
                gameState.subscribe(
                    () => this.changed()
                );

            this.unsubAuth =
                authUI.subscribePlayerRuntime(
                    () => this.changed()
                );

            this.changed();

            return {

                success: true,

                code: 'FARM_SCENE_BRIDGE_READY'
            };

        } catch (error) {

            this.stop();

            return {

                success: false,

                code: 'FARM_SCENE_START_FAILED'
            };
        }
    }

    getStatus() {

        return {

            running: this.running,

            status: this.status,

            lastError: this.lastError,

            active: Boolean(this.view),

            runtimeReady:
                this.valid(this.context),

            snapshotCurrent: Boolean(

                this.view &&
                this.snapshot === gameState.getSnapshot() &&
                this.valid(this.context)
            ),

            disposedScenes:
                this.disposed,

            canvasCount:
                this.world?.querySelectorAll('canvas').length ?? 0,

            ...(this.view?.status() ?? {})
        };
    }

    rotate(degrees) {

        if (this.valid(this.context)) {

            this.view?.rotate(degrees);
        }
    }

    zoom(factor) {

        if (
            this.valid(this.context) &&
            Number.isFinite(factor) &&
            factor > 0
        ) {

            this.view?.zoom(factor);
        }
    }

    resetCamera() {

        if (this.valid(this.context)) {

            this.view?.reset();
        }
    }

    stop() {

        this.running = false;

        this.clear();

        this.context = null;

        this.unsubAuth?.();
        this.unsubState?.();
        this.observer?.disconnect();

        this.root?.removeEventListener(
            'sh:menu-action',
            this.menu
        );

        if (this.panel) {

            if (this.details) {

                for (const child of [
                    ...this.details.children
                ].slice(1)) {

                    this.panel.insertBefore(
                        child,
                        this.details
                    );
                }

                this.details.remove();

                this.details = null;
            }

            if (this.panelStyle === null) {

                this.panel.removeAttribute('style');

            } else if (this.panelStyle !== undefined) {

                this.panel.setAttribute(
                    'style',
                    this.panelStyle
                );
            }
        }

        this.unsubAuth = null;
        this.unsubState = null;
        this.observer = null;

        this.status = 'STOPPED';

        return {

            success: true,

            code: 'FARM_SCENE_STOPPED'
        };
    }
}

export const farmScene = new FarmSceneController();

export const initializeFarmScene = () => farmScene.start();

export const destroyFarmScene = () => farmScene.stop();