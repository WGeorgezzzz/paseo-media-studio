Media Studio adds file preview panels and a workspace media gallery to Paseo for video, audio, PDF, Word, PowerPoint, spreadsheets, CSV/TSV tables, HTML, 3D meshes and point clouds, and extended image formats.

## How it works

Opening a supported file from the workspace explorer or a chat file link renders it in a matching file panel. For binary Office formats (DOCX, XLSX, PPTX) and workspace gallery scanning, the server component reads files directly inside the active workspace directory using Node's built-in `zlib` module with no external runtime packages or network requests. The 3D viewer parses geometry and renders via an embedded WebGL renderer without loading external scripts or CDNs.

## Setup

No accounts, API keys, or external tools are required. Media Studio requires Paseo 0.19.0 or newer and works on macOS, Linux, and Windows daemons. Interactive HTML, video, audio, table sorting, and WebGL 3D rendering run on web and desktop clients; PDF viewing, document reading, and workspace gallery browsing work across desktop, web, and mobile clients.

## Capabilities and limits

- Video panel (`.mp4`, `.webm`, `.mov`, `.m4v`, `.ogv`, `.mkv`): HTTP Range streaming on local desktop/web hosts with pure-JS virtual MP4 faststart (`moov` relocation in memory for instant startup on non-faststart MP4s), optional cached 720p smooth preview toggle when `ffmpeg` is installed locally, playback speed from 0.25x to 2x, loop toggle, single-frame stepping, PNG frame capture, and download.
- Audio panel (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.opus`): playback speed, loop toggle, duration display, and download.
- PDF panel (`.pdf`): renders through Paseo's `DocumentFrame` with external open and download actions.
- Word panel (`.docx`): displays headings, paragraphs, bullet lists, tables, and embedded images with in-document text filtering.
- PowerPoint panel (`.pptx`): displays slide titles, bullet text, tables, embedded images, and speaker notes in single-slide or overview mode.
- Table panel (`.xlsx`, `.csv`, `.tsv`): multi-sheet switching for XLSX, sticky headers, column sorting, row filtering, and click-to-copy cell inspection.
- HTML panel (`.html`, `.htm`): sandboxed preview and source toggle, scripts disabled by default with an opt-in Scripts toggle, and large-file support via `srcDoc`.
- 3D viewer (`.glb`, `.gltf`, `.obj`, `.stl`, `.ply`): orbit, pan, zoom, solid/wireframe/point-cloud modes, ground grid, camera presets, and vertex/triangle statistics. Supports binary and ASCII STL/PLY, vertex colors, and 3D Gaussian Splatting SH0 point-cloud colors.
- Extended image panel (`.avif`, `.bmp`, `.ico`): zoom levels and transparency checkerboard toggle.
- Workspace Media Gallery: available in workspace tabs and the Explorer sidebar, via Command Center, or with `/media`. Scans up to 1,200 recent files within a 1.2-second time budget across 8 categories (images, video, audio, PDF, documents, tables, HTML, 3D) with breadcrumb folder navigation, subdirectory browsing, search, and sorting.
- Open Folder action: every preview panel and the gallery header include an Open Folder button that reveals the file or directory in the host OS file manager (Explorer on Windows, Finder on macOS, `xdg-open` on desktop Linux) without invoking a shell, or copies the resolved directory path on headless hosts.

## Data access and limitations

- The plugin only reads files inside the active workspace directory after verifying real paths against the workspace root. For local desktop/web clients, video and audio playback starts a temporary `127.0.0.1`-only HTTP Range server on an OS-assigned ephemeral port with random per-file tokens (automatically closed when the plugin unloads) and falls back to Paseo's built-in file URL on remote clients. If `ffmpeg` is already installed on the host, the plugin can optionally invoke it (without a shell) to cache 360px JPEG video thumbnails and user-requested 720p previews in the OS temp directory. The Open Folder action launches the native OS file manager only when clicked by the user and only for verified workspace paths. The plugin never modifies or deletes workspace files, sends no data to external servers, and downloads no software at runtime.
- In the HTML panel, scripts are disabled by default (`sandbox=""`). Turning on the Scripts toggle (`allow-scripts allow-forms allow-popups`, without `allow-same-origin`) allows the previewed HTML page itself to run scripts and load or send requests to external URLs referenced by that page.
- Gallery image thumbnails inline files up to 1.5 MiB. XLSX sheets cap preview display at 800 rows per sheet (up to 20 sheets), DOCX caps at 600 blocks, and 3D previews downsample point clouds above 350,000 points or meshes above 400,000 triangles to maintain interactive frame rates.
- External `.bin` buffer references in split `.gltf` files are not fetched; use self-contained `.glb` or embedded-buffer `.gltf` files.
- On mobile clients, video, audio, and WebGL 3D panels show metadata and fall back to external open or card views where browser media/WebGL elements are unavailable.
