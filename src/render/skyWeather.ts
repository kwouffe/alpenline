import * as THREE from 'three';
import type { ScenarioDef, WeatherPreset } from '../types.ts';

interface PaletteConfig {
  zenith: THREE.Color;
  horizon: THREE.Color;
  groundFog: THREE.Color;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fogDensity: number;
  cloudOpacity: number;
  starIntensity: number;
}

const PALETTES: Record<WeatherPreset, PaletteConfig> = {
  clear: {
    zenith: new THREE.Color('#23548e'),
    horizon: new THREE.Color('#f0c28e'),
    groundFog: new THREE.Color('#d6b99c'),
    sunColor: new THREE.Color('#ffd9a0'),
    sunIntensity: 2.5,
    hemiSky: new THREE.Color('#9bc2eb'),
    hemiGround: new THREE.Color('#4a473b'),
    hemiIntensity: 0.92,
    fogDensity: 0.00058,
    cloudOpacity: 0.36,
    starIntensity: 0.0,
  },
  rain: {
    zenith: new THREE.Color('#4a5c6e'),
    horizon: new THREE.Color('#97a7b5'),
    groundFog: new THREE.Color('#7f909e'),
    sunColor: new THREE.Color('#cad8e6'),
    sunIntensity: 1.25,
    hemiSky: new THREE.Color('#8ea2b5'),
    hemiGround: new THREE.Color('#39434a'),
    hemiIntensity: 1.05,
    fogDensity: 0.00115,
    cloudOpacity: 0.82,
    starIntensity: 0.0,
  },
  night: {
    zenith: new THREE.Color('#070d1c'),
    horizon: new THREE.Color('#192842'),
    groundFog: new THREE.Color('#101929'),
    sunColor: new THREE.Color('#7ca2d6'),
    sunIntensity: 0.45,
    hemiSky: new THREE.Color('#233a61'),
    hemiGround: new THREE.Color('#0b1018'),
    hemiIntensity: 0.36,
    fogDensity: 0.0012,
    cloudOpacity: 0.18,
    starIntensity: 1.0,
  },
  snow: {
    zenith: new THREE.Color('#587694'),
    horizon: new THREE.Color('#cedbe8'),
    groundFog: new THREE.Color('#c2cfd9'),
    sunColor: new THREE.Color('#eef4fa'),
    sunIntensity: 1.55,
    hemiSky: new THREE.Color('#c7daec'),
    hemiGround: new THREE.Color('#697380'),
    hemiIntensity: 1.05,
    fogDensity: 0.0013,
    cloudOpacity: 0.58,
    starIntensity: 0.0,
  },
};

function createSoftSnowSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(235,245,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export class SkyAndWeatherSystem {
  readonly skyMesh: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;

  private readonly skyUniforms: Record<string, THREE.IUniform>;
  private readonly snowPoints: THREE.Points;
  private readonly snowPositions: Float32Array;
  private readonly snowVelocities: Float32Array;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly rainOrigins: Float32Array;
  private readonly particleCount = 1200;
  private readonly boxSize = 72;

  private currentWeather: WeatherPreset = 'clear';
  private basePalette: PaletteConfig = PALETTES.clear;
  private lightningTimer = 7;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    this.fog = new THREE.FogExp2('#d6b99c', 0.00058);
    scene.fog = this.fog;

    // 1. Atmospheric Procedural Sky Dome Shader
    this.skyUniforms = {
      uZenith: { value: PALETTES.clear.zenith.clone() },
      uHorizon: { value: PALETTES.clear.horizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.6, 0.3, -0.7).normalize() },
      uSunColor: { value: PALETTES.clear.sunColor.clone() },
      uTime: { value: 0 },
      uCloudOpacity: { value: 0.36 },
      uStarIntensity: { value: 0 },
      uTunnelFactor: { value: 0 },
      uFlash: { value: 0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uTime;
        uniform float uCloudOpacity;
        uniform float uStarIntensity;
        uniform float uTunnelFactor;
        uniform float uFlash;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float hBlend = pow(1.0 - elev, 2.2);
          vec3 col = mix(uZenith, uHorizon, hBlend);

          // Mie solar glow + crisp disc
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          if (uSunDir.y > -0.08) {
            float halo = pow(sunDot, 10.0) * 0.42 + pow(sunDot, 64.0) * 0.65;
            float disc = smoothstep(0.9991, 0.99965, sunDot) * 1.4;
            col += uSunColor * (halo + disc) * smoothstep(-0.08, 0.06, uSunDir.y) * (1.0 - uCloudOpacity * 0.55);
          }

          // Layered drifting Alpine cloud deck
          if (dir.y > 0.02 && uCloudOpacity > 0.01) {
            vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.5 + vec2(uTime * 0.012, uTime * 0.005);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.42, 0.76, n) * smoothstep(0.02, 0.22, dir.y);
            vec3 cloudCol = mix(uHorizon * 1.05, vec3(0.92, 0.95, 0.98), 0.35);
            col = mix(col, cloudCol, cloudMask * uCloudOpacity);
          }

          // Starfield at night
          if (uStarIntensity > 0.01 && dir.y > 0.08) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.15) * 165.0);
            float starVal = hash21(starUv);
            if (starVal > 0.993) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + starVal * 90.0);
              col += vec3(0.85, 0.92, 1.0) * uStarIntensity * twinkle * smoothstep(0.08, 0.35, dir.y);
            }
          }

          // Storm lightning flash
          col += vec3(0.75, 0.85, 1.0) * uFlash * 0.55;

          // Dim sky inside tunnel
          col *= (1.0 - uTunnelFactor * 0.96);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(2800, 28, 18), skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // 2. Main Directional Sun/Moon Light & Hemisphere Ambient
    this.sunLight = new THREE.DirectionalLight('#ffd9a0', 2.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -85;
    this.sunLight.shadow.camera.right = 85;
    this.sunLight.shadow.camera.top = 85;
    this.sunLight.shadow.camera.bottom = -85;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#9bc2eb', '#4a473b', 0.92);
    scene.add(this.hemiLight);

    // 3. Soft Circular Snowflakes (Points with radial alpha texture)
    this.snowPositions = new Float32Array(this.particleCount * 3);
    this.snowVelocities = new Float32Array(this.particleCount * 3);
    for (let i = 0; i < this.particleCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * this.boxSize;
      this.snowPositions[i * 3 + 1] = (Math.random() - 0.5) * this.boxSize;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * this.boxSize;
      this.snowVelocities[i * 3] = (Math.random() - 0.5) * 1.6;
      this.snowVelocities[i * 3 + 1] = -1.0;
      this.snowVelocities[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowMat = new THREE.PointsMaterial({
      color: 0xf4f9ff,
      map: createSoftSnowSprite(),
      size: 0.45,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    scene.add(this.snowPoints);

    // 4. Diagonal Falling Rain Streaks (LineSegments — crisp realistic rain lines!)
    this.rainOrigins = new Float32Array(this.particleCount * 3);
    this.rainPositions = new Float32Array(this.particleCount * 6); // 2 vertices per raindrop streak
    for (let i = 0; i < this.particleCount; i++) {
      const rx = (Math.random() - 0.5) * this.boxSize;
      const ry = (Math.random() - 0.5) * this.boxSize;
      const rz = (Math.random() - 0.5) * this.boxSize;
      this.rainOrigins[i * 3] = rx;
      this.rainOrigins[i * 3 + 1] = ry;
      this.rainOrigins[i * 3 + 2] = rz;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx + 0.18;
      this.rainPositions[i * 6 + 4] = ry - 1.35;
      this.rainPositions[i * 6 + 5] = rz + 0.12;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);
  }

  applyScenario(scenario: ScenarioDef): void {
    this.currentWeather = scenario.weather;
    this.basePalette = PALETTES[scenario.weather];

    const elevRad = (scenario.sunElevationDeg * Math.PI) / 180;
    const azRad = (scenario.sunAzimuthDeg * Math.PI) / 180;
    const sunDir = new THREE.Vector3(
      Math.cos(elevRad) * Math.sin(azRad),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(azRad)
    ).normalize();

    this.skyUniforms.uZenith.value.copy(this.basePalette.zenith);
    this.skyUniforms.uHorizon.value.copy(this.basePalette.horizon);
    this.skyUniforms.uSunDir.value.copy(sunDir);
    this.skyUniforms.uSunColor.value.copy(this.basePalette.sunColor);
    this.skyUniforms.uCloudOpacity.value = this.basePalette.cloudOpacity;
    this.skyUniforms.uStarIntensity.value = this.basePalette.starIntensity;

    this.sunLight.color.copy(this.basePalette.sunColor);
    this.sunLight.intensity = this.basePalette.sunIntensity;
    this.hemiLight.color.copy(this.basePalette.hemiSky);
    this.hemiLight.groundColor.copy(this.basePalette.hemiGround);
    this.hemiLight.intensity = this.basePalette.hemiIntensity;

    this.fog.color.copy(this.basePalette.groundFog);
    this.fog.density = this.basePalette.fogDensity;

    this.rainLines.visible = scenario.weather === 'rain';
    this.snowPoints.visible = scenario.weather === 'snow';
    (this.snowPoints.material as THREE.PointsMaterial).opacity = scenario.weather === 'snow' ? 0.85 : 0;
  }

  setShadowsEnabled(enabled: boolean): void {
    this.sunLight.castShadow = enabled;
  }

  update(cameraPos: THREE.Vector3, tunnelFactor: number, dt: number, elapsedSec: number): void {
    this.skyMesh.position.copy(cameraPos);
    this.skyUniforms.uTime.value = elapsedSec;
    this.skyUniforms.uTunnelFactor.value = tunnelFactor;

    const sunDir = this.skyUniforms.uSunDir.value as THREE.Vector3;
    const effectiveDir = sunDir.y > 0.06 ? sunDir : new THREE.Vector3(0.3, 0.55, -0.5).normalize();
    this.sunLight.position.copy(cameraPos).addScaledVector(effectiveDir, 110);
    this.sunLight.target.position.copy(cameraPos);
    this.sunLight.target.updateMatrixWorld();

    if (this.currentWeather === 'rain' && tunnelFactor < 0.5) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 10 + Math.random() * 14;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.8);
    } else {
      this.lightningFlash = 0;
    }
    this.skyUniforms.uFlash.value = this.lightningFlash;

    const extFactor = 1 - tunnelFactor * 0.92;
    this.sunLight.intensity = this.basePalette.sunIntensity * extFactor + this.lightningFlash * 1.3;
    this.hemiLight.intensity =
      this.basePalette.hemiIntensity * (1 - tunnelFactor * 0.78) + this.lightningFlash * 0.35;

    this.fog.color.copy(this.basePalette.groundFog).lerp(new THREE.Color('#090b0f'), tunnelFactor * 0.96);
    this.fog.density = this.basePalette.fogDensity * (1 - tunnelFactor) + 0.0042 * tunnelFactor;

    const half = this.boxSize * 0.5;

    // Update diagonal rain streaks
    if (this.rainLines.visible) {
      (this.rainLines.material as THREE.LineBasicMaterial).opacity = 0.45 * (1 - tunnelFactor);
      this.rainLines.position.copy(cameraPos);
      const posAttr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.particleCount; i++) {
        const oi = i * 3;
        let x = this.rainOrigins[oi] + 4.5 * dt;
        let y = this.rainOrigins[oi + 1] - 34 * dt;
        let z = this.rainOrigins[oi + 2] + 2.5 * dt;
        if (y < -half) y += this.boxSize;
        if (x > half) x -= this.boxSize;
        if (z > half) z -= this.boxSize;
        this.rainOrigins[oi] = x;
        this.rainOrigins[oi + 1] = y;
        this.rainOrigins[oi + 2] = z;

        const li = i * 6;
        this.rainPositions[li] = x;
        this.rainPositions[li + 1] = y;
        this.rainPositions[li + 2] = z;
        this.rainPositions[li + 3] = x + 0.22;
        this.rainPositions[li + 4] = y - 1.45;
        this.rainPositions[li + 5] = z + 0.14;
      }
      posAttr.needsUpdate = true;
    }

    // Update soft snowflakes
    if (this.snowPoints.visible) {
      (this.snowPoints.material as THREE.PointsMaterial).opacity = 0.85 * (1 - tunnelFactor);
      this.snowPoints.position.copy(cameraPos);
      const posAttr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.particleCount; i++) {
        const ix = i * 3;
        let x = this.snowPositions[ix] + (this.snowVelocities[ix] * 1.8 + Math.sin(elapsedSec + i) * 0.6) * dt;
        let y = this.snowPositions[ix + 1] - 4.4 * dt;
        let z = this.snowPositions[ix + 2] + this.snowVelocities[ix + 2] * 1.8 * dt;
        if (y < -half) y += this.boxSize;
        if (x < -half) x += this.boxSize;
        if (x > half) x -= this.boxSize;
        if (z < -half) z += this.boxSize;
        if (z > half) z -= this.boxSize;
        this.snowPositions[ix] = x;
        this.snowPositions[ix + 1] = y;
        this.snowPositions[ix + 2] = z;
      }
      posAttr.needsUpdate = true;
    }
  }
}
