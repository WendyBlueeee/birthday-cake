import * as THREE from 'three';
import { orbit } from './path.js';
import { smooth } from './story.js';

/**
 * 一次生成首尾相接的多尺度纹理。R 是远处的薄雾，G 是竖向光丝，
 * B 控制帷幕中小尺度的翻卷，A 留作暗部的细微抖色。
 */
function makeVeil() {
    const n=256, pixels=new Uint8Array(n*n*4);
    let seed=127473;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
    function noise(cols,rows) {
        const grid=Float32Array.from({length:cols*rows},random);
        return (u,v)=>{
            const x=u*cols/n,y=v*rows/n, i=x|0,j=y|0;
            const a=smooth(x-i),b=smooth(y-j);
            const left=j*cols+i, right=j*cols+(i+1)%cols;
            const top=grid[left]*(1-a)+grid[right]*a;
            const bottom=grid[(left+cols)%grid.length]*(1-a)+grid[(right+cols)%grid.length]*a;
            return top+(bottom-top)*b;
        };
    }
    const [fog,mist,curl,dust,fine]=[4,8,16,32,64].map(k=>noise(k,k));
    const broad=noise(21,5),fold=noise(61,6),thread=noise(176,8);
    for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        const i=(y*n+x)*4;
        const c=curl(x,y),d=dust(x,y),f=fine(x,y);
        pixels[i]=255*(.49*fog(x,y)+.26*mist(x,y)+.14*c+.073*d+.037*f);
        pixels[i+1]=255*(.36*broad(x,y)+.36*fold(x,y)+.28*thread(x,y));
        pixels[i+2]=255*(.45*c+.33*d+.22*f);
        pixels[i+3]=255*random();
    }
    const map=new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;
    map.needsUpdate=true;
    return map;
}

const fragmentShader=`
varying vec2 uv0;
uniform sampler2D veil;
uniform float time, aspect, climb, slide, depth, flash, exposure;
uniform vec3 star;

float haze(vec2 q) { return texture2D(veil,q).r-.5; }
float g(float q) { return exp2(-q*q); }

// 光纱下缘有柔和的亮脊，上方的细丝从同一条起伏的折线向高空散去。
vec3 silk(vec2 pos,float phase,float distanceScale) {
    float t=.105*time;
    float y=pos.y;
    float x=(pos.x+slide*distanceScale)/(1.+.32*(.38-y));
    x+=.029*sin(y*5.+t+phase*6.)+.04*sin(t*.71+phase*4.);
    float fold=x+.078*sin(5.3*x+t+phase*2.)+.039*sin(13.*x-t*.69+phase*7.);
    vec2 sampleAt=vec2(.46*fold+.16*phase+.019*t,.48+phase*.33+.017*t);
    vec3 n=texture2D(veil,sampleAt).rgb-.5;
    float base=.196+.07*phase-.087*cos(3.2*fold+t*.47+phase*2.7)
            +.060*sin(9.2*fold-t*.35+phase*3.1)+.183*n.r+.031*n.b;
    float below=y-base;
    float fil=texture2D(veil,vec2(fold*1.72+.017*t,.1+.041*t+phase*.42+.026*y)).g;
    float strands=clamp(.65+n.g*1.6+(fil-.5)*.8,.28,1.3);
    float h=max(.038,.123+.132*n.g+.077*n.b+.045*sin(x*6.+t+phase*3.));
    float broad=g(below/(.093+phase*.039));
    float glow=g(below/(.035+phase*.023));
    float ribbons=exp2(min(0.,below)/h)*(1.-smoothstep(-.023,.049+phase*.009,below));
    float luminous=.58+.44*sin(5.1*fold+phase*3.4+t*.6)+.28*n.r;
    luminous*=.55+.58*smoothstep(-.18,.54,abs(x));
    float warmth=smoothstep(-.75,.65,sin(3.2*fold+1.6*phase-t*.19)+n.r);
    vec3 moonlight=mix(vec3(.58,.94,.79),vec3(1.,.867,.675),warmth);
    vec3 rays=moonlight*(.085*broad+.14*glow+.55*strands*ribbons);
    vec3 edge=mix(vec3(.953,.975,.876),vec3(1.,.873,.668),warmth);
    rays+=edge*(.091*g((below-.008)/(.016+phase*.017))*(.5+strands));
    return rays*max(.04,luminous);
}

void main(){
    vec2 p=vec2((uv0.x-.5)*aspect,1.-uv0.y);
    float t=time*.008;
    float horizon=.456+climb*.202+depth*.031;
    float x=p.x+.27*slide;
    float u=.055*t+x;
    float coarse=haze(vec2(u*.57,.4+t*.08));
    float d=horizon-p.y-.028*x*x+.016*coarse;
    float mist=haze(vec2(.61*u,.32+1.82*d));
    float drift=haze(vec2(1.09*x+.19*t,.17+5.*d));
    float ripples=texture2D(veil,vec2(1.34*x-.11*t,12.*d+.26)).b-.5;
    float height=d+.021*drift+.008*ripples;
    float fog=g(height/.126)*(.42+.47*mist+.24*coarse)
             +g(height/.039)*(.35+drift*.72+ripples*.52)
             +g((height+.004)/.013)*(.16+.27*mist+.26*coarse);
    fog*=.75+.21*cos(4.4*x-.08*time)+.27*coarse;
    vec3 champagne=vec3(1.,.848,.63);
    vec3 pearl=vec3(.795,.882,.83);
    vec3 sky=mix(pearl,champagne,smoothstep(-.14,.20,coarse+.22*mist));
    vec3 light=sky*max(.0,fog)*.138;
    vec2 alt=vec2(p.x,p.y-.079*climb-.014*depth);
    light+=silk(alt,0.,.61)*.35;
    light+=silk(alt*.976+vec2(.112,.097),1.,1.)*.23;
    // 远方的云气随镜头轻摆，近处的雾散得更快。
    float high=haze(vec2(.37*x+t*.15,p.y*.455));
    float low=haze(vec2(.54*(p.x+slide*1.29)+.3*t,p.y*1.65+t*.09));
    light+=pearl*(.03+.032*high)*g((d-.215)/.315);
    light+=champagne*max(0.,low+.11)*.047*g((d+.067)/.104);
    // 主星掠过远方时点亮一小片雾，和星轨共用同一个透视投影。
    float r=length(p-star.xy);
    light+=champagne*(flash*.114*g(r/.46)+star.z*.068*g(r/.238)*fog);
    float vignette=1.-.44*smoothstep(.35,.8,length(vec2(uv0.x-.5,uv0.y-.5)));
    vec3 rgb=light*vignette*exposure;
    float noise=texture2D(veil,gl_FragCoord.xy/256.).a;
    rgb=max(vec3(0.),rgb+(noise-.5)*.007*exposure);
    gl_FragColor=vec4(rgb,min(1.,max(rgb.r,max(rgb.g,rgb.b))*1.16));
}`;

