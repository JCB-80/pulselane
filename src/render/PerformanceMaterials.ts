import * as T from 'three';

// These materials write display RGB into the same transparent, un-tonemapped
// target as GlassTrack. The image is the venue plate already resident on the GPU.
export function concertMaterials(venue:T.Texture, lane:number) {
  const uniforms={
    venue:{value:venue}, prism:{value:0}, veil:{value:0}, clock:{value:0}, power:{value:0},
    edge:{value:0}, strike:{value:0}, level:{value:0},
    laneColor:{value:new T.Vector3(...laneColors[lane])},
  };
  const palette=`
    uniform sampler2D venue;
    uniform float prism,veil,clock,power,edge,strike,level;
    uniform vec3 laneColor;
    const vec3 brass=vec3(1.,.56,.13), rose=vec3(1.,.35,.65);
    vec3 base(){ return mix(mix(brass,mix(rose,laneColor,.42),prism),vec3(.03,1.,.74),veil); }
    vec3 secondary(){ return mix(vec3(1.,.22,.024),vec3(.55,.18,1.),max(prism,veil)); }
    float bell(float d,float w){return exp(-d*d/(w*w));}
  `;
  const surface=`
    varying vec3 vNormal,vEye,vLocal;
    void main(){
      vLocal=position;
      vec4 point=vec4(position,1.);
      vec3 n=normal;
      #ifdef USE_INSTANCING
        mat3 m=mat3(instanceMatrix);
        n=m*(n/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
        point=instanceMatrix*point;
      #endif
      vEye=-(modelViewMatrix*point).xyz;
      vNormal=normalize(normalMatrix*n);
      gl_Position=projectionMatrix*vec4(-vEye,1.);
    }
  `;
  const studio=palette+`
    varying vec3 vNormal,vEye,vLocal;
    vec3 environment(vec3 r) {
      vec3 plate=texture2D(venue,vec2(.5+.45*r.x,.64+.28*r.y)).rgb;
      float lights=bell(r.y-.41*r.x-.28,.068)+.67*bell(r.x+.69,.026)+.7*bell(r.y+.56,.075);
      return .54*plate+vec3(.04,.07,.13)+vec3(1.,.93,.86)*lights;
    }
  `;
  // A single moving extrusion, with a polished shoulder and an illuminated
  // leading face. All distances here are relative to the release point.
  const body=new T.ShaderMaterial({uniforms,vertexShader:surface,fragmentShader:studio+`
    void main(){
      vec3 v=normalize(vEye), n=normalize(vNormal);
      float x=vLocal.x/.39;
      float progress=clamp(edge/vEye.z,0.,1.);
      float fresnel=pow(1.-max(0.,dot(v,n)),3.);
      float rim=smoothstep(.69,.94,abs(x));
      float beat=sin(progress*7.-clock*3.14159+x*1.8);
      float cut=mix(.38+.34*beat,.07+.57*abs(x+progress*.38),prism);
      vec3 glass=mix(laneColor,base(),.16+rim*.37);
      vec3 ref=environment(reflect(-v,n));
      vec3 col=glass*(.35+.54*progress+.21*cut+.16*power);
      col+=ref*(.22+fresnel*.56)+.3*base()*rim;
      col+=.5*bell(abs(x)-.77,.055)*mix(vec3(1.),base(),.43);
      if(veil>.5){
        float wave=sin(11.*progress-clock*2.3+x*3.);
        col+=.32*mix(secondary(),base(),.5+.5*wave)*(.65+.35*progress);
      }
      col+=.31*pow(.5+.5*beat,6.);
      col=mix(col,base()+.35,smoothstep(.924,.987,progress));
      col+=vec3(.92,.95,1.)*(smoothstep(.976,.998,progress)+.42*strike*progress);
      gl_FragColor=vec4(mix(vec3(.88,.8,.86),col,smoothstep(0.,.19,progress)),1.);
    }
  `});
  // Milled rings for Orbit, incandescent motes for Finale.
  const jewel=new T.ShaderMaterial({uniforms,vertexShader:surface,transparent:true,depthWrite:false,
    fragmentShader:studio+`
    void main(){
      vec3 v=normalize(vEye), n=normalize(vNormal);
      vec3 r=reflect(-v,n);
      float facing=abs(dot(n,v)), f=pow(1.-facing,3.);
      vec3 env=environment(r);
      float angle=atan(vLocal.z,vLocal.x);
      vec3 color;
      if(veil>.5){
        color=mix(vec3(.40,1.,.88),vec3(.97,.71,1.),.5+.5*sin(clock*2.+angle))+.41*env+.28*f;
      }else if(prism>.5){
        color=mix(base(),vec3(1.,.84,.48),.53+.38*sin(clock*3.+angle))+.46*env+.39*f;
      }else{
        float glint=pow(max(0.,cos(3.*angle+.8*clock)),16.);
        float groove=1.-smoothstep(.004,.009,abs(vLocal.y));
        color=(.34+env*1.53+.29*f)*vec3(1.,.71,.32);
        color+=vec3(1.,.84,.57)*(.55*groove+.78*glint)+.15*laneColor;
      }
      gl_FragColor=vec4(color,.92*smoothstep(0.,.29,power));
    }
  `});
  // These effects are composited on a transparent canvas. Derive coverage
  // from emitted light so an empty volume never leaves a black silhouette.
  const emission={
    transparent:true,depthWrite:false,blending:T.CustomBlending,
    blendSrc:T.OneFactor,blendDst:T.OneFactor,
    blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
  } as const;
  const output=`
    vec4 emitLight(vec3 light) {
      return vec4(light,clamp(max(light.r,max(light.g,light.b)),0.,1.));
    }
  `;
  // A separate tapered shaft per spotlight lets the fan twist around the
  // central column in depth. Fade the cap before it reaches the launch point.
  const fan=new T.ShaderMaterial({...emission,uniforms,vertexShader:surface,fragmentShader:palette+output+`
    varying vec3 vNormal,vEye,vLocal;
    void main(){
      float y=clamp(vLocal.y,0.,1.);
      // Evaluate the transverse profile in the shaft's cross section.
      // Looking down from the player must not extinguish a thin spotlight.
      float facing=clamp(abs(dot(normalize(vNormal.xz),normalize(vEye.xz))),0.,1.);
      float beam=pow(facing,3.)+.56*pow(facing,24.);
      float scan=bell(y-fract(clock*.5),.075);
      float taper=(1.-smoothstep(.42,1.,y))*smoothstep(0.,.07,y);
      vec3 tint=mix(base(),secondary(),.5+.5*sin(clock*1.57-y*4.+vNormal.x*2.));
      tint=mix(tint,vec3(1.,.73,.27),.74*bell(y-.28,.18));
      float glint=pow(facing,42.)*(.28+.48*scan);
      gl_FragColor=emitLight((tint*beam*.79+glint)*power*taper*(.57+.44*level));
    }
  `});
  // Fold each sheet in depth before applying its own sweep about the key.
  // All the filaments belong to one continuous surface, never extra notes.
  const curtain=new T.ShaderMaterial({...emission,uniforms,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:palette+`
      varying vec2 cloth;
      varying float path,fold;
      void main(){
        float layer=float(gl_InstanceID);
        float x=position.x,y=position.y;
        float phase=clock*1.57+2.094*layer+laneColor.g*1.6;
        float ripple=sin(y*7.5-phase+1.5*x);
        float span=.086+(.32+.094*level)*sin(2.41*y);
        float bend=y*(.13*sin(phase-y*5.)+.05*ripple);
        fold=sin(5.*x+phase-y*4.);
        vec3 wave=vec3(span*x+bend,y*(.88+.07*ripple+.045*fold),span*(.32*fold+.23*ripple));
        path=phase;cloth=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(wave,1.);
      }
    `,
    fragmentShader:palette+output+`
      varying vec2 cloth;
      varying float path,fold;
      void main(){
        float x=cloth.x,y=cloth.y;
        float spin=.5+.5*sin(6.*y-path+x*2.1+fold*.36);
        vec3 jade=vec3(.012,1.,.64), lilac=vec3(.64,.15,1.);
        vec3 silk=mix(jade,lilac,smoothstep(.05,.96,spin));
        float fine=pow(.5+.5*cos(x*51.+fold*.92),9.);
        float bright=pow(.5+.5*cos(x*10.+path-.8*fold),4.);
        float glint=bell(abs(x)-.94,.042);
        float ridge=bell(y-.76-.046*fold,.013);
        float through=bell(y-fract(clock*.31),.087);
        float fade=smoothstep(0.,.09,y)*(1.-smoothstep(.64,1.,y));
        float flux=(.094+.096*fine+.27*bright+.62*glint+.46*ridge)*(1.+.6*through);
        vec3 light=flux*silk+vec3(.57,.99,1.)*(.14*through*bright+.24*glint+.18*ridge);
        gl_FragColor=emitLight(light*fade*power*(.66+.16*level));
      }
    `});
  // Intersect the camera ray with a capped cylinder in unit space. Integrate
  // density only inside its real volume. Back faces never add a second shaft.
  const column=new T.ShaderMaterial({...emission,uniforms,vertexShader:`
      varying vec3 entry,eye;
      void main(){
        entry=position;
        eye=inverse(modelViewMatrix)[3].xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:palette+output+`
      varying vec3 entry,eye;
      void main(){
        vec3 dir=normalize(entry-eye);
        float a=max(.00001,dot(dir.xz,dir.xz)), b=dot(entry.xz,dir.xz);
        float leave=(-b+sqrt(max(0.,b*b-a*(dot(entry.xz,entry.xz)-1.))))/a;
        if(abs(dir.y)>.00001) leave=min(leave,(step(0.,dir.y)-entry.y)/dir.y);
        float ds=clamp(leave,0.,2.6)/6.;
        vec3 axis=entry+dir*clamp(-b/a,0.,max(0.,leave));
        float h=clamp(axis.y,0.,1.);
        float fromAxis=length(axis.xz);
        // Resolve the thin central filament analytically: it is narrower
        // than the step used to integrate the surrounding haze.
        float lightFalloff=1.-smoothstep(.11,1.,h);
        float pulse=.92+.08*cos(clock*6.283-h*13.);
        vec3 tint=mix(base(),secondary(),.52*h);
        float coreRadius=.065+.034*h;
        vec3 filament=lightFalloff*pulse*(tint*bell(fromAxis,.22)*.73+
          mix(vec3(.43,.92,1.),base(),.56)*bell(fromAxis,coreRadius)*.42);
        vec3 p=entry+dir*(ds*.5);
        vec3 sum=vec3(0.);
        for(int i=0;i<6;i++){
          float y=clamp(p.y,0.,1.);
          float taper=.43+.49*sqrt(y);
          vec2 local=p.xz/taper;
          float d=length(local);
          float spin=clock*2.7-y*6.;
          float wave=dot(local,vec2(cos(spin),sin(spin)));
          float fluting=.55+.45*cos(22.*wave+prism*9.*y);
          float shell=bell(d-.68,.105)*fluting;
          float core=exp(-4.3*d*d);
          float fade=(1.-smoothstep(.0,.99,y))*(.89+.11*sin(19.*y-clock*5.));
          vec3 color=mix(mix(base(),secondary(),.19+.81*y),laneColor,.22);
          sum+=fade*(color*(core*.95+shell*(.81+.78*level))+
            color*.27*exp(-2.*d*d));
          p+=dir*ds;
        }
        gl_FragColor=emitLight(((sum*ds*.72+filament)*(1.-veil*.51))*power);
      }
    `});
  return {uniforms,body,jewel,column,fan,curtain};
}

const laneColors:[number,number,number][]=[[.06,.84,1],[1,.18,.54],[1,.68,.09]];
