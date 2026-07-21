import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControl, IconButton, InputLabel, List, ListItemButton, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DragIndicatorRoundedIcon from '@mui/icons-material/DragIndicatorRounded';
import DriveFileMoveRoundedIcon from '@mui/icons-material/DriveFileMoveRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import PhotoLibraryRoundedIcon from '@mui/icons-material/PhotoLibraryRounded';
import PreviewRoundedIcon from '@mui/icons-material/PreviewRounded';
import PublishRoundedIcon from '@mui/icons-material/PublishRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import VideocamRoundedIcon from '@mui/icons-material/VideocamRounded';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { COLLAGE_FORMAT_OPTIONS, COLLAGE_MAX_TEXT_BLOCKS, collageSlotCount, maxBlocksForLayout, resolveCollageFormat, validatePublication, validateSceneForPublication, type Chapter, type CollageFormat, type ContentBlock, type MediaAsset, type PublishIssue, type Scene, type Section, type Story, type StoryCoverImage } from '@capitolo30/shared';
import { ApiError, api, apiUrl } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';
import { MoveMediaDialogs, type MoveMediaResult } from './MoveMediaDialogs.js';

type EditorData = {
  story: Story;
  sections: Section[];
  chapters: Chapter[];
  scenes: Scene[];
  media: MediaAsset[];
  publication: { version: number; publishedAt: string } | null;
  hasUnpublishedChanges: boolean;
  issues: PublishIssue[];
};
type DeleteTarget = { type: 'chapter' | 'scene' | 'section'; id: string; label: string } | null;
type OutlineSlot =
  | { kind: 'chapter'; chapter: Chapter }
  | { kind: 'section'; sectionId: string; chapters: Chapter[] };

function mediaKind(asset: MediaAsset) {
  return asset.kind ?? (asset.mimeType.startsWith('video/') ? 'video' : 'image');
}

function outlineSlotId(slot: OutlineSlot) {
  return slot.kind === 'section' ? `section:${slot.sectionId}` : `chapter:${slot.chapter.id}`;
}

function sectionIdsInOutlineOrder(sections: Section[], chapters: Chapter[]): string[] {
  const used: string[] = [];
  for (const chapter of [...chapters].sort((a, b) => a.order - b.order)) {
    if (chapter.sectionId && !used.includes(chapter.sectionId)) used.push(chapter.sectionId);
  }
  const empty = [...sections]
    .sort((a, b) => a.order - b.order)
    .map((section) => section.id)
    .filter((id) => !used.includes(id));
  return [...used, ...empty];
}

/** Top-level outline slots: standalone chapters and whole section blocks. */
function buildOutlineSlots(chapters: Chapter[]): OutlineSlot[] {
  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  const slots: OutlineSlot[] = [];
  const placed = new Set<string>();
  for (const chapter of sorted) {
    if (!chapter.sectionId) {
      slots.push({ kind: 'chapter', chapter });
      continue;
    }
    if (placed.has(chapter.sectionId)) continue;
    placed.add(chapter.sectionId);
    slots.push({
      kind: 'section',
      sectionId: chapter.sectionId,
      chapters: sorted.filter((item) => item.sectionId === chapter.sectionId)
    });
  }
  return slots;
}

function flattenOutlineSlots(slots: OutlineSlot[]): Chapter[] {
  return slots
    .flatMap((slot) => slot.kind === 'chapter' ? [slot.chapter] : slot.chapters)
    .map((chapter, order) => ({ ...chapter, order }));
}

function moveOutlineSlot(slots: OutlineSlot[], activeId: string, overId: string): OutlineSlot[] | null {
  const from = slots.findIndex((slot) => outlineSlotId(slot) === activeId);
  const to = slots.findIndex((slot) => outlineSlotId(slot) === overId);
  if (from < 0 || to < 0 || from === to) return null;
  return arrayMove(slots, from, to);
}

function moveSectionBlock(chapters: Chapter[], sectionId: string, direction: -1 | 1): Chapter[] | null {
  const slots = buildOutlineSlots(chapters);
  const from = slots.findIndex((slot) => slot.kind === 'section' && slot.sectionId === sectionId);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= slots.length) return null;
  return flattenOutlineSlots(arrayMove(slots, from, to));
}

function reorderChaptersWithinSection(chapters: Chapter[], sectionId: string, activeChapterId: string, overChapterId: string): Chapter[] | null {
  const slots = buildOutlineSlots(chapters);
  const slotIndex = slots.findIndex((slot) => slot.kind === 'section' && slot.sectionId === sectionId);
  if (slotIndex < 0) return null;
  const slot = slots[slotIndex] as Extract<OutlineSlot, { kind: 'section' }>;
  const from = slot.chapters.findIndex((chapter) => chapter.id === activeChapterId);
  const to = slot.chapters.findIndex((chapter) => chapter.id === overChapterId);
  if (from < 0 || to < 0 || from === to) return null;
  const nextSlots = slots.map((item, index) => (
    index === slotIndex ? { ...slot, chapters: arrayMove(slot.chapters, from, to) } : item
  ));
  return flattenOutlineSlots(nextSlots);
}

function blockUsesMedia(block: ContentBlock, mediaId: string) {
  return (block.type === 'image' || block.type === 'video') && block.mediaId === mediaId;
}

function normalizeBlocksForLayout(layout: Scene['layout'], blocks: ContentBlock[], collageFormat?: CollageFormat): ContentBlock[] {
  if (layout === 'cover' || layout === 'fullscreen-image' || layout === 'image-caption') {
    return [...blocks.filter((block) => block.type === 'image').slice(0, 1), ...blocks.filter((block) => block.type === 'text')].slice(0, 4);
  }
  if (layout === 'fullscreen-video') {
    return [...blocks.filter((block) => block.type === 'video').slice(0, 1), ...blocks.filter((block) => block.type === 'text')].slice(0, 4);
  }
  if (layout === 'split-images') {
    return [...blocks.filter((block) => block.type === 'image').slice(0, 2), ...blocks.filter((block) => block.type === 'text')].slice(0, 4);
  }
  if (layout === 'split-videos') {
    return [...blocks.filter((block) => block.type === 'video').slice(0, 2), ...blocks.filter((block) => block.type === 'text')].slice(0, 4);
  }
  if (layout === 'photo-collage') {
    const slots = collageSlotCount(resolveCollageFormat(collageFormat));
    return [
      ...blocks.filter((block) => block.type === 'image').slice(0, slots),
      ...blocks.filter((block) => block.type === 'text').slice(0, COLLAGE_MAX_TEXT_BLOCKS)
    ];
  }
  return blocks.filter((block) => block.type === 'text');
}

function ensureCaptionText(source: Scene): Scene {
  if (source.layout !== 'image-caption' || source.blocks.some((block) => block.type === 'text')) return source;
  return {
    ...source,
    blocks: [...source.blocks, { id: crypto.randomUUID(), type: 'text', title: '', body: '', placement: 'bottom-left' }]
  };
}

/** Alternate landscape and portrait so a mixed collage reads more evenly. */
function arrangeCollageByOrientation(blocks: ContentBlock[], media: MediaAsset[]): ContentBlock[] {
  const images = blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image');
  if (images.length < 2) return blocks;
  const scored = images.map((block) => {
    const asset = media.find((item) => item.id === block.mediaId);
    const ratio = asset && asset.height > 0 ? asset.width / asset.height : 1;
    return { block, kind: ratio < 0.92 ? 'portrait' as const : ratio > 1.12 ? 'landscape' as const : 'square' as const };
  });
  const buckets = {
    landscape: scored.filter((item) => item.kind === 'landscape').map((item) => item.block),
    portrait: scored.filter((item) => item.kind === 'portrait').map((item) => item.block),
    square: scored.filter((item) => item.kind === 'square').map((item) => item.block)
  };
  const ordered: Extract<ContentBlock, { type: 'image' }>[] = [];
  while (buckets.landscape.length || buckets.portrait.length || buckets.square.length) {
    if (buckets.landscape.length) ordered.push(buckets.landscape.shift()!);
    if (buckets.portrait.length) ordered.push(buckets.portrait.shift()!);
    if (buckets.square.length) ordered.push(buckets.square.shift()!);
  }
  return [...ordered, ...blocks.filter((block) => block.type !== 'image')];
}

function computeIssues(scenes: Scene[], media: MediaAsset[], chapterCount = 0): PublishIssue[] {
  const issues = validatePublication(scenes, chapterCount);
  const availableMedia = new Set(media.map((asset) => asset.id));
  for (const scene of scenes) {
    if (scene.isHidden) continue;
    for (const block of scene.blocks) {
      if ((block.type === 'image' || block.type === 'video') && !availableMedia.has(block.mediaId)) {
        issues.push({
          sceneId: scene.id,
          code: 'INVALID_MEDIA',
          message: block.type === 'video'
            ? 'Questa scena contiene un video non disponibile per questa storia.'
            : 'Questa scena contiene una foto non disponibile per questa storia.'
        });
      }
    }
  }
  return issues;
}

function hasSceneChanges(sourceScene?: Scene, sourceDraft?: Scene) {
  return Boolean(sourceScene && sourceDraft && JSON.stringify({ ...sourceScene, updatedAt: undefined }) !== JSON.stringify({ ...sourceDraft, updatedAt: undefined }));
}

