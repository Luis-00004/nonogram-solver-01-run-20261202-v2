// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Written from scratch: exact line solving (DP forward/backward intersection),
// propagation to a fixed point, and depth-first search branching on whole
// lines (the line with the fewest consistent placements). Fully deterministic:
// no randomness, no wall clock; the search is cut off by a work budget counted
// in line solves, never by time. Node 22, TypeScript erasable syntax only,
// Node builtins only.
//
// Usage (local): MAKEFUN_INPUT_DIR=<kit>/practice/input \
//   MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
// Set NONOGRAM_DEBUG=1 for per-instance stderr stats (does not change output).
// (Removed: the program must not read the environment beyond the two
// MAKEFUN_* directories, so debug logging is compiled out.)

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

const log = (..._a: unknown[]): void => {
  /* debug logging compiled out: no environment reads beyond MAKEFUN_* dirs */
};

interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.trim().split(/\s+/).map(Number);
  const clue = (l: string): number[] =>
    l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number);
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

// ---------------------------------------------------------------------------
// Exact line solving
// ---------------------------------------------------------------------------
// solveLine(line, clue, out): every placement of the blocks consistent with
// the known cells is weighed; a cell is FILLED when every placement fills it,
// EMPTY when no placement fills it, UNKNOWN when placements disagree.
// Returns false when no placement fits (contradiction).
// Standard forward/backward DP over block boundaries.

function solveLine(line: Int8Array, clue: number[], out: Int8Array): boolean {
  const L = line.length;
  const k = clue.length;
  // Prefix counts so "no EMPTY in [a,b)" / "no FILLED in [a,b)" are O(1).
  const emptyBefore = new Int32Array(L + 1);
  const filledBefore = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a: number, b: number): boolean => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a: number, b: number): boolean => filledBefore[b] - filledBefore[a] === 0;

  // fwd[j*(L+1)+i]: blocks 0..j-1 fit in [0,i).
  const W1 = L + 1;
  const fwd = new Uint8Array((k + 1) * W1);
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1]!;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[j * W1 + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[(j - 1) * W1 + s - 1] === 1;
      }
      fwd[j * W1 + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return false;

  // bwd[j*(L+2)+i]: blocks j..k-1 fit in [i,L).
  const W2 = L + 2;
  const bwd = new Uint8Array((k + 1) * W2);
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j]!;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[j * W2 + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      }
      bwd[j * W2 + i] = ok ? 1 : 0;
    }
  }

  // A cell may be empty when some split j has fwd[j][c] and bwd[j][c+1].
  const canEmpty = new Uint8Array(L);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        canEmpty[c] = 1;
        break;
      }
    }
  }
  // A cell may be filled when some block j placed at s covers it.
  const fillMark = new Int32Array(L + 1);
  for (let j = 0; j < k; j++) {
    const len = clue[j]!;
    for (let s = 0; s + len <= L; s++) {
      if (!noEmpty(s, s + len)) continue;
      const left =
        j === 0
          ? fwd[s] === 1
          : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right =
        j === k - 1
          ? bwd[k * W2 + e] === 1
          : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++;
      fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Propagation to a fixed point
// ---------------------------------------------------------------------------

type LineStatus = 'solved' | 'stuck' | 'contradiction';

interface PropResult {
  status: LineStatus;
  work: number;
}

function lineClueOf(cells: Int8Array): number[] {
  const out: number[] = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function verifyGrid(p: Puzzle, grid: Int8Array): boolean {
  const { width: W, height: H } = p;
  for (let y = 0; y < H; y++) {
    const clue = lineClueOf(grid.subarray(y * W, (y + 1) * W));
    const want = p.rows[y]!;
    if (clue.length !== want.length || clue.some((v, i) => v !== want[i])) return false;
  }
  const col = new Int8Array(H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) col[y] = grid[y * W + x]!;
    const clue = lineClueOf(col);
    const want = p.cols[x]!;
    if (clue.length !== want.length || clue.some((v, i) => v !== want[i])) return false;
  }
  return true;
}

// Propagate line solving until no cell changes. `budget` caps the number of
// line solves; hitting it returns 'stuck' (never a wrong answer). Dirty sets
// limit the first pass to lines that may have changed; null means all lines.
function propagate(
  p: Puzzle,
  grid: Int8Array,
  budget: number,
  dirtyRows: Uint8Array | null,
  dirtyCols: Uint8Array | null,
): PropResult {
  const { width: W, height: H } = p;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const rowBuf = new Int8Array(W);
  const rowOut = new Int8Array(W);
  const colBuf = new Int8Array(H);
  const colOut = new Int8Array(H);
  let work = 0;
  for (let more = true; more; ) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x]!;
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work > budget) return { status: 'stuck', work };
      if (!solveLine(rowBuf, p.rows[y]!, rowOut)) return { status: 'contradiction', work };
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x]!;
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x]!;
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++work > budget) return { status: 'stuck', work };
      if (!solveLine(colBuf, p.cols[x]!, colOut)) return { status: 'contradiction', work };
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y]!;
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return { status: 'stuck', work };
  return { status: verifyGrid(p, grid) ? 'solved' : 'contradiction', work };
}

