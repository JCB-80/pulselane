import { STRIKE_Y } from './StageRig.ts';

// Coordinates in stage pixels, horizontal origin at screen centre. This keeps
// both feet between the speaker stacks and the rail on short and tall screens.
export function stageMark(side:-1|1,w:number,h:number,origin:number,aspect:number){
  return {
    x:side*w*.378,
    floor:origin+(STRIKE_Y*h-origin)*.456,
    size:Math.min(.206*w,h*.15,.185*w/aspect),
    pitch:.056,
    yaw:-side*.145,
  };
}
