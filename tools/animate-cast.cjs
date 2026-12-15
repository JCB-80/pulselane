// Authoring pass: node tools/animate-cast.cjs <aligned GLBs> <drafts>
// Final motion pass: python tools/refine-cast.py <drafts> public/art/cast
// All inputs are the front-aligned, metre-high MADHAND UniRig meshes.
// Author once, play standard glTF clips everywhere (including offline iOS).
const fs=require('node:fs'),path=require('node:path'),T=require('three');
const out=process.argv[3];
if(!out)throw Error('Specify a draft folder (final motion is baked separately)');
const input=process.argv[2]; if(!input || path.resolve(input)===path.resolve(out))throw Error('Expected a separate source directory');
const files=fs.readdirSync(input).filter(n=>n.endsWith('.glb')).sort();
if(files.length!==19)throw Error('Expected the complete 19-model set');
const names=['idle','hello','ready','step','perfect','great','hold','flick','combo','fever','shieldBreak','shieldRestore','miss','lastChance','plead','cry','revive','sleep','victory','heart'];
// Torso, neck, paired shoulders, elbows, hips, ears, tail, expressive range.
// Indices are into the original skin, not the node list. No guessed bone names.
const rigs=[
 [2,4,[7,14],[8,15],[20,24],[],[],1],
 [1,2,[11,15],[12,16],[],[5,8],[19,20],.91],
 [1,3,[],[],[],[],[],.76],
 [8,11,[18,22],[19,23],[2,5],[13,15],[],.78],
 [2,4,[7,11],[8,12],[14,18],[],[],1.08],
 [1,2,[],[],[],[],[],.88],
 [8,10,[2,5],[],[],[],[],.64],
 [2,4,[7,14],[8,15],[20,24],[],[],1.05],
 [1,2,[],[],[38,42],[],[],.8],
 [3,6,[],[],[],[],[],.88],
 [2,4,[12,16],[13,17],[20,24],[],[],.66],
 [4,7,[],[],[],[],[],.61],
 [8,18,[10,14],[11,15],[2,5],[],[],.83],
 [2,3,[],[],[20,24],[5,9],[],.84],
 [10,11,[20,36],[21,37],[2,6],[13,16],[],1.03],
 [1,2,[10,6],[11,7],[27,23],[],[],.94]
];
// Normalized binocular and muzzle landmarks, relative to the actual front mesh.
// Keep an animal's eye line intact when its mouth, eyelids and cheeks move.
const face=[
 [0,.092,.733,.598],[.004,.08,.92,.815],[.099,.106,.58,.473],[-.007,.075,.837,.756],
 [0,.073,.823,.76],[.009,.066,.754,.685],[.018,.082,.791,.667],[0,.09,.733,.61],
 [.004,.103,.724,.606],[-.078,.084,.748,.639],[.015,.225,.744,.573],[.16,.086,.84,.75],
 [.089,.084,.80,.717],[0,.076,.562,.487],[0,.101,.642,.485],[-.027,.105,.665,.545]
];
const rad=Math.PI/180, tau=Math.PI*2;
const clamp=x=>Math.max(0,Math.min(1,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x));
const band=(v,a,b,r)=>smooth((v-a)/r)*smooth((b-v)/r);
const q=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(rad*x,rad*y,rad*z,'YXZ'));
const xyz=(x,y,z)=>new T.Vector3(x,y,z);

