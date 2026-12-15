import * as THREE from 'three';
import { assignFlights } from './fireworks.js';
import { starPath } from './path.js';
import { COUNT, STEP } from './story.js';

export const BODY = 92400;
export const WAX = COUNT * 1200;
export const RINGS = 14800;
export const TOTAL = BODY + WAX + RINGS;
export const TAU = Math.PI * 2;
export const TIERS = [
    {r:2.20, y:-1.22, h:.77, start:0, end:.337, n:42000},
    {r:1.59, y:-.45, h:.68, start:.337, end:.61, n:30000},
    {r:1.04, y:.23, h:.61, start:.61, end:.838, n:20400}
];

export function seeded(seed) {
    return () => {
        seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

export function tipPosition(i) {
    const a=-STEP*i;
    return [.746*Math.sin(a),1.60,.746*Math.cos(a)];
}

function cubic(p0,p1,p2,p3,t) {
    const s = 1-t;
    return s*s*s*p0 + 3*s*t*(s*p1+t*p2) + t*t*t*p3;
}

/**
 * 用带宽的三维曲线生成丝带。局部截面沿曲线扭转，内外边沿各有一行细光点。
 * 返回值依次是位置、亮度、香槟金比例、表面法线。
 */
function giftPoint(rng,jitter) {
    const type = rng();
    const u = rng(), v = rng(), face = Math.floor(rng()*4);
    const s = Math.sin(face*Math.PI/2), c = Math.cos(face*Math.PI/2);
    const rand = () => rng()*2-1;
    const silk = rng()<.27 ? Math.sign(rand())*(.96+.04*rand()) : rand();
    const edge = Math.abs(silk)>.91;
    const stripe = .85 + .15*Math.sin(24*silk);
    if (type < .64) {
        const lid = type>.456;
        const a = lid ? 1.335 : 1.262;
        const y0 = lid ? .31 : -1.53;
        const h = lid ? .425 : 1.803;
        let x=(u-.5)*a*2, y=y0+v*h, z=a;
        const trim = rng() < (lid ? .32 : .18);
        if (trim) {
            if (rng()<.30) x=Math.sign(x)*a;
            else y= rng()<.5? y0:y0+h;
        }
        const ribbon = Math.abs(x)<.155;
        if (ribbon) z+=.018;
        const glow=trim?.51:(lid?.34:.27);
        const fold = .7+.3*Math.cos(23*x);
        const power = ribbon ? (Math.abs(x)>.135?.95:.61*fold):glow;
        return [x*c+z*s+jitter(.021),y+jitter(.024),z*c-x*s+jitter(.021),power,ribbon?.97:.05,s,0,c];
    }
    if (type < .725) {
        const x=(u-.5)*2.65,z=(v-.5)*2.65;
        const tape=Math.min(Math.abs(x),Math.abs(z))<.17;
        return [x,.739+jitter(.018),z,tape?.59:.21,tape?.96:.045,0,1,0];
    }
    if (type < .772) {
        // 交叉缎带从盖面转折到四个盒面。
        const top = v<.35;
        const x=silk*.157, z=top?v/.35*1.35:(v<.48?1.353:1.283);
        const y=top?.758:(.755-(v-.35)*3.49);
        return [x*c+z*s,y+jitter(.008),z*c-x*s,edge?.69:.29*stripe,1,top?0:s,top?1:0,top?0:c];
    }
    if (type < .919) {
        // 两组缎带环，靠近中心的位置收紧成结。
        const sign = rng()>.5?1:-1;
        const far = rng()<.28;
        const a = far ? -.31 : .14;
        const t = u<.5 ? 2*u : 2*u-1;
        const dx = (u<.5 ? cubic(.03,.46,1.14,1.085,t) : cubic(1.085,1.02,.37,.025,t))*(far?.90:1);
        let y= u<.5 ? cubic(.057,.99,1.13,.572,t) : cubic(.572,.045,.099,.022,t);
        y *= far ? .77 : (sign===1?1.04:.90);
        const w=(.042+.123*Math.sin(Math.PI*u))*silk;
        const pitch=u*3.85+.2;
        const z=w*Math.cos(pitch)+.074*Math.sin(u*TAU) + (far?-.15:.025);
        const x=sign*(dx+w*Math.sin(pitch)*.48);
        return [x*Math.cos(a)+z*Math.sin(a),.844+y+w*Math.sin(pitch)+jitter(.013),
            z*Math.cos(a)-x*Math.sin(a)+jitter(.012),edge?.85:.41*stripe,.94,0,0,0];
    }
    if (type < .985) {
        const side = rng()>.5?1:-1;
        const front = side<0;
        const a = front ? -.50 : 1.02;
        const w = (.07+.094*Math.sin(u*2.35))*silk;
        const d = u<.61 ? cubic(.01,.47,1.46,1.51,u/.61) :
            cubic(1.51,1.49,1.28,1.68,(u-.61)/.39);
        const y = u<.61 ? cubic(.846,1.16,.65,.642,u/.61) :
            cubic(.642,.23,-.27,.005,(u-.61)/.39) - .08*Math.abs(silk);
        const x = w + .10*Math.sin(u*TAU*1.35);
        return [x*Math.cos(a)+d*Math.sin(a),y+w*Math.sin(7*u)*.64+jitter(.018),
            d*Math.cos(a)-x*Math.sin(a),edge?.67:.30*stripe,.91,0,0,0];
    }
    return [.16*rand(),.88+.114*Math.cos(u*TAU),.151*Math.sin(u*TAU),.53,1,0,0,0];
}

/**
 * 采样生长螺旋。每层由底边一圈、侧壁三圈、上沿一圈和内收顶面一圈组成。
 * 粒子随螺旋头接近各自的最终位置，时间并非简单的纵坐标裁切。
 */
function cakePoint(i,rng,jitter) {
    if (i<BODY) {
        const k=i<TIERS[0].n ? 0 : (i<TIERS[0].n+TIERS[1].n ? 1:2);
        const {r,y,h,start,end} = TIERS[k];
        const kind=rng(), q=rng();
        // 底层的斜线绕着圆柱一正一反交织，灯带与圆柱底边保持间距。
        if(k===0 && kind<.22){
            const base=kind<.073;
            const a=base?q*TAU:TAU*(Math.floor(rng()*17)/17+(rng()>.5?1:-1)*q/17);
            const rad=base?(i%2?2.36:2.48)+jitter(.008):r+.007+jitter(.006);
            return [rad*Math.sin(a),base?y-.04+jitter(.006):y+h*q+jitter(.006),rad*Math.cos(a),
                base?.055*q:.07+.14*q,base?.56:.69,base?0:1,base?-2:-1];
        }
        let age, radius=r, height=y, light, normal=1;
        if (kind<.142) {
            age=q;
            light=.35;
        } else if (kind<.603) {
            const turn=3*q;
            age=1+turn;
            height+=h*q;
            light=.29+.04*Math.cos(turn*TAU+q*7);
        } else if (kind<.782) {
            height+=h;
            age=4+q;
            light=.53;
        } else {
            const t=k===2?Math.sqrt(q):.66+.34*q;
            height+=h;
            age=5+(1-t)/(k===2?1:.34);
            radius=r*t;
            normal=0;
            light=.24;
        }
        if(kind>.915){
            const count=[34,27,19][k], j=Math.floor(q*count);
            const a=(j+.5)*TAU/count, rr=(.047+.012*(2-k))*Math.cbrt(rng());
            const b=rng()*TAU, u=rng()*2-1, v=Math.sqrt(1-u*u)*rr;
            return [(r+.032)*Math.sin(a)+Math.sin(b)*v,y+h-.104+u*rr,
                (r+.032)*Math.cos(a)+Math.cos(b)*v,start+(end-start)*(.61+.14*j/count),.83,1,-3];
        }
        let a=age*TAU;
        if (kind>=.782) a=q*TAU*5+rng()*TAU;
        else if(kind>=.142 && kind<.603) a+=(rng()-.5)*5.25;
        const fuzz= .027 + .105*rng()**4;
        radius+=jitter(fuzz);
        height+=jitter(fuzz);
        const power = light*(k===0?1.06:1)*(.85+.15*Math.sin(9*a+height*4));
        return [radius*Math.sin(a),height,radius*Math.cos(a),
            start+(end-start)*age/6,power,normal,0];
    }
    if (i<BODY+WAX) {
        const j=Math.floor((i-BODY)/1200);
        const [cx,top,cz]=tipPosition(j);
        const q=rng(),a=rng()*TAU;
        const wick=q>.911, radius=(wick?.009:.049)+jitter(.008);
        const twist=.5+.5*Math.cos(a+q*TAU*4);
        const intensity=wick?.35:.282+.171*twist**3;
        return [cx+radius*Math.sin(a),.84+q*(top-.84),cz+radius*Math.cos(a),
            .839+.157*(.26*j/(COUNT-1)+.74*q),intensity,2,j+1];
    }
    const a=rng()*TAU;
    const k=i%2;
    const r=(k?3.55:3.16)+jitter(.04+.36*rng()**4);
    const x=r*Math.sin(a);
    const density=.42+.41*Math.sin(a*3+2*k)+.14*Math.sin(a*13);
    return [x,-.49+x*(k?.12:-.18)+jitter(.038+.20*rng()**4),
        r*Math.cos(a),.35+.44*rng(),(.062+.43*Math.max(0,density))*(k?1.19:1.04),3,k];
}

export function createCloud(letters) {
    const rng=seeded(70912);
    const jitter=mag=>(rng()+rng()+rng()-1.5)*mag;
    const geometry=new THREE.InstancedBufferGeometry();
    geometry.instanceCount=1;
    const fields = {position:3,cakeInfo:4,present:4,face:4,word:4,seed:4,trail:4,fuse:4,stream:4};
    const data={};
    for (const [name,n] of Object.entries(fields)) {
        data[name]=new Float32Array(TOTAL*n);
        geometry.setAttribute(name,new THREE.BufferAttribute(data[name],n));
    }
    for (let i=0;i<TOTAL;i++) {
        const cake=cakePoint(i,rng,jitter);
        const gift=giftPoint(rng,jitter);
        const time=.49+4.35*rng();
        data.trail.set([...starPath(time),time],4*i);
        data.position.set(cake.slice(0,3),3*i);
        data.cakeInfo.set(cake.slice(3),4*i);
        data.present.set(gift.slice(0,4),4*i);
        data.face.set(gift.slice(4),4*i);
        data.word.set(letters.sample(rng),4*i);
        data.seed.set([rng(),rng(),rng(),rng()],4*i);
    }
    assignFlights(geometry,seeded(40791));
    return geometry;
}
