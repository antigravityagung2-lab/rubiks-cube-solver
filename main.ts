import * as fs from 'node:fs';
import * as path from 'node:path';

/** Compact 16-symmetry (D4h) FlipSlice*Twist + 6-view G1-Sandwich Rubik's Cube HTM solver. */

const MOVES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const G1_FACE = G1_MOVES.map((m) => (m / 3) | 0);
const NON_G1 = [3, 5, 6, 8, 12, 14, 15, 17];
const FACES_STR = 'URFDLB';

const CF = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EF = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];

const BASE_CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], [4, 1, 2, 0, 7, 5, 6, 3], [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4], [0, 2, 6, 3, 4, 1, 5, 7], [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASE_CO = [
  [0, 0, 0, 0, 0, 0, 0, 0], [2, 0, 0, 1, 1, 0, 0, 2], [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 0, 0, 2, 1, 0], [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASE_EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASE_EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

/** Cubie-level representation of a 3x3x3 Rubik's Cube. */
class Cube {
  cp: Int8Array;
  co: Int8Array;
  ep: Int8Array;
  eo: Int8Array;

  constructor(cp?: Int8Array, co?: Int8Array, ep?: Int8Array, eo?: Int8Array) {
    this.cp = cp ? new Int8Array(cp) : new Int8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = co ? new Int8Array(co) : new Int8Array(8);
    this.ep = ep ? new Int8Array(ep) : new Int8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = eo ? new Int8Array(eo) : new Int8Array(12);
  }

  clone(): Cube {
    return new Cube(this.cp, this.co, this.ep, this.eo);
  }

  multiply(b: Cube): Cube {
    const ncp = new Int8Array(8), nco = new Int8Array(8);
    const nep = new Int8Array(12), neo = new Int8Array(12);
    for (let i = 0; i < 8; i++) {
      const p = b.cp[i];
      ncp[i] = this.cp[p];
      nco[i] = (this.co[p] + b.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      const p = b.ep[i];
      nep[i] = this.ep[p];
      neo[i] = this.eo[p] ^ b.eo[i];
    }
    this.cp = ncp; this.co = nco; this.ep = nep; this.eo = neo;
    return this;
  }

  turn(m: number): Cube {
    const f = (m / 3) | 0;
    const p = (m % 3) + 1;
    const step = TURN_CUBES[f];
    for (let i = 0; i < p; i++) this.multiply(step);
    return this;
  }

  invert(): Cube {
    const out = new Cube();
    for (let i = 0; i < 8; i++) { out.cp[this.cp[i]] = i; out.co[this.cp[i]] = (3 - this.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { out.ep[this.ep[i]] = i; out.eo[this.ep[i]] = this.eo[i]; }
    return out;
  }

  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  static fromFacelets(s: string): Cube {
    const c = new Cube();
    for (let i = 0; i < 8; i++) {
      const [f0, f1, f2] = CF[i];
      const u = s[f0], r = s[f1], f = s[f2];
      let ori = 0;
      for (; ori < 3; ori++) {
        const ch = s[CF[i][ori]];
        if (ch === 'U' || ch === 'D') break;
      }
      const c1 = s[CF[i][(ori + 1) % 3]], c2 = s[CF[i][(ori + 2) % 3]];
      for (let j = 0; j < 8; j++) {
        if (c1 === FACES_STR[CF[j][1] / 9 | 0] && c2 === FACES_STR[CF[j][2] / 9 | 0]) {
          c.cp[i] = j;
          c.co[i] = ori % 3;
          break;
        }
      }
      void u; void r; void f;
    }
    for (let i = 0; i < 12; i++) {
      const a = s[EF[i][0]], b = s[EF[i][1]];
      for (let j = 0; j < 12; j++) {
        const t0 = FACES_STR[(EF[j][0] / 9) | 0], t1 = FACES_STR[(EF[j][1] / 9) | 0];
        if (a === t0 && b === t1) { c.ep[i] = j; c.eo[i] = 0; break; }
        if (a === t1 && b === t0) { c.ep[i] = j; c.eo[i] = 1; break; }
      }
    }
    return c;
  }
}

const TURN_CUBES = Array.from({ length: 6 }, (_, f) =>
  new Cube(new Int8Array(BASE_CP[f]), new Int8Array(BASE_CO[f]), new Int8Array(BASE_EP[f]), new Int8Array(BASE_EO[f]))
);

// --- Symmetries & Rotations ---
const C_POS = [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1]];
const E_POS = [[1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1], [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1], [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1]];
const E_DIR = [
  [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0],
  [0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, 1], [0, 0, -1], [0, 0, -1],
];
const eq3 = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

type Sym = { det: number; cp: Int8Array; ep: Int8Array; eo: Int8Array };
const syms: Sym[] = [];
{
  const u4 = ([x, y, z]: number[]) => [-z, y, x];
  const f2 = ([x, y, z]: number[]) => [-x, -y, z];
  const lr2 = ([x, y, z]: number[]) => [-x, y, z];
  for (let kf = 0; kf < 2; kf++) {
    for (let ku = 0; ku < 4; ku++) {
      for (let kl = 0; kl < 2; kl++) {
        let fn = (v: number[]) => v;
        for (let i = 0; i < ku; i++) { const prev = fn; fn = (v) => u4(prev(v)); }
        if (kf) { const prev = fn; fn = (v) => f2(prev(v)); }
        if (kl) { const prev = fn; fn = (v) => lr2(prev(v)); }
        const e1 = fn([1, 0, 0]), e2 = fn([0, 1, 0]), e3 = fn([0, 0, 1]);
        const det = e1[0] * (e2[1] * e3[2] - e2[2] * e3[1]) - e1[1] * (e2[0] * e3[2] - e2[2] * e3[0]) + e1[2] * (e2[0] * e3[1] - e2[1] * e3[0]);
        const cp = new Int8Array(8), ep = new Int8Array(12), eo = new Int8Array(12);
        for (let i = 0; i < 8; i++) cp[i] = C_POS.findIndex((q) => eq3(q, fn(C_POS[i])));
        for (let i = 0; i < 12; i++) {
          const j = E_POS.findIndex((q) => eq3(q, fn(E_POS[i])));
          ep[i] = j;
          eo[i] = eq3(fn(E_DIR[i]), E_DIR[j]) ? 0 : 1;
        }
        syms.push({ det, cp, ep, eo });
      }
    }
  }
}

function conjCube(c: Cube, s: Sym): Cube {
  const out = new Cube();
  for (let i = 0; i < 8; i++) {
    const ni = s.cp[i];
    out.cp[ni] = s.cp[c.cp[i]];
    out.co[ni] = s.det > 0 ? c.co[i] : (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const ni = s.ep[i];
    out.ep[ni] = s.ep[c.ep[i]];
    out.eo[ni] = c.eo[i] ^ s.eo[i] ^ s.eo[c.ep[i]];
  }
  return out;
}

function rotateFaceletsURF3(str: string, pow: number): string {
  const bases = [
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, -1, 0] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, -1, 0] },
    { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1] },
    { n: [-1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] },
    { n: [0, 0, -1], u: [-1, 0, 0], v: [0, -1, 0] },
  ];
  const pts: number[][] = [];
  for (let f = 0; f < 6; f++) {
    const { n, u, v } = bases[f];
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) {
      pts.push([n[0] * 2 + u[0] * c + v[0] * r, n[1] * 2 + u[1] * c + v[1] * r, n[2] * 2 + u[2] * c + v[2] * r]);
    }
  }
  const fn = pow === 1 ? ([x, y, z]: number[]) => [y, z, x] : ([x, y, z]: number[]) => [z, x, y];
  const fMap = pow === 1 ? [1, 2, 0, 4, 5, 3] : [2, 0, 1, 5, 3, 4];
  const rename: Record<string, string> = {};
  for (let f = 0; f < 6; f++) rename[FACES_STR[f]] = FACES_STR[fMap[f]];
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) {
    const p2 = fn(pts[i]);
    const j = pts.findIndex((q) => eq3(q, p2));
    out[j] = rename[str[i]];
  }
  return out.join('');
}