function SortableRow({ id, children }: { id: string; children: React.ReactNode }) {
  const sortable = useSortable({ id });
  return (
    <Box
      ref={sortable.setNodeRef}
      style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}
      {...sortable.attributes}
      {...sortable.listeners}
      sx={{ cursor: 'grab', opacity: sortable.isDragging ? .72 : 1, zIndex: sortable.isDragging ? 2 : 0 }}
    >
      {children}
    </Box>
  );
}

function SortableHandleRow({
  id,
  children
}: {
  id: string;
  children: (drag: {
    attributes: ReturnType<typeof useSortable>['attributes'];
    listeners: ReturnType<typeof useSortable>['listeners'];
  }) => React.ReactNode;
}) {
  const sortable = useSortable({ id });
  return (
    <Box
      ref={sortable.setNodeRef}
      style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition }}
      sx={{ opacity: sortable.isDragging ? .72 : 1, zIndex: sortable.isDragging ? 2 : 0 }}
    >
      {children({ attributes: sortable.attributes, listeners: sortable.listeners })}
    </Box>
  );
}

function reorderImageBlocks(blocks: ContentBlock[], activeId: string, overId: string): ContentBlock[] {
  const images = blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image');
  const from = images.findIndex((block) => block.id === activeId);
  const to = images.findIndex((block) => block.id === overId);
  if (from < 0 || to < 0 || from === to) return blocks;
  return [...arrayMove(images, from, to), ...blocks.filter((block) => block.type !== 'image')];
}

function MediaLibraryCard({
  asset,
  selectedIndex,
  selectedCount,
  disabled,
  isVideo,
  mediaLabel,
  sortable,
  onSelect,
  onDelete
}: {
  asset: MediaAsset;
  selectedIndex: number;
  selectedCount: number;
  disabled: boolean;
  isVideo: boolean;
  mediaLabel: string;
  sortable?: ReturnType<typeof useSortable>;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const isSelected = selectedIndex >= 0;
  const orientation = asset.height > asset.width * 1.08 ? 'Verticale' : asset.width > asset.height * 1.08 ? 'Orizzontale' : 'Quadrata';
  const canDrag = Boolean(sortable && isSelected && selectedCount > 1);
  const skipClickRef = useRef(false);
  if (sortable?.isDragging) skipClickRef.current = true;
  return <Box
    ref={sortable?.setNodeRef}
    style={sortable ? { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition } : undefined}
    sx={{ position: 'relative', touchAction: canDrag ? 'none' : undefined, opacity: sortable?.isDragging ? .72 : 1, zIndex: sortable?.isDragging ? 2 : 0 }}
  >
    <Button
      data-qa={`add-media-${asset.id}`}
      variant="outlined"
      size="small"
      disabled={disabled}
      onClick={() => {
        if (skipClickRef.current) {
          skipClickRef.current = false;
          return;
        }
        onSelect();
      }}
      {...(canDrag ? sortable?.attributes : {})}
      {...(canDrag ? sortable?.listeners : {})}
      sx={{
        width: '100%',
        p: .75,
        display: 'grid',
        gap: .5,
        justifyItems: 'stretch',
        borderColor: isSelected ? 'primary.main' : 'divider',
        bgcolor: isSelected ? 'rgba(171, 106, 122, .16)' : 'background.paper',
        boxShadow: isSelected ? '0 0 0 2px rgba(171, 106, 122, .18)' : 'none',
        cursor: canDrag ? 'grab' : undefined,
        '&:active': canDrag ? { cursor: 'grabbing' } : undefined,
        '&:hover': { borderColor: 'primary.main', bgcolor: isSelected ? 'rgba(171, 106, 122, .22)' : 'rgba(171, 106, 122, .06)' }
      }}
    >
      {isVideo
        ? <Box sx={{ width: '100%', aspectRatio: '1', borderRadius: 1, bgcolor: 'rgba(43, 31, 36, .92)', display: 'grid', placeItems: 'center', color: 'primary.contrastText', overflow: 'hidden', pointerEvents: 'none' }}><Box component="video" src={apiUrl(`/media/${asset.id}/file`)} muted preload="metadata" sx={{ width: '100%', height: '100%', objectFit: 'cover' }} /></Box>
        : <Box component="img" src={apiUrl(`/media/${asset.id}/thumbnail`)} alt="" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1, pointerEvents: 'none' }} />}
      <Stack direction="row" alignItems="center" spacing={.5} sx={{ minWidth: 0 }}>
        {canDrag && <DragIndicatorRoundedIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />}
        <Typography variant="caption" noWrap sx={{ flex: 1 }}>{asset.originalFilename}</Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary">{isVideo ? 'Video' : orientation}</Typography>
      <Typography variant="caption" fontWeight={700}>{isSelected ? selectedCount > 1 ? `Selezionata (${selectedIndex + 1}/${selectedCount})` : 'Selezionata' : 'Aggiungi alla scena'}</Typography>
    </Button>
    {isSelected && <Box data-qa={`selected-media-${asset.id}`} sx={{ position: 'absolute', left: 8, top: 8, px: .75, py: .25, borderRadius: 999, bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 11, fontWeight: 700, lineHeight: 1.4 }}>In scena</Box>}
    <IconButton data-qa={`delete-media-${asset.id}`} aria-label={`Cancella ${mediaLabel} ${asset.originalFilename}`} size="small" color="error" onPointerDown={(event) => event.stopPropagation()} onClick={onDelete} sx={{ position: 'absolute', top: 2, right: 2, bgcolor: 'background.paper', boxShadow: 1 }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton>
  </Box>;
}

function SortableMediaLibraryCard(props: Omit<Parameters<typeof MediaLibraryCard>[0], 'sortable'> & { id: string }) {
  const sortable = useSortable({ id: props.id });
  return <MediaLibraryCard {...props} sortable={sortable} />;
}

function message(error: unknown) {
  if (error instanceof ApiError && error.code === 'PUBLISH_VALIDATION_FAILED') {
    const issues = Array.isArray(error.details) ? error.details as PublishIssue[] : [];
    if (issues.length === 1) return issues[0].message;
    if (issues.length > 1) return `${issues.length} problemi da correggere: ${issues.map((issue) => issue.message).join(' · ')}`;
    return 'Correggi le scene evidenziate prima di pubblicare.';
  }
  return error instanceof Error ? error.message : 'REQUEST_FAILED';
}

function sceneLabel(scene: Scene) {
  const layout = scene.layout === 'photo-collage'
    ? `Collage ${resolveCollageFormat(scene.collageFormat)}`
    : scene.layout === 'cover'
      ? 'Foto a pagina'
      : scene.layout === 'split-videos'
        ? 'Due video'
        : scene.layout;
  return `Scena ${scene.order + 1} (${layout})`;
}

