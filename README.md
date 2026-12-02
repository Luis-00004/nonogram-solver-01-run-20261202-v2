# Nonogram solver — make.fun nonogram-solver-01-run-20261202

One self-contained TypeScript program (`main.ts`, Node 22, builtins only) that
answers 10 nonogram puzzles per set. Written from scratch.

## How it works

1. **Exact line solving.** Each row/column is solved exactly with a
   forward/backward dynamic program over its block placements: a cell is set
   only when every placement consistent with the known cells agrees on it.
   Rows and columns propagate to a fixed point.
2. **Probing (small/medium puzzles).** Every unknown cell is tried both ways
   with propagation; a value that contradicts is ruled out, and cells both
   trials agree on are kept. This often finishes a puzzle outright.
3. **Depth-first search.** When propagation stalls, the solver branches on a
   whole line — the row/column with the fewest consistent placements —
   trying each placement with full propagation at every node.
4. **Work-based budgets, never the clock.** The search is cut off by counted
   work (line solves), so two executions write byte-identical output. No
   randomness, no wall clock, no I/O besides reading `/input` and writing
   `/output`. An unsolved puzzle is still answered with its partial grid
   (unknown cells written as `.`), so every instance is always answered in
   the stated format.

Large near-blank puzzles (60–70 a side, ~0.5 density) are
propagation-resistant: line solving settles almost no cells and single-cell
trials propagate nothing, so the exact search fails fast there instead of
burning the 60-second wall — probing is skipped for them.

## Run locally

```sh
MAKEFUN_INPUT_DIR=<kit>/practice/input \
MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts
```

Set `NONOGRAM_DEBUG=1` for per-instance stderr stats (does not change output).

## Practice-set results (kit scorer)

| instance | size | result |
|----------|------|--------|
| i001 | 22×17 | solved |
| i002 | 23×20 | solved |
| i003 | 30×24 | solved |
| i004 | 26×21 | solved |
| i005 | 44×43 | solved |
| i006 | 49×40 | solved |
| i007 | 61×66 | unsolved (near-blank after line solving) |
| i008 | 60×67 | unsolved |
| i009 | 65×69 | unsolved |
| i010 | 65×68 | unsolved |

Score **600,000** (6 × 1,000,000 per instance, 10/10 answered, gate passed),
vs the house baseline line-guess 1.0.0 at **200,000** on the same set.
Total runtime on the practice set: ~3 s (limit 60 s). Two runs produce
byte-identical `solution.txt` files (verified by sha256).
