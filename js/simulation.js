/**
 * simulation.js
 * --------------------------------------------------------------------------
 * Moteur de simulation. Avance le monde par pas de temps FIXE (dt constant),
 * indépendamment du framerate de rendu (technique de l'accumulateur :
 * "Fix Your Timestep"). Le rendu lit simplement l'état courant.
 * --------------------------------------------------------------------------
 */
'use strict';

const SimState = Object.freeze({
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  SUCCESS: 'success',
  MISS: 'miss',
  TIMEOUT: 'timeout',
});

/**
 * Générateur pseudo-aléatoire à graine (mulberry32) : permet de rejouer
 * exactement la même trajectoire cible avec la même graine.
 */
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Simulation {
  /**
   * @param {object} params  paramètres complets (voir defaults dans ui.js)
   * @param {number} [seed]  graine pour la trajectoire cible
   */
  constructor(params, seed) {
    this.params = params;
    this.dt = params.sim.dt;            // pas de temps physique fixe (s)
    this.bounds = params.sim.bounds;    // {w, h}
    this.seed = (seed === undefined) ? (Math.random() * 1e9) | 0 : seed;
    this.reset();
  }

  reset() {
    const p = this.params;
    const rng = makeRng(this.seed);

    this.target = new TargetDrone({
      pos: new Vec2(p.target.x, p.target.y),
      heading: p.target.heading,
      speed: p.target.speed,
      maneuverFreq: p.target.maneuverFreq,
      maneuverAmp: p.target.maneuverAmp,
      randomness: p.target.randomness,
      maxTurnRate: p.target.maxTurnRate,
      bounds: this.bounds,
      rng,
    });

    this.interceptor = new InterceptorDrone({
      pos: new Vec2(p.interceptor.x, p.interceptor.y),
      heading: p.interceptor.heading,
      speed: p.interceptor.speed,
      maxLatAccel: p.interceptor.maxLatAccel,
      minTurnRadius: p.interceptor.minTurnRadius,
      maxTurnRate: p.interceptor.maxTurnRate,
    });

    this.guidance = p.interceptor.law === 'pursuit'
      ? GUIDANCE_LAWS.pursuit()
      : GUIDANCE_LAWS.pn(p.interceptor.N);

    this.hitRadius = p.interceptor.hitRadius;
    this.maxTime = p.sim.maxTime;

    this.time = 0;
    this.state = SimState.IDLE;
    this.telemetry = this.computeTelemetry({ accelCmd: 0, range: 0, losAngle: 0, lambdaDot: 0, closingVel: 0 }, 0);
    this.prevRange = this.target.pos.sub(this.interceptor.pos).length();
  }

  /** Un pas physique. Renvoie false si la simulation est terminée. */
  step() {
    if (this.state !== SimState.RUNNING) return false;

    const dt = this.dt;

    // 1) La cible manœuvre.
    this.target.update(dt);

    // 2) Le guidage calcule la commande à partir de l'état AVANT déplacement.
    const { accel, info } = this.guidance.compute(this.interceptor, this.target);

    // 3) L'intercepteur applique la commande (bornée par sa dynamique).
    const appliedLat = this.interceptor.applyGuidance(accel, dt);

    this.time += dt;

    // 4) Conditions d'arrêt.
    const range = this.target.pos.sub(this.interceptor.pos).length();
    this.telemetry = this.computeTelemetry(info, appliedLat, range);

    if (range <= this.hitRadius) {
      this.state = SimState.SUCCESS;
    } else if (this.time >= this.maxTime) {
      this.state = SimState.TIMEOUT;
    } else if (this.isOutOfBounds(this.interceptor.pos)) {
      // L'intercepteur a quitté la zone : interception manquée.
      this.state = SimState.MISS;
    }

    this.prevRange = range;
    return this.state === SimState.RUNNING;
  }

  isOutOfBounds(pos) {
    const m = 40; // marge de tolérance hors-cadre
    return pos.x < -m || pos.y < -m ||
           pos.x > this.bounds.w + m || pos.y > this.bounds.h + m;
  }

  computeTelemetry(info, appliedLat, range) {
    return {
      time: this.time,
      range: range !== undefined ? range : info.range,
      losAngle: info.losAngle,
      lambdaDot: info.lambdaDot,
      closingVel: info.closingVel,
      accelCmd: info.accelCmd,
      accelApplied: appliedLat,
      targetSpeed: this.target.speed,
      interceptorSpeed: this.interceptor.speed,
    };
  }

  start() {
    if (this.state === SimState.IDLE || this.state === SimState.PAUSED) {
      this.state = SimState.RUNNING;
    }
  }
  pause() { if (this.state === SimState.RUNNING) this.state = SimState.PAUSED; }
  resume() { if (this.state === SimState.PAUSED) this.state = SimState.RUNNING; }

  isTerminal() {
    return this.state === SimState.SUCCESS ||
           this.state === SimState.MISS ||
           this.state === SimState.TIMEOUT;
  }

  /**
   * Estime le point d'interception (intersection des trajectoires si les
   * deux gardaient cap et vitesse constants). Purement indicatif.
   */
  estimateInterceptPoint() {
    const r = this.target.pos.sub(this.interceptor.pos);
    const vt = this.target.vel;
    const si = this.interceptor.speed;

    // Résout |r + vt*t| = si*t  (temps pour que l'intercepteur atteigne la cible).
    const a = vt.lengthSq() - si * si;
    const b = 2 * r.dot(vt);
    const c = r.lengthSq();

    let t = -1;
    if (Math.abs(a) < 1e-6) {
      if (Math.abs(b) > 1e-6) t = -c / b;
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        const t1 = (-b + sq) / (2 * a);
        const t2 = (-b - sq) / (2 * a);
        t = Math.min(...[t1, t2].filter((x) => x > 0));
        if (!isFinite(t)) t = Math.max(t1, t2);
      }
    }
    if (!(t > 0) || !isFinite(t)) return null;
    return this.target.pos.add(vt.scale(t));
  }
}
