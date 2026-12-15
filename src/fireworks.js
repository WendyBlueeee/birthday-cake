// 此处只分配原始点的轨迹，不创建任何额外烟花对象或覆盖画布。
// 每项为绽放秒数、归一化横向偏移、纵向高度、半径、星束数和烟花相对粒子量。
const SCORE=[
    [.80,  0,    .42,3.8,197,9],
    [1.01,-.33,  .61,2.4,116,5],
    [1.20, .34,  .39,2.6,112,5],
    [1.51,-.18, 1.96,1.3, 75,2],
    [1.69, .20, 1.78,1.7, 85,3],
    [1.81,-.44,-1.69,1.4, 70,2],
    [1.99, .42,-1.57,1.6, 70,2],
    [2.26,-.12,-.46,2.5,124,5],
    [2.51, .08,  .39,3.1,150,6],
    [2.90,-.35, 1.38,2.1,101,4],
    [3.06, .36, 1.36,2.6,118,5],
    [3.34,-.24,-1.40,1.7, 83,3],
    [3.43, .23,-1.56,1.9,100,3],
    [3.58,-.06, 1.52,2.6,136,6],
    [3.99, .39,-.14,2.7,128,5],
    [4.23,-.38, .09,2.6,122,5],
    [4.39, .00,-1.24,2.9,145,5],
    [4.75, .16, 1.82,1.9, 86,3],
    [4.86,-.18, 1.66,1.9, 88,3],
    [5.08, .42,-1.68,1.8, 86,3],
    [5.18,-.43,-1.57,1.6, 88,3],
    [5.50,-.27, .61,3.1,130,6],
    [5.64, .29, .57,3.2,138,6],
    [5.90, 0,   .28,4.2,223,13]
];

/** 在同一条光束上放置若干原始粒子，每一颗单独计算阻力、重力和余辉时间。 */
export function assignFlights(geometry, random) {
    const fuse=geometry.getAttribute('fuse'),stream=geometry.getAttribute('stream');
    const choices=[];
    SCORE.forEach((s,j)=>{for(let k=0;k<s[5];k++)choices.push(j);});
    for(let i=0;i<fuse.count;i++){
        const j=choices[Math.floor(random()*choices.length)];
        const [second,x,y,radius,arms]=SCORE[j];
        const branch=Math.floor(arms*random());
        const a=branch*2.39996323+j*31.94;
        const z=2*(branch+.5)/arms-1;
        const reach=Math.sqrt(1-z*z)*(.90+.14*Math.cos(branch*3.32));
        const blur=.002+random()**3*.021;
        const speed=.45+.59*random()**.34;
        fuse.setXYZW(i,second,x,y,radius);
        stream.setXYZW(i,Math.cos(a)*reach+blur*(random()-.5),
            Math.sin(a)*reach+blur*(random()-.5),z,speed);
    }
}
