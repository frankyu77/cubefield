# Driftfield

An endless arcade game: steer a ship sideways through a field of cubes streaming toward you, at a speed that rises to a top speed of 100 by 6000 units.

```sh
npm install
npm run dev        # local dev server, with dev mode on
npm test           # unit tests
npm run typecheck  # TypeScript type check
npm run build      # production build into dist/
npm run bot        # headless bot that measures how playable each stage is
npm run test:fairness  # checks the field leaves a way through (1,000 seeds and each stage)
npm run calibrate      # finds the highest fair density; the fairness ceiling is one step below
```

Dev mode is on under `npm run dev`, or on any build with `?dev=1` in the URL. Keys 1–6 restart the run just before that stage on the same seed, N picks a new seed, and a readout shows the stage, distance, speed, density, seed and a per-stage tally.

Pull requests run the tests, type check and build in CI. Pushes to `main` also deploy to GitHub Pages. See `GLOSSARY.md` and `docs/adr/` for the design.
