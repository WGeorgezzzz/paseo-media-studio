import {
  type PluginFilePanelProps,
  useFileText,
  useFileUrl,
  useRpc,
  useTranslation,
  useWorkspace,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Loading,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import {
  formatBytes,
  parseDocxRpc,
  parsePptxRpc,
  parseXlsxRpc,
} from "../shared/media";
import { messages } from "./i18n";
import { ErrorBox, PanelHeader, PillButton, RevealFolderButton } from "./panels";
import {
  downloadUrl,
  isWebPlatform,
  openExternalUrl,
  WebHtmlFrame,
  WebTableView,
} from "./web";

function parseDelimitedText(text: string, delimiter: string, maxRows = 1000): {
  rows: string[][];
  totalRows: number;
  colCount: number;
  truncated: boolean;
} {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  let totalRows = 0;
  let truncated = false;

  const pushRow = () => {
    row.push(cell);
    cell = "";
    if (row.length === 1 && row[0] === "") {
      row = [];
      return;
    }
    totalRows += 1;
    if (rows.length < maxRows) rows.push(row);
    else truncated = true;
    row = [];
  };

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i += 1;
      pushRow();
    } else if (ch === "\n") {
      pushRow();
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) pushRow();

  let colCount = 0;
  for (const r of rows) {
    if (r.length > colCount) colCount = r.length;
  }
  for (const r of rows) {
    while (r.length < colCount) r.push("");
  }
  return { rows, totalRows, colCount, truncated };
}

