
/**
 * Siam Harvest 3D
 * Wallet & Economy Service
 * Version: 1.0.0
 *
 * Read-only wallet management.
 * Central Game State is the primary data source.
 * Supabase is authoritative for all transactions.
 */

import { gameState }
    from '../core/game-state.js';

import { authService }
    from './auth-service.js';

import { getSupabaseClient }
    from './supabase-client.js';

import { inventoryService }
    from './inventory-service.js';


export const CURRENCIES = Object.freeze({

    COINS: 'coins',
    GEMS: 'gems'

});


export class WalletService {

    constructor({

        state = gameState,
        auth = authService,
        inventory = inventoryService,
        clientProvider = getSupabaseClient

    } = {}) {

        this.state = state;
        this.auth = auth;
        this.inventory = inventory;
        this.clientProvider = clientProvider;

    }


    failure(code, message) {

        return {
            success: false,
            code,
            message
        };

    }


    isCurrency(currency) {

        return Object.values(
            CURRENCIES
        ).includes(currency);

    }


    isAmount(value, allowZero = false) {

        return (

            Number.isSafeInteger(value) &&

            (allowZero ? value >= 0 : value > 0)

        );

    }


    normalizeWallet(snapshot) {

        if (
            !snapshot ||
            typeof snapshot.userId !== 'string' ||
            !snapshot.userId ||
            !snapshot.wallet ||
            !this.isAmount(
                snapshot.wallet.coins, true
            ) ||
            !this.isAmount(
                snapshot.wallet.gems, true
            )
        ) {

            return this.failure(

                'INVALID_WALLET_STATE',

                'ข้อมูลกระเป๋าเงินไม่ถูกต้อง'

            );

        }

        return {

            success: true,

            code: 'WALLET_NORMALIZED',

            wallet: Object.freeze({

                userId: snapshot.userId,

                coins: snapshot.wallet.coins,

                gems: snapshot.wallet.gems

            })

        };

    }


    getWallet() {

        const snapshot =
            this.state.getSnapshot();

        if (!snapshot) {

            return this.failure(

                'WALLET_NOT_LOADED',

                'กรุณาโหลดข้อมูลกระเป๋าเงินก่อน'

            );

        }

        return this.normalizeWallet(snapshot);

    }


    async load({ force = false } = {}) {

        try {

            const result =
                await this.state.load({ force });

            if (!result.success) {

                return this.failure(
                    result.code,
                    result.message
                );

            }

            const current =
                this.state.getSnapshot();

            if (
                !current ||
                current !== result.snapshot
            ) {

                return this.failure(

                    'WALLET_REQUEST_CANCELLED',

                    'สถานะข้อมูลหรือบัญชีเปลี่ยนแปลง'

                );

            }

            const normalized =
                this.normalizeWallet(current);

            if (!normalized.success) {

                return normalized;

            }

            return {

                success: true,

                code: 'WALLET_LOADED',

                source: result.source,

                wallet: normalized.wallet

            };

        } catch {

            return this.failure(

                'WALLET_LOAD_FAILED',

                'ไม่สามารถโหลดข้อมูลกระเป๋าเงินได้'

            );

        }

    }


    async refresh() {

        return this.load({ force: true });

    }


    getBalance(currency = 'coins') {

        if (!this.isCurrency(currency)) {

            return this.failure(

                'INVALID_CURRENCY',

                'ประเภทสกุลเงินไม่ถูกต้อง'

            );

        }

        const result = this.getWallet();

        if (!result.success) {

            return result;

        }

        return {

            success: true,

            currency,

            balance: result.wallet[currency]

        };

    }


    canAfford(currency, amount) {

        if (!this.isAmount(amount, true)) {

            return this.failure(

                'INVALID_AMOUNT',

                'จำนวนเงินไม่ถูกต้อง'

            );

        }

        const result = this.getBalance(currency);

        if (!result.success) {

            return result;

        }

        const balance = result.balance;

        return {

            success: true,

            currency,

            balance,

            required: amount,

            affordable: balance >= amount,

            shortage: Math.max(
                0, amount - balance
            ),

            remaining:
                balance >= amount
                    ? balance - amount
                    : null

        };

    }


