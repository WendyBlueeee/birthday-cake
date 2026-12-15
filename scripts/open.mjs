// 已安装依赖的源码目录使用 Vite。分享包只要有 Node 就能离线打开已构建的 dist。
import { existsSync, createReadStream, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, relative, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { photoHandler } from './photos.mjs';
import { spawn } from 'node:child_process';

const base = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(base, 'dist');
const host='127.0.0.1';
const open = !process.argv.includes('--no-open');
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || major === 22 && minor < 12) throw Error('需要 Node.js 22.12 或更新版本');
if (!existsSync(join(dist,'index.html'))) throw Error('没有找到 dist/index.html，请先执行 npm ci 和 npm run build');

if (existsSync(join(base,'node_modules','vite','package.json'))) {
    const { preview } = await import('vite');
    const server = await preview({root:base, preview:{ host, port:4180, open }});
    server.printUrls();
} else {
    // 仅读取构建目录枚举到的普通文件。拒绝软链接、目录索引和任意文件路径。
    const files = new Map();
    for(const entry of await readdir(dist,{withFileTypes:true, recursive:true})) {
        if(!entry.isFile())continue;
        const path=join(entry.parentPath,entry.name);
        files.set('/'+relative(dist,path).split(sep).join('/'),path);
    }
    const mime={
        '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
        '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2',
        '.wasm':'application/wasm','.txt':'text/plain; charset=utf-8','.mp3':'audio/mpeg'
    };
    const photos=photoHandler(base);
    const server=createServer((req,res)=>{
        if(photos(req,res))return;
        const key=req.url.split('?')[0];
        const path=files.get(key==='/'?'/index.html':key);
        if (!path || !['GET','HEAD'].includes(req.method)) {
            res.writeHead(404).end();
            return;
        }
        const headers={'Content-Type':mime[extname(path)]||'application/octet-stream',
            'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'};
        // Safari 等浏览器会先请求几个字节探测媒体，重播时也可能从头分段读取。
        let range;
        if(extname(path)==='.mp3'){
            const info=statSync(path,{throwIfNoEntry:false});
            if(!info?.isFile()){res.writeHead(404).end();return;}
            const size=info.size;
            headers['Accept-Ranges']='bytes';
            headers['Content-Length']=size;
            const bytes=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
            if(bytes && (bytes[1]||bytes[2])){
                const start=bytes[1]?Number(bytes[1]):Math.max(0,size-Number(bytes[2]));
                const end=bytes[1]&&bytes[2]?Math.min(size-1,Number(bytes[2])):size-1;
                if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+size}).end();return;}
                range={start,end};
                headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
                headers['Content-Length']=end-start+1;
            }
        }
        res.writeHead(range?206:200,headers);
        if(req.method==='HEAD')res.end();
        else createReadStream(path,range).on('error',()=>res.destroy()).pipe(res);
    });
    server.listen(0,host,()=>{
        const url='http://'+host+':'+server.address().port+'/';
        console.log('Local preview  '+url+'   Ctrl+C to stop');
        if(!open)return;
        const app=process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open';
        spawn(app,[url],{windowsHide:true,stdio:'ignore'}).on('error',()=>console.log(url)).unref();
    });
}
