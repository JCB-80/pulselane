export type TileGimmickType =
  | 'BEAT_PAD'
  | 'SLIDE_RAIL'
  | 'BOOST_SPRING'
  | 'MIRROR_SPLIT'
  | 'SPIKE_GLITCH';

export type GameModeId = 'STAGE_TOUR' | 'HARDCORE' | 'GHOST_RACE' | 'OVERDRIVE_ENDLESS';

export type DifficultyTier = 'EASY' | 'NORMAL' | 'HARD' | 'INSANE' | 'HARDCORE';

export const HARDCORE_START = 21;

export interface TrackSpec {
  readonly id: string;
  readonly stageNo: number;
  readonly title: string;
  readonly artist: string;
  readonly genre: string;
  readonly bpm: number;
  readonly speedMult: number;
  readonly durationSec: number;
  readonly difficulty: DifficultyTier;
  readonly accentHex: number;
  readonly secondaryHex: number;
  readonly bgHex: number;
  readonly seed: number;
  readonly audioUrl?: string;
}

export interface SkinSpec {
  readonly id: string;
  readonly name: string;
  readonly color: number;
  readonly emissive: number;
  readonly priceGems: number;
  readonly style: 'jet' | 'hoverboard' | 'valkyrie' | 'phantom';
  readonly vipExclusive?: boolean;
}

export type StageDecorId =
  | 'woofer_speaker'
  | 'club_spotlights'
  | 'side_equalizer'
  | 'laser_grid'
  | 'spark_fountains'
  | 'crowd_glowsticks'
  | 'floating_rings'
  | 'star_warp'
  | 'sunset_sails'
  | 'neon_skyline'
  | 'prism_bloom'
  | 'golden_organ'
  | 'eclipse_corona';

export type NoteSkinId =
  | 'classic_neon'
  | 'crystal_glass'
  | 'neon_capsule'
  | 'cyber_blade'
  | 'chevron_wing'
  | 'star_jewel'
  | 'holo_rainbow';
export type HitSoundPackId = 'piano_soft' | 'mech_blue' | 'arcade_tamb' | 'taiko_drum';

export interface StageDecorSpec {
  readonly stages?: readonly [number, number];
  readonly id: StageDecorId;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly priceGems: number;
}

export interface NoteSkinSpec {
  readonly id: NoteSkinId;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly priceGems: number;
}

export interface HitSoundPackSpec {
  readonly id: HitSoundPackId;
  readonly name: string;
  readonly icon: string;
  readonly desc: string;
  readonly priceGems: number;
}

export const WING_MODELS = {
  stellar_wings: {file:'stellar-wings.glb',clip:'FourBeatFlight',style:0},
  phoenix_wings: {file:'phoenix-wings.glb',clip:'BlazeDive',style:1},
  prism_wings: {file:'prism-wings.glb',clip:'CrystalFold',style:2},
  eclipse_wings: {file:'eclipse-wings.glb',clip:'UmbraMantle',style:3},
} as const;
export type WingId=keyof typeof WING_MODELS;
export function isWingEffect(id:string):id is WingId {
  return Object.prototype.hasOwnProperty.call(WING_MODELS,id);
}
export type HitEffectId = 'neon_ring' | 'diamond_shard' | 'gold_fireworks' | 'holo_shockwave' | WingId;

export type BeamShapeId = 'classic_beam' | 'lightning_bolt' | 'plasma_helix' | 'cyber_prism' | 'aurora_flame';

export const RAIL_EQS = [
  { id: 'eq_neon', priceGems: 0 },
  { id: 'eq_crystal', priceGems: 200 },
  { id: 'eq_pulse', priceGems: 320 },
  { id: 'eq_comet', priceGems: 440 },
  { id: 'eq_solar', priceGems: 560 },
] as const;
export type RailEqId = typeof RAIL_EQS[number]['id'];

/** A single entitlement equips a matching rail body and three-dimensional hit light. */
export const PERFORMANCE_PACKS = [
  { id: 'solar_orbit', priceGems: 780 },
  { id: 'polar_crown', priceGems: 880 },
  { id: 'lumina_veil', priceGems: 980 },
] as const;
export type PerformancePackId = typeof PERFORMANCE_PACKS[number]['id'];

