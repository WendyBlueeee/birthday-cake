// 按 380px 的本地 Pinyon Script 字形勾出笔画中线。坐标对应字形的墨迹框，
// 每行第一对是落笔位置，随后每六个数依次表示两控制点和下一个笔尖位置。
const WIDTH=2362, HEIGHT=458;
const a=[
    441,225, 476,177,445,170,403,188, 358,207,301,302,347,300,
    388,302,449,222,487,180, 445,232,381,301,417,301, 454,301,487,259,515,230
];
const p=[
    602,122, 543,195,425,355,376,434, 443,330,478,286,511,260,
    546,226,634,150,644,188, 651,214,513,297,578,301, 610,303,648,261,678,230
];
const y=[
    891,178, 859,209,774,299,818,301, 866,304,921,248,980,179,
    869,313,795,456,718,446, 687,442,735,403,773,383,
    824,358,944,319,1001,229
];
const shift=(path,dx)=>path.map((n,i)=>i%2?n:n+dx);

// 每行指定起笔、收笔秒数和三次贝塞尔轨迹。两行间的留白是抬笔飞行时间。
const strokes=[
    [0,.287,[
        116,70, 156,33,240,40,177,94, 143,126,180,144,238,106,
        260,92,299,48,321,43, 254,72,131,300,42,301,
        12,301,2,271,20,272
    ]],
    [.306,.60,[
        67,258, 88,191,292,195,396,113, 494,41,443,5,331,108,
        249,186,181,300,238,301, 283,302,319,236,322,209
    ]],
    [.630,.820,a],
    [.838,1.055,p],
    [1.075,1.288,shift(p,160)],
    [1.303,1.60,y],
    // B 的长斜画与上方花饰分开，两个弧圈由内侧反折相接。
    [1.90,2.067,[
        1087,271, 1060,280,1093,320,1154,289, 1253,243,1337,57,1452,44
    ]],
    [2.103,2.40,[
        1294,63, 1285,167,1134,229,1144,161, 1153,71,1337,-3,1398,60,
        1453,118,1344,208,1295,187, 1272,174,1365,153,1353,229,
        1346,281,1256,321,1233,291, 1218,269,1273,217,1327,218
    ]],
    [2.44,2.53,[1448,178, 1408,228,1333,299,1383,301, 1417,301,1483,225,1509,183]],
    [2.558,2.575,[1484,121, 1483,124,1482,127,1481,130]],
    [2.594,2.72,[
        1512,187, 1529,141,1482,168,1511,187, 1527,197,1556,198,1574,201,
        1536,234,1465,298,1513,301, 1547,302,1594,246,1608,230
    ]],
    [2.755,2.865,[1714,91, 1667,148,1532,301,1595,301, 1625,301,1660,259,1696,220]],
    [2.887,2.926,[1644,142, 1675,141,1716,142,1744,142]],
    [2.967,3.223,[
        1853,7, 1796,82,1687,243,1649,299, 1696,238,1784,145,1806,189,
        1819,214,1695,301,1763,301, 1791,302,1837,250,1856,228
    ]],
    [3.251,3.509,[
        1953,225, 1984,175,1945,171,1915,189, 1870,214,1810,299,1854,301,
        1915,302,2045,98,2112,7, 2034,121,1878,302,1924,301,
        1955,301,1996,248,2014,228
    ]],
    [3.535,3.711,shift(a,1671)],
    [3.728,4.118,shift(y,1350)]
];

function cubic(a,b,c,d,t){
    const s=1-t;
    return s*s*s*a+3*s*s*t*b+3*s*t*t*c+t*t*t*d;
}

