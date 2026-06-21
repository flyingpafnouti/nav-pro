/**
 * drones.js
 * --------------------------------------------------------------------------
 * Modèles des deux mobiles. Les deux dérivent d'une base commune `Drone`
 * (point matériel à vitesse limitée). La physique est intégrée par pas de
 * temps fixe (Euler semi-implicite), totalement indépendante du rendu.
 * --------------------------------------------------------------------------
 */
'use strict';

class Drone {
  /**
   * @param {object} cfg
   * @param {Vec2}   cfg.pos     position initiale
   * @param {number} cfg.heading cap initial (rad)
   * @param {number} cfg.speed   norme de vitesse initiale
   */
  constructor(cfg) {
    this.pos = cfg.pos.clone();
    this.heading = cfg.heading;
    this.speed = cfg.speed;
    this.vel = Vec2.fromAngle(this.heading, this.speed);
    this.trail = [this.pos.clone()];
    this.lastAccel = new Vec2(0, 0); // dernière accélération appliquée (pour affichage)
  }

  /** Direction unitaire de déplacement. */
  velDir() { return this.vel.normalized(); }

  /**
   * Applique une accélération `accel` pendant `dt` puis intègre la position.
   * La vitesse est re-normalisée à `speed` si `keepSpeed` est vrai
   * (hypothèse classique en PN : la magnitude de vitesse reste constante,
   * seule la direction change).
   */
  integrate(accel, dt, keepSpeed = true) {
    this.lastAccel = accel.clone();
    this.vel = this.vel.add(accel.scale(dt));

    if (keepSpeed && this.speed > 1e-6) {
      this.vel = this.vel.normalized().scale(this.speed);
    }

    this.heading = this.vel.angle();
    this.pos = this.pos.add(this.vel.scale(dt));
    this.trail.push(this.pos.clone());
  }
}

/**
 * Drone cible : suit une trajectoire pseudo-aléatoire mais continue.
 * Le cap dérive vers une valeur cible (`targetHeading`) régénérée
 * périodiquement, ce qui produit des virages crédibles plutôt que des
 * sauts instantanés.
 */
class TargetDrone extends Drone {
  /**
   * @param {object} cfg  config Drone +
   * @param {number} cfg.maneuverFreq    changements de cap par seconde
   * @param {number} cfg.maneuverAmp     amplitude max d'un changement (rad)
   * @param {number} cfg.randomness      0 = lisse, 1 = très erratique
   * @param {number} cfg.maxTurnRate     vitesse de rotation max (rad/s)
   * @param {object} cfg.bounds          {w, h} pour rebondir sur les bords
   * @param {function} cfg.rng           générateur aléatoire [0,1)
   */
  constructor(cfg) {
    super(cfg);
    this.maneuverFreq = cfg.maneuverFreq;
    this.maneuverAmp = cfg.maneuverAmp;
    this.randomness = cfg.randomness;
    this.maxTurnRate = cfg.maxTurnRate;
    this.bounds = cfg.bounds;
    this.rng = cfg.rng || Math.random;

    this.targetHeading = this.heading;
    this.timeToNextManeuver = 0;
    this.scheduleNextManeuver();
  }

  scheduleNextManeuver() {
    // Intervalle moyen = 1 / freq, dispersé selon `randomness`.
    const base = this.maneuverFreq > 1e-6 ? 1 / this.maneuverFreq : 1e9;
    const jitter = 1 + (this.rng() - 0.5) * 2 * this.randomness;
    this.timeToNextManeuver = Math.max(0.05, base * jitter);
  }

  update(dt) {
    this.timeToNextManeuver -= dt;
    if (this.timeToNextManeuver <= 0) {
      const delta = (this.rng() - 0.5) * 2 * this.maneuverAmp;
      this.targetHeading = this.heading + delta;
      this.scheduleNextManeuver();
    }

    // Vire progressivement vers le cap visé, borné par maxTurnRate.
    const err = angleDiff(this.targetHeading, this.heading);
    const turn = clamp(err, -this.maxTurnRate * dt, this.maxTurnRate * dt);
    const newHeading = this.heading + turn;

    // Reconstruit le vecteur vitesse à partir du nouveau cap.
    this.vel = Vec2.fromAngle(newHeading, this.speed);
    this.heading = newHeading;

    // Calcule l'accélération induite (pour affichage) puis intègre.
    const prevVel = Vec2.fromAngle(this.heading - turn, this.speed);
    this.lastAccel = this.vel.sub(prevVel).scale(dt > 0 ? 1 / dt : 0);

    this.pos = this.pos.add(this.vel.scale(dt));
    this.bounce();
    this.trail.push(this.pos.clone());
  }

  /** Rebond doux sur les bords de la zone pour garder la cible visible. */
  bounce() {
    if (!this.bounds) return;
    const { w, h } = this.bounds;
    let bounced = false;
    if (this.pos.x < 0) { this.pos.x = 0; this.heading = Math.PI - this.heading; bounced = true; }
    else if (this.pos.x > w) { this.pos.x = w; this.heading = Math.PI - this.heading; bounced = true; }
    if (this.pos.y < 0) { this.pos.y = 0; this.heading = -this.heading; bounced = true; }
    else if (this.pos.y > h) { this.pos.y = h; this.heading = -this.heading; bounced = true; }
    if (bounced) {
      this.vel = Vec2.fromAngle(this.heading, this.speed);
      this.targetHeading = this.heading;
    }
  }
}

/**
 * Drone intercepteur : reçoit une accélération de commande d'une loi de
 * guidage, la borne (accélération latérale max / rayon de virage min /
 * vitesse de rotation max) puis l'intègre.
 */
class InterceptorDrone extends Drone {
  /**
   * @param {object} cfg config Drone +
   * @param {number} cfg.maxLatAccel  accélération latérale max
   * @param {number} cfg.minTurnRadius rayon de virage minimal
   * @param {number} cfg.maxTurnRate   vitesse de rotation max (rad/s)
   */
  constructor(cfg) {
    super(cfg);
    this.maxLatAccel = cfg.maxLatAccel;
    this.minTurnRadius = cfg.minTurnRadius;
    this.maxTurnRate = cfg.maxTurnRate;
  }

  /**
   * Applique la commande de guidage en respectant les limites physiques.
   * @param {Vec2} commandedAccel accélération demandée par la loi de guidage
   * @param {number} dt
   * @returns {number} accélération latérale réellement appliquée (signée)
   */
  applyGuidance(commandedAccel, dt) {
    const dir = this.velDir();
    const perp = dir.perp();

    // Ne garde que la composante latérale (perpendiculaire à la vitesse).
    let latAccel = commandedAccel.dot(perp);

    // Limite 1 : accélération latérale max.
    let limit = this.maxLatAccel;

    // Limite 2 : rayon de virage min  ->  a_max = v^2 / R_min.
    if (this.minTurnRadius > 1e-6) {
      limit = Math.min(limit, (this.speed * this.speed) / this.minTurnRadius);
    }

    // Limite 3 : vitesse de rotation max  ->  a_max = v * omega_max.
    if (this.maxTurnRate > 1e-6) {
      limit = Math.min(limit, this.speed * this.maxTurnRate);
    }

    latAccel = clamp(latAccel, -limit, limit);

    const accel = perp.scale(latAccel);
    this.integrate(accel, dt, true);
    return latAccel;
  }
}