// --- Coordinate Encoders & Decoders ---
const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const getTwist = (c: Cube): number => { let v = 0; for (let i = 0; i < 7; i++) v = 3 * v + c.co[i]; return v; };
const setTwist = (c: Cube, t: number): Cube => { let p = 0; for (let i = 6; i >= 0; i--) { const o = t % 3; t = (t / 3) | 0; c.co[i] = o; p += o; } c.co[7] = (3 - (p % 3)) % 3; return c; };
const getFlip = (c: Cube): number => { let v = 0; for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i]; return v; };
const setFlip = (c: Cube, f: number): Cube => { let p = 0; for (let i = 10; i >= 0; i--) { const o = f % 2; f = (f / 2) | 0; c.eo[i] = o; p += o; } c.eo[11] = (2 - (p % 2)) % 2; return c; };
function getSlice(c: Cube): number { let a = 0, x = 0; for (let j = 11; j >= 0; j--) if (c.ep[j] >= 8) { a += Cnk(11 - j, x + 1); x++; } return a; }
function setSlice(c: Cube, sl: number): Cube {
  c.ep.fill(-1);
  let x = 3, k = 0;
  for (let j = 0; j < 12; j++) { const cc = Cnk(11 - j, x + 1); if (sl - cc >= 0) { c.ep[j] = 8 + k++; sl -= cc; x--; } }
  let e = 0;
  for (let j = 0; j < 12; j++) if (c.ep[j] === -1) c.ep[j] = e++;
  return c;
}
function getPermN(arr: Int8Array, n: number): number {
  let res = 0;
  for (let i = 0; i < n; i++) {
    let s = 0, v = arr[i];
    for (let j = i + 1; j < n; j++) if (arr[j] < v) s++;
    res = res * (n - i) + s;
  }
  return res;
}
function setPermN(x: number, n: number, out: Int8Array): void {
  const digits = new Int8Array(n);
  for (let i = n - 1; i >= 0; i--) { digits[i] = x % (n - i); x = (x / (n - i)) | 0; }
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) out[i] = avail.splice(digits[i], 1)[0];
}
function getSliceP(ep: Int8Array): number {
  const b = ep[8], c = ep[9], d = ep[10], e = ep[11];
  let a = (b > c ? 1 : 0) + (b > d ? 1 : 0) + (b > e ? 1 : 0);
  a = a * 3 + (c > d ? 1 : 0) + (c > e ? 1 : 0);
  return a * 2 + (d > e ? 1 : 0);
}
function setSliceP(c: Cube, x: number): Cube {
  const o = new Int8Array(4);
  setPermN(x, 4, o);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + o[i];
  return c;
}

