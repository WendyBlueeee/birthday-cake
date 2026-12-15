import { seeded, TAU } from './shapes.js';
import { LAST_STROKE, tipAt } from './salutation.js';
import { COUNT,DURATION,clamp,smooth } from './story.js';

function halo(c,x,y,r,color,alpha,ratio=1){
    if(alpha<.001 || r<.1) return;
    c.save();
    c.translate(x,y);
    c.scale(1,ratio);
    const g=c.createRadialGradient(0,0,0,0,0,r);
    for(const [offset,v] of [[0,1],[.12,.69],[.34,.32],[.65,.079],[1,0]])
        g.addColorStop(offset,'rgba('+color+','+v*alpha+')');
    c.fillStyle=g;
    c.fillRect(-r,-r,r*2,r*2);
    c.restore();
}

function star(c,x,y,r,a,warm=false){
    c.save();
    c.translate(x,y);
    c.globalAlpha*=clamp(a);
    c.fillStyle=warm?'#ffde9e':'#fffcf2';
    c.beginPath();
    c.moveTo(0,-r);
    c.quadraticCurveTo(.058*r,-r*.054,.75*r,0);
    c.quadraticCurveTo(.059*r,r*.054,0,r);
    c.quadraticCurveTo(-.058*r,r*.054,-.75*r,0);
    c.quadraticCurveTo(-.058*r,-r*.054,0,-r);
    c.fill();
    c.restore();
}

function resize(c,w,h,dpr){
    c.canvas.width=Math.round(w*dpr);
    c.canvas.height=Math.round(h*dpr);
    c.setTransform(dpr,0,0,dpr,0,0);
}

// 烛芯上升的微粒各自变化，暖白色的光晕下仍可看到星点间隙。
function flame(c,x,y,h,t,wind){
    if(h<.5)return;
    const sway=.062*Math.sin(t*5.4)+.034*Math.sin(7.85*t);
    const height=h*(1+sway-.18*Math.abs(wind));
    const radius=.20*h*(1-.46*Math.abs(wind));
    c.save();
    c.translate(x,y);
    c.transform(1,0,-wind*.97+sway,1,0,0);
    halo(c,0,-.34*height,height*1.38,'255,187,86',.16);
    halo(c,0,-.34*height,height*.45,'255,187,89',.49,1.56);
    halo(c,0,-.29*height,height*.208,'255,229,169',.70,1.86);
    const random=seeded(18169),base=c.globalAlpha;
    for(let i=0;i<115;i++){
        const f=(random()+t*(.48+.38*random()))%1;
        const span=radius*(1-f)*Math.min(1,Math.sqrt(f*8));
        const dx=(random()*2-1)*span+sway*f*f*height;
        const size=Math.max(.44,(.011+.014*random())*height);
        c.globalAlpha=base*(.24+.52*random())*(1-.51*f);
        c.fillStyle=i%4?'#ffe4a0':'#ffb753';
        c.beginPath();c.arc(dx,-f*height,size,0,TAU);c.fill();
    }
    c.restore();
}

