import TAK from '../index.js';
import test from 'node:test';
import assert from 'node:assert/strict';

test('findCoT - Unfinished', () => {
    const res = TAK.findCoT('<event ><detail>');
    assert.equal(res, null);
});

test('findCoT - Basic', () => {
    const res = TAK.findCoT('<event></event>');
    assert.deepEqual(res, {
        event: '<event></event>',
        remainder: '',
    });
});

test('findCoT - New Lines', () => {
    const res = TAK.findCoT(`
<event>
    <detail remarks="
I am a multiline
remarks field
    "/>
</event>`);
    assert.deepEqual(res, {
        event: '<event>\n    <detail remarks="\nI am a multiline\nremarks field\n    "/>\n</event>',
        remainder: '',
    });
});

test('findCoT - New Lines - Non-Greedy', () => {
    const res = TAK.findCoT(`
<event>
    <detail remarks="
I am a multiline
remarks field
    "/>
</event><event>
    <detail remarks="
I am a multiline
remarks field
    "/>
</event>`);
    assert.deepEqual(res, {
        event: '<event>\n    <detail remarks="\nI am a multiline\nremarks field\n    "/>\n</event>',
        remainder: '<event>\n    <detail remarks="\nI am a multiline\nremarks field\n    "/>\n</event>',
    });
});

test('findCoT - bad preceding data', () => {
    const res = TAK.findCoT(`
<fake/>
<event><detail remarks="I am remarks"/>
</event>
`);
    assert.deepEqual(res, {
        event: '<event><detail remarks="I am remarks"/>\n</event>',
        remainder: '\n',
    });
});

test('findCoT - bad post data', () => {
    const res = TAK.findCoT(`
<event><detail remarks="I am remarks"/>
</event>
<fake/>
`);
    assert.deepEqual(res, {
        event: '<event><detail remarks="I am remarks"/>\n</event>',
        remainder: '\n<fake/>\n',
    });
});

test('findCoT - mixed', () => {
    const res = TAK.findCoT(`
<event><detail remarks="I am remarks"/>
</event>
<fake/>
<event><detail remarks="I am remarks"/></event>`);
    assert.deepEqual(res, {
        event: '<event><detail remarks="I am remarks"/>\n</event>',
        remainder: '\n<fake/>\n<event><detail remarks="I am remarks"/></event>',
    });
});

test('nextCoT - walks a buffer by offset', () => {
    const buff = 'junk<events></events><event uid="a"></event>\n<event></event><event uid="c">';

    const first = TAK.nextCoT(buff);
    assert.deepEqual(first, { event: '<event uid="a"></event>', end: 44 });

    const second = TAK.nextCoT(buff, first.end);
    assert.deepEqual(second, { event: '<event></event>', end: 60 });

    assert.equal(TAK.nextCoT(buff, second.end), null);
    assert.equal(buff.slice(second.end), '<event uid="c">');
});
