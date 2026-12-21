// Each surface is a tube swept along a periodic curve. The still is a local render of pose 1.
(() => {
const canvas = document.querySelector('#surface')
const figure = canvas.closest('figure')
const gl = canvas.getContext('webgl2', {antialias:true, alpha:true})
if (!gl) return

const vs = `#version 300 es
precision highp float;
out vec2 uv;
out vec3 norm;
out vec3 point;
uniform vec3 rot;
uniform int shape;
uniform float scale;

const float PI=3.14159265359;
mat2 spin(float t){float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
vec3 path(float t){
 if(shape==1) return vec3(sin(t)+2.*sin(2.*t), cos(t)-2.*cos(2.*t), -1.08*sin(3.*t))*.54;
 if(shape==2) return vec3(1.5*cos(t),.86*sin(2.*t),.9*sin(t));
 return vec3(1.34*cos(t),1.34*sin(t),.46*cos(3.*t));
}
vec3 position(float t, float a){
 vec3 tangent=normalize(path(t+.002)-path(t-.002));
 vec3 x=normalize(cross(tangent,vec3(0,0,1)));
 vec3 y=cross(x,tangent);
 vec2 off=vec2(cos(a),sin(a));
 if(shape==1) off=spin(t*1.5+.42)*(off*vec2(.52,.365));
 if(shape==2) off=spin(t*3.)*(off*vec2(.63,.38));
 if(shape==0) off=spin(t*2.)*(off*vec2(.38,.72));
 return path(t)+x*off.x+y*off.y;
}
vec3 tilt(vec3 p){
 p.xy=spin(rot.z)*p.xy;p.xz=spin(rot.y)*p.xz;p.yz=spin(rot.x)*p.yz;p.x*=1.27;return p;
}
void main(){
 uv=vec2(float(gl_VertexID%241)/240.,float(gl_VertexID/241)/80.);
 float t=uv.x*PI*2.,a=uv.y*PI*2.;
 point=tilt(position(t,a));
 vec3 du=tilt(position(t+.003,a)-position(t-.003,a));
 vec3 dv=tilt(position(t,a+.003)-position(t,a-.003));
 norm=normalize(cross(du,dv));
 gl_Position=vec4(point.xy*vec2(1.,1.5)*scale,-point.z*.2,1);
}`
const fs=`#version 300 es
precision highp float;
in vec2 uv;
in vec3 norm;
in vec3 point;
out vec4 frag;
uniform float dpr;
uniform float stripes;
float line(float f,float w){
 float delta=max(length(vec2(dFdx(f),dFdy(f))),.0001);
 float dist=abs(fract(f+.5)-.5);
 float px=w*dpr*delta;
 float t=smoothstep(px*.5-.6*delta,px*.5+.6*delta,dist);
 return mix(1.-t,min(px,1.),smoothstep(.32,.72,delta));
}
void main() {
 vec3 n=normalize(norm);
 if(n.z<0.) n=-n;
 float s=max(0.,dot(n,normalize(vec3(-.6,.7,.52))));
 float edge=smoothstep(.25,.97,n.z);
 float depth=clamp(point.z*.33+.5,.0,1.);
 float value=clamp(.5*s+.38*depth+.19*edge-.025+.043*sin(uv.y*37.699+uv.x*12.566),0.,1.);
 vec3 dark=vec3(.025,.065,.275);
 vec3 blue=vec3(.065,.255,.96);
 vec3 ice=vec3(.925,.965,1.);
 vec3 color=mix(mix(dark,blue,smoothstep(.07,.55,value)),ice,smoothstep(.45,1.,value));
 float b=line(uv.x*172.,.6);
 vec3 ink=mix(dark,blue,depth*.70+s*.3);
 // Longitudinal contours and a faint transverse grid.
 float hatch=max(line(uv.y*stripes,.99),.21*b);
 color=mix(mix(color,ice,.095),mix(ink,ice,pow(value,10.)),hatch);
 frag=vec4(color,1.);
}`


const program = gl.createProgram()
for (const [stage,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
  const shader = gl.createShader(stage)
  gl.shaderSource(shader,source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) return
  gl.attachShader(program,shader)
}
gl.linkProgram(program)
if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return
gl.useProgram(program)
gl.enable(gl.DEPTH_TEST)
const indices = new Uint16Array(240*80*6)
for (let j=0,k=0; j<80; j++) {
  for (let i=0; i<240; i++) {
    const n = j*241+i
    indices.set([n,n+1,n+241,n+241,n+1,n+242],k)
    k+=6
  }
}
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
const loc = name => gl.getUniformLocation(program,name)
const turn=loc('rot'), form=loc('shape'), zoom=loc('scale')
const density=loc('dpr'), count=loc('stripes')
const views = [
  ['三叶结',1,.56,-.33,.34,.345],
  ['双纽线',2,.30,.18,.2,.348],
  ['扭转环',0,1.13,-.16,.25,.34]
]
let index=0, x=0, y=0, drag, pending, transition
const reduced = matchMedia('(prefers-reduced-motion:reduce)')
function paint() {
  pending=0
  const [,shape,rx,ry,rz,scale]=views[index]
  const compact = canvas.clientWidth < 480 && devicePixelRatio < 1.5
  gl.uniform1f(density,compact ? 3.1 : 2.18)
  gl.uniform1f(count,compact ? 52 : 88)
  const pullBack = Math.min(1,Math.hypot(x,y)*2.75)
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  gl.uniform3f(turn,rx+y,ry+x,rz)
  gl.uniform1i(form,shape)
  gl.uniform1f(zoom,scale-(scale-.293)*pullBack)
  gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0)
}
function display(step) {
  index = (index+step+views.length)%views.length
  cancelAnimationFrame(transition)
  const start=performance.now()
  y=0
  const from=reduced.matches ? 0 : step ? -.40*step : .21
  function settle(now) {
    const t=Math.min(1,Math.max(0,(now-start)/920))
    x=from*(1-t)**3
    paint()
    if (t<1 && from) transition=requestAnimationFrame(settle)
  }
  settle(start)
  const label=views[index][0]
  figure.querySelector('output').textContent=label
  figure.querySelector('.figure-id').textContent='FIG. 0'+(index+1)
  canvas.setAttribute('aria-label',label+'，可拖动或使用方向键旋转，按 Home 复位')
}
function rotate(dx,dy) {
  cancelAnimationFrame(transition)
  x+=dx
  y+=dy
  if (!pending) pending=requestAnimationFrame(paint)
}
canvas.addEventListener('pointerdown',e=>{
  if (!e.isPrimary || e.button!==0) return
  cancelAnimationFrame(transition)
  drag={id:e.pointerId, x:e.clientX,y:e.clientY}
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove',e=>{
  if (drag?.id!==e.pointerId) return
  const speed=4/canvas.clientWidth
  rotate((drag.x-e.clientX)*speed,(e.clientY-drag.y)*speed)
  drag.x=e.clientX
  drag.y=e.clientY
})
canvas.addEventListener('lostpointercapture',()=>{drag=null})
canvas.addEventListener('keydown',e=>{
  const delta={ArrowUp:[0,-.13],ArrowDown:[0,.13],ArrowLeft:[.13,0],ArrowRight:[-.13,0]}
  if (e.key==='Home') display(0)
  else if (delta[e.key]) rotate(...delta[e.key])
  else return
  e.preventDefault()
})
figure.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>display(+b.dataset.step))
function ready(active) {
  figure.classList.toggle('interactive',active)
  canvas.tabIndex=active?0:-1
}
canvas.addEventListener('webglcontextlost',()=>ready(false))
ready(true)
display(0)
new ResizeObserver(()=>{if(!pending) pending=requestAnimationFrame(paint)}).observe(canvas)
})()