// ---------------------------------------------------------------------------
// Placement enumeration for one line (branching)
// ---------------------------------------------------------------------------

// All placements of `clue` on `line` consistent with its known cells, as
// Uint8Array rows (1 = filled, 0 = empty). Returns null when more than `cap`
// placements exist (caller treats the line as a bad branch candidate).
function enumeratePlacements(
  line: Int8Array,
  clue: number[],
  cap: number,
  counter?: { steps: number },
): Uint8Array[] | null {
  const L = line.length;
  const k = clue.length;
  const filledBefore = new Int32Array(L + 1);
  for (let i = 0; i < L; i++) filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  // Defensive: callers may ask about [pos, L) with pos > L (a block ending
  // exactly at the line's end), which is an empty range, not a contradiction.
  const noFilled = (a: number, b: number): boolean => {
    if (a >= b) return true;
    if (a < 0) a = 0;
    if (b > L) b = L;
    return filledBefore[b]! - filledBefore[a]! === 0;
  };
  const placements: Uint8Array[] = [];
  const cur = new Uint8Array(L);
  // minSpace[j]: cells the blocks j..k-1 need at minimum (blocks + separators).
  const minSpace = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j--) minSpace[j] = minSpace[j + 1]! + clue[j]! + (j + 1 < k ? 1 : 0);
  // Step budget: a line whose partial placements explode is not a useful
  // branch candidate; aborting keeps the search's cost bounded and
  // deterministic. Returns null on abort, like the placement cap.
  let steps = 0;
  const STEP_CAP = 60000;

  const rec = (j: number, pos: number): void => {
    if (placements.length > cap || steps > STEP_CAP) return;
    if (j === k) {
      if (!noFilled(pos, L)) return;
      placements.push(cur.slice());
      return;
    }
    const len = clue[j]!;
    for (let s = pos; s + minSpace[j]! <= L; s++) {
      steps++;
      if (counter !== undefined) counter.steps++;
      if (steps > STEP_CAP) return;
      // Gap [pos, s) must hold no filled cell; block [s, s+len) no empty
      // cell; the cell right after the block (separator) must not be filled.
      let ok = noFilled(pos, s);
      if (ok) {
        for (let i = s; i < s + len; i++) {
          if (line[i] === EMPTY) {
            ok = false;
            break;
          }
        }
      }
      if (ok && s + len < L && line[s + len] === FILLED) ok = false;
      if (ok) {
        for (let i = s; i < s + len; i++) cur[i] = 1;
        rec(j + 1, s + len + 1);
        for (let i = s; i < s + len; i++) cur[i] = 0;
        if (placements.length > cap || steps > STEP_CAP) return;
      }
      // A filled cell at s must be covered by a block starting at or before
      // s; every earlier start was already tried, so no later start works.
      if (line[s] === FILLED) return;
    }
  };
  rec(0, 0);
  if (steps > STEP_CAP) return null;
  return placements.length > cap ? null : placements;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

interface SearchState {
  budget: number; // remaining line solves for this puzzle
  nodes: number;
  maxNodes: number;
  exhausted: boolean;
}

interface BranchChoice {
  isRow: boolean;
  index: number;
  placements: Uint8Array[];
}