export function AdminPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedChapter, setSelectedChapter] = useState<string>();
  const [selectedScene, setSelectedScene] = useState<string>();
  const [deletedSceneId, setDeletedSceneId] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingChapter, setEditingChapter] = useState<Chapter>();
  const [editingSection, setEditingSection] = useState<Section>();
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deepLink, setDeepLink] = useState<{ chapter?: string; scene?: string } | null>(() => (
    searchParams.get('chapter') || searchParams.get('scene')
      ? { chapter: searchParams.get('chapter') ?? undefined, scene: searchParams.get('scene') ?? undefined }
      : null
  ));
  const session = useQuery({ queryKey: ['auth-session'], queryFn: () => api<{ user: { name: string } | null }>('/auth/session') });
  const stories = useQuery({ queryKey: ['stories'], queryFn: () => api<{ stories: Story[] }>('/admin/stories'), enabled: Boolean(session.data?.user) });
  const storyId = stories.data?.stories[0]?.id;
  const editor = useQuery({ queryKey: ['editor', storyId], queryFn: () => api<EditorData>(`/admin/stories/${storyId}`), enabled: Boolean(storyId) });
  const data = editor.data;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: ['editor', storyId] }), [queryClient, storyId]);
  const fail = useCallback((value: unknown) => setError(message(value)), []);
  useEffect(() => {
    if (!data || !deepLink) return;
    const { chapter, scene } = deepLink;
    if (scene) {
      const target = data.scenes.find((item) => item.id === scene);
      if (target) {
        setSelectedChapter(target.chapterId);
        setSelectedScene(target.id);
        setDeepLink(null);
        setSearchParams({}, { replace: true });
        return;
      }
    }
    if (chapter && data.chapters.some((item) => item.id === chapter)) setSelectedChapter(chapter);
    setDeepLink(null);
    setSearchParams({}, { replace: true });
  }, [data, deepLink, setSearchParams]);
  useEffect(() => { if (deepLink) return; if (data && !data.chapters.some((chapter) => chapter.id === selectedChapter)) setSelectedChapter(data.chapters[0]?.id); }, [data, deepLink, selectedChapter]);
  const chapterScenes = useMemo(() => data?.scenes.filter((scene) => scene.chapterId === selectedChapter).sort((a, b) => a.order - b.order) ?? [], [data, selectedChapter]);
  useEffect(() => { if (deepLink) return; if (!chapterScenes.some((scene) => scene.id === selectedScene)) setSelectedScene(chapterScenes[0]?.id); }, [chapterScenes, deepLink, selectedScene]);
  const activeScene = chapterScenes.find((scene) => scene.id === selectedScene);
  const updateCache = useCallback((updater: (value: EditorData) => EditorData) => queryClient.setQueryData<EditorData>(['editor', storyId], (old) => old ? updater(old) : old), [queryClient, storyId]);
  const onSceneSaved = useCallback((scene: Scene) => updateCache((value) => {
    const scenes = value.scenes.map((item) => item.id === scene.id ? scene : item);
    return { ...value, scenes, issues: computeIssues(scenes, value.media, value.chapters.length), hasUnpublishedChanges: true };
  }), [updateCache]);
  const onMediaAdded = useCallback((asset: MediaAsset) => updateCache((value) => {
    const media = [asset, ...value.media];
    return { ...value, media, issues: computeIssues(value.scenes, media, value.chapters.length) };
  }), [updateCache]);
  const onMediaDeleted = useCallback((id: string) => updateCache((value) => {
    const media = value.media.filter((asset) => asset.id !== id);
    const scenes = value.scenes.map((scene) => ({ ...scene, blocks: scene.blocks.filter((block) => !blockUsesMedia(block, id)) }));
    const story = value.story.coverImage?.mediaId === id ? { ...value.story, coverImage: null } : value.story;
    return { ...value, media, scenes, story, issues: computeIssues(scenes, media, value.chapters.length), hasUnpublishedChanges: true };
  }), [updateCache]);
  const onMediaMoved = useCallback((result: MoveMediaResult) => {
    updateCache((value) => {
      const movedSet = new Set(result.mediaIds);
      const mediaById = new Map(result.media.map((asset) => [asset.id, asset]));
      const media = value.media.map((asset) => mediaById.get(asset.id) ?? asset);
      let scenes = value.scenes.map((scene) => ({
        ...scene,
        blocks: scene.blocks.filter((block) => !(block.type === 'image' || block.type === 'video') || !movedSet.has(block.mediaId))
      }));
      if (result.createdScene && !scenes.some((scene) => scene.id === result.createdScene!.id)) {
        scenes = [...scenes, result.createdScene];
      }
      return { ...value, media, scenes, issues: computeIssues(scenes, media, value.chapters.length), hasUnpublishedChanges: true };
    });
    if (result.createdScene) {
      setSelectedChapter(result.createdScene.chapterId);
      setSelectedScene(result.createdScene.id);
    }
  }, [updateCache]);

  const createSection = useMutation({
    mutationFn: () => api<Section>(`/admin/stories/${storyId}/sections`, { method: 'POST', body: JSON.stringify({ title: 'Nuova sezione', subtitle: '' }) }),
    onSuccess: async (section) => { await refresh(); setEditingSection(section); },
    onError: fail
  });
  const createChapter = useMutation({
    mutationFn: (sectionId: string | null = null) => api<Chapter>(`/admin/stories/${storyId}/chapters`, {
      method: 'POST',
      body: JSON.stringify({ title: 'Nuovo capitolo', subtitle: '', sectionId })
    }),
    onSuccess: async (chapter) => { await refresh(); setSelectedChapter(chapter.id); },
    onError: fail
  });
  const createScene = useMutation({ mutationFn: () => api<Scene>(`/admin/stories/${storyId}/scenes`, { method: 'POST', body: JSON.stringify({ chapterId: selectedChapter, layout: 'image-caption' }) }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); }, onError: fail });
  const duplicate = useMutation({ mutationFn: (id: string) => api<Scene>(`/admin/scenes/${id}/duplicate`, { method: 'POST' }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); }, onError: fail });
  const publish = useMutation({ mutationFn: () => api<{ version: number; unchanged: boolean }>(`/admin/stories/${storyId}/publish`, { method: 'POST' }), onSuccess: async (result) => { setNotice(result.unchanged ? 'La versione pubblicata è già aggiornata.' : `Pubblicata versione ${result.version}.`); await refresh(); }, onError: fail });
  const deleteMutation = useMutation({
    mutationFn: (target: Exclude<DeleteTarget, null>) => api(
      target.type === 'chapter' ? `/admin/chapters/${target.id}`
        : target.type === 'section' ? `/admin/sections/${target.id}`
          : `/admin/scenes/${target.id}`,
      { method: 'DELETE' }
    ),
    onSuccess: async (_, target) => {
      if (target.type === 'scene') {
        setDeletedSceneId(target.id);
        if (selectedScene === target.id) setSelectedScene(undefined);
      }
      setDeleteTarget(null);
      await refresh();
    },
    onError: fail
  });
  useEffect(() => {
    if (deletedSceneId && chapterScenes.some((scene) => scene.id === deletedSceneId)) setDeletedSceneId(undefined);
  }, [chapterScenes, deletedSceneId]);
  const persistChapterOrder = async (nextChapters: Chapter[]) => {
    if (!storyId) return;
    const sections = data?.sections ?? [];
    const nextSectionIds = sectionIdsInOutlineOrder(sections, nextChapters);
    const nextSections = nextSectionIds.map((id, order) => ({ ...sections.find((item) => item.id === id)!, order }));
    updateCache((value) => ({
      ...value,
      chapters: nextChapters,
      sections: nextSections,
      hasUnpublishedChanges: true
    }));
    try {
      await api(`/admin/stories/${storyId}/chapters/reorder`, {
        method: 'POST',
        body: JSON.stringify({ ids: nextChapters.map((chapter) => chapter.id) })
      });
      await api(`/admin/stories/${storyId}/sections/reorder`, {
        method: 'POST',
        body: JSON.stringify({ ids: nextSectionIds })
      });
    } catch (reason) {
      fail(reason);
      await refresh();
    }
  };
  const reorder = async (kind: 'chapters' | 'scenes', event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id || !data || !storyId) return;
    if (kind === 'chapters') {
      // Slot-level reorder: top-level chapters and whole section blocks share one list.
      const slots = buildOutlineSlots(data.chapters);
      const nextSlots = moveOutlineSlot(slots, String(event.active.id), String(event.over.id));
      if (!nextSlots) return;
      await persistChapterOrder(flattenOutlineSlots(nextSlots));
      return;
    }
    const from = chapterScenes.findIndex((item) => item.id === event.active.id);
    const to = chapterScenes.findIndex((item) => item.id === event.over!.id);
    if (from < 0 || to < 0) return;
    const ids = arrayMove(chapterScenes, from, to).map((item) => item.id);
    try { await api(`/admin/chapters/${selectedChapter}/scenes/reorder`, { method: 'POST', body: JSON.stringify({ ids }) }); await refresh(); } catch (reason) { fail(reason); }
  };
  const moveSection = async (sectionId: string, direction: -1 | 1) => {
    if (!data || !storyId) return;
    const sections = data.sections ?? [];
    const used = new Set(
      data.chapters.map((chapter) => chapter.sectionId).filter((id): id is string => Boolean(id))
    );

    if (!used.has(sectionId)) {
      const orderedIds = sectionIdsInOutlineOrder(sections, data.chapters);
      const from = orderedIds.indexOf(sectionId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= orderedIds.length || used.has(orderedIds[to]!)) return;
      const nextIds = arrayMove(orderedIds, from, to);
      const nextSections = nextIds.map((id, order) => ({ ...sections.find((item) => item.id === id)!, order }));
      updateCache((value) => ({ ...value, sections: nextSections, hasUnpublishedChanges: true }));
      try {
        await api(`/admin/stories/${storyId}/sections/reorder`, { method: 'POST', body: JSON.stringify({ ids: nextIds }) });
      } catch (reason) {
        fail(reason);
        await refresh();
      }
      return;
    }

    const nextChapters = moveSectionBlock(data.chapters, sectionId, direction);
    if (!nextChapters) return;
    await persistChapterOrder(nextChapters);
  };
  const moveNestedChapter = async (sectionId: string, chapterId: string, direction: -1 | 1) => {
    if (!data || !storyId) return;
    const sorted = [...data.chapters].sort((a, b) => a.order - b.order);
    const siblings = sorted.filter((chapter) => chapter.sectionId === sectionId);
    const from = siblings.findIndex((chapter) => chapter.id === chapterId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= siblings.length) return;
    const next = reorderChaptersWithinSection(data.chapters, sectionId, chapterId, siblings[to]!.id);
    if (!next) return;
    await persistChapterOrder(next);
  };
  const logout = async () => { try { const result = await api<{ logoutUrl: string | null }>('/auth/logout', { method: 'POST' }); window.location.assign(result.logoutUrl ?? '/admin'); } catch (reason) { fail(reason); } };

  if (session.isLoading) return <Box sx={{ p: 4 }}>Caricamento…</Box>;
  if (!session.data?.user) return <Box data-qa="admin-login-page" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}><Paper sx={{ p: 5, textAlign: 'center', maxWidth: 450 }}><Typography variant="h2" sx={{ fontSize: '3rem' }}>Editor</Typography><Typography color="text.secondary" sx={{ my: 2 }}>Accedi per continuare a scrivere la storia.</Typography><Button data-qa="admin-login" variant="contained" href={apiUrl('/auth/login')}>Accedi con Auth0</Button></Paper></Box>;
  if (editor.isError) return <Box sx={{ p: 4 }}><Alert severity="error">{message(editor.error)}</Alert></Box>;
  if (!data || !storyId) return <Box sx={{ p: 4 }}>Caricamento dell'editor…</Box>;
  const outlineSlots = buildOutlineSlots(data.chapters);
  const slotIds = outlineSlots.map(outlineSlotId);
  const sectionById = new Map((data.sections ?? []).map((section) => [section.id, section]));
  const usedSectionIds = new Set(
    data.chapters.map((chapter) => chapter.sectionId).filter((id): id is string => Boolean(id))
  );
  const emptySections = [...(data.sections ?? [])]
    .sort((a, b) => a.order - b.order)
    .filter((section) => !usedSectionIds.has(section.id));
  const emptySectionOrder = emptySections.map((section) => section.id);
  return <Box data-qa="story-editor" sx={{ height: '100vh', boxSizing: 'border-box', overflow: 'hidden', p: { xs: 1.5, md: 2 }, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 1.5 }}>
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1}><Box><Typography variant="h2" sx={{ fontSize: '2.4rem' }}>{data.story.title}</Typography><Typography color="text.secondary">{data.hasUnpublishedChanges ? 'Modifiche non pubblicate' : data.publication ? `Pubblicato · versione ${data.publication.version}` : 'Bozza privata'} · {session.data.user.name}</Typography></Box><Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" sx={{ '& .MuiButton-root': { minHeight: 48 }, '& .MuiChip-root': { height: 48, '& .MuiChip-label': { px: 2, fontSize: '1rem' } }, '& .MuiIconButton-root': { width: 48, height: 48 } }}><Chip label={data.hasUnpublishedChanges ? 'Da pubblicare' : data.publication ? 'Pubblicato' : 'Bozza'} color={data.hasUnpublishedChanges ? 'warning' : 'primary'} /><Button data-qa="open-gallery" startIcon={<PhotoLibraryRoundedIcon />} onClick={() => navigate('/admin/galleria')}>Galleria</Button><Button data-qa="preview-draft" startIcon={<PreviewRoundedIcon />} onClick={() => {
        const params = new URLSearchParams();
        if (selectedChapter) params.set('chapter', selectedChapter);
        if (selectedScene) params.set('scene', selectedScene);
        const query = params.toString();
        navigate(`/admin/preview/${storyId}${query ? `?${query}` : ''}`);
      }}>Anteprima</Button><Button data-qa="admin-settings" startIcon={<SettingsRoundedIcon />} onClick={() => setSettingsOpen(true)}>Impostazioni</Button><Button data-qa="publish-story" variant="contained" startIcon={<PublishRoundedIcon />} onClick={() => publish.mutate()} disabled={publish.isPending || !data.hasUnpublishedChanges}>Pubblica</Button><IconButton data-qa="admin-logout" aria-label="Esci" onClick={logout}><LogoutRoundedIcon /></IconButton></Stack></Stack>
      {notice && <AutoDismissAlert severity="success" messageKey={notice} onDismiss={() => setNotice(undefined)} onClose={() => setNotice(undefined)}>{notice}</AutoDismissAlert>}
      {error && <AutoDismissAlert severity="error" messageKey={error} onDismiss={() => setError(undefined)} onClose={() => setError(undefined)}>{error}</AutoDismissAlert>}
      {data.issues.length > 0 && (
        <Alert data-qa="publish-issues" severity="warning">
          <Stack spacing={.5}>
            <Typography fontWeight={700}>{data.issues.length === 1 ? '1 problema da correggere prima di pubblicare' : `${data.issues.length} problemi da correggere prima di pubblicare`}</Typography>
            {data.issues.map((issue, index) => {
              const scene = issue.sceneId ? data.scenes.find((item) => item.id === issue.sceneId) : undefined;
              return <Typography key={`${issue.sceneId ?? 'story'}-${issue.code}-${index}`} variant="body2">{scene ? `${sceneLabel(scene)}: ${issue.message}` : issue.message}</Typography>;
            })}
          </Stack>
        </Alert>
      )}
    </Stack>
    <Box sx={{ minHeight: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '320px minmax(200px, .5fr) minmax(360px, 1.6fr)' }, gap: 2, alignItems: 'stretch' }}>
      <Paper data-qa="chapters-panel" sx={{ p: 1.25, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}>
          <Typography fontWeight={700}>Indice</Typography>
          <Stack direction="row" spacing={.25}>
            <IconButton data-qa="create-section" aria-label="Nuova sezione" onClick={() => createSection.mutate()}><AddRoundedIcon fontSize="small" /><Typography component="span" sx={{ fontSize: 11, ml: .25 }}>Sez.</Typography></IconButton>
            <IconButton data-qa="create-chapter" aria-label="Nuovo capitolo" onClick={() => createChapter.mutate(null)}><AddRoundedIcon /></IconButton>
          </Stack>
        </Stack>
        <Box sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void reorder('chapters', event)}>
            <SortableContext items={slotIds} strategy={verticalListSortingStrategy}>
              <List disablePadding>
                {outlineSlots.map((slot, slotIndex) => {
                  if (slot.kind === 'section') {
                    const section = sectionById.get(slot.sectionId);
                    if (!section) return null;
                    const canMoveUp = slotIndex > 0;
                    const canMoveDown = slotIndex < outlineSlots.length - 1;
                    return <SortableHandleRow key={`section-${section.id}`} id={outlineSlotId(slot)}>
                      {(drag) => (
                        <Box data-qa={`admin-section-${section.id}`} sx={{ mt: 1, mb: .35 }}>
                          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: .5, py: .5, borderRadius: 2, bgcolor: 'rgba(169,107,120,.08)' }}>
                            <Stack direction="row" alignItems="center" spacing={.25} sx={{ minWidth: 0, flex: 1 }}>
                              <IconButton
                                size="small"
                                aria-label="Trascina sezione"
                                {...drag.attributes}
                                {...drag.listeners}
                                sx={{ cursor: 'grab', touchAction: 'none', '&:active': { cursor: 'grabbing' } }}
                              >
                                <DragIndicatorRoundedIcon fontSize="small" />
                              </IconButton>
                              <Typography sx={{ fontWeight: 700, fontSize: '.78rem', letterSpacing: '.12em', textTransform: 'uppercase', color: 'primary.main' }} noWrap>{section.title}</Typography>
                            </Stack>
                            <Stack direction="row" onPointerDown={(event) => event.stopPropagation()}>
                              <IconButton data-qa={`move-section-up-${section.id}`} size="small" aria-label="Sposta sezione su" disabled={!canMoveUp} onClick={() => void moveSection(section.id, -1)}><KeyboardArrowUpRoundedIcon fontSize="small" /></IconButton>
                              <IconButton data-qa={`move-section-down-${section.id}`} size="small" aria-label="Sposta sezione giù" disabled={!canMoveDown} onClick={() => void moveSection(section.id, 1)}><KeyboardArrowDownRoundedIcon fontSize="small" /></IconButton>
                              <IconButton data-qa={`create-chapter-in-${section.id}`} size="small" aria-label="Nuovo capitolo in sezione" onClick={() => createChapter.mutate(section.id)}><AddRoundedIcon fontSize="small" /></IconButton>
                              <IconButton data-qa={`edit-section-${section.id}`} size="small" aria-label="Modifica sezione" onClick={() => setEditingSection(section)}><EditRoundedIcon fontSize="small" /></IconButton>
                              <IconButton data-qa={`delete-section-${section.id}`} size="small" aria-label="Cancella sezione" onClick={() => setDeleteTarget({ type: 'section', id: section.id, label: section.title })}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton>
                            </Stack>
                          </Stack>
                          {section.subtitle && <Typography variant="caption" color="text.secondary" sx={{ px: 1, display: 'block' }} noWrap>{section.subtitle}</Typography>}
                          {slot.chapters.map((chapter, chapterIndex) => (
                            <ListItemButton
                              key={chapter.id}
                              selected={chapter.id === selectedChapter}
                              onClick={() => { setSelectedChapter(chapter.id); setSelectedScene(undefined); }}
                              sx={{ borderRadius: 2, mb: .5, ml: 1.25, pl: 1.5, borderLeft: '2px solid rgba(169,107,120,.28)' }}
                            >
                              <Stack width="100%" spacing={.35}>
                                <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                                  <Typography fontWeight={700}>{chapter.title}</Typography>
                                  <Stack direction="row">
                                    <IconButton size="small" aria-label="Sposta capitolo su" disabled={chapterIndex === 0} onClick={(event) => { event.stopPropagation(); void moveNestedChapter(section.id, chapter.id, -1); }}><KeyboardArrowUpRoundedIcon fontSize="small" /></IconButton>
                                    <IconButton size="small" aria-label="Sposta capitolo giù" disabled={chapterIndex >= slot.chapters.length - 1} onClick={(event) => { event.stopPropagation(); void moveNestedChapter(section.id, chapter.id, 1); }}><KeyboardArrowDownRoundedIcon fontSize="small" /></IconButton>
                                    <IconButton data-qa={`edit-chapter-${chapter.id}`} size="small" aria-label="Modifica capitolo" onClick={(event) => { event.stopPropagation(); setEditingChapter(chapter); }}><EditRoundedIcon fontSize="small" /></IconButton>
                                    <IconButton data-qa={`delete-chapter-${chapter.id}`} size="small" aria-label="Cancella capitolo" onClick={(event) => { event.stopPropagation(); setDeleteTarget({ type: 'chapter', id: chapter.id, label: chapter.title }); }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton>
                                  </Stack>
                                </Stack>
                                {chapter.subtitle && <Typography variant="caption" color="text.secondary" noWrap>{chapter.subtitle}</Typography>}
                              </Stack>
                            </ListItemButton>
                          ))}
                        </Box>
                      )}
                    </SortableHandleRow>;
                  }
                  const { chapter } = slot;
                  return <SortableRow key={chapter.id} id={outlineSlotId(slot)}>
                    <ListItemButton
                      selected={chapter.id === selectedChapter}
                      onClick={() => { setSelectedChapter(chapter.id); setSelectedScene(undefined); }}
                      sx={{ borderRadius: 2, mb: .5 }}
                    >
                      <Stack width="100%" spacing={.35}>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                          <Typography fontWeight={700}>{chapter.title}</Typography>
                          <Stack direction="row" onPointerDown={(event) => event.stopPropagation()}>
                            <IconButton data-qa={`edit-chapter-${chapter.id}`} size="small" aria-label="Modifica capitolo" onClick={(event) => { event.stopPropagation(); setEditingChapter(chapter); }}><EditRoundedIcon fontSize="small" /></IconButton>
                            <IconButton data-qa={`delete-chapter-${chapter.id}`} size="small" aria-label="Cancella capitolo" onClick={(event) => { event.stopPropagation(); setDeleteTarget({ type: 'chapter', id: chapter.id, label: chapter.title }); }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton>
                          </Stack>
                        </Stack>
                        {chapter.subtitle && <Typography variant="caption" color="text.secondary" noWrap>{chapter.subtitle}</Typography>}
                      </Stack>
                    </ListItemButton>
                  </SortableRow>;
                })}
                {emptySections.map((section) => {
                  const emptyIndex = emptySectionOrder.indexOf(section.id);
                  const canMoveUp = emptyIndex > 0;
                  const canMoveDown = emptyIndex >= 0 && emptyIndex < emptySectionOrder.length - 1;
                  return <Box key={`empty-section-${section.id}`} data-qa={`admin-section-${section.id}`} sx={{ mt: 1, mb: .35 }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 1, py: .5, borderRadius: 2, bgcolor: 'rgba(169,107,120,.08)' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '.78rem', letterSpacing: '.12em', textTransform: 'uppercase', color: 'primary.main' }}>{section.title}</Typography>
                      <Stack direction="row">
                        <IconButton data-qa={`move-section-up-${section.id}`} size="small" aria-label="Sposta sezione su" disabled={!canMoveUp} onClick={() => void moveSection(section.id, -1)}><KeyboardArrowUpRoundedIcon fontSize="small" /></IconButton>
                        <IconButton data-qa={`move-section-down-${section.id}`} size="small" aria-label="Sposta sezione giù" disabled={!canMoveDown} onClick={() => void moveSection(section.id, 1)}><KeyboardArrowDownRoundedIcon fontSize="small" /></IconButton>
                        <IconButton data-qa={`create-chapter-in-${section.id}`} size="small" aria-label="Nuovo capitolo in sezione" onClick={() => createChapter.mutate(section.id)}><AddRoundedIcon fontSize="small" /></IconButton>
                        <IconButton data-qa={`edit-section-${section.id}`} size="small" aria-label="Modifica sezione" onClick={() => setEditingSection(section)}><EditRoundedIcon fontSize="small" /></IconButton>
                        <IconButton data-qa={`delete-section-${section.id}`} size="small" aria-label="Cancella sezione" onClick={() => setDeleteTarget({ type: 'section', id: section.id, label: section.title })}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton>
                      </Stack>
                    </Stack>
                    {section.subtitle && <Typography variant="caption" color="text.secondary" sx={{ px: 1, display: 'block' }} noWrap>{section.subtitle}</Typography>}
                  </Box>;
                })}
              </List>
            </SortableContext>
          </DndContext>
        </Box>
      </Paper>
      <Paper data-qa="scenes-panel" sx={{ p: 1.25, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}><Typography fontWeight={700}>Scene</Typography><IconButton data-qa="create-scene" aria-label="Nuova scena" onClick={() => createScene.mutate()} disabled={!selectedChapter}><AddRoundedIcon /></IconButton></Stack><Box sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}><DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void reorder('scenes', event)}><SortableContext items={chapterScenes.map((scene) => scene.id)} strategy={verticalListSortingStrategy}><List disablePadding>{chapterScenes.map((scene) => {
        const sceneHasIssue = data.issues.some((issue) => issue.sceneId === scene.id);
        const layoutLabel = scene.layout === 'photo-collage' ? `Collage ${resolveCollageFormat(scene.collageFormat)}` : scene.layout === 'cover' ? 'Foto a pagina' : scene.layout === 'split-videos' ? 'Due video' : scene.layout;
        return <SortableRow key={scene.id} id={scene.id}><ListItemButton selected={scene.id === selectedScene} onClick={() => setSelectedScene(scene.id)} sx={{ borderRadius: 2, mb: .5, ...(sceneHasIssue ? { border: '1px solid', borderColor: 'warning.main' } : {}) }}><Stack direction="row" justifyContent="space-between" alignItems="center" width="100%"><Typography>{scene.order + 1}. {layoutLabel}</Typography><Stack direction="row" alignItems="center" spacing={.5}>{sceneHasIssue && <Chip size="small" color="warning" label="da correggere" /> }{scene.isHidden && <Chip size="small" label="nascosta" />}<IconButton data-qa={`delete-scene-${scene.id}`} size="small" aria-label="Cancella scena" onClick={(event) => { event.stopPropagation(); setDeleteTarget({ type: 'scene', id: scene.id, label: `Scena ${scene.order + 1}` }); }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton></Stack></Stack></ListItemButton></SortableRow>;
      })}</List></SortableContext></DndContext></Box></Paper>
      <SceneEditor deletedSceneId={deletedSceneId} scene={activeScene} media={data.media} chapters={data.chapters} scenes={data.scenes} storyId={storyId} issues={data.issues} onSaved={onSceneSaved} onMediaAdded={onMediaAdded} onMediaDeleted={onMediaDeleted} onMediaMoved={onMediaMoved} onDuplicate={() => activeScene && duplicate.mutate(activeScene.id)} onError={fail} />
    </Box>
    <StorySettings
      open={settingsOpen}
      story={data.story}
      onClose={() => setSettingsOpen(false)}
      onSaved={(story) => updateCache((value) => ({ ...value, story, hasUnpublishedChanges: true }))}
      onMediaAdded={onMediaAdded}
      onError={fail}
    />
    <ChapterSettings
      chapter={editingChapter}
      sections={data.sections ?? []}
      onClose={() => setEditingChapter(undefined)}
      onSaved={(chapter) => updateCache((value) => ({ ...value, chapters: value.chapters.map((item) => item.id === chapter.id ? chapter : item), hasUnpublishedChanges: true }))}
      onError={fail}
    />
    <SectionSettings
      section={editingSection}
      onClose={() => setEditingSection(undefined)}
      onSaved={(section) => updateCache((value) => ({
        ...value,
        sections: (value.sections ?? []).map((item) => item.id === section.id ? section : item),
        hasUnpublishedChanges: true
      }))}
      onError={fail}
    />
    <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)}>
      <DialogTitle>Cancellare {deleteTarget?.label}?</DialogTitle>
      <DialogContent>
        <Typography>
          {deleteTarget?.type === 'section'
            ? 'I capitoli della sezione restano nella bozza (fuori sezione). Gli snapshot già pubblicati non vengono alterati.'
            : 'La modifica resta privata finché non pubblichi una nuova versione. Gli snapshot già pubblicati non vengono alterati.'}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDeleteTarget(null)}>Annulla</Button>
        <Button data-qa="confirm-delete" color="error" variant="contained" disabled={deleteMutation.isPending} onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}>Cancella</Button>
      </DialogActions>
    </Dialog>
  </Box>;
}

