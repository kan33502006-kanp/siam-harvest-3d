
/**
 * Siam Harvest 3D
 * Inventory Service
 * Version: 1.0.0
 *
 * Read-only inventory management.
 * Central Game State is the data source.
 * Supabase remains authoritative.
 */

import { gameState }
    from '../core/game-state.js';


export const STORAGE_TYPES = Object.freeze({

    BARN: 'barn',
    SILO: 'silo'

});


export const INVENTORY_SORT_TYPES = Object.freeze([

    'name_asc',
    'name_desc',
    'quantity_asc',
    'quantity_desc',
    'price_asc',
    'price_desc',
    'value_asc',
    'value_desc'

]);


export class InventoryService {

    constructor({ state = gameState } = {}) {

        this.state = state;

    }


    failure(code, message) {

        return {
            success: false,
            code,
            message
        };

    }


    isStorageType(type) {

        return Object.values(
            STORAGE_TYPES
        ).includes(type);

    }


    isValidQuantity(quantity) {

        return (
            Number.isSafeInteger(quantity) &&
            quantity > 0
        );

    }


    isNonNegativeInteger(value) {

        return (
            Number.isSafeInteger(value) &&
            value >= 0
        );

    }


    deepFreeze(value) {

        if (
            value !== null &&
            typeof value === 'object'
        ) {

            for (const child of Object.values(value)) {

                this.deepFreeze(child);

            }

            Object.freeze(value);

        }

        return value;

    }


    normalizeItem(raw) {

        const validText = value =>
            typeof value === 'string' &&
            value.trim().length > 0;

        if (
            !raw ||
            !validText(raw.item_id) ||
            !validText(raw.item_code) ||
            !validText(raw.name_th) ||
            !validText(raw.name_en) ||
            !validText(raw.category) ||
            !this.isStorageType(raw.storage_type) ||
            !this.isNonNegativeInteger(raw.quantity) ||
            !this.isNonNegativeInteger(
                raw.base_sell_price
            ) ||
            typeof raw.is_active !== 'boolean'
        ) {

            return this.failure(

                'INVALID_INVENTORY_ITEM',

                'ข้อมูลสินค้าไม่ถูกต้อง'

            );

        }

        const totalValue =
            raw.quantity * raw.base_sell_price;

        if (!Number.isSafeInteger(totalValue)) {

            return this.failure(

                'ITEM_VALUE_OVERFLOW',

                'มูลค่าสินค้าเกินขอบเขตที่รองรับ'

            );

        }

        return {

            success: true,

            item: Object.freeze({

                id: raw.item_id,
                code: raw.item_code,

                nameTH: raw.name_th,
                nameEN: raw.name_en,

                category: raw.category,

                storageType: raw.storage_type,

                quantity: raw.quantity,

                unitPrice: raw.base_sell_price,

                totalValue,

                iconUrl:
                    typeof raw.icon_url === 'string'
                        ? raw.icon_url
                        : null,

                isActive: raw.is_active

            })

        };

    }


    normalizeStorage(type, raw, actualUsed) {

        if (
            !this.isStorageType(type) ||
            !raw ||
            !Number.isSafeInteger(raw.capacity) ||
            raw.capacity <= 0 ||
            !this.isNonNegativeInteger(raw.used) ||
            !this.isNonNegativeInteger(raw.available) ||
            !this.isNonNegativeInteger(actualUsed) ||
            raw.used !== actualUsed ||
            raw.used > raw.capacity ||
            raw.available !==
                raw.capacity - raw.used
        ) {

            return this.failure(

                'INVALID_STORAGE_STATE',

                'ข้อมูลความจุคลังสินค้าไม่สอดคล้องกัน'

            );

        }

        const usagePercent =
            Math.round(
                raw.used / raw.capacity * 10000
            ) / 100;

        let status = 'available';

        if (raw.available === 0) {

            status = 'full';

        } else if (raw.used / raw.capacity >= 0.8) {

            status = 'near_full';

        }

        return {

            success: true,

            storage: Object.freeze({

                type,

                nameTH:
                    type === 'silo'
                        ? 'ยุ้งฉาง'
                        : 'โรงเก็บของ',

                capacity: raw.capacity,

                used: raw.used,

                available: raw.available,

                usagePercent,

                isFull: raw.available === 0,

                status

            })

        };

    }