// Pick the row/column with the fewest consistent placements (>1). Lines are
// tried in order of increasing unknown count, and enumeration aborts as soon
// as a line exceeds the current best count, so this stays cheap.
function chooseBranch(p: Puzzle, grid: Int8Array): BranchChoice | null {
  const { width: W, height: H } = p;
  interface Cand {
    isRow: boolean;
    index: number;
    unknowns: number;
  }
  const cands: Cand[] = [];
  const rowBuf = new Int8Array(W);
  const colBuf = new Int8Array(H);
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) if (grid[y * W + x] === UNKNOWN) n++;
    if (n > 0) cands.push({ isRow: true, index: y, unknowns: n });
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    for (let y = 0; y < H; y++) if (grid[y * W + x] === UNKNOWN) n++;
    if (n > 0) cands.push({ isRow: false, index: x, unknowns: n });
  }
  cands.sort((a, b) => a.unknowns - b.unknowns || (a.isRow === b.isRow ? a.index - b.index : a.isRow ? -1 : 1));
  let best: BranchChoice | null = null;
  // One call's enumeration is itself bounded: on near-blank puzzles every
  // line has astronomically many placements, and scanning them all would
  // burn the wall budget without ever branching. Stop scanning once the
  // shared step budget is spent and use the best line found so far.
  const counter = { steps: 0 };
  const STEP_BUDGET = 80000;
  for (const c of cands) {
    if (counter.steps > STEP_BUDGET) break;
    const cap = best ? best.placements.length - 1 : 512;
    if (cap < 2) break;
    let line: Int8Array;
    let clue: number[];
    if (c.isRow) {
      for (let x = 0; x < W; x++) rowBuf[x] = grid[c.index * W + x]!;
      line = rowBuf;
      clue = p.rows[c.index]!;
    } else {
      for (let y = 0; y < H; y++) colBuf[y] = grid[y * W + c.index]!;
      line = colBuf;
      clue = p.cols[c.index]!;
    }
    const placements = enumeratePlacements(line, clue, cap, counter);
    if (placements === null) continue; // more than cap: not the best line
    if (placements.length <= 1) continue; // propagation would have settled it
    if (best === null || placements.length < best.placements.length) {
      best = { isRow: c.isRow, index: c.index, placements };
      if (placements.length === 2) break; // cannot do better
    }
  }
  return best;
}

// Depth-first search. Returns a solved grid, or null (contradiction everywhere
// or budget exhausted; st.exhausted tells which).
function search(p: Puzzle, grid: Int8Array, st: SearchState): Int8Array | null {
  if (st.exhausted) return null;
  st.nodes++;
  if (st.nodes > st.maxNodes) {
    st.exhausted = true;
    return null;
  }
  const r = propagate(p, grid, st.budget, null, null);
  st.budget -= r.work;
  if (st.budget < 0) {
    st.exhausted = true;
    return null;
  }
  if (r.status === 'solved') return grid;
  if (r.status === 'contradiction') return null;
  const branch = chooseBranch(p, grid);
  if (branch === null) return null; // stuck with no branchable line
  const { width: W, height: H } = p;
  for (const placement of branch.placements) {
    if (st.exhausted) return null;
    const g = grid.slice();
    if (branch.isRow) {
      for (let x = 0; x < W; x++) g[branch.index * W + x] = placement[x] === 1 ? FILLED : EMPTY;
    } else {
      for (let y = 0; y < H; y++) g[y * W + branch.index] = placement[y] === 1 ? FILLED : EMPTY;
    }
    const solved = search(p, g, st);
    if (solved !== null) return solved;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Probing (root only): try every unknown cell both ways with propagation;
// a value that contradicts is ruled out, cells both trials agree on are kept.
// Capped by work; returns 'solved' | 'stuck' | 'contradiction' | 'exhausted'.
// ---------------------------------------------------------------------------

function probeRoot(p: Puzzle, grid: Int8Array, st: SearchState): string {
  const { width: W, height: H } = p;
  const r0 = propagate(p, grid, st.budget, null, null);
  st.budget -= r0.work;
  if (st.budget < 0) {
    st.exhausted = true;
    return 'exhausted';
  }
  if (r0.status !== 'stuck') return r0.status;
  let moved = true;
  while (moved) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (st.exhausted) return 'exhausted';
      if (grid[cell] !== UNKNOWN) continue;
      const y = (cell / W) | 0;
      const x = cell % W;
      const trials: { grid: Int8Array; status: LineStatus; work: number }[] = [];
      let solved: Int8Array | null = null;
      for (const v of [FILLED, EMPTY]) {
        const g = grid.slice();
        g[cell] = v;
        const dr = new Uint8Array(H);
        const dc = new Uint8Array(W);
        dr[y] = 1;
        dc[x] = 1;
        const r = propagate(p, g, Math.max(0, st.budget), dr, dc);
        st.budget -= r.work;
        if (st.budget < 0) {
          st.exhausted = true;
          return 'exhausted';
        }
        trials.push({ grid: g, status: r.status, work: r.work });
        if (r.status === 'solved') solved = g;
      }
      const [a, b] = trials as [
        { grid: Int8Array; status: LineStatus; work: number },
        { grid: Int8Array; status: LineStatus; work: number },
      ];
      if (solved !== null) {
        grid.set(solved);
        return 'solved';
      }
      if (a.status === 'contradiction' && b.status === 'contradiction') return 'contradiction';
      if (a.status === 'contradiction') {
        grid.set(b.grid);
        moved = true;
      } else if (b.status === 'contradiction') {
        grid.set(a.grid);
        moved = true;
      } else {
        let changed = false;
        for (let i = 0; i < grid.length; i++) {
          if (grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
            grid[i] = a.grid[i]!;
            changed = true;
          }
        }
        if (changed) {
          const r = propagate(p, grid, st.budget, null, null);
          st.budget -= r.work;
          if (st.budget < 0) {
            st.exhausted = true;
            return 'exhausted';
          }
          if (r.status !== 'stuck') return r.status;
          moved = true;
        }
      }
    }
  }
  return 'stuck';
}

