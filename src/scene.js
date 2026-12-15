import * as THREE from 'three';
import { BODY, WAX, TOTAL, createCloud, tipPosition } from './shapes.js';
import { sampleLetters } from './ink.js';
import { arrange, sampleSalutation } from './salutation.js';
import { starPath, orbit, SKY_Z } from './path.js';
import { COUNT,DURATION,clamp,smooth } from './story.js';
import trajectories from './trajectory.glsl?raw';
import vertexTemplate from './dust.vert.glsl?raw';
import fragmentShader from './dust.frag.glsl?raw';

const vertexShader=vertexTemplate.replace('// @trajectory',trajectories);
function matrix(pitch,yaw) {
    return new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch,yaw,0,'XYZ')));
}

const viewHeight = 8;
const distance = 11;
const field = 360/Math.PI * Math.atan(viewHeight/(2*distance));
const tips = Array.from({length:COUNT},(_,i)=>new THREE.Vector3(...tipPosition(i)));

export class Stage {
    constructor(canvas) {
        this.canvas=canvas;
        this.renderer=new THREE.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'});
        this.renderer.setClearColor(0,1);
        this.scene=new THREE.Scene();
        this.camera=new THREE.PerspectiveCamera(field,1,.1,80);
        this.camera.position.z=distance;
        this.camera.updateMatrixWorld();
        const u=this.uniforms={};
        const defaults={orientation:matrix(.4,0),ringView:matrix(.4,0),giftOrientation:matrix(.32,-.54),
            nearView:0,finishTime:-1,pageFormat:new THREE.Vector4(),
            time:0,scale:1,sizeUnit:1,lift:.15,pivot:0,spread:0,opening:0,lettering:0,ending:-1,
            textWidth:9,aspect:1,litCount:0,drift:0,starHead:new THREE.Vector3(),flight:matrix(0,0),pathScale:1,inkTime:-2,comeback:0,withPhotos:0,charge:0};
        for (const [name,value] of Object.entries(defaults)) u[name]={value};
        this.ink=sampleLetters();
        this.geometry=createCloud(this.ink);
        const targets=sampleSalutation(TOTAL);
        this.geometry.setAttribute('blessing',new THREE.BufferAttribute(targets,4));
        this.material=new THREE.ShaderMaterial({
            uniforms:u,vertexShader,fragmentShader,transparent:true,
            blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false
        });
        this.cloud=new THREE.Points(this.geometry,this.material);
        this.cloud.frustumCulled=false;
        this.scene.add(this.cloud);
        // 同一张点云纹理的不同分辨率提供极淡的辉光，保留原始细粒边缘。
        this.dustMap=new THREE.WebGLRenderTarget(1,1,{
            depthBuffer:false,stencilBuffer:false,generateMipmaps:true,
            minFilter:THREE.LinearMipmapLinearFilter
        });
        this.composite=new THREE.Scene();
        this.screen=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
        this.glow=new THREE.ShaderMaterial({
            depthTest:false, depthWrite:false,
            uniforms:{dust:{value:this.dustMap.texture},radius:{value:0}},
            vertexShader:`
                varying vec2 vUv;
                void main() {vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
            `,
            fragmentShader:`
                varying vec2 vUv;
                uniform sampler2D dust;
                uniform float radius;
                void main() {
                    vec3 core=textureLod(dust,vUv,0.).rgb;
                    vec3 bloom=textureLod(dust,vUv,1.9+radius).rgb*.26
                        + textureLod(dust,vUv,3.8+radius).rgb*.24
                        + textureLod(dust,vUv,5.2+radius).rgb*.13;
                    gl_FragColor=vec4(core+bloom*vec3(1.,.945,.84),1.);
                }`
        });
        this.composite.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.glow));
        this.bloom=true;
        this.reset(true);
    }
    reset(immediate=false) {
        this.target={pitch:.422,yaw:0,zoom:1};
        if(immediate) this.view={...this.target};
    }
    resize(w,h,dpr) {
        this.w=w;this.h=h;this.dpr=dpr;
        this.camera.aspect=w/h;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w,h,false);
        this.dustMap.setSize(Math.floor(w*dpr),Math.floor(h*dpr));
        this.glow.uniforms.radius.value=Math.log2(Math.max(.68,h*dpr/800));
        this.uniforms.aspect.value=w/h;
        this.layout=arrange(w/h);
        this.uniforms.pageFormat.value.fromArray(this.layout);
    }
    rotate(dx,dy) {
        this.target.yaw+=dx;
        this.target.pitch=clamp(this.target.pitch+dy,-1.53,1.53);
    }
    zoom(delta,story) {
        const gift=story.phase==='gift';
        this.target.zoom=clamp(this.target.zoom*Math.exp(delta),.63,gift?1.54:3.25);
        if(!gift && this.target.zoom>1.55 && delta>0) this.target.pitch=.60;
    }
    update(story,dt,time) {
        const {phase,clock:elapsed,progress}=story;
        const u=this.uniforms;
        const k=1-Math.exp(-dt*7.3);
        for(const key of ['pitch','yaw','zoom'])this.view[key]+=(this.target[key]-this.view[key])*k;
        const view=this.view;
        const gift=phase==='gift',start=phase==='opening';
        const gather=phase==='gathering'||phase==='final';
        const finishTime=phase==='final'?DURATION.gathering+elapsed:gather?elapsed:-1;
        const blast=phase==='fireworks'||gather;
        let close=0;
        if(['lighting','turn','ready','wish'].includes(phase))close=1;
        if(phase==='blowing')close=1-smooth((elapsed-1.22)/1.03);
        if(phase==='approach'||phase==='wishing')close=smooth(progress);
        if(phase==='retreat')close=1-smooth(progress);
        if(phase==='spin' && story.fromClose)close=1-smooth(elapsed/.94);

        const first=gift?1:start?1-smooth((elapsed-.56)/1.5):0;
        const aspect=this.w/this.h;
        const fit=Math.min(1,aspect*(1.15+.49*first));
        const lockedFit=Math.min(1,aspect*1.33);
        const returning=phase==='returning';
        const writing=phase==='writing';
        const letters=phase==='letters'||returning?6:writing?elapsed:0;
        const form=returning?1-smooth(progress/.5):smooth(letters/1.53);
        const charge=phase==='spin'?smooth((elapsed-DURATION.spin+.31)/.31):writing?1-smooth(elapsed/.38):0;
        const zoom=view.zoom+(2.46-view.zoom)*close;
        const scale=(fit+(lockedFit-fit)*close)*zoom*(1.08-.08*first+.075*charge);
        const autoZoom=smooth((zoom-1.10)/1.36);
        const pivot=gift?0:1.13*autoZoom;
        const lens=start?smooth((elapsed-.56)/.38)*(1-smooth((elapsed-5.15)/1.42)):0;
        const lift=.156-.098*autoZoom-.115*lens;
        const fade=Math.max(.93*autoZoom*(1-form),.65*smooth(story.spread));
        if(this.fade!==fade){
            this.canvas.style.setProperty('--fade',String(fade));
            this.fade=fade;
        }
        // 在世界坐标中转动整个已长成的模型，螺旋前缘再独立绕轴上升。
        const spin=start?Math.PI*2/3*(smooth((elapsed-6.22)/5.63)-1):0;
        const yaw=view.yaw*(1-close)+spin;
        const pitch=view.pitch*(1-close)+.637*close;
        u.orientation.value=matrix(pitch,yaw+story.angle);
        u.ringView.value=matrix(pitch,yaw+(phase==='spin'?story.angle:0));
        u.nearView.value=close;
        u.giftOrientation.value=matrix(view.pitch-.116,-.52+view.yaw+.145*Math.sin(time*.4));
        u.scale.value=scale;
        u.time.value=time;
        u.pivot.value=pivot;
        u.lift.value=(lift-.044*form)*(1-smooth(finishTime/1.12));
        u.drift.value=.046*Math.sin(time*1.28);
        u.spread.value=smooth(story.spread);
        u.opening.value=gift?0:start?elapsed:12;
        u.pathScale.value=Math.min(1.12,aspect*1.20);
        u.flight.value=matrix(...orbit(u.opening.value));
        u.starHead.value.copy(this.pathPosition(u.opening.value));
        u.lettering.value=letters;
        u.inkTime.value=letters-1.49;
        u.comeback.value=returning?progress:0;
        u.withPhotos.value=story.photos>0?1:0;
        u.charge.value=charge;
        // 压缩整段烟花的时间而不截断最后一轮。汇聚从余烬当下的位置开始。
        u.ending.value=blast?(gather?8.6+Math.min(5.5,finishTime)*.52:8.6*progress):-1;
        u.finishTime.value=finishTime;
        u.litCount.value=story.lit;
        u.textWidth.value=Math.min(aspect*6.92,11.36);
        const baseSize=this.h/780*scale*(1-.15*autoZoom);
        const titleSize=this.h/780*(u.textWidth.value/10.45);
        u.sizeUnit.value=this.dpr*clamp(baseSize+(titleSize-baseSize)*form,.38,2.4);
        const echo=phase==='fireworks'||(start&&elapsed>5.15&&elapsed<6.56)||(writing&&elapsed<1.37);
        this.geometry.instanceCount=echo?(this.bloom?4:2):1;
        this.cloud.visible=true;
        const glow=this.cloud.visible && this.bloom;
        if(glow)this.renderer.setRenderTarget(this.dustMap);
        this.renderer.render(this.scene,this.camera);
        const points=this.renderer.info.render.points;
        if(glow){
            this.renderer.setRenderTarget(null);
            this.renderer.render(this.composite,this.screen);
        }
        // 记录真实发出的 draw 数量。蛋糕单独占用顶点 0..BODY-1。
        const count=String(points);
        if(this.canvas.dataset.points!==count) this.canvas.dataset.points=count;
        const stable=story.stableCake||phase==='spin';
        const body=String(stable&&points===TOTAL?BODY:0);
        if(this.canvas.dataset.cakePoints!==body) {
            this.canvas.dataset.cakePoints=body;
            this.canvas.dataset.candlePoints=String(stable?WAX:0);
        }
        this.scale=scale;
        this.lettering=returning?1-smooth((progress-.48)/.40):letters;
    }
    pathPosition(second){
        const u=this.uniforms;
        const p=new THREE.Vector3(...starPath(second));
        p.z-=SKY_Z;
        p.applyMatrix3(u.flight.value);
        p.z+=SKY_Z;
        p.x*=u.pathScale.value;
        p.y*=u.pathScale.value;
        return p;
    }
    projectPath(second){
        const p=this.pathPosition(second);
        const zoom=distance/(distance-p.z);
        p.project(this.camera);
        return {x:(1+p.x)*this.w/2,y:(1-p.y-this.uniforms.lift.value)*this.h/2,zoom};
    }
    /** 与着色器共享旋转、缩放和镜头偏移，火焰保持贴合每个三维烛芯。 */
    projectTip(i) {return this.project(...tips[i].toArray());}
    project(x,y,z){
        const u=this.uniforms;
        const p=new THREE.Vector3(x,y,z);
        p.y-=u.pivot.value;
        p.applyMatrix3(u.orientation.value).multiplyScalar(u.scale.value);
        const pixel=this.h/8*u.scale.value*distance/(distance-p.z);
        z=p.z;
        p.project(this.camera);
        return { x:(p.x+1)*this.w/2, y:(1-p.y-u.lift.value)*this.h/2, pixel,z };
    }
}
