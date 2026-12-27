# AlpenLine — Simulateur Ferroviaire 3D (Alpes & Japon Shinkansen)

Simulateur ferroviaire 3D conçu pour mobile et ordinateur dans le navigateur, réunissant un **corridor alpin de 11,25 km** et une **ligne grande vitesse japonaise Tokaido–Fuji de 24,0 km** avec **6 modèles de Shinkansen** jusqu'à **320 km/h**, une physique à 120 Hz, un rendu 3D PBR/GLSL et un synthétiseur sonore Web Audio temps réel.

**Jouer en ligne (FR / EN) :** https://kwouffe.github.io/alpenline/

---

## Points forts

- **Deux corridors complets : Alpes (11,25 km) & Japon Shinkansen (24,0 km)**
  - **Corridor Alpin (`IC-81` · 160 km/h) :** Locomotive électrique `Re 460` (6,4 MW), viaduc courbe en pierre, galerie pare-avalanche, tunnel sommital, lac et chalets suisses (`Val-de-Thal`, `Pont-du-Torrent`, `Rochefalaise`, `Col-du-Glacier`, `Rive-du-Lac`).
  - **Corridor Japon Shinkansen (`Tokaido–Fuji` · 320 km/h) :** 4 gares JR bilingues (`Shin-Yokohama 新横浜`, `Odawara 小田原`, `Shin-Fuji 新富士`, `Shizuoka 静岡`), vue sur le **Mont Fuji**, cerisiers Sakura en fleurs, baie de Sagami, portails Torii, murs antibruit LGV, tunnel d'Hakone de 2,1 km et 4 scénarios dédiés.
- **6 modèles de Shinkansen sculptés en 3D (`src/core/trains.ts`)**
  - **N700S** (`300 km/h` · 13,2 MW), **E5 Hayabusa** (`320 km/h` · 14,0 MW), **E6 Komachi** (`320 km/h` · 13,5 MW), **Série 500 Nozomi** (`300 km/h` · 14,4 MW), **E7 / W7 Kagayaki** (`275 km/h` · 12,8 MW) et **Série 0 Hikari 1964** (`240 km/h` · 9,8 MW), chacun avec nez aérodynamique distinct, livrée PBR et courbes de traction/freinage propres.
- **Interface française intégrale (+ bascule FR / EN instantanée)** (`src/i18n.ts`)
  - Terminologie ferroviaire authentique (`CG`, `CF`, `KVB / ATC`, pancartes `S`, repères `H`, cadran dynamique 0–160 km/h ou 0–340 km/h).
- **Physique ferroviaire 120 Hz (`src/core/physics.ts`)**
  - Résistance à l'avancement de Davis, gravité en rampe/pente, résistance en courbe, adhérence roue-rail & patinage avec récupération au `SABLE`, freinage rhéostatique / récupératif (suivi kWh) et frein pneumatique indirect Westinghouse.
- **Audio procédural Web Audio doux et immersif (`src/audio/soundEngine.ts`)**
  - Synthèse temps réel sans fichiers audio externes : moteur de traction doux filtré passe-bas (sinus + harmonique quinte grave) et flux aérodynamique fluide au-delà de 200 km/h, profils **Alpin** et **Shinkansen** (klaxon mélodique et carillon de départ japonais), roulement sur rail, résonance des ponts/tunnels et effet Doppler au croisement.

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
