# Autocatalytic Network

An interactive exploration of random catalytic reaction networks and chemical complexity, adapted from EvoStevo's original ASP.NET application. Runs entirely in the visitor's browser using HTML, CSS, JavaScript, and Canvas. No runtime dependencies, API keys, database, installation, or backend service.

## Run locally

Use Node.js 20 or newer. There are no packages to install.

```sh
npm start
```

Open the printed address, normally `http://127.0.0.1:4173/`. Serve the files over HTTP; opening `index.html` as a `file:` URL is not supported because browsers restrict JavaScript modules.

```sh
npm test
node scripts/check-site.mjs
```

## Publish on GitHub Pages

Only `public/` is published. The checked-in GitHub Actions workflow runs model tests and asset checks before deploying. In repository **Settings → Pages → Build and deployment**, select **GitHub Actions** as the source, then run the workflow or push to `main`. The website uses relative asset paths and works beneath a repository URL or a custom domain. No build command or npm installation is required.

The original ASP.NET application, compiled assemblies, and publish credentials are deliberately outside this repository. The site does not call them. The local preview server is for development only and is not required by the deployed website.

## Preserved mechanics

`public/js/model.js` ports `CatalyticNetwork.Set`, `Chemical`, and `Reaction`. A classic seeded .NET `System.Random` implementation preserves the original random sample order. Seeded experiments reproduce the same complete chemical lists, history, reactions, catalysts, reaction order, realization flags, and status calculations as the supplied legacy DLL for the recorded cases.

Important original behaviors are retained:

- Food chemicals are all binary strings of lengths 1 through the chosen maximum.
- Every candidate joining/splitting reaction receives an independent probability draw. A catalyst is selected by rejection sampling from existing chemical entries, excluding both fragments and their concatenation.
- Reactions are considered duplicates by their chemical sides, ignoring catalysts and side ordering. The original comparison semantics are retained.
- Each generation realizes all pending reactions and adds missing chemicals from either side. Chemicals are not consumed. New reactions are sampled before new entries are appended to the existing chemical list.
- The same chemical can be added several times in one generation; history contains distinct species. Duplicate entries affect subsequent random sampling and are intentionally retained.
- The original `IsAutocatalytic` indicator only checks that each historical species occurs on some reaction side. It is labeled and explained as a **legacy test**, not a proof of a formal autocatalytic set.
- `AnyUnrealized` tests for an unperformed reaction, not necessarily an unseen chemical.
- The website's original pre-step growth limit is retained: advancement is allowed with at most 40 entries; an entire generation can take the count above 40.

The original growth button could be clicked after all reactions were realized. This interface disables it because such clicks do not change the network.

## Deliberate safety and presentation changes

- Food length is restricted to 2–4. With length 1, the original rejection sampler can loop forever when no catalyst satisfies its exclusions. Probability must be finite and within 0–1. Seeds are integers within 0–2147483647.
- A computation budget of 20 million accounted operations, 5,000 reactions, 5,000 chemical entries, and a maximum chemical length of 128 bounds each construction/advance operation. A rejected advance does not change the network or RNG state. These are browser safeguards rather than chemical rules.
- The graph shows the first 120 reactions plus historical species; a visible notice appears when it is a subset. Statistics, the chemical selector, and the searchable, paginated table use the full computed state. Layout changes never affect the simulation.
- Nodes and edges are created synchronously from one consistent state, eliminating the old data-loading race. Graph resize, pointer interactions, keyboard pan/zoom, reduced motion, and text access to network contents are supported.
- Layout settles automatically and stops when the page is hidden. Pause changes layout only, not chemical state. There is no continuous simulation/autoplay.

## Verification provenance

`tests/legacy-fixtures.json` contains independent snapshots captured by executing the original `CatalyticNetwork.dll` with seeded `System.Random`. Its SHA-256 is recorded in the fixture. The original DLL is not included or needed to run the tests.

To regenerate fixtures on a machine with the original DLL and PowerShell 7:

```powershell
./scripts/capture-legacy.ps1 -AssemblyPath 'path/to/CatalyticNetwork.dll'
```

The fixture suite covers ten experiments across food lengths 2–4, probabilities 0–1, several seeds including the maximum allowed seed, and up to three generations per experiment (stopping at the legacy growth limit or when no pending reactions remain). Additional tests check unsafe inputs, duplicates, settled networks, growth limits, complete rollback on budget exhaustion, and the preview server's public-file boundary. There are 17 tests in total.

## Project structure

```text
public/                 Deployable website only
  js/model.js           Pure, deterministic simulation
  js/graph.js           Canvas visualization and layout
  js/app.js             Interface and accessible text views
scripts/                Local preview, static checks, fixture capture
tests/                  Independent legacy snapshots and model tests
.github/workflows/      Verification and GitHub Pages deployment
```

## Scientific context

Inspired by Farmer, Kauffman, and Packard's *Autocatalytic replication of polymers* and Kauffman's *At Home in the Universe*. The original model is an exploratory network construction, not a simulation of chemical concentrations, energy, spatial interactions, or a formal autocatalytic-set detection algorithm. Scientific changes should be separately versioned and tested rather than folded silently into this port.

## Publication and reuse

This adaptation retains the original simulation's purpose and mechanics. A public source repository does not itself grant an open-source license; no new license has been assigned without the owner's choice.
