/**
 * guidance.js
 * --------------------------------------------------------------------------
 * Lois de guidage. Chaque loi expose une méthode :
 *
 *     compute(interceptor, target, dt) -> { accel: Vec2, info: {...} }
 *
 * `accel` est l'accélération de COMMANDE (latérale) à appliquer à
 * l'intercepteur. `info` contient les grandeurs pédagogiques à afficher.
 *
 * Découpler le guidage du reste permet d'ajouter Pure Pursuit, APN,
 * guidage optimal, etc. sans toucher au moteur de simulation.
 * --------------------------------------------------------------------------
 */
'use strict';

/**
 * Navigation Proportionnelle (PN) "vraie" (True Proportional Navigation).
 *
 *      a = N * Vc * lambda_dot
 *
 *  - N         : constante de navigation (typiquement 3 à 5)
 *  - Vc        : vitesse de fermeture (closing velocity, > 0 si on se rapproche)
 *  - lambda_dot: vitesse angulaire de la ligne de visée (LOS rate)
 *
 * L'accélération commandée est appliquée perpendiculairement à la LOS,
 * dans le sens qui annule la rotation de la LOS (principe du "collision
 * triangle" : si la LOS ne tourne pas, la collision est inévitable).
 */
class ProportionalNavigation {
  constructor(N = 4) {
    this.N = N;
    this.name = 'Navigation Proportionnelle (PN)';
  }

  compute(interceptor, target) {
    // Position et vitesse relatives (cible par rapport à l'intercepteur).
    const relPos = target.pos.sub(interceptor.pos);     // R
    const relVel = target.vel.sub(interceptor.vel);     // V
    const range = relPos.length();

    const losAngle = relPos.angle();

    // Vitesse angulaire de la LOS :  lambda_dot = (R x V) / |R|^2
    const lambdaDot = range > 1e-6 ? relPos.cross(relVel) / (range * range) : 0;

    // Vitesse de fermeture : projection de -relVel sur la LOS (positive si on se rapproche).
    const losUnit = relPos.normalized();
    const closingVel = -relVel.dot(losUnit);

    // Magnitude de l'accélération commandée.
    const accelMag = this.N * closingVel * lambdaDot;

    // Direction : perpendiculaire à la LOS. perp() donne une rotation de +90°,
    // ce qui est cohérent avec le signe de lambdaDot (R x V).
    const accel = losUnit.perp().scale(accelMag);

    return {
      accel,
      info: {
        range,
        losAngle,
        lambdaDot,
        closingVel,
        accelCmd: accelMag,
      },
    };
  }
}

/**
 * Poursuite pure (Pure Pursuit) — fournie comme exemple d'extension.
 * L'intercepteur vise en permanence la position courante de la cible.
 */
class PurePursuit {
  constructor() {
    this.name = 'Poursuite pure (Pure Pursuit)';
  }

  compute(interceptor, target) {
    const relPos = target.pos.sub(interceptor.pos);
    const range = relPos.length();
    const losAngle = relPos.angle();
    const desiredHeading = losAngle;

    // Accélération latérale proportionnelle à l'erreur de cap.
    const headingError = angleDiff(desiredHeading, interceptor.heading);
    const accelMag = interceptor.speed * headingError * 2.0;
    const accel = interceptor.velDir().perp().scale(accelMag);

    const relVel = target.vel.sub(interceptor.vel);
    const losUnit = relPos.normalized();
    return {
      accel,
      info: {
        range,
        losAngle,
        lambdaDot: range > 1e-6 ? relPos.cross(relVel) / (range * range) : 0,
        closingVel: -relVel.dot(losUnit),
        accelCmd: accelMag,
      },
    };
  }
}

/** Registre des lois disponibles (utilisé pour peupler l'UI). */
const GUIDANCE_LAWS = {
  pn: (N) => new ProportionalNavigation(N),
  pursuit: () => new PurePursuit(),
};
