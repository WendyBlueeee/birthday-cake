import { createReadStream, lstatSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const endpoint = '/__birthday_photos/';
const types = new Map([
    ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'],
    ['.webp', 'image/webp'], ['.avif', 'image/avif']
]);

function directory(path) {
    return lstatSync(path, { throwIfNoEntry: false })?.isDirectory();
}

/** 只枚举照片文件夹内的普通图片。地址使用序号，文件名不出现在浏览器清单中。 */
function collect(root) {
    const collator = new Intl.Collator('zh-Hans', { numeric: true });
    const folders = [join(root,'photos')];
    if (directory(join(root,'public'))) folders.push(join(root,'public','photos'));
    for (const folder of folders) {
        if (!directory(folder)) continue;
        const entries = readdirSync(folder, { withFileTypes: true })
            .filter(f => f.isFile() && !f.name.startsWith('.') && types.has(extname(f.name).toLowerCase()))
            .sort((a,b) => collator.compare(a.name,b.name));
        if (entries.length) return entries.map(({name}) => ({
            path: join(folder,name), type: types.get(extname(name).toLowerCase())
        }));
    }
    return [];
}

/** 启动时读取清单。Vite 开发、预览及不装依赖的 Node 预览共用同一个接口。 */
export function photoHandler(root) {
    let list = [];
    try { list = collect(root); }
    catch (error) { console.warn('无法读取照片目录，使用双星轨。', error.code); }
    const manifest = JSON.stringify({ count:list.length });
    return (req,res) => {
        const path = req.url.split('?')[0];
        if (!path.startsWith(endpoint)) return false;
        const key = path.slice(endpoint.length);
        const file = /^\d+$/.test(key) ? list[Number(key)] : null;
        const head = req.method === 'HEAD';
        if ((!head && req.method !== 'GET') || (!file && key !== 'index.json')) {
            res.writeHead(404).end();
            return true;
        }
        res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Cache-Control','private, no-store');
        res.setHeader('Content-Type',file?.type || 'application/json; charset=utf-8');
        if (head || !file) res.end(head ? undefined : manifest);
        else {
            const stream = createReadStream(file.path);
            stream.on('error', () => {
                if (!res.headersSent) res.writeHead(404).end();
                else res.destroy();
            });
            res.on('close',()=>stream.destroy());
            stream.pipe(res);
        }
        return true;
    };
}

export function photoPlugin() {
    function configure(server) {
        const serve = photoHandler(server.config.root);
        server.middlewares.use((req,res,next) => {
            if (!serve(req,res)) next();
        });
    }
    return {
        name: 'local-birthday-photos',
        configureServer: configure,
        configurePreviewServer: configure
    };
}