    normalizeInventory(snapshot) {

        if (
            !snapshot ||
            typeof snapshot.userId !== 'string' ||
            !snapshot.userId ||
            !Array.isArray(snapshot.inventory) ||
            !snapshot.storage
        ) {

            return this.failure(

                'INVALID_INVENTORY_STATE',

                'ข้อมูลคลังสินค้าไม่ครบถ้วน'

            );

        }

        const items = [];

        const itemIds = new Set();
        const itemCodes = new Set();

        const used = {
            barn: 0,
            silo: 0
        };

        let totalValue = 0;

        for (const raw of snapshot.inventory) {

            const result = this.normalizeItem(raw);

            if (!result.success) {

                return result;

            }

            const item = result.item;

            if (
                itemIds.has(item.id) ||
                itemCodes.has(item.code)
            ) {

                return this.failure(

                    'DUPLICATE_INVENTORY_ITEM',

                    'พบข้อมูลสินค้าซ้ำกัน'

                );

            }

            itemIds.add(item.id);
            itemCodes.add(item.code);

            if (item.quantity === 0) {

                continue;

            }

            items.push(item);

            used[item.storageType] += item.quantity;

            totalValue += item.totalValue;

            if (
                !Number.isSafeInteger(totalValue) ||
                !Number.isSafeInteger(
                    used[item.storageType]
                )
            ) {

                return this.failure(

                    'INVENTORY_VALUE_OVERFLOW',

                    'ข้อมูลสินค้าเกินขอบเขตที่รองรับ'

                );

            }

        }

        const barn = this.normalizeStorage(

            'barn',
            snapshot.storage.barn,
            used.barn

        );

        if (!barn.success) {

            return barn;

        }

        const silo = this.normalizeStorage(

            'silo',
            snapshot.storage.silo,
            used.silo

        );

        if (!silo.success) {

            return silo;

        }

        const totalQuantity =
            used.barn + used.silo;

        const totalCapacity =
            barn.storage.capacity +
            silo.storage.capacity;

        if (
            !Number.isSafeInteger(totalQuantity) ||
            !Number.isSafeInteger(totalCapacity)
        ) {

            return this.failure(

                'INVENTORY_VALUE_OVERFLOW',

                'ข้อมูลคลังเกินขอบเขตที่รองรับ'

            );

        }

        const inventory = {

            userId: snapshot.userId,

            items,

            storage: {

                barn: barn.storage,
                silo: silo.storage

            },

            summary: {

                itemTypes: items.length,

                totalQuantity,

                totalCapacity,

                totalAvailable:
                    totalCapacity - totalQuantity,

                totalValue,

                barnItemTypes:
                    items.filter(
                        item => item.storageType === 'barn'
                    ).length,

                siloItemTypes:
                    items.filter(
                        item => item.storageType === 'silo'
                    ).length

            }

        };

        return {

            success: true,

            code: 'INVENTORY_NORMALIZED',

            inventory:
                this.deepFreeze(inventory)

        };

    }


    getInventory() {

        const snapshot =
            this.state.getSnapshot();

        if (!snapshot) {

            return this.failure(

                'INVENTORY_NOT_LOADED',

                'กรุณาโหลดข้อมูลคลังสินค้าก่อน'

            );

        }

        return this.normalizeInventory(snapshot);

    }


    async load({ force = false } = {}) {

        try {

            const result = await this.state.load({
                force
            });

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

                    'INVENTORY_REQUEST_CANCELLED',

                    'สถานะข้อมูลหรือบัญชีเปลี่ยนแปลง'

                );

            }

            const normalized =
                this.normalizeInventory(current);

            if (!normalized.success) {

                return normalized;

            }

