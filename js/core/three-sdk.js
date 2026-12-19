
/**
 * Siam Harvest 3D
 * Three.js SDK Loader
 * Version: 1.0.0
 *
 * Authentic Thai Farm
 * Semi-Realistic 3D
 */

export const THREE_SDK_VERSION = '0.180.0';

export const THREE_SDK_REVISION = '180';

export const THREE_SDK_URL =
    `https://cdn.jsdelivr.net/npm/three@${THREE_SDK_VERSION}/build/three.module.js`;


let sdk = null;

let loadingPromise = null;


/**
 * Validate required Three.js components.
 */
export function validateThreeSDK(module) {

    const required = [

        'Scene',
        'WebGLRenderer',
        'OrthographicCamera',
        'PerspectiveCamera',
        'Vector2',
        'Vector3',
        'Group',
        'Mesh',
        'InstancedMesh',
        'LOD',
        'BoxGeometry',
        'PlaneGeometry',
        'MeshStandardMaterial',
        'MeshPhysicalMaterial',
        'AmbientLight',
        'HemisphereLight',
        'DirectionalLight',
        'Raycaster',
        'TextureLoader',
        'AnimationMixer',
        'Fog',
        'Color'

    ];

    const missing = required.filter(

        name => typeof module?.[name]
            !== 'function'

    );

    const revisionValid =

        String(module?.REVISION) ===
        THREE_SDK_REVISION;

    const constantsValid =

        module?.SRGBColorSpace !== undefined &&

        module?.ACESFilmicToneMapping !== undefined &&

        module?.PCFSoftShadowMap !== undefined;

    return {

        success:

            missing.length === 0 &&

            revisionValid &&

            constantsValid,

        revision:
            module?.REVISION ?? null,

        revisionValid,

        constantsValid,

        missing

    };

}


/**
 * Load SDK once per browser runtime.
 */
export async function loadThreeSDK() {

    if (sdk) {

        return sdk;

    }

    if (!loadingPromise) {

        loadingPromise = import(THREE_SDK_URL)

            .then(module => {

                const validation =
                    validateThreeSDK(module);

                if (!validation.success) {

                    throw new Error(
                        'THREE_SDK_VALIDATION_FAILED'
                    );

                }

                sdk = module;

                return sdk;

            })

            .catch(error => {

                sdk = null;

                throw error;

            })

            .finally(() => {

                loadingPromise = null;

            });

    }

    return loadingPromise;

}


/**
 * Check SDK availability.
 */
export function isThreeSDKReady() {

    return sdk !== null;

}


/**
 * Return loaded SDK.
 */
export function getThreeSDK() {

    if (!sdk) {

        throw new Error(
            'THREE_SDK_NOT_READY'
        );

    }

    return sdk;

}


/**
 * Check WebGL2 support.
 *
 * Temporary context is released
 * after capability inspection.
 */
export function checkWebGLSupport() {

    let canvas = null;

    let gl = null;

    try {

        canvas = document.createElement('canvas');

        gl = canvas.getContext('webgl2');

        if (!gl) {

            return {

                success: false,

                supported: false,

                code: 'WEBGL2_NOT_SUPPORTED'

            };

        }

        return {

            success: true,

            supported: true,

            version: 'WebGL2',

            maxTextureSize:
                gl.getParameter(
                    gl.MAX_TEXTURE_SIZE
                ),

            maxRenderbufferSize:
                gl.getParameter(
                    gl.MAX_RENDERBUFFER_SIZE
                ),

            maxVertexAttributes:
                gl.getParameter(
                    gl.MAX_VERTEX_ATTRIBS
                ),

            devicePixelRatio:
                window.devicePixelRatio || 1

        };

    } catch {

        return {

            success: false,

            supported: false,

            code: 'WEBGL_CHECK_FAILED'

        };

    } finally {

        if (gl) {

            gl.getExtension(
                'WEBGL_lose_context'
            )?.loseContext();

        }

        canvas?.remove();

    }

}


/**
 * Combined SDK health check.
 */
export async function checkThreeSDK() {

    try {

        const module = await loadThreeSDK();

        const validation =
            validateThreeSDK(module);

        const webgl =
            checkWebGLSupport();

        return {

            success:

                validation.success &&

                webgl.success,

            version:
                THREE_SDK_VERSION,

            revision:
                module.REVISION,

            validation,

            webgl,

            ready:
                isThreeSDKReady()

        };

    } catch (error) {

        return {

            success: false,

            code: 'THREE_SDK_LOAD_FAILED',

            message: error.message

        };

    }

}
