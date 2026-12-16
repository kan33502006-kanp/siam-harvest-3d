
/**
 * Siam Harvest 3D
 * Authentication Service
 * Version: 1.0.0
 */

import {
    getSupabaseClient
} from './supabase-client.js';


export class AuthService {

    /**
     * Register new player
     */

    async register({
        email,
        password,
        displayName
    }) {

        const client =
            await getSupabaseClient();

        return client.auth.signUp({

            email: email.trim().toLowerCase(),

            password,

            options: {

                data: {
                    display_name: displayName.trim()
                }

            }

        });

    }


    /**
     * Login existing player
     */

    async login({
        email,
        password
    }) {

        const client =
            await getSupabaseClient();

        return client.auth.signInWithPassword({

            email: email.trim().toLowerCase(),

            password

        });

    }


    /**
     * Get current authentication session
     */

    async getSession() {

        const client =
            await getSupabaseClient();

        return client.auth.getSession();

    }


    /**
     * Get authenticated user from server
     */

    async getUser() {

        const client =
            await getSupabaseClient();

        return client.auth.getUser();

    }


    /**
     * Check local authentication session
     */

    async isAuthenticated() {

        const { data, error } =
            await this.getSession();

        if (error) {
            throw error;
        }

        return Boolean(data?.session?.user);

    }


    /**
     * Listen for authentication changes
     */

    async onAuthStateChange(callback) {

        if (typeof callback !== 'function') {

            throw new Error(
                'INVALID_AUTH_CALLBACK'
            );

        }

        const client =
            await getSupabaseClient();

        const { data } =
            client.auth.onAuthStateChange(

                (event, session) => {

                    callback(event, session);

                }

            );

        return data.subscription;

    }


    /**
     * Logout current browser session
     */

    async logout() {

        const client =
            await getSupabaseClient();

        return client.auth.signOut({

            scope: 'local'

        });

    }

}


/**
 * Shared Authentication Service
 */

export const authService = new AuthService();