export interface BeamShapeSpec {
  readonly id: BeamShapeId;
  readonly name: string;
  readonly desc: string;
  readonly icon: string;
  readonly priceGems: number;
  readonly badge?: string;
}

export interface HitEffectSpec {
  readonly id: HitEffectId;
  readonly name: string;
  readonly desc: string;
  readonly icon: string;
  readonly priceGems: number;
  readonly badge?: string;
}

export type ProfileTitleId = 'none' | 'neon_rookie' | 'overdrive_master' | 'stage_king' | 'vip_legend';

export interface ProfileTitleSpec {
  readonly id: ProfileTitleId;
  readonly label: string;
  readonly desc: string;
  readonly priceGems: number;
  readonly borderCss: string;
  readonly badgeBg: string;
  readonly badgeColor: string;
  readonly badge?: string;
}

export interface SeasonPassTier {
  readonly level: number;
  readonly xpRequired: number;
  readonly freeLabel: string;
  readonly freeGems: number;
  readonly premLabel: string;
  readonly premGems: number;
  readonly premUnlock?: { kind: 'decor' | 'noteSkin' | 'sound'; id: string };
}

export interface IapProductSpec {
  readonly sku: string;
  readonly title: string;
  readonly desc: string;
  readonly priceLabel: string;
  readonly kind: 'REMOVE_ADS' | 'VIP_PASS' | 'CONCERT_PACK' | 'SEASON_PASS' | 'EMERGENCY_PACK' | 'GEM_PACK';
  readonly gems: number;
  readonly badge?: string;
}

export interface ShopItemSpec {
  readonly id: 'shield' | 'revive';
  readonly title: string;
  readonly desc: string;
  readonly icon: string;
  readonly priceGems: number;
}

export const GAME_CONFIG = {
  LOGICAL_WIDTH: 1080,
  LOGICAL_HEIGHT: 1920,
  LANE_HALF_WIDTH: 3.4, // 3D world units (-3.4 ~ +3.4)
  TILE_HALF_WIDTH: 0.92,
  TILE_DEPTH: 1.15,
  BALL_RADIUS: 0.32,
  TOUCH_BALL_Y_OFFSET_PX: 160,
  DEFAULT_SWIPE_SENSITIVITY: 1.35,
  MIN_SWIPE_SENSITIVITY: 0.8,
  MAX_SWIPE_SENSITIVITY: 2.0,
  SYNC_OFFSET_MIN_SEC: -0.2,
  SYNC_OFFSET_MAX_SEC: 0.2,
  PERFECT_RATIO: 0.25,
  GREAT_RATIO: 0.9,
  SPARK_SAVE_RATIO: 1.18,
  WORLD_SPEED_UNITS_PER_SEC: 13.5,
  FEVER_THRESHOLD: 100,
  MAX_LIFE: 100,
  MISS_LIFE_DAMAGE: 25,
  GLITCH_LIFE_DAMAGE: 12,
  PERFECT_LIFE_HEAL: 2,
  DODGE_BONUS_SCORE: 150,
  MAX_REVIVES_PER_RUN: 3,
  FREE_GEM_REWARD_AMOUNT: 30,
  FREE_GEM_COOLDOWN_SEC: 180,
  FREE_GEM_DAILY_LIMIT: 5,
  DIFFICULTY_SPEED_MULT: {
    EASY: 1.0,
    NORMAL: 1.04,
    HARD: 1.08,
    INSANE: 1.12,
  },
  MIN_BEAT_INTERVAL: {
    EASY: 0.34,
    NORMAL: 0.25,
    HARD: 0.19,
    INSANE: 0.15,
  },
} as const;