export class Aurora {
    constructor(canvas) {
        this.canvas=canvas;
        canvas.hidden=true;
        const gl=canvas.getContext('webgl2',{
            alpha:true,stencil:false,depth:false,antialias:false,premultipliedAlpha:true
        });
        if(!gl)return;
        this.renderer=new THREE.WebGLRenderer({canvas,context:gl,alpha:true});
        this.renderer.setClearColor(0,0);
        this.scene=new THREE.Scene();
        this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
        const uniforms=this.uniforms={veil:{value:makeVeil()},star:{value:new THREE.Vector3()}};
        for(const name of ['time','aspect','climb','slide','depth','flash','exposure'])uniforms[name]={value:0};
        const material=new THREE.ShaderMaterial({
            uniforms,fragmentShader,depthTest:false,depthWrite:false,
            vertexShader:`
                varying vec2 uv0;
                void main() {uv0=uv; gl_Position=vec4(position.xy,0.,1.);}
            `
        });
        this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),material));
        this.frame=-Infinity;
    }

    resize(w,h,dpr) {
        if(!this.renderer)return;
        const ratio=Math.min(dpr||1,.86,Math.sqrt(525000/(w*h)));
        this.renderer.setSize(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)),false);
        this.uniforms.aspect.value=Math.max(.88,w/h);
        this.frame=-Infinity;
    }

    draw(t,story,stage) {
        if(!this.renderer)return;
        const gift=story.phase==='gift';
        const s=gift?0:story.clock;
        if(!gift&&(story.phase!=='opening'||s>=11.85)) {
            if(!this.canvas.hidden) {
                this.canvas.hidden=true;
                this.renderer.clear();
                this.frame=-Infinity;
            }
            return;
        }
        const now=gift?t:s;
        const step=gift?1/25:stage?.bloom===false?1/24:1/45;
        if(this.gift===gift&&now>=this.frame&&now-this.frame<step-.001)return;
        this.frame=now;
        this.gift=gift;
        this.canvas.hidden=false;
        const u=this.uniforms;
        const [tilt,yaw]=orbit(s);
        const flight=smooth((s-.55)/1.65);
        const flare=smooth((s-5.06)/.15)*Math.exp(-Math.max(0,s-5.21)*3.2);
        const star=!gift&&stage?.projectPath?.(s);
        if(star)u.star.value.set((star.x/stage.w-.5)*u.aspect.value,star.y/stage.h,
            smooth((s-.6)/.38)*(1-smooth((s-1.6)/.65)));
        else u.star.value.set(0,.475,0);
        // 礼盒前的薄雾较暗。镜头上仰时，远景地平线下沉，前后帷幕侧移量不同。
        u.time.value=t;
        u.climb.value=flight-.15*smooth((s-5.4)/2.8);
        u.depth.value=tilt*3.+Math.sin(flight*Math.PI)*.57;
        u.slide.value=.079*Math.sin(flight*Math.PI*1.6)+.237*yaw;
        u.flash.value=flare;
        u.exposure.value=(.43+.57*smooth((s-.25)/1.36)+.18*flare)*(1-smooth((s-6.35)/5.5));
        this.renderer.render(this.scene,this.camera);
    }
}