// --- Precompute Move, Symmetry, and Pruning Tables ---
const MOVE_CP = new Int8Array(18 * 8);
const MOVE_EP = new Int8Array(18 * 12);
for (let m = 0; m < 18; m++) {
  const t = new Cube().turn(m);
  for (let i = 0; i < 8; i++) MOVE_CP[m * 8 + i] = t.cp[i];
  for (let i = 0; i < 12; i++) MOVE_EP[m * 12 + i] = t.ep[i];
}

const flipMove = new Uint16Array(2048 * 18);
const sliceMove = new Uint16Array(495 * 18);
const twistMove = new Uint16Array(2187 * 18);
for (let i = 0; i < 2048; i++) { const cc = setFlip(new Cube(), i); for (let m = 0; m < 18; m++) flipMove[i * 18 + m] = getFlip(cc.clone().turn(m)); }
for (let i = 0; i < 495; i++) { const cc = setSlice(new Cube(), i); for (let m = 0; m < 18; m++) sliceMove[i * 18 + m] = getSlice(cc.clone().turn(m)); }
for (let i = 0; i < 2187; i++) { const cc = setTwist(new Cube(), i); for (let m = 0; m < 18; m++) twistMove[i * 18 + m] = getTwist(cc.clone().turn(m)); }

const flipSym0 = new Uint16Array(2048 * 16);
const sliceSym = new Uint16Array(495 * 16);
const sliceFlipMask = new Uint16Array(495 * 16);
const twistSym = new Uint16Array(2187 * 16);
for (let i = 0; i < 2048; i++) { const cc = setFlip(new Cube(), i); for (let s = 0; s < 16; s++) flipSym0[i * 16 + s] = getFlip(conjCube(cc, syms[s])); }
for (let sl = 0; sl < 495; sl++) {
  const cc = setSlice(new Cube(), sl);
  for (let s = 0; s < 16; s++) {
    const sc = conjCube(cc, syms[s]);
    sliceSym[sl * 16 + s] = getSlice(sc);
    sliceFlipMask[sl * 16 + s] = getFlip(sc);
  }
}
for (let i = 0; i < 2187; i++) { const cc = setTwist(new Cube(), i); for (let s = 0; s < 16; s++) twistSym[i * 16 + s] = getTwist(conjCube(cc, syms[s])); }

