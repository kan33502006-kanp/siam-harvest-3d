
/**
 * Siam Harvest 3D
 * Register Service
 * Version: 1.0.0
 */

import {
    GAME_CONFIG
} from '../config/game-config.js';

import {
    authService
} from './auth-service.js';


export class RegisterService {

    constructor() {

        this.processing = false;

    }


    /**
     * Validate registration data
     */

    validate(input = {}) {

        const displayName =
            String(input.displayName ?? '').trim();

        const email =
            String(input.email ?? '')
                .trim()
                .toLowerCase();

        const password =
            String(input.password ?? '');

        const confirmPassword =
            String(input.confirmPassword ?? '');

        const minPasswordLength =
            GAME_CONFIG.authentication.minPasswordLength;

        const maxDisplayNameLength =
            GAME_CONFIG.authentication.maxDisplayNameLength;

        const errors = {};


        // Display name

        if (!displayName) {

            errors.displayName =
                'กรุณาระบุชื่อผู้เล่น';

        } else if (
            displayName.length > maxDisplayNameLength
        ) {

            errors.displayName =
                `ชื่อผู้เล่นต้องไม่เกิน ${maxDisplayNameLength} ตัวอักษร`;

        }


        // Email

        const emailPattern =
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!email) {

            errors.email =
                'กรุณาระบุอีเมล';

        } else if (!emailPattern.test(email)) {

            errors.email =
                'รูปแบบอีเมลไม่ถูกต้อง';

        }


        // Password

        if (!password) {

            errors.password =
                'กรุณาระบุรหัสผ่าน';

        } else if (
            password.length < minPasswordLength
        ) {

            errors.password =
                `รหัสผ่านต้องมีอย่างน้อย ${minPasswordLength} ตัวอักษร`;

        }


        // Confirm password

        if (!confirmPassword) {

            errors.confirmPassword =
                'กรุณายืนยันรหัสผ่าน';

        } else if (
            password !== confirmPassword
        ) {

            errors.confirmPassword =
                'รหัสผ่านทั้งสองช่องไม่ตรงกัน';

        }


        return {

            valid:
                Object.keys(errors).length === 0,

            errors,

            values: {
                displayName,
                email
            }

        };

    }


    /**
     * Registration processing status
     */

    isProcessing() {

        return this.processing;

    }


    /**
     * Convert authentication errors
     */

    mapError(error) {

        const code = error?.code ?? '';

        const message =
            String(error?.message ?? '')
                .toLowerCase();


        if (
            code === 'user_already_exists' ||
            code === 'email_exists' ||
            message.includes('already registered')
        ) {

            return 'อีเมลนี้ถูกลงทะเบียนแล้ว';

        }


        if (
            code === 'weak_password' ||
            message.includes('password should be')
        ) {

            return 'รหัสผ่านไม่ตรงตามเงื่อนไขความปลอดภัย';

        }


        if (
            code === 'email_address_invalid' ||
            code === 'validation_failed'
        ) {

            return 'ข้อมูลสมัครสมาชิกไม่ถูกต้อง';

        }


        if (
            error?.status === 429 ||
            code === 'over_email_send_rate_limit' ||
            code === 'over_request_rate_limit'
        ) {

            return 'มีการส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่';

        }


        if (code === 'signup_disabled') {

            return 'ระบบปิดรับสมัครสมาชิกชั่วคราว';

        }


        if (
            message.includes('failed to fetch') ||
            message.includes('network')
        ) {

            return 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาตรวจสอบอินเทอร์เน็ต';

        }


        return 'ไม่สามารถสมัครสมาชิกได้ กรุณาลองใหม่';

    }


    /**
     * Register new player
     */

    async register(input = {}) {

        if (this.processing) {

            return {

                success: false,

                code: 'REGISTER_IN_PROGRESS',

                message:
                    'ระบบกำลังดำเนินการสมัครสมาชิก'

            };

        }


        const validation =
            this.validate(input);


        if (!validation.valid) {

            return {

                success: false,

                code: 'VALIDATION_ERROR',

                message:
                    'กรุณาตรวจสอบข้อมูลสมัครสมาชิก',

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
                        'กรุณาออกจากระบบก่อนสมัครบัญชีใหม่'

                };

            }


            const { data, error } =
                await authService.register({

                    displayName:
                        validation.values.displayName,

                    email:
                        validation.values.email,

                    password:
                        String(input.password ?? '')

                });


            if (error) {

                return {

                    success: false,

                    code:
                        error.code ?? 'REGISTER_FAILED',

                    message:
                        this.mapError(error)

                };

            }


            if (!data?.user) {

                return {

                    success: false,

                    code: 'REGISTER_USER_MISSING',

                    message:
                        'ไม่สามารถยืนยันผลการสมัครสมาชิกได้'

                };

            }


            const sessionExists =
                Boolean(data.session);


            return {

                success: true,

                code: sessionExists
                    ? 'REGISTER_SUCCESS'
                    : 'EMAIL_CONFIRMATION_REQUIRED',

                message: sessionExists
                    ? 'สมัครสมาชิกสำเร็จ'
                    : 'กรุณาตรวจสอบอีเมลเพื่อดำเนินการต่อ',

                userId:
                    sessionExists
                        ? data.user.id
                        : null,

                sessionExists,

                requiresEmailConfirmation:
                    !sessionExists

            };


        } catch (error) {

            return {

                success: false,

                code: 'REGISTER_EXCEPTION',

                message:
                    this.mapError(error)

            };


        } finally {

            this.processing = false;

        }

    }

}


export const registerService =
    new RegisterService();
