
/**
 * Siam Harvest 3D
 * Supabase Configuration Module
 * Version: 1.0.0
 */

export const SUPABASE_CONFIG = Object.freeze({

    url: 'https://qmbsztsxehgezbpuxvga.supabase.co',

    publishableKey: 'sb_publishable_un41PgziE3seabZ93Bx_LA_bVEJZDa1',

    auth: Object.freeze({

        persistSession: true,

        autoRefreshToken: true,

        detectSessionInUrl: true,

        storageKey: 'siam-harvest-3d-auth'

    })

});


/**
 * Validate Supabase Configuration
 */

export function validateSupabaseConfig() {

    const errors = [];

    const url = SUPABASE_CONFIG.url;

    const key = SUPABASE_CONFIG.publishableKey;


    // Validate Project URL

    try {

        const parsedUrl = new URL(url);

        if (
            parsedUrl.protocol !== 'https:' ||
            !parsedUrl.hostname.endsWith('.supabase.co') ||
            parsedUrl.pathname !== '/' ||
            parsedUrl.search ||
            parsedUrl.hash ||
            parsedUrl.username ||
            parsedUrl.password
        ) {

            errors.push('INVALID_SUPABASE_URL');

        }

    } catch {

        errors.push('INVALID_SUPABASE_URL');

    }


    // Validate Publishable Key

    if (
        typeof key !== 'string' ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
    ) {

        errors.push('INVALID_PUBLISHABLE_KEY');

    }


    // Return validation result

    return {

        success: errors.length === 0,

        message: errors.length === 0
            ? 'SUPABASE_CONFIG_READY'
            : 'SUPABASE_CONFIG_INVALID',

        errors: errors

    };

}
