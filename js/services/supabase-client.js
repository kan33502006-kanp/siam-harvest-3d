
/**
 * Siam Harvest 3D
 * Supabase Client Service
 * Version: 1.0.0
 */

import {
    SUPABASE_CONFIG,
    validateSupabaseConfig
} from '../config/supabase-config.js';

import {
    loadSupabaseSDK,
    SUPABASE_SDK_VERSION
} from './supabase-sdk.js';


/**
 * Singleton Client State
 */

let supabaseClient = null;

let initializationPromise = null;


/**
 * Initialize Supabase Client
 */

export async function initializeSupabase() {

    if (supabaseClient) {

        return supabaseClient;

    }

    if (!initializationPromise) {

        initializationPromise = (async () => {

            // Validate Configuration

            const validation =
                validateSupabaseConfig();

            if (!validation.success) {

                throw new Error(
                    validation.errors.join(', ')
                );

            }


            // Load Supabase SDK

            const sdk = await loadSupabaseSDK();


            // Create Singleton Client

            supabaseClient = sdk.createClient(

                SUPABASE_CONFIG.url,

                SUPABASE_CONFIG.publishableKey,

                {

                    auth: {
                        ...SUPABASE_CONFIG.auth
                    },

                    db: {
                        schema: 'public'
                    },

                    global: {
                        headers: {
                            'X-Client-Info':
                                `siam-harvest-3d/${SUPABASE_SDK_VERSION}`
                        }
                    }

                }

            );

            return supabaseClient;

        })().catch(error => {

            initializationPromise = null;

            supabaseClient = null;

            throw error;

        });

    }

    return initializationPromise;

}


/**
 * Get Supabase Client
 */

export async function getSupabaseClient() {

    return initializeSupabase();

}


/**
 * Check Client Initialization Status
 */

export function isSupabaseInitialized() {

    return supabaseClient !== null;

}


/**
 * Check Supabase Client Availability
 */

export async function checkSupabaseClient() {

    try {

        const client = await getSupabaseClient();

        const authAvailable =
            typeof client.auth?.getSession === 'function';

        const databaseAvailable =
            typeof client.from === 'function';

        const rpcAvailable =
            typeof client.rpc === 'function';

        const realtimeAvailable =
            typeof client.channel === 'function';

        const storageAvailable =
            typeof client.storage?.from === 'function';


        const success =

            authAvailable &&

            databaseAvailable &&

            rpcAvailable &&

            realtimeAvailable &&

            storageAvailable;


        return {

            success,

            initialized:
                isSupabaseInitialized(),

            sdkVersion:
                SUPABASE_SDK_VERSION,

            authAvailable,

            databaseAvailable,

            rpcAvailable,

            realtimeAvailable,

            storageAvailable,

            message: success

                ? 'SUPABASE_CLIENT_READY'

                : 'SUPABASE_CLIENT_INVALID'

        };

    } catch (error) {

        return {

            success: false,

            initialized: false,

            message:
                'SUPABASE_CLIENT_INIT_FAILED',

            error: error.message

        };

    }

}
