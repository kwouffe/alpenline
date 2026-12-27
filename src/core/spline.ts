import type { TrackSample } from '../types.ts';

export interface HorizontalSegment {
  /** Arc length in meters */
  length: number;
  /** Curve radius in meters (null or 0 for straight; positive = right turn, negative = left turn) */
  radius: number | null;
  /** Transition spiral length at entry and exit (meters) */
  spiralLength?: number;
}

export interface VerticalControlPoint {
  /** Distance s in meters */
  s: number;
  /** Elevation ASL in meters */
  elevationASL: number;
  /** Parabolic vertical curve half-length smoothing around this PVI (meters) */
  curveHalfLen?: number;
}

export interface NearestTrackResult {
  s: number;
  distSq: number;
  dist: number;
  /** Signed lateral offset from track centerline (+ = right, - = left) */
  lateral: number;
  sample: TrackSample;
}

const MAX_CANT_RAD = (5.8 * Math.PI) / 180; // ~150mm superelevation on 1435mm standard gauge
const CANT_CURVATURE_GAIN = 36.0; // radians * meter: R=360m -> ~5.7 deg cant

/**
 * Civil-engineering-grade 3D railway alignment spline.
 * Separates horizontal alignment (tangents + clothoid spirals + circular curves)
 * from vertical profile (constant grades + parabolic vertical curves), parameterized
 * by exact arc length `s` in meters with O(1) sampling and spatial hash nearest queries.
 */
export class TrackSpline {
  readonly totalLength: number;
  readonly baseElevationASL: number;
  private readonly step = 1.0; // 1 meter sample spacing
  private readonly count: number;

  private readonly posX: Float64Array;
  private readonly posY: Float64Array;
  private readonly posZ: Float64Array;
  private readonly tanX: Float32Array;
  private readonly tanY: Float32Array;
  private readonly tanZ: Float32Array;
  private readonly rightX: Float32Array;
  private readonly rightY: Float32Array;
  private readonly rightZ: Float32Array;
  private readonly upX: Float32Array;
  private readonly upY: Float32Array;
  private readonly upZ: Float32Array;
  private readonly headings: Float32Array;
  private readonly grades: Float32Array;
  private readonly curvatures: Float32Array;
  private readonly cants: Float32Array;

  // Spatial hash grid for fast terrain queries (cell size 48m)
  private readonly cellSize = 48;
  private readonly spatialGrid = new Map<string, number[]>();

  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;

  constructor(
    horizontalSegments: HorizontalSegment[],
    verticalPoints: VerticalControlPoint[],
    baseElevationASL: number
  ) {
    this.baseElevationASL = baseElevationASL;
    this.totalLength = horizontalSegments.reduce((acc, seg) => acc + seg.length, 0);
    this.count = Math.floor(this.totalLength / this.step) + 1;

    this.posX = new Float64Array(this.count);
    this.posY = new Float64Array(this.count);
    this.posZ = new Float64Array(this.count);
    this.tanX = new Float32Array(this.count);
    this.tanY = new Float32Array(this.count);
    this.tanZ = new Float32Array(this.count);
    this.rightX = new Float32Array(this.count);
    this.rightY = new Float32Array(this.count);
    this.rightZ = new Float32Array(this.count);
    this.upX = new Float32Array(this.count);
    this.upY = new Float32Array(this.count);
    this.upZ = new Float32Array(this.count);
    this.headings = new Float32Array(this.count);
    this.grades = new Float32Array(this.count);
    this.curvatures = new Float32Array(this.count);
    this.cants = new Float32Array(this.count);

    // Precompute segment boundaries for O(log M) curvature evaluation
    const segStarts: number[] = [];
    let accum = 0;
    for (const seg of horizontalSegments) {
      segStarts.push(accum);
      accum += seg.length;
    }

    const evalCurvature = (s: number): number => {
      // Find segment containing s
      let lo = 0;
      let hi = horizontalSegments.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segStarts[mid] <= s) lo = mid;
        else hi = mid - 1;
      }
      const seg = horizontalSegments[lo];
      if (!seg.radius || Math.abs(seg.radius) < 1) return 0;

