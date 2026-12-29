// Explicit opt-in, time-limited smoke test. Never emits raw traffic or player identifiers.
const path = require('node:path');
const { LiveSession } = require('../dist/live/session');
const { LiveEngine } = require('../dist/engine/engine');
const { loadChessData } = require('../dist/engine/chess');
const { advise } = require('../src/hub/advice.mjs');
const { buildLiveView } = require('../dist/hub/live');
const root = path.resolve(__dirname, '..');
const file = (...p) => path.join(root, ...p);
if (!process.argv.includes('--listen')) throw Error('Pass --listen for a local live check');
const session = new LiveSession(file('scripts', 'live-capture.ps1'), file('bin', 'ak-cap.exe'));
const data = loadChessData(root);
let engine = new LiveEngine(data),
  last = 0,
  previous = '',
  done = false;
session.on('match-start', ({ prematchFrames = [] } = {}) => {
  engine = new LiveEngine(data);
  for (const f of prematchFrames) engine.push(f);
  last = 0;
});
session.on('frames', (batch) => {
  for (const f of batch) {
    engine.push(f);
    if (f.dir === 's2c') last = Date.now();
  }
});
function report() {
  const v = buildLiveView(true, session.current, engine.current, last, Date.now()),
    s = v.state;
  const summary = JSON.stringify({
    phase: v.phase,
    frames: v.frames,
    age: v.age,
    midJoin: v.midJoin,
    warning: v.warning,
    round: s?.round,
    stage: s?.phase,
    seat: s?.mySeat,
    gold: s?.gold,
    units: s?.board.length,
    shop: s?.shop.length,
    version: s?.gameVersion,
    map: s?.mapId,
    mode: s?.modeId,
    suggestion: s ? advise(s).reason || advise(s).plans.length : null,
  });
  if (summary !== previous) {
    console.log(summary);
    previous = summary;
  }
}
let tick, timer;
function finish(st) {
  done = true;
  clearInterval(tick);
  clearTimeout(timer);
  console.log('Finished', st.phase, 'saved', st.savedCount, Boolean(st.record), 'error', Boolean(st.error));
}
session.on('finished', finish);
process.once('SIGINT', () => session.stop());
session
  .start({
    continuous: false,
    recordVideo: false,
    roomPorts: false,
    captureBackend: process.argv.includes('--etw') ? 'etw' : 'auto',
    recordsDir: file('records'),
    dataDir: file('data'),
    scriptDir: file('scripts'),
  })
  .then(() => {
    if (done) return;
    report();
    tick = setInterval(report, 3000);
    timer = setTimeout(() => session.stop(), 120000);
  })
  .catch(async (e) => {
    console.error(String(e.message).slice(0, 120));
    await session.stop();
    process.exitCode = 1;
  });
