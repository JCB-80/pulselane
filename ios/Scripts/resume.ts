export type ResumeState = 'idle' | 'paused' | 'pending' | 'retry';

interface ResumeActions {
  pause(): boolean;
  ready(): Promise<boolean>;
  resume(): void;
  blocked(): boolean;
  paint(state: ResumeState): void;
}

// One outstanding gesture per song. A late iOS audio callback after another
// interruption, a timeout or a trip to the lobby cannot start a second source.
export function createResumeGate(actions: ResumeActions, timeoutMs=2500) {
  let state: ResumeState = 'idle';
  let cancel: (()=>void) | undefined;
  function show(next: ResumeState) {
    state = next;
    actions.paint(next);
  }
  function stop() {
    if (state === 'idle' && !actions.pause()) return;
    cancel?.();
    show('paused');
  }
  function reset() {
    cancel?.();
    show('idle');
  }
  function attempt(): Promise<void> {
    if (state === 'idle' || state === 'pending' || actions.blocked()) return Promise.resolve();
    show('pending');
    return new Promise<void>(resolve => {
      const abandon = () => {
        clearTimeout(timer);
        cancel = undefined;
        resolve();
      };
      const finish = (ok:boolean) => {
        if (cancel !== abandon) return;
        abandon();
        if (actions.blocked()) { show('paused'); return; }
        if (ok) {
          try {
            actions.resume();
            show('idle');
            return;
          } catch { /* Preserve the paused position for another tap. */ }
        }
        show('retry');
      };
      const timer = setTimeout(()=>finish(false), timeoutMs);
      cancel = abandon;
      // Web Audio must be unlocked during the original tap.
      try { actions.ready().then(finish, ()=>finish(false)); }
      catch { finish(false); }
    });
  }
  return { stop, reset, attempt };
}