// BPM is the target tempo heard in play. The original recordings have their own tempo.
export const BUILTIN_TRACKS: readonly TrackSpec[] = ([
  // Performance catalog. Stage IDs are stable across changes to music.
  {
    id: "st01_funky_overdrive", stageNo: 1, title: "Hydro Drive",
    artist: "MADHAND", genre: "Easy",
    bpm: 72, sourceBpm: 72, durationSec: 226.10725, difficulty: "EASY",
    accentHex: 0x38bdf8, secondaryHex: 0xa855f7, bgHex: 0x070a1c, seed: 101,
    audioUrl: "./music/sets/01-22229fb990-72.ogg",
  },
  {
    id: "st02_aqua_splash", stageNo: 2, title: "Glass Skyline",
    artist: "MADHAND", genre: "Easy",
    bpm: 92, sourceBpm: 92, durationSec: 121.31025, difficulty: "EASY",
    accentHex: 0x22d3ee, secondaryHex: 0x34d399, bgHex: 0x05141c, seed: 202,
    audioUrl: "./music/sets/02-960197ab4a-92.ogg",
  },
  {
    id: "st03_velvet_disco", stageNo: 3, title: "Velvet Floor Routine",
    artist: "MADHAND", genre: "Easy",
    bpm: 104, sourceBpm: 104, durationSec: 97.09713, difficulty: "EASY",
    accentHex: 0x818cf8, secondaryHex: 0x34d399, bgHex: 0x08081e, seed: 303,
    audioUrl: "./music/sets/03-ef10b25b6c-104.mp3",
  },
  {
    id: "st04_seoul_pulse", stageNo: 4, title: "SEOUL NEON PULSE",
    artist: "STUDIO TRACK · SYNTHPOP", genre: "K-Synthpop · LV.4",
    bpm: 112, sourceBpm: 132, durationSec: 80, difficulty: "EASY",
    accentHex: 0x60a5fa, secondaryHex: 0xf472b6, bgHex: 0x070a1c, seed: 404,
    audioUrl: "./music/01_seoul_neon_pulse.ogg",
  },
  {
    id: "st05_retro_highway", stageNo: 5, title: "Full Throttle Apex",
    artist: "MADHAND", genre: "Easy",
    bpm: 116, sourceBpm: 116, durationSec: 114.76775, difficulty: "EASY",
    accentHex: 0x2dd4bf, secondaryHex: 0x818cf8, bgHex: 0x05141c, seed: 505,
    audioUrl: "./music/sets/05-c9bc969305-116.ogg",
  },
  {
    id: "st06_fever_hyperloop", stageNo: 6, title: "Apex Run",
    artist: "MADHAND", genre: "Normal",
    bpm: 120, sourceBpm: 120, durationSec: 106.0375, difficulty: "NORMAL",
    accentHex: 0xf472b6, secondaryHex: 0xfacc15, bgHex: 0x140720, seed: 606,
    audioUrl: "./music/sets/06-71e65648f2-120.ogg",
  },
  {
    id: "st07_starlight_bass", stageNo: 7, title: "Velocity Bloom",
    artist: "MADHAND", genre: "Normal",
    bpm: 124, sourceBpm: 124, durationSec: 99.51425, difficulty: "NORMAL",
    accentHex: 0xec4899, secondaryHex: 0x22d3ee, bgHex: 0x0f0720, seed: 707,
    audioUrl: "./music/sets/07-f30d5ce730-124.ogg",
  },
  {
    id: "st08_gangnam_midnight", stageNo: 8, title: "Midnight Velocity",
    artist: "MADHAND", genre: "Normal",
    bpm: 128, sourceBpm: 128, durationSec: 99.06538, difficulty: "NORMAL",
    accentHex: 0xf43f5e, secondaryHex: 0xf59e0b, bgHex: 0x160712, seed: 808,
    audioUrl: "./music/sets/08-bf5b351119-128.ogg",
  },
  {
    id: "st09_jersey_rush", stageNo: 9, title: "Concrete Rush",
    artist: "MADHAND", genre: "Normal",
    bpm: 132, sourceBpm: 132, durationSec: 98.53312, difficulty: "NORMAL",
    accentHex: 0xa78bfa, secondaryHex: 0x38bdf8, bgHex: 0x110722, seed: 909,
    audioUrl: "./music/sets/09-0c1e148cff-132.ogg",
  },
  {
    id: "st10_festival_drop", stageNo: 10, title: "Crown of the Anthem",
    artist: "MADHAND", genre: "Normal",
    bpm: 136, sourceBpm: 136, durationSec: 99.47437, difficulty: "NORMAL",
    accentHex: 0x38bdf8, secondaryHex: 0xfacc15, bgHex: 0x061024, seed: 1010,
    audioUrl: "./music/sets/10-2a41d2d8a4-136.mp3",
  },
  {
    id: "st11_lyria_throttle", stageNo: 11, title: "Apex Pursuit",
    artist: "MADHAND", genre: "Hard",
    bpm: 140, sourceBpm: 140, durationSec: 99.86612, difficulty: "HARD",
    accentHex: 0x10b981, secondaryHex: 0x38bdf8, bgHex: 0x041410, seed: 1111,
    audioUrl: "./music/sets/11-53a7309d95-140.mp3",
  },
  {
    id: "st12_cyber_phonk", stageNo: 12, title: "Shift Lock",
    artist: "MADHAND", genre: "Hard",
    bpm: 144, sourceBpm: 144, durationSec: 97.57475, difficulty: "HARD",
    accentHex: 0xf97316, secondaryHex: 0xfacc15, bgHex: 0x1a0806, seed: 1212,
    audioUrl: "./music/sets/12-d1b386a126-144.ogg",
  },
  {
    id: "st13_cyber_blitz", stageNo: 13, title: "Midnight Redline",
    artist: "MADHAND", genre: "Hard",
    bpm: 148, sourceBpm: 148, durationSec: 94.27025, difficulty: "HARD",
    accentHex: 0x22d3ee, secondaryHex: 0xc084fc, bgHex: 0x061024, seed: 1313,
    audioUrl: "./music/sets/13-65366ab864-148.ogg",
  },
  {
    id: "st14_hyperpop_overdrive", stageNo: 14, title: "Sweet Tooth Panic",
    artist: "MADHAND", genre: "Hard",
    bpm: 152, sourceBpm: 152, durationSec: 95.665, difficulty: "HARD",
    accentHex: 0xf472b6, secondaryHex: 0x38bdf8, bgHex: 0x1b0618, seed: 1414,
    audioUrl: "./music/sets/14-b894c8b978-152.ogg",
  },
  {
    id: "st15_velocity_dnb", stageNo: 15, title: "Apex Ascent",
    artist: "MADHAND", genre: "Hard",
    bpm: 158, sourceBpm: 158, durationSec: 103.7425, difficulty: "HARD",
    accentHex: 0x10b981, secondaryHex: 0xfacc15, bgHex: 0x041410, seed: 1515,
    audioUrl: "./music/sets/15-93e8ad6220-158.ogg",
  },
  {
    id: "st16_hardstyle_inferno", stageNo: 16, title: "Hellfire Caliber",
    artist: "MADHAND", genre: "Insane",
    bpm: 164, sourceBpm: 164, durationSec: 98.4245, difficulty: "INSANE",
    accentHex: 0xf43f5e, secondaryHex: 0xfacc15, bgHex: 0x190808, seed: 1616,
    audioUrl: "./music/sets/16-b9c5cf4183-164.ogg",
  },
  {
    id: "st17_bumblebee", stageNo: 17, title: "Apex Pursuit",
    artist: "MADHAND", genre: "Insane",
    bpm: 170, sourceBpm: 170, durationSec: 99.28288, difficulty: "INSANE",
    accentHex: 0xfacc15, secondaryHex: 0xf97316, bgHex: 0x191004, seed: 1717,
    audioUrl: "./music/sets/17-cfc8f4cc73-170.ogg",
  },
  {
    id: "st18_moonlight_presto", stageNo: 18, title: "The Sovereign’s Gambit",
    artist: "MADHAND", genre: "Insane",
    bpm: 176, sourceBpm: 176, durationSec: 99.36638, difficulty: "INSANE",
    accentHex: 0xc084fc, secondaryHex: 0xf472b6, bgHex: 0x140620, seed: 1818,
    audioUrl: "./music/sets/18-8d7dc3ba26-176.ogg",
  },
  {
    id: "st19_vivaldi_winter", stageNo: 19, title: "Summit at Zero",
    artist: "MADHAND", genre: "Insane",
    bpm: 182, sourceBpm: 182, durationSec: 99.77513, difficulty: "INSANE",
    accentHex: 0x38bdf8, secondaryHex: 0xf43f5e, bgHex: 0x061024, seed: 1919,
    audioUrl: "./music/sets/19-0e546f2b72-182.ogg",
  },
  {
    id: "st20_vivaldi_storm", stageNo: 20, title: "Sovereign of the Storm",
    artist: "MADHAND", genre: "Insane",
    bpm: 188, sourceBpm: 188, durationSec: 88.42512, difficulty: "INSANE",
    accentHex: 0xf43f5e, secondaryHex: 0xfde047, bgHex: 0x18040e, seed: 2020,
    audioUrl: "./music/sets/20-9a2d36da8d-188.ogg",
  },
  {
    id: "st21_ion_run", stageNo: 21, title: "Redline Ascent",
    artist: "MADHAND", genre: "Hardcore",
    bpm: 194, sourceBpm: 194, durationSec: 96.72787, difficulty: "HARDCORE",
    accentHex: 0x42eaff, secondaryHex: 0x508cff, bgHex: 0x100618, seed: 2121,
    audioUrl: "./music/sets/21-c92ba683a8-194.ogg",
  },
  {
    id: "st22_twin_signal", stageNo: 22, title: "Point Blank Impact",
    artist: "MADHAND", genre: "Hardcore",
    bpm: 200, sourceBpm: 200, durationSec: 104.8595, difficulty: "HARDCORE",
    accentHex: 0xff8ce9, secondaryHex: 0x38d7ff, bgHex: 0x100618, seed: 2222,
    audioUrl: "./music/sets/22-77d6442755-200.ogg",
  },
  {
    id: "st23_iron_bloom", stageNo: 23, title: "Titanium Surge",
    artist: "MADHAND", genre: "Hardcore",
    bpm: 206, sourceBpm: 206, durationSec: 102.76413, difficulty: "HARDCORE",
    accentHex: 0xff945c, secondaryHex: 0xff3e74, bgHex: 0x100618, seed: 2323,
    audioUrl: "./music/sets/23-35148788b3-206.ogg",
  },
  {
    id: "st24_nova_rush", stageNo: 24, title: "Redline Velocity",
    artist: "MADHAND", genre: "Hardcore",
    bpm: 214, sourceBpm: 214, durationSec: 60.96787, difficulty: "HARDCORE",
    accentHex: 0xbf86ff, secondaryHex: 0x3fffe0, bgHex: 0x100618, seed: 2424,
    audioUrl: "./music/sets/24-d1d0fb9f9e-214.ogg",
  },
  {
    id: "st25_final_eclipse", stageNo: 25, title: "Crushing the Final Lock",
    artist: "MADHAND", genre: "Hardcore",
    bpm: 222, sourceBpm: 222, durationSec: 66.8065, difficulty: "HARDCORE",
    accentHex: 0xffe28b, secondaryHex: 0xff476b, bgHex: 0x100618, seed: 2525,
    audioUrl: "./music/sets/25-538593dc89-222.ogg",
  },
] as const).map(track => ({ ...track, speedMult: track.bpm / track.sourceBpm }));

