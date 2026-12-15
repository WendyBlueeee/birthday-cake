import { COUNT } from './story.js';

const art = {
    photo:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-5 3 3 4-5 5 6"/>',
    back:'<path d="m10 5-7 7 7 7M3 12h12a6 6 0 0 1 6 6"/>',
    left:'<path d="M15 5l-7 7 7 7"/>',
    right:'<path d="m9 5 7 7-7 7"/>',
    sound:'<path d="M3 9h4l5-4v14l-5-4H3zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.3a9 9 0 0 1 0 13.4"/>',
    mute:'<path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5"/>',
    replay:'<path d="M4.6 8a8.5 8.5 0 1 1-.7 6M4 3.8v5h5"/>',
    home:'<circle cx="12" cy="12" r="7.5"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><circle cx="12" cy="12" r="1.55"/>',
    eye:'<path d="M2 12C7 3 17 3 22 12C17 21 7 21 2 12Z"/><circle cx="12" cy="12" r="3.3"/>',
    eyeClosed:'<path d="M2 12c4 7 15 8 20 0M3 3l18 18M6 7Q16 3 22 12"/>',
    full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
    small:'<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
    video:'<rect x="2.5" y="5.5" width="13.5" height="13" rx="2.4"/><path d="m16 10 5-3v10l-5-3"/>',
    mic:'<rect x="8.5" y="2.3" width="7" height="13" rx="3.5"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>',
    orbit:'<circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="11" ry="3" transform="rotate(-32 12 12)"/>',
    gift:'<path d="M4.5 10v10.5h15V10M12 7v13.5M3 7h18v4H3zM12 7C11 1 5 1 6 4.7 6.5 7 10 7 12 7s5.5 0 6-2.3C19 1 13 1 12 7Z"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    fire:'<path d="M12 2c1 6-6 7-6 13a6 6 0 0 0 12 0q0-5-6-13zm0 12q-5 6 0 7 5-1 0-7z"/>',
    stars:'<path d="M10 3Q10.4 12 18 13Q10.4 14 10 22Q9.6 14 2 13Q9.6 12 10 3ZM18 2v6m-3-3h6"/>',
    zoom:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5M7.5 10.5h6m-3-3v6"/>',
    wind:'<path d="M2 8h11c5 0 5-6 1-6-2 0-3 1-3 2M2 12h17c4 0 4-6 0-6M3 16h10c5 0 5 6 1 6q-3 0-3-2"/>'
};
export const $=id=>document.getElementById(id);
export function icon(btn,key) {
    if(btn.querySelector('svg') && btn.dataset.icon===key) return;
    btn.querySelector('svg')?.remove();
    btn.dataset.icon=key;
    btn.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true">'+art[key]+'</svg>');
}
let noticeTimer;
export function notice(message) {
    clearTimeout(noticeTimer);
    $('toast').textContent=message;
    $('toast').classList.add('visible');
    noticeTimer=setTimeout(()=>$('toast').classList.remove('visible'),3600);
}

const commands={
    open:['打开礼物','gift'],light:['点亮蜡烛','fire'],back:['查看全景','back'],album:['查看照片','photo'],close:['收起照片','close'],right:['上一张','left'],left:['下一张','right'],write:['化作花字','stars'],
    return:['回到蛋糕','orbit'],near:['靠近烛光','zoom'],blow:['吹灭蜡烛','wind'],
    again:['再看一次','replay'],scatter:['散开','stars'],gather:['聚拢','orbit']
};

function button(el,key,disabled=false,caption) {
    el.hidden=!key;
    if(!key)return;
    const [label,symbol]=commands[key];
    el.dataset.action=key;
    el.disabled=disabled;
    el.querySelector('span').textContent=caption||label;
    icon(el,symbol);
}

