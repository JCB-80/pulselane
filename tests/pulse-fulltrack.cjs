/* Replays the first song with synthetic pointer events through the real input handlers.
 * A Vite response-only hook exposes the running app to this test; production sources are unchanged. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.NEON_PLAYWRIGHT_MODULE || 'I:/Projects/JoganeSmartFarm/node_modules/playwright');

const phase = process.env.NEON_FULL_PHASE;
assert(['before', 'after'].includes(phase), 'invalid NEON_FULL_PHASE');
const root = process.env.NEON_QA_OUTPUT_ROOT || 'F:/ChatGPT_Work/2026-10-28/neon-bounce-playfeel-android-20261206';
const output = path.join(root, `full-${phase}`);
fs.mkdirSync(output, { recursive: true });

async function main() {
  const vite = await import(pathToFileURL(path.resolve('node_modules/vite/dist/node/index.js')).href);
  const server = await vite.createServer({ root: process.cwd(), server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  let backend, league, leagueOrigin;
  if(phase==='after'){
    const {League}=await import('../server/league.mjs');
    const {leagueServer}=await import('../server/pulselane-rank-server.mjs');
    league=new League(':memory:');
    backend=leagueServer(league);
    await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));
    leagueOrigin='http://127.0.0.1:'+backend.address().port;
  }
  const browser = await chromium.launch({ executablePath: process.env.NEON_CHROME_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const report = { phase, browser: browser.version(), profile: { width: 360, height: 780, dpr: 1 }, errors: [] };
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    const page = await context.newPage();
    page.on('pageerror', (error) => report.errors.push(String(error)));
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (leagueOrigin && url.origin===origin && url.pathname==='/api/league') {
        const response=await route.fetch({url:leagueOrigin+url.pathname});
        return route.fulfill({response});
      }
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
      return route.continue();
    });
    await page.route('**/src/main.ts', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      const needle = 'new NeonBounceSekaiApp();';
      assert.equal(body.split(needle).length, 2, 'test-only app observation hook not found');
      const headers = { ...response.headers() };
      delete headers['content-length'];
      await route.fulfill({ response, headers, body: body.replace(needle, 'window.__neonQaApp = new NeonBounceSekaiApp();') });
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#nb-play-btn').waitFor({ state: 'visible', timeout: 30000 });
    if (await page.locator('#nb-login-guest').isVisible()) await page.locator('#nb-login-guest').click();
    if(league)await page.locator('[data-server-online]').waitFor({timeout:10000});
    await page.locator('#nb-play-btn').click();
    await page.locator('.nb-ingame:not(.nb-hidden)').waitFor({ state: 'visible', timeout: 60000 });
    await page.evaluate((observeRails) => {
      const app = window.__neonQaApp;
      const stageEl = document.querySelector('#stage-frame');
      const notes = app.activeStage.notes;
      const pending = new Set();
      const holds = new Map();
      const data = window.__fullTrack = { inputs: [], judgments: [], drift: [], blocked: 0, startedAt: performance.now() };
      if (observeRails) {
        // Observe the real frame loop without quantizing the pointer driver to a frame.
        // Headless timestamps are diagnostic only. Physical scan-out and speakers are not simulated.
        data.launchFrames = [];
        data.targetFrames = [];
        const renderer = app.renderer;
        const draw = renderer.renderFrame;
        renderer.renderFrame = function (dt, state) {
          draw.call(this, dt, state);
          if (state.isLobby || state.notes !== notes || !this.rails) return;
          const time = state.songTimeSec;
          const shots = this.rails.shots;
          const capture = (frames, launch) => {
            while (frames.length < shots.length) {
              const { note, at } = shots[frames.length];
              const target = launch ? at : note.timeSec;
              if (time < target) break;
              frames.push({ id: note.id, target, time, delayMs: (time - target) * 1000 / state.playbackRate,
                depth: this.rails.depth(note.timeSec), lane: note.lane });
            }
          };
          capture(data.launchFrames, true);
          capture(data.targetFrames, false);
          if (data.targetFrames.length === notes.length) renderer.renderFrame = draw;
        };
      }
      app.bus.on('landing:judged', (event) => data.judgments.push({ ...event, at: app.clock.getSongTimeSec() }));
      app.bus.on('shield:blocked', () => { data.blocked++; });
      const send = (type, lane, pointerId, dy = 0) => {
        const box = stageEl.getBoundingClientRect();
        stageEl.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, pointerType: 'touch',
          isPrimary: pointerId === 101, clientX: box.left + box.width * (lane + 0.5) / 3,
          clientY: box.top + box.height * 0.80 + dy, buttons: type === 'pointerup' ? 0 : 1 }));
      };
      let frame = 0;
      const step = () => {
        if (!app.fsm.isPlaying()) return;
        const now = app.clock.getSongTimeSec();
        const ctx = app.clock.ctx;
        if (++frame % 12 === 0 && ctx) {
          const audio = (ctx.currentTime - app.clock.startAudioTime) * app.clock.playbackRate - app.clock.syncOffsetSec;
          data.drift.push({ song: now, deltaMs: (now - audio) * 1000, audioState: ctx.state });
        }
        for (const [id, hold] of holds) {
          if (now >= hold.end - 0.025) { send('pointerup', hold.lane, id); holds.delete(id); }
        }
        for (const note of notes) {
          if (pending.has(note.id) || note.missed || note.hit || note.timeSec - now > 0.034) continue;
          pending.add(note.id);
          const id = 100 + note.id;
          const startJudgments = data.judgments.length;
          send('pointerdown', note.lane, id);
          if (note.kind === 'FLICK' && !note.hit) send('pointermove', note.lane, id, -30);
          if (note.kind === 'HOLD' && note.holding) holds.set(id, { lane: note.lane, end: note.endTimeSec });
          else send('pointerup', note.lane, id);
          data.inputs.push({ id: note.id, lane: note.lane, kind: note.kind, target: note.timeSec,
            at: now, deltaMs: (now - note.timeSec) * 1000, judged: data.judgments.length > startJudgments });
        }
        // Real pointer delivery is independent of frame presentation. Don't gate the
        // input driver on headless screenshot scheduling or discard late judgments.
        setTimeout(step, 5);
      };
      step();
    }, phase === 'after');
    for (const [fraction, label] of [[0.10, 'early'], [0.50, 'middle'], [0.78, 'late']]) {
      await page.waitForFunction((f) => {
        const app = window.__neonQaApp;
        return app.fsm.isPlaying() && app.clock.getSongTimeSec() / app.activeStage.buffer.duration >= f;
      }, fraction, { timeout: 120000 });
      await page.screenshot({ path: path.join(output, `${label}.png`) });
    }
    await page.locator('#nb-res-retry:visible, #nb-revive-stop:visible').first().waitFor({ timeout: 75000 });
    if (await page.locator('#nb-revive-stop').isVisible()) {
      await page.screenshot({ path: path.join(output, 'unexpected-failure.png') });
      throw new Error('synthetic pointer replay failed before song end');
    }
    await page.waitForTimeout(800); // wait for the result score roll to settle
    await page.screenshot({ path: path.join(output, 'result.png') });
    report.resultText = await page.locator('#nb-res-retry').locator('..').locator('..').innerText();
    report.details = await page.evaluate(() => {
      const app = window.__neonQaApp;
      const buffer = app.activeStage.buffer;
      const samples = buffer.getChannelData(0);
      const buckets = [];
      for (let start = 0; start < buffer.duration; start += 4) {
        let power = 0, count = 0;
        for (let i = Math.floor(start * buffer.sampleRate); i < Math.min(samples.length, Math.floor((start + 4) * buffer.sampleRate)); i += 32) {
          power += samples[i] * samples[i]; count++;
        }
        buckets.push({ start, end: Math.min(start + 4, buffer.duration), rms: Math.sqrt(power / Math.max(1, count)) });
      }
      return { duration: buffer.duration, sampleRate: buffer.sampleRate, notes: app.activeStage.notes.map(({ id, lane, timeSec, endTimeSec, kind, chordCount, hit, missed }) => ({ id, lane, timeSec, endTimeSec, kind, chordCount, hit, missed })),
        ...window.__fullTrack, rmsBuckets: buckets };
    });
    assert.match(report.resultText, /LIVE CLEAR|FULL COMBO|ALL PERFECT/);
    assert.equal(report.errors.length, 0, report.errors.join('\n'));
    assert(report.details.inputs.length > 0 && report.details.duration > 1);
    if (phase === 'after') {
      report.receipt=await page.evaluate(()=>window.__neonQaApp.settlement);
      assert(report.receipt?.highest===1 && report.receipt.earned>0,'full play must be accepted by league');
      assert.equal(league.board()[0].coins,report.receipt.earned);
      const targetCount=report.details.notes.length;
      assert(targetCount>100,'the full Hydro Drive recording must be playable');
      assert.equal(report.details.inputs.length,targetCount,'play every bar of Hydro Drive');
      assert.equal(report.details.launchFrames.length,targetCount,'each box must enter on the renderer clock');
      assert.equal(report.details.targetFrames.length,targetCount,'no target left behind by the frame loop');
      for (const [i,n] of report.details.notes.entries()) {
        const entry=report.details.launchFrames[i], target=report.details.targetFrames[i];
        assert.equal(entry.id,n.id);
        assert.equal(target.id,n.id);
        assert(entry.target < n.timeSec && entry.depth <= 1 && target.depth <= 0);
        assert.equal(target.target,n.timeSec);
      }
      assert.equal(report.details.blocked, 0, 'shields must not hide timing errors');
      assert(report.details.notes.every(n => n.hit && !n.missed));
      assert(report.details.inputs.every(n => n.judged), 'each press must be judged');
      assert.match(await page.locator('#nb-timing-summary').innerText(), /\d+ ms/, 'player feedback needs measured errors');
      assert(await page.locator('#nb-res-next').isVisible(), 'clear must unlock the next stage');
      await page.locator('#nb-res-next').click();
      await page.waitForFunction(() => {
        const app = window.__neonQaApp;
        return app.fsm.isPlaying() && app.activeStage.track.stageNo === 2;
      });
      // Delay delivery and keep the original pointer timestamps on Glass Skyline.
      report.secondSong = await page.evaluate(async () => {
        const app = window.__neonQaApp;
        const el = document.querySelector('#stage-frame');
        const box = el.getBoundingClientRect();
        const events = [];
        app.bus.on('landing:judged', e => events.push(e));
        const speed = app.activeStage.track.speedMult;
        for (const [i, ms] of [-73, 74].entries()) {
          const note = app.activeStage.notes[i];
          const target = note.timeSec + ms * speed / 1000;
          while (app.clock.getSongTimeSec() < target + speed * .022) {
            await new Promise(resolve => requestAnimationFrame(resolve));
          }
          const stamp = performance.now() - 1000 * (app.clock.getSongTimeSec() - target) / speed;
          for (const type of ['pointerdown', 'pointerup']) {
            const ev = new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: i + 200,
              clientX: box.left + box.width * (note.lane + .5) / 3, clientY: box.top + box.height * .805 });
            Object.defineProperty(ev, 'timeStamp', { value: stamp });
            el.dispatchEvent(ev);
          }
        }
        return { speed, events, timing: app.timing };
      });
      const { speed, events, timing } = report.secondSong;
      const second=require('../src/config/gameConfig.ts').BUILTIN_TRACKS[1];
      assert.equal(speed,second.speedMult,'Glass Skyline uses the rate of its linked audio');
      if(second.audioUrl.endsWith('.ogg'))assert.equal(speed,1,'the pitch-preserving master plays at normal speed');
      assert.deepEqual(events.map(e=>e.timingBias), ['FAST','LATE']);
      assert.deepEqual(events.map(e=>e.grade), ['GREAT','GREAT']);
      assert.equal(timing.count, 2, 'next stage resets the training summary');
      assert.equal(timing.fast, 1);
      assert.equal(timing.late, 1);
      await page.screenshot({path: path.join(output, 'stage-2-late.png')});
      await page.locator('#nb-exit-btn').click();
      await page.locator('#nb-play-btn').waitFor({ state: 'visible' });
      // Simulate an existing clear history in this disposable context only. Drive a real chord,
      // a swipe and a sustained note on the fastest recording through the pointer listeners.
      await page.evaluate(() => {
        for (let i = 2; i < 25; i++) window.__neonQaApp.storage.markStageCleared(i);
      });
      await page.locator('[data-mode="HARDCORE"]').click();
      await page.locator('#nb-play-btn').click();
      await page.waitForFunction(() => window.__neonQaApp.activeStage?.track.stageNo === 25);
      report.hardcore = await page.evaluate(async () => {
        const app = window.__neonQaApp;
        const stage = document.querySelector('#stage-frame');
        const all=app.activeStage.notes;
        const firstTriple=all.find(n=>n.chordCount===3);
        const firstSwipe=all.find(n=>n.kind==='FLICK');
        const firstRibbon=all.find(n=>n.kind==='HOLD' && n.holdTicksSec?.length);
        if (!firstTriple || !firstSwipe || !firstRibbon) throw Error('Missing Hardcore technique');
        const until=Math.max(firstTriple.timeSec,firstSwipe.timeSec,firstRibbon.endTimeSec)+.12;
        const notes=all.filter(n=>n.timeSec<until);
        const box = stage.getBoundingClientRect();
        const send = (type, n, dy=0) => stage.dispatchEvent(new PointerEvent(type, {
          bubbles:true, cancelable:true, pointerType:'touch', pointerId:1000+n.id,
          clientX: box.left + (n.lane+.5) * box.width/3, clientY: box.top + box.height*.805 + dy
        }));
        const pending = new Set(notes), held = new Set();
        let swipes = 0, tapInstead = 0;
        const deadline = performance.now() + 1000*(until+7);
        while (app.clock.getSongTimeSec() < until+.025 && app.fsm.isPlaying() && performance.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 5));
          const now = app.clock.getSongTimeSec();
          for (const n of held) if (now >= n.endTimeSec - .03) {
            send('pointerup',n);
            held.delete(n);
          }
          for (const n of pending) if (now >= n.timeSec - .02) {
            pending.delete(n);
            send('pointerdown',n);
            if (n.kind === 'FLICK') {
              if (n.hit) tapInstead++;
              send('pointermove',n,-32);
              swipes++;
            }
            if (n.kind === 'HOLD') held.add(n);
            else send('pointerup',n);
          }
        }
        const heldTicks = notes.filter(n=>n.holdCompleted).flatMap(n=>n.holdTicksSec.filter(t=>t<=n.lastTickSec));
        return { swipes, tapInstead, ticks: heldTicks.length, notes: notes.length, missed: notes.filter(n=>!n.hit || n.missed).length,
          triple: notes.filter(n=>n.chordCount===3).length, held: notes.filter(n=>n.holdCompleted).length };
      });
      await page.screenshot({path: path.join(output, 'hardcore-input.png')});
      assert.equal(report.hardcore.missed, 0);
      assert(report.hardcore.swipes && report.hardcore.triple >= 3 && report.hardcore.held);
      assert(report.hardcore.ticks > 0, 'sustain through the measured subdivisions');
      assert.equal(report.hardcore.tapInstead, 0, 'Hardcore arrows need a swipe');
      await page.locator('#nb-exit-btn').click();
      await page.locator('#nb-play-btn').waitFor({ state: 'visible' });
      // Regression from a 138 ms late press. Inject that single error into the
      // evaluator and run the real result calculation in this disposable save.
      report.shield = await page.evaluate(async () => {
        const app = window.__neonQaApp;
        app.storage.getSave().shields = 1;
        await app.startBuiltinRun('st01_funky_overdrive', 'STAGE_TOUR');
        let result;
        app.bus.on('run:complete', ev => { result = ev; });
        app.activeStage.notes.forEach((note, i) => app.resolveNoteHit(note, i === 14 ? 138 : 0));
        const snap = { hp: app.hp, combo: app.combo, remaining: app.getAvailableShields() };
        app.finishRun(true);
        return { ...snap, bads: result.bads, perfects: result.perfects,
          isFullCombo: result.isFullCombo, isAllPerfect: result.isAllPerfect };
      });
      assert.deepEqual(report.shield, { hp: 1000, combo:targetCount-1, remaining:1, bads:1,
        perfects:targetCount-1, isFullCombo:false, isAllPerfect:false });
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(output, 'shield-result.png') });
      assert.equal(report.errors.length, 0, report.errors.join('\n'));
    }
    assert(report.details.drift.every((sample) => sample.audioState === 'running'));
    report.passed = true;
    console.log(`${phase}: first song finished using ${report.details.inputs.length} synthetic pointer inputs`);
    await context.close();
  } finally {
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
    if(backend){backend.close(); league.close();}
    await browser.close();
    await server.close();
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
