attribute vec4 present;    // 礼盒坐标、亮度
attribute vec4 face;       // 缎带金色比例、表面法线
attribute vec4 cakeInfo;   // 螺旋到达时间、密度、区域、蜡烛编号
attribute vec4 word;
attribute vec4 trail;
attribute vec4 seed;
attribute vec4 blessing;
uniform float nearView, finishTime;
uniform vec4 pageFormat;
uniform mat3 ringView;
uniform vec3 starHead;
uniform float pathScale, inkTime, comeback, withPhotos, charge;
uniform mat3 orientation;
uniform mat3 giftOrientation;
uniform float time, scale, sizeUnit, lift, pivot, spread;
uniform float opening, lettering, ending, textWidth, aspect, litCount, drift;
varying vec3 tint;
varying float energy, flare;

const float TAU = 6.28318530718;
float sat(float v){return clamp(v,0.,1.);}
mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}

// 光束沿每层底边、侧面和顶面依次移动。螺旋只带动即将落位的一段粒子。
vec3 helix(float f){
    vec4 tier = f<.337? vec4(2.2,-1.22,.77,f/.337):
        (f<.61?vec4(1.59,-.45,.68,(f-.337)/.273):vec4(1.04,.23,.61,(f-.61)/.228));
    float a = tier.w*6.;
    float r = tier.x*(1.-.285*sat(a-5.));
    return vec3(r*sin(a*TAU),tier.y+tier.z*sat((a-1.)/3.),r*cos(a*TAU));
}

// @trajectory