    estimateExpense({

        currency = 'coins',

        unitPrice,

        quantity = 1

    } = {}) {

        if (
            !this.isAmount(unitPrice, true) ||
            !this.isAmount(quantity)
        ) {

            return this.failure(

                'INVALID_EXPENSE',

                'ราคาหรือจำนวนสินค้าไม่ถูกต้อง'

            );

        }

        const totalCost = unitPrice * quantity;

        if (!Number.isSafeInteger(totalCost)) {

            return this.failure(

                'AMOUNT_OVERFLOW',

                'จำนวนเงินเกินขอบเขตที่รองรับ'

            );

        }

        const result = this.canAfford(

            currency,
            totalCost

        );

        if (!result.success) {

            return result;

        }

        return {

            ...result,

            unitPrice,

            quantity,

            totalCost,

            estimateOnly: true

        };

    }


    estimateIncome({

        currency = 'coins',

        unitPrice,

        quantity = 1

    } = {}) {

        if (
            !this.isAmount(unitPrice, true) ||
            !this.isAmount(quantity)
        ) {

            return this.failure(

                'INVALID_INCOME',

                'ราคาหรือจำนวนสินค้าไม่ถูกต้อง'

            );

        }

        const result = this.getBalance(currency);

        if (!result.success) {

            return result;

        }

        const totalIncome = unitPrice * quantity;

        const estimatedBalance =
            result.balance + totalIncome;

        if (
            !Number.isSafeInteger(totalIncome) ||
            !Number.isSafeInteger(estimatedBalance)
        ) {

            return this.failure(

                'AMOUNT_OVERFLOW',

                'จำนวนเงินเกินขอบเขตที่รองรับ'

            );

        }

        return {

            success: true,

            currency,

            unitPrice,

            quantity,

            balance: result.balance,

            totalIncome,

            estimatedBalance,

            estimateOnly: true

        };

    }


    estimateProfit({

        unitCost,

        unitRevenue,

        inputQuantity = 1,

        outputQuantity = 1

    } = {}) {

        if (
            !this.isAmount(unitCost, true) ||
            !this.isAmount(unitRevenue, true) ||
            !this.isAmount(inputQuantity) ||
            !this.isAmount(outputQuantity)
        ) {

            return this.failure(

                'INVALID_ECONOMY_INPUT',

                'ข้อมูลต้นทุนหรือรายรับไม่ถูกต้อง'

            );

        }

        const totalCost =
            unitCost * inputQuantity;

        const totalRevenue =
            unitRevenue * outputQuantity;

        const profit =
            totalRevenue - totalCost;

        if (
            !Number.isSafeInteger(totalCost) ||
            !Number.isSafeInteger(totalRevenue) ||
            !Number.isSafeInteger(profit)
        ) {

            return this.failure(

                'AMOUNT_OVERFLOW',

                'จำนวนเงินเกินขอบเขตที่รองรับ'

            );

        }

        const roiPercent = totalCost > 0

            ? Number(
                (profit / totalCost * 100).toFixed(2)
            )

            : null;

        const marginPercent = totalRevenue > 0

            ? Number(
                (profit / totalRevenue * 100).toFixed(2)
            )

            : null;

        return {

            success: true,

            totalCost,

            totalRevenue,

            profit,

            roiPercent,

            marginPercent,

            isProfitable: profit > 0,

            isBreakEven: profit === 0,

            estimateOnly: true

        };

    }


