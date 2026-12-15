import {icon} from './ConsoleControls';
import * as T from 'three';
import {castLights, ActorSlot} from '../render/CastActor';
import {CAST, isGuest, PASS_CAST, passLevel, TIER_CAST, unlockedActors} from '../config/cast.ts';
import {FIXTURE_MOVES, MOVES, type Clip} from '../gameplay/CastCues.ts';
import {TIERS} from '../gameplay/LeagueRules';
import {pick} from '../i18n/i18n';
import type {OfflineStorage} from '../services/OfflineStorage';

const labels:Record<Clip,[string,string,string]>={
  idle:['호흡','Breathe','ひと息'],hello:['손 인사','Wave','手を振る'],ready:['준비','Get ready','構える'],
  step:['스텝','Step','ステップ'],perfect:['퍼펙트','Perfect','パーフェクト'],great:['끄덕이기','Nod','うなずく'],
  hold:['롱 노트','Hold','長押し'],flick:['플릭','Flick','フリック'],combo:['콤보 댄스','Combo dance','コンボダンス'],
  fever:['피버 점프','Fever jump','フィーバー'],shieldBreak:['실드 파괴','Shield break','シールド破壊'],
  shieldRestore:['실드 회복','Shield refill','シールド回復'],miss:['실수','Miss','ミス'],
  lastChance:['마지막 기회','Last chance','ラストチャンス'],plead:['응원 요청','Cheer me on','応援して'],
  cry:['울음','Cry','泣く'],revive:['부활','Revive','復活'],sleep:['잠들기','Sleep','眠る'],
  victory:['승리','Victory','勝利'],heart:['하트 날리기','Send hearts','ハートを送る'],
  standby:['대기','Stand by','待機'],pulse:['맥동','Pulse','パルス'],sweep:['스윕','Sweep','スイープ'],finale:['피날레','Finale','フィナーレ']
};
const japaneseCast=['クマ','カワウソ','ハチワレ猫','パンダ','キツネ','ペンギン','子犬','トラ','コアラ','レッサーパンダ','カエル','子羊','アライグマ','王冠ウサギ','ベースインプ','炎の竜','ウーファー','レーザー','スポットライト'];
function title(id:number){const [,ko,en]=CAST[id-1];return pick(ko,en,japaneseCast[id-1])}
export function passCastNames(level:number){return PASS_CAST.filter(id=>passLevel(id)===level).map(title).join(' · ')}
const motionLabel=(id:Clip)=>pick(...labels[id]);

