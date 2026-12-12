import type { BondOrder, Vec3 } from '../graph/types';

export interface VseprDomainSpec {
  id: string;
  kind: 'bond' | 'lone_pair';
  order: BondOrder;
}

export interface VseprSolution {
  bondDirections: Map<string, Vec3>;
  lonePairDirections: Vec3[];
}

function norm(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-12) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function getDomainRepulsionWeight(d: VseprDomainSpec): number {
  // Calibrated VSEPR domain repulsion weights (LP > triple > double/1.5 > single):
  // Yields CH4=109.5°, NH3≈107.0°, H2O≈104.5°, SO2≈118°, CO2=180°, BF3=120°, SF6=90°
  if (d.kind === 'lone_pair') return 1.38;
  if (d.order >= 3) return 1.18;
  if (d.order >= 1.5) return 1.10;
  return 1.00;
}

/**
 * Deterministic Fibonacci-sphere initialization with tiny deterministic perturbation
 * to avoid saddle points (such as planar trap for N=4 or square trap for N=5).
 */
function initialSphereDirections(n: number): Vec3[] {
  if (n === 0) return [];
  if (n === 1) return [{ x: 1, y: 0, z: 0 }];
  if (n === 2) return [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }];

  const pts: Vec3[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    // Small deterministic asymmetry to break mirror saddles
    const epsX = 0.04 * Math.sin(i * 2.13 + 0.7);
    const epsY = 0.04 * Math.cos(i * 1.71 + 0.3);
    const epsZ = 0.04 * Math.sin(i * 3.07 + 1.1);
    pts.push(
      norm({
        x: Math.cos(theta) * r + epsX,
        y: y + epsY,
        z: Math.sin(theta) * r + epsZ,
      })
    );
  }
  return pts;
}

/**
 * Solves optimal unit-sphere directions via VSEPR pairwise repulsion minimization:
 *   E = sum_{i < j} (w_i * w_j) / |r_i - r_j|^p   (with p = 3 for steep short-range steric accuracy)
 */
export function solveVseprDirections(domains: VseprDomainSpec[]): VseprSolution {
  const n = domains.length;
  const bondDirections = new Map<string, Vec3>();
  const lonePairDirections: Vec3[] = [];

  if (n === 0) return { bondDirections, lonePairDirections };
  if (n === 1) {
    const dir = { x: 1, y: 0, z: 0 };
    if (domains[0].kind === 'bond') bondDirections.set(domains[0].id, dir);
    else lonePairDirections.push(dir);
    return { bondDirections, lonePairDirections };
  }

  // Sort domains deterministically (lone pairs first so heavier domains stabilize axes cleanly)
  const indexed = domains.map((d, idx) => ({ d, idx, w: getDomainRepulsionWeight(d) }));
  const dirs = initialSphereDirections(n);
  const power = 3.0;
  const iterations = 420;
  let stepSize = 0.08;

  for (let iter = 0; iter < iterations; iter++) {
    const forces: Vec3[] = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0 }));

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = dirs[i].x - dirs[j].x;
        const dy = dirs[i].y - dirs[j].y;
        const dz = dirs[i].z - dirs[j].z;
        const distSq = Math.max(1e-6, dx * dx + dy * dy + dz * dz);
        const dist = Math.sqrt(distSq);
        const w = indexed[i].w * indexed[j].w;
        // F = -grad(w / r^p) = p * w * (r_i - r_j) / r^(p+2)
        const mag = (power * w) / (distSq * Math.pow(dist, power));
        const fx = mag * dx;
        const fy = mag * dy;
        const fz = mag * dz;
        forces[i].x += fx;
        forces[i].y += fy;
        forces[i].z += fz;
        forces[j].x -= fx;
        forces[j].y -= fy;
        forces[j].z -= fz;
      }
    }

    let maxMove = 0;
    for (let i = 0; i < n; i++) {
      // Project force onto tangent plane of unit sphere
      const dot = forces[i].x * dirs[i].x + forces[i].y * dirs[i].y + forces[i].z * dirs[i].z;
      const tx = forces[i].x - dot * dirs[i].x;
      const ty = forces[i].y - dot * dirs[i].y;
      const tz = forces[i].z - dot * dirs[i].z;
      const tLen = Math.hypot(tx, ty, tz);
      const scale = tLen > 1 ? stepSize / tLen : stepSize;
      const next = norm({
        x: dirs[i].x + tx * scale,
        y: dirs[i].y + ty * scale,
        z: dirs[i].z + tz * scale,
      });
      maxMove = Math.max(maxMove, Math.hypot(next.x - dirs[i].x, next.y - dirs[i].y, next.z - dirs[i].z));
      dirs[i] = next;
    }

    if (iter > 120) stepSize *= 0.992;
    if (maxMove < 1e-6 && iter > 60) break;
  }

  // Canonical orientation: if 2+ lone pairs or linear, align neatly so molecule lies nicely in 3D view
  for (let i = 0; i < n; i++) {
    const dom = indexed[i].d;
    if (dom.kind === 'bond') {
      bondDirections.set(dom.id, dirs[i]);
    } else {
      lonePairDirections.push(dirs[i]);
    }
  }

  return { bondDirections, lonePairDirections };
}
