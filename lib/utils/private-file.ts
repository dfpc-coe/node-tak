import fs from 'node:fs/promises';

export const PRIVATE_MODE = 0o600;

export async function restrictPrivateFile(file: string): Promise<boolean> {
    if (process.platform === 'win32') return false;

    const stat = await fs.stat(file);
    if ((stat.mode & 0o077) === 0) return false;

    await fs.chmod(file, PRIVATE_MODE);
    return true;
}

export async function writePrivateFile(file: string, data: string): Promise<void> {
    await fs.writeFile(file, data, { mode: PRIVATE_MODE });
    await restrictPrivateFile(file);
}
