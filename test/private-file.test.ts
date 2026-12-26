import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { writePrivateFile, restrictPrivateFile } from '../lib/utils/private-file.js';

const skip = process.platform === 'win32';

test('writePrivateFile - new file is owner only', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));
    const file = path.join(dir, 'tak.json');
    const umask = process.umask(0o022);

    try {
        await writePrivateFile(file, '{}');
        assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
        assert.equal(String(await fs.readFile(file)), '{}');
    } finally {
        process.umask(umask);
        await fs.rm(dir, { recursive: true });
    }
});

test('writePrivateFile - existing open file is tightened', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));
    const file = path.join(dir, 'tak.json');

    try {
        await fs.writeFile(file, 'old');
        await fs.chmod(file, 0o644);

        await writePrivateFile(file, 'new');
        assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
        assert.equal(String(await fs.readFile(file)), 'new');
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('restrictPrivateFile - reports whether it changed the mode', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));
    const file = path.join(dir, 'tak.json');

    try {
        await fs.writeFile(file, '{}');
        await fs.chmod(file, 0o664);

        assert.equal(await restrictPrivateFile(file), true);
        assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
        assert.equal(await restrictPrivateFile(file), false);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});