export function stageDecorFor(stageNo: number): StageDecorSpec | undefined {
  return STAGE_DECORS.find(d => d.stages && stageNo >= d.stages[0] && stageNo <= d.stages[1]);
}

export const STAGE_DECORS: readonly StageDecorSpec[] = [
  { id: 'sunset_sails', stages: [1, 5], name: '노을빛 돛', icon: '◒',
    desc: '황금빛 돛과 물결에 비친 잔광', priceGems: 240 },
  { id: 'neon_skyline', stages: [6, 10], name: '네온 스카이라인', icon: '▥',
    desc: '음악에 맞춰 창이 켜지는 야경', priceGems: 300 },
  { id: 'prism_bloom', stages: [11, 15], name: '프리즘 블룸', icon: '◇',
    desc: '박자에 맞춰 펼쳐지는 크리스털 날개', priceGems: 360 },
  { id: 'golden_organ', stages: [16, 20], name: '황금 파이프 오르간', icon: '♬',
    desc: '저음과 고음에 반응하는 금빛 파이프', priceGems: 420 },
  { id: 'eclipse_corona', stages: [21, 25], name: '일식의 코로나', icon: '◉',
    desc: '붉은 태양을 감싸는 궤도와 불꽃', priceGems: 480 },
  {
    id: 'woofer_speaker',
    name: '듀얼 우퍼 스피커',
    icon: '🔊',
    desc: '트랙 양옆 대형 베이스 우퍼 배치 · 비트마다 콘 진동',
    priceGems: 180,
  },
  {
    id: 'club_spotlights',
    name: '클럽 무빙 서치라이트',
    icon: '💡',
    desc: '상단 콘서트 조명 빔이 음악에 맞춰 교차 스캔',
    priceGems: 220,
  },
  {
    id: 'side_equalizer',
    name: '네온 스펙트럼 이퀄라이저',
    icon: '📊',
    desc: '양옆 오디오 반응형 네온 스펙트럼 바 배치',
    priceGems: 150,
  },
  {
    id: 'laser_grid',
    name: '사이버 레이저 스캐너',
    icon: '⚡',
    desc: '공연장 교차 레이저 빔이 배경을 화려하게 수놓음',
    priceGems: 320,
  },
  {
    id: 'spark_fountains',
    name: '콘서트 스파크 분수',
    icon: '🎆',
    desc: '판정선 양옆에서 타격마다 황금 불꽃 분수 분출',
    priceGems: 450,
  },
  {
    id: 'crowd_glowsticks',
    name: '관객 응원봉 웨이브',
    icon: '🎉',
    desc: '하단 양옆 콘서트 관객 응원봉이 박자에 맞춰 흔들림',
    priceGems: 280,
  },
  {
    id: 'floating_rings',
    name: '3D 네온 오빗 링',
    icon: '🪐',
    desc: '수평선 뒤에서 회전하는 홀로그램 네온 링 배치',
    priceGems: 360,
  },
  {
    id: 'star_warp',
    name: '하이퍼스페이스 워프',
    icon: '✨',
    desc: '비트 속도에 맞춰 별빛이 사방으로 질주하는 워프 연출',
    priceGems: 300,
  },
];

