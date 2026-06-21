/**
 * main.js
 * --------------------------------------------------------------------------
 * Point d'entrée : assemble UI + simulation + rendu et pilote la boucle
 * d'animation avec un pas de temps FIXE (accumulateur), découplée du
 * framerate d'affichage (~60 FPS via requestAnimationFrame).
 * --------------------------------------------------------------------------
 */
'use strict';

(function main() {
  const canvas = document.getElementById('sim-canvas');
  const panelEl = document.getElementById('panel-controls');

  let params = defaultParams();
  let sim = new Simulation(params);
  const renderer = new Renderer(canvas, params.sim.bounds);

  // -- Panneau de paramètres -------------------------------------------------
  // Les changements de paramètres se répercutent immédiatement. Pour les
  // paramètres "initiaux" (positions, caps...), on régénère la simulation
  // tant qu'elle n'a pas démarré, sinon on n'applique que ce qui est "live".
  const livePaths = new Set([
    'interceptor.N', 'interceptor.maxLatAccel', 'interceptor.minTurnRadius',
    'interceptor.maxTurnRate', 'interceptor.hitRadius', 'interceptor.law',
    'target.maneuverFreq', 'target.maneuverAmp', 'target.randomness',
    'target.maxTurnRate', 'sim.maxTime',
  ]);

  function onParamChange(path, value) {
    if (path === 'sim.dt') { sim.dt = value; return; }

    if (sim.state === SimState.IDLE) {
      // Avant le lancement : on reconstruit pour refléter les conditions initiales.
      rebuild(sim.seed);
      return;
    }

    // En cours : on applique à chaud ce qui peut l'être.
    if (livePaths.has(path)) applyLive(path, value);
  }

  function applyLive(path, value) {
    switch (path) {
      case 'interceptor.N': if (sim.guidance.N !== undefined) sim.guidance.N = value; break;
      case 'interceptor.law':
        sim.guidance = value === 'pursuit' ? GUIDANCE_LAWS.pursuit() : GUIDANCE_LAWS.pn(params.interceptor.N);
        break;
      case 'interceptor.maxLatAccel': sim.interceptor.maxLatAccel = value; break;
      case 'interceptor.minTurnRadius': sim.interceptor.minTurnRadius = value; break;
      case 'interceptor.maxTurnRate': sim.interceptor.maxTurnRate = value; break;
      case 'interceptor.hitRadius': sim.hitRadius = value; break;
      case 'target.maneuverFreq': sim.target.maneuverFreq = value; break;
      case 'target.maneuverAmp': sim.target.maneuverAmp = value; break;
      case 'target.randomness': sim.target.randomness = value; break;
      case 'target.maxTurnRate': sim.target.maxTurnRate = value; break;
      case 'sim.maxTime': sim.maxTime = value; break;
    }
  }

  const panel = new ControlPanel(panelEl, params, onParamChange);

  function rebuild(seed) {
    const wasDt = params.sim.dt;
    sim = new Simulation(params, seed);
    sim.dt = wasDt;
  }

  // -- Boucle de simulation (pas de temps fixe) ------------------------------
  let lastTime = performance.now();
  let accumulator = 0;
  const MAX_FRAME = 0.25; // borne anti "spirale de la mort"

  function loop(now) {
    let frameTime = (now - lastTime) / 1000;
    lastTime = now;
    if (frameTime > MAX_FRAME) frameTime = MAX_FRAME;

    if (sim.state === SimState.RUNNING) {
      accumulator += frameTime;
      while (accumulator >= sim.dt) {
        sim.step();
        accumulator -= sim.dt;
        if (sim.state !== SimState.RUNNING) break;
      }
    } else {
      accumulator = 0;
    }

    renderer.render(sim);
    updateReadouts();
    updateStatus();
    requestAnimationFrame(loop);
  }

  // -- Affichage des grandeurs en temps réel ---------------------------------
  const readoutDefs = [
    ['ro-time', (t) => `${t.time.toFixed(2)} s`],
    ['ro-range', (t) => `${t.range.toFixed(1)} u`],
    ['ro-closing', (t) => `${t.closingVel.toFixed(1)} u/s`],
    ['ro-los', (t) => `${(t.losAngle * 180 / Math.PI).toFixed(1)} °`],
    ['ro-losrate', (t) => `${(t.lambdaDot * 180 / Math.PI).toFixed(2)} °/s`],
    ['ro-accelcmd', (t) => `${t.accelCmd.toFixed(1)} u/s²`],
    ['ro-accelapp', (t) => `${t.accelApplied.toFixed(1)} u/s²`],
    ['ro-vtarget', (t) => `${t.targetSpeed.toFixed(0)} u/s`],
    ['ro-vinterceptor', (t) => `${t.interceptorSpeed.toFixed(0)} u/s`],
  ];

  function updateReadouts() {
    const t = sim.telemetry;
    for (const [id, fmt] of readoutDefs) {
      const el = document.getElementById(id);
      if (el) el.textContent = fmt(t);
    }
  }

  const STATUS = {
    [SimState.IDLE]: { txt: 'Prêt', cls: 'idle' },
    [SimState.RUNNING]: { txt: 'En cours…', cls: 'running' },
    [SimState.PAUSED]: { txt: 'En pause', cls: 'paused' },
    [SimState.SUCCESS]: { txt: '✓ Interception réussie', cls: 'success' },
    [SimState.MISS]: { txt: '✗ Interception manquée', cls: 'miss' },
    [SimState.TIMEOUT]: { txt: '⏱ Temps dépassé', cls: 'timeout' },
  };

  function updateStatus() {
    const el = document.getElementById('status-badge');
    const s = STATUS[sim.state];
    el.textContent = s.txt;
    el.className = `status-badge ${s.cls}`;
  }

  // -- Boutons de contrôle ---------------------------------------------------
  function bind(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  }

  bind('btn-start', () => {
    if (sim.isTerminal()) rebuild(sim.seed); // relance avec les mêmes conditions
    sim.start();
  });
  bind('btn-pause', () => sim.pause());
  bind('btn-resume', () => sim.resume());
  bind('btn-reset', () => rebuild(sim.seed));
  bind('btn-newtarget', () => { rebuild((Math.random() * 1e9) | 0); });
  bind('btn-replay', () => { rebuild(sim.seed); sim.start(); });

  // -- Cases à cocher d'affichage -------------------------------------------
  const toggles = [
    ['tg-trails', 'showTrails'],
    ['tg-velocity', 'showVelocity'],
    ['tg-los', 'showLOS'],
    ['tg-accel', 'showAccel'],
    ['tg-intercept', 'showIntercept'],
    ['tg-grid', 'showGrid'],
  ];
  for (const [id, opt] of toggles) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.checked = renderer.options[opt];
    el.addEventListener('change', (e) => { renderer.options[opt] = e.target.checked; });
  }

  // -- Divers ----------------------------------------------------------------
  window.addEventListener('resize', () => renderer.resize());

  // Raccourcis clavier : Espace = play/pause, R = reset, N = nouvelle cible.
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (sim.state === SimState.RUNNING) sim.pause();
      else if (sim.state === SimState.PAUSED) sim.resume();
      else { if (sim.isTerminal()) rebuild(sim.seed); sim.start(); }
    } else if (e.key === 'r' || e.key === 'R') { rebuild(sim.seed); }
    else if (e.key === 'n' || e.key === 'N') { rebuild((Math.random() * 1e9) | 0); }
  });

  requestAnimationFrame(loop);
})();