export class Controls {
    constructor(story,send) {
        this.story=story;
        for(const el of document.querySelectorAll('[data-icon]')) icon(el,el.dataset.icon);
        for(const el of document.querySelectorAll('.group button')) {
            if(!el.hasAttribute('aria-label')) el.setAttribute('aria-label',el.textContent.trim());
            if(!el.title) el.title=el.getAttribute('aria-label');
        }
        $('progress').setAttribute('role','progressbar');
        $('progress').setAttribute('aria-valuemax',String(COUNT));
        $('progress').innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.8Q11 9 18.2 10Q11 11 10 18.2Q9 11 1.8 10Q9 9 10 1.8Z"/></svg>'.repeat(COUNT);
        for(const id of ['primary','alternate','prev','next']) $(id).onclick=e=>send(e.currentTarget.dataset.action);
        $('mode').onclick=()=>send('free');
        $('home').onclick=()=>send('home');
        $('reset').onclick=()=>send('reset');
        $('show').onclick=$('hide').onclick=()=>this.toggle();
        $('keepPreview').onclick=()=>this.togglePreview();
        $('full').hidden=!document.fullscreenEnabled;
        $('full').onclick=async()=>{
            try{
                if(document.fullscreenElement) await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
            } catch {notice('当前浏览器无法进入全屏');}
        };
        document.addEventListener('fullscreenchange',()=>{
            icon($('full'),document.fullscreenElement?'small':'full');
            $('full').title=document.fullscreenElement?'退出全屏':'全屏';
        });
    }
    toggle(hidden=!$('interface').inert) {
        $('interface').inert=hidden;
        $('interface').classList.toggle('hidden',hidden);
        $('preview').inert=hidden;
        $('show').hidden=!hidden;
        this.visibilityRevision=(this.visibilityRevision||0)+1;
    }
    /** 仅切换预览的可见性，不改变媒体流、手势识别或剧情进度。 */
    togglePreview() {
        const preview=$('preview');
        if(preview.hidden)return;
        const keep=preview.classList.toggle('pinned');
        $('keepPreview').setAttribute('aria-checked',String(keep));
    }
    // 隐藏时复用当前主按钮的可用状态，包括点火转位和放烟花期间的锁定。
    get tapAction() {
        const primary=$('primary');
        if(!$('interface').inert || primary.hidden || primary.disabled)return null;
        return primary.dataset.action;
    }
    refresh() {
        const s=this.story,p=s.phase;
        const showEnd=p==='final'&&s.elapsed>2.25;
        const key=[p,s.lit,s.armed,s.canBlow,s.free,$('preview').hidden,s.direction,s.spread===1,s.photos,s.index,showEnd].join('/');
        if(key===this.last) return;
        this.last=key;
        document.body.dataset.phase=p;
        document.body.dataset.lit=s.lit;
        document.body.dataset.free=String(s.free);
        $('mode').hidden=!s.scenic;
        $('mode').disabled=!!s.direction;
        const mode=s.free?'退出观赏':'自由观赏';
        $('mode').querySelector('span').textContent=mode;
        $('mode').setAttribute('aria-label',mode);
        $('mode').title=mode;
        $('home').disabled=!s.rotatable;
        $('progress').hidden=!['lighting','turn','ready','wish'].includes(p);
        $('progress').setAttribute('aria-valuenow',String(s.lit));
        $('progress').setAttribute('aria-label',(p==='wish'?'还亮着 ':'已点亮 ')+s.lit+' / '+COUNT);
        [...$('progress').children].forEach((el,i)=>{
            el.setAttribute('class',i<s.lit?'on':i===s.lit?'next':'');
        });
        let hint='',cmd,extra,caption,locked=false;
        if(s.free){
            hint='张掌散开，握拳聚拢';
            cmd=(s.spread===1 || s.direction>0)?'gather':'scatter';
            locked=!!s.direction;
        } else if(p==='gift'){
            hint='张开手掌';cmd='open';
        } else if(s.scenic){
            if(p==='admire'){
                hint='握拳后张掌，靠近许愿';cmd='near';caption='靠近许愿';
            } else if(s.lit===COUNT){
                hint='张开手掌，化作花字';cmd='write';
            } else {
                hint='握拳后张掌，靠近烛光';cmd='near';
            }
            if(s.photos)extra='album';
        } else if(p==='album'){
            hint=(s.index+1)+'  /  '+s.photos;
            cmd='close';
        } else if(p==='lighting'||p==='turn'){
            locked=p==='turn';
            hint=locked?(s.lit===COUNT?'八根蜡烛已点亮':'正在转向下一根'):
                s.armed?'拇指向前按下':s.lit?'再竖起拇指，向前按下':'竖起拇指，向前按下';
            cmd='light';extra='back';caption='点亮第 '+(locked?s.lit:s.lit+1)+' 根';
        } else if(p==='ready'){
            hint='张开手掌，化作花字';cmd='write';extra='back';
        } else if(p==='letters'){
            hint='握拳，回到蛋糕';cmd='return';
        } else if(p==='wish'){
            hint='挥一次手，熄灭一根';cmd='blow';locked=!s.canBlow;
            caption='吹灭第 '+(COUNT-s.lit+1)+' 根';
        } else if(showEnd) cmd='again';
        if(extra==='album') $('alternate').title='食指画圈，放大照片';
        else $('alternate').removeAttribute('title');
        const flip=p==='album'&&s.photos>1;
        button($('prev'),flip?'right':null);
        button($('next'),flip?'left':null);
        $('tip').hidden=!(s.photos && !s.free && (s.scenic||p==='album'));
        $('tip').classList.toggle('camera-on',!$('preview').hidden);
        $('tip').textContent=p==='album'?'食指横滑切换，画圈收起':'食指画圈，查看照片';
        $('hint').textContent=hint;
        $('prompt').hidden=!hint;
        $('guide').classList.toggle('fade',!cmd);
        button($('primary'),cmd,locked,caption);
        button($('alternate'),extra,locked);
    }
}

