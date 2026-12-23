/** All shaders work directly in display colours; nothing here needs tone mapping. */
export const ACCENT = [0.34, 0.83, 0.76], WARN = [0.98, 0.7, 0.28], BAD = [1.0, 0.33, 0.3], OFF = [0.63, 0.55, 1.0]
const RAMP = `vec3 ramp(float v){ vec3 a=vec3(.13,.36,.42), b=vec3(.34,.83,.76), c=vec3(.98,.76,.3), d=vec3(1.,.33,.3); return v<.5? mix(a,b,v*2.) : v<.8? mix(b,c,(v-.5)/.3) : mix(c,d,clamp((v-.8)/.2,0.,1.)); }`
export const earthV = `varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main(){ vUv=uv; vN=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
export const earthF = `precision highp float;
uniform sampler2D uDay,uNight,uTopo,uId,uPop,uC,uCloud; uniform vec3 uSun; uniform int uLayer; uniform float uDetail,uCloudShift,uTime,uSel; varying vec2 vUv; varying vec3 vN; varying vec3 vP; ${RAMP}
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP); vec3 day=texture2D(uDay,vUv).rgb, night=texture2D(uNight,vUv).rgb;
  float id=floor(texture2D(uId,vUv).r*255.+.5); float land=step(.5,id); vec4 c=texture2D(uC,vec2((id+.5)/256.,.5)); // r: offline share, g: layer value, b: highlight
  vec3 nn=n; if(uDetail>.5){ vec2 px=vec2(1./2048.,1./1024.); float h=texture2D(uTopo,vUv).r, hx=texture2D(uTopo,vUv+vec2(px.x,0.)).r, hy=texture2D(uTopo,vUv+vec2(0.,px.y)).r; vec3 e=normalize(vec3(n.z,0.,-n.x)+1e-5), t=cross(n,e); nn=normalize(n-(e*(hx-h)-t*(h-hy))*3.2); }
  float s=dot(n,uSun), lit=smoothstep(-.12,.28,s), rel=clamp(dot(nn,uSun),0.,1.);
  float g=dot(day,vec3(.3,.55,.15)); day=mix(vec3(g),day,.72);
  vec3 sea=vec3(.035,.085,.13)+day*.42, ground=day*.95; vec3 base=mix(sea,ground,land);
  vec3 col=base*(.1+.98*lit*(.45+.62*rel));
  float shade=1.; if(uDetail>.5) shade=1.-.32*texture2D(uCloud,vUv+vec2(uCloudShift+.0015,0.)).r*lit; col*=shade;
  vec3 h=normalize(uSun+v); col+=vec3(.75,.86,1.)*pow(max(dot(n,h),0.),70.)*.34*(1.-land)*lit;
  float dark=1.-smoothstep(-.16,.12,s); float lum=dot(night,vec3(.4,.4,.2)); float on=1.-clamp(c.r*1.25,0.,1.)*land;
  col=mix(col,vec3(.012,.022,.036)+base*.16,dark*.92);
  col+=(vec3(1.,.78,.47)*pow(lum,1.45)*2.4)*dark*on;
  if(land>.5 && uLayer>0){
    if(uLayer==1){ float p=texture2D(uPop,vUv).r; float k=clamp(p*(.35+1.5*c.g),0.,1.); vec3 heat=mix(vec3(.04,.2,.28),mix(vec3(.2,.75,.72),vec3(1.,.95,.75),smoothstep(.45,1.,k)),smoothstep(.0,.5,k)); col=mix(col*.55,heat,.18+.75*k); }
    else { vec3 q= uLayer==2? ramp(c.g) : uLayer==3? mix(vec3(.1,.2,.24),vec3(1.,.33,.3),clamp(c.r*3.,0.,1.)) : uLayer==4? mix(vec3(1.,.33,.3),mix(vec3(.98,.76,.3),vec3(.34,.83,.76),smoothstep(.5,1.,c.g)),smoothstep(0.,.5,c.g)) : ramp(c.g); float gl=dot(col,vec3(.33)); col=mix(col,q*(.35+gl*1.3),.62); }
  } else if(land>.5) col=mix(col,vec3(1.,.3,.27)*(.25+dot(col,vec3(.6))),clamp(c.r*1.6,0.,.55)*(.82+.18*sin(uTime*2.5)));
  if(abs(id-uSel)<.5 && land>.5) col+=vec3(.12,.3,.28)*(.75+.25*sin(uTime*3.));
  float rim=pow(1.-max(dot(n,v),0.),3.2); col+=vec3(.2,.52,.78)*rim*(.16+.75*lit);
  gl_FragColor=vec4(col,1.);
}`
export const airV = `varying vec3 vN; varying vec3 vP; void main(){ vN=normalize(position); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
export const airF = `precision highp float; uniform vec3 uSun; varying vec3 vN; varying vec3 vP;
void main(){ vec3 v=normalize(cameraPosition-vP), d=-v; float b=dot(cameraPosition,d); float m=sqrt(max(0.,dot(cameraPosition,cameraPosition)-b*b)); float a=clamp(1.-(m-1.)/.13,0.,1.); a=m<1.?0.:pow(a,3.4); vec3 at=normalize(cameraPosition+d*(-b)); float l=smoothstep(-.35,.45,dot(at,uSun)); gl_FragColor=vec4(mix(vec3(.12,.3,.52),vec3(.36,.72,1.),l),a*(.16+.72*l)); }`
export const cloudF = `precision highp float; uniform sampler2D uMap; uniform vec3 uSun; uniform float uShift,uAlpha; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ float c=texture2D(uMap,vUv+vec2(uShift,0.)).r; float s=smoothstep(-.12,.35,dot(normalize(vN),uSun)); gl_FragColor=vec4(vec3(.05,.07,.1)+vec3(.86,.92,.96)*s,c*uAlpha*(.1+.72*s)); }`
/** Cable ribbons: one draw call for all cables. The state of each section comes from a small texture. */
export const cableV = `precision highp float; attribute vec3 aDir; attribute vec2 aSide; attribute float aSeg; uniform sampler2D uS; uniform vec2 uRes; uniform float uW,uCount; varying float vKm,vSide; varying vec4 vS; varying vec4 vX; varying float vFace;
void main(){ vS=texture2D(uS,vec2((aSeg+.5)/uCount,.25)); vX=texture2D(uS,vec2((aSeg+.5)/uCount,.75)); vKm=aSide.y; vSide=aSide.x; vec4 a=projectionMatrix*viewMatrix*vec4(position,1.), b=projectionMatrix*viewMatrix*vec4(position+aDir*.01,1.);
  vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; d=length(d)>1e-5?normalize(d):vec2(1.,0.); vec2 n=vec2(-d.y,d.x); float w=uW*(vX.g>.5?1.9:1.)*(1.+.8*vS.r); a.xy+=n*aSide.x*w/uRes*a.w; vFace=dot(normalize(position),normalize(cameraPosition-position)); gl_Position=a; }`
export const cableF = `precision highp float; uniform float uTime,uLayer,uZoom,uDim,uSpeed; varying float vKm,vSide; varying vec4 vS; varying vec4 vX; varying float vFace; ${RAMP}
// vS: load, state (0 ok, .25 cut, .5 off, .75 starting), direction, uptime. vX: break position 0..1, selected, length / 20000 km, -
void main(){ if(vFace<.0) discard; float e=1.-abs(vSide); float core=smoothstep(0.,.55,e); float len=max(vX.b*20000.,1.), st=vS.g; vec3 col; float a;
  float load=vS.r; if(st<.1){ vec3 base= uLayer>4.5&&uLayer<5.5? mix(vec3(1.,.33,.3),vec3(.34,.83,.76),smoothstep(.9,1.,vS.a)) : uLayer>5.5||uLayer<.5? ramp(load) : ramp(load)*.7; float gap=mix(520.,150.,load)*uZoom, sp=(130.+560.*load)*uSpeed*uZoom; float dir=vS.b>.5?1.:-1.; float f=fract((vKm*dir-uTime*sp)/gap+.5); float dot1=smoothstep(.17,.0,abs(f-.5))*step(.02,load); col=base*(.62+.25*load)+vec3(.8,1.,.95)*dot1*.75; a=(.34+.32*load)*core+dot1*core*.8; if(vX.g>.5){ col+=.18; a=min(1.,a+.35);} }
  else if(st<.4){ float x=abs(vKm/len-vX.r)*len; float gap=smoothstep(45.*uZoom,85.*uZoom,x); float dash=step(.42,fract(vKm/(120.*uZoom))); col=vec3(1.,.33,.3); a=core*gap*(.35+.55*dash)*(.75+.25*sin(uTime*4.)); }
  else { float dash=step(.5,fract(vKm/(90.*uZoom))); col=vec3(.63,.55,1.); a=core*(.22+.4*dash); if(st>.6) a*=.6+.4*sin(uTime*5.); }
  gl_FragColor=vec4(col,a*uDim*smoothstep(.0,.12,vFace)); }`
export const nodeV = `precision highp float; attribute float aSize,aType,aCount; attribute vec4 aState; uniform float uPx,uTime; varying float vType,vCount; varying vec4 vSt; varying float vFace;
void main(){ vType=aType; vSt=aState; vCount=aCount; vFace=dot(normalize(position),normalize(cameraPosition-position)); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); float bad=step(.5,aState.x)*step(aState.x,1.5); gl_PointSize=aSize*uPx*(1.+bad*.25); if(vFace<.02) gl_Position=vec4(2.,2.,2.,1.); }`
// aState: x state, y load, z selected, w uptime
export const nodeF = `precision highp float; uniform float uTime,uLayer; uniform sampler2D uDigits; varying float vType,vCount; varying vec4 vSt; varying float vFace; ${RAMP}
float shape(vec2 p,float t){ if(t<.5) return length(p); if(t<1.5) return max(abs(p.x),abs(p.y))*1.12; if(t<2.5) return (abs(p.x)+abs(p.y))*.86; if(t<3.5) return length(p)*1.25; if(t<4.5) return max(abs(p.x)*1.1+p.y*.6,-p.y*1.05)*1.15; if(t<5.5) return max(abs(p.x)*.9+abs(p.y)*.52,abs(p.y)*1.04); if(t<6.5) return length(p)*1.4; float a=atan(p.x,p.y), s=mod(a+.6283,1.2566)-.6283; return length(p)*(.62+.62*abs(s))*1.02; }
float digit(vec2 q,float n){ if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return 0.; return texture2D(uDigits,vec2((q.x+n)/10.,1.-q.y)).a; }
void main(){ vec2 p=gl_PointCoord*2.-1.; bool many=vCount>1.5; float d=many?length(p)*1.3:shape(p*1.75,vType), g=length(p); vec3 col=vec3(.34,.83,.76); float st=vSt.x;
  if(uLayer>5.5) col=ramp(vSt.y); else if(uLayer>4.5) col=mix(vec3(1.,.33,.3),mix(vec3(.98,.76,.3),vec3(.34,.83,.76),smoothstep(.97,1.,vSt.w)),smoothstep(.85,.97,vSt.w)); else if(vType>6.5) col=vec3(.93,.97,.9); else if(vType>5.5) col=vec3(.5,.68,.78); else col=mix(vec3(.26,.62,.62),vec3(.55,.98,.88),vSt.y);
  if(st>.5&&st<1.5) col=vec3(1.,.36,.32); else if(st>1.5&&st<3.5) col=vec3(.66,.58,1.); else if(st>3.5) col=vec3(.55,.66,.8);
  float ring=smoothstep(.13,.05,abs(d-.86)), core=smoothstep(.62,.5,d); if(st>1.5&&st<2.5) core*=.12; if(st>2.5&&st<3.5) core*=.5+.5*sin(uTime*6.);
  if(many) core=smoothstep(.86,.8,d)*.9; float glow=pow(max(0.,1.-g),2.2)*(.28+.55*vSt.y); if(st>.5&&st<1.5) glow+=pow(max(0.,1.-g),1.6)*(.35+.35*sin(uTime*5.));
  float sel=vSt.z*smoothstep(.1,.03,abs(g-.9)); float a=clamp(core+ring*.9+glow+sel,0.,1.)*smoothstep(.02,.18,vFace); vec3 c=col*(core*1.05+ring*.85+glow*1.1)+vec3(1.)*(sel+core*.18);
  if(many){ vec3 inside=mix(vec3(.03,.06,.08),col,.16+.3*vSt.y*step(.5,uLayer)); c=mix(c,inside,core); c+=col*ring*.6; float n=min(vCount,999.), k=n<10.?1.:n<100.?2.:3., w=.42, t=0.; vec2 q=vec2(p.x/w+k*.5,p.y/.8+.5); float i=floor(q.x); if(i>=0.&&i<k){ float dg=mod(floor(n/pow(10.,k-1.-i)+.001),10.); t=digit(vec2(fract(q.x),q.y),dg); } c=mix(c,vec3(.93,.99,.98),t); a=max(a,t*smoothstep(.02,.18,vFace)); }
  gl_FragColor=vec4(c,a); }`
export const satV = `precision highp float; attribute vec4 aOrb; attribute vec2 aInfo; uniform float uTime,uPx; uniform float uOn[12]; varying vec3 vC; varying float vA;
void main(){ float r=aOrb.x, inc=aOrb.y, raan=aOrb.z, ph=aOrb.w+uTime*aInfo.y; vec3 q=vec3(cos(ph),sin(ph)*sin(inc),sin(ph)*cos(inc)); vec3 p=vec3(q.x*cos(raan)+q.z*sin(raan),q.y,-q.x*sin(raan)+q.z*cos(raan))*r; int k=int(aInfo.x+.5); float on=1.; for(int i=0;i<12;i++) if(i==k) on=uOn[i];
  vec3 dir=normalize(cameraPosition-p); float b=dot(p,dir); float hid=(b<0. && dot(p,p)-b*b<1.)?0.:1.; vA=hid*on; vC= k==0?vec3(.75,.95,1.): k==1?vec3(.55,.8,1.): k==2?vec3(1.,.8,.5): k==3?vec3(.7,1.,.75): k>=8?vec3(.34,.83,.76):vec3(.95,.9,.7); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); gl_PointSize=(k<3||k>=8?3.2:4.6)*uPx; }`
export const satF = `precision highp float; varying vec3 vC; varying float vA; void main(){ float g=length(gl_PointCoord*2.-1.); if(vA<.05) discard; gl_FragColor=vec4(vC,(smoothstep(.55,.2,g)+pow(max(0.,1.-g),2.)*.4)*vA*.9); }`
export const starV = `attribute float aS; uniform float uPx; varying float vS; void main(){ vS=aS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); gl_PointSize=(1.+aS*1.6)*uPx; }`
export const starF = `precision mediump float; varying float vS; void main(){ float g=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(mix(vec3(.75,.85,1.),vec3(1.,.93,.8),fract(vS*7.)),smoothstep(1.,.1,g)*(.25+.6*vS)); }`
/** Attacks: particles that fly from many places to the target (0), infected objects (1), shields (2). aB is the place itself for the last two. */
export const warV = `precision highp float; attribute vec3 aB; attribute vec4 aI; uniform float uTime,uPx; varying float vKind,vA,vK;
void main(){ vKind=aI.x; vK=aI.z; vec3 p=aB; float t=fract(aI.y+uTime*(.16+.1*aI.w)); vA=1.;
  if(vKind<.5){ float w=acos(clamp(dot(normalize(position),normalize(aB)),-1.,1.)), s=max(.0001,sin(w)); p=(sin((1.-t)*w)*normalize(position)+sin(t*w)*normalize(aB))/s*(1.004+w*.16*sin(3.14159*t)); vA=smoothstep(0.,.12,t)*(.35+.65*t); }
  vec3 d=cameraPosition-p; float k=clamp(-dot(p,d)/dot(d,d),0.,1.); vec3 q=p+k*d; if(k>0.&&dot(q,q)<.99) vA=0.; float f=dot(normalize(p),normalize(d)); if(vKind>.5) vA*=smoothstep(.0,.2,f);
  gl_Position=vA<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.); gl_PointSize=(vKind<.5?6.+5.*vK*(.4+.6*t):vKind<1.5?26.:30.)*uPx; }`
/** Thin arcs under the sparks of an attack: they brighten towards the target. */
export const arcV = `attribute float aT; varying float vT,vA; void main(){ vT=aT; vec3 p=position, d=cameraPosition-p; float k=clamp(-dot(p,d)/dot(d,d),0.,1.); vec3 q=p+k*d; vA=k>0.&&dot(q,q)<.985?0.:1.; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`
export const arcF = `precision highp float; uniform float uTime; varying float vT,vA; void main(){ float a=vA*(.1+.5*vT*vT+.25*smoothstep(.8,1.,fract(vT*3.-uTime*.6))); gl_FragColor=vec4(1.,.35,.45,a); }`
export const warF = `precision highp float; uniform float uTime; varying float vKind,vA,vK;
void main(){ vec2 p=gl_PointCoord*2.-1.; p.y=-p.y; float g=length(p),a; vec3 c;
  if(vKind<.5){ a=smoothstep(.5,.15,g)+pow(max(0.,1.-g),2.)*.6; c=mix(vec3(1.,.55,.35),vec3(1.,.3,.45),vK); }
  else if(vKind<1.5){ float n=atan(p.y,p.x), spike=.52+.2*pow(abs(cos(n*4.)),6.); a=smoothstep(spike+.08,spike-.02,g)*(.75+.25*sin(uTime*5.))*(1.-.75*smoothstep(.2,.12,min(length(p-vec2(.16,.1)),length(p+vec2(.17,-.05))))); c=vec3(1.,.38,.72); }
  else { float x=abs(p.x), y=p.y, d=max(y-.62-.12*(1.-x*2.), max(x-.56, y<0.?(x/.56)*(x/.56)*.56-y*1.-.72:-1.)); float e=smoothstep(.09,.0,abs(d+.04)); a=e*.95+step(d,0.)*(.14+.08*sin(uTime*2.)); c=vK>.5?vec3(.55,.98,.9):vec3(.34,.83,.76); a*=vK>.5?1.:.6; }
  if(a*vA<.01) discard; gl_FragColor=vec4(c,clamp(a,0.,1.)*vA); }`
/** Rings and sparks that lie on the ground at an incident. */
export const markV = `varying vec2 vP; varying float vFace; void main(){ vP=uv*2.-1.; vec4 w=modelMatrix*vec4(position,1.); vFace=dot(normalize((modelMatrix*vec4(0.,0.,0.,1.)).xyz),normalize(cameraPosition-w.xyz)); gl_Position=projectionMatrix*viewMatrix*w; }`
export const markF = `precision highp float; uniform float uTime,uKind,uK,uSeed; uniform vec3 uCol; varying vec2 vP; varying float vFace;
float h(float n){ return fract(sin(n*91.7+uSeed)*4375.5); }
void main(){ float g=length(vP), a=0.; vec3 col=uCol; if(g>1.||vFace<0.) discard;
  if(uKind<.5){ for(int i=0;i<2;i++){ float t=fract(uTime*.38+float(i)*.5); a+=smoothstep(.05,.0,abs(g-t))*(1.-t); } a+=pow(1.-g,2.)*.34*(.8+.2*sin(uTime*4.)); a*=uK; }
  else if(uKind<1.5){ a=pow(1.-g,3.)*.35; for(int i=0;i<9;i++){ float fi=float(i), t=fract(uTime*(1.1+h(fi))+h(fi+3.)), an=h(fi+floor(uTime*(1.1+h(fi))+h(fi+3.))*3.)*6.283; vec2 q=vec2(cos(an),sin(an))*t*.8; a+=smoothstep(.07*(1.-t)+.01,.0,length(vP-q))*(1.-t); } col=mix(uCol,vec3(1.),.35); }
  else { float t=uK; a=smoothstep(.12,.0,abs(g-t))*(1.-t)*1.2+pow(max(0.,1.-g),2.)*(1.-t)*.7; }
  gl_FragColor=vec4(col,clamp(a,0.,1.)*smoothstep(0.,.2,vFace)); }`
export const zoneF = `precision highp float; uniform vec3 uCol; uniform float uK,uTime; varying vec2 vP; varying float vFace; void main(){ float g=length(vP); if(g>1.||vFace<0.) discard; float a=.16*(1.-g*.5)+smoothstep(.03,.0,abs(g-.97))*.7+.05*sin(g*40.-uTime*3.); gl_FragColor=vec4(uCol,max(0.,a)*uK*smoothstep(0.,.2,vFace)); }`