export const NOTE_SKINS: readonly NoteSkinSpec[] = [
  { id: 'classic_neon', name: '3D 프로스트 아크릴', icon: '🧊', desc: '입체 반투명 발광 아크릴 블록 (기본)', priceGems: 0 },
  { id: 'crystal_glass', name: '다이아몬드 프리즘', icon: '💎', desc: '팔각 컷팅 크리스탈 보석 바', priceGems: 250 },
  { id: 'neon_capsule', name: '글로우 네온 캡슐', icon: '💊', desc: '유광 유리관 둥근 캡슐 네온 바', priceGems: 280 },
  { id: 'cyber_blade', name: '사이버 블레이드', icon: '⚔️', desc: '날카로운 양날 육각 플라즈마 검날 바', priceGems: 350 },
  { id: 'chevron_wing', name: 'V-윙 아케이드 쉐브론', icon: '🦅', desc: '전진 화살촉 V자 날개형 네온 바', priceGems: 380 },
  { id: 'star_jewel', name: '스타 크라운 주얼', icon: '⭐', desc: '중앙 4각 별빛 보석이 박힌 왕관 바', priceGems: 450 },
  { id: 'holo_rainbow', name: '홀로그램 프리즘 리본', icon: '🌈', desc: '실시간 무지개 발광 + 양옆 플로팅 윙', priceGems: 500 },
];

