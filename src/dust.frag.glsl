varying vec3 tint;
varying float energy, flare;
void main(){
    vec2 uv=abs(2.*gl_PointCoord-1.);
    float d=length(uv);
    float center=d*(1.+5.9*flare);
    float point=exp(-center*center*2.8);
    float crosslight=(1.-min(1.,d))*exp(-uv.x*uv.y*118.)*flare;
    float halo=exp(-d*d*5.)*flare;
    vec3 color=tint*energy*(point+.54*crosslight+.23*halo);
    color+=tint*flare*(.59*point+.57*crosslight+.085*halo)*min(1.,energy*3.4);
    gl_FragColor=vec4(color,1.);
}