function SectionSettings({ section, onClose, onSaved, onError }: { section?: Section; onClose: () => void; onSaved: (section: Section) => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState(section);
  useEffect(() => setDraft(section), [section]);
  const save = async () => {
    if (!draft) return;
    try {
      onSaved(await api<Section>(`/admin/sections/${draft.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: draft.title, subtitle: draft.subtitle })
      }));
      onClose();
    } catch (error) {
      onError(error);
    }
  };
  return <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="sm">
    <DialogTitle>Modifica sezione</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField data-qa="section-title" label="Titolo" value={draft?.title ?? ''} onChange={(event) => draft && setDraft({ ...draft, title: event.target.value })} helperText="Es. 2026 oppure 2024-2025." />
        <TextField data-qa="section-subtitle" label="Nota (opzionale)" value={draft?.subtitle ?? ''} onChange={(event) => draft && setDraft({ ...draft, subtitle: event.target.value })} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 400 } }} />
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Annulla</Button>
      <Button data-qa="save-section" variant="contained" onClick={save}>Salva sezione</Button>
    </DialogActions>
  </Dialog>;
}

function ChapterSettings({ chapter, sections, onClose, onSaved, onError }: { chapter?: Chapter; sections: Section[]; onClose: () => void; onSaved: (chapter: Chapter) => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState(chapter);
  useEffect(() => setDraft(chapter), [chapter]);
  const save = async () => {
    if (!draft) return;
    try {
      onSaved(await api<Chapter>(`/admin/chapters/${draft.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: draft.title, subtitle: draft.subtitle, sectionId: draft.sectionId ?? null })
      }));
      onClose();
    } catch (error) {
      onError(error);
    }
  };
  return <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="sm"><DialogTitle>Modifica capitolo</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
    <TextField data-qa="chapter-title" label="Titolo" value={draft?.title ?? ''} onChange={(event) => draft && setDraft({ ...draft, title: event.target.value })} />
    <TextField data-qa="chapter-subtitle" label="Testo di apertura" value={draft?.subtitle ?? ''} onChange={(event) => draft && setDraft({ ...draft, subtitle: event.target.value })} multiline minRows={4} helperText="Compare nella pagina di apertura. Senza scene non viene numerato come capitolo (ideale per l’introduzione)." slotProps={{ htmlInput: { maxLength: 400 } }} />
    <FormControl fullWidth>
      <InputLabel id="chapter-section-label">Sezione</InputLabel>
      <Select
        data-qa="chapter-section"
        labelId="chapter-section-label"
        label="Sezione"
        value={draft?.sectionId ?? ''}
        onChange={(event) => draft && setDraft({ ...draft, sectionId: event.target.value ? String(event.target.value) : null })}
      >
        <MenuItem value="">Nessuna (top-level)</MenuItem>
        {sections.map((section) => <MenuItem key={section.id} value={section.id}>{section.title}</MenuItem>)}
      </Select>
    </FormControl>
  </Stack></DialogContent><DialogActions><Button onClick={onClose}>Annulla</Button><Button data-qa="save-chapter" variant="contained" onClick={save}>Salva capitolo</Button></DialogActions></Dialog>;
}

