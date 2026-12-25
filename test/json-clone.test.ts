import test from 'node:test';
import assert from 'node:assert/strict';
import { jsonClone } from '../lib/utils/json-clone.js';

function reference(value: unknown): unknown {
    return JSON.parse(JSON.stringify(value));
}

test('jsonClone - matches a JSON round trip', () => {
    let seed = 3;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const pick = <T>(list: T[]): T => list[Math.floor(rnd() * list.length)];

    const leaves: unknown[] = [
        '', 'a', 'true', 0, -0, 1.5, NaN, Infinity, -Infinity, true, false, null, undefined,
        () => 1, Symbol('s'), new Date(0), new Object(4), new Object('s'), new Object(false),
        new Map([[1, 2]]), new Set([1]), /re/g, { toJSON: () => ({ nested: undefined, kept: 1 }) },
        { toJSON: () => undefined }, new Uint8Array([1, 2]), Object.create({ inherited: 1 }),
    ];
    const keys = ['_attributes', '_text', 'event', 'detail', 'a', 'link', '__proto__', '0', 'toJSON'];

    const gen = (depth: number): unknown => {
        const r = rnd();
        if (depth > 5 || r < 0.3) return pick(leaves);
        if (r < 0.45) return Array.from({ length: Math.floor(rnd() * 4) }, () => gen(depth + 1));

        const out: Record<string, unknown> = {};
        const count = Math.floor(rnd() * 6);
        for (let i = 0; i < count; i++) {
            const key = pick(keys);
            if (key === 'toJSON' && rnd() < 0.9) continue;
            Object.defineProperty(out, key, { value: gen(depth + 1), enumerable: true, writable: true, configurable: true });
        }
        return out;
    };

    for (let i = 0; i < 50_000; i++) {
        const value = { root: gen(0) };
        assert.deepStrictEqual(jsonClone(value), reference(value));
    }
});

test('jsonClone - result shares nothing with the input', () => {
    const input = { event: { detail: { '_flow-tags_': { _attributes: { a: '1' } }, link: [{ _attributes: { uid: 'x' } }] } } };
    const cloned = jsonClone(input);

    cloned.event.detail['_flow-tags_']._attributes.a = '2';
    cloned.event.detail.link[0]._attributes.uid = 'y';

    assert.equal(input.event.detail['_flow-tags_']._attributes.a, '1');
    assert.equal(input.event.detail.link[0]._attributes.uid, 'x');
});

test('jsonClone - BigInt throws as JSON.stringify does', () => {
    assert.throws(() => jsonClone({ a: 1n }), TypeError);
});
