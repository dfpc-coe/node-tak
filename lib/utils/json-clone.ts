function omitted(value: unknown): boolean {
    return value === undefined || typeof value === 'function' || typeof value === 'symbol';
}

const WRAPPERS = new Set(['[object Number]', '[object String]', '[object Boolean]']);

function unwrap(value: object, key: string): unknown {
    const toJSON: unknown = Reflect.get(value, 'toJSON');
    if (typeof toJSON === 'function') {
        const converted: unknown = Reflect.apply(toJSON, value, [key]);
        return converted;
    }

    if (WRAPPERS.has(Object.prototype.toString.call(value))) return value.valueOf();

    return value;
}

function clone(input: unknown, key: string): unknown {
    if (typeof input === 'bigint') throw new TypeError('Do not know how to serialize a BigInt');

    const value = typeof input === 'object' && input !== null ? unwrap(input, key) : input;

    if (typeof value === 'number') {
        if (!Number.isFinite(value)) return null;
        return value === 0 ? 0 : value;
    }
    if (typeof value === 'bigint') throw new TypeError('Do not know how to serialize a BigInt');
    if (typeof value !== 'object' || value === null) return value;

    if (Array.isArray(value)) {
        const out: unknown[] = Array.from({ length: value.length });
        for (let i = 0; i < value.length; i++) {
            const item = clone(value[i], String(i));
            out[i] = omitted(item) ? null : item;
        }
        return out;
    }

    const out: Record<string, unknown> = {};
    for (const name of Object.keys(value)) {
        const item = clone(Reflect.get(value, name), name);
        if (omitted(item)) continue;

        if (name === '__proto__') {
            Object.defineProperty(out, name, { value: item, enumerable: true, writable: true, configurable: true });
        } else {
            out[name] = item;
        }
    }
    return out;
}

/**
 * Deep copy with the result of `JSON.parse(JSON.stringify(value))`
 */
export function jsonClone<T>(value: T): T {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return clone(value, '') as T;
}