function StorySettings({ open, story, onClose, onSaved, onMediaAdded, onError }: {
  open: boolean;
  story: Story;
  onClose: () => void;
  onSaved: (story: Story) => void;
  onMediaAdded: (asset: MediaAsset) => void;
  onError: (error: unknown) => void;
}) {
  const [draft, setDraft] = useState(story);
  const [pin, setPin] = useState('');
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  useEffect(() => setDraft(story), [story]);

  const setCoverImage = (coverImage: StoryCoverImage | null) => setDraft((value) => ({ ...value, coverImage }));
  const updateCoverImage = (patch: Partial<StoryCoverImage>) => setDraft((value) => {
    if (!value.coverImage) return value;
    return { ...value, coverImage: { ...value.coverImage, ...patch } };
  });

  const uploadCover = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setIsUploadingCover(true);
    try {
      const form = new FormData();
      form.set('storyId', story.id);
      form.set('file', file);
      const asset = await api<MediaAsset>('/admin/media', { method: 'POST', body: form });
      onMediaAdded(asset);
      setCoverImage({ mediaId: asset.id, alt: '', focalPoint: { x: 0.5, y: 0.5 } });
    } catch (error) {
      onError(error);
    } finally {
      setIsUploadingCover(false);
    }
  };

  const save = async () => {
    try {
      onSaved(await api<Story>(`/admin/stories/${story.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: draft.title,
          subtitle: draft.subtitle,
          dedication: draft.dedication,
          coverImage: draft.coverImage,
          defaultSceneDurationMs: draft.defaultSceneDurationMs
        })
      }));
      onClose();
    } catch (error) {
      onError(error);
    }
  };
  const savePin = async () => {
    try {
      await api(`/admin/stories/${story.id}/pin`, { method: 'PUT', body: JSON.stringify({ pin }) });
      setPin('');
    } catch (error) {
      onError(error);
    }
  };

  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
    <DialogTitle>Impostazioni storia</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField data-qa="story-title" label="Titolo" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        <TextField data-qa="story-subtitle" label="Sottotitolo" value={draft.subtitle} onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })} />
        <TextField data-qa="story-dedication" label="Dedica finale" value={draft.dedication} onChange={(event) => setDraft({ ...draft, dedication: event.target.value })} multiline minRows={3} helperText="Compare nell’ultima pagina del player (dopo tutte le scene), non nella pagina “Apri il tuo regalo”." />
        <Box data-qa="story-cover-image">
          <Typography fontWeight={700} sx={{ mb: 1 }}>Foto apertura regalo</Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
            È l’immagine full-bleed della pagina “Apri il tuo regalo”. Si gestisce solo qui, non dalle scene.
          </Typography>
          {draft.coverImage ? (
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Stack spacing={1.5}>
                <Box component="img" data-qa="story-cover-preview" src={apiUrl(`/media/${draft.coverImage.mediaId}/medium`)} alt="" sx={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 1, background: '#171315' }} />
                <TextField fullWidth size="small" label="Descrizione" value={draft.coverImage.alt} onChange={(event) => updateCoverImage({ alt: event.target.value })} />
                <Stack direction="row" spacing={1}>
                  <Button data-qa="replace-story-cover" size="small" component="label" startIcon={<CloudUploadRoundedIcon />} disabled={isUploadingCover}>
                    {isUploadingCover ? 'Caricamento…' : 'Sostituisci foto'}
                    <input hidden type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={uploadCover} />
                  </Button>
                  <Button data-qa="remove-story-cover" size="small" color="error" onClick={() => setCoverImage(null)}>Rimuovi</Button>
                </Stack>
              </Stack>
            </Paper>
          ) : (
            <Button data-qa="upload-story-cover" variant="outlined" component="label" startIcon={<CloudUploadRoundedIcon />} disabled={isUploadingCover}>
              {isUploadingCover ? 'Caricamento…' : 'Carica foto di apertura'}
              <input hidden type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={uploadCover} />
            </Button>
          )}
        </Box>
        <TextField label="Durata predefinita (secondi)" type="number" value={draft.defaultSceneDurationMs / 1000} onChange={(event) => setDraft({ ...draft, defaultSceneDurationMs: Math.min(300, Math.max(3, Number(event.target.value))) * 1000 })} slotProps={{ htmlInput: { min: 3, max: 300 } }} />
        <Divider />
        <TextField data-qa="viewer-pin" label="Nuovo PIN viewer" type="password" value={pin} slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 12 } }} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))} helperText="Il PIN entra in vigore subito." />
        <Button data-qa="save-viewer-pin" disabled={pin.length < 6} onClick={savePin}>Aggiorna PIN</Button>
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Annulla</Button>
      <Button data-qa="save-story-settings" variant="contained" onClick={save}>Salva impostazioni</Button>
    </DialogActions>
  </Dialog>;
}

function SceneEditor({ deletedSceneId, scene, media, chapters, scenes, storyId, issues, onSaved, onMediaAdded, onMediaDeleted, onMediaMoved, onDuplicate, onError }: { deletedSceneId?: string; scene?: Scene; media: MediaAsset[]; chapters: Chapter[]; scenes: Scene[]; storyId: string; issues: PublishIssue[]; onSaved: (scene: Scene) => void; onMediaAdded: (asset: MediaAsset) => void; onMediaDeleted: (id: string) => void; onMediaMoved: (result: MoveMediaResult) => void; onDuplicate: () => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState<Scene>(); const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved'); const timer = useRef<number | undefined>(undefined);
  const draftRef = useRef<Scene | undefined>(undefined);
  const sceneRef = useRef<Scene | undefined>(undefined);
  const [mediaToDelete, setMediaToDelete] = useState<MediaAsset>();
  const [isDeletingMedia, setIsDeletingMedia] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const createImageBlock = (mediaId: string): ContentBlock => ({ id: crypto.randomUUID(), type: 'image', mediaId, alt: '', focalPoint: { x: .5, y: .5 } });
  const createVideoBlock = (mediaId: string): ContentBlock => ({ id: crypto.randomUUID(), type: 'video', mediaId, alt: '' });
  const appendMediaBlock = (sourceScene: Scene, mediaId: string, kind: 'image' | 'video'): Scene => ({
    ...sourceScene,
    blocks: normalizeBlocksForLayout(
      sourceScene.layout,
      [...sourceScene.blocks, kind === 'video' ? createVideoBlock(mediaId) : createImageBlock(mediaId)],
      sourceScene.collageFormat
    )
  });
  const persistScene = useCallback(async (sourceScene: Scene, sourceDraft: Scene) => {
    const saved = await api<Scene>(`/admin/scenes/${sourceScene.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        layout: sourceDraft.layout,
        collageFormat: sourceDraft.collageFormat,
        durationMs: sourceDraft.durationMs,
        blocks: sourceDraft.blocks,
        isHidden: sourceDraft.isHidden
      })
    });
    onSaved(saved);
    return saved;
  }, [onSaved]);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => {
    const previousScene = sceneRef.current;
    const previousDraft = draftRef.current;
    if (previousScene?.id === deletedSceneId) window.clearTimeout(timer.current);
    if (previousScene && previousDraft && previousScene.id !== scene?.id && previousScene.id !== deletedSceneId && hasSceneChanges(previousScene, previousDraft)) {
      window.clearTimeout(timer.current);
      void persistScene(previousScene, previousDraft).catch((error) => onError(error));
    }
    sceneRef.current = scene;
    setDraft(scene ? ensureCaptionText(scene) : scene); setSaveState('saved');
  }, [deletedSceneId, scene, persistScene, onError]);
  useEffect(() => {
    if (!scene || !draft) return;
    if (!hasSceneChanges(scene, draft)) {
      setSaveState('saved');
      return;
    }
    window.clearTimeout(timer.current); setSaveState('saving');
    timer.current = window.setTimeout(() => { void persistScene(scene, draft).then((saved) => {
      if (!hasSceneChanges(saved, draftRef.current)) setSaveState('saved');
    }).catch((error) => { setSaveState('error'); onError(error); }); }, 550);
    return () => window.clearTimeout(timer.current);
  }, [draft, scene, persistScene, onError]);
  const photoSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  if (!scene || !draft) return <Paper data-qa="scene-editor-empty" sx={{ p: 4, minHeight: 0, overflow: 'auto' }}><Typography color="text.secondary">Nessuna scena in questo capitolo. Il titolo e il testo di apertura bastano per mostrarlo nel player; crea una scena solo se vuoi aggiungere ricordi.</Typography></Paper>;
  const addText = () => setDraft((value) => value ? { ...value, blocks: [...value.blocks, { id: crypto.randomUUID(), type: 'text', title: '', body: 'Un ricordo da scrivere.', placement: 'bottom-left' }] } : value);
  const addMedia = (mediaId: string) => {
    const asset = media.find((item) => item.id === mediaId);
    if (!asset || (asset.sceneId && asset.sceneId !== scene.id)) return;
    const kind = mediaKind(asset);
    if ((draft.layout === 'fullscreen-video' || draft.layout === 'split-videos') && kind !== 'video') return;
    if (draft.layout !== 'fullscreen-video' && draft.layout !== 'split-videos' && kind !== 'image') return;
    setDraft((value) => {
      if (!value) return value;
      if (value.blocks.some((block) => (block.type === 'image' || block.type === 'video') && block.mediaId === mediaId)) {
        return { ...value, blocks: value.blocks.filter((block) => !((block.type === 'image' || block.type === 'video') && block.mediaId === mediaId)) };
      }
      return ensureCaptionText(appendMediaBlock(value, mediaId, kind));
    });
  };
  const uploadFiles = async (files: File[]) => {
    const targetScene = draftRef.current;
    if (!files.length || !targetScene || isUploading) return;
    const wantsVideo = targetScene.layout === 'fullscreen-video' || targetScene.layout === 'split-videos';
    const isImageFile = (file: File) => file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
    const isVideoFile = (file: File) => file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
    const accepted = files.filter(wantsVideo ? isVideoFile : isImageFile);
    if (!accepted.length) {
      onError(new Error(wantsVideo ? 'Trascina un video MP4, WebM o MOV.' : 'Trascina foto JPG, PNG, WebP o HEIC.'));
      return;
    }
    setIsUploading(true);
    try {
      for (const file of accepted) {
        const form = new FormData();
        form.set('storyId', storyId);
        form.set('sceneId', targetScene.id);
        form.set('file', file);
        const asset = await api<MediaAsset>('/admin/media', { method: 'POST', body: form });
        onMediaAdded(asset);
      }
    } catch (error) {
      onError(error);
    } finally {
      setIsUploading(false);
    }
  };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    await uploadFiles(files);
  };
  const onDropMedia = async (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setDropActive(false);
    await uploadFiles([...(event.dataTransfer.files ?? [])]);
  };
  const updateBlock = (index: number, patch: Partial<ContentBlock>) => setDraft((value) => value ? { ...value, blocks: value.blocks.map((block, item) => item === index ? { ...block, ...patch } as ContentBlock : block) } : value);
  const changeLayout = (layout: Scene['layout']) => setDraft((value) => {
    if (!value) return value;
    const collageFormat = layout === 'photo-collage' ? resolveCollageFormat(value.collageFormat) : value.collageFormat;
    const next = { ...value, layout, collageFormat, blocks: normalizeBlocksForLayout(layout, value.blocks, collageFormat) };
    return layout === 'image-caption' ? ensureCaptionText(next) : next;
  });
  const changeCollageFormat = (collageFormat: CollageFormat) => setDraft((value) => {
    if (!value) return value;
    const blocks = normalizeBlocksForLayout(value.layout, value.blocks, collageFormat);
    return { ...value, collageFormat, blocks: arrangeCollageByOrientation(blocks, media) };
  });
  const sceneIssues = [
    ...(draft ? validateSceneForPublication(draft) : []),
    ...issues.filter((issue) => issue.sceneId === scene.id && issue.code !== 'INVALID_SCENE_LAYOUT')
  ];
  const isVideoLayout = draft.layout === 'fullscreen-video' || draft.layout === 'split-videos';
  const allowsImages = draft.layout !== 'text-letter' && !isVideoLayout;
  const allowsVideos = isVideoLayout;
  const blockLimit = maxBlocksForLayout(draft.layout, draft.collageFormat);
  const atBlockLimit = draft.blocks.length >= blockLimit;
  const selectedMediaIds = draft.blocks.flatMap((block) => block.type === 'image' || block.type === 'video' ? [block.mediaId] : []);
  const collageImageSlots = draft.layout === 'photo-collage' ? collageSlotCount(resolveCollageFormat(draft.collageFormat)) : 0;
  const videoSlots = draft.layout === 'split-videos' ? 2 : draft.layout === 'fullscreen-video' ? 1 : 0;
  const atImageLimit = draft.layout === 'photo-collage'
    ? selectedMediaIds.length >= collageImageSlots
    : isVideoLayout
      ? selectedMediaIds.length >= videoSlots
      : atBlockLimit;
  const selectedImageBlocks = draft.blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image');
  const reorderPhotos = (event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id) return;
    setDraft((value) => value ? { ...value, blocks: reorderImageBlocks(value.blocks, String(event.active.id), String(event.over!.id)) } : value);
  };
  const sceneMedia = media.filter((asset) => {
    const matchesScene = asset.sceneId === scene.id || selectedMediaIds.includes(asset.id);
    if (!matchesScene) return false;
    const kind = mediaKind(asset);
    return isVideoLayout ? kind === 'video' : kind === 'image';
  });
  const movableMedia = media.filter((asset) => asset.sceneId === scene.id);
  const unselectedSceneMedia = sceneMedia.filter((asset) => !selectedMediaIds.includes(asset.id));
  const canReorderPhotos = !isVideoLayout && selectedImageBlocks.length > 1;
  const deleteMedia = async () => {
    if (!mediaToDelete || isDeletingMedia) return;
    setIsDeletingMedia(true);
    try {
      await api(`/admin/media/${mediaToDelete.id}`, { method: 'DELETE' });
      setDraft((value) => value ? { ...value, blocks: value.blocks.filter((block) => !blockUsesMedia(block, mediaToDelete.id)) } : value);
      onMediaDeleted(mediaToDelete.id);
      setMediaToDelete(undefined);
    } catch (error) {
      onError(error);
    } finally {
      setIsDeletingMedia(false);
    }
  };
  const mediaLabel = isVideoLayout ? 'video' : 'foto';
  return <Paper data-qa="scene-editor" sx={{ p: { xs: 2, md: 3 }, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
    <Stack spacing={2} sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Box>
          <Typography fontWeight={700}>Componi la scena</Typography>
          <Typography variant="caption" color={saveState === 'error' ? 'error.main' : 'text.secondary'}>{saveState === 'saving' ? 'Salvataggio…' : saveState === 'error' ? 'Errore di salvataggio' : 'Salvato'}</Typography>
        </Box>
        <IconButton data-qa="duplicate-scene" aria-label="Duplica scena" onClick={onDuplicate}><ContentCopyRoundedIcon /></IconButton>
      </Stack>
      {sceneIssues.map((issue) => <Alert key={`${issue.code}:${issue.message}`} severity="warning">{issue.message}</Alert>)}
      <TextField select data-qa="scene-layout" label="Layout" value={draft.layout} onChange={(event) => changeLayout(event.target.value as Scene['layout'])} slotProps={{ select: { native: true } }}>
        <option value="cover">Foto a pagina (testo al centro)</option>
        <option value="fullscreen-image">Foto fullscreen</option>
        <option value="fullscreen-video">Video fullscreen</option>
        <option value="split-videos">Due video</option>
        <option value="image-caption">Foto e annotazione</option>
        <option value="split-images">Due foto</option>
        <option value="photo-collage">Collage</option>
        <option value="text-letter">Lettera</option>
      </TextField>
      {draft.layout === 'photo-collage' && <TextField select data-qa="collage-format" label="Formato collage" value={resolveCollageFormat(draft.collageFormat)} onChange={(event) => changeCollageFormat(event.target.value as CollageFormat)} slotProps={{ select: { native: true } }} helperText="Scegli la griglia: puoi metterne meno del massimo (anche un numero dispari). Le foto verticali e orizzontali vengono alternate automaticamente.">{COLLAGE_FORMAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</TextField>}
      <TextField
        label="Durata (secondi)"
        type="number"
        value={draft.durationMs / 1000}
        onChange={(event) => setDraft((value) => value ? { ...value, durationMs: Math.min(300, Math.max(3, Number(event.target.value))) * 1000 } : value)}
        slotProps={{ htmlInput: { min: 3, max: 300 } }}
        helperText={draft.layout === 'split-videos'
          ? 'In presentazione TV la scena avanza automaticamente a fine del video più lungo.'
          : isVideoLayout
            ? 'In presentazione TV la scena avanza automaticamente a fine video.'
            : undefined}
      />
      <Stack direction="row" spacing={1} flexWrap="wrap">
        <Button data-qa="add-text-block" size="small" onClick={addText} disabled={atBlockLimit}>Aggiungi testo</Button>
        {allowsImages && <Button data-qa="upload-image" size="small" component="label" startIcon={<CloudUploadRoundedIcon />} disabled={isUploading}>{isUploading ? 'Caricamento…' : 'Carica foto'}<input hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={upload} /></Button>}
        {allowsVideos && <Button data-qa="upload-video" size="small" component="label" startIcon={<VideocamRoundedIcon />} disabled={isUploading}>{isUploading ? 'Caricamento…' : 'Carica video'}<input hidden type="file" multiple={draft.layout === 'split-videos'} accept="video/mp4,video/webm,video/quicktime" onChange={upload} /></Button>}
        {draft.layout === 'photo-collage' && selectedMediaIds.length > 1 && <Button data-qa="arrange-collage" size="small" onClick={() => setDraft((value) => value ? { ...value, blocks: arrangeCollageByOrientation(value.blocks, media) } : value)}>Disponi per orientamento</Button>}
      </Stack>
      {(allowsImages || allowsVideos) && (
        <Box
          data-qa="media-dropzone"
          component="label"
          onDragEnter={(event) => { event.preventDefault(); event.stopPropagation(); if (!isUploading) setDropActive(true); }}
          onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); if (!isUploading) setDropActive(true); }}
          onDragLeave={(event) => { event.preventDefault(); event.stopPropagation(); setDropActive(false); }}
          onDrop={(event) => { void onDropMedia(event); }}
          sx={{
            display: 'grid',
            placeItems: 'center',
            gap: .75,
            px: 2,
            py: 2.5,
            borderRadius: 2,
            border: '1.5px dashed',
            borderColor: dropActive ? 'primary.main' : 'divider',
            bgcolor: dropActive ? 'rgba(169,107,120,.1)' : 'rgba(169,107,120,.04)',
            color: 'text.secondary',
            textAlign: 'center',
            cursor: isUploading ? 'progress' : 'pointer',
            transition: 'border-color .15s ease, background .15s ease'
          }}
        >
          <input
            hidden
            type="file"
            multiple={allowsImages || draft.layout === 'split-videos'}
            accept={allowsVideos ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp,image/heic,image/heif'}
            disabled={isUploading}
            onChange={upload}
          />
          {allowsVideos
            ? <VideocamRoundedIcon color={dropActive ? 'primary' : 'inherit'} />
            : <CloudUploadRoundedIcon color={dropActive ? 'primary' : 'inherit'} />}
          <Typography fontWeight={700} color={dropActive ? 'primary.main' : 'text.primary'}>
            {isUploading
              ? 'Caricamento…'
              : dropActive
                ? allowsVideos
                  ? draft.layout === 'split-videos' ? 'Rilascia i video' : 'Rilascia il video'
                  : 'Rilascia le foto'
                : allowsVideos
                  ? draft.layout === 'split-videos' ? 'Trascina qui i video' : 'Trascina qui un video'
                  : 'Trascina qui le foto'}
          </Typography>
          <Typography variant="caption">
            {allowsVideos
              ? draft.layout === 'split-videos'
                ? 'MP4, WebM o MOV · anche due file · oppure clicca'
                : 'MP4, WebM o MOV · oppure clicca per scegliere'
              : 'JPG, PNG, WebP o HEIC · anche più file · oppure clicca'}
          </Typography>
        </Box>
      )}
      {sceneMedia.length > 0 && (allowsImages || allowsVideos) && <Stack data-qa="media-library" spacing={.75}>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
          <Box>
            <Typography fontWeight={700}>{isVideoLayout ? 'Video di questa scena' : 'Foto di questa scena'}</Typography>
            <Typography variant="caption" color="text.secondary">
              {draft.layout === 'photo-collage'
                ? `Seleziona da 1 a ${collageImageSlots} foto per il collage ${resolveCollageFormat(draft.collageFormat)} (${selectedMediaIds.length}/${collageImageSlots}). Trascina le selezionate per riordinarle; puoi aggiungere anche un testo.`
                : draft.layout === 'split-videos'
                  ? `Seleziona esattamente due video (${selectedMediaIds.length}/2); puoi aggiungere anche un testo. L’ordine dei blocchi decide sinistra/destra.`
                  : isVideoLayout
                    ? 'Carica un video (MP4/WebM/MOV) e selezionalo per questa scena; puoi aggiungere anche un testo.'
                    : canReorderPhotos
                      ? 'Le foto caricate qui restano disponibili solo in questa scena. Trascina le selezionate per cambiare l’ordine.'
                      : 'Le foto caricate qui restano disponibili solo in questa scena.'}
            </Typography>
          </Box>
          {movableMedia.length > 0 && (
            <Button data-qa="move-media-open" size="small" startIcon={<DriveFileMoveRoundedIcon />} onClick={() => setMoveOpen(true)}>
              Sposta…
            </Button>
          )}
        </Stack>
        {canReorderPhotos ? (
          <DndContext sensors={photoSensors} collisionDetection={closestCenter} onDragEnd={reorderPhotos}>
            <SortableContext items={selectedImageBlocks.map((block) => block.id)} strategy={rectSortingStrategy}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 1 }}>
                {selectedImageBlocks.map((block, index) => {
                  const asset = media.find((item) => item.id === block.mediaId) ?? sceneMedia.find((item) => item.id === block.mediaId);
                  if (!asset) return null;
                  return <SortableMediaLibraryCard
                    key={block.id}
                    id={block.id}
                    asset={asset}
                    selectedIndex={index}
                    selectedCount={selectedImageBlocks.length}
                    disabled={false}
                    isVideo={false}
                    mediaLabel={mediaLabel}
                    onSelect={() => addMedia(asset.id)}
                    onDelete={() => setMediaToDelete(asset)}
                  />;
                })}
                {unselectedSceneMedia.map((asset) => (
                  <MediaLibraryCard
                    key={asset.id}
                    asset={asset}
                    selectedIndex={-1}
                    selectedCount={selectedImageBlocks.length}
                    disabled={atImageLimit}
                    isVideo={false}
                    mediaLabel={mediaLabel}
                    onSelect={() => addMedia(asset.id)}
                    onDelete={() => setMediaToDelete(asset)}
                  />
                ))}
              </Box>
            </SortableContext>
          </DndContext>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 1 }}>
            {sceneMedia.map((asset) => {
              const selectedIndex = selectedMediaIds.indexOf(asset.id);
              return <MediaLibraryCard
                key={asset.id}
                asset={asset}
                selectedIndex={selectedIndex}
                selectedCount={selectedMediaIds.length}
                disabled={atImageLimit && selectedIndex < 0}
                isVideo={mediaKind(asset) === 'video'}
                mediaLabel={mediaLabel}
                onSelect={() => addMedia(asset.id)}
                onDelete={() => setMediaToDelete(asset)}
              />;
            })}
          </Box>
        )}
      </Stack>}
      <Divider />
      {draft.blocks.map((block, index) => block.type === 'image' ? null : <BlockEditor key={block.id} block={block} onChange={(patch) => updateBlock(index, patch)} onRemove={() => setDraft((value) => value ? { ...value, blocks: value.blocks.filter((_, item) => item !== index) } : value)} />)}
      <Stack direction="row" justifyContent="flex-end"><Button data-qa="toggle-scene-visibility" onClick={() => setDraft((value) => value ? { ...value, isHidden: !value.isHidden } : value)}>{draft.isHidden ? 'Mostra nella pubblicazione' : 'Nascondi dalla pubblicazione'}</Button></Stack>
    </Stack>
    <Dialog open={Boolean(mediaToDelete)} onClose={() => !isDeletingMedia && setMediaToDelete(undefined)}>
      <DialogTitle>Cancellare {mediaToDelete?.originalFilename}?</DialogTitle>
      <DialogContent><Typography>Il media verrà rimosso da questa scena e da ogni altro riferimento in bozza. Se è presente in una versione già pubblicata, resterà archiviato solo per quella versione.</Typography></DialogContent>
      <DialogActions>
        <Button disabled={isDeletingMedia} onClick={() => setMediaToDelete(undefined)}>Annulla</Button>
        <Button data-qa="confirm-delete-media" color="error" variant="contained" disabled={isDeletingMedia} onClick={deleteMedia}>Cancella {mediaLabel}</Button>
      </DialogActions>
    </Dialog>
    <MoveMediaDialogs
      open={moveOpen}
      storyId={storyId}
      sourceMedia={movableMedia}
      chapters={chapters}
      scenes={scenes}
      sourceSceneId={scene.id}
      defaultChapterId={scene.chapterId}
      onClose={() => setMoveOpen(false)}
      onMoved={(result) => {
        const movedSet = new Set(result.mediaIds);
        setDraft((value) => value ? { ...value, blocks: value.blocks.filter((block) => !(block.type === 'image' || block.type === 'video') || !movedSet.has(block.mediaId)) } : value);
        onMediaMoved(result);
      }}
      onError={onError}
    />
  </Paper>;
}