const symInv = new Uint8Array(16);
for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) {
  if (syms[a].cp.every((v, i) => syms[b].cp[v] === i) && syms[a].ep.every((v, i) => syms[b].ep[v] === i)) symInv[a] = b;
}

const fsClass = new Int32Array(2048 * 495).fill(-1);
const fsSym = new Uint8Array(2048 * 495);
const clsToRaw = new Int32Array(64430);
const clsSelfSym = new Uint16Array(64430);
let nCls = 0;
for (let fl = 0; fl < 2048; fl++) {
  for (let sl = 0; sl < 495; sl++) {
    const fs = fl * 495 + sl;
    if (fsClass[fs] !== -1) continue;
    const cid = nCls++;
    clsToRaw[cid] = fs;
    let mask = 0;
    for (let s = 0; s < 16; s++) {
      const fl2 = flipSym0[fl * 16 + s] ^ sliceFlipMask[sl * 16 + s];
      const fs2 = fl2 * 495 + sliceSym[sl * 16 + s];
      if (fs2 === fs) mask |= (1 << s);
      if (fsClass[fs2] === -1) { fsClass[fs2] = cid; fsSym[fs2] = symInv[s]; }
    }
    clsSelfSym[cid] = mask;
  }
}

const clsNext = new Int32Array(nCls * 18);
for (let cid = 0; cid < nCls; cid++) {
  const raw = clsToRaw[cid], fl = (raw / 495) | 0, sl = raw % 495;
  for (let m = 0; m < 18; m++) {
    const fs2 = flipMove[fl * 18 + m] * 495 + sliceMove[sl * 18 + m];
    clsNext[cid * 18 + m] = (fsClass[fs2] << 4) | fsSym[fs2];
  }
}

/** Phase 1 exact FlipSlice*Twist table through depth 8 (unvisited = >=9). */
const prunFST = new Uint8Array(nCls * 2187).fill(9);
{
  let cur = new Int32Array(1);
  cur[0] = (fsClass[0] << 12) | 0;
  prunFST[fsClass[0] * 2187] = 0;
  for (let depth = 0; depth < 8; depth++) {
    const cap = depth < 6 ? cur.length * 16 + 1024 : 1000000;
    const nxt = depth < 7 ? new Int32Array(cap) : null;
    let nxtLen = 0;
    const d1 = depth + 1;
    for (let qi = 0; qi < cur.length; qi++) {
      const packed = cur[qi], cid = packed >>> 12, tw = packed & 4095;
      const cBase = cid * 18, tBase = tw * 18;
      for (let m = 0; m < 18; m++) {
        const nv = clsNext[cBase + m], cid2 = nv >>> 4, s2 = nv & 15;
        const tw2n = twistSym[twistMove[tBase + m] * 16 + s2];
        const b2 = cid2 * 2187, idx2 = b2 + tw2n;
        if (prunFST[idx2] === 9) {
          prunFST[idx2] = d1;
          if (nxt) nxt[nxtLen++] = (cid2 << 12) | tw2n;
          const symMask = clsSelfSym[cid2];
          if (symMask > 1) {
            const tBase2 = tw2n * 16;
            for (let k = 1; k < 16; k++) {
              if ((symMask >> k) & 1) {
                const twk = twistSym[tBase2 + k], idxk = b2 + twk;
                if (prunFST[idxk] === 9) {
                  prunFST[idxk] = d1;
                  if (nxt) nxt[nxtLen++] = (cid2 << 12) | twk;
                }
              }
            }
          }
        }
      }
    }
    if (nxt) cur = nxt.subarray(0, nxtLen);
  }
}

function buildBFS2(nA: number, nB: number, nM: number, moveA: Uint16Array | Uint8Array, moveB: Uint16Array | Uint8Array): Uint8Array {
  const arr = new Uint8Array(nA * nB).fill(255);
  const q = new Int32Array(nA * nB);
  let qh = 0, qt = 0;
  arr[0] = 0; q[qt++] = 0;
  while (qh < qt) {
    const idx = q[qh++], d = arr[idx] + 1;
    const a = (idx / nB) | 0, b = idx % nB;
    for (let m = 0; m < nM; m++) {
      const idx2 = moveA[a * nM + m] * nB + moveB[b * nM + m];
      if (arr[idx2] === 255) { arr[idx2] = d; q[qt++] = idx2; }
    }
  }
  return arr;
}