export const HIT_SOUND_PACKS: readonly HitSoundPackSpec[] = [
  { id: 'piano_soft', name: '일렉트릭 피아노', icon: '🎹', desc: '부드러운 펜타토닉 일렉 피아노 키음', priceGems: 0 },
  { id: 'mech_blue', name: '기계식 청축 키보드', icon: '⌨️', desc: '경쾌한 클릭감의 기계식 스위치 타격음', priceGems: 200 },
  { id: 'arcade_tamb', name: '아케이드 탬버린', icon: '🥁', desc: '밝고 시원한 아케이드 탬버린·하이햇 스냅', priceGems: 250 },
  { id: 'taiko_drum', name: '타이코 리듬 북', icon: '🪘', desc: '묵직하고 타격감 넘치는 리듬 북 사운드', priceGems: 300 },
];

export const SEASON_PASS_TIERS: readonly SeasonPassTier[] = [
  { level: 1, xpRequired: 100, freeLabel: '+30💎', freeGems: 30, premLabel: '+100💎', premGems: 100 },
  { level: 2, xpRequired: 250, freeLabel: '+40💎', freeGems: 40, premLabel: '🎉 응원봉', premGems: 0, premUnlock: { kind: 'decor', id: 'crowd_glowsticks' } },
  { level: 3, xpRequired: 450, freeLabel: '+50💎', freeGems: 50, premLabel: '+150💎', premGems: 150 },
  { level: 4, xpRequired: 700, freeLabel: '+60💎', freeGems: 60, premLabel: '🪘 타이코 북', premGems: 0, premUnlock: { kind: 'sound', id: 'taiko_drum' } },
  { level: 5, xpRequired: 1000, freeLabel: '+80💎', freeGems: 80, premLabel: '🌈 홀로 노트', premGems: 250, premUnlock: { kind: 'noteSkin', id: 'holo_rainbow' } },
];

