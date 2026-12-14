export interface LaneInputCallbacks {
  onLanePress: (lane: 0 | 1 | 2, eventMs: number) => void;
  onLaneFlick: (lane: 0 | 1 | 2, eventMs: number) => void;
  onLaneRelease: (lane: 0 | 1 | 2, eventMs: number) => void;
}

interface ActiveTouch {
  lane: 0 | 1 | 2;
  startX: number;
  startY: number;
  flicked: boolean;
}

/**
 * True 3-Finger Simultaneous Multi-Touch Lane Controller for Portrait Phones (9:16)
 * + Keyboard: A/S/D, J/K/L, left/down/right or 1/2/3. Flick with W or ArrowUp.
 */
export class MultiTouchLaneInput {
  private enabled = false;
  private readonly touches = new Map<number, ActiveTouch>();
  private readonly heldKeys = new Set<0 | 1 | 2>();

  private readonly stageEl: HTMLElement;
  private readonly cb: LaneInputCallbacks;

  constructor(stageEl: HTMLElement, cb: LaneInputCallbacks) {
    this.stageEl = stageEl;
    this.cb = cb;
    this.bind();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.touches.clear();
      this.heldKeys.clear();
    }
  }

  isLaneHeld(lane: 0 | 1 | 2): boolean {
    if (this.heldKeys.has(lane)) return true;
    for (const t of this.touches.values()) {
      if (t.lane === lane) return true;
    }
    return false;
  }

  getHeldLanes(): [boolean, boolean, boolean] {
    return [this.isLaneHeld(0), this.isLaneHeld(1), this.isLaneHeld(2)];
  }

  private laneFromClientX(clientX: number): 0 | 1 | 2 {
    const rect = this.stageEl.getBoundingClientRect();
    const rel = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.floor(rel * 3);
    return (idx < 0 ? 0 : idx > 2 ? 2 : idx) as 0 | 1 | 2;
  }

  private mapKeyToLane(code: string): 0 | 1 | 2 | -1 {
    // Right-hand Index(J)/Middle(K)/Ring(L), Left-hand A/S/D, Arrow keys, or 1/2/3
    if (code === 'KeyJ' || code === 'KeyA' || code === 'ArrowLeft' || code === 'Digit1') return 0;
    if (code === 'KeyK' || code === 'KeyS' || code === 'Space' || code === 'ArrowDown' || code === 'Digit2') return 1;
    if (code === 'KeyL' || code === 'KeyD' || code === 'ArrowRight' || code === 'Digit3') return 2;
    return -1;
  }

  private bind(): void {
    type Contact={pointerId:number; clientX:number; clientY:number; timeStamp:number; target:EventTarget|null};
    const press=(e:Contact)=>{
      if (!this.enabled) return;
      if ((e.target as HTMLElement)?.closest('button, input, select')) return;
      const lane = this.laneFromClientX(e.clientX);
      this.touches.set(e.pointerId, {
        lane,
        startX: e.clientX,
        startY: e.clientY,
        flicked: false,
      });
      try {
        this.stageEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.cb.onLanePress(lane, e.timeStamp);
    };

    const move=(e:Contact)=>{
      if (!this.enabled) return;
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      const dx = e.clientX - t.startX;
      const dy = e.clientY - t.startY;
      const dist = Math.hypot(dx, dy);
      if (!t.flicked && dist >= 22) {
        t.flicked = true;
        this.cb.onLaneFlick(t.lane, e.timeStamp);
      }
    };

    const endPointer = (e:Contact) => {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      this.touches.delete(e.pointerId);
      if (!this.isLaneHeld(t.lane)) {
        this.cb.onLaneRelease(t.lane, e.timeStamp);
      }
    };
    this.stageEl.addEventListener('pointerdown',press);
    this.stageEl.addEventListener('pointermove',move);
    this.stageEl.addEventListener('pointerup', endPointer);
    this.stageEl.addEventListener('pointercancel', endPointer);

    // iOS 12 has Touch Events only. The same contact map and timestamp
    // drive both paths. Modern phones must never process the touch twice.
    if(!('PointerEvent' in window)){
      const bind=(name:string,handler:(e:Contact)=>void)=>{
        this.stageEl.addEventListener(name,raw=>{
          const e=raw as TouchEvent;
          if(!this.enabled || (e.target as Element)?.closest('button,input,select'))return;
          if(e.cancelable)e.preventDefault();
          for(let i=0;i<e.changedTouches.length;i++){
            const t=e.changedTouches[i];
            handler({pointerId:t.identifier,clientX:t.clientX,clientY:t.clientY,target:t.target,timeStamp:e.timeStamp});
          }
        },{passive:false});
      };
      bind('touchstart',press); bind('touchmove',move);
      bind('touchend',endPointer); bind('touchcancel',endPointer);
    }

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || e.repeat) return;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        // Global flick assist on PC keyboard
        for (const l of [0, 1, 2] as const) this.cb.onLaneFlick(l, e.timeStamp);
        return;
      }
      const lane = this.mapKeyToLane(e.code);
      if (lane === -1 || this.heldKeys.has(lane)) return;
      this.heldKeys.add(lane);
      this.cb.onLanePress(lane, e.timeStamp);
    });

    window.addEventListener('keyup', (e) => {
      const lane = this.mapKeyToLane(e.code);
      if (lane === -1 || !this.heldKeys.has(lane)) return;
      this.heldKeys.delete(lane);
      if (!this.isLaneHeld(lane)) {
        this.cb.onLaneRelease(lane, e.timeStamp);
      }
    });
  }
}
