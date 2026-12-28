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

test('writePrivateFile - overwrite false refuses an existing file or symlink', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));

    try {
        await fs.writeFile(path.join(dir, 'exists'), 'old');
        await fs.symlink(path.join(dir, 'elsewhere'), path.join(dir, 'link'));

        await assert.rejects(writePrivateFile(path.join(dir, 'exists'), 'new', { overwrite: false }), { code: 'EEXIST' });
        await assert.rejects(writePrivateFile(path.join(dir, 'link'), 'new', { overwrite: false }), { code: 'EEXIST' });

        assert.equal(String(await fs.readFile(path.join(dir, 'exists'))), 'old');
        assert.deepEqual((await fs.readdir(dir)).sort(), ['exists', 'link']);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('writePrivateFile - overwrite never writes into the old open file', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));
    const file = path.join(dir, 'tak.key');

    try {
        await fs.writeFile(file, 'old');
        await fs.chmod(file, 0o644);
        const held = await fs.open(file, 'r');

        try {
            await writePrivateFile(file, 'secret');
            assert.equal(String(await held.readFile()), 'old');
        } finally {
            await held.close();
        }

        assert.equal(String(await fs.readFile(file)), 'secret');
        assert.equal((await fs.stat(file)).mode & 0o777, 0o600);
        assert.deepEqual(await fs.readdir(dir), ['tak.key']);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});

test('writePrivateFile - a symlinked file stays a symlink', { skip }, async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'node-tak-'));

    try {
        await fs.writeFile(path.join(dir, 'real'), 'old');
        await fs.symlink(path.join(dir, 'real'), path.join(dir, 'link'));

        await writePrivateFile(path.join(dir, 'link'), 'new');

        assert.equal((await fs.lstat(path.join(dir, 'link'))).isSymbolicLink(), true);
        assert.equal(String(await fs.readFile(path.join(dir, 'real'))), 'new');
        assert.equal((await fs.stat(path.join(dir, 'real'))).mode & 0o777, 0o600);
    } finally {
        await fs.rm(dir, { recursive: true });
    }
});
