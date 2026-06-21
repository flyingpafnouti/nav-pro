# Simulateur d'interception — Navigation Proportionnelle (2D)

Simulateur interactif et pédagogique illustrant l'interception d'un drone cible
par un drone intercepteur guidé par **Navigation Proportionnelle (PN)**.

## Lancer

Ouvrir simplement `index.html` dans un navigateur moderne. Aucune dépendance,
aucun serveur requis (scripts classiques, pas d'ES modules).

## Utilisation

- **▶ Lancer / Pause / Reprendre / Réinitialiser** : pilotage de la simulation.
- **🎲 Nouvelle cible** : nouvelle trajectoire aléatoire (nouvelle graine).
- **⟲ Rejouer** : relance avec exactement les mêmes paramètres et la même graine.
- Tous les **sliders / champs** sont modifiables sans recharger ; les paramètres
  de guidage (N, limites…) et de manœuvre de la cible s'appliquent **à chaud**.
- Raccourcis : `Espace` = play/pause, `R` = reset, `N` = nouvelle cible.

## Loi de guidage

True Proportional Navigation :

    a = N · Vc · λ̇

- `N` : constante de navigation
- `Vc` : vitesse de fermeture
- `λ̇` : vitesse angulaire de la ligne de visée (LOS), calculée par `(R × V)/|R|²`

L'accélération commandée est appliquée perpendiculairement à la LOS, puis bornée
par la dynamique de l'intercepteur (accélération latérale max, rayon de virage
minimal, vitesse de rotation max).

## Architecture (modulaire, découplée du rendu)

| Fichier            | Rôle                                                        |
|--------------------|-------------------------------------------------------------|
| `js/vector.js`     | Vecteurs 2D immuables + utilitaires angulaires              |
| `js/guidance.js`   | Lois de guidage (PN, Poursuite pure) — interface commune    |
| `js/drones.js`     | Modèles cible / intercepteur (physique à pas fixe)          |
| `js/simulation.js` | Moteur (pas de temps constant, états, RNG à graine)         |
| `js/renderer.js`   | Rendu Canvas (aucune logique physique)                      |
| `js/ui.js`         | Panneau de paramètres généré depuis un schéma déclaratif    |
| `js/main.js`       | Assemblage + boucle d'animation (accumulateur ~60 FPS)      |

Les **calculs physiques sont totalement découplés du rendu** : la simulation
avance par pas de temps fixe, le rendu lit l'état courant.

## Extensions prévues par l'architecture

- Nouvelle loi de guidage : ajouter une classe dans `guidance.js` + entrée dans
  `GUIDANCE_LAWS`, puis une option au schéma `ui.js` (ex. APN, guidage optimal).
- Nouveau paramètre : ajouter une ligne au `SCHEMA` de `ui.js` (UI auto-générée).
- Bruit de mesure / filtre de Kalman / prédiction : à insérer entre l'état réel
  et `guidance.compute(...)` dans `simulation.step()`.
- Plusieurs cibles / intercepteurs, obstacles, vent, export de trajectoires :
  la séparation modèles / moteur / rendu le permet sans refonte.
# nav-pro
