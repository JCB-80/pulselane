import type { SekaiJudgeGrade } from './SekaiChart.ts';

export type HandCall='crazy'|'god';
export const HAND_STREAKS={crazy:10,god:30} as const;

// Combo includes hold ticks and shields can preserve it. Neither makes an
// additional PERFECT tap. Only the initial successful judgement counts.
export class PerfectStreak {
  private taps=0;
  reset(){this.taps=0;}
  judge(grade:SekaiJudgeGrade,release:boolean):HandCall|undefined {
    if(grade!=='PERFECT'){this.reset();return;}
    if(release)return;
    this.taps++;
    if(this.taps===HAND_STREAKS.crazy)return 'crazy';
    if(this.taps===HAND_STREAKS.god)return 'god';
  }
}
