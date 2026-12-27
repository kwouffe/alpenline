# AlpenLine — Simulateur Ferroviaire Alpin 3D

Simulateur ferroviaire 3D conçu pour mobile et ordinateur dans le navigateur, doté d'une géométrie de voie de génie civil, d'une physique longitudinale et pneumatique à 120 Hz, d'une signalisation dynamique, d'un monde alpin procédural en 3D et d'un synthétiseur sonore Web Audio temps réel.

**Jouer en ligne (FR / EN) :** https://kwouffe.github.io/alpenline/

---

## Points forts

- **Interface française intégrale (+ bascule FR / EN instantanée)** (`src/i18n.ts`)
  - Terminologie ferroviaire francophone authentique : Conduite Générale (`CG`), Cylindres de Frein (`CF`), contrôle de signal `KVB`, pancartes Siffler `S`, repères d'arrêt `H`, noms de gares alpines (`Val-de-Thal`, `Pont-du-Torrent`, `Rochefalaise`, `Col-du-Glacier`, `Rive-du-Lac`) y compris sur les panneaux 3D le long de la ligne.
- **Tracé de voie de génie civil (`src/core/spline.ts`)**
  - Séparation de l'alignement horizontal (alignements droits, raccordements clothoïdes, courbes circulaires) et du profil en long (pentes constantes et courbes verticales paraboliques) sur un corridor alpin double voie de **11,25 km**.
  - Dévers réaliste jusqu'à `5,8°` en courbe et paliers strictement plats (`0,0 %`) dans les 5 gares.
- **Physique ferroviaire 120 Hz (`src/core/physics.ts`)**
  - Rame InterCity européenne de 222 t (locomotive électrique Bo'Bo' de 6,4 MW + 3 voitures panoramiques).
  - Résistance à l'avancement de Davis, effort de gravité en rampe (`+2,8 %`) et pente (`-2,6 %`), résistance en courbe, adhérence roue-rail & patinage avec récupération au `SABLE`, freinage rhéostatique / récupératif (suivi kWh), et frein pneumatique indirect Westinghouse (Réservoir Principal, propagation `CG`, remplissage `CF`, compresseur cyclique).
- **Signalisation, trafic IA & débriefing (`src/core/signaling.ts`)**
  - Signaux lumineux 3D dynamiques (Vert / Jaune / Rouge), avertissements `KVB / SIGNAL` avec acquittement, freinage d'urgence automatique sur franchissement carré, pancartes Siffler `S`, passages à niveau animés, train IA croiseur à effet Doppler, et rapport final noté sur 1 000 pts avec courbe SVG vitesse/distance.
- **Audio procédural Web Audio (`src/audio/soundEngine.ts`)**
  - Synthèse temps réel sans fichiers audio externes : onduleur de traction triphasé à paliers mélodiques (type Taurus / EuroSprinter), roulement sur rail, résonance des ponts métalliques et tunnels, chocs de joints de rail, crissement de boudins en courbe, sifflet biton alpin, échappement pneumatique, compresseur et effet Doppler au croisement.

## Commandes

| Action | Mobile / Tactile | Clavier (AZERTY / QWERTY) |
| :--- | :--- | :--- |
| Traction / Frein dynamique | Levier vertical gauche | `Z`/`W` et `S` ou `↑`/`↓` (`0` = Roue libre) |
| Frein pneumatique (Air) | Levier vertical droit | `D` (Serrer) / `Q`/`A` (Desserrer) ou `→`/`←` |
| Sifflet biton | Maintenir `SIFFLET` | Maintenir `Espace` ou `H` |
| Portes voyageurs | Toucher `PORTES` | `O` |
| Sablage (anti-patinage) | Maintenir `SABLE` | Maintenir `X` |
| Acquitter signal KVB | Toucher la bannière | `F` ou `Entrée` |
| Caméra (`CAB / SUIVI / DRONE / NEZ`) | Toucher `CAM` | `V` |
| Phares / Essuie-glaces | Toucher `FEUX` / `ESS.` | `L` / `R` |
| Freinage d'urgence (FU) | Toucher `URG.` | `E` |
| Regarder / Orbite caméra | Glisser sur la vue 3D | Cliquer-glisser sur la vue 3D |
| Pause & Paramètres | Toucher `MENU` | `Échap` ou `P` |

## Développement local

```bash
npm install
npm test
npm run dev
npm run build
```
