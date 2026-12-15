// 手机临时预览。只提供这版页面指定的成品资源，不提供个人相册、源码或电脑目录。
import { networkInterfaces } from 'node:os';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { crc32, deflateSync } from 'node:zlib';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const isPrivate=ip=>/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
const interfaces=Object.entries(networkInterfaces()).flatMap(([name,items])=>
    items.filter(i=>i.family==='IPv4'&&!i.internal&&isPrivate(i.address))
        .map(i=>({ip:i.address,priority:/wlan|wi-?fi|无线/i.test(name)?0:/以太网|ethernet/i.test(name)?1:2})));
const host=interfaces.sort((a,b)=>a.priority-b.priority)[0]?.ip;
if(!host){
    console.error('没有找到局域网地址。请把电脑和手机连接到同一 Wi-Fi 后重试。');
    process.exit(1);
}

// 使用本机 npm 随附的二维码编码器，离线生成带白色静区的 PNG。
function qrPng(text){
    const require=createRequire(import.meta.url);
    const QR=require(join(dirname(process.execPath),'node_modules/npm/node_modules/qrcode-terminal/vendor/QRCode'));
    const qr=new QR(-1,0); // 纠错等级 M
    qr.addData(text);
    qr.make();
    const scale=7, size=(qr.getModuleCount()+8)*scale;
    const pixels=Buffer.alloc(size*(size+1),255);
    for(let y=0;y<size;y++){
        const start=y*(size+1);
        pixels[start]=0;
        for(let x=0;x<size;x++){
            if(qr.modules[Math.floor(y/scale)-4]?.[Math.floor(x/scale)-4])pixels[start+x+1]=0;
        }
    }
    const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
    function chunk(name,data){
        const body=Buffer.concat([Buffer.from(name),data]);
        return Buffer.concat([u32(data.length),body,u32(crc32(body))]);
    }
    const header=Buffer.concat([u32(size),u32(size),Buffer.from([8,0,0,0,0])]);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
        chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}

const read=name=>readFileSync(join(root,'dist',name));
const html=read('index.html').toString();
const assets=new Map();
for(const [,file] of html.matchAll(/(?:src|href)="\.\/(assets\/index-[\w-]+\.(?:css|js))"/g)){
    assets.set(file,read(file));
}
for(const file of ['spark.svg','music/old-tape.mp3','fonts/pinyon.woff2'])assets.set(file,read(file));
assets.set('__birthday_photos/index.json',Buffer.from('{"count":0}'));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
    '.mp3':'audio/mpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};

// 在非 HTTPS 手机入口上使用触控提示。电脑页面、摄像头手势和配置均保持原样。
const touchHints={
    gift:'有一份礼物给你',overview:'滑动旋转，双指缩放',lighting:'点亮眼前的蜡烛',
    ready:'八根蜡烛已点亮',letters:'星光送上祝福',admire:'许个愿吧',wish:'轻点一次，熄灭一根'
};
const css=Object.entries(touchHints).map(([phase,text])=>
    'body[data-phase="'+phase+'"][data-free="false"] #hint{font-size:0;letter-spacing:0;text-indent:0}'+
    'body[data-phase="'+phase+'"][data-free="false"] #hint::after{content:"'+text+'";font-size:clamp(14px,3.8vw,20px);letter-spacing:.13em}').join('');
assets.set('',Buffer.from(html.replace('id="inputs"', 'id="inputs" hidden')
    .replace('</head>','<style>'+css+'body[data-free="true"] #prompt{display:none}</style></head>')));
const prefix='/'+randomBytes(16).toString('base64url')+'/';
const server=createServer((req,res)=>{
    const path=req.url.split('?')[0];
    const key=path.startsWith(prefix)?path.slice(prefix.length):null;
    const data=assets.get(key);
    if(!data||!isPrivate(req.socket.remoteAddress)||req.headers.host!==host+':'+server.address().port||
       !['GET','HEAD'].includes(req.method)){
        res.writeHead(404).end();
        return;
    }
    const type=extname(key||'index.html');
    const headers={'Content-Type':mime[type],'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
        'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=()'};
    let status=200, body=data;
    if(type==='.mp3'){
        headers['Accept-Ranges']='bytes';
        const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
        if(match&&(match[1]||match[2])){
            const start=match[1]?Number(match[1]):Math.max(0,data.length-Number(match[2]));
            const end=match[2]&&match[1]?Math.min(data.length-1,Number(match[2])):data.length-1;
            if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+data.length}).end();return;}
            status=206;
            headers['Content-Range']='bytes '+start+'-'+end+'/'+data.length;
            body=data.subarray(start,end+1);
        }
    }
    headers['Content-Length']=body.length;
    res.writeHead(status,headers);
    res.end(req.method==='HEAD'?undefined:body);
});
server.on('error',err=>{
    console.error('启动失败，请检查电脑网络并重新双击手机扫码预览。',err.code);
    process.exitCode=1;
});
server.listen(0,host,()=>{
    const url='http://'+host+':'+server.address().port+prefix;
    console.log('手机和电脑连接同一 Wi-Fi 后，用手机浏览器打开');
    console.log(url);
    console.log('请保持电脑唤醒。关闭窗口或按 Ctrl+C 可停止，本次链接两小时后失效。');
    console.log('此链接只提供触控和音乐，不提供相册、摄像头或麦克风。');
    try{
        const file=join(root,'手机扫码.png');
        writeFileSync(file,qrPng(url));
        if(process.argv.includes('--show')){
            spawn('explorer.exe',[file],{windowsHide:true,stdio:'ignore'}).on('error',()=>console.log(file)).unref();
        }
    }catch{console.warn('无法生成二维码，请使用上方链接。');}
    setTimeout(()=>{server.close();server.closeAllConnections();},2*60*60*1000).unref();
});
