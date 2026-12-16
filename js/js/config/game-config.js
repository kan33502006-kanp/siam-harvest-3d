
/**
 * Siam Harvest 3D
 * Frontend Configuration
 */

export const GAME_CONFIG = Object.freeze({

    name: 'Siam Harvest 3D',

    nameTH: 'วิถีเกษตรไทย',

    version: '1.0.0-dev',

    language: 'th',

    environment: 'development',

    backendProvider: 'supabase',

    multiplayerMode: 'asynchronous',

    authentication: Object.freeze({
        enabled: false,
        minPasswordLength: 8,
        maxDisplayNameLength: 50
    }),

    ui: Object.freeze({
        defaultScreen: 'login',
        notificationDuration: 4000
    })

});