    getAssetSummary() {

        const walletResult = this.getWallet();

        if (!walletResult.success) {

            return walletResult;

        }

        const inventoryResult =
            this.inventory.getInventory();

        if (!inventoryResult.success) {

            return inventoryResult;

        }

        const wallet = walletResult.wallet;

        const inventory =
            inventoryResult.inventory;

        if (wallet.userId !== inventory.userId) {

            return this.failure(

                'ACCOUNT_MISMATCH',

                'ข้อมูลสินทรัพย์ไม่ตรงกับบัญชีปัจจุบัน'

            );

        }

        const inventoryValue =
            inventory.summary.totalValue;

        if (!this.isAmount(inventoryValue, true)) {

            return this.failure(

                'INVALID_ASSET_VALUE',

                'มูลค่าสินค้าไม่ถูกต้อง'

            );

        }

        const estimatedAssets =
            wallet.coins + inventoryValue;

        if (!Number.isSafeInteger(estimatedAssets)) {

            return this.failure(

                'AMOUNT_OVERFLOW',

                'มูลค่าสินทรัพย์เกินขอบเขตที่รองรับ'

            );

        }

        return {

            success: true,

            assets: Object.freeze({

                userId: wallet.userId,

                coins: wallet.coins,

                gems: wallet.gems,

                inventoryValue,

                estimatedAssets,

                estimateOnly: true

            })

        };

    }


    normalizeTransaction(raw, expectedUserId) {

        if (
            !raw ||
            raw.user_id !== expectedUserId ||
            typeof raw.id !== 'string' ||
            !raw.id ||
            !this.isCurrency(raw.currency) ||
            typeof raw.transaction_type !== 'string' ||
            !raw.transaction_type.trim() ||
            !Number.isSafeInteger(raw.amount) ||
            raw.amount === 0 ||
            !this.isAmount(raw.balance_before, true) ||
            !this.isAmount(raw.balance_after, true) ||
            raw.balance_before + raw.amount !==
                raw.balance_after ||
            typeof raw.created_at !== 'string' ||
            !Number.isFinite(Date.parse(raw.created_at))
        ) {

            return this.failure(

                'INVALID_TRANSACTION',

                'ข้อมูลธุรกรรมไม่ถูกต้อง'

            );

        }

        return {

            success: true,

            transaction: Object.freeze({

                id: raw.id,

                userId: raw.user_id,

                currency: raw.currency,

                type: raw.transaction_type,

                amount: raw.amount,

                balanceBefore: raw.balance_before,

                balanceAfter: raw.balance_after,

                direction:
                    raw.amount > 0
                        ? 'income'
                        : 'expense',

                description:
                    typeof raw.description === 'string'
                        ? raw.description
                        : null,

                referenceId:
                    raw.reference_id ?? null,

                createdAt: raw.created_at

            })

        };

    }


    summarizeTransactions(transactions) {

        if (!Array.isArray(transactions)) {

            return this.failure(

                'INVALID_TRANSACTION_LIST',

                'รายการธุรกรรมไม่ถูกต้อง'

            );

        }

        const totals = {

            coins: {
                income: 0,
                expense: 0,
                net: 0,
                count: 0
            },

            gems: {
                income: 0,
                expense: 0,
                net: 0,
                count: 0
            }

        };

        const ids = new Set();

        let userId = null;

        for (const tx of transactions) {

            if (
                !tx ||
                typeof tx.id !== 'string' ||
                !tx.id ||
                ids.has(tx.id) ||
                typeof tx.userId !== 'string' ||
                !tx.userId ||
                !this.isCurrency(tx.currency) ||
                !Number.isSafeInteger(tx.amount) ||
                tx.amount === 0
            ) {

                return this.failure(

                    'INVALID_TRANSACTION_LIST',

                    'พบรายการธุรกรรมผิดปกติหรือซ้ำกัน'

                );

            }

            if (userId && userId !== tx.userId) {

                return this.failure(

                    'ACCOUNT_MISMATCH',

                    'พบธุรกรรมจากบัญชีอื่น'

                );

            }

            userId = tx.userId;

            ids.add(tx.id);

            const total = totals[tx.currency];

            if (tx.amount > 0) {

                total.income += tx.amount;

            } else {

                total.expense += Math.abs(tx.amount);

            }

            total.net =
                total.income - total.expense;

            total.count += 1;

            if (
                !Number.isSafeInteger(total.income) ||
                !Number.isSafeInteger(total.expense) ||
                !Number.isSafeInteger(total.net)
            ) {

                return this.failure(

                    'AMOUNT_OVERFLOW',

                    'ยอดธุรกรรมเกินขอบเขตที่รองรับ'

                );

            }

        }

        Object.freeze(totals.coins);
        Object.freeze(totals.gems);

        return {

            success: true,

            summary: Object.freeze(totals),

            count: transactions.length

        };

    }


