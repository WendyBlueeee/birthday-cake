const TAU = Math.PI*2;
const endpoint = './__birthday_photos/';
const sat = value => Math.max(0, Math.min(1, value));
const ease = t => (t = sat(t), t*t*(3-2*t));
const mix = (a,b,t) => a+(b-a)*t;
const wrap = (i,n) => (i%n+n)%n;
const dim = (photo,w,h) => {
    const height = Math.min(.617*h, (.54+sat((1.45-w/h)/.9)*.255)*w/photo.ratio);
    return {w:height*photo.ratio,h:height};
};

async function loadImage(url) {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
}

/** 圆形取景保留稍偏上方的人脸。放大到原宽高比时自然还原完整画幅。 */
function cover(ctx,image,w,h,top=.32) {
    const sw = image.naturalWidth || image.width;
    const sh = image.naturalHeight || image.height;
    const ratio = Math.max(w/sw,h/sh);
    const cw = Math.min(w/ratio,sw), ch = Math.min(h/ratio,sh);
    ctx.drawImage(image,(sw-cw)*.5,(sh-ch)*top,cw,ch,-w/2,-h/2,w,h);
}

async function makePhoto(i) {
    const url = endpoint+i;
    const image = await loadImage(url);
    const ratio = image.naturalWidth/image.naturalHeight;
    if (!Number.isFinite(ratio) || ratio<=0) throw new Error('无效的照片尺寸');
    // 星轨只保留低分辨率副本，查看时再加载附近的原图。
    const thumb = document.createElement('canvas');
    const side = Math.max(120,Math.min(420,Math.round(144*Math.max(ratio,1/ratio))));
    thumb.width = Math.max(1,Math.round(side*Math.min(1,ratio)));
    thumb.height = Math.max(1,Math.round(side/Math.max(1,ratio)));
    const ctx = thumb.getContext('2d',{alpha:false});
    ctx.imageSmoothingQuality='high';
    ctx.fillStyle='#100c08';
    ctx.fillRect(0,0,thumb.width,thumb.height);
    ctx.drawImage(image,0,0,thumb.width,thumb.height);
    const disc = document.createElement('canvas');
    disc.width = disc.height = 144;
    const d = disc.getContext('2d');
    d.translate(72,72);
    d.filter = 'saturate(.6) contrast(.9) brightness(.93)';
    cover(d,thumb,144,144);
    d.filter = 'none';
    d.fillStyle='rgba(255,215,154,.09)';
    d.fillRect(-72,-72,144,144);
    const fade = d.createRadialGradient(0,0,53,0,0,72);
    fade.addColorStop(0,'black');
    fade.addColorStop(.64,'rgba(0,0,0,.91)');
    fade.addColorStop(1,'transparent');
    d.globalCompositeOperation='destination-in';
    d.fillStyle=fade;
    d.fillRect(-72,-72,144,144);
    return {url,ratio,thumb,disc,full:null,pending:null};
}