function BlockEditor({ block, onChange, onRemove }: { block: ContentBlock; onChange: (patch: Partial<ContentBlock>) => void; onRemove: () => void }) {
  if (block.type === 'image') return null;
  if (block.type === 'video') return <Paper data-qa="video-block-editor" variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography>Video selezionato</Typography><Button size="small" color="inherit" onClick={onRemove}>Rimuovi</Button></Stack><Box component="video" data-qa="video-block-preview" src={apiUrl(`/media/${block.mediaId}/file`)} controls playsInline muted sx={{ width: '100%', maxHeight: 280, borderRadius: 1, background: '#171315' }} /><TextField fullWidth size="small" label="Descrizione" value={block.alt} onChange={(event) => onChange({ alt: event.target.value })} /></Stack></Paper>;
  return <Paper data-qa="text-block-editor" variant="outlined" sx={{ p: 1.5 }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Typography>Annotazione</Typography><Button size="small" color="inherit" onClick={onRemove}>Rimuovi</Button></Stack><TextField fullWidth size="small" label="Titolo" value={block.title ?? ''} onChange={(event) => onChange({ title: event.target.value })} sx={{ mt: 1 }} /><TextField fullWidth multiline minRows={3} size="small" label="Testo sull’immagine" value={block.body} onChange={(event) => onChange({ body: event.target.value })} sx={{ mt: 1 }} helperText="Compare sempre in basso sulla foto." /></Paper>;
}
