import './style.css';
import { Story, GREETING, clamp } from './story.js';
import { Photos } from './photos.js';
import { Stage } from './scene.js';
import { LightLayer } from './light.js';
import { Aurora } from './aurora.js';
import { HandCamera } from './gestures.js';
import { BreathSensor } from './breath.js';
import { BirthdayAudio } from './audio.js';
import { Controls, bindView, notice, $, icon } from './controls.js';

async function boot() {
    await document.fonts.load('400 120px Pinyon','Happy Birthday');
    const story=new Story();
    const stage=new Stage($('cloud'));
    const photos=new Photos($('photos'));
    const light=new LightLayer($('sky'),$('lights'));
    const aurora=new Aurora($('aurora'));
    const audio=new BirthdayAudio($('music'),showMusic,notice);
    const ui=new Controls(story,send);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const words=GREETING.split(/(?<=！)/u);
    for(const text of words) {
        const span=document.createElement('span');
        span.textContent=text;
        $('conclusion').append(span);
    }
    $('conclusion').hidden=true;
    let lastHand=null;
    const camera=new HandCamera({
        video:document.querySelector('video'),overlay:$('skeleton'),
        onEvent:handEvent,onState:(state,msg)=>deviceState('camera',state,msg)
    });
    const mic=new BreathSensor({
        onBlow:()=>{if(story.canBlow)send('blow');},
        onState:(state,msg)=>deviceState('mic',state,msg),
        onLevel:value=>$('mic').style.setProperty('--level',value)
    });
    function deviceState(id,state,message) {
        const el=$(id),video=id==='camera',label=video?'摄像头':'麦克风';
        const enabled=state==='on'||state==='starting';
        el.setAttribute('aria-pressed',String(enabled));
        el.title=(enabled?'关闭':'开启')+label;
        el.setAttribute('aria-label',el.title);
        el.querySelector('span').textContent=state==='starting'?'启动中…':(!video&&!enabled?'麦克风':el.title);
        if(video) {
            $('preview').hidden=state!=='on';
            if(!enabled) {story.armed=false;lastHand=null;}
        }
        if(message) notice(message);
        else if(!video&&state==='on') notice('请先安静半秒，在烛光前轻轻吹气');
    }
    $('camera').onclick=()=>{
        if(camera.starting||camera.active)return camera.stop();
        audio.prepare();
        camera.start();
    };
    $('stop').onclick=()=>camera.stop();
    $('mic').onclick=()=>mic.session?mic.stop():mic.start();
    $('audio').onclick=()=>audio.setEnabled(!audio.enabled);
    function showMusic(enabled) {
        $('audio').setAttribute('aria-pressed',String(enabled));
        $('audio').querySelector('span').textContent=enabled?'音乐':'静音';
        $('audio').title=enabled?'关闭音乐':'打开音乐';
        icon($('audio'),enabled?'sound':'mute');
    }

    let elapsed=0,previous=null,frameId=0,prevPhase='gift';
    function phaseChange() {
        const p=story.phase;
        camera.setMode(story.mode);
        if(prevPhase===p)return;
        lastHand=null;
        prevPhase=p;
        if(p==='opening') {
            audio.open();
            stage.reset();
        } else if(p==='approach'||p==='spin'||p==='wishing'){
            stage.reset();
        } else if(p==='writing'||p==='returning'){
            stage.reset(true);
        } else if(p==='blowing'){
            camera.stop();
            mic.stop();
        } else if(p==='final') {
            $('conclusion').hidden=false;
        }
    }
    function send(cmd) {
        const p=story.phase;
        if(cmd==='home'){if(story.rotatable)stage.reset();return;}
        if(story.scenic&&photos.busy&&cmd!=='reset')return;
        if(cmd==='album'&&(!story.scenic||story.free||!photos.open()))return;
        if(cmd==='close'&&(p!=='album'||!photos.close()))return;
        if(cmd==='left'||cmd==='right'){
            if(p==='album')photos.slide(cmd==='left'?-1:1);
            return;
        }
        if(cmd==='reset'||cmd==='again') {
            camera.stop();mic.stop();
            audio.reset();photos.reset();
            stage.reset(true);
            $('conclusion').hidden=true;
            $('toast').classList.remove('visible');
            elapsed=0;
            lastHand=null;
        }
        if(story.action(cmd))phaseChange();
        ui.refresh();
    }
    function handEvent(event) {
        if(document.hidden)return;
        if(photos.busy)return;
        if(event.type==='circle')return send(story.phase==='album'?'close':'album');
        if(event.type==='left'||event.type==='right')return send(event.type);
        if(event.type==='move') {
            const now=performance.now();
            if(lastHand&&now-lastHand.now<260&&story.scenic) {
                const dx=event.x-lastHand.x,dy=event.y-lastHand.y;
                if(Math.abs(dx)+Math.abs(dy)<.155) {
                    const gain=4.15;
                    stage.rotate(dx*gain,dy*gain*.67);
                }
            }
            lastHand={x:event.x,y:event.y,now};
        } else {
            story.gesture(event);
            phaseChange();
            ui.refresh();
        }
    }
    bindView($('cloud'),stage,story,send,ui);
    let compact=false,slow=0;
    function size() {
        const dpr=clamp(devicePixelRatio||1,1,compact?1.18:2);
        for(const target of [stage,light,aurora,photos]) target.resize(innerWidth,innerHeight,dpr);
    }
    size();
    window.addEventListener('resize',size);
    function render(ms) {
        if(document.hidden)return;
        const dt=previous===null?0:clamp((ms-previous)*.001,0,.15);
        previous=ms;
        // 连续低帧率先减少远景与多级辉光开销，保留完整蛋糕和蜡烛采样。
        if(!compact && dt>0 && dt<.12){
            slow=clamp(slow+(dt>.041?dt:-dt*.7),0,3);
            if(slow>2.25){
                compact=light.compact=true;
                stage.bloom=false;
                size();
            }
        }
        elapsed+=dt;
        story.update(dt);
        phaseChange();
        const t=reduced.matches?0:elapsed;
        stage.update(story,dt,t);
        aurora.draw(t,story,stage);
        light.draw(t,stage,story);
        if(photos.count){
            photos.draw(t,dt,stage,story);
            story.index=photos.index;
        }
        ui.refresh();
        frameId=requestAnimationFrame(render);
    }
    document.addEventListener('visibilitychange',()=>{
        audio.setHidden(document.hidden);
        cancelAnimationFrame(frameId);
        previous=null;
        if(!document.hidden)frameId=requestAnimationFrame(render);
    });
    window.addEventListener('pagehide',()=>{camera.stop();mic.stop();audio.setHidden(true);});
    window.addEventListener('pageshow',()=>audio.setHidden(document.hidden));
    $('cloud').addEventListener('webglcontextlost',()=>notice('图形渲染已中断，正在等待浏览器恢复'));
    $('loading').hidden=true;
    document.body.classList.add('loaded');
    render(performance.now());
    photos.load().then(count=>{story.photos=count;});
}
boot().catch(error=>{
    console.error(error);
    $('loading').hidden=false;
    $('loading').textContent='星空未能加载。请用支持 WebGL 2 的浏览器打开本地预览地址。';
});