// Only one menu portrait renderer. Never make a WebGL context per row.
// Rank polls, returning to the lobby and rapid selections invalidate old mounts.
let booth: {renderer:T.WebGLRenderer;slot:ActorSlot;scene:T.Scene;camera:T.OrthographicCamera}|undefined;
let generation=0;
function getBooth(){
  if(booth)return booth;
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true});
  if(!context)return;
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene=new T.Scene(),slot=new ActorSlot();
  castLights(scene);scene.add(slot.root);
  const camera=new T.OrthographicCamera(-.85,.85,1.3,-.08,.01,20);
  camera.position.z=5;
  renderer.setClearColor(0,0);
  return booth={renderer,scene,slot,camera};
}
interface PreviewControls { play:boolean; progress:(phase:number)=>void }
export function portrait(parent:Element|null,id:number,moves:readonly Clip[],style:string,controls?:PreviewControls){
  if(!parent||parent.closest('.nb-hidden'))return;
  const display=getBooth();
  if(!display){
    const status=parent.parentElement?.querySelector('[data-preview-status]');
    if(status)status.textContent=pick('3D 미지원 기기','WebGL 2 required','WebGL 2 必須');
    return;
  }
  const {renderer,scene,slot,camera}=display;
  const canvas=renderer.domElement;
  const seq=++generation;
  canvas.className='nb-cast '+style;
  canvas.setAttribute('aria-label',title(id));
  canvas.setAttribute('role','img');
  delete canvas.dataset.ready;
  parent.appendChild(canvas);
  const still=!controls&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  slot.select(id);
  let elapsed=0,prev=0,scheduled=false;
  const schedule=()=>{
    if(!scheduled&&seq===generation){scheduled=true;requestAnimationFrame(show);}
  };
  const show=(now:number)=>{
    scheduled=false;
    if(seq!==generation)return;
    if(!canvas.isConnected||canvas.closest('.nb-hidden')){
      // Retain only the last model. The 500 ms last-chance input must not
      // have to decode the hero or upload its textures again.
      canvas.remove();return;
    }
    if(slot.failed){
      const error=parent.parentElement?.querySelector<HTMLElement>('[data-preview-status]');
      if(error)error.textContent=pick('모델을 불러오지 못했습니다','Model unavailable','読み込み失敗');
      canvas.remove();return;
    }
    // Full-rate playback in the focused viewer, lighter work for small badges.
    if(!slot.id||(prev&&now-prev<(controls?15.5:32))){schedule();return;}
    // Explicit changes in the studio always play from frame zero, even if
    // passive motion in the rest of the app is disabled by the OS.
    const dt=prev?Math.min(.15,(now-prev)/1000):0;
    if(!controls||controls.play)elapsed+=dt;
    const time=elapsed/2,idx=Math.floor(time)%moves.length;
    const move=moves[idx];
    slot.pose(move,time,dt,still,!prev);
    controls?.progress(time%1);
    const height=style==='nb-cast-feature'?340:style==='nb-cast-mini'?104:200;
    const aspect=style==='nb-cast-feature'?1.34:1;
    if(canvas.height!==height)renderer.setSize(Math.round(height*aspect),height,false);
    const scale=Math.max(1,slot.width/aspect);
    camera.left=-.68*scale*aspect;camera.right=-camera.left;
    camera.top=.57+.68*scale;camera.bottom=.57-.68*scale;
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    canvas.dataset.ready=String(id);canvas.dataset.motion=move;
    prev=now;
    if(!still&&(!controls||controls.play))schedule();
  };
  schedule();
  return (restart:boolean)=>{
    if(seq!==generation)return;
    if(restart)elapsed=0;
    prev=0;
    schedule();
  };
}