/** 指针捕获统一处理拖动与双指捏合，双指松开后保留另一根手指作为旋转起点。 */
export function bindView(canvas,stage,story,send,ui) {
    const touches=new Map();
    let swipe=null,tap=null;
    const clearTap=()=>{tap=null;};
    const outsideTap=e=>Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>tap.limit;
    // 仅在按下、抬起都属于同一操作时推进。轨迹中途越界后即使回到原点也视为拖动。
    window.addEventListener('pointerdown',clearTap,true);
    window.addEventListener('blur',clearTap);
    document.addEventListener('visibilitychange',clearTap);
    document.addEventListener('fullscreenchange',clearTap);
    canvas.addEventListener('pointerdown',e=>{
        const action=ui.tapAction;
        if(!action||!e.isPrimary||e.button!==0||touches.size)return;
        canvas.setPointerCapture(e.pointerId);
        tap={id:e.pointerId,x:e.clientX,y:e.clientY,limit:e.pointerType==='touch'?11:6,
            start:e.timeStamp,phase:story.phase,lit:story.lit,action,revision:ui.visibilityRevision};
    });
    canvas.addEventListener('pointermove',e=>{
        if(tap?.id===e.pointerId&&outsideTap(e))clearTap();
    });
    canvas.addEventListener('pointerup',e=>{
        if(tap?.id!==e.pointerId)return;
        const hit=tap;
        const valid=!outsideTap(e)&&e.timeStamp-hit.start<=420&&e.button===0&&
            hit.phase===story.phase&&hit.lit===story.lit&&hit.action===ui.tapAction&&
            hit.revision===ui.visibilityRevision;
        clearTap();
        if(valid)send(hit.action);
    });
    for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{
        if(tap?.id===e.pointerId)clearTap();
        if(swipe?.id===e.pointerId)swipe=null;
    });
    canvas.addEventListener('pointerdown',e=>{
        if(story.phase!=='album'||e.button!==0||!e.isPrimary)return;
        canvas.setPointerCapture(e.pointerId);
        swipe={id:e.pointerId,x:e.clientX,y:e.clientY};
    });
    canvas.addEventListener('pointerup',e=>{
        if(!swipe||swipe.id!==e.pointerId)return;
        const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
        swipe=null;
        if(story.phase==='album' && Math.abs(dx)>Math.max(32,Math.abs(dy)*1.25))send(dx<0?'left':'right');
    });
    const distance=()=>{
        const [a,b]=[...touches.values()];
        return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
    };
    canvas.addEventListener('pointerdown',e=>{
        if(e.button!==0||!story.rotatable)return;
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add('drag');
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    });
    canvas.addEventListener('pointermove',e=>{
        const old=touches.get(e.pointerId);
        if(!old||!story.rotatable)return;
        const prev=distance();
        touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
        if(touches.size>1) {
            if(prev>1&&distance()>1) stage.zoom(Math.log(distance()/prev),story);
        } else {
            const rate=4.25/Math.min(innerWidth,innerHeight);
            stage.rotate((e.clientX-old.x)*rate,(e.clientY-old.y)*rate);
        }
    });
    const up=e=>{touches.delete(e.pointerId); if(!touches.size)canvas.classList.remove('drag');};
    for(const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,up);
    canvas.addEventListener('wheel',e=>{
        clearTap();
        e.preventDefault();
        if(story.rotatable) stage.zoom(-e.deltaY*(e.deltaMode===1?.039:.00155),story);
    },{passive:false});
    window.addEventListener('keydown',e=>{
        if(e.ctrlKey||e.altKey||e.metaKey)return;
        if(e.code==='KeyH' && !e.repeat) return ui.toggle();
        if(e.code==='KeyV' && !e.repeat) return ui.togglePreview();
        if(e.code==='KeyF' && !e.repeat) return $('full').click();
        if(story.phase==='album'&&!e.repeat){
            if(e.code==='Escape')return send('close');
            if(e.key==='ArrowRight')return send('left');
            if(e.key==='ArrowLeft')return send('right');
        }
        if(e.code==='Escape')return ui.toggle(false);
        if(e.code==='KeyR' && !e.repeat) return send('home');
        if(e.code==='Space' && !e.repeat && e.target.tagName!=='BUTTON') {
            e.preventDefault();
            return $('primary').hidden?undefined:$('primary').click();
        }
        if(!story.rotatable)return;
        const dx=(e.key==='ArrowRight')-(e.key==='ArrowLeft');
        const dy=(e.key==='ArrowDown')-(e.key==='ArrowUp');
        if(dx||dy){e.preventDefault();stage.rotate(dx*.16,dy*.12);}
        if(e.key==='+'||e.key==='=') stage.zoom(.16,story);
        if(e.key==='-') stage.zoom(-.16,story);
    });
}
