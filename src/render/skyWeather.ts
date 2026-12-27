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
  envIntensity: number;
  exposure: number;
}

const PALETTES: Record<WeatherPreset, PaletteConfig> = {
  clear: {
    zenith: new THREE.Color('#1d4f8c'),
    horizon: new THREE.Color('#f4c48c'),
    groundFog: new THREE.Color('#d7bda2'),
    sunColor: new THREE.Color('#ffe0ad'),
    sunIntensity: 2.75,
    hemiSky: new THREE.Color('#9ec4eb'),
    hemiGround: new THREE.Color('#4a463a'),
    hemiIntensity: 0.85,
    fogDensity: 0.00052,
    cloudOpacity: 0.44,
    starIntensity: 0.0,
    envIntensity: 0.92,
    exposure: 1.08,
  },
  rain: {
    zenith: new THREE.Color('#445566'),
    horizon: new THREE.Color('#95a5b3'),
    groundFog: new THREE.Color('#7c8d9c'),
    sunColor: new THREE.Color('#c8d7e6'),
    sunIntensity: 1.25,
    hemiSky: new THREE.Color('#8da2b5'),
    hemiGround: new THREE.Color('#374047'),
    hemiIntensity: 1.02,
    fogDensity: 0.00112,
    cloudOpacity: 0.88,
    starIntensity: 0.0,
    envIntensity: 0.85,
    exposure: 1.04,
  },
  night: {
    zenith: new THREE.Color('#060c1a'),
    horizon: new THREE.Color('#172742'),
    groundFog: new THREE.Color('#0f1829'),
    sunColor: new THREE.Color('#82a8dc'),
    sunIntensity: 0.48,
    hemiSky: new THREE.Color('#223a63'),
    hemiGround: new THREE.Color('#0b1018'),
    hemiIntensity: 0.34,
    fogDensity: 0.00108,
    cloudOpacity: 0.22,
    starIntensity: 1.0,
    envIntensity: 0.55,
    exposure: 1.12,
  },
  snow: {
    zenith: new THREE.Color('#537394'),
    horizon: new THREE.Color('#d2dfe9'),
    groundFog: new THREE.Color('#c4d2dc'),
    sunColor: new THREE.Color('#f2f7fc'),
    sunIntensity: 1.65,
    hemiSky: new THREE.Color('#c9dcf0'),
    hemiGround: new THREE.Color('#6a7482'),
    hemiIntensity: 0.98,
    fogDensity: 0.00122,
    cloudOpacity: 0.64,
    starIntensity: 0.0,
    envIntensity: 0.95,
    exposure: 1.04,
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

/**
 * Animated GLSL shader for glacial Alpine rivers and Seeblick Lake:
 * procedural multi-wave ripples, sky Fresnel reflection, sun specular glitter, and glacial turquoise depth.
 */
export function createAlpineWaterMaterial(weather: WeatherPreset): THREE.ShaderMaterial {
  const pal = PALETTES[weather];
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: {
        value: new THREE.Color(
          weather === 'night' ? '#091926' : weather === 'rain' ? '#1a4252' : '#0f566b'
        ),
      },
      uShallowColor: {
        value: new THREE.Color(
          weather === 'night' ? '#132d42' : weather === 'rain' ? '#2c5f70' : '#258796'
        ),
      },
      uSkyColor: { value: pal.horizon.clone().lerp(pal.zenith, 0.35) },
      uSunColor: { value: pal.sunColor.clone() },
      uSunDir: { value: new THREE.Vector3(0.5, 0.3, -0.7).normalize() },
      uFogColor: { value: pal.groundFog.clone() },
      uFogDensity: { value: pal.fogDensity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz;
        // Multi-directional glacial ripple analytical normal
        float w1 = sin(p.x * 0.22 + uTime * 1.4 + p.y * 0.14);
        float w2 = cos(p.x * 0.15 - p.y * 0.28 + uTime * 1.1);
        float w3 = sin(p.x * 0.55 + p.y * 0.42 - uTime * 2.1) * 0.5;
        float w4 = cos(p.x * 0.85 - p.y * 0.71 + uTime * 2.6) * 0.3;
        vec3 n = normalize(vec3((w1 + w3) * 0.065, 1.0, (w2 + w4) * 0.065));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.4);

        vec3 baseCol = mix(uDeepColor, uShallowColor, 0.45 + 0.25 * (w1 * 0.5 + 0.5));
        vec3 col = mix(baseCol, uSkyColor * 1.08, clamp(fresnel * 0.85 + 0.12, 0.0, 0.92));

        // Crisp sun sparkle across ripples
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 140.0);
        col += uSunColor * spec * 1.25 * smoothstep(-0.05, 0.15, uSunDir.y);

        // Match scene exponential squared fog seamlessly
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.95);
      }
    `,
  });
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

  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private iblSkyScene: THREE.Scene;
  private iblSkyMesh: THREE.Mesh;

  private readonly scene: THREE.Scene;
  private currentWeather: WeatherPreset = 'clear';
  private basePalette: PaletteConfig = PALETTES.clear;
  private lightningTimer = 7;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.fog = new THREE.FogExp2('#d7bda2', 0.00052);
    scene.fog = this.fog;

    // 1. Atmospheric Procedural Sky Dome Shader with sunlit cloud silver-lining & horizon scatter
    this.skyUniforms = {
      uZenith: { value: PALETTES.clear.zenith.clone() },
      uHorizon: { value: PALETTES.clear.horizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.6, 0.3, -0.7).normalize() },
      uSunColor: { value: PALETTES.clear.sunColor.clone() },
      uTime: { value: 0 },
      uCloudOpacity: { value: 0.44 },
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
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float hBlend = pow(1.0 - elev, 2.35);
          vec3 col = mix(uZenith, uHorizon, hBlend);

          // Subtle darker ground reflection below horizon (for PBR IBL environment reflections!)
          if (dir.y < 0.0) {
            col = mix(uHorizon * 0.65, uZenith * 0.25, clamp(-dir.y * 2.5, 0.0, 1.0));
          }

          // Mie solar glow + crisp disc + atmospheric warm scatter band
          vec3 sunDirN = normalize(uSunDir);
          float sunDot = max(dot(dir, sunDirN), 0.0);
          if (sunDirN.y > -0.08) {
            float sunVis = smoothstep(-0.08, 0.08, sunDirN.y);
            float halo = pow(sunDot, 6.0) * 0.34 + pow(sunDot, 42.0) * 0.58;
            float disc = smoothstep(0.9991, 0.99965, sunDot) * 1.8;
            col += uSunColor * (halo + disc) * sunVis * (1.0 - uCloudOpacity * 0.45);
          }

          // Multi-layered volumetric-feel Alpine clouds with sunlit rim highlights
          if (dir.y > 0.015 && uCloudOpacity > 0.01) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.35 + vec2(uTime * 0.009, uTime * 0.004);
            float n = fbm(cloudUv);
            float nDetail = fbm(cloudUv * 2.4 - vec2(uTime * 0.005, 0.0));
            float density = smoothstep(0.42, 0.78, n * 0.78 + nDetail * 0.22);
            float cloudMask = density * smoothstep(0.015, 0.2, dir.y);
            // Darker shaded cloud base + bright sunlit rim toward sun
            vec3 shadowCloud = mix(uZenith * 0.58, uHorizon * 0.72, 0.5);
            vec3 litCloud = mix(uHorizon * 1.12, uSunColor * 1.15, pow(sunDot, 3.0) * 0.65);
            vec3 cloudCol = mix(shadowCloud, litCloud, smoothstep(0.35, 0.82, nDetail + pow(sunDot, 4.0) * 0.45));
            col = mix(col, cloudCol, cloudMask * uCloudOpacity);
          }

          // Starfield at night
          if (uStarIntensity > 0.01 && dir.y > 0.08) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.15) * 185.0);
            float starVal = hash21(starUv);
            if (starVal > 0.992) {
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

    const skyGeo = new THREE.SphereGeometry(2800, 32, 20);
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Dedicated mini-scene for fast PMREM IBL environment cubemap baking
    this.iblSkyScene = new THREE.Scene();
    this.iblSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), skyMat);
    this.iblSkyScene.add(this.iblSkyMesh);

    // 2. Main Directional Sun/Moon Light & Hemisphere Ambient
    this.sunLight = new THREE.DirectionalLight('#ffe0ad', 2.75);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -95;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#9ec4eb', '#4a463a', 0.85);
    scene.add(this.hemiLight);

    // 3. Soft Circular Snowflakes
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
      size: 0.46,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    scene.add(this.snowPoints);

    // 4. Diagonal Falling Rain Streaks (LineSegments)
    this.rainOrigins = new Float32Array(this.particleCount * 3);
    this.rainPositions = new Float32Array(this.particleCount * 6);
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
      opacity: 0.45,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    scene.add(this.rainLines);
  }

  /**
   * Bake PBR Image-Based Lighting (IBL) reflection cubemap from our live procedural sky
   * so steel rails, painted locomotive bodywork, glass windows, and brushed cab metal gleam realistically!
   */
  bakeEnvironmentMap(renderer: THREE.WebGLRenderer): void {
    if (!this.pmremGenerator) {
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
      this.pmremGenerator.compileEquirectangularShader();
    }
    const prevTunnel = this.skyUniforms.uTunnelFactor.value;
    this.skyUniforms.uTunnelFactor.value = 0;
    const nextEnv = this.pmremGenerator.fromScene(this.iblSkyScene, 0.04);
    this.skyUniforms.uTunnelFactor.value = prevTunnel;

    this.envRenderTarget?.dispose();
    this.envRenderTarget = nextEnv;
    this.scene.environment = nextEnv.texture;
    this.scene.environmentIntensity = this.basePalette.envIntensity;
  }

  getSunDirection(): THREE.Vector3 {
    return this.skyUniforms.uSunDir.value as THREE.Vector3;
  }

  getExposure(): number {
    return this.basePalette.exposure;
  }

  applyScenario(scenario: ScenarioDef, renderer?: THREE.WebGLRenderer): void {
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

    if (renderer) {
      renderer.toneMappingExposure = this.basePalette.exposure;
      this.bakeEnvironmentMap(renderer);
    }
  }

  setShadowsEnabled(enabled: boolean, highRes = true): void {
    this.sunLight.castShadow = enabled;
    const targetSize = highRes ? 1024 : 512;
    if (this.sunLight.shadow.mapSize.width !== targetSize) {
      this.sunLight.shadow.mapSize.set(targetSize, targetSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  update(cameraPos: THREE.Vector3, tunnelFactor: number, dt: number, elapsedSec: number): void {
    this.skyMesh.position.copy(cameraPos);
    this.skyUniforms.uTime.value = elapsedSec;
    this.skyUniforms.uTunnelFactor.value = tunnelFactor;

    const sunDir = this.skyUniforms.uSunDir.value as THREE.Vector3;
    const effectiveDir = sunDir.y > 0.06 ? sunDir : new THREE.Vector3(0.3, 0.55, -0.5).normalize();
    this.sunLight.position.copy(cameraPos).addScaledVector(effectiveDir, 115);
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
    this.scene.environmentIntensity = this.basePalette.envIntensity * (1 - tunnelFactor * 0.85);

    this.fog.color.copy(this.basePalette.groundFog).lerp(new THREE.Color('#090b0f'), tunnelFactor * 0.96);
    this.fog.density = this.basePalette.fogDensity * (1 - tunnelFactor) + 0.0042 * tunnelFactor;

    const half = this.boxSize * 0.5;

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

  dispose(): void {
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
  }
}
