
/**
 * Siam Harvest 3D
 * Login Service
 * Version: 1.0.0
 */

import {
    authService
} from './auth-service.js';


export class LoginService {

    constructor() {

        this.processing = false;

    }


    /**
     * Validate login data
     */

    validate(input = {}) {

        const email =
            String(input.email ?? '')
                .trim()
                .toLowerCase();

        const password =
            String(input.password ?? '');

        const errors = {};

        const emailPattern =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


        // Email validation

        if (!email) {

            errors.email =
                'กรุณาระบุอีเมล';

        } else if (!emailPattern.test(email)) {

            errors.email =
                'รูปแบบอีเมลไม่ถูกต้อง';

        }


        // Password validation

        if (!password) {

            errors.password =
                'กรุณาระบุรหัสผ่าน';

        }


        return {

            valid:
                Object.keys(errors).length === 0,

            errors,

            values: {
                email
            }

        };

    }


    /**
     * Login processing status
     */

    isProcessing() {

        return this.processing;

    }


    /**
     * Convert authentication errors
     */

    mapError(error) {

        const code =
            error?.code ?? '';

        const message =
            String(error?.message ?? '')
                .toLowerCase();


        if (
            code === 'invalid_credentials' ||
            code === 'user_not_found' ||
            message.includes('invalid login credentials')
        ) {

            return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';

        }


        if (code === 'email_not_confirmed') {

            return 'กรุณายืนยันอีเมลก่อนเข้าสู่ระบบ';

        }


        if (code === 'user_banned') {

            return 'บัญชีนี้ไม่สามารถเข้าสู่ระบบได้';

        }


        if (
            error?.status === 429 ||
            code === 'over_request_rate_limit'
        ) {

            return 'มีการเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่';

        }


        if (
            message.includes('failed to fetch') ||
            message.includes('network') ||
            message.includes('fetch failed')
        ) {

            return 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบอินเทอร์เน็ต';

        }


        return 'ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่';

    }


    /**
     * Login existing player
     */

    async login(input = {}) {

        if (this.processing) {

            return {

                success: false,

                code: 'LOGIN_IN_PROGRESS',

                message:
                    'ระบบกำลังดำเนินการเข้าสู่ระบบ'

            };

        }


        const validation =
            this.validate(input);


        if (!validation.valid) {

            return {

                success: false,

                code: 'VALIDATION_ERROR',

                message:
                    'กรุณาตรวจสอบข้อมูลเข้าสู่ระบบ',

                errors:
                    validation.errors

            };

        }


        this.processing = true;


        try {

            const authenticated =
                await authService.isAuthenticated();


            if (authenticated) {

                return {

                    success: false,

                    code: 'ALREADY_AUTHENTICATED',

                    message:
                        'คุณเข้าสู่ระบบอยู่แล้ว กรุณาออกจากระบบก่อนเปลี่ยนบัญชี'

                };

            }


            const { data, error } =
                await authService.login({

                    email:
                        validation.values.email,

                    password:
                        String(input.password ?? '')

                });


            if (error) {

                return {

                    success: false,

                    code:
                        error.code ?? 'LOGIN_FAILED',

                    message:
                        this.mapError(error)

                };

            }


            if (
                !data?.user?.id ||
                !data?.session
            ) {

                return {

                    success: false,

                    code: 'LOGIN_SESSION_MISSING',

                    message:
                        'ไม่สามารถยืนยันสถานะการเข้าสู่ระบบได้'

                };

            }


            return {

                success: true,

                code: 'LOGIN_SUCCESS',

                message:
                    'เข้าสู่ระบบสำเร็จ',

                userId:
                    data.user.id,

                email:
                    data.user.email ??
                    validation.values.email,

                sessionExists: true

            };


        } catch (error) {

            return {

                success: false,

                code: 'LOGIN_EXCEPTION',

                message:
                    this.mapError(error)

            };


        } finally {

            this.processing = false;

        }

    }

}


export const loginService =
    new LoginService();