export const WEEKLY_TOURNAMENT_TRACK_ID = 'st11_lyria_throttle';

export const HIT_EFFECT_CATALOG: readonly HitEffectSpec[] = [
  { id: 'neon_ring', name: '기본 네온 링', desc: '네온 링과 박자에 맞춰 퍼지는 푸른 빛', icon: '⭕', priceGems: 0 },
  { id: 'diamond_shard', name: '다이아몬드 파편', desc: '얼음 결정이 부서지며 무대 양옆에 펼쳐져요', icon: '💎', priceGems: 280, badge: '인기' },
  { id: 'gold_fireworks', name: '골드 불꽃 폭발', desc: '금빛 불꽃이 관중석 위로 터져요', icon: '🔥', priceGems: 380, badge: '콘서트 팩' },
  { id: 'holo_shockwave', name: '홀로그램 충격파', desc: '무지갯빛 궤도에 별들이 돌아요', icon: '🌈', priceGems: 480, badge: 'VIP' },
  { id: 'stellar_wings', name: '별빛 날개', desc: '네 박자에 맞춰 금빛 깃털이 물결쳐요', icon: '🪽', priceGems: 520 },
  { id: 'phoenix_wings', name: '불사조 날개', desc: '불꽃 깃털이 네 박자에 두 번 솟아올라요', icon: '🔥', priceGems: 620, badge: 'NEW' },
  { id: 'prism_wings', name: '프리즘 날개', desc: '빛을 반사하는 결정이 차례로 접히고 펼쳐져요', icon: '💠', priceGems: 680, badge: 'NEW' },
  { id: 'eclipse_wings', name: '일식의 날개', desc: '붉은 뼈대를 따라 검은 날개막이 너울져요', icon: '🌘', priceGems: 760, badge: 'NEW' },
];

export const BEAM_SHAPE_CATALOG: readonly BeamShapeSpec[] = [
  { id: 'classic_beam', name: '클래식 네온 빔', desc: '선명한 수직 볼류메트릭 빛기둥 (기본)', icon: '⚡', priceGems: 0 },
  { id: 'lightning_bolt', name: '썬더 번개 기둥', desc: '하늘로 지그재그 치솟는 전격 라이트닝', icon: '🌩️', priceGems: 300, badge: '인기' },
  { id: 'plasma_helix', name: '트윈 플라즈마 나선', desc: '이중 나선 에너지 리본이 회전 상승', icon: '🧬', priceGems: 380, badge: '화려함' },
  { id: 'cyber_prism', name: '사이버 다이아 프리즘', desc: '상승하는 기하학 마름모 에너지 링 기둥', icon: '🔷', priceGems: 420 },
  { id: 'aurora_flame', name: '오로라 불꽃 기둥', desc: '일렁이는 오로라 화염 + 상승 불티 스파크', icon: '🔥', priceGems: 480, badge: 'VIP 특전' },
];

export const PROFILE_TITLE_CATALOG: readonly ProfileTitleSpec[] = [
  {
    id: 'none',
    label: '기본 플레이어',
    desc: '기본 랭킹 프레임',
    priceGems: 0,
    borderCss: 'rgba(56,189,248,0.45)',
    badgeBg: 'rgba(30,41,59,0.75)',
    badgeColor: '#cbd5e1',
  },
  {
    id: 'neon_rookie',
    label: '⚡ PULSE ACE',
    desc: '시안 네온 발광 랭킹 테두리',
    priceGems: 180,
    borderCss: '#22d3ee',
    badgeBg: 'linear-gradient(90deg, rgba(34,211,238,0.28), rgba(56,189,248,0.18))',
    badgeColor: '#67e8f9',
  },
  {
    id: 'overdrive_master',
    label: '🔥 OVERDRIVE',
    desc: '골드-오렌지 불꽃 랭킹 프레임',
    priceGems: 350,
    borderCss: '#fbbf24',
    badgeBg: 'linear-gradient(90deg, rgba(251,191,36,0.32), rgba(249,115,22,0.25))',
    badgeColor: '#fde047',
    badge: '인기',
  },
  {
    id: 'stage_king',
    label: '👑 STAGE KING',
    desc: '홀로그램 레인보우 발광 칭호 · 시즌패스 포함',
    priceGems: 550,
    borderCss: '#f472b6',
    badgeBg: 'linear-gradient(90deg, rgba(56,189,248,0.35), rgba(244,114,182,0.38), rgba(250,204,21,0.35))',
    badgeColor: '#ffffff',
    badge: '시즌 특전',
  },
  {
    id: 'vip_legend',
    label: '💎 VIP LEGEND',
    desc: 'VIP 전용 로열 골드-다이아몬드 프레임',
    priceGems: 900,
    borderCss: '#fde047',
    badgeBg: 'linear-gradient(90deg, rgba(250,204,21,0.42), rgba(168,85,247,0.38))',
    badgeColor: '#fef9c3',
    badge: 'VIP 전용',
  },
];

