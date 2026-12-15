export const COUNT=8;
export const STEP=2*Math.PI/COUNT;
export const DURATION = Object.freeze({
    opening:13.41, approach:1.04, turn:.60, retreat:1, spin:5.12, writing:5.86,
    returning:2.55, wishing:1.04, blowing:2.25, fireworks:8.2, gathering:5.50
});
const next = {opening:'overview',approach:'lighting',retreat:'overview',spin:'writing',
    writing:'letters',returning:'admire',wishing:'wish',blowing:'fireworks',
    fireworks:'gathering',gathering:'final'};
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = x => { x = clamp(x); return x*x*(3-2*x); };
export const GREETING = '生日快乐，甘明星！愿热爱有价，自由无价！';
// 仅防止同一动作被摄像头、触控和麦克风重复计数，下一根不用等余烟消失。
export const BLOW_GAP = .13;

/** 把实际播放秒数映射到星光曲线和着色器共用的关键帧，所有场景层保持同步。 */
export function openingTime(t){
    if(t<=2.2)return t;
    if(t<=4.36)return 2.2+(t-2.2)*2.64/2.16;
    if(t<=5.89)return t+.48;
    return 6.37+(t-5.89)*5.48/(DURATION.opening-5.89);
}

/** 单一时间轴。按钮与识别事件都通过 action 进入，转场时不排队保存输入。 */
export class Story {
    constructor() {this.photos=0;this.reset();}
    reset() {
        this.lit=0;
        this.free=this.leaveAfter=this.fromClose=false;
        this.spread=this.direction=this.angle=this.wind=0;
        this.lastLit=-1;
        this.ignition=10;
        this.extinguished=Array(COUNT).fill(10);
        this.breeze=Array(COUNT).fill(0);
        this.albumOrigin='overview';
        this.enter('gift');
    }
    enter(phase) {
        this.phase=phase;
        this.elapsed=0;
        this.armed=false;
        return true;
    }
    get scenic(){return this.phase==='overview'||this.phase==='admire';}
    get stableCake(){return this.scenic||['lighting','turn','ready','wish','album'].includes(this.phase);}
    get rotatable(){return this.scenic||this.phase==='gift';}
    get clock(){return this.phase==='opening'?openingTime(this.elapsed):this.elapsed;}
    get canBlow(){
        return this.phase==='wish' && this.lit>0 &&
            (this.lit===COUNT || this.extinguished[this.lit]>=BLOW_GAP);
    }
    get progress(){return clamp(this.elapsed/(DURATION[this.phase]||1));}
    get mode(){
        if(this.free)return 'free';
        if(this.phase==='turn')return 'off';
        return this.stableCake||['gift','letters'].includes(this.phase)?this.phase:'off';
    }
    action(cmd) {
        if(cmd==='reset'){this.reset();return true;}
        if(cmd==='free' && this.scenic && !this.direction){
            if(this.free && this.spread>0){
                this.leaveAfter=true;
                this.direction=-1;
            }else this.free=!this.free;
            return true;
        }
        if(this.free){
            if(this.direction)return false;
            if(cmd==='scatter' && this.spread===0)this.direction=1;
            else if(cmd==='gather' && this.spread===1)this.direction=-1;
            else return false;
            return true;
        }
        const p=this.phase;
        if(cmd==='album' && this.scenic && this.photos>0){
            this.albumOrigin=p;
            return this.enter('album');
        }
        if(cmd==='write' && this.lit===COUNT && (p==='ready'||p==='overview')){
            this.fromClose=p==='ready';
            return this.enter('spin');
        }
        if(cmd==='back' && (p==='lighting'||p==='ready'))return this.enter('retreat');
        switch(p) {
            case 'gift': return cmd==='open' && this.enter('opening');
            case 'overview':return cmd==='near' && this.lit<COUNT && this.enter('approach');
            case 'admire':return cmd==='near' && this.enter('wishing');
            case 'album':return cmd==='close' && this.enter(this.albumOrigin);
            case 'lighting':
                if(cmd!=='light'||this.lit>=COUNT)return false;
                this.lastLit=this.lit++;
                this.ignition=0;
                return this.enter('turn');
            case 'letters':return cmd==='return' && this.enter('returning');
            case 'wish':
                if(cmd!=='blow'||!this.canBlow)return false;
                // 从最后点亮的烛芯倒序熄灭。每根余烟有独立时钟和风向。
                this.lit--;
                this.extinguished[this.lit]=0;
                this.breeze[this.lit]=Math.sign(this.wind)||1;
                if(this.lit===0)this.enter('blowing');
                return true;
            case 'final':return cmd==='again' && this.action('reset');
            default:return false;
        }
    }
    gesture({type,from,value}) {
        if(this.free){
            return type==='open'?this.action('scatter'):type==='fist'&&this.action('gather');
        }
        const p=this.phase;
        if(type==='open'){
            if(p==='gift')return this.action('open');
            if(p==='ready'||p==='overview'&&this.lit===COUNT)return this.action('write');
            if(from==='fist' && this.scenic)return this.action('near');
        }
        if(type==='fist' && p==='letters')return this.action('return');
        if(type==='fist' && from==='open' && p==='lighting')return this.action('back');
        if(p==='lighting'){
            if(type==='thumb')this.armed=true;
            if(type==='press')return this.armed&&this.action('light');
            if(type==='open'||type==='fist')this.armed=false;
        }
        if(this.canBlow){
            if(type==='wave')return this.action('blow');
            if(type==='wind'&&Number.isFinite(value))this.wind=clamp(value,-1,1);
        }
        return false;
    }
    update(dt) {
        if(!Number.isFinite(dt)||dt<=0)return;
        this.ignition+=dt;
        if(this.phase==='wish'||this.phase==='blowing'){
            this.wind*=Math.exp(-dt*4.2);
            for(let i=this.lit;i<COUNT;i++)this.extinguished[i]+=dt;
        }
        if(this.free){
            if(this.direction){
                this.spread=clamp(this.spread+this.direction*dt/1.22);
                if(this.spread===0||this.spread===1){
                    this.direction=0;
                    if(this.leaveAfter){this.leaveAfter=false;this.free=false;}
                }
            }
            return;
        }
        this.elapsed+=dt;
        // 每格的起点取整数序号，避免多次中途退回全景后累积转角误差。
        if(this.phase==='turn'){
            this.angle=STEP*(this.lastLit+smooth(this.progress));
            if(this.elapsed>=DURATION.turn)this.enter(this.lit===COUNT?'ready':'lighting');
            return;
        }
        if(this.phase==='spin')this.angle=2*Math.PI*(1+smooth((this.elapsed-.86)/(DURATION.spin-1.17)));
        if(!next[this.phase]||this.elapsed<DURATION[this.phase])return;
        this.enter(next[this.phase]);
    }
}