/** 求上下两个投影圆周的凸包，屏蔽位于对应蛋糕层背后的照片。 */
function outline(points) {
    points.sort((a,b)=>a.x-b.x||a.y-b.y);
    const half = input => {
        const path=[];
        for (const p of input) {
            while (path.length>1) {
                const b=path[path.length-1], a=path[path.length-2];
                if ((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>0) break;
                path.pop();
            }
            path.push(p);
        }
        path.pop();
        return path;
    };
    return half(points).concat(half(points.reverse()));
}

function maskTiers(ctx,stage) {
    ctx.save();
    ctx.globalCompositeOperation='destination-out';
    ctx.fillStyle='black';
    ctx.beginPath();
    for (const [radius,base,top] of [[2.2,-1.22,-.45],[1.59,-.45,.23],[1.04,.23,.84]]) {
        const points=[];
        for (let i=0;i<24;i++) {
            const x=radius*Math.sin(i*TAU/24), z=radius*Math.cos(i*TAU/24);
            points.push(stage.project(x,base,z),stage.project(x,top,z));
        }
        const path=outline(points);
        ctx.moveTo(path[0].x,path[0].y);
        path.forEach(p=>ctx.lineTo(p.x,p.y));
        ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
}

function drawDisc(ctx,photo,pos,t,opacity) {
    const {x,y,diameter,alpha,narrow,tilt,i} = pos;
    if (opacity*alpha<.003 || diameter<1) return;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(tilt);
    ctx.scale(narrow,1);
    ctx.globalAlpha=opacity*alpha;
    ctx.drawImage(photo.disc,-diameter*.5,-diameter*.5,diameter,diameter);
    const radius=diameter*.47;
    ctx.strokeStyle='#ffe9be';
    ctx.lineWidth=.66;
    ctx.globalAlpha*=.48;
    ctx.beginPath();
    ctx.arc(0,0,radius,0,TAU);
    ctx.stroke();
    ctx.fillStyle='#fff4d4';
    for(let k=0;k<19;k++) {
        const phase = i*5+k*17;
        const a = k*TAU/19+.08*Math.sin(phase)+.093*t;
        const r = radius+1.6*Math.cos(phase);
        const spark = (.5+.5*Math.sin(phase+2*t))**4;
        ctx.globalAlpha=opacity*alpha*(.22+.78*spark);
        ctx.beginPath();
        ctx.arc(r*Math.cos(a),r*Math.sin(a),.34+.87*spark,0,TAU);
        ctx.fill();
    }
    ctx.restore();
}

/** 轨道的同一张照片沿弧线从圆形取景展开，左右相邻照片随滑动进退。 */
function drawCard(ctx,photo,pos,box,p,offset,fade) {
    const distance=Math.abs(offset);
    const side=ease(distance), sideFade=1-ease((distance-1)*2.1);
    const strength=fade*sideFade;
    if(strength<.001) return;
    const w=mix(pos.diameter,box.w,p);
    const h=mix(pos.diameter,box.h,p);
    const x=mix(pos.x,box.x,p);
    const y=mix(pos.y,box.y,p)-Math.sin(p*Math.PI)*box.h*.135;
    const corner=mix(.5*Math.min(w,h),Math.min(w,h,122)*.064,p);
    const yaw=mix(pos.narrow,1-.49*side,p);
    const vertical=1-.27*side*p;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(mix(pos.tilt,-Math.sign(offset)*.065*side,p));
    ctx.transform(yaw,0,0,vertical,0,0);
    ctx.globalAlpha=mix(pos.alpha,1-.68*side,p)*strength;
    ctx.beginPath();
    ctx.roundRect(-w/2,-h/2,w,h,corner);
    ctx.shadowColor='rgba(0,0,0,.59)';
    ctx.shadowBlur=21*p;
    ctx.fillStyle='#0c0907';
    ctx.fill();
    ctx.shadowBlur=0;
    ctx.save();
    ctx.clip();
    cover(ctx,photo.full||photo.thumb,w,h);
    const edge=ctx.createLinearGradient(-w/2,0,w/2,0);
    edge.addColorStop(0,'rgba(255,234,198,'+(.055+.07*side)+')');
    edge.addColorStop(.10,'rgba(255,234,198,0)');
    edge.addColorStop(.90,'rgba(255,234,198,0)');
    edge.addColorStop(1,'rgba(255,217,163,'+(.045+.06*side)+')');
    ctx.fillStyle=edge;
    ctx.fillRect(-w/2,-h/2,w,h);
    ctx.restore();
    ctx.strokeStyle='rgba(255,234,194,.39)';
    ctx.lineWidth=.88;
    ctx.stroke();
    ctx.restore();
}

export class Photos {
    constructor(canvas) {
        this.canvas=canvas;
        this.ctx=canvas.getContext('2d');
        this.photos=[];
        this.reset();
    }
    get count() { return this.photos.length; }
    get index() { return this.selected; }
    get busy() { return !!this.turn || this.progress!==(this.expanded?1:0); }

    reset() {
        this.expanded=false;
        this.progress=0;
        this.rotation=0;
        this.selected=0;
        this.front=0;
        this.turn=null;
        this.visible=0;
        this.lastTime=null;
        this.canvas.hidden=true;
        this.retain();
    }

    /** 单张格式损坏时略过，照片加载失败也不能阻断生日主线。 */
    async load() {
        try {
            const response=await fetch(endpoint+'index.json',{cache:'no-store',mode:'same-origin'});
            if(!response.ok||!response.headers.get('Content-Type')?.includes('application/json'))return 0;
            const {count}=await response.json();
            if(!Number.isSafeInteger(count)||count<=0)return 0;
            const result=new Array(count);
            let cursor=0;
            const decode=async()=>{
                while(cursor<count) {
                    const i=cursor++;
                    try { result[i]=await makePhoto(i); }
                    catch { console.warn('未能打开第 '+(i+1)+' 张照片，已跳过。'); }
                }
            };
            await Promise.all([decode(),decode()]);
            this.photos=result.filter(Boolean);
            if (this.count&&this.w) this.resize(this.w,this.h,this.dpr);
        } catch { console.warn('照片暂不可用，保留双星轨。'); }
        return this.count;
    }
    resize(w,h,dpr) {
        this.w=w; this.h=h; this.dpr=Math.min(dpr||1,2);
        if (!this.count) return;
        this.canvas.width=Math.round(w*this.dpr);
        this.canvas.height=Math.round(h*this.dpr);
        this.ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
        this.ctx.imageSmoothingQuality='high';
    }
    retain() {
        const keep=new Set();
        if (this.expanded) for(let d=-1;d<=1;d++)keep.add(wrap(this.selected+d,this.count));
        this.photos.forEach((photo,i)=>{
            if (!keep.has(i)) {
                photo.full=null;
                photo.pending=null;
            } else if (!photo.full&&!photo.pending) {
                const task=loadImage(photo.url);
                photo.pending=task;
                task.then(image=>{ if(photo.pending===task) photo.full=image; },
                    ()=>console.warn('原照片无法加载，暂时使用缩略图。'))
                    .finally(()=>{if(photo.pending===task)photo.pending=null;});
            }
        });
    }
    open() {
        if(this.busy||this.expanded||!this.count)return false;
        this.selected=this.front;
        this.expanded=true;
        this.retain();
        return true;
    }
    close() {
        if(this.busy||!this.expanded)return false;
        this.expanded=false;
        return true;
    }
    slide(direction) {
        if(this.busy||!this.expanded||this.count<2||Math.abs(direction)!==1)return false;
        this.turn={direction,progress:0};
        return true;
    }

    update(t,dt,story) {
        const allowed=story.phase==='overview'||story.phase==='admire'||story.phase==='album';
        const prev=this.visible;
        this.visible=sat(this.visible+dt*(allowed?1.8:-3.6));
        if (this.turn) {
            this.turn.progress=sat(this.turn.progress+dt/.53);
            if (this.turn.progress===1) {
                this.selected=wrap(this.selected-this.turn.direction,this.count);
                this.turn=null;
                this.retain();
            }
        }
        const old=this.progress;
        this.progress=sat(this.progress+dt*(this.expanded?1/.9:-1/.78));
        if (old>0&&this.progress===0) this.retain();
        if (this.lastTime!==null && prev>0 && !this.expanded && old===0) {
            this.rotation+=.146*Math.max(0,Math.min(dt,t-this.lastTime));
        }
        this.lastTime=t;
    }

    project(stage,spread) {
        const orientation=stage.uniforms?.orientation?.value?.elements;
        const yaw=orientation?Math.atan2(-orientation[2],orientation[8]):0;
        let best=-Infinity;
        const orbit=this.photos.map((_,i)=>{
            const a=this.rotation+i*TAU/this.count+.038*Math.sin(i*17)+.18*Math.cos(21*i)*spread;
            const radius=3.55+spread*(2.15+.68*Math.sin(13*i));
            const x=radius*Math.sin(a), z=radius*Math.cos(a);
            const y=-.49+x*.12+spread*.95*Math.cos(i*13.4);
            const p=stage.project(x,y,z);
            const radial=Math.cos(a+yaw);
            const depth=sat(.5+.5*radial);
            const score=p.z-.24*Math.abs((p.x-this.w*.5)/this.w);
            if (score>best&&p.pixel>0&&p.z<10.5) { best=score; this.front=i; }
            const diameter=Math.min(this.h*.064,this.w*.094,Math.abs(.283*p.pixel))
                *Math.min(1,Math.sqrt(33/this.count));
            return {i,...p,diameter,alpha:(.254+.30*depth)*(1-.32*spread),
                narrow:.234+.766*Math.pow(Math.abs(radial),.78),
                tilt:-.13+.156*Math.sin(a+yaw),onScreen:p.pixel>0&&p.z<10.5};
        });
        return orbit;
    }

    cards(orbit,p) {
        const dir=this.turn?.direction||0;
        const offset=dir*ease(this.turn?.progress||0);
        const current=dim(this.photos[this.selected],this.w,this.h);
        const next=dim(this.photos[wrap(this.selected-dir,this.count)],this.w,this.h);
        const focusWidth=mix(current.w,next.w,Math.abs(offset));
        const active=[];
        for (let d=-2;d<=2;d++) {
            if (this.count===1&&d!==0) continue;
            if (this.count===2&&d!==0&&d!==(-dir||1)) continue;
            const delta=d+offset;
            if (Math.abs(delta)>1.5) continue;
            const i=wrap(this.selected+d,this.count);
            const size=dim(this.photos[i],this.w,this.h);
            const gap=this.w*.044;
            const step=focusWidth*.5+gap+size.w*.255;
            const x=this.w*.5+delta*step;
            const y=this.h*(.45+.013*Math.abs(delta));
            active.push({i,delta,box:{...size,x,y}});
        }
        active.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
        for (const {i,delta,box} of active) {
            // 仅两张时不复制两侧的预览。翻页前后在边缘淡入淡出，避免跨边跳位。
            const pair=this.count===2?1-ease((Math.abs(delta)-.46)/.54):1;
            drawCard(this.ctx,this.photos[i],orbit[i],box,p,delta,ease(p/.08)*pair);
        }
    }

    draw(t,dt,stage,story) {
        if(!this.count) return;
        this.update(t,dt,story);
        if (!this.visible) {
            if(!this.canvas.hidden)this.canvas.hidden=true;
            return;
        }
        if(this.canvas.hidden)this.canvas.hidden=false;
        const ctx=this.ctx;
        const spread=ease(story.spread||0);
        const orbit=this.project(stage,spread);
        const sorted=[...orbit].sort((a,b)=>a.z-b.z);
        const p=ease(this.progress);
        ctx.clearRect(0,0,this.w,this.h);
        const strength=ease(this.visible)*(1-ease(p/.6));
        if(strength) {
            let masked=false;
            for (const pos of sorted) {
                if (!pos.onScreen) continue;
                if (!masked&&pos.z>=0) {
                    if (spread<.1) maskTiers(ctx,stage);
                    masked=true;
                }
                drawDisc(ctx,this.photos[pos.i],pos,t,strength);
            }
            if (!masked&&spread<.1) maskTiers(ctx,stage);
        }
        if (p>0) {
            ctx.fillStyle='rgba(6,5,4,'+(.76*p)+')';
            ctx.fillRect(0,0,this.w,this.h);
            this.cards(orbit,p);
        }
    }
}
