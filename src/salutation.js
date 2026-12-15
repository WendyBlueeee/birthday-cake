import {bands, inscription} from './brush.js';
import {GREETING, clamp, smooth} from './story.js';
import {seeded} from './shapes.js';

const split=GREETING.indexOf('！')+1;
const pause=.37;
const width=[0,0];
let time=0;
const letters=[...GREETING].map((letter,i)=>{
    const row=i<split?0:1;
    const mark=letter==='！'||letter==='，';
    const step=mark?.41:.98;
    const duration=mark?.14:.245;
    if(i===split)time+=pause;
    const item={row,step,duration,mark,start:time,x:width[row]+step*.5};
    width[row]+=step;
    time+=duration;
    return item;
});
export const LAST_STROKE=time;
for(const item of letters)item.x-=width[item.row]/2;

/** 两行各自居中，按较长的第二行限制字号，旋转屏幕时仍保持原有断句。 */
export function arrange(aspect){
    const em=Math.min(.99,aspect*7.26/Math.max(...width));
    return [0,0,.80,em];
}

// 星芒从左向右扫过每个字，略微提按。两行之间抬笔弧行。
function tip(item,u,layout){
    const {row,step,x,mark}=item;
    const v=.5-.5*Math.cos(Math.PI*u);
    const y=(mark?.264:.183)*Math.sin(u*Math.PI*2)+Math.sin(u*Math.PI)*(mark?-.08:.066*Math.cos(x*3.1));
    return [(layout[row]+x+(v-.5)*step)*layout[3],
        (layout[2]*(1-2*row)+y)*layout[3]];
}

export function tipAt(t,layout){
    for(let i=0;i<letters.length;i++){
        const a=letters[i];
        if(t<a.start && i>0){
            const b=letters[i-1];
            const u=clamp((t-a.start+pause)/pause);
            // 先离开上一行，沿行间留白滑向下一句，避开已经写好的笔画。
            const f=smooth((u-.1)/.8);
            const drop=(1-(1-2*u)**3)*.5;
            const left=tip(b,1,layout),right=tip(a,0,layout);
            return [left[0]+(right[0]-left[0])*f,left[1]+(right[1]-left[1])*drop];
        }
        if(t<=a.start+a.duration)return tip(a,clamp((t-a.start)/a.duration),layout);
    }
    return tip(letters.at(-1),1,layout);
}

/** 仅生成落点和到达时间。运动粒子来自原始蛋糕和最后一轮烟花。 */
export function sampleSalutation(total){
    if(inscription!==GREETING || bands.length!==letters.length)throw Error('祝福与行书采样不匹配');
    const rng=seeded(7081);
    const strokes=[];
    let pixels=0;
    for(const [i,[min,max,,,bits]] of bands.entries()){
        const raw=atob(bits);
        const mid=(min+max)/2;
        for(let k=0;k<raw.length;k+=3){
            const y=raw.charCodeAt(k),x=raw.charCodeAt(k+1);
            pixels+=raw.charCodeAt(k+2)-x;
            strokes.push({x,y,mid,item:letters[i],until:pixels});
        }
    }
    const result=new Float32Array(4*total);
    // 分层采样保证标点与细笔画不断裂。置换后每朵烟花都能落到各个字上。
    let cursor=0;
    const order=Uint32Array.from({length:total},(_,j)=>j);
    for(let i=0;i<total;i++){
        const j=i+Math.floor(rng()*(total-i)), dst=order[j];
        order[j]=order[i];
        const px=(i+rng())*pixels/total;
        while(strokes[cursor].until<=px)cursor++;
        const {x,y,mid,item}=strokes[cursor];
        const dy=(129-y-rng())/200;
        const dx=(x+px-(cursor?strokes[cursor-1].until:0)-mid)/200+.105*dy;
        const noise=.002+.068*rng()**24;
        const lead=clamp(.5+(dx-dy*(item.mark?.58:.19))/item.step);
        result[4*dst]=item.x+dx+noise*(rng()+rng()-1);
        result[4*dst+1]=dy+noise*(rng()+rng()-1);
        result[4*dst+2]=item.row;
        result[4*dst+3]=item.start+item.duration*lead+.061*rng()**2;
    }
    return result;
}