    async getTransactions({

        currency = 'all',

        limit = 50,

        offset = 0

    } = {}) {

        if (
            (currency !== 'all' &&
                !this.isCurrency(currency)) ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100 ||
            !Number.isSafeInteger(offset) ||
            offset < 0 ||
            offset > 100000
        ) {

            return this.failure(

                'INVALID_TRANSACTION_FILTER',

                'เงื่อนไขค้นหาธุรกรรมไม่ถูกต้อง'

            );

        }

        try {

            const initial =
                await this.auth.getUser();

            if (initial.error || !initial.data?.user?.id) {

                const missingSession =
                    initial.error?.name ===
                        'AuthSessionMissingError' ||
                    initial.error?.status === 401 ||
                    (!initial.error && !initial.data?.user);

                return this.failure(

                    missingSession
                        ? 'AUTH_REQUIRED'
                        : 'AUTH_VERIFICATION_FAILED',

                    'ไม่สามารถยืนยันบัญชีผู้เล่นได้'

                );

            }

            const userId = initial.data.user.id;

            const snapshot =
                this.state.getSnapshot();

            if (!snapshot || snapshot.userId !== userId) {

                return this.failure(

                    'WALLET_NOT_LOADED',

                    'กรุณาโหลดข้อมูลกระเป๋าเงินก่อน'

                );

            }

            const client =
                await this.clientProvider();

            let query = client

                .from('wallet_transactions')

                .select(

                    'id,user_id,currency,' +
                    'transaction_type,amount,' +
                    'balance_before,balance_after,' +
                    'description,reference_id,created_at',

                    { count: 'exact' }

                )

                .eq('user_id', userId)

                .order('created_at', {
                    ascending: false
                })

                .order('id', {
                    ascending: false
                });

            if (currency !== 'all') {

                query = query.eq(
                    'currency', currency
                );

            }

            const { data, error, count } =
                await query.range(

                    offset,
                    offset + limit - 1

                );

            const verified =
                await this.auth.getUser();

            const current =
                this.state.getSnapshot();

            if (
                verified.error ||
                verified.data?.user?.id !== userId ||
                !current ||
                current !== snapshot
            ) {

                return this.failure(

                    'WALLET_REQUEST_CANCELLED',

                    'สถานะข้อมูลหรือบัญชีเปลี่ยนแปลง'

                );

            }

            if (error) {

                return this.failure(

                    'TRANSACTION_LOAD_FAILED',

                    'ไม่สามารถโหลดประวัติธุรกรรมได้'

                );

            }

            if (
                !Array.isArray(data) ||
                !this.isAmount(count, true)
            ) {

                return this.failure(

                    'INVALID_TRANSACTION_RESPONSE',

                    'ข้อมูลธุรกรรมจากระบบไม่ถูกต้อง'

                );

            }

            const transactions = [];

            for (const raw of data) {

                const result =
                    this.normalizeTransaction(
                        raw, userId
                    );

                if (!result.success) {

                    return result;

                }

                if (
                    currency !== 'all' &&
                    result.transaction.currency !== currency
                ) {

                    return this.failure(

                        'INVALID_TRANSACTION_RESPONSE',

                        'สกุลเงินของธุรกรรมไม่ถูกต้อง'

                    );

                }

                transactions.push(
                    result.transaction
                );

            }

            const summary =
                this.summarizeTransactions(
                    transactions
                );

            if (!summary.success) {

                return summary;

            }

            return {

                success: true,

                code: 'TRANSACTIONS_LOADED',

                userId,

                transactions:
                    Object.freeze(transactions),

                pageSummary: summary.summary,

                pagination: Object.freeze({

                    limit,

                    offset,

                    total: count,

                    returned: transactions.length,

                    hasMore:
                        offset + transactions.length < count

                })

            };

        } catch {

            return this.failure(

                'TRANSACTION_LOAD_FAILED',

                'ไม่สามารถโหลดประวัติธุรกรรมได้'

            );

        }

    }

}


export const walletService =
    new WalletService();