void main(){
    float echo=float(gl_InstanceID);
    float lag=echo==0.?0.:(echo-1.+.93*seed.y)/3.;
    float fadeEcho=echo==0.?1.:.56*pow(1.-lag,1.4);
    float flicker = sin(time*(1.4+seed.y*2.7)+seed.x*TAU);
    float shiny = pow(seed.z,5.);
    float gold = step(.90,seed.w);
    vec3 neutral = mix(vec3(1.,.992,.971),vec3(1.,.793,.478),gold*.88);
    vec3 p;
    float power;
    float extra=0.;
    float ring=step(2.9,cakeInfo.z);
    float isWax = step(1.9,cakeInfo.z)*(1.-ring);
    float weight=1.;
    if(opening<5.15){
        vec3 n=giftOrientation*face.yzw;
        float facing=length(n)<.2 ? 1. : .19+.81*smoothstep(-.1,.42,n.z);
        vec3 box=present.xyz;
        float seam=1.-smoothstep(.0,.06,abs(box.y-.302));
        float lid=smoothstep(.15,.83,opening)*step(.293,box.y);
        box.xy=turn(-.23*lid)*box.xy+vec2(.34,1.05)*lid;
        p=giftOrientation*box*scale;
        p.y+=drift*scale;
        tint=mix(neutral,vec3(1.,.75,.39),face.x*.81);
        power=present.w*facing+seam*1.05*smoothstep(.0,.46,opening);
        if(opening>.47){
            float age=opening-trail.w;
            float heart=step(2.2,trail.w);
            float dissolve=smoothstep(.55+seed.x*.22,1.31+seed.y*.25,opening);
            float path=smoothstep(-.072,0.,age);
            float burn=max(age,0.);
            float width=.012+.082*seed.y*seed.y+burn*mix(.19,.035,heart);
            vec3 target=skyLocation(trail.xyz)+vec3(seed.xyz-.5)*width;
            target.y-=mix(.51,.033,heart)*burn*burn*seed.w;
            vec3 hidden=mix(starHead,floatDust(opening),seed.w);
            p=mix(p,mix(hidden,target,path),max(dissolve,path));
            float bright=mix(1.-smoothstep(.035,.49,burn),1.-.34*smoothstep(.04,1.26,burn),heart);
            float glow=(.04+.26*seed.w)*bright;
            power=mix(power,.004,dissolve);
            power=mix(power,glow,path);
            tint=mix(tint,mix(vec3(1.,.80,.49),neutral,seed.x),path);
            float fold=smoothstep(4.91,5.15,opening);
            p=mix(p,starHead,fold*.126);
            power*=1.+.32*fold;
            weight=.92+.29*bright+.21*fold;
        }
    } else {
        vec3 original = position;
        if(ring>.5) {
            original.xz=turn(time*(cakeInfo.w>.5?.037:-.024))*original.xz;
            original.y=-.49+original.x*(cakeInfo.w>.5?.12:-.18)+(original.y+.49-position.x*(cakeInfo.w>.5?.12:-.18));
            original.y+=.04*sin(time*.8+seed.y*TAU);
            // 推近镜头时把原有星轨抬至顶层、缩短半径。保留相位、两条轨道的转速和倾角。
            float fitRadius=clamp(aspect*1.41,.63,1.);
            vec3 orbit=original;
            orbit.x*=.554*fitRadius;
            orbit.z*=.578;
            orbit.y=1.54+(original.y+.49)*.53-(1.-fitRadius)*.34*orbit.z;
            original=mix(original,orbit,nearView);
        }
        vec3 base=original;
        float radial=length(original);
        if(spread>0.) {
            float outward=.5+radial*.77;
            vec3 direction = normalize(original+vec3(seed.xy-.5,seed.z-.5)*1.13);
            base+=direction*spread*outward*(.42+.59*seed.z);
            base.xz=turn((seed.x-.5)*.8*spread)*base.xz;
        }
        vec3 local=(base-vec3(0.,pivot,0.))*scale;
        p = ring>.5 ? ringView*local : orientation*local;
        float side = (orientation*vec3(original.x,0.,original.z)).z / max(.05,length(original.xz));
        float facing = cakeInfo.z==1.?.22+.78*smoothstep(-.48,.57,side):1.;
        float rim = cakeInfo.z==1.?pow(1.-abs(side),2.):0.;
        power=cakeInfo.y*(facing+.22*rim);
        tint=neutral;
        if(cakeInfo.w<-.5)tint=mix(neutral,vec3(1.,.875,.64),.33);
        if(ring>.5 && cakeInfo.w>.5) power*=1.-.68*withPhotos*(1.-nearView);
        if(cakeInfo.w< -2.5){
            weight=1.06;
            power*=.66;
        }
        // 近景压低烛身后方的装饰，留出烛芯之间的暗部。
        if(cakeInfo.w==-2.)power*=1.-.93*smoothstep(.32,1.07,pivot);
        if(ring>.5){
            float front=smoothstep(.22,1.63,original.z);
            power*=mix(1.,(.59-.24*front)*clamp(aspect,.67,1.),nearView);
            weight-=nearView*(.015+.10*front);
        }
        if(isWax>.5) {
            float light = step(cakeInfo.w,litCount);
            tint=mix(neutral,vec3(1.,.79,.48),light*.48*smoothstep(.88,1.68,original.y));
            power*=1.08;
        }
        if(opening<11.85){
            float second=opening-5.15;
            float rush=smoothstep(.0,.22,second);
            vec3 heart=skyLocation(trail.xyz);
            heart+=vec3(seed.xyz-.5)*(.012+.082*seed.y*seed.y+(5.15-trail.w)*.035);
            heart.y-=.033*(5.15-trail.w)*(5.15-trail.w)*seed.w;
            vec3 source=mix(heart,vec3(0.,.03,-2.65),trail.w<2.2?1.:.126);
            float flightTime=max(0.,second-lag*.42);
            vec3 cloud=releaseDust(source,flightTime,false);
            cloud=mix(cloud,floatDust(second),smoothstep(.82,2.24,second));
            float age=cakeInfo.x;
            float progress=(opening-6.37)/5.32;
            float remaining=age-progress;
            float collect=(1.-smoothstep(-.004,.145+.082*seed.z,remaining))*smoothstep(6.10,6.77,opening);
            vec3 path=p;
            if(age<.838 && ring<.5){
                vec3 head=orientation*helix(clamp(progress,0.,.8379))*scale;
                float inTail=smoothstep(.0,.017,remaining)*(1.-smoothstep(.032,.132,remaining));
                path=mix(p,head+.32*vec3(seed.xyz-.5)*scale,inTail);
                extra=1.-smoothstep(.0,.021,abs(remaining));
            }
            cloud.xz=turn(1.7*collect*(1.-collect))*cloud.xz;
            p=mix(cloud,path,collect);
            float sparks=(.035+.31*pow(seed.w,5.))*(1.-.86*smoothstep(.38,1.46,second));
            if(echo>0.)fadeEcho*=smoothstep(.00,.09,flightTime)*(1.-smoothstep(.77,1.37,second));
            power=mix(sparks,power,collect)+.43*extra+.16*(1.-smoothstep(.0,.13,abs(remaining)))*collect;
            tint=mix(mix(neutral,vec3(1.,.78,.48),seed.x*.76),tint,collect);
            tint=mix(tint,vec3(1.,.81,.50),extra*.5);
            weight=1.+1.44*extra+.49*(1.-collect)*rush;
        }
        power*=1.+charge*(.48+1.1*step(1.,abs(cakeInfo.w)));
        if(lettering>0.){
            vec3 glyph=vec3(word.xy*textWidth,word.z);
            float age=inkTime-word.w;
            float u=sat((lettering-.086*seed.z)/.60);
            float dissolve=1.-pow(1.-u,3.);
            float form=smoothstep(-.43-.19*seed.z,.024,age);
            float shine=1.-smoothstep(.0,.22,abs(age));
            if(comeback>0.){
                dissolve=1.-smoothstep(.32+.14*seed.y,1.,comeback);
                form=1.-smoothstep(.0,.45+.09*seed.z,comeback);
                shine=0.;
            }
            float t=lettering;
            vec3 dust=floatDust(t);
            float flightTime=max(0.,t-lag*.38);
            vec3 fire=releaseDust(p,flightTime,true);
            dust=mix(fire,dust,smoothstep(.47,1.26,t));
            if(echo>0.)fadeEcho*=smoothstep(.00,.09,flightTime)*(1.-smoothstep(.59,1.29,t));
            vec3 drifted=mix(p,dust,dissolve);
            drifted.xy+=vec2(sin(seed.z*TAU),cos(seed.z*TAU))*form*(1.-form)*2.;
            p=mix(drifted,glyph,form);
            float glyphPower=.209*(.30+1.25*seed.w);
            float dustPower=(.033+.21*pow(seed.w,6.))*(1.-.58*smoothstep(.51,1.8,t));
            power=mix(mix(power,dustPower,dissolve),glyphPower,form)+.16*shine;
            weight=1.+(.5+1.8*pow(seed.w,4.))*dissolve*(1.-form)+.65*shine;
            tint=mix(tint,mix(neutral,vec3(1.,.78,.43),.42*shine),dissolve);
        }
        if(ending>=0.){
            float e=max(0.,ending-lag*(.24+.32*smoothstep(0.,.48,ending-fuse.x)));
            float lum,rad,hue;
            p=finale(p,e,lum,rad,hue);
            float leave=smoothstep(.0,.65,e);
            power=mix(power,1.,leave)*lum;
            weight=mix(weight,rad,leave);
            tint=mix(tint,mix(neutral,vec3(1.,.815,.492),sat(hue)),leave);
            if(echo>0.)fadeEcho*=smoothstep(.22,.80,e)*(1.-smoothstep(fuse.x+1.14,fuse.x+2.55,ending));
            if(finishTime>=0.){
                // 烟花余烬从当前三维位置汇流，同一批顶点沿星光经过的顺序落笔。
                float age=finishTime-.39-blessing.w;
                float form=smoothstep(-.68-.24*seed.z,.024,age)*smoothstep(0.,.39,finishTime);
                vec2 page=vec2(mix(pageFormat.x,pageFormat.y,blessing.z),pageFormat.z*(1.-2.*blessing.z));
                vec3 goal=vec3((blessing.xy+page)*pageFormat.w,(seed.y-.5)*.043);
                vec3 arc=vec3(sin(seed.x*TAU),cos(seed.x*TAU),seed.z-.41);
                p=mix(p,goal,form)+arc*form*(1.-form)*2.12;
                float shine=1.-smoothstep(0.,.205,abs(age));
                float floatPower=.013+.113*pow(seed.w,4.);
                float ink=.119*(.17+2.67*pow(seed.w,2.4))*clamp(pageFormat.w*1.72,.6,1.);
                power=mix(mix(power,floatPower,smoothstep(0.,.56,finishTime)),ink,form)+shine*.074;
                weight=mix(weight,.95+seed.z*.14,form)+.36*shine;
                tint=mix(tint,mix(neutral,vec3(1.,.84,.56),.12+.34*shine),smoothstep(.0,.45,finishTime));
            }
        }
    }
    power*=fadeEcho;
    if(echo>0.)weight*=.86;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    gl_Position.y+=lift*gl_Position.w;
    float z=clamp(11./max(.1,-mv.z),.56,2.4);
    float sparkle=pow(.50+.50*flicker,5.);
    flare=smoothstep(.981,1.,seed.z)*sparkle;
    float r=(1.03 + .96*seed.y + 1.10*shiny)*weight;
    float mult=clamp(sizeUnit,.54,3.8)*z;
    float diameter=max(1.05,r*mult);
    gl_PointSize=clamp(diameter*(1.+flare*6.),1.,52.);
    energy=power*(.35+.96*seed.y+.53*shiny)*(.87+.17*flicker+.19*sparkle);
    energy*=min(1.,r*mult/diameter);
    if(power<=.0004 || mv.z>-.2) gl_Position=vec4(2.,2.,2.,1.);
}