function compareCells(a: string, b: string): number {
  const na = Number(a.replace(/,/g, ""));
  const nb = Number(b.replace(/,/g, ""));
  if (a !== "" && b !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) {
    return na - nb;
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

// ---------------- 1. Word (.docx) Document Panel ----------------

export function DocxFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const workspaceDir = useWorkspace(workspaceId, (w) => w.directory);
  const parseDocx = useRpc(parseDocxRpc);
  const [rev, setRev] = useState(0);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    return file.watch((ev) => {
      if (ev.type === "changed") setRev((v) => v + 1);
    });
  }, [file]);

  const query = useQuery({
    queryKey: ["media-docx", workspaceDir, file.path, rev],
    queryFn: () => parseDocx({ workspaceDir: workspaceDir ?? "", filePath: file.path }),
    enabled: Boolean(workspaceDir),
    staleTime: 15_000,
  });

  const q = filter.trim().toLowerCase();
  const visibleBlocks = useMemo(() => {
    const blocks = query.data?.blocks ?? [];
    if (!q) return blocks;
    return blocks.filter((b) => {
      if (b.type === "heading" || b.type === "paragraph") return b.text.toLowerCase().includes(q);
      if (b.type === "table") return b.rows.some((r) => r.some((c) => c.toLowerCase().includes(q)));
      return false;
    });
  }, [query.data?.blocks, q]);

  const metaLine = query.data
    ? `${t("docx.words", { value: query.data.wordCount.toLocaleString() })} · ${formatBytes(file.size)}`
    : `Word · ${formatBytes(file.size)}`;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader title={file.name} meta={metaLine} badge="DOCX" theme={theme} compact={layout.compact}>
        <PillButton
          label={t("common.refresh")}
          icon="RefreshCw"
          onPress={() => void query.refetch()}
          theme={theme}
          compact={layout.compact}
        />
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.download")}
          icon="Download"
          onPress={() => void file.url().then((u) => downloadUrl(u, file.name))}
          theme={theme}
          compact={layout.compact}
        />
      </PanelHeader>

      <View
        style={{
          paddingHorizontal: layout.compact ? 10 : 14,
          paddingVertical: 8,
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
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface0,
          }}
        >
          <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder={t("docx.searchPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{ flex: 1, color: theme.colors.foreground, fontSize: 12.5, paddingVertical: 2 }}
          />
          {filter ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.clear")} onPress={() => setFilter("")}>
              <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox
          message={query.error instanceof Error ? query.error.message : t("docx.parseError")}
          theme={theme}
        />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: layout.compact ? 14 : 24,
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 860,
              padding: layout.compact ? 16 : 28,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
              gap: 12,
            }}
          >
            {visibleBlocks.length === 0 ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
                {q ? t("docx.noMatch") : t("docx.emptyDoc")}
              </Text>
            ) : (
              visibleBlocks.map((block, idx) => {
                if (block.type === "heading") {
                  const sizes = [22, 18, 15.5, 14];
                  return (
                    <Text
                      key={idx}
                      selectable
                      style={{
                        color: theme.colors.foreground,
                        fontSize: sizes[Math.min(3, Math.max(0, block.level - 1))],
                        fontWeight: "700",
                        marginTop: idx === 0 ? 0 : 10,
                        lineHeight: 28,
                      }}
                    >
                      {block.text}
                    </Text>
                  );
                }
                if (block.type === "paragraph") {
                  return (
                    <Text
                      key={idx}
                      selectable
                      style={{
                        color: theme.colors.foreground,
                        fontSize: 14,
                        lineHeight: 23,
                        paddingLeft: block.isList ? 14 : 0,
                      }}
                    >
                      {block.isList ? `• ${block.text}` : block.text}
                    </Text>
                  );
                }
                if (block.type === "image") {
                  return (
                    <View
                      key={idx}
                      style={{
                        borderRadius: 8,
                        overflow: "hidden",
                        borderWidth: 1,
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surface0,
                        padding: 8,
                        alignItems: "center",
                      }}
                    >
                      <Image
                        source={{ uri: block.dataUrl }}
                        resizeMode="contain"
                        style={{ width: "100%", height: 280 }}
                      />
                    </View>
                  );
                }
                return (
                  <View
                    key={idx}
                    style={{
                      borderWidth: 1,
                      borderColor: theme.colors.border,
                      borderRadius: 8,
                      overflow: "hidden",
                      marginVertical: 4,
                    }}
                  >
                    {block.rows.map((row, ri) => (
                      <View
                        key={ri}
                        style={{
                          flexDirection: "row",
                          backgroundColor: ri === 0 ? theme.colors.surface2 : theme.colors.surface0,
                          borderBottomWidth: ri < block.rows.length - 1 ? 1 : 0,
                          borderBottomColor: theme.colors.border,
                        }}
                      >
                        {row.map((cell, ci) => (
                          <View
                            key={ci}
                            style={{
                              flex: 1,
                              paddingHorizontal: 10,
                              paddingVertical: 7,
                              borderRightWidth: ci < row.length - 1 ? 1 : 0,
                              borderRightColor: theme.colors.border,
                            }}
                          >
                            <Text
                              selectable
                              style={{
                                color: theme.colors.foreground,
                                fontSize: 12.5,
                                fontWeight: ri === 0 ? "600" : "400",
                                lineHeight: 18,
                              }}
                            >
                              {cell}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ))}
                  </View>
                );
              })
            )}
            {query.data?.truncated ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, marginTop: 8 }}>
                {t("docx.truncatedNote", { count: query.data.blockCount })}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

// ---------------- 2. PowerPoint (.pptx) Deck Panel ----------------

export function PptxFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const workspaceDir = useWorkspace(workspaceId, (w) => w.directory);
  const parsePptx = useRpc(parsePptxRpc);
  const [rev, setRev] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [overviewMode, setOverviewMode] = useState(false);

  useEffect(() => {
    return file.watch((ev) => {
      if (ev.type === "changed") setRev((v) => v + 1);
    });
  }, [file]);

  const query = useQuery({
    queryKey: ["media-pptx", workspaceDir, file.path, rev],
    queryFn: () => parsePptx({ workspaceDir: workspaceDir ?? "", filePath: file.path }),
    enabled: Boolean(workspaceDir),
    staleTime: 15_000,
  });

  const slides = query.data?.slides ?? [];
  const safeIdx = Math.min(activeIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeIdx];

  const metaLine = query.data
    ? `${t("pptx.slidesCount", { count: query.data.slideCount })} · ${formatBytes(file.size)}`
    : `PPTX · ${formatBytes(file.size)}`;

  const renderSlideCard = (s: (typeof slides)[number], key: number) => (
    <View
      key={key}
      style={{
        width: "100%",
        maxWidth: 880,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface1,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 18,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface2,
        }}
      >
        <Text
          selectable
          style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "700", flex: 1 }}
        >
          {s.title}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" }}>
          #{s.index} / {slides.length}
        </Text>
      </View>

      <View style={{ padding: 20, gap: 12 }}>
        {s.texts.map((line, i) => (
          <Text
            key={i}
            selectable
            style={{ color: theme.colors.foreground, fontSize: 14, lineHeight: 22 }}
          >
            • {line}
          </Text>
        ))}

        {s.images.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {s.images.map((img, ii) => (
              <View
                key={ii}
                style={{
                  flexGrow: 1,
                  minWidth: 220,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface0,
                  padding: 6,
                }}
              >
                <Image
                  source={{ uri: img.dataUrl }}
                  resizeMode="contain"
                  style={{ width: "100%", height: 220 }}
                />
              </View>
            ))}
          </View>
        ) : null}

        {s.tables.map((tbl, ti) => (
          <View
            key={ti}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.border,
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            {tbl.map((row, ri) => (
              <View
                key={ri}
                style={{
                  flexDirection: "row",
                  backgroundColor: ri === 0 ? theme.colors.surface2 : theme.colors.surface0,
                  borderBottomWidth: ri < tbl.length - 1 ? 1 : 0,
                  borderBottomColor: theme.colors.border,
                }}
              >
                {row.map((cell, ci) => (
                  <View
                    key={ci}
                    style={{
                      flex: 1,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRightWidth: ci < row.length - 1 ? 1 : 0,
                      borderRightColor: theme.colors.border,
                    }}
                  >
                    <Text
                      selectable
                      style={{
                        color: theme.colors.foreground,
                        fontSize: 12.5,
                        fontWeight: ri === 0 ? "600" : "400",
                      }}
                    >
                      {cell}
                    </Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}

        {s.notes ? (
          <View
            style={{
              marginTop: 6,
              padding: 12,
              borderRadius: 8,
              backgroundColor: theme.colors.surface0,
              borderWidth: 1,
              borderColor: theme.colors.border,
              gap: 4,
            }}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
              {t("pptx.speakerNotes")}
            </Text>
            <Text selectable style={{ color: theme.colors.foregroundMuted, fontSize: 12.5, lineHeight: 19 }}>
              {s.notes}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader title={file.name} meta={metaLine} badge="PPTX" theme={theme} compact={layout.compact}>
        {!overviewMode && slides.length > 1 ? (
          <>
            <PillButton
              label={t("pptx.prev")}
              icon="ChevronLeft"
              onPress={() => setActiveIdx((i) => Math.max(0, i - 1))}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={`${safeIdx + 1}/${slides.length}`}
              onPress={() => setOverviewMode(true)}
              theme={theme}
              compact={layout.compact}
            />
            <PillButton
              label={t("pptx.next")}
              icon="ChevronRight"
              onPress={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))}
              theme={theme}
              compact={layout.compact}
            />
          </>
        ) : null}
        <PillButton
          label={overviewMode ? t("pptx.singleMode") : t("pptx.overviewMode")}
          icon={overviewMode ? "Square" : "LayoutGrid"}
          active={overviewMode}
          onPress={() => setOverviewMode((v) => !v)}
          theme={theme}
          compact={layout.compact}
        />
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.download")}
          icon="Download"
          onPress={() => void file.url().then((u) => downloadUrl(u, file.name))}
          theme={theme}
          compact={layout.compact}
        />
      </PanelHeader>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox
          message={query.error instanceof Error ? query.error.message : t("pptx.parseError")}
          theme={theme}
        />
      ) : slides.length === 0 ? (
        <ErrorBox message={t("pptx.noSlides")} theme={theme} />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: layout.compact ? 12 : 24, alignItems: "center", gap: 18 }}
        >
          {overviewMode
            ? slides.map((s) => renderSlideCard(s, s.index))
            : currentSlide
              ? renderSlideCard(currentSlide, currentSlide.index)
              : null}
        </ScrollView>
      )}
    </View>
  );
}

// ---------------- 3. Spreadsheet & CSV/TSV Table Panel ----------------

interface SheetData {
  name: string;
  rowCount: number;
  colCount: number;
  truncated: boolean;
  rows: string[][];
}

function TableViewScaffold({
  file,
  workspaceId,
  sheets,
  loading,
  errMsg,
  theme,
  layout,
}: {
  file: PluginFilePanelProps["file"];
  workspaceId: string;
  sheets: SheetData[];
  loading: boolean;
  errMsg: string | null;
  theme: PluginFilePanelProps["theme"];
  layout: PluginFilePanelProps["layout"];
}) {
  const { t } = useTranslation(messages);
  const toast = useToast();
  const [sheetIdx, setSheetIdx] = useState(0);
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number; value: string } | null>(null);

  useEffect(() => {
    setSheetIdx(0);
    setSortCol(null);
    setSelectedCell(null);
  }, [file]);

  const activeSheet = sheets[Math.min(sheetIdx, Math.max(0, sheets.length - 1))];

  const { headers, bodyRows } = useMemo(() => {
    const all = activeSheet?.rows ?? [];
    if (all.length === 0) return { headers: [] as string[], bodyRows: [] as string[][] };
    const hdr = all[0];
    let body = all.slice(1);
    const q = search.trim().toLowerCase();
    if (q) {
      body = body.filter((r) => r.some((c) => c.toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      const dir = sortDir === "asc" ? 1 : -1;
      body = [...body].sort((a, b) => compareCells(a[sortCol] ?? "", b[sortCol] ?? "") * dir);
    }
    return { headers: hdr, bodyRows: body };
  }, [activeSheet, search, sortCol, sortDir]);

  const handleSort = (col: number) => {
    if (sortCol === col) {
      if (sortDir === "asc") setSortDir("desc");
      else setSortCol(null);
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const metaLine = activeSheet
    ? `${t("table.dims", { rows: activeSheet.rowCount.toLocaleString(), cols: activeSheet.colCount })}${
        activeSheet.truncated ? t("common.truncatedSuffix") : ""
      } · ${formatBytes(file.size)}`
    : `${file.extension.toUpperCase()} · ${formatBytes(file.size)}`;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader
        title={file.name}
        meta={metaLine}
        badge={file.extension.toUpperCase()}
        theme={theme}
        compact={layout.compact}
      >
        {sortCol !== null ? (
          <PillButton
            label={t("table.resetSort")}
            icon="RotateCcw"
            onPress={() => setSortCol(null)}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
        <RevealFolderButton
          workspaceId={workspaceId}
          targetPath={file.path}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("common.download")}
          icon="Download"
          onPress={() => void file.url().then((u) => downloadUrl(u, file.name))}
          theme={theme}
          compact={layout.compact}
        />
      </PanelHeader>

      <View
        style={{
          paddingHorizontal: layout.compact ? 10 : 14,
          paddingVertical: 8,
          gap: 8,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        }}
      >
        {sheets.length > 1 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {sheets.map((s, idx) => (
              <PillButton
                key={`${s.name}-${idx}`}
                label={`${s.name} (${s.rowCount})`}
                icon="Sheet"
                active={idx === sheetIdx}
                onPress={() => {
                  setSheetIdx(idx);
                  setSortCol(null);
                  setSelectedCell(null);
                }}
                theme={theme}
                compact={layout.compact}
              />
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: layout.compact ? "column" : "row", gap: 8, alignItems: "center" }}>
          <View
            style={{
              flex: 1,
              width: layout.compact ? "100%" : undefined,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 10,
              paddingVertical: 5,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface0,
            }}
          >
            <Icon name="Search" size={14} color={theme.colors.foregroundMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t("table.searchPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={{ flex: 1, color: theme.colors.foreground, fontSize: 12.5, paddingVertical: 2 }}
            />
            {search ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t("common.clear")} onPress={() => setSearch("")}>
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          {selectedCell ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.copyCell")}
              onPress={() => {
                void copyText(selectedCell.value).then(() =>
                  toast.show(t("common.copiedCell"), { variant: "success" }),
                );
              }}
              style={{
                flex: 1,
                width: layout.compact ? "100%" : undefined,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface0,
              }}
            >
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>
                R{selectedCell.row + 1}C{selectedCell.col + 1}
              </Text>
              <Text numberOfLines={1} style={{ flex: 1, color: theme.colors.foreground, fontSize: 12 }}>
                {selectedCell.value || t("common.empty")}
              </Text>
              <Icon name="Copy" size={12} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, padding: layout.compact ? 8 : 12 }}>
        {loading ? (
          <Loading />
        ) : errMsg ? (
          <ErrorBox message={errMsg} theme={theme} />
        ) : headers.length === 0 ? (
          <ErrorBox message={t("table.emptySheet")} theme={theme} />
        ) : isWebPlatform() ? (
          <WebTableView
            headers={headers}
            rows={bodyRows}
            sortCol={sortCol}
            sortDir={sortDir}
            selectedCell={selectedCell}
            sortHint={t("table.sortHint")}
            onSort={handleSort}
            onSelectCell={(row, col, value) => setSelectedCell({ row, col, value })}
            theme={theme}
          />
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8 }}>
            {bodyRows.slice(0, 120).map((r, ri) => (
              <View
                key={ri}
                style={{
                  padding: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface1,
                  gap: 4,
                }}
              >
                {headers.map((h, ci) => (
                  <Text key={ci} style={{ color: theme.colors.foreground, fontSize: 12 }}>
                    <Text style={{ color: theme.colors.foregroundMuted }}>{h}: </Text>
                    {r[ci] ?? ""}
                  </Text>
                ))}
              </View>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function XlsxTablePanel(props: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const workspaceDir = useWorkspace(props.workspaceId, (w) => w.directory);
  const parseXlsx = useRpc(parseXlsxRpc);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    return props.file.watch((ev) => {
      if (ev.type === "changed") setRev((v) => v + 1);
    });
  }, [props.file]);

  const xlsxQuery = useQuery({
    queryKey: ["media-xlsx", workspaceDir, props.file.path, rev],
    queryFn: () => parseXlsx({ workspaceDir: workspaceDir ?? "", filePath: props.file.path, maxRows: 800 }),
    enabled: Boolean(workspaceDir),
    staleTime: 15_000,
  });

  return (
    <TableViewScaffold
      file={props.file}
      workspaceId={props.workspaceId}
      sheets={xlsxQuery.data?.sheets ?? []}
      loading={xlsxQuery.isLoading}
      errMsg={
        xlsxQuery.isError
          ? xlsxQuery.error instanceof Error
            ? xlsxQuery.error.message
            : t("table.parseError")
          : null
      }
      theme={props.theme}
      layout={props.layout}
    />
  );
}

function DelimitedTablePanel(props: PluginFilePanelProps) {
  const textState = useFileText(props.file);
  const sheets = useMemo(() => {
    if (textState.status !== "ready") return [];
    const delim = props.file.extension.toLowerCase() === "tsv" ? "\t" : ",";
    const parsed = parseDelimitedText(textState.text, delim, 1000);
    return [
      {
        name: props.file.name,
        rowCount: parsed.totalRows,
        colCount: parsed.colCount,
        truncated: parsed.truncated,
        rows: parsed.rows,
      },
    ];
  }, [textState, props.file.extension, props.file.name]);

  return (
    <TableViewScaffold
      file={props.file}
      workspaceId={props.workspaceId}
      sheets={sheets}
      loading={textState.status === "loading"}
      errMsg={textState.status === "error" ? textState.error.message : null}
      theme={props.theme}
      layout={props.layout}
    />
  );
}

export function TableFilePanel(props: PluginFilePanelProps) {
  return props.file.extension.toLowerCase() === "xlsx" ? (
    <XlsxTablePanel {...props} />
  ) : (
    <DelimitedTablePanel {...props} />
  );
}

// ---------------- 4. Enhanced HTML File Panel ----------------

export function HtmlFilePanel({ file, workspaceId, theme, layout }: PluginFilePanelProps) {
  const { t } = useTranslation(messages);
  const textState = useFileText(file);
  const urlState = useFileUrl(file);
  const [viewMode, setViewMode] = useState<"preview" | "source">("preview");
  const [allowScripts, setAllowScripts] = useState(false);

  const metaLine = `HTML · ${formatBytes(file.size)}`;

  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: theme.colors.surface0 }}>
      <PanelHeader title={file.name} meta={metaLine} badge="HTML" theme={theme} compact={layout.compact}>
        <PillButton
          label={t("html.preview")}
          icon="Eye"
          active={viewMode === "preview"}
          onPress={() => setViewMode("preview")}
          theme={theme}
          compact={layout.compact}
        />
        <PillButton
          label={t("html.source")}
          icon="Code"
          active={viewMode === "source"}
          onPress={() => setViewMode("source")}
          theme={theme}
          compact={layout.compact}
        />
        {viewMode === "preview" && isWebPlatform() ? (
          <PillButton
            label={allowScripts ? t("html.scriptsOn") : t("html.scriptsOff")}
            icon="Shield"
            active={allowScripts}
            onPress={() => setAllowScripts((v) => !v)}
            theme={theme}
            compact={layout.compact}
          />
        ) : null}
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

      <View style={{ flex: 1, minHeight: 0, padding: layout.compact ? 8 : 12 }}>
        {textState.status === "loading" ? (
          <Loading />
        ) : textState.status === "error" ? (
          <ErrorBox message={textState.error.message} theme={theme} />
        ) : viewMode === "preview" && isWebPlatform() ? (
          <WebHtmlFrame
            html={textState.text}
            title={file.name}
            theme={theme}
            allowScripts={allowScripts}
          />
        ) : (
          <ScrollView
            style={{
              flex: 1,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
            contentContainerStyle={{ padding: 14 }}
          >
            <Text
              selectable
              style={{
                color: theme.colors.foreground,
                fontSize: 12,
                lineHeight: 19,
                fontFamily: "monospace",
              }}
            >
              {textState.text.slice(0, 120_000)}
            </Text>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
