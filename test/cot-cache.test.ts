import { CoTCache } from '../index.js';
import test from 'node:test';
import assert from 'node:assert/strict';

function event(uid: string): string {
    return `<event version="2.0" uid="${uid}" type="a-f-G" how="m-g" time="2026-12-09T00:00:00Z" start="2026-12-09T00:00:00Z" stale="2026-12-09T00:01:00Z"><point lat="39.1" lon="-108.5" hae="0" ce="9999999" le="9999999"/><detail><contact callsign="${uid}"/></detail></event>`;
}

test('CoTCache - identical XML is parsed once', () => {
    const cache = new CoTCache();

    const first = cache.parse(event('a'));
    const second = cache.parse(event('a'));
    const other = cache.parse(event('b'));

    assert.equal(first, second);
    assert.notEqual(first, other);
    assert.equal(first.uid(), 'a');
    assert.equal(cache.hits, 1);
    assert.equal(cache.misses, 2);
    assert.equal(cache.size, 2);
});

test('CoTCache - entries expire after ttl', (t) => {
    t.mock.timers.enable({ apis: ['Date'] });

    const cache = new CoTCache({ ttl: 1000 });

    const first = cache.parse(event('a'));
    t.mock.timers.tick(1001);
    const second = cache.parse(event('a'));

    assert.notEqual(first, second);
    assert.equal(cache.hits, 0);
    assert.equal(cache.misses, 2);
    assert.equal(cache.size, 1);
});

test('CoTCache - oldest entries are evicted past max', () => {
    const cache = new CoTCache({ max: 2 });

    const first = cache.parse(event('a'));
    cache.parse(event('b'));
    cache.parse(event('c'));

    assert.equal(cache.size, 2);
    assert.notEqual(cache.parse(event('a')), first);
});

test('CoTCache - clear', () => {
    const cache = new CoTCache();

    cache.parse(event('a'));
    cache.clear();

    assert.equal(cache.size, 0);
});

function padded(uid: string, chars: number): string {
    const xml = event(uid);
    return xml.replace('</detail>', `<remarks>${'A'.repeat(chars - xml.length - 19)}</remarks></detail>`);
}

test('CoTCache - oldest entries are evicted past maxChars', () => {
    const cache = new CoTCache({ maxChars: 2500 });

    const first = cache.parse(padded('a', 1000));
    cache.parse(padded('b', 1000));
    assert.equal(cache.size, 2);
    assert.equal(cache.chars, 2000);

    cache.parse(padded('c', 1000));

    assert.equal(cache.size, 2);
    assert.equal(cache.chars, 2000);
    assert.notEqual(cache.parse(padded('a', 1000)), first);
});

test('CoTCache - an event longer than maxChars is parsed but not cached', () => {
    const cache = new CoTCache({ maxChars: 2500 });

    cache.parse(padded('a', 1000));
    const large = cache.parse(padded('b', 3000));

    assert.equal(large.uid(), 'b');
    assert.equal(cache.size, 1);
    assert.equal(cache.chars, 1000);
    assert.notEqual(cache.parse(padded('b', 3000)), large);
    assert.equal(cache.misses, 3);
});

test('CoTCache - a reparsed expired entry is not counted twice', (t) => {
    t.mock.timers.enable({ apis: ['Date'] });

    const cache = new CoTCache({ ttl: 1000 });

    cache.parse(padded('a', 1000));
    t.mock.timers.tick(1001);
    cache.parse(padded('a', 1000));

    assert.equal(cache.size, 1);
    assert.equal(cache.chars, 1000);
});

test('CoTCache - expired entries are removed without another parse', (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });

    const cache = new CoTCache({ ttl: 1000 });

    cache.parse(padded('a', 1000));
    t.mock.timers.tick(600);
    cache.parse(padded('b', 1000));

    t.mock.timers.tick(400);
    assert.equal(cache.size, 1);
    assert.equal(cache.chars, 1000);

    t.mock.timers.tick(1000);
    assert.equal(cache.size, 0);
    assert.equal(cache.chars, 0);
});

test('CoTCache - clear resets retained characters', () => {
    const cache = new CoTCache();

    cache.parse(padded('a', 1000));
    cache.clear();

    assert.equal(cache.size, 0);
    assert.equal(cache.chars, 0);
});
