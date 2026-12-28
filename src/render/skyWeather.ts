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
    zenith: new THREE.Color('#133f7a'),
    horizon: new THREE.Color('#b8cfe3'),
    groundFog: new THREE.Color('#b6c8d8'),
    sunColor: new THREE.Color('#ffebc4'),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color('#8ec0f2'),
    hemiGround: new THREE.Color('#3f4038'),
    hemiIntensity: 0.92,
    fogDensity: 0.00038,
    cloudOpacity: 0.56,
    starIntensity: 0.0,
    envIntensity: 1.05,
    exposure: 1.04,
  },
  rain: {
    zenith: new THREE.Color('#384859'),
    horizon: new THREE.Color('#8a9aa8'),
    groundFog: new THREE.Color('#778796'),
    sunColor: new THREE.Color('#c2d3e3'),
    sunIntensity: 1.15,
    hemiSky: new THREE.Color('#8399ad'),
    hemiGround: new THREE.Color('#303840'),
    hemiIntensity: 1.08,
    fogDensity: 0.00095,
    cloudOpacity: 0.92,
    starIntensity: 0.0,
    envIntensity: 0.9,
    exposure: 1.02,
  },
  night: {
    zenith: new THREE.Color('#050a17'),
    horizon: new THREE.Color('#13223b'),
    groundFog: new THREE.Color('#0c1526'),
    sunColor: new THREE.Color('#7da5db'),
    sunIntensity: 0.52,
    hemiSky: new THREE.Color('#203861'),
    hemiGround: new THREE.Color('#090e16'),
    hemiIntensity: 0.36,
    fogDensity: 0.00088,
    cloudOpacity: 0.25,
    starIntensity: 1.0,
    envIntensity: 0.58,
    exposure: 1.12,
  },
  snow: {
    zenith: new THREE.Color('#4d6e91'),
    horizon: new THREE.Color('#ccdbe8'),
    groundFog: new THREE.Color('#c1cfd9'),
    sunColor: new THREE.Color('#f4f9ff'),
    sunIntensity: 1.85,
    hemiSky: new THREE.Color('#c7ddf2'),
    hemiGround: new THREE.Color('#64707d'),
    hemiIntensity: 1.02,
    fogDensity: 0.00102,
    cloudOpacity: 0.68,
    starIntensity: 0.0,
    envIntensity: 1.0,
    exposure: 1.02,
  },
};

function createSoftParticleSprite(innerColor: string, midColor: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.55, midColor);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Photorealistic 5-octave animated GLSL shader for Alpine glacial rivers, Seeblick Lake & Pacific Sagami Bay:
 * multi-directional capillary ripples, physically-based Schlick Fresnel (F0 = 0.02),
 * anisotropic sun glitter ribbon, glacial/Pacific subsurface scatter, and aerial haze matching.
 */
