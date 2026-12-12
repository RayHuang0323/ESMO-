// One closed cross section, swept in 3D. U follows the complete perimeter
// and V follows the spine. Front/back, underside and ridges are actual faces.
export const volumeVertex = `
vec3 sectionPoint(float form,vec2 st,float age){
  float t=clamp((st.y-.055)/.89,0.,1.), s=st.x*6.2831853;
  float cap=step(.0001,st.y)*(1.-step(.9999,st.y));
  float cx=cos(s)*cap, cz=sin(s)*cap;
  float belly=max(.012,sin(3.1415926*t));
  vec3 p;
  if(form<.5){                     // A plume whips around its folded hot stem.
    float a=t*4.95+age*6.2, fold=s+1.45*t+age*2.1;
    float w=pow(belly,.69)*(.36+.20*(1.-t));
    p=vec3(sin(a)*t*t*.66+w*cos(fold),t*1.24,cos(a)*t*.43+w*.49*sin(fold));
  }else if(form<1.5){              // Broad facets meet a sharp asymmetric spire.
    float cut=t<.18 ? mix(.34,1.,t/.18) : mix(1.,.04,(t-.18)/.82);
    p=vec3(cx*.58*cut+.27*t*t,1.37*t,cz*.45*cut-.13*t);
  }else if(form<2.5){              // Joined leader segments change direction at hard elbows.
    float part=min(4.999,t*5.), k=floor(part), f=fract(part);
    float x0=sin(k*8.1)*.49, x1=sin((k+1.)*8.1)*.49;
    float z0=cos(k*4.5)*.20, z1=cos((k+1.)*4.5)*.20;
    float w=(.039+.078*(1.-t))*(.69+.31*belly);
    p=vec3(mix(x0,x1,f)+cx*w,t*1.31,mix(z0,z1,f)+cz*w);
  }else if(form<3.5){              // Vertical water sheet that turns back over its lip.
    float lip=smoothstep(.40,1.,t), roll=lip*(2.57+age*.65);
    float rise=.73*t+.37*sin(roll);
    float forward=.12*t+.50*(1.-cos(roll));
    float span=(.31+.71*t)*cx, thickness=(.09+.12*lip)*cz;
    p=vec3(span,rise+thickness*sin(roll)+.055*sin(4.*span+age*7.)*t,
      forward+thickness*cos(roll)+.10*sin(span*3.+age*5.)*lip);
  }else if(form<4.5){              // Diamond section laid across a banked cutting arc.
    float a=mix(-1.51,1.28,t), width=(.09+.30*t)*belly;
    float rad=.76+cx*width;
    p=vec3(sin(a)*rad,.24+.49*t+cz*.12*belly,cos(a)*rad-.33+width*.32);
  }else if(form<5.5){              // Sloping metal mantlet, with a raised central bevel.
    float w=.67*(1.-smoothstep(.58,1.,t)*.63);
    p=vec3(cx*w,t*.96,cz*.20+.29*(1.-abs(cx))-.15*t);
  }else if(form<6.5){              // Twining stem, folding blade-like leaf at its tip.
    float a=t*4.35+age*1.49, leaf=smoothstep(.32,.64,t)*(1.-smoothstep(.66,1.,t));
    p=vec3(.30*sin(a)*t+cx*(.08+.43*leaf),t*1.22,.41*(1.-cos(a))*t+cz*(.07+.11*leaf));
  }else if(form<7.5){
    p=vec3(.55*t*t+cx*(.04+.33*(1.-t)),t*1.24,-.27*t*t+cz*.22*(1.-t));
  }else if(form<8.5){              // Bent soundboard with a rising fluted lip.
    float a=t*3.34-1.34;
    p=vec3(sin(a)*.69+cx*.26*belly,.09+.59*t+cz*.12*belly,cos(a)*.71+cx*.14*belly);
  }else if(form<9.5){
    float w=(.08+.27*smoothstep(.31,.61,t))*(1.-smoothstep(.63,1.,t));
    p=vec3(cx*w,1.39*t,cz*w*.63);
  }else if(form<10.5){
    float w=t<.73 ? .47-.11*t : mix(.39,.16,(t-.73)/.27);
    p=vec3(cx*w+.20*t,t*(.94+.19*cx),cz*w*.85);
  }else{
    float a=s+t*1.33-age*.70,w=.13+.36*abs(2.*t-1.);
    p=vec3(cos(a)*w,t,sin(a)*w);
  }
  // Pin the terminal rings to points so the contour stays closed from any angle.
  return p;
}
`;

