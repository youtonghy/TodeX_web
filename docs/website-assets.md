# Website assets and content

- Website: `/`; existing workbench: `/app`.
- Content sources: `../README.md`, `../TodeX_desktop/README.md`, `../TodeX_backend/README.md`, and this project's README.
- Design: built entirely from BoardUI (the workbench's design system): its components, type ramp, surfaces and semantic color tokens, with the accent scale retinted to the terracotta brand color. The section order and copy carry over from the earlier sky-themed design.
- Brand: existing `src/renderer/assets/brand/t-icon-light.png`.
- Agent marks: the existing `ProviderIcon` and locally installed `@lobehub/icons-static-svg` assets.
- The workbench preview is the real workbench (`/demo`) on the desktop's demo fixtures, explicitly labeled on the page as a demo with sample data.
- Download catalog: fetched live from GitHub Releases by the Node server at `GET /api/releases` (10-minute cache, stale fallback, optional `GITHUB_TOKEN` for higher rate limits). Visitors never call the GitHub API. Historical versions and actual file names are retained.
