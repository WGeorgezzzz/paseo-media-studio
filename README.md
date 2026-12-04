# Media Studio for Paseo

A zero-runtime-dependency [Paseo](https://paseo.sh) plugin that adds rich workspace previews for **video, audio, PDF, Word (`.docx`), PowerPoint (`.pptx`), spreadsheets (`.xlsx`, `.csv`, `.tsv`), interactive HTML, 3D meshes & point clouds (`.glb`, `.gltf`, `.obj`, `.stl`, `.ply`), and extended images (`.avif`, `.bmp`, `.ico`)**, plus an 8-category **Workspace Media Gallery**.

## Features

- **Video Player** (`.mp4`, `.webm`, `.mov`, `.m4v`, `.ogv`, `.mkv`): 0.25x-2x playback speed, loop toggle, `±1` frame stepping, PNG frame snapshot export, resolution/duration info, and download.
- **Audio Player** (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`): speed controls, loop toggle, metadata, and download.
- **PDF Viewer** (`.pdf`): native `DocumentFrame` rendering with external open and download actions.
- **Word Document Viewer** (`.docx`): zero-dependency OOXML parser rendering headings, paragraphs, lists, tables, and embedded images with in-document search.
- **PowerPoint Viewer** (`.pptx`): slide-by-slide and overview modes with bullet lists, tables, embedded images, and speaker notes.
- **Spreadsheet & Table Viewer** (`.xlsx`, `.csv`, `.tsv`): multi-sheet tabs for Excel, sticky headers, numeric-aware sorting, row search, and click-to-copy cell inspector.
- **Interactive HTML Preview** (`.html`, `.htm`): preview/source toggle, script sandbox switch, and large single-file report support.
- **Self-Contained WebGL 3D Viewer** (`.glb`, `.gltf`, `.obj`, `.stl`, `.ply`): orbit, pan, zoom, solid/wireframe/point-cloud rendering, ground grid & axes, camera presets, and vertex/triangle/bounds info with no external CDN requests.
- **Workspace Media Gallery**: open via Explorer tab, Command Center (`Open Media Gallery`), or `/media` slash command. Time-budgeted concurrent scanning across 8 media categories with subdirectory scoping, search, and one-click side-pane preview.
- **Bilingual UI**: automatic English and Simplified Chinese (`zh-CN`) localization via Paseo's plugin translation API.

## Installation

Install directly from GitHub:

```bash
paseo plugin add github:WGeorgezzzz/paseo-media-studio
```

Or from the Paseo Plugin Registry once listed:

```bash
paseo plugin add WGeorgezzzz/media-studio
```

## Development

```bash
npm install
npm run typecheck
```

## Privacy & Security

- Zero runtime dependencies and zero external network requests.
- All file reads are strictly scoped to the active Paseo workspace root after resolving real paths.
- Read-only: never writes, edits, or deletes workspace files.

## License

MIT
