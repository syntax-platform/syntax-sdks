> [!IMPORTANT]
> **Retired on 2026-12-11.** This repository is archived and read-only. The course format, its checker, the checked edits and the CLI now live in [syntax-platform/syntax-course](https://github.com/syntax-platform/syntax-course), which Syntax depends on. Nothing here was deleted: the history stays readable, and the drawing workspace work that was in progress is saved on the branch [`wip/draw-workspace-2026-12-11`](https://github.com/syntax-platform/syntax-sdks/tree/wip/draw-workspace-2026-12-11). The drawing and maths pieces move across when the course core needs them, with this history noted.

<h1 align="center">Syntax SDKs</h1>

<p align="center">Official libraries, CLI, Vite plugin, and Storybook for building courses and mods on <a href="https://github.com/syntax-platform/syntax">Syntax</a>.</p>

<p align="center">
  <a href="https://syntax-platform.github.io/syntax/"><img src="https://img.shields.io/badge/Launch_Syntax-456dff?style=for-the-badge" alt="Launch Syntax" /></a>
  <a href="https://syntax-platform.github.io/syntax-sdks/"><img src="https://img.shields.io/badge/Storybook-1c1c1c?style=for-the-badge&logo=storybook&logoColor=white" alt="Storybook" /></a>
  <a href="https://github.com/syntax-platform/syntax"><img src="https://img.shields.io/badge/Core_App-141414?style=for-the-badge&logo=github&logoColor=white" alt="Core App" /></a>
  <a href="https://github.com/syntax-platform/syntax-official-extensions"><img src="https://img.shields.io/badge/Official_Extensions-141414?style=for-the-badge&logo=github&logoColor=white" alt="Official Extensions" /></a>
  <a href="https://syntax-platform.github.io/syntax-community/"><img src="https://img.shields.io/badge/Community_Hub-141414?style=for-the-badge" alt="Community Hub" /></a>
</p>

## Packages

| Package | Purpose |
| :--- | :--- |
| `@syntax/sdk` | Mod manifest v3 schema, lifecycle context, cross-mod services, UI slots (`<SyntaxSlot />`), and host hooks |
| `@syntax/ui` | Subject-neutral learning UI components, Sema companion, and zero-dependency `<WalkthroughPlayer />` |
| `@syntax/ui/math` | Interactive `<BrilliantGraph />`, `<MathText />`, `<MathInput />`, and zero-eval math parser/grader |
| `@syntax/draw` | Drawing canvas (`<DrawCanvas />`, `<DrawWorkspace />`, `<SplitPane />`) built on `perfect-freehand` |
| `@syntax/vite-plugin` | Vite plugin (`syntaxMod()`) for multi-file `.syntax` bundles and live SSE dev reload |
| `@syntax/cli` | Authoring CLI (`create`, `dev`, `pack`, `check`) built over `@syntax/cli/api` |

## Development

```bash
git clone https://github.com/syntax-platform/syntax-sdks.git
cd syntax-sdks
npm ci
npm run build
npm test
```

Run the component catalog with `npm run storybook`. Its browser checks use Chromium.

```sh
npx playwright install chromium
npm --workspace apps/storybook run test:browser
```

To exercise the CLI with local packages, run `npm run pack:release` and use those tarballs for the starter.

```sh
node packages/cli/dist/cli.js create ../geometry-lab --sdk-tarballs ./release-tarballs
```

Run `npm run measure:draw` after building the packages to measure the drawing JavaScript and CSS gzip sizes.

### Workspace scripts

- `npm run build`: Build all workspace packages.
- `npm run typecheck`: Type-check all workspace packages.
- `npm run test`: Run workspace test suites.
- `npm run storybook`: Start the local component Storybook.
- `npm run pack:release`: Pack release archives for distribution.

## Ecosystem

| Repository | Purpose |
| :--- | :--- |
| [`syntax`](https://github.com/syntax-platform/syntax) | Core web workspace, shell, Clerk sync, Library, Mods manager, and rolling docs |
| [`syntax-sdks`](https://github.com/syntax-platform/syntax-sdks) | Official SDK and library monorepo |
| [`syntax-official-extensions`](https://github.com/syntax-platform/syntax-official-extensions) | First-party courses and mods built with `syntax-sdks` |
| [`syntax-community`](https://github.com/syntax-platform/syntax-community) | Community discovery catalog |
| [`syntax-dev`](https://github.com/syntax-platform/syntax-dev) / [`syntax-beta`](https://github.com/syntax-platform/syntax-beta) / [`syntax-infra`](https://github.com/syntax-platform/syntax-infra) | Deployment targets for Nightly/Dev, Beta, and PR previews |

## License

MIT.
