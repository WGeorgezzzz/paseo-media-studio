import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  DocxFilePanel,
  HtmlFilePanel,
  PptxFilePanel,
  TableFilePanel,
} from "./client/doc-panels";
import { messages } from "./client/i18n";
import {
  AudioFilePanel,
  ExtraImageFilePanel,
  MediaGalleryPanel,
  Model3DFilePanel,
  PdfFilePanel,
  VideoFilePanel,
} from "./client/panels";
import {
  AUDIO_EXTENSIONS,
  DOCX_EXTENSIONS,
  EXTRA_IMAGE_EXTENSIONS,
  HTML_EXTENSIONS,
  MODEL3D_EXTENSIONS,
  PDF_EXTENSIONS,
  PPTX_EXTENSIONS,
  TABLE_EXTENSIONS,
  VIDEO_EXTENSIONS,
} from "./shared/media";

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addFilePanel({
      id: "video-preview",
      title: messages.message("panels.video"),
      icon: "Film",
      files: { extensions: VIDEO_EXTENSIONS },
      Component: VideoFilePanel,
    }),
    client.addFilePanel({
      id: "audio-preview",
      title: messages.message("panels.audio"),
      icon: "Music",
      files: { extensions: AUDIO_EXTENSIONS },
      Component: AudioFilePanel,
    }),
    client.addFilePanel({
      id: "pdf-preview",
      title: messages.message("panels.pdf"),
      icon: "FileText",
      files: { extensions: PDF_EXTENSIONS },
      Component: PdfFilePanel,
    }),
    client.addFilePanel({
      id: "docx-preview",
      title: messages.message("panels.docx"),
      icon: "BookOpen",
      files: { extensions: DOCX_EXTENSIONS },
      Component: DocxFilePanel,
    }),
    client.addFilePanel({
      id: "pptx-preview",
      title: messages.message("panels.pptx"),
      icon: "Presentation",
      files: { extensions: PPTX_EXTENSIONS },
      Component: PptxFilePanel,
    }),
    client.addFilePanel({
      id: "table-preview",
      title: messages.message("panels.table"),
      icon: "Table",
      files: { extensions: TABLE_EXTENSIONS },
      Component: TableFilePanel,
    }),
    client.addFilePanel({
      id: "html-preview",
      title: messages.message("panels.html"),
      icon: "Globe",
      files: { extensions: HTML_EXTENSIONS },
      Component: HtmlFilePanel,
    }),
    client.addFilePanel({
      id: "model-3d-preview",
      title: messages.message("panels.model3d"),
      icon: "Box",
      files: { extensions: MODEL3D_EXTENSIONS },
      Component: Model3DFilePanel,
    }),
    client.addFilePanel({
      id: "image-extra-preview",
      title: messages.message("panels.imageExtra"),
      icon: "Image",
      files: { extensions: EXTRA_IMAGE_EXTENSIONS },
      Component: ExtraImageFilePanel,
    }),
    client.addWorkspacePanel({
      id: "media-gallery",
      title: messages.message("panels.gallery"),
      icon: "Images",
      locations: ["workspace", "explorer"],
      Component: MediaGalleryPanel,
    }),
    client.addCommandCenterItem({
      id: "open-media-gallery",
      title: messages.message("commands.openGallery"),
      icon: "Images",
      keywords: [
        "media",
        "gallery",
        "studio",
        "preview",
        "video",
        "audio",
        "image",
        "pdf",
        "docx",
        "word",
        "pptx",
        "ppt",
        "xlsx",
        "excel",
        "csv",
        "table",
        "html",
        "3d",
        "glb",
        "ply",
        "stl",
      ],
      context: "workspace",
      onSelect({ workspaceLayout }) {
        workspaceLayout.open({ panelId: "media-gallery" });
      },
    }),
    client.addSlashCommand({
      name: "media",
      description: messages.message("commands.slashDescription"),
      argumentHint: "",
      context: "workspace",
      onSubmit({ workspaceLayout }) {
        workspaceLayout.open({ panelId: "media-gallery" });
      },
    }),
  ];

  return () => {
    for (const dispose of cleanups) {
      void dispose();
    }
  };
}