      const localS = s - segStarts[lo];
      const maxK = 1 / seg.radius;
      const L = seg.length;
      const spiral = Math.min(seg.spiralLength ?? 75, L * 0.38);
      if (spiral <= 0.1) return maxK;

      if (localS < spiral) {
        // Smooth clothoid-like ramp (quintic C2 smoothstep for jerk-free cant & steering)
        const u = Math.max(0, Math.min(1, localS / spiral));
        return maxK * (u * u * u * (u * (u * 6 - 15) + 10));
      }
      if (localS > L - spiral) {
        const u = Math.max(0, Math.min(1, (L - localS) / spiral));
        return maxK * (u * u * u * (u * (u * 6 - 15) + 10));
      }
      return maxK;
    };

    // Precompute smoothed vertical profile using piecewise linear + parabolic vertical curves
    const evalElevationAndGrade = (s: number): { elevASL: number; grade: number } => {
      const pts = verticalPoints;
      if (s <= pts[0].s) return { elevASL: pts[0].elevationASL, grade: 0 };
      const last = pts[pts.length - 1];
      if (s >= last.s) return { elevASL: last.elevationASL, grade: 0 };

      // Evaluate piecewise linear base first, then apply local parabolic blends around interior PVIs
      let segIdx = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        if (s >= pts[i].s && s <= pts[i + 1].s) {
          segIdx = i;
          break;
        }
      }

      const p0 = pts[segIdx];
      const p1 = pts[segIdx + 1];
      const baseGrade = (p1.elevationASL - p0.elevationASL) / (p1.s - p0.s);
      let elev = p0.elevationASL + baseGrade * (s - p0.s);
      let grade = baseGrade;

      // Apply exact parabolic vertical curves at each interior PVI within its half-length
      for (let i = 1; i < pts.length - 1; i++) {
        const pvi = pts[i];
        const prev = pts[i - 1];
        const next = pts[i + 1];
        const maxHalf = Math.min((pvi.s - prev.s) * 0.45, (next.s - pvi.s) * 0.45);
        const half = Math.min(pvi.curveHalfLen ?? 120, maxHalf);
        if (half <= 1) continue;

        const d = s - pvi.s;
        if (Math.abs(d) < half) {
          const g1 = (pvi.elevationASL - prev.elevationASL) / (pvi.s - prev.s);
          const g2 = (next.elevationASL - pvi.elevationASL) / (next.s - pvi.s);
          const deltaG = g2 - g1;
          // At start of vertical curve (s0 = pvi.s - half), y = y(s0) + g1*u + (deltaG / (4*half))*u^2
          const u = d + half; // 0 .. 2*half
          const yStart = pvi.elevationASL - g1 * half;
          elev = yStart + g1 * u + (deltaG / (4 * half)) * u * u;
          grade = g1 + (deltaG / (2 * half)) * u;
          break;
        }
      }

      return { elevASL: elev, grade };
    };

    // Integrate horizontal alignment with sub-stepping RK2/midpoint for millimeter accuracy
    let x = 0;
    let z = 0;
    let h = 0; // heading: 0 -> -Z
    let minX = 0;
    let maxX = 0;
    let minZ = 0;
    let maxZ = 0;

    const subSteps = 4;
    const subDs = this.step / subSteps;

    for (let i = 0; i < this.count; i++) {
      const s = i * this.step;
      const k = evalCurvature(s);
      const { elevASL, grade } = evalElevationAndGrade(s);
      const y = elevASL - this.baseElevationASL;

      // Tangent vector in 3D: horizontal direction tilted by grade
      const horizLen = 1 / Math.sqrt(1 + grade * grade);
      const sinH = Math.sin(h);
      const cosH = Math.cos(h);
      const tx = sinH * horizLen;
      const ty = grade * horizLen;
      const tz = -cosH * horizLen;

      // Horizontal right vector (perpendicular to forward in XZ plane)
      const hrx = cosH;
      const hrz = sinH;

      // Unbanked up vector perpendicular to tangent and hRight: up0 = hRight x tangent (Wait: tangent x hRight? Let's check!)
      // At h=0, tangent = (0, ty, -horizLen), hRight = (1, 0, 0).
      // hRight x tangent = (1,0,0) x (0, ty, -horizLen) = (0, horizLen, ty) -> +Y! Exact!
      const u0x = -sinH * ty;
      const u0y = horizLen;
      const u0z = cosH * ty;

      // Superelevation cant: banks inward into curve (+k turns right -> right rail lower, up leans +right)
      const rawCant = k * CANT_CURVATURE_GAIN;
      const cant = Math.max(-MAX_CANT_RAD, Math.min(MAX_CANT_RAD, rawCant));
      const cosC = Math.cos(cant);
      const sinC = Math.sin(cant);

      // Rotate (hRight, u0) by cant around tangent
      const rx = hrx * cosC - u0x * sinC;
      const ry = -u0y * sinC;
      const rz = hrz * cosC - u0z * sinC;

      const ux = u0x * cosC + hrx * sinC;
      const uy = u0y * cosC;
      const uz = u0z * cosC + hrz * sinC;

      this.posX[i] = x;
      this.posY[i] = y;
      this.posZ[i] = z;
      this.tanX[i] = tx;
      this.tanY[i] = ty;
      this.tanZ[i] = tz;
      this.rightX[i] = rx;
      this.rightY[i] = ry;
      this.rightZ[i] = rz;
      this.upX[i] = ux;
      this.upY[i] = uy;
      this.upZ[i] = uz;
      this.headings[i] = h;
      this.grades[i] = grade;
      this.curvatures[i] = k;
      this.cants[i] = cant;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;

      // Register every 6m in spatial hash grid for fast terrain lookup
      if (i % 6 === 0) {
        const cx = Math.floor(x / this.cellSize);
        const cz = Math.floor(z / this.cellSize);
        const key = `${cx},${cz}`;
        let bucket = this.spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          this.spatialGrid.set(key, bucket);
        }
        bucket.push(i);
      }

      // Advance x, z, h to next sample using RK2 midpoint integration
      if (i < this.count - 1) {
        for (let sub = 0; sub < subSteps; sub++) {
          const sNow = s + sub * subDs;
          const kMid = evalCurvature(sNow + subDs * 0.5);
          const hMid = h + kMid * subDs * 0.5;
          x += Math.sin(hMid) * subDs;
          z -= Math.cos(hMid) * subDs;
          h += kMid * subDs;
        }
      }
    }

    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  /**
   * Sample full TrackSample at arbitrary arc-length distance `s` (clamped to [0, totalLength]).
   */
  sampleAt(s: number): TrackSample {
    const clamped = Math.max(0, Math.min(this.totalLength, s));
    const fIdx = clamped / this.step;
    const i0 = Math.min(this.count - 2, Math.floor(fIdx));
    const i1 = i0 + 1;
    const t = fIdx - i0;
    const inv = 1 - t;

    const x = this.posX[i0] * inv + this.posX[i1] * t;
    const y = this.posY[i0] * inv + this.posY[i1] * t;
    const z = this.posZ[i0] * inv + this.posZ[i1] * t;

    let tx = this.tanX[i0] * inv + this.tanX[i1] * t;
    let ty = this.tanY[i0] * inv + this.tanY[i1] * t;
    let tz = this.tanZ[i0] * inv + this.tanZ[i1] * t;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    let rx = this.rightX[i0] * inv + this.rightX[i1] * t;
    let ry = this.rightY[i0] * inv + this.rightY[i1] * t;
    let rz = this.rightZ[i0] * inv + this.rightZ[i1] * t;
    const rLen = Math.hypot(rx, ry, rz) || 1;
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;

    let ux = this.upX[i0] * inv + this.upX[i1] * t;
    let uy = this.upY[i0] * inv + this.upY[i1] * t;
    let uz = this.upZ[i0] * inv + this.upZ[i1] * t;
    const uLen = Math.hypot(ux, uy, uz) || 1;
    ux /= uLen;
    uy /= uLen;
    uz /= uLen;

    const heading = this.headings[i0] * inv + this.headings[i1] * t;
    const grade = this.grades[i0] * inv + this.grades[i1] * t;
    const curvature = this.curvatures[i0] * inv + this.curvatures[i1] * t;
    const cant = this.cants[i0] * inv + this.cants[i1] * t;

    return {
      s: clamped,
      x,
      y,
      z,
      tx,
      ty,
      tz,
      rx,
      ry,
      rz,
      ux,
      uy,
      uz,
      heading,
      grade,
      curvature,
      cant,
      elevationASL: y + this.baseElevationASL,
    };
  }

  /**
   * Sample a point laterally offset from track centerline (e.g., adjacent double track at +4.2m,
   * platforms, masts, or signals).
   */
  sampleOffset(s: number, lateralM: number, verticalM = 0): { x: number; y: number; z: number; sample: TrackSample } {
    const sample = this.sampleAt(s);
    return {
      x: sample.x + sample.rx * lateralM + sample.ux * verticalM,
      y: sample.y + sample.ry * lateralM + sample.uy * verticalM,
      z: sample.z + sample.rz * lateralM + sample.uz * verticalM,
      sample,
    };
  }

  /**
   * Fast spatial-hash nearest point query for terrain carving and scenery placement.
   * Searches up to `searchRadiusCells` cells around (wx, wz).
   */
  nearestTrack(wx: number, wz: number, searchRadiusCells = 3): NearestTrackResult | null {
    const cx = Math.floor(wx / this.cellSize);
    const cz = Math.floor(wz / this.cellSize);
    let bestIdx = -1;
    let bestDistSq = Infinity;

    for (let dx = -searchRadiusCells; dx <= searchRadiusCells; dx++) {
      for (let dz = -searchRadiusCells; dz <= searchRadiusCells; dz++) {
        const bucket = this.spatialGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const idx = bucket[b];
          const px = this.posX[idx];
          const pz = this.posZ[idx];
          const dSq = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = idx;
          }
        }
      }
    }

    if (bestIdx < 0) return null;

    // Local fine refinement around bestIdx (±8m)
    const lo = Math.max(0, bestIdx - 8);
    const hi = Math.min(this.count - 1, bestIdx + 8);
    for (let i = lo; i <= hi; i++) {
      const px = this.posX[i];
      const pz = this.posZ[i];
      const dSq = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }

    // Sub-meter projection onto tangent at bestIdx
    const bx = this.posX[bestIdx];
    const bz = this.posZ[bestIdx];
    const btx = this.tanX[bestIdx];
    const btz = this.tanZ[bestIdx];
    const proj = (wx - bx) * btx + (wz - bz) * btz;
    const refinedS = Math.max(0, Math.min(this.totalLength, bestIdx * this.step + proj));
    const sample = this.sampleAt(refinedS);

    const dx = wx - sample.x;
    const dz = wz - sample.z;
    const distSq = dx * dx + dz * dz;
    // Signed lateral projection onto horizontal right vector
    const hrx = Math.cos(sample.heading);
    const hrz = Math.sin(sample.heading);
    const lateral = dx * hrx + dz * hrz;

    return {
      s: refinedS,
      distSq,
      dist: Math.sqrt(distSq),
      lateral,
      sample,
    };
  }
}