export const BALL_SKINS: readonly SkinSpec[] = [
  { id: 'cyber_core', name: '사이버 제트 X-1', color: 0x38bdf8, emissive: 0x0284c7, priceGems: 0, style: 'jet' },
  { id: 'neon_cat', name: '네온 호버보드', color: 0xf472b6, emissive: 0xdb2777, priceGems: 180, style: 'hoverboard' },
  { id: 'plasma_sphere', name: '메카 발키리', color: 0xfbbf24, emissive: 0xd97706, priceGems: 350, style: 'valkyrie' },
  { id: 'prism_nova', name: '프리즘 팬텀', color: 0x34d399, emissive: 0x059669, priceGems: 550, style: 'phantom' },
  { id: 'crimson_boss', name: '크림슨 보스 코어', color: 0xf43f5e, emissive: 0xbe123c, priceGems: 900, style: 'phantom' },
  { id: 'vip_solaris', name: '👑 VIP 솔라리스', color: 0xfde047, emissive: 0xd97706, priceGems: 1500, style: 'valkyrie', vipExclusive: true },
];

// Google Play Store Korea (KRW) benchmark-aligned IAP pricing (Tiles Hop / Rolling Sky / Dancing Road tier)
export const IAP_PRODUCTS: readonly IapProductSpec[] = [
  {
    sku: 'nb_remove_ads_forever',
    title: '🚫 배너 광고 제거 (영구)',
    desc: '모든 배너·리워드 광고 영구 제거 · +100💎 즉시 지급',
    priceLabel: '₩2,500',
    kind: 'REMOVE_ADS',
    gems: 100,
    badge: '입문 추천',
  },
  {
    sku: 'nb_concert_stage_pack',
    title: '🔊 콘서트 스테이지 팩 (우퍼+조명+EQ)',
    desc: '우퍼 스피커 · 클럽 조명 · 네온 EQ 영구 배치 + 200💎',
    priceLabel: '₩3,900',
    kind: 'CONCERT_PACK',
    gems: 200,
    badge: '꾸미기 인기',
  },
  {
    sku: 'nb_gems_200',
    title: '💎 스타터 팩 (200💎)',
    desc: '가볍게 시작하는 ₩1,200 스타터 번들',
    priceLabel: '₩1,200',
    kind: 'GEM_PACK',
    gems: 200,
  },
  {
    sku: 'nb_gems_750',
    title: '💎 밸류 젬 팩 (750💎)',
    desc: '+15% 보너스 · 스킨·아이템 인기 팩',
    priceLabel: '₩3,900',
    kind: 'GEM_PACK',
    gems: 750,
    badge: '+15%',
  },
  {
    sku: 'nb_gems_2000',
    title: '💎 오버드라이브 젬 (2,000💎)',
    desc: '+30% 보너스 · 고급 스킨 즉시 해금',
    priceLabel: '₩8,900',
    kind: 'GEM_PACK',
    gems: 2000,
    badge: '+30%',
  },
  {
    sku: 'nb_gems_5000',
    title: '💎 메가 보스 젬 (5,000💎)',
    desc: '+50% 최대 효율 · 전 스킨·아이템 풀세팅',
    priceLabel: '₩19,000',
    kind: 'GEM_PACK',
    gems: 5000,
    badge: '+50%',
  },
];