const prunST = buildBFS2(495, 2187, 18, sliceMove, twistMove);
const prunSF = buildBFS2(495, 2048, 18, sliceMove, flipMove);

const cpMove = new Uint16Array(40320 * 10);
const udeMove = new Uint16Array(40320 * 10);
const spMove = new Uint8Array(24 * 10);
for (let i = 0; i < 40320; i++) {
  const c1 = new Cube(); setPermN(i, 8, c1.cp);
  const c2 = new Cube(); setPermN(i, 8, c2.ep);
  for (let gi = 0; gi < 10; gi++) {
    cpMove[i * 10 + gi] = getPermN(c1.clone().turn(G1_MOVES[gi]).cp, 8);
    udeMove[i * 10 + gi] = getPermN(c2.clone().turn(G1_MOVES[gi]).ep, 8);
  }
}
for (let i = 0; i < 24; i++) {
  const cc = setSliceP(new Cube(), i);
  for (let gi = 0; gi < 10; gi++) spMove[i * 10 + gi] = getSliceP(cc.clone().turn(G1_MOVES[gi]).ep);
}
const prunCP_S = buildBFS2(40320, 24, 10, cpMove, spMove);
const prunUDE_S = buildBFS2(40320, 24, 10, udeMove, spMove);

// --- Search & Tail Generation ---
const TAILS_1 = NON_G1.map((m) => ({ seq: [m], cube: new Cube().turn(m) }));
const TAILS_2: { seq: number[]; cube: Cube }[] = [];
for (const m0 of NON_G1) {
  const f0 = (m0 / 3) | 0;
  for (let m1 = 0; m1 < 18; m1++) {
    const f1 = (m1 / 3) | 0;
    if (f1 === f0 || (f1 < f0 && f1 + 3 === f0)) continue;
    TAILS_2.push({ seq: [m0, m1], cube: new Cube().turn(m0).turn(m1) });
  }
}

const fMapInv = [[0, 1, 2, 3, 4, 5], [2, 0, 1, 5, 3, 4], [1, 2, 0, 4, 5, 3]];
const unmapMove = (m: number, pow: number) => fMapInv[pow][(m / 3) | 0] * 3 + (m % 3);
const invMove = (m: number) => ((m / 3) | 0) * 3 + (2 - (m % 3));

const p2Stack = new Int8Array(25);
let p2Nodes = 0;

function dfsP2(cp: number, ud: number, sp: number, rem: number, dep: number, lastAx: number): boolean {
  p2Nodes++;
  if (rem === 0) return cp === 0 && ud === 0 && sp === 0;
  const r1 = rem - 1, cpB = cp * 10, udB = ud * 10, spB = sp * 10;
  for (let gi = 0; gi < 10; gi++) {
    const f = G1_FACE[gi];
    if (f === lastAx || (f < lastAx && f + 3 === lastAx)) continue;
    const cp2 = cpMove[cpB + gi], sp2 = spMove[spB + gi];
    if (prunCP_S[cp2 * 24 + sp2] > r1) continue;
    const ud2 = udeMove[udB + gi];
    if (prunUDE_S[ud2 * 24 + sp2] > r1) continue;
    p2Stack[dep] = G1_MOVES[gi];
    if (dfsP2(cp2, ud2, sp2, r1, dep + 1, f)) return true;
  }
  return false;
}

function solveP2Exact(cp: number, ud: number, sp: number, maxD2: number, lastAx: number): number {
  const h1 = prunCP_S[cp * 24 + sp], h2 = prunUDE_S[ud * 24 + sp];
  const h = h1 > h2 ? h1 : h2;
  if (h > maxD2) return -1;
  if (cp === 0 && ud === 0 && sp === 0) return 0;
  if (maxD2 === 0) return -1;
  for (let d2 = h; d2 <= maxD2; d2++) {
    if (dfsP2(cp, ud, sp, d2, 0, lastAx)) return d2;
  }
  return -1;
}

const cpA = new Int8Array(8), cpB = new Int8Array(8);
const epA = new Int8Array(12), epB = new Int8Array(12);

function p1LowerBound(fl: number, sl: number, tw: number): number {
  const fs = fl * 495 + sl;
  const lb = prunFST[fsClass[fs] * 2187 + twistSym[tw * 16 + fsSym[fs]]];
  const st = prunST[sl * 2187 + tw], sf = prunSF[sl * 2048 + fl];
  return lb > st ? (lb > sf ? lb : sf) : (st > sf ? st : sf);
}

