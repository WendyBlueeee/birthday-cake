// 统一点云。实例 0 代表此刻的星尘，其余实例采样相同粒子在较早时刻的位置。
attribute vec4 fuse;       // 本粒子绽放时刻，所属花冠的横向位置、高度和半径
attribute vec4 stream;     // 本粒子所属的三维星束方向及相对速度
uniform mat3 flight;

vec3 skyLocation(vec3 src){
    vec3 anchor=vec3(0.,0.,-2.65);
    vec3 here=flight*(src-anchor)+anchor;
    here.xy*=pathScale;
    return here;
}

vec3 floatDust(float t){
    float a=seed.w*TAU;
    float z=10.*(seed.z-.5)+1.4*sin(a+t*1.55);
    vec2 p=(seed.xy-.5)*vec2(10.3*aspect,10.6);
    p+=vec2(sin(t*1.49+a),cos(t*1.24+a))*(.21+seed.z*.85);
    p=turn(.08*sin(t+seed.y))*p;
    return vec3(p*(1.-z/11.),z);
}

// 同一组辐射分束分别从爱心和蛋糕当前的世界坐标释放。
vec3 releaseDust(vec3 source,float t,bool writing){
    float v=max(0.,t-seed.z*.075);
    float r=1.-exp(-v*(writing?3.5:2.94));
    float size=writing?6.55:4.08;
    // 此刻只有一朵花冠。让主要星束共用球面方向，小部分保留自由散开的动势。
    float beam=floor(fract(seed.y*7.+seed.x)*160.);
    float az=beam*2.39996323;
    float z=(beam+.5)/80.-1.;
    vec3 ray=vec3(vec2(cos(az),sin(az))*sqrt(1.-z*z),z);
    vec3 direction=seed.x<.79?ray:stream.xyz;
    vec3 offset=direction*stream.w*r*size;
    offset.x*=mix(1.,aspect,writing?.79:.38);
    vec3 q=source*(1.-.985*smoothstep(.0,.56,v))+offset;
    q.y+=v*(.85-v*1.26);
    q+=vec3(seed.xyz-.5)*v*v*.32;
    return q;
}

// 多轮烟花的所有星束均以烛芯、蕾丝、侧壁上的原始坐标为起点。
// 晚绽放的星束先随冲击波在外围盘旋。抵达花冠后才沿球壳展开和下落。
vec3 finale(vec3 source,float t,out float lum,out float radius,out float warmth) {
    float start=fuse.x, age=t-start;
    float side=fuse.y;
    float wide=min(1.,aspect*1.26);
    float shellDepth=sin(start*12.7)*1.59;
    float lane=(1.-shellDepth/11.);
    vec3 centre=vec3(side*aspect*8.*lane,(fuse.z-.39)*lane,shellDepth);
    float loose=seed.z*.21;
    float leave=smoothstep(loose,.76+loose,t);
    float launch=smoothstep(max(0.,start-1.10)+loose,start,t);
    float angle=seed.x*TAU+.33*t;
    vec3 drifting=vec3(cos(angle)*aspect*4.68,sin(angle)*4.76-.38,seed.y*7.-3.)*(.54+seed.w*.61);
    drifting.xy*=1.-drifting.z/11.;
    vec3 q=mix(source,drifting,leave);
    q=mix(q,centre,launch);
    q.y-=sin(launch*3.14159)*(.53+.74*seed.y);
    q.x+=sin(launch*3.14159)*side*1.12;
    float rise=smoothstep(.04,.54,launch);
    lum=mix(1.,.04,leave)*(1.-rise)+(.063+.15*seed.y)*rise;
    radius=1.+leave*(.15+.68*seed.y);
    warmth=.16+.55*seed.w;
    if(age>=0.){
        float a=age;
        float willow=step(2.7,fuse.w)*step(2.4,start);
        float k=mix(2.35,1.63,willow);
        float d=(1.-exp(-k*a));
        float length3=fuse.w*wide*stream.w;
        vec3 velocity=stream.xyz*length3;
        // 水平阻力和竖直重力同时作用，细金光从每个放射状花冠垂落。
        q=centre+velocity*d;
        q.y+=.21*d-(a-d/k)*(.94+willow*.43)*min(1.,wide+.26);
        q.x+=.094*sin(seed.x*TAU+a)*a;
        q+=vec3(seed.xyz-.5)*(.032+.026*a*a);
        float lifespan=1.42+.59*seed.y+.40*willow;
        float glow=1.-smoothstep(lifespan*.43,lifespan,a);
        float ember=.55+.45*sin(seed.y*TAU+a*(6.+seed.w*7.));
        lum=(.23+.82*pow(seed.w,3.)+.46*pow(ember,3.))*glow;
        lum*=mix(.32,1.,smoothstep(.0,.26,a));
        radius=1.14+.64*seed.z+.27*willow;
        warmth=mix(.15,.83,willow)*(.7+.43*seed.y)+.22*seed.w;
        // 垂落的余星汇入更远的天幕，不重置坐标或切换成另一张星图。
        float settle=smoothstep(lifespan*.63,lifespan+1.48,a);
        q=mix(q,floatDust(4.+t*.23),settle);
        lum+=settle*(.012+.096*pow(seed.x,6.))*(1.-.52*smoothstep(7.,8.6,t));
        radius=mix(radius,.95,settle);
    }
    return q;
}
