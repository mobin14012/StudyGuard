const demo = document.querySelector('#focus-demo');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const scenes = [
  {
    source: 'Course notes', description: 'Approved app in the foreground', icon: '#i-window',
    counts: true, signal: 'M0 65H53L73 44H123L146 72H195L212 63H263L286 25H322L347 66H389L412 44H453L478 55H520L534 33H560',
  },
  {
    source: 'An unapproved tab', description: 'StudyGuard waits for an approved resource', icon: '#i-window',
    counts: false, signal: 'M0 55H66L86 70H560',
  },
  {
    source: 'Lecture slides.pdf', description: 'Recognized PDF in the foreground', icon: '#i-file',
    counts: true, signal: 'M0 67H45L65 47H114L138 59H184L210 36H251L266 62H313L345 43H389L410 60H469L491 30H530L549 46H560',
  },
];
const time = demo.querySelector('[data-time]');
const state = demo.querySelector('[data-state] span');
const source = demo.querySelector('[data-source]');
const description = demo.querySelector('[data-description]');
const sourceIcon = demo.querySelector('[data-source-icon]');
const result = demo.querySelector('[data-result]');
const signal = demo.querySelector('.signal');
const trace = demo.querySelector('[data-signal-path]');
const fill = demo.querySelector('[data-signal-fill]');
const change = demo.querySelector('[data-announcement]');
const playback = demo.querySelector('[data-playback]');
const sceneButtons = [...demo.querySelectorAll('[data-scene]')];

let sceneIndex = 0;
let seconds = 12 * 60 + 34;
let sceneSeconds = 0;
let playing = !motion.matches;
let visible = false;
let clock;

function showTime() {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  time.textContent = parts.map(value => String(value).padStart(2, '0')).join(':');
}

function showScene({ animate = false, announce = false } = {}) {
  const scene = scenes[sceneIndex];
  demo.dataset.mode = scene.counts ? 'counting' : 'waiting';
  state.textContent = scene.counts ? 'Counting' : 'Waiting';
  source.textContent = scene.source;
  description.textContent = scene.description;
  result.textContent = scene.counts ? 'Counts' : 'Not counted';
  sourceIcon.setAttribute('href', scene.icon);
  trace.setAttribute('d', scene.signal);
  fill.setAttribute('d', `${scene.signal}V100H0Z`);
  sceneButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === sceneIndex)));
  if (animate && !motion.matches) {
    signal.removeAttribute('data-sweep');
    requestAnimationFrame(() => requestAnimationFrame(() => { signal.dataset.sweep = ''; }));
  }
  if (announce) change.textContent = `${scene.source}. ${state.textContent}. ${scene.description}.`;
}

function syncPlayback() {
  playback.textContent = playing ? 'Pause demo' : 'Play demo';
  clearInterval(clock);
  if (!playing || !visible || document.hidden) return;
  clock = setInterval(() => {
    if (scenes[sceneIndex].counts) {
      seconds++;
      showTime();
    }
    sceneSeconds++;
    if (sceneSeconds === 5) {
      sceneSeconds = 0;
      sceneIndex = (sceneIndex + 1) % scenes.length;
      showScene({ animate: true });
    }
  }, 1000);
}

demo.querySelector('.demo-actions').hidden = false;
showScene({ animate: playing });
playback.addEventListener('click', () => {
  playing = !playing;
  syncPlayback();
});
sceneButtons.forEach((button, index) => button.addEventListener('click', () => {
  playing = false;
  sceneIndex = index;
  sceneSeconds = 0;
  showScene({ animate: true, announce: true });
  syncPlayback();
}));
motion.addEventListener('change', event => {
  if (event.matches) playing = false;
  syncPlayback();
});
document.addEventListener('visibilitychange', syncPlayback);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  syncPlayback();
}, { threshold: 0.2 }).observe(demo);

if (!motion.matches) {
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('revealing');
      reveal.unobserve(entry.target);
    }
  }, { threshold: 0.14 });
  document.querySelectorAll('[data-reveal]').forEach(element => reveal.observe(element));
}
