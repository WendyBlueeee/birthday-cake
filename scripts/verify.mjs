import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const list = JSON.parse(await readFile(new URL('assets.json', import.meta.url), 'utf8'));
const root = resolve(process.argv[2] || 'public');
for (const {file, size, sha256} of list) {
    const data = await readFile(resolve(root, file));
    const hash = alg => createHash(alg).update(data).digest('hex');
    if (data.length !== size || hash('sha256') !== sha256) throw Error('文件大小或 SHA-256 不符 ' + file);
    if (file.endsWith('.task') && hash('md5') !== '15318430ea3851670fe9914116a9cfad') {
        throw Error('模型与 Google Storage 发布的 MD5 不符');
    }
    if (file.endsWith('.wasm') && !WebAssembly.validate(data)) throw Error('无效的 WASM ' + file);
    console.log('✓', file, data.length, hash('sha256'));
}
