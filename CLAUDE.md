# cubefield

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for frankyu77/cubefield, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Git conventions
- Branch names: `<issue#>-<short-slug>`, e.g. `2-project-setup`, `5-run-flow`.
- When implementing the whole spec with implement-spec, use one integration branch `1-driftfield-v1`; all its commits share that prefix.
- Commit messages: `<branch-name>: <summary of changes>`, e.g. `5-run-flow: add crash screen and instant restart`.
- Never commit directly to main; merge via PR.

## Testing
- Run before every ship: `npm test` (Vitest; tests live beside the code as `*.test.ts`), `npm run typecheck`, `npm run build`.
- The simulation in `src/sim/` is tested only through its public interface (`createRun`, `step`, `cellAt`, `cubeAt`, `pathHitsCube`, and `stageAt` once it exists). The game loop's fixed-step clock in `src/game/` is tested through `createFixedClock`. Rendering, input and screens are checked by playing.
- Expected values come from independent sources (hand-worked numbers, literal coordinates), never by recomputing what the code does.