export class LightLayer {
    constructor(sky,light) {
        this.still=sky.getContext('2d');
        this.fg=light.getContext('2d');
    }
    resize(w,h,dpr) {
        this.w=w;this.h=h;
        const c=this.still;
        resize(c,w,h,dpr);
        resize(this.fg,w,h,dpr);
        const rng=seeded(7179);
        const k=clamp(h/800,.68,1.33);
        this.blinks=[];
        this.dust=[];
        const n=Math.min(4500,600+w*h/575)*(this.compact?.50:1);
        for(let i=0;i<n;i++){
            const x=rng()*w,y=rng()*h, depth=rng()**6;
            const r=(.24+depth*.79)*k;
            const a=(.25+.75*rng())*(.37+depth*.58);
            const tint=i%6?'255,253,244':'255,216,153';
            if(i%3===0){
                this.dust.push([x,y,.85+depth*2.35,a,rng()*TAU,rng()*.75+.25]);
                continue;
            }
            if(depth>.55) halo(c,x,y,7*r,tint,.13*a);
            c.fillStyle='rgba('+tint+','+a+')';
            c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
            if(depth>.90 && a>.52) this.blinks.push([x,y,(3+5*rng())*k,rng()*TAU]);
        }
        for(const [x,y,r] of [[.23,.32,7],[.73,.19,5],[.86,.51,8],[.138,.704,5],
            [.38,.102,4],[.699,.72,4],[.91,.833,3.8],[.285,.82,4.2]]){
            this.blinks.push([x*w,y*h,r*k,rng()*TAU]);
        }
        this.orbit=Array.from({length:2250},()=>[rng()*TAU,rng()**5,rng()-.5,rng()-.5]);
    }
    // 星光与星空共享投影坐标，远景不随镜头晃动。
    night(c,t,story,head,stage){
        const {phase,clock:e}=story;
        const open=phase==='opening';
        const age=open?e-5.15:phase==='writing'||phase==='fireworks'?e:-10;
        const pull=open?smooth((e-5.94)/2.8)*(1-smooth((e-9.04)/2.64)):0;
        const rock=phase==='spin'?smooth((e-DURATION.spin+.33)/.33):0;
        const wave=age>=0&&age<2.1;
        const w=this.w,h=this.h,cy=(1-stage.uniforms.lift.value)*h*.5;
        const parallax=open?smooth((e-.59)/1.52)*(1-smooth((e-5.48)/1.43)):0;
        c.save();
        for(const [x0,y0,r,a,p,v] of this.dust){
            let x=x0+r*12*Math.sin(p+t*.24*v),y=y0+r*9*Math.sin(p+t*.35*v);
            const dx=x-w/2,dy=y-cy,rad=Math.hypot(dx,dy)/h;
            const kick=wave?Math.exp(-((rad-.68*age)**2)*70)*Math.exp(-age*1.4):0;
            const move=kick*r*.18-rock*.075+parallax*r*.126;
            y+=parallax*v*h*.135;
            x-=parallax*v*w*.065*Math.sin(e*1.10);
            x+=dx*move; y+=dy*move;
            let near=0;
            if(head){
                const ex=head.x-x,ey=head.y-y;
                near=Math.max(0,1-Math.hypot(ex,ey)/(.22*h));
                x+=ex*near*.31;y+=ey*near*.31;
            }
            if(pull && p<2.55){
                const phi=Math.atan2(dy,dx)+pull*(3.1+v*1.31);
                const f=pull*(.46+.47*v);
                x=w/2+Math.cos(phi)*rad*h*(1-f);
                y=cy+Math.sin(phi)*rad*h*(1-f)+h*.14*f;
            }
            const glow=near+kick;
            const size=r*(.88+.20*Math.sin(t*v*3+p)+glow*.84);
            c.globalAlpha=clamp(a*(.68+.37*Math.sin(p+t*(v*2+.3)))+glow*.6);
            c.fillStyle=p>4.5?'#ffdb98':'#fffdf7';
            c.beginPath();c.arc(x,y,size*.48,0,TAU);c.fill();
        }
        c.restore();
        // 由固定种子确定每次出现的间隔、斜率和深度，切换标签页不补帧。
        const slot=Math.floor(t/4.5),rng=seeded((slot+53)*198869);
        const u=(t-slot*4.5-.24-1.42*rng())/(1.15+.77*rng());
        if(u>0&&u<1){
            const dir=rng()>.5?1:-1,length=(.16+.15*rng())*Math.min(h,w);
            const dy=.22+.45*rng();
            const x=(dir===1?.17+.10*rng():.83-.10*rng())*w+dir*(u-.40)*length*1.95;
            const y=h*(.055+.16*rng())+u*length*dy;
            const a=Math.sin(Math.PI*u)**.67;
            const g=c.createLinearGradient(x,y,x-dir*length,y-length*dy);
            g.addColorStop(0,'rgba(255,249,225,'+.91*a+')');
            g.addColorStop(.24,'rgba(255,220,165,'+.35*a+')');
            g.addColorStop(1,'rgba(255,211,149,0)');
            c.fillStyle=g;
            c.beginPath();c.moveTo(x,y-1.05);c.lineTo(x-dir*length,y-length*dy);c.lineTo(x,y+1.05);c.fill();
            halo(c,x,y,18,'255,221,167',a*.7);
             star(c,x,y,6,a);
        }
    }
    // 同一颗星出现在打开礼盒、闭合爱心和花体字的笔尖。
    pen(stage,story){
        const e=story.clock, u=stage.uniforms;
        if(story.phase==='gathering'){
            const time=e-.39;
            if(time<-.05||time>LAST_STROKE+.17)return null;
            const get=t=>{
                const [x,y]=tipAt(t,stage.layout);
                return {x:this.w*.5+x*this.h/8,y:(1-u.lift.value)*this.h*.5-y*this.h/8};
            };
            return {...get(time),get,time,writing:true,stop:LAST_STROKE};
        }
        const writing=story.phase==='writing';
        const time=writing?u.inkTime.value:e;
        if(writing?time<-.06||time>4.35:story.phase!=='opening'||e<.3||e>5.32)return null;
        const size=this.h/8*(writing?u.textWidth.value:u.pathScale.value);
        const get=second=>{
            if(!writing)return stage.projectPath(second);
            const [x,y]=stage.ink.nib(second);
            return {x:this.w*.5+x*size,y:(1-u.lift.value)*this.h*.5-y*size};
        };
        return {...get(time),get,time,writing};
    }
    comet(c,head){
        const {x,y,get,time:t,writing,stop=4.18}=head;
        const opacity=writing?(1-smooth((t-stop)/.17))*smooth((t+.06)/.09):
            smooth((t-.3)/.25)*(1-smooth((t-5.15)/.17));
        const size=Math.min(this.h/720,this.w/650);
        const intensity=writing?.6+1.04*smooth((t-stop+.116)/.14):head.zoom*(.83+1.38*smooth((t-4.83)/.32));
        const r=size*intensity;
        c.save();
        c.globalAlpha=opacity;
        const length=writing?.083:.43;
        const steps=writing?37:80;
        const rng=seeded(700);
        let last=head;
        for(let i=1;i<=steps;i++){
            const f=i/steps, second=t-f*length;
            if(second<(writing?0:.48))break;
            const cur=get(second);
            for(let k=-1;k<=1;k++){
                const offset=k*size*(writing?3:14)*f*Math.sin(t*7+f*4)*(cur.zoom||1);
                c.strokeStyle=k?'#ffdb98':'#fffae4';
                c.globalAlpha=opacity*(1-f)**1.4*(k?.31:.92);
                c.lineWidth=(k?.82:1.55)*size*(cur.zoom||1)*(1-.5*f);
                c.beginPath();c.moveTo(last.x+offset,last.y+offset*.77);
                c.lineTo(cur.x+offset,cur.y+offset*.77);c.stroke();
            }
            const dx=(rng()-.5)*size*f*67,dy=(rng()-.5)*size*f*47;
            c.globalAlpha=opacity*(1-f);
            star(c,cur.x+dx,cur.y+dy,size*(1+4*rng()),.86,true);
            last=cur;
        }
        c.globalAlpha=opacity;
        halo(c,x,y,r*91,'255,186,73',.39);
        halo(c,x,y,r*43,'255,207,110',.71);
        halo(c,x,y,r*25,'255,243,210',.95);
        halo(c,x,y,r*105,'255,228,154',.45,.025);
        // 以亮核和渐细的星芒表现迎面掠过的光，近处仍能透见星尘。
        c.translate(x,y);
        c.rotate(.05*Math.sin(t*2.7));
        for(const [span,halfWidth,alpha] of [[78,1.08,.94],[45,1.22,.81]]){
            const len=span*r, h=halfWidth*r;
            const g=c.createLinearGradient(-len,0,len,0);
            for(const [stop,a] of [[0,0],[.35,.72],[.5,1],[.65,.72],[1,0]])
                g.addColorStop(stop,'rgba(255,249,221,'+a*alpha+')');
            c.fillStyle=g;
            c.beginPath();c.moveTo(-len,0);c.lineTo(0,h);c.lineTo(len,0);c.lineTo(0,-h);c.fill();
            c.rotate(Math.PI*.5);
        }
        star(c,0,0,r*17.5,1);
        c.rotate(Math.PI*.25);
        star(c,0,0,r*10,.69,true);
        c.restore();
    }
    giftHalo(c,t,scale,alpha) {
        const unit=scale*this.h/8;
        const x=this.w/2,y=this.h*.422+1.98*unit;
        halo(c,x,y,unit*2.7,'235,178,84',alpha*.127,.115);
        c.save();
        c.fillStyle='#ffe2ad';
        const k=Math.max(.61,unit/98);
        for (const [phase,lum,jit,dy] of this.orbit){
            const a=phase+t*.075;
            const r=unit*(1.85+Math.cos(3*a)*.09+jit*(.07+.45*lum));
            const px=x+r*Math.sin(a),py=y+.128*r*Math.cos(a)+dy*unit*(.033+.189*lum);
            const size=k*(.43+.98*lum);
            c.globalAlpha=alpha*clamp(.27+.17*Math.sin(a*6+t*.67)+.37*lum)*.76;
            c.fillRect(px,py,size,size);
        }
        c.restore();
    }
    candles(c,stage,story,t) {
        const {phase,lit,spread}=story;
        const writing=stage.lettering;
        if(['opening','gift','fireworks','gathering','final'].includes(phase)||writing>.30) return;
        c.save();
        c.globalAlpha=(1-smooth(writing/.30))*(1-smooth(spread/.46));
        for(let i=0;i<COUNT;i++){
            const {x,y,pixel:s}=stage.projectTip(i);
            const then=story.extinguished[i];
            const fading=i>=lit&&then<1.6;
            if(i>=lit&&!fading) {
                if(i===lit && phase==='lighting' && !story.free) {
                    const pulse=story.armed?1:.48+.23*Math.sin(t*3);
                    halo(c,x,y,s*.205,'255,188,70',pulse*.57);
                    star(c,x,y,s*(story.armed?.125:.067),pulse,true);
                }
                continue;
            }
            const fade=fading?smooth(then/.21):0;
            const wind=fading?story.breeze[i]*(.33+fade*.67):
                (phase==='wish'?story.wind*.52:0);
            const born=story.lastLit===i&&story.ignition<.65;
            const growth=born?smooth(story.ignition/.17):1;
            const h=.218*s*growth*(1-fade**2);
            halo(c,x,y+.095*s,.31*s,'255,191,82',.078*growth*(1-fade));
            flame(c,x,y,h,t+i*5,wind);
            const random=seeded(i+567);
            for(let j=0;j<5 && h>1;j++){
                const v=(random()+t*(.55+random()*.32))%1;
                const px=x+(random()-.5)*h*(v+.35)+wind*.14*s;
                const py=y-h*(v*1.55+.05);
                star(c,px,py,(.005+.009*random())*s,Math.sin(v*Math.PI)*.51,true);
            }
            if(born && story.ignition<.63) {
                const f=clamp(story.ignition/.63);
                halo(c,x,y,s*.69,'255,225,164',.45*(1-f)**4);
                for(let j=0;j<25;j++){
                    const a=TAU*random(), r=s*(.2+.22*random())*Math.sqrt(f);
                    star(c,x+r*Math.cos(a),y+r*Math.sin(a)-.17*s*f,s*.027,(1-f)**1.4,true);
                }
            }
            if(fading && then>0) {
                const q=then-.115;
                if(q<0) continue;
                for(let j=0;j<18;j++){
                    const a=clamp(q/(.54+random()*.78));
                    const px=x+s*((Math.sign(wind)||1)*.38*a+Math.sin(a*9+random())*.045);
                    const py=y-s*a*(.46+.33*random());
                    halo(c,px,py,s*(.064+a*.11),'244,227,195',.046*(1-a));
                    if(j%3===0) star(c,px,py,.026*s,1-a,true);
                }
            }
        }
        c.restore();
    }
    draw(t,stage,story){
        const c=this.fg;
        c.clearRect(0,0,this.w,this.h);
        c.globalCompositeOperation='lighter';
        const head=this.pen(stage,story);
        this.night(c,t,story,head,stage);
        if(head)this.comet(c,head);
        if(story.phase==='opening'&&story.elapsed<1.6){
            const k=smooth(story.elapsed/.44)*(1-smooth((story.elapsed-.6)/1.0));
            halo(c,this.w/2,this.h*.397,this.h*.29,'255,191,73',.7*k,.33);
            halo(c,this.w/2,this.h*.397,this.h*.25,'255,226,148',.9*k,.070);
        }
        for(const [x,y,r,p] of this.blinks){
            const a=.5+.4*Math.sin(t*(.66+.23*p)+p);
            halo(c,x,y,r*1.8,'255,225,172',.24*a);
            star(c,x,y,r*(.58+.46*a),a,p>4);
        }
        if(story.phase==='gift'||story.phase==='opening'&&story.elapsed<.6)
            this.giftHalo(c,t,stage.scale,story.phase==='gift'?1:1-smooth(story.elapsed/.6));
        this.candles(c,stage,story,t);
        c.globalCompositeOperation='source-over';
    }
}