            return {

                success: true,

                code: 'INVENTORY_LOADED',

                source: result.source,

                inventory: normalized.inventory

            };

        } catch {

            return this.failure(

                'INVENTORY_LOAD_FAILED',

                'ไม่สามารถโหลดข้อมูลคลังสินค้าได้'

            );

        }

    }


    async refresh() {

        return this.load({ force: true });

    }


    getSummary() {

        const result = this.getInventory();

        if (!result.success) {

            return result;

        }

        return {

            success: true,

            summary: result.inventory.summary

        };

    }


    getStorage(type) {

        if (!this.isStorageType(type)) {

            return this.failure(

                'INVALID_STORAGE_TYPE',

                'ประเภทคลังสินค้าไม่ถูกต้อง'

            );

        }

        const result = this.getInventory();

        if (!result.success) {

            return result;

        }

        return {

            success: true,

            storage: result.inventory.storage[type]

        };

    }


    getItem(identifier) {

        if (
            typeof identifier !== 'string' ||
            !identifier.trim()
        ) {

            return this.failure(

                'INVALID_ITEM_IDENTIFIER',

                'รหัสสินค้าไม่ถูกต้อง'

            );

        }

        const result = this.getInventory();

        if (!result.success) {

            return result;

        }

        const key = identifier.trim();

        const item = result.inventory.items.find(

            item =>
                item.id === key ||
                item.code === key

        );

        return {

            success: true,

            found: Boolean(item),

            item: item ?? null

        };

    }


    getQuantity(identifier) {

        const result = this.getItem(identifier);

        if (!result.success) {

            return result;

        }

        return {

            success: true,

            quantity: result.item?.quantity ?? 0

        };

    }


    hasQuantity(identifier, quantity) {

        if (!this.isValidQuantity(quantity)) {

            return this.failure(

                'INVALID_QUANTITY',

                'จำนวนสินค้าต้องเป็นจำนวนเต็มบวก'

            );

        }

        const result =
            this.getQuantity(identifier);

        if (!result.success) {

            return result;

        }

        return {

            success: true,

            sufficient:
                result.quantity >= quantity,

            requested: quantity,

            available: result.quantity,

            shortage:
                Math.max(
                    0,
                    quantity - result.quantity
                )

        };

    }


    canStore(type, quantity) {

        if (!this.isValidQuantity(quantity)) {

            return this.failure(

                'INVALID_QUANTITY',

                'จำนวนสินค้าต้องเป็นจำนวนเต็มบวก'

            );

        }

        const result = this.getStorage(type);

        if (!result.success) {

            return result;

        }

        const available =
            result.storage.available;

        return {

            success: true,

            canStore: available >= quantity,

            storageType: type,

            requested: quantity,

            available,

            shortage:
                Math.max(0, quantity - available)

        };

    }


    getCategories(type = 'all') {

        const result = this.listItems({
            storageType: type
        });

        if (!result.success) {

            return result;

        }

        const categories = [

            ...new Set(
                result.items.map(
                    item => item.category
                )
            )

        ].sort();

        return {

            success: true,

            categories: Object.freeze(categories)

        };

    }


    listItems({

        storageType = 'all',

        category = 'all',

        search = '',

        sort = 'name_asc',

        activeOnly = false

    } = {}) {

        if (
            storageType !== 'all' &&
            !this.isStorageType(storageType)
        ) {

            return this.failure(

                'INVALID_STORAGE_TYPE',

                'ประเภทคลังสินค้าไม่ถูกต้อง'

            );

        }

        if (
            !INVENTORY_SORT_TYPES.includes(sort) ||
            typeof search !== 'string' ||
            typeof category !== 'string' ||
            typeof activeOnly !== 'boolean'
        ) {

            return this.failure(

                'INVALID_INVENTORY_FILTER',

                'เงื่อนไขค้นหาสินค้าไม่ถูกต้อง'

            );

        }

        const result = this.getInventory();

        if (!result.success) {

            return result;

        }

        const keyword = search

            .trim()
            .normalize('NFC')
            .toLocaleLowerCase('th');

        const items = result.inventory.items.filter(

            item => {

                if (
                    storageType !== 'all' &&
                    item.storageType !== storageType
                ) {

                    return false;

                }

                if (
                    category !== 'all' &&
                    item.category !== category
                ) {

                    return false;

                }

                if (activeOnly && !item.isActive) {

                    return false;

                }

                if (!keyword) {

                    return true;

                }

                return [

                    item.nameTH,
                    item.nameEN,
                    item.code

                ].some(

                    text => text
                        .normalize('NFC')
                        .toLocaleLowerCase('th')
                        .includes(keyword)

                );

            }

        );

        const nameCompare = (a, b) =>

            a.nameTH.localeCompare(
                b.nameTH, 'th'
            ) ||

            a.code.localeCompare(b.code);

        const comparators = {

            name_asc:
                (a, b) => nameCompare(a, b),

            name_desc:
                (a, b) => nameCompare(b, a),

            quantity_asc:
                (a, b) =>
                    a.quantity - b.quantity,

            quantity_desc:
                (a, b) =>
                    b.quantity - a.quantity,

            price_asc:
                (a, b) =>
                    a.unitPrice - b.unitPrice,

            price_desc:
                (a, b) =>
                    b.unitPrice - a.unitPrice,

            value_asc:
                (a, b) =>
                    a.totalValue - b.totalValue,

            value_desc:
                (a, b) =>
                    b.totalValue - a.totalValue

        };

        items.sort(

            (a, b) =>

                comparators[sort](a, b) ||

                nameCompare(a, b)

        );

        return {

            success: true,

            items: Object.freeze(items),

            count: items.length

        };

    }


    estimateSaleValue(identifier, quantity) {

        const check = this.hasQuantity(

            identifier,

            quantity

        );

        if (!check.success) {

            return check;

        }

        if (!check.sufficient) {

            return this.failure(

                'INSUFFICIENT_QUANTITY',

                'จำนวนสินค้าไม่เพียงพอ'

            );

        }

        const result = this.getItem(identifier);

        if (!result.success) {

            return result;

        }

        const item = result.item;

        if (
            !item ||
            !item.isActive ||
            item.unitPrice <= 0
        ) {

            return this.failure(

                'ITEM_NOT_SELLABLE',

                'สินค้านี้ไม่สามารถขายได้'

            );

        }

        return {

            success: true,

            itemId: item.id,

            itemCode: item.code,

            quantity,

            unitPrice: item.unitPrice,

            estimatedValue:
                quantity * item.unitPrice,

            estimateOnly: true

        };

    }

}


export const inventoryService =
    new InventoryService();