/** Deterministically solve a cube string across 6 views + 1..2 move G1-sandwich tails. */
function solveCube(facelets: string): number[] {
  p2Nodes = 0;
  let p1Nodes = 0;
  const strViews = [facelets, rotateFaceletsURF3(facelets, 1), rotateFaceletsURF3(facelets, 2)];
  const baseViews: { isInv: boolean; rot: number; c: Cube; lb: number }[] = [];
  for (let rot = 0; rot < 3; rot++) {
    const cFwd = Cube.fromFacelets(strViews[rot]);
    const cRev = cFwd.invert();
    for (const [isInv, c] of [[false, cFwd], [true, cRev]] as const) {
      baseViews.push({ isInv, rot, c, lb: p1LowerBound(getFlip(c), getSlice(c), getTwist(c)) });
    }
  }

  let bestMoves: number[] = [];
  let bestLen = 30;
  const p1Stack = new Int8Array(20);

  function searchState(cObj: Cube, rot: number, isInv: boolean, tailSeq: number[] | null, d1: number, maxD2Cap: number, capNodes: number): void {
    const fl0 = getFlip(cObj), sl0 = getSlice(cObj), tw0 = getTwist(cObj);
    if (d1 < p1LowerBound(fl0, sl0, tw0)) return;
    const tailLen = tailSeq ? tailSeq.length : 0;
    if (d1 + tailLen >= bestLen) return;
    const cCP = cObj.cp, cEP = cObj.ep;

    function dfs(fl: number, sl: number, tw: number, rem: number, dep: number, lastAx: number): void {
      if (p1Nodes + p2Nodes >= capNodes) return;
      p1Nodes++;
      if (rem === 0) {
        let maxD2 = bestLen - 1 - tailLen - dep;
        if (maxD2 > maxD2Cap) maxD2 = maxD2Cap;
        if (maxD2 < 0) return;
        cpA.set(cCP); epA.set(cEP);
        let curC = cpA, nxtC = cpB, curE = epA, nxtE = epB;
        for (let step = 0; step < dep; step++) {
          const m = p1Stack[step], mc = m * 8, me = m * 12;
          for (let i = 0; i < 8; i++) nxtC[i] = curC[MOVE_CP[mc + i]];
          for (let i = 0; i < 12; i++) nxtE[i] = curE[MOVE_EP[me + i]];
          let t = curC; curC = nxtC; nxtC = t; t = curE; curE = nxtE; nxtE = t;
        }
        const cp = getPermN(curC, 8), ud = getPermN(curE, 8), sp = getSliceP(curE);
        const lastP1Ax = dep > 0 ? ((p1Stack[dep - 1] / 3) | 0) : -1;
        const d2 = solveP2Exact(cp, ud, sp, maxD2, lastP1Ax);
        if (d2 >= 0) {
          const seq: number[] = [];
          for (let i = 0; i < dep; i++) seq.push(p1Stack[i]);
          for (let i = 0; i < d2; i++) seq.push(p2Stack[i]);
          if (tailSeq) for (const tm of tailSeq) seq.push(tm);
          const orig = isInv ? seq.slice().reverse().map(invMove) : seq;
          bestLen = dep + d2 + tailLen;
          bestMoves = orig.map((m) => unmapMove(m, rot));
        }
        return;
      }
      if (dep > 0 && tw === 0 && fl === 0 && sl === 0) return;
      const r1 = rem - 1, flB = fl * 18, slB = sl * 18, twB = tw * 18;
      if (r1 === 0) {
        for (let ni = 0; ni < 8; ni++) {
          const m = NON_G1[ni], f = (m / 3) | 0;
          if (f === lastAx || (f < lastAx && f + 3 === lastAx)) continue;
          if (twistMove[twB + m] || flipMove[flB + m] || sliceMove[slB + m]) continue;
          p1Stack[dep] = m;
          dfs(0, 0, 0, 0, dep + 1, f);
          if (p1Nodes + p2Nodes >= capNodes) return;
        }
        return;
      }
      for (let m = 0; m < 18; m++) {
        const f = (m / 3) | 0;
        if (f === lastAx || (f < lastAx && f + 3 === lastAx)) continue;
        const tw2 = twistMove[twB + m], sl2 = sliceMove[slB + m];
        if (r1 >= 9 && prunST[sl2 * 2187 + tw2] > r1) continue;
        const fl2 = flipMove[flB + m];
        if (r1 >= 9 && prunSF[sl2 * 2048 + fl2] > r1) continue;
        const fs2 = fl2 * 495 + sl2;
        if (prunFST[fsClass[fs2] * 2187 + twistSym[tw2 * 16 + fsSym[fs2]]] > r1) continue;
        p1Stack[dep] = m;
        dfs(fl2, sl2, tw2, r1, dep + 1, f);
        if (p1Nodes + p2Nodes >= capNodes) return;
      }
    }
    dfs(fl0, sl0, tw0, d1, 0, -1);
  }

  // Stage 1: Exhaustive base 6 views through d1 = 12 (~0.15s)
  for (let d1 = 0; d1 <= 12 && d1 < bestLen; d1++) {
    for (const v of baseViews) {
      if (d1 >= v.lb) searchState(v.c, v.rot, v.isInv, null, d1, 18, 1e9);
    }
  }

  // Stage 1b: d1 = 13 evenly divided across 6 views sorted by lb
  const sortedBase = baseViews.slice().sort((a, b) => a.lb - b.lb);
  const cap1b = p1Nodes + p2Nodes + (bestLen >= 18 ? 2500000 : 120000);
  for (let vi = 0; vi < sortedBase.length; vi++) {
    const v = sortedBase[vi];
    if (13 >= bestLen || p1Nodes + p2Nodes >= cap1b) break;
    const share = Math.floor((cap1b - (p1Nodes + p2Nodes)) / (sortedBase.length - vi));
    searchState(v.c, v.rot, v.isInv, null, 13, Math.min(4, bestLen - 14), p1Nodes + p2Nodes + share);
  }

  // Stage 2: 1-move non-G1 tails (48 states) sorted by lb for hard cubes
  if (bestLen >= 18) {
    const s1 = [];
    for (const v of baseViews) for (const t of TAILS_1) {
      const sc = t.cube.clone().multiply(v.c);
      s1.push({ sc, rot: v.rot, isInv: v.isInv, seq: t.seq, lb: p1LowerBound(getFlip(sc), getSlice(sc), getTwist(sc)) });
    }
    s1.sort((a, b) => a.lb - b.lb);
    const cap2 = p1Nodes + p2Nodes + 600000;
    for (let d1 = 0; d1 <= 12 && d1 + 1 < bestLen && p1Nodes + p2Nodes < cap2; d1++) {
      for (const st of s1) {
        if (d1 < st.lb || d1 + 1 >= bestLen || p1Nodes + p2Nodes >= cap2) continue;
        searchState(st.sc, st.rot, st.isInv, st.seq, d1, Math.min(8, bestLen - 2 - d1), cap2);
      }
    }
  }

  // Stage 3: 2-move non-G1 tails (648 states) sorted by lb for hard cubes
  if (bestLen >= 18) {
    const s2 = [];
    for (const v of baseViews) for (const t of TAILS_2) {
      const sc = t.cube.clone().multiply(v.c);
      s2.push({ sc, rot: v.rot, isInv: v.isInv, seq: t.seq, lb: p1LowerBound(getFlip(sc), getSlice(sc), getTwist(sc)) });
    }
    s2.sort((a, b) => a.lb - b.lb);
    const cap3 = p1Nodes + p2Nodes + 750000;
    for (let d1 = 0; d1 <= 11 && d1 + 2 < bestLen && p1Nodes + p2Nodes < cap3; d1++) {
      for (const st of s2) {
        if (d1 < st.lb || d1 + 2 >= bestLen || p1Nodes + p2Nodes >= cap3) continue;
        searchState(st.sc, st.rot, st.isInv, st.seq, d1, Math.min(6, bestLen - 3 - d1), cap3);
      }
    }
  }

  return bestMoves;
}

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = fs.readdirSync(inputDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

for (const id of ids) {
  const facelets = fs.readFileSync(path.join(inputDir, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets);
  const verify = Cube.fromFacelets(facelets);
  for (const m of moves) verify.turn(m);
  if (!verify.isSolved()) throw new Error(`Invalid solution generated for ${id}`);
  const outSub = path.join(outputDir, id);
  fs.mkdirSync(outSub, { recursive: true });
  fs.writeFileSync(path.join(outSub, 'solution.txt'), moves.map((m) => MOVES[m]).join(' ') + '\n');
}