export function mountCastStudio(host:HTMLElement,storage:OfflineStorage){
  const save=storage.getSave();
  let current=save.hero,action:Clip='combo';
  const list=(from:number,to:number)=>CAST.slice(from-1,to).map((_,i)=>
    '<option value="'+(from+i)+'">'+title(from+i)+'</option>').join('');
  host.innerHTML=`
    <div class="nb-cast-view">
      <div data-stage></div><span data-preview-status></span>
      <div class="nb-cast-player">
        <button type="button" data-replay aria-label="${pick('처음부터 다시 보기','Replay','最初から再生')}">${icon('reset')}</button>
        <button type="button" data-play-motion></button>
      </div>
      <div class="nb-cast-time" aria-hidden="true"><i></i></div>
    </div>
    <div class="nb-cast-choice">
      <label>${pick('출연진','Cast','キャスト')}<select data-actor>
        <optgroup label="${pick('캐릭터','Characters','キャラクター')}">${list(1,14)}</optgroup>
        <optgroup label="${pick('몬스터','Monsters','モンスター')}">${list(15,16)}</optgroup>
        <optgroup label="${pick('무대 장비','Stage gear','機材')}">${list(17,19)}</optgroup>
      </select></label>
      <label>${pick('동작','Motion','動き')}<select data-action></select></label>
    </div>
    <div class="nb-cast-choice">
      <button class="nb-btn nb-sec-btn" type="button" data-show></button>
      <button class="nb-btn nb-play-btn" type="button" data-equip></button>
    </div>
    <div class="nb-cast-caption" aria-live="polite"></div>`;
  const actor=host.querySelector<HTMLSelectElement>('[data-actor]')!;
  const motion=host.querySelector<HTMLSelectElement>('[data-action]')!;
  const equip=host.querySelector<HTMLButtonElement>('[data-equip]')!;
  const show=host.querySelector<HTMLButtonElement>('[data-show]')!;
  const meta=host.querySelector<HTMLElement>('.nb-cast-caption')!;
  const counter=host.querySelector<HTMLElement>('[data-preview-status]')!;
  function refresh(){
    const prop=current>16;
    const active=current===save.hero||current===save.monster;
    const owned=unlockedActors(save.bestCastTier,save.claimedPremTiers).includes(current)||isGuest(current);
    const tier=TIER_CAST.indexOf(current);
    show.setAttribute('aria-pressed',String(save.showCast));
    show.textContent=save.showCast?pick('출연진 숨기기','Hide cast','非表示'):pick('출연진 표시','Show cast','表示');
    equip.disabled=prop||active||!owned;
    equip.textContent=prop?pick('장비 연동','Linked','連動'):active?pick('선택됨','Selected','選択中'):owned?pick('선택하기','Select','選択'):pick('잠김','Locked','ロック');
    meta.textContent=prop
      ?pick(['주변에서 우퍼 스피커를 켜면 함께 움직입니다.','주변에서 레이저를 켜면 함께 움직입니다.','주변에서 무대 조명을 켜면 함께 움직입니다.'][current-17],'Linked to the matching stage decoration.','ステージ演出と連動します。')
      :owned?title(save.hero)+'  ·  '+(save.monster?title(save.monster):pick('스테이지별 몬스터','Stage monster','ステージ別モンスター'))
      :tier>=0?pick(TIERS[tier]+' 달성 시 해금','Reach tier '+(tier+1),'ランク '+(tier+1))
      :pick('프리미엄 패스 '+passLevel(current)+'단계 보상','Claim premium level '+passLevel(current),'プレミアム Lv.'+passLevel(current));
  }
  const replay=host.querySelector<HTMLButtonElement>('[data-replay]')!;
  const toggle=host.querySelector<HTMLButtonElement>('[data-play-motion]')!;
  const bar=host.querySelector<HTMLElement>('.nb-cast-time i')!;
  const controls:PreviewControls={play:true,progress:t=>{bar.style.transform='scaleX('+t+')'}};
  let draw:((restart:boolean)=>void)|undefined;
  function setPlaying(play:boolean){
    controls.play=play;
    const label=play?pick('동작 일시정지','Pause motion','一時停止'):pick('동작 재생','Play motion','再生');
    toggle.setAttribute('aria-label',label);toggle.title=label;
    toggle.innerHTML=icon(play?'pause':'play');
    toggle.dataset.playing=String(play);
  }
  replay.title=replay.getAttribute('aria-label')!;
  replay.onclick=()=>{setPlaying(true);draw?.(true)};
  toggle.onclick=()=>{setPlaying(!controls.play);draw?.(false)};
  function play(explicit=true){
    const options=current>16?FIXTURE_MOVES:MOVES;
    counter.textContent=String(motion.selectedIndex+1).padStart(2,'0')+' / '+String(options.length).padStart(2,'0');
    setPlaying(explicit||!matchMedia('(prefers-reduced-motion: reduce)').matches);
    controls.progress(0);
    draw=portrait(host.querySelector('[data-stage]'),current,[action],'nb-cast-feature',controls);
    replay.disabled=toggle.disabled=!draw;
  }
  function choose(explicit=true){
    const moves:readonly Clip[]=current>16?FIXTURE_MOVES:MOVES;
    if(!moves.includes(action))action=current>16?'sweep':'combo';
    actor.value=String(current);
    motion.innerHTML=moves.map(a=>'<option value="'+a+'">'+motionLabel(a)+'</option>').join('');
    motion.value=action;
    play(explicit);refresh();
  }
  actor.onchange=()=>{current=Number(actor.value);choose()};
  motion.onchange=()=>{action=motion.value as Clip;play()};
  function update(ok:boolean){
    refresh();
    if(!ok)meta.textContent=pick('저장 공간을 확인해 주세요.','Unable to save','保存できませんでした。');
  }
  show.onclick=()=>update(storage.setCastVisible(!save.showCast));
  equip.onclick=()=>update(storage.equipActor(current));
  choose(false);
}
