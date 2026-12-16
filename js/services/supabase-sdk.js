
/**
 * Siam Harvest 3D
 * Supabase JavaScript SDK Module
 *
 * SDK Version: 2.49.4
 */

export const SUPABASE_SDK_VERSION = '2.49.4';

export const SUPABASE_SDK_URL =
    `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@${SUPABASE_SDK_VERSION}/+esm`;

let sdkPromise = null;

/**
 * Load Supabase SDK
 */

export async function loadSupabaseSDK() {

    if (!sdkPromise) {

        sdkPromise = import(SUPABASE_SDK_URL)

            .then(sdk => {

                if (
                    typeof sdk.createClient !== 'function'
                ) {

                    throw new Error(
                        'SUPABASE_SDK_INVALID'
                    );

                }

                return sdk;

            })

            .catch(error => {

                sdkPromise = null;

                throw error;

            });

    }

    return sdkPromise;

}

/**
 * Check SDK availability
 */

export async function checkSupabaseSDK() {

    try {

        const sdk = await loadSupabaseSDK();

        return {

            success: true,

            version: SUPABASE_SDK_VERSION,

            createClientAvailable:
                typeof sdk.createClient === 'function',

            message: 'SUPABASE_SDK_READY'

        };

    } catch (error) {

        return {

            success: false,

            version: SUPABASE_SDK_VERSION,

            message: 'SUPABASE_SDK_LOAD_FAILED',

            error: error.message

        };

    }

}