// ---------------------------------------------------------------------------
// Driver
// ---------------------------------------------------------------------------

function solveOne(p: Puzzle, budget: number): { grid: Int8Array; solved: boolean; nodes: number; workUsed: number; probed: boolean } {
  const st: SearchState = { budget, nodes: 0, maxNodes: 600, exhausted: false };
  const grid = new Int8Array(p.width * p.height);
  const used0 = st.budget;
  // Probing first: it often finishes the puzzle outright and always shrinks
  // the search tree. Its cost is bounded by the same work budget. But on
  // near-blank large puzzles (line solving leaves almost everything
  // unknown) a single-cell trial propagates nothing, so probing only burns
  // work: skip it there (area > 2500 covers the 60-70 tier).
  const area = p.width * p.height;
  let solved = false;
  let probed = false;
  if (area <= 2500) {
    probed = true;
    const probeStatus = probeRoot(p, grid, st);
    solved = probeStatus === 'solved';
    if (!solved && probeStatus !== 'contradiction' && !st.exhausted) {
      const found = search(p, grid, st);
      if (found !== null) {
        grid.set(found);
        solved = true;
      }
    }
  } else {
    const r = propagate(p, grid, st.budget, null, null);
    st.budget -= r.work;
    solved = r.status === 'solved';
    if (!solved && r.status === 'stuck' && !st.exhausted) {
      const found = search(p, grid, st);
      if (found !== null) {
        grid.set(found);
        solved = true;
      }
    }
  }
  return { grid, solved, nodes: st.nodes, workUsed: used0 - st.budget, probed };
}

function main(): void {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(I).sort();
  // Work budget per puzzle, scaled by area: the whole set shares one wall of
  // 60 s, so the budget is counted in line solves (deterministic), never time.
  // Medium puzzles (the ones exact search can finish) get 100 line solves
  // per cell; large near-blank puzzles get a smaller cap because the exact
  // search cannot finish them and must fail fast instead.
  for (const id of ids) {
    const text = readFileSync(join(I, id, 'puzzle.txt'), 'utf8');
    const p = parsePuzzle(text);
    const area = p.width * p.height;
    const budget = area <= 2500 ? Math.min(250000, Math.max(20000, area * 100)) : 150000;
    const { grid, solved, nodes, workUsed } = solveOne(p, budget);
    const lines: string[] = [];
    for (let y = 0; y < p.height; y++) {
      let row = '';
      for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
      lines.push(row);
    }
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), lines.join('\n') + '\n');
    log(`${id} ${p.width}x${p.height} solved=${solved} nodes=${nodes} work=${workUsed}/${budget}`);
  }
}

main();
