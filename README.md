# AlpenLine — 3D Alpine Railway Simulator

A high-craft 3D railway simulator built for desktop and mobile browsers, featuring civil-engineering track alignment, 120 Hz longitudinal & pneumatic rail physics, dynamic European signaling, procedural 3D scenery, and real-time Web Audio traction synthesis.

**Live Playable App:** https://kwouffe.github.io/alpenline/

---

## Highlights

- **Civil-Engineering 3D Track Spline (`src/core/spline.ts`)**
  - Separates horizontal alignment (tangents, quintic clothoid transition spirals, and circular curves) from vertical profile (constant grades and parabolic vertical curves), parameterized by exact arc length (`11.25 km` corridor).
  - Realistic inward superelevation (cant up to `5.8°`) on curves and guaranteed dead-flat `0.0%` grades through all 5 station platforms.
- **120 Hz Authentic Rail Physics (`src/core/physics.ts`)**
  - Modeled on a 222-ton European 4-car InterCity consist (Re 460 / Vectron-class 6.4 MW electric locomotive + 3 panoramic coaches).
  - Davis aerodynamic & rolling resistance, gradient force (`+2.8%` Alpine climbs and `-2.6%` descents), curve resistance, wheel-rail adhesion & wheelslip with `SAND` recovery, regenerative dynamic braking (kWh tracking), and a Westinghouse indirect air brake system (Main Reservoir, Brake Pipe propagation lag, Brake Cylinder build-up/release, and automatic compressor cycle).
  - Secondary coil spring-damper cab suspension excited by track roughness, uncompensated lateral curve acceleration, and rail-joint impulses.
- **Dynamic Signaling, Safety & Dispatch (`src/core/signaling.ts`)**
  - Live trackside signals (Green / Amber / Red) with dynamic block clearing, AWS/PZB magnetic induction alerts with acknowledgment watchdog, SPAD automatic emergency intervention, speed limit zones & advance warning triangles, whistle boards (`P`), door traction interlock, passenger boarding, oncoming AI InterCity traffic, and an end-of-run 5-pillar performance debrief with an SVG speed-vs-distance telemetry chart.
- **Procedural 3D World & Cab (`src/render/`)**
  - Zero external image/audio/model assets: procedural Canvas2D PBR textures (ballast/sleepers, granite masonry, concrete tunnel lining, Swiss signage, coach livery), Rayleigh/Mie atmospheric sky shader, diagonal rain streaks & soft snow particles, dual steel rails, overhead catenary portals & wires, steel truss river bridge, Landwasser-style curved stone viaducts, avalanche snow-shed gallery, 1.04 km illuminated summit tunnel, 5 distinct station architectures, animated level crossings, and a 1st-person 3D locomotive cab with animated throttle/brake levers and dual windshield wipers.
- **Procedural Web Audio Synthesizer (`src/audio/soundEngine.ts`)**
  - Real-time EuroSprinter / Taurus stepping three-phase traction inverter harmonics, speed-proportional rail rolling bed, steel bridge hollow resonance, tunnel booming acoustics, double-axle rail-joint impulses, curve flange squeal, twin-tone Alpine air horn, Westinghouse air brake venting hiss, compressor hum, AWS/door chimes, and oncoming train Doppler whoosh.
- **Mobile-First & Desktop Ergonomics (`src/ui/`)**
  - Simultaneous multi-touch vertical Power/Dynamic and Air Brake levers with haptic detents, responsive portrait & landscape phone layouts with safe-area insets, touch-drag cab look / camera orbit, adaptive DPR quality presets (`HIGH` / `MEDIUM` / `ECO 60FPS`), and full desktop keyboard support.

## Controls

| Action | Mobile / Touch | Desktop Keyboard |
| :--- | :--- | :--- |
| Power / Dynamic Brake | Left vertical rail | `W` / `S` or `↑` / `↓` (`0` = Coast) |
| Indirect Air Brake | Right vertical rail | `D` (Apply) / `A` (Release) or `→` / `←` |
| Dual-Tone Air Horn | Hold `HORN` | Hold `Space` or `H` |
| Station Doors | Tap `DOORS` | `O` |
| Rail Sander | Hold `SAND` | Hold `X` |
| Acknowledge AWS / PZB | Tap alert banner | `F` or `Enter` |
| Switch Camera (`CAB / CHASE / DRONE / NOSE`) | Tap `CAM` | `V` |
| Headlights / Wipers | Tap `LGT` / `WPR` | `L` / `R` |
| Emergency Brake | Tap `EMRG` | `E` |
| Cab Look / Orbit | Drag anywhere on sky/canvas | Click & drag canvas |
| Pause & Settings | Tap `MENU` | `Esc` or `P` |

## Local Development

```bash
npm install
npm test
npm run dev
npm run build
```
