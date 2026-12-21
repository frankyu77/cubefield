# Driftfield

An endless arcade game: steer a ship sideways through a field of cubes streaming toward you, at a speed that keeps rising.

```sh
npm install
npm run dev        # local dev server
npm test           # unit tests
npm run typecheck  # TypeScript type check
npm run build      # production build into dist/
```

Pull requests run the tests, type check and build in CI. Pushes to `main` also deploy to GitHub Pages. See `GLOSSARY.md` and `docs/adr/` for the design.
