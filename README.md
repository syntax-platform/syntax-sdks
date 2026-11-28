# Syntax Kit

Official libraries, developer CLI, Vite plugin, and component Storybook for building courses and mods on [Syntax](https://github.com/syntax-platform/syntax).

## Packages

- `@syntax/sdk`: Mod manifest v3 schema, lifecycle context, cross-mod services, UI slots (`<SyntaxSlot />`), and host hooks.
- `@syntax/ui`: Subject-neutral Brilliant-grade learning UI, Sema companion, and zero-dependency interactive `<WalkthroughPlayer />`.
- `@syntax/ui/math`: Physics-driven interactive `<BrilliantGraph />`, `<MathText />`, `<MathInput />`, and zero-eval math parser/grader.
- `@syntax/draw`: Lightweight, extensible drawing canvas (`<DrawCanvas />`, `<DrawWorkspace />`, `<SplitPane />`) built on `perfect-freehand`.
- `@syntax/vite-plugin`: Vite plugin (`syntaxMod()`) for multi-file `.syntax` bundles and live SSE dev reload.
- `@syntax/cli`: Authoring CLI (`create`, `dev`, `pack`, `check`) built over pure programmatic `@syntax/cli/api`.