export function createAlpineWaterMaterial(weather: WeatherPreset): THREE.ShaderMaterial {
  const pal = PALETTES[weather];
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: {
        value: new THREE.Color(
          weather === 'night' ? '#071422' : weather === 'rain' ? '#173847' : '#0b455c'
        ),
      },
      uShallowColor: {
        value: new THREE.Color(
          weather === 'night' ? '#12293e' : weather === 'rain' ? '#275363' : '#1d7a8c'
        ),
      },
      uSkyColor: { value: pal.horizon.clone().lerp(pal.zenith, 0.42) },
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

      float waveHeight(vec2 p, float t) {
        float h = 0.0;
        h += sin(p.x * 0.16 + p.y * 0.11 + t * 1.15) * 0.42;
        h += cos(p.x * 0.12 - p.y * 0.24 + t * 0.92) * 0.34;
        h += sin(p.x * 0.44 + p.y * 0.38 - t * 1.85) * 0.18;
        h += cos(p.x * 0.92 - p.y * 0.74 + t * 2.45) * 0.10;
        h += sin(p.x * 1.95 + p.y * 1.62 + t * 3.30) * 0.05;
        return h;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(cameraPosition - vWorldPos);
        // Distance-attenuated finite difference normal to prevent far-field shimmering aliasing
        float eps = 0.18 + dist * 0.0012;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);
        float rippleFade = 1.0 / (1.0 + dist * 0.0015);
        vec3 n = normalize(vec3((hC - hX) * 0.26 * rippleFade, 1.0, (hC - hZ) * 0.26 * rippleFade));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndv = max(dot(viewDir, n), 0.0);
        // True Schlick Fresnel for water (IOR 1.333 -> F0 = 0.02)
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 4.6);

        // Subsurface turquoise/emerald scatter when sun passes through wave crests
        vec3 sunN = normalize(uSunDir);
        float sss = pow(max(dot(viewDir, -sunN + n * 0.45), 0.0), 4.0) * smoothstep(-0.02, 0.25, sunN.y);
        vec3 waterBody = mix(uDeepColor, uShallowColor, clamp(0.4 + hC * 0.35 + sss * 0.45, 0.0, 1.0));
        waterBody += vec3(0.08, 0.34, 0.36) * sss * 0.45;

        // Sky reflection with horizon brightness boost at grazing angles
        vec3 reflDir = reflect(-viewDir, n);
        vec3 skyRefl = mix(uSkyColor * 0.95, uFogColor * 1.18, pow(1.0 - max(reflDir.y, 0.0), 2.2));
        vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.92 + 0.08, 0.0, 0.96));

        // Dual-lobe crisp + broad solar glitter ribbon across water ripples
        vec3 halfVec = normalize(sunN + viewDir);
        float specTight = pow(max(dot(n, halfVec), 0.0), 260.0) * 2.2;
        float specBroad = pow(max(dot(n, halfVec), 0.0), 34.0) * 0.28;
        col += uSunColor * (specTight + specBroad) * smoothstep(-0.04, 0.16, sunN.y);

        // Subtle crest foam hints on choppy peaks
        float foam = smoothstep(0.68, 0.98, hC) * 0.16 * rippleFade;
        col = mix(col, vec3(0.92, 0.96, 0.99), foam);

        // Seamless atmospheric fog
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.96);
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
  private readonly snowSprite: THREE.CanvasTexture;
  private readonly sakuraSprite: THREE.CanvasTexture;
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
  private isSakuraDrift = false;
  private basePalette: PaletteConfig = PALETTES.clear;
  private lightningTimer = 7;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.fog = new THREE.FogExp2('#b6c8d8', 0.00038);
    scene.fog = this.fog;

    // 1. Physically-Based Atmospheric Rayleigh + Mie Sky Dome with Dual-Layer Volumetric Clouds
    this.skyUniforms = {
      uZenith: { value: PALETTES.clear.zenith.clone() },
      uHorizon: { value: PALETTES.clear.horizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.6, 0.3, -0.7).normalize() },
      uSunColor: { value: PALETTES.clear.sunColor.clone() },
      uTime: { value: 0 },
      uCloudOpacity: { value: 0.56 },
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
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.04 + vec2(17.1, 31.7);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sunDirN = normalize(uSunDir);
          float elev = clamp(dir.y, 0.0, 1.0);
          float sunDot = max(dot(dir, sunDirN), 0.0);
          float sunVis = smoothstep(-0.08, 0.10, sunDirN.y);

          // Rayleigh vertical atmospheric gradient (deep sapphire zenith -> crisp aerial horizon)
          vec3 midSky = mix(uZenith, uHorizon, 0.42);
          vec3 col = mix(uZenith, midSky, pow(1.0 - elev, 1.35));
          col = mix(col, uHorizon, pow(1.0 - elev, 4.2));

          // Golden-hour Mie forward scatter band concentrated around the solar azimuth!
          float horizonBand = pow(1.0 - elev, 3.6);
          float solarWarmth = pow(sunDot, 2.6) * horizonBand * sunVis * (1.0 - uCloudOpacity * 0.42);
          col += uSunColor * vec3(1.05, 0.72, 0.42) * solarWarmth * 0.62;

          // Subtle darker ground reflection below horizon for realistic PBR IBL reflections
          if (dir.y < 0.0) {
            col = mix(uHorizon * 0.68, uZenith * 0.24, clamp(-dir.y * 2.8, 0.0, 1.0));
          }

          // Crisp solar corona, Mie aureole & intense HDR solar disc (triggers subtle UnrealBloom!)
          if (sunDirN.y > -0.08) {
            float halo = pow(sunDot, 7.0) * 0.26 + pow(sunDot, 48.0) * 0.52 + pow(sunDot, 320.0) * 1.1;
            float disc = smoothstep(0.99925, 0.99972, sunDot) * 3.2;
            col += uSunColor * (halo + disc) * sunVis * (1.0 - uCloudOpacity * 0.52);
          }

          // High-altitude feathery cirrus cloud wisps + directional self-shadowed volumetric cumulus!
          if (dir.y > 0.012 && uCloudOpacity > 0.01) {
            // Layer 1: High-altitude silky cirrus streaks
            vec2 cirrusUv = dir.xz / (dir.y + 0.14) * vec2(0.85, 2.15) + vec2(uTime * 0.004, uTime * 0.0015);
            float cirrus = smoothstep(0.54, 0.84, fbm(cirrusUv)) * smoothstep(0.02, 0.24, dir.y);
            vec3 cirrusCol = mix(uHorizon * 1.08, uSunColor * 1.25, pow(sunDot, 3.0) * 0.65);
            col = mix(col, cirrusCol, cirrus * uCloudOpacity * 0.35);

            // Layer 2: Sculpted cumulus with directional Beer-Lambert sunlight self-shadowing!
            vec2 cloudUv = dir.xz / (dir.y + 0.21) * 1.28 + vec2(uTime * 0.007, uTime * 0.003);
            float baseDensity = fbm(cloudUv);
            float detail = fbm(cloudUv * 2.5 - vec2(uTime * 0.004, 0.0));
            float density = smoothstep(0.43, 0.77, baseDensity * 0.78 + detail * 0.22);
            // Offset sample toward the sun to approximate real volumetric cloud self-shadowing!
            vec2 sunStep = normalize(sunDirN.xz + vec2(0.0001)) * 0.14;
            float sunOcc = fbm(cloudUv + sunStep);
            float directLight = clamp((baseDensity - sunOcc) * 2.2 + 0.52, 0.0, 1.0);
            float silverLining = pow(sunDot, 7.0) * (1.0 - density * 0.65) * 0.85 * sunVis;

            vec3 cloudShadow = mix(uZenith * 0.52, uHorizon * 0.68, 0.45);
            vec3 cloudLit = mix(uHorizon * 1.15, uSunColor * 1.32, 0.45 + pow(sunDot, 2.5) * 0.55);
            vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.2, 0.85, directLight));
            cloudCol += uSunColor * silverLining;

            float cloudMask = density * smoothstep(0.012, 0.18, dir.y);
            col = mix(col, cloudCol, cloudMask * uCloudOpacity);
          }

          // Crisp starfield & subtle Milky Way glow at night
          if (uStarIntensity > 0.01 && dir.y > 0.06) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.15) * 210.0);
            float starVal = hash21(starUv);
            if (starVal > 0.992) {
              float twinkle = 0.62 + 0.38 * sin(uTime * 3.0 + starVal * 90.0);
              vec3 starTint = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.92, 0.80), fract(starVal * 47.0));
              col += starTint * uStarIntensity * twinkle * 1.35 * smoothstep(0.06, 0.32, dir.y);
            }
          }

          // Storm lightning flash
          col += vec3(0.75, 0.86, 1.0) * uFlash * 0.65;

          // Dim sky inside tunnel
          col *= (1.0 - uTunnelFactor * 0.96);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const skyGeo = new THREE.SphereGeometry(4200, 36, 22);
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Dedicated mini-scene for fast PMREM IBL environment cubemap baking
    this.iblSkyScene = new THREE.Scene();
    this.iblSkyMesh = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), skyMat);
    this.iblSkyScene.add(this.iblSkyMesh);

    // 2. Main Directional Sun/Moon Light & Hemisphere Ambient (tight crisp 2048px shadow frustum!)
    this.sunLight = new THREE.DirectionalLight('#ffebc4', 3.1);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.camera.left = -78;
    this.sunLight.shadow.camera.right = 78;
    this.sunLight.shadow.camera.top = 78;
    this.sunLight.shadow.camera.bottom = -78;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.035;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight('#8ec0f2', '#3f4038', 0.92);
    scene.add(this.hemiLight);

    // 3. Soft Circular Snowflakes & Spring Drifting Sakura Petals
    this.snowSprite = createSoftParticleSprite('rgba(255,255,255,1)', 'rgba(235,245,255,0.75)');
    this.sakuraSprite = createSoftParticleSprite('rgba(255,232,242,1)', 'rgba(247,172,202,0.85)');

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
      map: this.snowSprite,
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
    this.isSakuraDrift = scenario.region === 'japan' && scenario.weather === 'clear';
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

    const pMat = this.snowPoints.material as THREE.PointsMaterial;
    if (scenario.weather === 'snow') {
      this.snowPoints.visible = true;
      pMat.map = this.snowSprite;
      pMat.color.set('#f4f9ff');
      pMat.size = 0.46;
      pMat.blending = THREE.AdditiveBlending;
      pMat.opacity = 0.85;
      pMat.needsUpdate = true;
    } else if (this.isSakuraDrift) {
      // Gentle drifting spring pink Sakura petals in Japan clear sunrise!
      this.snowPoints.visible = true;
      pMat.map = this.sakuraSprite;
      pMat.color.set('#ffd4e6');
      pMat.size = 0.34;
      pMat.blending = THREE.NormalBlending;
      pMat.opacity = 0.68;
      pMat.needsUpdate = true;
    } else {
      this.snowPoints.visible = false;
      pMat.opacity = 0;
    }

    if (renderer) {
      renderer.toneMappingExposure = this.basePalette.exposure;
      this.bakeEnvironmentMap(renderer);
    }
  }

  setShadowsEnabled(enabled: boolean, highRes = true): void {
    this.sunLight.castShadow = enabled;
    const targetSize = highRes ? 2048 : 1024;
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
      const baseOp = this.isSakuraDrift ? 0.68 : 0.85;
      (this.snowPoints.material as THREE.PointsMaterial).opacity = baseOp * (1 - tunnelFactor);
      this.snowPoints.position.copy(cameraPos);
      const posAttr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const fallSpeed = this.isSakuraDrift ? 1.85 : 4.4;
      const windX = this.isSakuraDrift ? 2.6 : 1.8;
      for (let i = 0; i < this.particleCount; i++) {
        const ix = i * 3;
        let x = this.snowPositions[ix] + (this.snowVelocities[ix] * windX + Math.sin(elapsedSec * 1.4 + i) * 0.9) * dt;
        let y = this.snowPositions[ix + 1] - fallSpeed * dt;
        let z = this.snowPositions[ix + 2] + (this.snowVelocities[ix + 2] * windX + Math.cos(elapsedSec * 1.2 + i) * 0.6) * dt;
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
    this.snowSprite.dispose();
    this.sakuraSprite.dispose();
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
  }
}
