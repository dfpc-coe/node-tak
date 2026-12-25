import test from 'node:test';
import assert from 'node:assert/strict';
import { CoTFramer } from '../lib/framer.js';

test('CoTFramer - single chunk', () => {
    const framer = new CoTFramer();
    assert.deepEqual(framer.push('<event a="1"></event><event/><event b="2"></event>'), [
        '<event a="1"></event>',
        '<event b="2"></event>',
    ]);
    assert.equal(framer.pending, 0);
});

test('CoTFramer - matches findCoT on every split point', () => {
    const stream = 'junk<events/><event a="1"><detail/></event>\n<event><x/></event>tail<event c';
    const expected = ['<event a="1"><detail/></event>', '<event><x/></event>'];

    for (let i = 0; i <= stream.length; i++) {
        for (let j = i; j <= stream.length; j++) {
            const framer = new CoTFramer();
            const events = [
                ...framer.push(stream.slice(0, i)),
                ...framer.push(stream.slice(i, j)),
                ...framer.push(stream.slice(j)),
            ];
            assert.deepEqual(events, expected, `split at ${i},${j}`);
        }
    }
});

test('CoTFramer - one character at a time', () => {
    const framer = new CoTFramer();
    const events: string[] = [];
    for (const char of 'x<event uid="a"></event><event uid="b"></event>') {
        events.push(...framer.push(char));
    }
    assert.deepEqual(events, ['<event uid="a"></event>', '<event uid="b"></event>']);
});

test('CoTFramer - data outside an event is not retained', () => {
    const framer = new CoTFramer(1024);
    for (let i = 0; i < 100; i++) {
        assert.deepEqual(framer.push('A'.repeat(4096)), []);
    }
    assert.ok(framer.pending <= 6);
    assert.deepEqual(framer.push('<event></event>'), ['<event></event>']);
});

test('CoTFramer - unclosed event over the limit throws', () => {
    const framer = new CoTFramer(1024);
    assert.deepEqual(framer.push('<event uid="'), []);
    assert.deepEqual(framer.push('A'.repeat(1000)), []);
    assert.throws(() => framer.push('A'.repeat(100)), /exceeded 1024 characters/);
    assert.equal(framer.pending, 0);
});

test('CoTFramer - unclosed event over the limit in one chunk throws', () => {
    const framer = new CoTFramer(1024);
    assert.throws(() => framer.push(`<event uid="${'A'.repeat(2000)}`), /exceeded 1024 characters/);
});

test('CoTFramer - large event under the limit is returned', () => {
    const framer = new CoTFramer(1024 * 1024);
    const body = 'A'.repeat(500_000);
    assert.deepEqual(framer.push(`<event><detail remarks="${body.slice(0, 250_000)}`), []);
    assert.deepEqual(framer.push(`${body.slice(250_000)}"/></event>`), [`<event><detail remarks="${body}"/></event>`]);
});
