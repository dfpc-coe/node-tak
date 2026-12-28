import fs from 'node:fs/promises';
import crypto from 'node:crypto';

export const PRIVATE_MODE = 0o600;

export async function restrictPrivateFile(file: string): Promise<boolean> {
    if (process.platform === 'win32') return false;

    const stat = await fs.stat(file);
    if ((stat.mode & 0o077) === 0) return false;

    await fs.chmod(file, PRIVATE_MODE);
    return true;
}

export async function writePrivateFile(
    file: string,
    data: string | Uint8Array,
    opts: { overwrite?: boolean } = {}
): Promise<void> {
    if (opts.overwrite === false) {
        await fs.writeFile(file, data, { mode: PRIVATE_MODE, flag: 'wx' });
        await restrictPrivateFile(file);
        return;
    }

    let target = file;
    try {
        target = await fs.realpath(file);
    } catch (err) {
        if (!(err instanceof Error && 'code' in err && err.code === 'ENOENT')) throw err;
    }

    const tmp = `${target}.${crypto.randomUUID()}.tmp`;

    try {
        await fs.writeFile(tmp, data, { mode: PRIVATE_MODE, flag: 'wx' });
        await restrictPrivateFile(tmp);
        await fs.rename(tmp, target);
    } catch (err) {
        await fs.rm(tmp, { force: true });
        throw err;
    }
}