export const volumeFragment = `
vec4 shadeVolume(float form,float age,vec2 st,vec3 pigment,float alpha,vec3 view){
  vec3 dp=cross(dFdx(view),dFdy(view));
  vec3 n=dp*inversesqrt(max(dot(dp,dp),1.e-9));
  vec3 eye=view*inversesqrt(max(dot(view,view),1.e-8));
  if(dot(n,eye)<0.)n=-n;
  float light=max(dot(n,vec3(-.42,.78,.46)),0.);
  float rim=1.-clamp(dot(n,eye),0.,1.); rim*=rim;
  float t=st.y,s=st.x;
  vec3 dark=pigment*.12,mid=pigment*.87,hot=vec3(.90,.95,1.);
  float accent=0., hotness=.4, opacity=.94;
  if(form<.5){
    float flow=.5+.5*sin(12.57*s+2.4*sin(t*4.6-age*4.2)+t*2.2-age*2.3);
    float hotBase=exp(-t*t*10.5);
    float edgeHeat=(1.-rim)*(.24+.26*flow);
    dark=vec3(.22,.016,.003);mid=mix(pigment,vec3(.97,.17,.009),.67);
    light=.41+.19*light+.17*flow;
    hot=vec3(1.25,.75,.18);
    accent=hotBase*(.53+.24*flow)+edgeHeat*(1.-t)*.31;
    hotness=.92;opacity=.88-.23*smoothstep(.58,1.,t)-.12*rim;
  }else if(form<1.5){
    dark=vec3(.035,.16,.25);mid=mix(pigment,vec3(.14,.51,.74),.53);
    float inclusion=abs(t+.31*s-.58-.11*sin(age*4.));
    accent=(1.-smoothstep(.018,.075,inclusion))*.59+rim*.47;
    hotness=.91;opacity=.86;
  }else if(form<2.5){
    dark=vec3(.04,.08,.34);mid=vec3(.09,.39,.9);hot=vec3(.76,1.05,1.32);
    float returnWave=1.-smoothstep(.03,.29,abs(t-fract(age*1.8)));
    accent=.24+.68*returnWave+.25*rim;hotness=.97;
  }else if(form<3.5){
    dark=vec3(.013,.105,.17);mid=mix(pigment,vec3(.03,.48,.59),.60);
    float foam=smoothstep(.60,.98,t+.095*sin(s*22.+age*7.));
    float wake=sin(14.*t+4.*sin(s*6.28)-age*7.);
    accent=foam*.89+smoothstep(.73,.97,wake)*.21;hotness=.93;opacity=.87;
  }else if(form<4.5 || (form>6.5 && form<7.5)){
    dark=mix(vec3(.037,.018,.11),pigment*.16,.5);
    float edge=pow(max(.0001,abs(cos(s*6.28318))),6.);
    accent=.69*edge+.24*rim;hot=mix(pigment,vec3(.94,.83,1.02),.71);hotness=.92;
  }else if(form<5.5 || (form>9.5 && form<10.5)){
    dark=mix(vec3(.05,.06,.09),pigment*.17,.5);
    float strip=1.-smoothstep(.015,.107,abs(t+s*.6-.43-age*.33));
    accent=strip*.63+rim*.16;hot=mix(pigment,vec3(1.,.79,.42),.49);hotness=.85;
  }else{
    float ribs=smoothstep(.62,.99,sin(17.*t-4.*age+3.*cos(6.28*s)));
    accent=.31*ribs+.37*rim;hot=mix(pigment,vec3(.94,.98,.82),.72);hotness=.82;
  }
  vec3 body=mix(dark,mid,.16+.80*light);
  vec3 col=mix(body,hot,clamp(accent*hotness+rim*.11,0.,.98));
  return vec4(min(col,vec3(1.75)),alpha*opacity);
}
`;
