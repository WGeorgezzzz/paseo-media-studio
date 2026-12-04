import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginFile,
  type PluginFilePanelProps,
  type PluginWorkspacePanelProps,
  useFileBytes,
  useFileUrl,
  useRpc,
  useTranslation,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import {
  copyText,
  DocumentFrame,
  Icon,
  Loading,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import {
  formatBytes,
  formatDuration,
  getMediaStreamRpc,
  listWorkspaceMediaRpc,
  type MediaItem,
  type MediaKind,
  readMediaThumbRpc,
  readVideoThumbRpc,
  revealInFolderRpc,
} from "../shared/media";
import { messages } from "./i18n";
import { parse3DModel } from "./mesh-parsers";
import {
  downloadUrl,
  isLocalBrowserHost,
  isWebPlatform,
  openExternalUrl,
  type RenderMode3D,
  Web3DView,
  WebAudioView,
  WebExtraImageView,
  WebGalleryThumb,
  WebVideoView,
} from "./web";

// ---------------- Local Loopback Range Streaming Hook (with Blob Fallback) ----------------

type LocalMediaTransport = "local-range" | "local-720p" | "blob";

type LocalMediaUrlState =
  | { status: "loading" }
  | {
      status: "ready";
      url: string;
      downloadUrl: string;
      mode: LocalMediaTransport;
      canToggle720p: boolean;
    }
  | { status: "error"; message: string };

function useStreamingMediaUrl(
  file: PluginFile,
  workspaceId: string,
  quality: "original" | "720p" = "original",
): {
  state: LocalMediaUrlState;
  fallbackNext: () => "downgraded-quality" | "fallback" | "exhausted";
} {
  const workspaceDir = useWorkspace(workspaceId, (w) => w.directory);
  const getMediaStream = useRpc(getMediaStreamRpc);
  const [forceBlob, setForceBlob] = useState(false);
  const [proxyFailed, setProxyFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<LocalMediaUrlState>({ status: "loading" });

  useEffect(() => {
    setForceBlob(false);
    setProxyFailed(false);
    setVersion(0);
  }, [file]);

  useEffect(() => {
    setProxyFailed(false);
  }, [quality]);

  useEffect(() => {
    return file.watch((ev) => {
      if (ev.type === "deleted") {
        setState({ status: "error", message: "The file was deleted on disk." });
      } else {
        setVersion((v) => v + 1);
      }
    });
  }, [file]);

  useEffect(() => {
    let active = true;
    setState({ status: "loading" });

    const load = async () => {
      const want720p = quality === "720p" && !proxyFailed;
      const qBust = version > 0 ? `?v=${version}` : "";

      if (!forceBlob && isLocalBrowserHost() && workspaceDir) {
        try {
          const info = await getMediaStream({ workspaceDir, filePath: file.path });
          if (!active) return;
          const use720 = want720p && Boolean(info.preview720Url);
          setState({
            status: "ready",
            url: `${use720 ? info.preview720Url! : info.localUrl}${qBust}`,
            downloadUrl: `${info.localUrl}${qBust}`,
            mode: use720 ? "local-720p" : "local-range",
            canToggle720p: info.hasFfmpeg,
          });
          return;
        } catch {
          if (!active) return;
          // Fall back to Paseo file.url()
        }
      }

      try {
        const blobUrl = await file.url();
        if (!active) return;
        setState({
          status: "ready",
          url: blobUrl,
          downloadUrl: blobUrl,
          mode: "blob",
          canToggle720p: false,
        });
      } catch (err) {
        if (!active) return;
        setState({
          status: "error",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [file, workspaceDir, quality, forceBlob, proxyFailed, version, getMediaStream]);

  const fallbackNext = useCallback((): "downgraded-quality" | "fallback" | "exhausted" => {
    if (quality === "720p" && !proxyFailed) {
      setProxyFailed(true);
      return "downgraded-quality";
    }
    if (!forceBlob) {
      setForceBlob(true);
      return "fallback";
    }
    return "exhausted";
  }, [quality, proxyFailed, forceBlob]);

  return { state, fallbackNext };
}

// ---------------- Shared UI Primitives ----------------

export function PillButton({
  label,
  icon,
  active,
  onPress,
  theme,
  compact,
}: {
  label?: string;
  icon?: string;
  active?: boolean;
  onPress: () => void;
  theme: PluginTheme;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? icon ?? "Action"}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: compact ? 8 : 10,
        paddingVertical: 5,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: active ? theme.colors.accent : theme.colors.border,
        backgroundColor: active ? theme.colors.accent : theme.colors.surface2,
      }}
    >
      {icon ? (
        <Icon
          name={icon}
          size={13}
          color={active ? theme.colors.accentForeground : theme.colors.foreground}
        />
      ) : null}
      {label ? (
        <Text
          numberOfLines={1}
          style={{
            fontSize: 12,
            fontWeight: active ? "600" : "500",
            color: active ? theme.colors.accentForeground : theme.colors.foreground,
          }}
        >
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function PanelHeader({
  title,
  meta,
  badge,
  theme,
  compact,
  children,
}: {
  title: string;
  meta: string;
  badge?: string;
  theme: PluginTheme;
  compact: boolean;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        rowGap: 8,
        columnGap: 12,
        paddingHorizontal: compact ? 10 : 14,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          flexGrow: 1,
          flexShrink: 1,
          minWidth: 220,
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            color: theme.colors.foreground,
            fontSize: 13,
            fontWeight: "600",
            flexShrink: 1,
          }}
        >
          {title}
        </Text>
        {badge ? (
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 4,
              backgroundColor: theme.colors.surface2,
              borderWidth: 1,
              borderColor: theme.colors.border,
              flexShrink: 0,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "600", color: theme.colors.foregroundMuted }}>
              {badge}
            </Text>
          </View>
        ) : null}
        {meta ? (
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.foregroundMuted, fontSize: 12, flexShrink: 1 }}
          >
            {meta}
          </Text>
        ) : null}
      </View>
      {children ? (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            maxWidth: "100%",
            flexShrink: 1,
          }}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

export function ErrorBox({ message, theme }: { message: string; theme: PluginTheme }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 }}>
      <Icon name="AlertCircle" size={28} color={theme.colors.statusDanger} />
      <Text style={{ color: theme.colors.statusDanger, fontSize: 13, textAlign: "center" }}>
        {message}
      </Text>
    </View>
  );
}

export function RevealFolderButton({
  workspaceId,
  targetPath,
  theme,
  compact,
}: {
  workspaceId: string;
  targetPath?: string;
  theme: PluginTheme;
  compact?: boolean;
}) {
  const { t } = useTranslation(messages);
  const workspaceDir = useWorkspace(workspaceId, (w) => w.directory);
  const reveal = useRpc(revealInFolderRpc);
  const toast = useToast();

  if (!workspaceDir) return null;

  return (
    <PillButton
      label={t("common.openFolder")}
      icon="FolderOpen"
      theme={theme}
      compact={compact}
      onPress={() => {
        void reveal({ workspaceDir, targetPath })
          .then(async (res) => {
            if (res.opened) {
              toast.show(t("common.openedFolder", { path: res.path }), { variant: "success" });
            } else {
              await copyText(res.path).catch(() => {});
              toast.show(
                t("common.copiedFolderPath", {
                  reason: res.message ?? "Headless host.",
                  path: res.path,
                }),
                { variant: "info" },
              );
            }
          })
          .catch((err) => {
            toast.error(err instanceof Error ? err.message : t("common.openFolderFailed"));
          });
      }}
    />
  );
}

// ---------------- 1. Video File Panel ----------------

const VIDEO_RATES = [0.25, 0.5, 1, 1.5, 2] as const;

export function VideoFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const toast = useToast();
  const [quality, setQuality] = useState<"original" | "720p">("original");
  const { state: urlState, fallbackNext } = useStreamingMediaUrl(file, workspaceId, quality);
  const [rateIdx, setRateIdx] = useState(2);
  const [loop, setLoop] = useState(false);
  const [meta, setMeta] = useState<{ width: number; height: number; duration: number } | null>(null);
  const [curTime, setCurTime] = useState(0);
  const [resumeSeek, setResumeSeek] = useState(0);
  const controlRef = useRef<{
    stepFrame: (delta: number) => void;
    captureFrame: () => void;
    togglePlay: () => void;
  } | null>(null);

  useEffect(() => {
    setQuality("original");
    setCurTime(0);
    setResumeSeek(0);
    setMeta(null);
  }, [file]);

  const rate = VIDEO_RATES[rateIdx];

  const metaLine = useMemo(() => {
    const parts: string[] = [formatBytes(file.size)];
    if (meta && meta.width > 0 && meta.height > 0) parts.push(`${meta.width}×${meta.height}`);
    if (meta && meta.duration > 0) parts.push(`${formatDuration(curTime)} / ${formatDuration(meta.duration)}`);
    return parts.join(" · ");
  }, [file.size, meta, curTime]);

  const is720pActive = urlState.status === "ready" && urlState.mode === "local-720p";
  const badgeText =
    urlState.status === "ready"
      ? urlState.mode === "local-720p"
        ? t("video.badge720p")
        : urlState.mode === "local-range"
          ? t("video.badgeLocalRange")
          : file.extension.toUpperCase()
      : file.extension.toUpperCase();

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader
        title={file.name}
        meta={metaLine}
        badge={badgeText}
        theme={theme}
        compact={layout.compact}
      >
        {urlState.status === "ready" && urlState.canToggle720p && isWebPlatform() ? (
          <PillButton
            label={is720pActive ? t("video.quality720p") : t("video.qualityOriginal")}
            icon={is720pActive ? "Zap" : "Sparkles"}
            active={is720pActive}
            onPress={() => {
              setResumeSeek(curTime);
              setQuality((q) => (q === "original" ? "720p" : "original"));
            }}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
        <PillButton
          label={`${rate}x`}
          icon="Gauge"
          onPress={() => setRateIdx((i) => (i + 1) % VIDEO_RATES.length)}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.loop")}
          icon="Repeat"
          active={loop}
          onPress={() => setLoop((v) => !v)}
          theme={theme}
          compact={layout.compact}
        />
        {isWebPlatform() ? (
          <>
            <PillButton
              label={t("video.stepBack")}
              icon="StepBack"
              onPress={() => controlRef.current?.stepFrame(-1)}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("video.stepForward")}
              icon="StepForward"
              onPress={() => controlRef.current?.stepFrame(1)}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("video.snapshot")}
              icon="Camera"
              onPress={() => controlRef.current?.captureFrame()}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        {urlState.status === "ready" ? (
          <PillButton
            label={t("common.download")}
            icon="Download"
            onPress={() => downloadUrl(urlState.downloadUrl, file.name)}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
      </PanelHeader>

      <View style={{ flex: 1, minHeight: 0, padding: layout.compact ? 8 : 12 }}>
        {urlState.status === "loading" ? (
          <Loading />
        ) : urlState.status === "error" ? (
          <ErrorBox message={urlState.message} theme={theme} />
        ) : isWebPlatform() ? (
          <WebVideoView
            src={urlState.url}
            fileName={file.name}
            theme={theme}
            playbackRate={rate}
            loop={loop}
            initialSeek={resumeSeek}
            loadingLabel={is720pActive ? t("video.generating720p") : t("video.buffering")}
            controlRef={controlRef}
            onMeta={setMeta}
            onTimeUpdate={setCurTime}
            onError={() => {
              const res = fallbackNext();
              if (res === "downgraded-quality") {
                setQuality("original");
                toast.show(t("video.fallbackOriginal"), { variant: "info" });
              }
            }}
          />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20 }}>
            <Icon name="Film" size={36} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              {file.name}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
              {t("video.mobileFallback")}
            </Text>
            <PillButton
              label={t("common.openExternal")}
              icon="ExternalLink"
              active
              onPress={() => void openExternalUrl(urlState.url)}
              theme={theme}
            />
          </View>
        )}
      </View>
    </View>
  );
}

// ---------------- 2. Audio File Panel ----------------

const AUDIO_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export function AudioFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const { state: urlState, fallbackNext } = useStreamingMediaUrl(file, workspaceId);
  const [rateIdx, setRateIdx] = useState(1);
  const [loop, setLoop] = useState(false);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const rate = AUDIO_RATES[rateIdx];

  const metaLine = `${file.extension.toUpperCase()} · ${formatBytes(file.size)}${
    duration > 0 ? ` · ${formatDuration(duration)}` : ""
  }`;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader
        title={file.name}
        meta={metaLine}
        badge={
          urlState.status === "ready" && urlState.mode === "local-range"
            ? t("video.badgeLocalRange")
            : file.extension.toUpperCase()
        }
        theme={theme}
        compact={layout.compact}
      >
        <PillButton
          label={`${rate}x`}
          icon="Gauge"
          onPress={() => setRateIdx((i) => (i + 1) % AUDIO_RATES.length)}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.loop")}
          icon="Repeat"
          active={loop}
          onPress={() => setLoop((v) => !v)}
          theme={theme}
          compact={layout.compact}
        />
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        {urlState.status === "ready" ? (
          <PillButton
            label={t("common.download")}
            icon="Download"
            onPress={() => downloadUrl(urlState.downloadUrl, file.name)}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
      </PanelHeader>

      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 18 }}>
        {urlState.status === "loading" ? (
          <Loading />
        ) : urlState.status === "error" ? (
          <ErrorBox message={urlState.message} theme={theme} />
        ) : (
          <>
            <View
              style={{
                width: 84,
                height: 84,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.colors.surface1,
                borderWidth: 1,
                borderColor: playing ? theme.colors.accent : theme.colors.border,
              }}
            >
              <Icon
                name={playing ? "Volume2" : "Music"}
                size={36}
                color={playing ? theme.colors.accent : theme.colors.foregroundMuted}
              />
            </View>
            <View style={{ alignItems: "center", gap: 4 }}>
              <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}>
                {file.name}
              </Text>
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
                {metaLine}
              </Text>
            </View>
            {isWebPlatform() ? (
              <WebAudioView
                src={urlState.url}
                theme={theme}
                playbackRate={rate}
                loop={loop}
                onMeta={(m) => setDuration(m.duration)}
                onPlayStateChange={setPlaying}
                onError={() => {
                  fallbackNext();
                }}
              />
            ) : (
              <PillButton
                label={t("audio.mobileOpen")}
                icon="ExternalLink"
                active
                onPress={() => void openExternalUrl(urlState.url)}
                theme={theme}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

// ---------------- 3. PDF File Panel ----------------

export function PdfFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const urlState = useFileUrl(file);

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader
        title={file.name}
        meta={`PDF · ${formatBytes(file.size)}`}
        badge="PDF"
        theme={theme}
        compact={layout.compact}
      >
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        {urlState.status === "ready" ? (
          <>
            <PillButton
              label={t("common.openWindow")}
              icon="ExternalLink"
              onPress={() => void openExternalUrl(urlState.url)}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("common.download")}
              icon="Download"
              onPress={() => downloadUrl(urlState.url, file.name)}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
      </PanelHeader>
      <View style={{ flex: 1, minHeight: 0 }}>
        {urlState.status === "loading" ? (
          <Loading />
        ) : urlState.status === "error" ? (
          <ErrorBox message={urlState.error.message} theme={theme} />
        ) : (
          <DocumentFrame url={urlState.url} testID="media-pdf-preview" />
        )}
      </View>
    </View>
  );
}

// ---------------- 4. 3D Model / Point Cloud File Panel ----------------

export function Model3DFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const bytesState = useFileBytes(file);
  const [mode, setMode] = useState<RenderMode3D>("solid");
  const [showGrid, setShowGrid] = useState(true);
  const cameraRef = useRef<{ setView: (preset: "iso" | "front" | "top" | "side") => void } | null>(null);

  const parsedResult = useMemo(() => {
    if (bytesState.status !== "ready") return null;
    try {
      return { ok: true as const, mesh: parse3DModel(bytesState.bytes, file.extension) };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }, [bytesState, file.extension]);

  useEffect(() => {
    if (parsedResult?.ok) {
      setMode(parsedResult.mesh.isPointCloud ? "points" : "solid");
    }
  }, [parsedResult]);

  const metaLine = useMemo(() => {
    if (!parsedResult?.ok) return `${file.extension.toUpperCase()} · ${formatBytes(file.size)}`;
    const m = parsedResult.mesh;
    const dx = (m.boundsMax[0] - m.boundsMin[0]).toFixed(2);
    const dy = (m.boundsMax[1] - m.boundsMin[1]).toFixed(2);
    const dz = (m.boundsMax[2] - m.boundsMin[2]).toFixed(2);
    const geom = m.isPointCloud
      ? t("model3d.pointsUnit", { value: m.vertexCount.toLocaleString() })
      : t("model3d.trisUnit", { value: m.triangleCount.toLocaleString() });
    return `${m.formatLabel} · ${geom} · ${dx}×${dy}×${dz} · ${formatBytes(file.size)}`;
  }, [parsedResult, file.extension, file.size, t]);

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader title={file.name} meta={metaLine} theme={theme} compact={layout.compact}>
        {parsedResult?.ok && !parsedResult.mesh.isPointCloud ? (
          <>
            <PillButton
              label={t("model3d.solid")}
              active={mode === "solid"}
              onPress={() => setMode("solid")}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("model3d.wireframe")}
              active={mode === "wireframe"}
              onPress={() => setMode("wireframe")}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("model3d.points")}
              active={mode === "points"}
              onPress={() => setMode("points")}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
        <PillButton
          label={t("model3d.grid")}
          icon="Grid3x3"
          active={showGrid}
          onPress={() => setShowGrid((v) => !v)}
          theme={theme}
          compact={layout.compact}
        />
        {isWebPlatform() && parsedResult?.ok ? (
          <>
            <PillButton
              label={t("model3d.iso")}
              onPress={() => cameraRef.current?.setView("iso")}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("model3d.front")}
              onPress={() => cameraRef.current?.setView("front")}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("model3d.top")}
              onPress={() => cameraRef.current?.setView("top")}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
      </PanelHeader>

      <View style={{ flex: 1, minHeight: 0, padding: layout.compact ? 8 : 12 }}>
        {bytesState.status === "loading" ? (
          <Loading />
        ) : bytesState.status === "error" ? (
          <ErrorBox message={bytesState.error.message} theme={theme} />
        ) : !parsedResult?.ok ? (
          <ErrorBox message={parsedResult?.message ?? "Failed to parse 3D model."} theme={theme} />
        ) : isWebPlatform() ? (
          <Web3DView
            mesh={parsedResult.mesh}
            mode={mode}
            showGrid={showGrid}
            theme={theme}
            hintText={t("model3d.hint")}
            webglUnsupportedText={t("model3d.webglUnsupported")}
            cameraActionRef={cameraRef}
          />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 }}>
            <Icon name="Box" size={36} color={theme.colors.foregroundMuted} />
            <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
              {parsedResult.mesh.formatLabel}
            </Text>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
              {metaLine} · {t("model3d.mobileFallback")}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ---------------- 5. Extra Image File Panel (AVIF / BMP / ICO) ----------------

const ZOOM_STEPS: Array<number | "fit"> = ["fit", 0.5, 1, 1.5, 2];

export function ExtraImageFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const urlState = useFileUrl(file);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [checker, setChecker] = useState(true);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const zoom = ZOOM_STEPS[zoomIdx];

  const metaLine = `${file.extension.toUpperCase()} · ${formatBytes(file.size)}${
    dims && dims.width > 0 ? ` · ${dims.width}×${dims.height}` : ""
  }`;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader title={file.name} meta={metaLine} theme={theme} compact={layout.compact}>
        {isWebPlatform() ? (
          <>
            <PillButton
              label={zoom === "fit" ? t("image.fit") : `${Math.round(zoom * 100)}%`}
              icon="ZoomIn"
              onPress={() => setZoomIdx((i) => (i + 1) % ZOOM_STEPS.length)}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("image.checker")}
              icon="Grid2x2"
              active={checker}
              onPress={() => setChecker((v) => !v)}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        {urlState.status === "ready" ? (
          <PillButton
            label={t("common.download")}
            icon="Download"
            onPress={() => downloadUrl(urlState.url, file.name)}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
      </PanelHeader>

      <View style={{ flex: 1, minHeight: 0, padding: layout.compact ? 8 : 12 }}>
        {urlState.status === "loading" ? (
          <Loading />
        ) : urlState.status === "error" ? (
          <ErrorBox message={urlState.error.message} theme={theme} />
        ) : isWebPlatform() ? (
          <WebExtraImageView
            src={urlState.url}
            alt={file.name}
            zoom={zoom}
            checkerboard={checker}
            theme={theme}
            onMeta={setDims}
          />
        ) : (
          <Image
            source={{ uri: urlState.url }}
            resizeMode="contain"
            style={{ flex: 1, width: "100%", height: "100%" }}
          />
        )}
      </View>
    </View>
  );
}

// ---------------- 6. Workspace Media Gallery Panel ----------------

const KIND_ICON: Record<MediaKind, string> = {
  image: "Image",
  video: "Film",
  audio: "Music",
  pdf: "FileText",
  document: "BookOpen",
  table: "Table",
  html: "Globe",
  model3d: "Box",
};

function GalleryCard({
  item,
  workspaceDir,
  theme,
  compact,
  onOpen,
}: {
  item: MediaItem;
  workspaceDir: string;
  theme: PluginTheme;
  compact: boolean;
  onOpen: (item: MediaItem) => void;
}) {
  const readThumb = useRpc(readMediaThumbRpc);
  const readVideoThumb = useRpc(readVideoThumbRpc);
  const needInlineThumb = item.kind === "image" && item.size <= 1.5 * 1024 * 1024;
  const needVideoThumb = item.kind === "video";

  const thumbQuery = useQuery({
    queryKey: ["media-thumb", workspaceDir, item.relPath, item.modifiedAt],
    queryFn: () => readThumb({ workspaceDir, relPath: item.relPath }),
    enabled: needInlineThumb,
    staleTime: 60_000,
  });

  const videoThumbQuery = useQuery({
    queryKey: ["media-video-thumb", workspaceDir, item.relPath, item.modifiedAt],
    queryFn: () => readVideoThumb({ workspaceDir, relPath: item.relPath }),
    enabled: needVideoThumb,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const thumbSrc =
    item.kind === "image"
      ? thumbQuery.data?.ok && thumbQuery.data.dataUrl
        ? thumbQuery.data.dataUrl
        : null
      : item.kind === "video"
        ? videoThumbQuery.data?.ok && videoThumbQuery.data.dataUrl
          ? videoThumbQuery.data.dataUrl
          : null
        : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.relPath}
      onPress={() => onOpen(item)}
      style={{
        width: compact ? "100%" : 210,
        flexGrow: compact ? 0 : 1,
        maxWidth: compact ? "100%" : 280,
        borderRadius: 10,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
      }}
    >
      <View
        style={{
          height: 126,
          backgroundColor: theme.colors.surface2,
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <Icon name={KIND_ICON[item.kind]} size={30} color={theme.colors.foregroundMuted} />
          <Text style={{ fontSize: 11, fontWeight: "600", color: theme.colors.foregroundMuted }}>
            {item.ext.toUpperCase()}
          </Text>
        </View>

        {thumbSrc && isWebPlatform() ? (
          <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}>
            <WebGalleryThumb
              src={thumbSrc}
              alt={item.name}
              theme={theme}
              isVideoPoster={item.kind === "video"}
            />
          </View>
        ) : thumbSrc && (item.kind === "image" || item.kind === "video") ? (
          <Image
            source={{ uri: thumbSrc }}
            resizeMode="cover"
            style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, width: "100%", height: "100%" }}
          />
        ) : null}

        <View
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 4,
            backgroundColor: theme.colors.surface0,
            borderWidth: 1,
            borderColor: theme.colors.border,
            opacity: 0.92,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: theme.colors.foreground }}>
            {item.ext.toUpperCase()}
          </Text>
        </View>
      </View>

      <View style={{ paddingHorizontal: 10, paddingVertical: 8, gap: 3 }}>
        <Text
          numberOfLines={1}
          style={{ color: theme.colors.foreground, fontSize: 12.5, fontWeight: "600" }}
        >
          {item.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.foregroundMuted, fontSize: 11, flex: 1 }}
          >
            {item.dir || "."}
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
            {formatBytes(item.size)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const GALLERY_PAGE_SIZE = 48;

export function MediaGalleryPanel({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const { t } = useTranslation(messages);
  const workspaceDir = useWorkspace(workspaceId, (w) => w.directory);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const toast = useToast();
  const listMedia = useRpc(listWorkspaceMediaRpc);

  const [kind, setKind] = useState<"all" | MediaKind>("all");
  const [sort, setSort] = useState<"newest" | "size" | "name">("newest");
  const [subDir, setSubDir] = useState("");
  const [queryText, setQueryText] = useState("");
  const [debouncedSubDir, setDebouncedSubDir] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(GALLERY_PAGE_SIZE);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSubDir(subDir.trim());
      setDebouncedQuery(queryText.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [subDir, queryText]);

  useEffect(() => {
    setVisibleCount(GALLERY_PAGE_SIZE);
  }, [kind, sort, debouncedSubDir, debouncedQuery]);

  const mediaQuery = useQuery({
    queryKey: ["workspace-media", workspaceDir, debouncedSubDir, kind, sort, debouncedQuery],
    queryFn: () =>
      listMedia({
        workspaceDir: workspaceDir ?? "",
        subDir: debouncedSubDir || undefined,
        kind,
        sort,
        query: debouncedQuery || undefined,
        limit: 200,
      }),
    enabled: Boolean(workspaceDir),
    staleTime: 10_000,
  });

  const handleOpenItem = useCallback(
    (item: MediaItem) => {
      try {
        workspaceLayout.open(
          { panelId: "paseo/file", params: { path: item.relPath } },
          { placement: { type: layout.compact ? "focused" : "beside" } },
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("gallery.openFailed"));
      }
    },
    [workspaceLayout, layout.compact, toast, t],
  );

  const counts = mediaQuery.data?.counts;
  const totalAll = counts
    ? counts.image +
      counts.video +
      counts.audio +
      counts.pdf +
      counts.document +
      counts.table +
      counts.html +
      counts.model3d
    : 0;

  const tabs: Array<{ key: "all" | MediaKind; label: string; icon: string }> = [
    { key: "all", label: t("gallery.tabs.all"), icon: "LayoutGrid" },
    { key: "image", label: t("gallery.tabs.image"), icon: "Image" },
    { key: "video", label: t("gallery.tabs.video"), icon: "Film" },
    { key: "audio", label: t("gallery.tabs.audio"), icon: "Music" },
    { key: "pdf", label: t("gallery.tabs.pdf"), icon: "FileText" },
    { key: "document", label: t("gallery.tabs.document"), icon: "BookOpen" },
    { key: "table", label: t("gallery.tabs.table"), icon: "Table" },
    { key: "html", label: t("gallery.tabs.html"), icon: "Globe" },
    { key: "model3d", label: t("gallery.tabs.model3d"), icon: "Box" },
  ];

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader
        title={t("gallery.title")}
        meta={
          mediaQuery.data
            ? `${t("gallery.itemsCount", { count: mediaQuery.data.total })}${
                mediaQuery.data.truncated ? t("common.truncatedSuffix") : ""
              }`
            : workspaceDir ?? ""
        }
        theme={theme}
        compact={layout.compact}
      >
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={debouncedSubDir || "."}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={
            sort === "newest"
              ? t("gallery.sortNewest")
              : sort === "size"
                ? t("gallery.sortSize")
                : t("gallery.sortName")
          }
          icon="ArrowUpDown"
          onPress={() =>
            setSort((s) => (s === "newest" ? "size" : s === "size" ? "name" : "newest"))
          }
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.refresh")}
          icon="RefreshCw"
          onPress={() => void mediaQuery.refetch()}
          theme={theme}
          compact={layout.compact}
        />
      </PanelHeader>

      <View
        style={{
          paddingHorizontal: layout.compact ? 10 : 14,
          paddingVertical: 10,
          gap: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {tabs.map((tab) => {
            const cnt = tab.key === "all" ? totalAll : counts ? counts[tab.key] : 0;
            return (
              <PillButton
                key={tab.key}
                label={counts ? `${tab.label} ${cnt}` : tab.label}
                icon={tab.icon}
                active={kind === tab.key}
                onPress={() => setKind(tab.key)}
                theme={theme}
                compact={layout.compact}
              />
            );
          })}
        </View>

        <View style={{ flexDirection: layout.compact ? "column" : "row", gap: 8 }}>
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <Icon name="FolderOpen" size={14} color={theme.colors.foregroundMuted} />
            <TextInput
              value={subDir}
              onChangeText={setSubDir}
              placeholder={t("gallery.subDirPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                flex: 1,
                color: theme.colors.foreground,
                fontSize: 12.5,
                paddingVertical: 2,
              }}
            />
            {subDir ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.clear")}
                onPress={() => setSubDir("")}
              >
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          <View
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
            <TextInput
              value={queryText}
              onChangeText={setQueryText}
              placeholder={t("gallery.searchPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{
                flex: 1,
                color: theme.colors.foreground,
                fontSize: 12.5,
                paddingVertical: 2,
              }}
            />
            {queryText ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.clear")}
                onPress={() => setQueryText("")}
              >
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {(() => {
          const normSub = subDir.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
          const segs = normSub ? normSub.split("/") : [];
          const dirs = mediaQuery.data?.dirs ?? [];
          if (segs.length === 0 && dirs.length === 0) return null;
          return (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
                <PillButton
                  label={t("common.rootFolder")}
                  icon="Home"
                  active={segs.length === 0}
                  onPress={() => setSubDir("")}
                  theme={theme}
                  compact
                />
                {segs.map((seg, idx) => {
                  const target = segs.slice(0, idx + 1).join("/");
                  return (
                    <View key={target} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>/</Text>
                      <PillButton
                        label={seg}
                        active={idx === segs.length - 1}
                        onPress={() => setSubDir(target)}
                        theme={theme}
                        compact
                      />
                    </View>
                  );
                })}
                {segs.length > 0 ? (
                  <PillButton
                    label={t("common.parentFolder")}
                    icon="CornerLeftUp"
                    onPress={() => setSubDir(segs.slice(0, -1).join("/"))}
                    theme={theme}
                    compact
                  />
                ) : null}
              </View>
              {dirs.length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {dirs.slice(0, 14).map((d) => (
                    <PillButton
                      key={d.relPath}
                      label={d.name}
                      icon="Folder"
                      onPress={() => setSubDir(d.relPath)}
                      theme={theme}
                      compact
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })()}
      </View>

      {!workspaceDir ? (
        <ErrorBox message={t("gallery.workspaceUnavailable")} theme={theme} />
      ) : mediaQuery.isLoading ? (
        <Loading />
      ) : mediaQuery.isError ? (
        <ErrorBox
          message={
            mediaQuery.error instanceof Error
              ? mediaQuery.error.message
              : t("gallery.scanFailed")
          }
          theme={theme}
        />
      ) : (mediaQuery.data?.items.length ?? 0) === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 }}>
          <Icon name="Images" size={34} color={theme.colors.foregroundMuted} />
          <Text style={{ color: theme.colors.foreground, fontSize: 14, fontWeight: "600" }}>
            {t("gallery.emptyTitle")}
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, textAlign: "center" }}>
            {t("gallery.emptyHint")}
          </Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: layout.compact ? 10 : 14,
            gap: 14,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            {mediaQuery.data!.items.slice(0, visibleCount).map((item) => (
              <GalleryCard
                key={item.relPath}
                item={item}
                workspaceDir={workspaceDir}
                theme={theme}
                compact={layout.compact}
                onOpen={handleOpenItem}
              />
            ))}
          </View>
          {mediaQuery.data!.items.length > visibleCount ? (
            <View style={{ alignItems: "center", paddingVertical: 8 }}>
              <PillButton
                label={t("gallery.loadMore", {
                  shown: String(visibleCount),
                  total: String(mediaQuery.data!.items.length),
                })}
                icon="ChevronDown"
                onPress={() => setVisibleCount((n) => n + GALLERY_PAGE_SIZE)}
                theme={theme}
              />
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}