function animate(file,id){
 const raw=fs.readFileSync(path.join(input,file));
 const end=raw.readUInt32LE(12)+20, d=JSON.parse(raw.toString('utf8',20,end));
 if(d.animations?.length)throw Error('Use original, unanimated models');
 const chunks=[Buffer.from(raw.subarray(end+8))],skin=d.skins[0],nodes=d.nodes,body=d.meshes[0];
 let offset=chunks[0].length;
 function view(bytes){
   const buf=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength),pad=(4-buf.length%4)%4;
   const index=d.bufferViews.push({buffer:0,byteOffset:offset,byteLength:buf.length})-1;
   chunks.push(buf,Buffer.alloc(pad));offset+=buf.length+pad;return index;
 }
 function read(i,Type=Float32Array){
   const a=d.accessors[i],v=d.bufferViews[a.bufferView],b=chunks[0];
   return new Type(b.buffer,b.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),v.byteLength/Type.BYTES_PER_ELEMENT);
 }
 const a=body.primitives[0].attributes,P=read(a.POSITION),J=read(a.JOINTS_0,Uint8Array),W=read(a.WEIGHTS_0);
 if(d.accessors[a.JOINTS_0].componentType!==5121||d.accessors[a.WEIGHTS_0].componentType!==5126)throw Error('Unexpected original weights');
 const objects=nodes.map(n=>{const o=new T.Object3D();if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.translation)o.position.fromArray(n.translation);if(n.scale)o.scale.fromArray(n.scale);return o});
 nodes.forEach((n,i)=>n.children?.forEach(c=>objects[i].add(objects[c])));
 const front=d.scenes[0].nodes[0];
 objects[front].updateMatrixWorld(true);
 const inv=[...read(skin.inverseBindMatrices)],supplements=[];
 // Add a missing pivot only where the generated skeleton has no corresponding
 // appendage. Feather its influence across the original four strongest weights.
 function pivot(parent,name,p,noFalloff){
   const n=skin.joints[parent],o=new T.Object3D(),base=objects[n];
   o.position.copy(base.worldToLocal(xyz(...p)));base.add(o);o.updateMatrixWorld(true);
   const index=nodes.push({name,translation:o.position.toArray()})-1;
   objects.push(o);(nodes[n].children??=[]).push(index);
   // The front-facing yaw is shared by mesh and bones, outside bind space.
   inv.push(...o.matrixWorld.clone().invert().multiply(objects[front].matrixWorld).toArray());
   const joint=skin.joints.push(index)-1;
   supplements.push([joint,noFalloff]);return joint;
 }
 const [spine,neck,arms,elbows,hips,ears,tail,range]=rigs[id-1]||[];
 if(id===3||id===6||id===9||id===10||id===12||id===14){
   // Paw roots (absolute x, height, z), inside edge, lower and upper extent.
   const [cx,x,y,z,lo,bot,top]=({
     3:[.046,.128,.36,.08,.067,.015,.40],6:[.03,.138,.50,0,.124,.088,.55],
     9:[0,.136,.48,0,.127,.12,.535],10:[-.066,.14,.48,.04,.113,.22,.54],
     12:[.14,.085,.43,.08,.04,.0,.48],14:[0,.127,.37,.01,.09,.13,.423]
   })[id];
   for(const s of [1,-1]){
     const joint=pivot(spine,'Paw_'+(s===1?'L':'R'),[cx+s*x,y,z],(vx,vy,vz)=>{
       const side=s*(vx-cx);
       const depth=id===3||id===10||id===12?smooth((vz+.06)/.125):1;
       return smooth((side-lo)/.073)*band(vy,bot-.04,top,.082)*depth*(id===12?.62:1);
     });arms.push(joint);
   }
 }
 if([3,10,13,16].includes(id)){
   const side=id===10?1:-1;
   const baseX=({3:.194,10:.105,13:.12,16:.119})[id];
   const h=id===3?.7:id===10?.40:.21;
   tail.push(pivot(0,'TailBase',[side*baseX,.19,-.108],(x,y,z)=>{
     const behind=smooth((.065-z)/.12);
     return smooth((side*x-baseX)/.087)*band(y,-.03,h+.115,.105)*behind;
   }));
 }
 if(id===17){
   for(const [j,y] of [.258,.484,.665,.848].entries()){
     const r=j<2?.108:.079;
     pivot(0,'Driver_'+j,[0,y,.119],(x,vy,z)=>smooth((z-.015)/.07)*smooth((r-Math.hypot(x,vy-y))/.038));
   }
 }
 if(supplements.length){
   const acc=d.accessors[skin.inverseBindMatrices];acc.bufferView=view(Float32Array.from(inv));acc.count=skin.joints.length;
   for(let v=0;v<P.length/3;v++){
     let coeffs=Array.from({length:4},(_,k)=>[J[4*v+k],W[4*v+k]]);
     for(const [j,fn] of supplements){
       const weight=fn(-P[3*v],P[3*v+1],-P[3*v+2]);if(weight<.001)continue;
       for(const pair of coeffs)pair[1]*=1-weight;coeffs.push([j,weight]);
     }
     if(coeffs.length<=4)continue;
     coeffs.sort((a,b)=>b[1]-a[1]);coeffs.length=4;
     const sum=coeffs.reduce((n,p)=>n+p[1],0);
     coeffs.forEach(([j,w],k)=>{J[v*4+k]=j;W[v*4+k]=w/sum});
   }
 }
 // The automatic skin can attach a short muzzle to an adjacent shoulder
 // or hip. Repaint the cranium and sternum in character space. Preserve
 // the original appendage weights outside the face, especially ears/tails.
 if(id<=16){
   const [center]=face[id-1];
   const [radius,cut,bandwidth,core]=[
     [.32,.495,.10,.103],[.15,.717,.08,.069],[.29,.378,.085,.067],
     [.21,.649,.088,.073],[.157,.722,.089,.05],[.181,.557,.087,.082],
     [.315,.53,.122,.08],[.29,.535,.096,.10],[.246,.511,.108,.084],
     [.272,.525,.096,.084],[.389,.424,.123,.154],[.189,.666,.10,.056],
     [.20,.583,.096,.067],[.176,.40,.089,.073],[.235,.404,.112,.131],
     [.168,.527,.109,.075]
   ][id-1];
   const head=neck;
   const assign=(v,bone,amount)=>{
     if(amount<.0001)return;
     const blend=new Map([[bone,amount]]);
     for(let k=v*4;k<v*4+4;k++)blend.set(J[k],(blend.get(J[k])||0)+W[k]*(1-amount));
     const ranked=Array.from(blend).sort((x,y)=>y[1]-x[1]).slice(0,4);
     const sum=ranked.reduce((n,a)=>n+a[1],0);
     for(let n=0;n<4;n++){
       J[v*4+n]=ranked[n]?.[0]??0;
       W[v*4+n]=(ranked[n]?.[1]??0)/sum;
     }
   };
   for(let v=0;v<P.length/3;v++){
     const x=-P[3*v],y=P[3*v+1],z=-P[3*v+2],dx=Math.abs(x-center);
     const trunk=smooth((core+.068-Math.abs(x-center*.45))/.074)*band(y,Math.min(cut-.19,.237),cut+.097,.096);
     if([1,2,4,5,8,9,13,14,15,16].includes(id))assign(v,spine,trunk);
     const outside=smooth((radius+.011-dx)/.058);
     const lift=smooth((y-cut+bandwidth*.52)/bandwidth);
     const front=smooth((z+.036)/.146);
     const skull=lift*outside;
     const muzzle=front*smooth((radius*.94-dx)/.056)*smooth((y-cut+.04)/.083);
     const earMask=ears.length?1-smooth((y-(id===14?.67:id===15?.765:.849))/.091):1;
     const tailMask=id===3?smooth((z+.11)/.13):1;
     assign(v,head,Math.max(skull,muzzle)*earMask*tailMask);
   }
 }
 // A long arm must not stretch the jacket or tug the ear above it. Remove
 // residual long-distance influences, then diffuse weights along connected
 // triangles rather than through air between the arms and the torso.
 if(id<=16){
   const N=P.length/3,B=skin.joints.length;
   const [height,bottom,inner]=[
    [.545,.226,.124],[.64,.236,.164],[.376,.03,.127],[.63,.455,.106],
    [.686,.444,.091],[.515,.097,.122],[.318,.001,.083],[.56,.314,.126],
    [.503,.171,.151],[.482,.266,.161],[.547,.017,.191],[.449,.00,.031],
    [.62,.337,.125],[.366,.137,.118],[.596,.371,.171],[.818,.311,.174]
   ][id-1];
   const neighbor=Array.from({length:N},()=>new Set());
   for(const p of body.primitives){
     const ix=read(p.indices,Uint16Array);
     for(let v=0;v<ix.length;v+=3)for(let k=0;k<3;k++){
       const x=ix[v+k],y=ix[v+(k+1)%3];neighbor[x].add(y);neighbor[y].add(x);
     }
   }
   const active=new Set([0,spine,neck,...arms,...elbows,...hips,...ears,...tail]);
   const parent=skin.joints.map(i=>skin.joints.indexOf(objects.indexOf(objects[i].parent)));
   const group=skin.joints.map((_,n)=>{
     while(n>0&&!active.has(n))n=parent[n];
     return Math.max(n,0);
   });
   let field=new Float32Array(N*B),next=new Float32Array(N*B);
   for(let v=0;v<N;v++){
     const x=-P[v*3],y=P[v*3+1],z=-P[v*3+2],dist=Math.abs(x),at=v*B;
     const lateral=id===10?x+.064:id===13?x-.074:id===6?x-.028:x;
     const top=height+(id===16?.15:id===15?.067:.033);
     const mask=band(y,bottom-.066,top+.02,.091)*smooth((Math.abs(lateral)-inner+.035)/.085);
     for(let k=0;k<4;k++){
        const bone=group[J[4*v+k]],weight=W[4*v+k];
        if(!weight)continue;
        let factor=1;
        const armIndex=Math.max(arms.indexOf(bone),elbows.indexOf(bone));
        if(armIndex>=0){
          factor=mask*((armIndex===0)===(lateral>0)?1:0);
          if(id===11)factor*=smooth((z+.028)/.133);
          if(id===16)factor*=smooth((.16-z)/.137);
        }else if(hips.includes(bone)){
          const knee=id===5?.408:id===13?.34:id===16?.39:id===11?.22:.28;
          factor=smooth((knee+.092-y)/.153);
        }else if(tail.includes(bone)){
          factor=id===3?1:smooth((.088-z)/.155);
        }
        field[at+bone]+=factor*weight;
        field[at+(y>height+.054&&id!==16&&id!==12?neck:spine)]+=weight*(1-factor);
     }
     if(id===16&&dist>.251&&y>.306){
       // Both membranes open out from the shoulder ridge, with a delayed
       // second joint following each wing tip. No jaw or tail weights.
       const flap=smooth((dist-.251)/.097)*smooth((y-.306)/.135);
       const tip=smooth((dist-.335)/.133);
       for(const b of active)field[at+b]*=1-flap;
       const side=x>0?0:1;field[at+arms[side]]+=(1-tip)*flap;field[at+elbows[side]]+=tip*flap;
     }
   }
   const joints=[...active];
   // Wider diffusion across the shoulder seam for raised arms and wing roots.
   const passes=[20,30,15,37,22,29,18,24,28,19,17,16,23,19,38,34][id-1];
   for(let pass=0;pass<passes;pass++){
     for(let v=0;v<N;v++){
       const at=v*B,lambda=.67/(neighbor[v].size||1);
       for(const b of joints)next[at+b]=field[at+b]*(neighbor[v].size ? .33 : 1);
       for(const k of neighbor[v]){
         const start=k*B;
         for(const b of joints)next[at+b]+=field[start+b]*lambda;
       }
     }
     [field,next]=[next,field];
   }
   for(let v=0;v<N;v++){
     const at=v*B;
     joints.sort((a,b)=>field[at+b]-field[at+a]);
     let sum=0;
     // Soften the fourth-weight cutoff to avoid a visible discontinuity.
     const cutoff=field[at+joints[4]]||0;
     for(let k=0;k<4;k++){
        const j=joints[k];J[4*v+k]=j;
        const value=Math.max(0,field[at+j]-cutoff);
        W[4*v+k]=value;sum+=value;
     }
     if(!(sum>.001))throw Error('Empty skin '+file);
     for(let k=0;k<4;k++)W[4*v+k]/=sum;
   }
 }
 // Two sparse blend shapes, shared by both front and side primitives. Only
 // deform the surface in front of the skull. The source has baked fur textures.
 if(id<=16){
   const [cx,half,y,mouth]=face[id-1],targets=[];
   for(const eye of [true,false]){
     const idx=[],delta=[],min=[0,0,0],max=[0,0,0];
     for(let i=0;i<P.length/3;i++){
       const x=-P[3*i]-cx,dy=P[3*i+1]-(eye?y:mouth),z=-P[3*i+2];
       const width=id===11?.145:eye?.062:.135, height=id===11?.119:eye?.068:.078;
       const dx=eye?Math.abs(x)-half:x,mask=Math.exp(-((dx/width)**2+(dy/height)**2)*1.22)*smooth((z+.012)/.093);
       if(mask<.015)continue;
       const vec=eye?[0,-dy*.85*mask,.002*mask]:[-x*.068*mask,(Math.abs(x)*.31-.004)*mask,-.01*mask];
       idx.push(i);delta.push(...vec);
       vec.forEach((v,k)=>{min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v)});
     }
     if(!idx.length)throw Error(file+' face mask');
     targets.push({POSITION:d.accessors.push({type:'VEC3',componentType:5126,count:P.length/3,min,max,
       sparse:{count:idx.length,indices:{componentType:5123,bufferView:view(Uint16Array.from(idx))},values:{bufferView:view(Float32Array.from(delta))}}})-1});
   }
   body.weights=[0,0];body.extras={targetNames:['Blink','Smile']};for(const prim of body.primitives)prim.targets=targets;
 }
 const joint=i=>skin.joints[i];
 const axes=skin.joints.map(n=>objects[n].parent.getWorldQuaternion(new T.Quaternion()));
 const prop=id>16,steps=prop?40:60;
 d.animations=[];
 function data(values,type,size,extent={}){
   return d.accessors.push({bufferView:view(Float32Array.from(values)),componentType:5126,count:values.length/size,type,...extent})-1;
 }
 const time=data(Array.from({length:steps+1},(_,i)=>2*i/steps),'SCALAR',1,{min:[0],max:[2]});
 for(const name of prop?['standby','pulse','sweep','finale']:names){
   const tracks=new Map(),channels=[],samplers=[];
   // Motion envelopes are in world coordinates. The contact pass consumes
   // these roles and flight heights, then strips them from the shipping GLB.
   const flight=[];
   function set(node,key,values){
     const k=node+':'+key;
     if(!tracks.has(k))tracks.set(k,{node,key,values:[]});
     tracks.get(k).values.push(...values);
   }
   function rotate(n,x,y,z){
     const r=axes[n],local=r.clone().invert().multiply(q(x,y,z)).multiply(r).multiply(objects[joint(n)].quaternion).normalize();
     set(joint(n),'rotation',local.toArray());
   }
   function slide(n,x,y,z){
     const v=xyz(x,y,z).applyQuaternion(axes[n].clone().invert()).add(objects[joint(n)].position);
     set(joint(n),'translation',v.toArray());
   }
   for(let frame=0;frame<=steps;frame++){
     const t=(frame%steps)/steps,phase=t*tau,sw=Math.sin(phase),bop=Math.sin(phase*2),cos=Math.cos(phase);
     if(prop){
       const power={standby:.17,pulse:.73,sweep:.92,finale:1}[name],pan=name==='sweep'?sw:Math.sin(phase*(name==='finale'?2:1))*.68;
       const pulse=Math.pow(.5+.5*Math.cos(phase*(name==='pulse'?4:2)),3);
       if(id===17){
         rotate(0,0,1.2*pan*power,.44*sw*power);
         for(const [j] of supplements)slide(j,0,0,power*(.026-.002*(j-6))*pulse);
       }else{
         // Rotate the lamp in its yoke while the weighted base stays planted.
         const axis=id===18?1:2;
         rotate(axis,(id===18?11:8)*power*(bop-.3),power*pan*(id===18?41:29),4*sw*power);
         rotate(axis+1,-power*6*pulse,power*5*Math.sin(phase-.44),0);
       }
       continue;
     }
     // Phase is normalized over one phrase. Ballistic arcs have a short
     // compression before lift-off, then a faster deceleration on landing.
     const env=band(t,0,1,.16),arch=Math.sin(Math.PI*t)**2;
     const beat=(center,radius)=>smooth(1-Math.abs(t-center)/radius);
     const lead=Math.sin(phase+.36),follow=Math.sin(phase-.39),settle=Math.sin(phase*2-.76);
     const breath=Math.sin(phase-.13*id),tempo=.9+.1*Math.cos(id);
     const seated=[3,7,11,12].includes(id);
     let gather=0,blinkCue=0;
     function jump(start,end){
       const u=clamp((t-start)/(end-start));
       return 4*u*(1-u);
     }
     const up=jump(.19,.76),rise=jump(.08,.52),second=jump(.58,.935);
     const pop=Math.pow(.5-.5*cos,3),spark=Math.sin(phase*4);
     let lift=0,side=0,yaw=0,roll=0,lean=0,nod=0,look=0,tilt=0,left=0,right=0,reach=0,bend=0,stride=0,fold=0,shut=0,smile=0;
     const together=a=>{left=right=a};
     switch(name){
       case 'idle':
         lean=1.8*breath; nod=-2.5*follow; look=3.8*lead+4*beat(.63,.16); tilt=2*cos;
         left=3+2*sw;right=2.8+2.4*follow; smile=.25;break;
       case 'hello':
         right=env*(53+13*Math.sin(phase*3-.64));left=-7*arch+3*follow;
         roll=5*sw-4*arch;look=-10*band(t,0,.83,.23);tilt=-7*arch+3*settle;
         side=.023*arch;reach=9*env;bend=env*(10+8*Math.sin(phase*3-1.12));smile=env;break;
       case 'ready':
         lean=9*arch;nod=4*sw;fold=9*arch;reach=21*env; together(9*arch+4*bop);look=12*sw;break;
       case 'step':
         stride=8*sw;side=-.032*lead;roll=5*follow;left=13+14*follow;right=13-14*follow;
         nod=5*settle;yaw=-9*sw;lift=.015*sw*sw;fold=10*cos*cos;smile=.51;break;
       case 'perfect':
         lift=.132*up;fold=13*(rise+second)*(1-up);lean=7*rise-6*up;tilt=-11*up;right=72*up;left=21*up;bend=14*up;stride=18*up;smile=env;break;
       case 'great':
         roll=-6*arch;look=8*arch;nod=13*rise-4*second;left=32*arch;right=14*arch;reach=15*arch;smile=arch;break;
       case 'hold':
         together(31*env+6*bop);reach=22*env;lean=7*arch;look=11*sw;tilt=6*bop;side=.021*sw;break;
       case 'flick':
         side=.052*sw;roll=8*sw;yaw=22*sw;left=54*rise;right=56*second;reach=19*env;stride=-12*sw;tilt=-6*bop;smile=arch;break;
       case 'combo':
         lift=.017*sw*sw;fold=13*cos*cos;side=-.039*lead;stride=12*sw;
         yaw=-11*sw;roll=-6*follow;left=49*beat(.295,.24)+6*arch;right=55*beat(.769,.22)+4*arch;
         reach=7+5*settle;bend=9*arch+5*settle;nod=6*settle;look=6*lead;tilt=8*follow;smile=env;break;
       case 'fever':
         lift=.111*(rise+second);roll=8*bop;yaw=18*sw;together(24+23*(1-Math.cos(phase*2)));reach=7*bop;tilt=-9*sw;stride=19*sw;smile=1;break;
       case 'shieldBreak':
         lift=.09*rise;lean=-11*rise+7*second;side=.013*spark*env;nod=-9*rise;look=14*bop*env;tilt=6*spark*env;together(39*rise+9*second);shut=second;smile=-.75*env;break;
       case 'shieldRestore':
         fold=13*rise;lean=7*rise;nod=-8*arch;reach=27*rise;together(47*second+19*arch);lift=.064*second;smile=arch;break;
       case 'miss':
         lean=13*arch;roll=-5*arch;look=-8*bop;nod=12*arch;together(-14*arch);shut=env*.88;smile=-env;break;
       case 'lastChance':
         fold=8*arch;lean=6*env;reach=29*arch;together(18*arch+7*spark);tilt=6*sw;nod=6*spark*env;smile=-arch*.7;break;
       case 'plead':
         // Gather the paws, ask twice, then release. Let the gaze arrive
         // first and the second paw trail the lead. No held T-pose plateau.
         {
           const wind=beat(.112,.112),ask=beat(.349,.197),echo=beat(.682,.187);
           const cradle=band(t,.07,.978,.239);
           gather=cradle*(id===8?1:id===1||id===5 ? .83 : .38);
           reach=16*cradle+17*ask+14*echo-4*wind;
           bend=24*cradle+7*beat(.399,.174)+6*beat(.727,.173);
           right=-17*cradle+12*ask+7*echo-3*wind;
           left=-15*cradle+8*beat(.391,.194)+13*beat(.716,.176);
           side=.011*follow;roll=2.8*follow;lean=4*cradle+7*wind+3.8*beat(.52,.12);
           yaw=4*follow;look=6*lead;tilt=12*follow;
           nod=6*wind-12*ask-10*echo+2.6*settle;
           fold=11*wind+8*beat(.521,.118)+5*beat(.87,.115);
           blinkCue=.72*beat(.15,.054);smile=-.65*cradle+.36*echo;
         }
         break;
       case 'cry':
         lean=8*env+3*spark;nod=11*env+3*spark;look=9*sw;reach=27*env;bend=23*env;left=8*env+6*spark;right=8*env-6*spark;shut=.95*env;smile=-env;break;
       case 'revive':
         fold=12*rise;lean=17*rise-6*second;lift=.151*jump(.33,.89);yaw=-19*sw;nod=-8*arch;together(63*jump(.31,.95));shut=rise;smile=second;break;
       case 'sleep':
         lean=14+2*sw;nod=14+4*Math.sin(phase-.4);tilt=17+2*sw;together(-11+2*cos);fold=11+1.3*sw;shut=1;break;
       case 'victory':
         lift=.119*rise+.082*second;together(50*env+17*(rise+second));yaw=18*sw;tilt=-6*sw;look=-8*sw;stride=-18*sw;nod=-6*arch;smile=1;break;
       case 'heart':
         bend=22*rise;reach=27*arch;gather=.84*rise;
         right=-16*rise+41*beat(.73,.215);left=-16*rise+36*beat(.77,.218);
         lean=10*beat(.368,.321)-4*second;tilt=-10*arch;nod=5*follow;look=4*bop;smile=env;shut=.8*pop;break;
     }
     const drake=id===16, imp=id===15;
     // A long-bodied quadruped bows and steps, the frog springs and the
     // drake beats its membranes; keep their planted pivots close to ground.
     const height=(id===11?1.37:id===12?.65:imp?1.19:1);
     const strength=range*([1,.85,.68,.81,.95,.81,.93,.98,.88,1,.60,1,.76,1,.61,.44][id-1]);
     const airborne=['perfect','fever','shieldBreak','shieldRestore','revive','victory'].includes(name);
     const sink=airborne?(name==='perfect'||name==='revive'
       ? beat(name==='perfect'?.146:.265,.13)+.82*beat(name==='perfect'?.814:.934,.064)
       : beat(.045,.044)+.7*beat(.55,.072)+.44*beat(.951,.049)):0;
     const down=.00097*fold+.021*sink,travel=seated?.38:id===6?.66:.92;
     const jumpHeight=airborne?lift*height:0;
     flight.push(jumpHeight);
     // Shift the centre of gravity before raising a foot. The rib cage
     // expands independently of the stance, even during quiet expressions.
     set(front,'translation',[side*range*travel,jumpHeight+travel*((airborne?0:lift)-down+.003*breath),
       .016*arch*(name==='heart'?1:0)+.006*follow*travel]);
     set(front,'rotation',q(0,yaw*range*travel,roll*.23*range).multiply(objects[front].quaternion).toArray());
     rotate(spine,(lean+sink*6+1.45*breath)*range,look*.29-yaw*.16,(roll*.76+.85*breath)*range);
     rotate(neck,(nod-lean*.27-.85*breath)*range,look*.76*range,(tilt-roll*.21)*range);
     arms.forEach((n,k)=>{
       const s=k?-1:1,wave=phase*2-.13*k;
       const flap=drake?(name==='sleep'?2:14+lift*42)*(Math.sin(wave-.18)+.19*Math.sin(wave*2)):0;
       // Let the scapula carry the large movement and keep some bend
       // in the arm rather than forcing a straight arm through the head.
       const swing=k?left:right;
       const hand=swing>45?45+(swing-45)*.69:swing;
       rotate(n,(-reach+2.2*breath+1.8*s*follow)*strength,
         -s*((reach*.56+gather*23)*strength+flap),
         s*((hand-3.5*sink+1.7*tempo*follow)*strength+flap*.7));
     });
     elbows.forEach((n,k)=>{
       const s=k?-1:1,flap=drake?Math.sin(phase*2-.91-k*.13)*(name==='sleep'?1.5:10):0;
       rotate(n,-bend*range+2.3*follow,-s*(bend*.5+gather*13+flap),
         s*(strength*(.29*(k?left:right)+3*settle)+flap*.75));
     });
     hips.forEach((n,k)=>rotate(n,(fold*.43+sink*7+(k?-1:1)*stride)*strength,0,(k?1:-1)*fold*.16));
     ears.forEach((n,k)=>rotate(n,(id===14?8:3.5)*settle-nod*.21,0,(k?1:-1)*(id===14?8:4)*follow));
     tail.forEach((n,k)=>rotate(n,4*settle,13*Math.sin(phase-k*.52-.54)-yaw*.27,7*Math.cos(phase-k*.55-.59)));
     const blink=Math.max(shut,blinkCue,Math.pow(.5+.5*Math.cos(phase+id*.73),name==='plead'?96:64));
     set(nodes.findIndex(n=>n.mesh===0),'weights',[blink,smile]);
   }
   for(const {node,key,values} of tracks.values()){
     const width=values.length/(steps+1);
     if(values.some(n=>!Number.isFinite(n))||!Number.isInteger(width))throw Error(file+' '+name+' invalid track');
     const output=data(values,key==='rotation'?'VEC4':key==='weights'?'SCALAR':'VEC3',key==='weights'?1:width);
     channels.push({sampler:samplers.push({input:time,output,interpolation:'LINEAR'})-1,target:{node,path:key}});
   }
   const clip={name,channels,samplers};
   if(!prop)clip.extras={flight};
   d.animations.push(clip);
 }
 if(!prop)d.extras={motion:{spine:joint(spine),neck:joint(neck),arms:arms.map(joint),elbows:elbows.map(joint),
   tail:tail.map(joint),ears:ears.map(joint)}};
 d.buffers[0].byteLength=offset;
 const str=Buffer.from(JSON.stringify(d)),json=Buffer.alloc(Math.ceil(str.length/4)*4,32);str.copy(json);
 const hdr=Buffer.alloc(20),b=Buffer.alloc(8);
 hdr.write('glTF');hdr.writeUInt32LE(2,4);hdr.writeUInt32LE(28+json.length+offset,8);hdr.writeUInt32LE(json.length,12);hdr.write('JSON',16);
 b.writeUInt32LE(offset,0);b.write('BIN',4);
 const target=path.join(out,file);
 fs.writeFileSync(target+'.partial',Buffer.concat([hdr,json,b,...chunks]));fs.renameSync(target+'.partial',target);
}
fs.mkdirSync(out,{recursive:true});files.forEach((file,index)=>animate(file,index+1));