/** 以弧长换算每个落笔点的时刻，转折附近缓行，抬笔空移不参与粒子吸附。 */
function makePath(){
    const points=[];
    for(const [start,end,curve] of strokes){
        const prev=points.at(-1);
        if(prev){
            const dx=curve[0]-prev.x,dy=curve[1]-prev.y;
            const arc=start-prev.time>.15?125:Math.min(31,Math.hypot(dx,dy)*.18);
            for(let i=1;i<30;i++){
                const t=i/30;
                points.push({x:prev.x+dx*t-arc*.17*Math.sin(2*Math.PI*t),
                    y:prev.y+dy*t-arc*Math.sin(Math.PI*t),time:prev.time+(start-prev.time)*t,air:true});
            }
        }
        let length=0;
        const first=points.length;
        points.push({x:curve[0],y:curve[1],time:0});
        for(let j=0;j<curve.length-2;j+=6){
            const [x0,y0,x1,y1,x2,y2,x3,y3]=curve.slice(j,j+8);
            const n=Math.ceil((Math.hypot(x1-x0,y1-y0)+Math.hypot(x2-x1,y2-y1)+
                Math.hypot(x3-x2,y3-y2))/2);
            for(let i=1;i<=n;i++){
                const x=cubic(x0,x1,x2,x3,i/n),y=cubic(y0,y1,y2,y3,i/n);
                const last=points.at(-1);
                length+=Math.hypot(x-last.x,y-last.y);
                points.push({x,y,time:length});
            }
        }
        for(let k=first;k<points.length;k++){
            const t=points[k].time/length;
            points[k].time=start+(end-start)*(t+.029*Math.sin(2*Math.PI*t));
        }
    }
    const last=points.at(-1);
    points.push({x:last.x+10,y:last.y-18,time:4.2,air:true});
    return points;
}

const path=makePath();

/** 与粒子使用同一坐标系的笔尖位置，输入为写字开始后的秒数。 */
function nib(seconds){
    const t=Math.max(0,Math.min(seconds,4.2));
    let lo=0,hi=path.length-1;
    while(hi-lo>1){
        const mid=(lo+hi)>>1;
        if(path[mid].time<t)lo=mid;
        else hi=mid;
    }
    const a=path[lo],b=path[hi],f=(t-a.time)/(b.time-a.time);
    return [(a.x+(b.x-a.x)*f)/WIDTH-.5,(HEIGHT*.5-a.y-(b.y-a.y)*f)/WIDTH];
}

/** 为每个有墨迹的像素找到最近的真实笔画。用小格索引避免逐点扫描整条曲线。 */
function timeLookup(){
    const size=28,cols=Math.ceil(WIDTH/size),rows=Math.ceil(HEIGHT/size);
    const cells=Array.from({length:cols*rows},()=>[]);
    for(const point of path){
        if(point.air)continue;
        const cx=Math.floor(point.x/size),cy=Math.floor(point.y/size);
        for(let i=Math.max(0,cx-1);i<=Math.min(cols-1,cx+1);i++){
            for(let j=Math.max(0,cy-1);j<=Math.min(rows-1,cy+1);j++)cells[i+j*cols].push(point);
        }
    }
    return (x,y)=>{
        const local=cells[Math.floor(x/size)+Math.floor(y/size)*cols];
        let time=0,distance=Infinity;
        for(const point of local?.length?local:path){
            if(point.air)continue;
            const d=(point.x-x)**2+(point.y-y)**2;
            if(d<distance){
                distance=d;
                time=point.time;
            }
        }
        return time;
    };
}

/** 用实际字体的透明度掩码决定最终形状，手绘笔迹只控制到达时序。 */
export function sampleLetters(){
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    const label='Happy Birthday',font='400 380px Pinyon, cursive';
    ctx.font=font;
    const box=ctx.measureText(label);
    const width=canvas.width=Math.ceil(box.actualBoundingBoxLeft+box.actualBoundingBoxRight)+12;
    const height=canvas.height=Math.ceil(box.actualBoundingBoxAscent+box.actualBoundingBoxDescent)+12;
    ctx.font=font;
    ctx.fillText(label,6+box.actualBoundingBoxLeft,6+box.actualBoundingBoxAscent);
    const alpha=ctx.getImageData(0,0,width,height).data;
    const lookup=timeLookup();
    const pixels=[],times=[];
    for(let i=3;i<alpha.length;i+=4){
        if(alpha[i]<=96)continue;
        const px=i>>2;
        pixels.push(px);
        times.push(lookup((px%width+.5)*WIDTH/width, (Math.floor(px/width)+.5)*HEIGHT/height));
    }
    if(!pixels.length)throw Error('未能采样英文字形');
    function sample(random){
        const i=Math.floor(random()*pixels.length),px=pixels[i];
        const fuzz=.00036+.009*random()**20;
        const x=(px%width+.5)/width-.5+(random()+random()+random()-1.5)*fuzz;
        const y=(height*.5-Math.floor(px/width)-.5)/width+(random()+random()+random()-1.5)*fuzz;
        const z=(random()+random()+random()-1.5)*.045;
        return [x,y,z,times[i]+random()**2*.072];
    }
    return {sample,nib};
}
