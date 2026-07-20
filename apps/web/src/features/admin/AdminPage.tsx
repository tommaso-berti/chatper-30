import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, IconButton, List, ListItemButton, Paper, Slider, Stack, TextField, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import PhotoLibraryRoundedIcon from '@mui/icons-material/PhotoLibraryRounded';
import PreviewRoundedIcon from '@mui/icons-material/PreviewRounded';
import PublishRoundedIcon from '@mui/icons-material/PublishRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { maxBlocksForLayout, validatePublication, validateSceneForPublication, type Chapter, type ContentBlock, type MediaAsset, type PublishIssue, type Scene, type Story } from '@capitolo30/shared';
import { ApiError, api, apiUrl } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';

type EditorData = { story: Story; chapters: Chapter[]; scenes: Scene[]; media: MediaAsset[]; publication: { version: number; publishedAt: string } | null; hasUnpublishedChanges: boolean; issues: PublishIssue[] };
type DeleteTarget = { type: 'chapter' | 'scene'; id: string; label: string } | null;

function normalizeBlocksForLayout(layout: Scene['layout'], blocks: ContentBlock[]): ContentBlock[] {
  if (layout === 'cover' || layout === 'fullscreen-image') return blocks.filter((block) => block.type === 'image').slice(0, 1);
  if (layout === 'image-caption') return [...blocks.filter((block) => block.type === 'image').slice(0, 1), ...blocks.filter((block) => block.type === 'text')].slice(0, 4);
  if (layout === 'split-images') return blocks.filter((block) => block.type === 'image').slice(0, 2);
  if (layout === 'photo-collage') return blocks.filter((block) => block.type === 'image').slice(0, 9);
  return blocks.filter((block) => block.type === 'text');
}

function computeIssues(scenes: Scene[], media: MediaAsset[]): PublishIssue[] {
  const issues = validatePublication(scenes);
  const availableMedia = new Set(media.map((asset) => asset.id));
  for (const scene of scenes) {
    if (scene.isHidden) continue;
    for (const block of scene.blocks) {
      if (block.type === 'image' && !availableMedia.has(block.mediaId)) {
        issues.push({ sceneId: scene.id, code: 'INVALID_MEDIA', message: 'contiene una foto non disponibile per questa storia' });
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
  return <Box ref={sortable.setNodeRef} {...sortable.attributes} {...sortable.listeners} sx={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, cursor: 'grab' }}>{children}</Box>;
}

function message(error: unknown) {
  if (error instanceof ApiError && error.code === 'PUBLISH_VALIDATION_FAILED') return 'Correggi le scene evidenziate prima di pubblicare.';
  return error instanceof Error ? error.message : 'REQUEST_FAILED';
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
    return { ...value, scenes, issues: computeIssues(scenes, value.media), hasUnpublishedChanges: true };
  }), [updateCache]);
  const onMediaAdded = useCallback((asset: MediaAsset) => updateCache((value) => {
    const media = [asset, ...value.media];
    return { ...value, media, issues: computeIssues(value.scenes, media) };
  }), [updateCache]);
  const onMediaDeleted = useCallback((id: string) => updateCache((value) => {
    const media = value.media.filter((asset) => asset.id !== id);
    const scenes = value.scenes.map((scene) => ({ ...scene, blocks: scene.blocks.filter((block) => block.type !== 'image' || block.mediaId !== id) }));
    return { ...value, media, scenes, issues: computeIssues(scenes, media), hasUnpublishedChanges: true };
  }), [updateCache]);

  const createChapter = useMutation({ mutationFn: () => api<Chapter>(`/admin/stories/${storyId}/chapters`, { method: 'POST', body: JSON.stringify({ title: 'Nuovo capitolo', subtitle: '' }) }), onSuccess: async (chapter) => { await refresh(); setSelectedChapter(chapter.id); }, onError: fail });
  const createScene = useMutation({ mutationFn: () => api<Scene>(`/admin/stories/${storyId}/scenes`, { method: 'POST', body: JSON.stringify({ chapterId: selectedChapter, layout: 'image-caption' }) }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); }, onError: fail });
  const duplicate = useMutation({ mutationFn: (id: string) => api<Scene>(`/admin/scenes/${id}/duplicate`, { method: 'POST' }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); }, onError: fail });
  const publish = useMutation({ mutationFn: () => api<{ version: number; unchanged: boolean }>(`/admin/stories/${storyId}/publish`, { method: 'POST' }), onSuccess: async (result) => { setNotice(result.unchanged ? 'La versione pubblicata è già aggiornata.' : `Pubblicata versione ${result.version}.`); await refresh(); }, onError: fail });
  const deleteMutation = useMutation({
    mutationFn: (target: Exclude<DeleteTarget, null>) => api(target.type === 'chapter' ? `/admin/chapters/${target.id}` : `/admin/scenes/${target.id}`, { method: 'DELETE' }),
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
  const reorder = async (kind: 'chapters' | 'scenes', event: DragEndEvent) => {
    if (!event.over || event.active.id === event.over.id || !data || !storyId) return;
    const items = kind === 'chapters' ? data.chapters : chapterScenes;
    const from = items.findIndex((item) => item.id === event.active.id); const to = items.findIndex((item) => item.id === event.over!.id);
    const ids = kind === 'chapters' ? arrayMove(data.chapters, from, to).map((item) => item.id) : arrayMove(chapterScenes, from, to).map((item) => item.id);
    try { await api(kind === 'chapters' ? `/admin/stories/${storyId}/chapters/reorder` : `/admin/chapters/${selectedChapter}/scenes/reorder`, { method: 'POST', body: JSON.stringify({ ids }) }); await refresh(); } catch (reason) { fail(reason); }
  };
  const logout = async () => { try { const result = await api<{ logoutUrl: string | null }>('/auth/logout', { method: 'POST' }); window.location.assign(result.logoutUrl ?? '/admin'); } catch (reason) { fail(reason); } };

  if (session.isLoading) return <Box sx={{ p: 4 }}>Caricamento…</Box>;
  if (!session.data?.user) return <Box data-qa="admin-login-page" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}><Paper sx={{ p: 5, textAlign: 'center', maxWidth: 450 }}><Typography variant="h2" sx={{ fontSize: '3rem' }}>Editor</Typography><Typography color="text.secondary" sx={{ my: 2 }}>Accedi per continuare a scrivere la storia.</Typography><Button data-qa="admin-login" variant="contained" href={apiUrl('/auth/login')}>Accedi con Auth0</Button></Paper></Box>;
  if (editor.isError) return <Box sx={{ p: 4 }}><Alert severity="error">{message(editor.error)}</Alert></Box>;
  if (!data || !storyId) return <Box sx={{ p: 4 }}>Caricamento dell'editor…</Box>;
  return <Box data-qa="story-editor" sx={{ height: '100vh', boxSizing: 'border-box', overflow: 'hidden', p: { xs: 1.5, md: 2 }, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 1.5 }}>
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1}><Box><Typography variant="h2" sx={{ fontSize: '2.4rem' }}>{data.story.title}</Typography><Typography color="text.secondary">{data.hasUnpublishedChanges ? 'Modifiche non pubblicate' : data.publication ? `Pubblicato · versione ${data.publication.version}` : 'Bozza privata'} · {session.data.user.name}</Typography></Box><Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" sx={{ '& .MuiButton-root': { minHeight: 48 }, '& .MuiChip-root': { height: 48, '& .MuiChip-label': { px: 2, fontSize: '1rem' } }, '& .MuiIconButton-root': { width: 48, height: 48 } }}><Chip label={data.hasUnpublishedChanges ? 'Da pubblicare' : data.publication ? 'Pubblicato' : 'Bozza'} color={data.hasUnpublishedChanges ? 'warning' : 'primary'} /><Button data-qa="open-gallery" startIcon={<PhotoLibraryRoundedIcon />} onClick={() => navigate('/admin/galleria')}>Galleria</Button><Button data-qa="preview-draft" startIcon={<PreviewRoundedIcon />} onClick={() => window.location.assign(`/admin/preview/${storyId}`)}>Anteprima</Button><Button data-qa="admin-settings" startIcon={<SettingsRoundedIcon />} onClick={() => setSettingsOpen(true)}>Impostazioni</Button><Button data-qa="publish-story" variant="contained" startIcon={<PublishRoundedIcon />} onClick={() => publish.mutate()} disabled={publish.isPending || !data.hasUnpublishedChanges}>Pubblica</Button><IconButton data-qa="admin-logout" aria-label="Esci" onClick={logout}><LogoutRoundedIcon /></IconButton></Stack></Stack>
      {notice && <AutoDismissAlert severity="success" messageKey={notice} onDismiss={() => setNotice(undefined)} onClose={() => setNotice(undefined)}>{notice}</AutoDismissAlert>}
      {error && <AutoDismissAlert severity="error" messageKey={error} onDismiss={() => setError(undefined)} onClose={() => setError(undefined)}>{error}</AutoDismissAlert>}
      {data.issues.length > 0 && <AutoDismissAlert data-qa="publish-issues" severity="warning" messageKey={data.issues.map((issue) => `${issue.sceneId}:${issue.code}`).join('|')}>{data.issues.length} problemi da correggere prima di pubblicare.</AutoDismissAlert>}
    </Stack>
    <Box sx={{ minHeight: 0, overflow: 'hidden', display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '320px minmax(200px, .5fr) minmax(360px, 1.6fr)' }, gap: 2, alignItems: 'stretch' }}>
      <Paper data-qa="chapters-panel" sx={{ p: 1.25, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}><Typography fontWeight={700}>Capitoli</Typography><IconButton data-qa="create-chapter" aria-label="Nuovo capitolo" onClick={() => createChapter.mutate()}><AddRoundedIcon /></IconButton></Stack><Box sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}><DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void reorder('chapters', event)}><SortableContext items={data.chapters.map((chapter) => chapter.id)} strategy={verticalListSortingStrategy}><List disablePadding>{data.chapters.map((chapter) => <SortableRow key={chapter.id} id={chapter.id}><ListItemButton selected={chapter.id === selectedChapter} onClick={() => { setSelectedChapter(chapter.id); setSelectedScene(undefined); }} sx={{ borderRadius: 2, mb: .5 }}><Stack width="100%"><Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>{chapter.title}</Typography><Stack direction="row"><IconButton data-qa={`edit-chapter-${chapter.id}`} size="small" aria-label="Modifica capitolo" onClick={(event) => { event.stopPropagation(); setEditingChapter(chapter); }}><EditRoundedIcon fontSize="small" /></IconButton><IconButton data-qa={`delete-chapter-${chapter.id}`} size="small" aria-label="Cancella capitolo" onClick={(event) => { event.stopPropagation(); setDeleteTarget({ type: 'chapter', id: chapter.id, label: chapter.title }); }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton></Stack></Stack>{chapter.subtitle && <Typography variant="caption" color="text.secondary">{chapter.subtitle}</Typography>}</Stack></ListItemButton></SortableRow>)}</List></SortableContext></DndContext></Box></Paper>
      <Paper data-qa="scenes-panel" sx={{ p: 1.25, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}><Typography fontWeight={700}>Scene</Typography><IconButton data-qa="create-scene" aria-label="Nuova scena" onClick={() => createScene.mutate()} disabled={!selectedChapter}><AddRoundedIcon /></IconButton></Stack><Box sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}><DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void reorder('scenes', event)}><SortableContext items={chapterScenes.map((scene) => scene.id)} strategy={verticalListSortingStrategy}><List disablePadding>{chapterScenes.map((scene) => <SortableRow key={scene.id} id={scene.id}><ListItemButton selected={scene.id === selectedScene} onClick={() => setSelectedScene(scene.id)} sx={{ borderRadius: 2, mb: .5 }}><Stack direction="row" justifyContent="space-between" alignItems="center" width="100%"><Typography>{scene.order + 1}. {scene.layout}</Typography><Stack direction="row" alignItems="center">{scene.isHidden && <Chip size="small" label="nascosta" />}<IconButton data-qa={`delete-scene-${scene.id}`} size="small" aria-label="Cancella scena" onClick={(event) => { event.stopPropagation(); setDeleteTarget({ type: 'scene', id: scene.id, label: `Scena ${scene.order + 1}` }); }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton></Stack></Stack></ListItemButton></SortableRow>)}</List></SortableContext></DndContext></Box></Paper>
      <SceneEditor deletedSceneId={deletedSceneId} scene={activeScene} media={data.media} storyId={storyId} issues={data.issues} onSaved={onSceneSaved} onMediaAdded={onMediaAdded} onMediaDeleted={onMediaDeleted} onDuplicate={() => activeScene && duplicate.mutate(activeScene.id)} onError={fail} />
    </Box>
    <StorySettings open={settingsOpen} story={data.story} onClose={() => setSettingsOpen(false)} onSaved={(story) => updateCache((value) => ({ ...value, story, hasUnpublishedChanges: true }))} onError={fail} />
    <ChapterSettings chapter={editingChapter} onClose={() => setEditingChapter(undefined)} onSaved={(chapter) => updateCache((value) => ({ ...value, chapters: value.chapters.map((item) => item.id === chapter.id ? chapter : item), hasUnpublishedChanges: true }))} onError={fail} />
    <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)}><DialogTitle>Cancellare {deleteTarget?.label}?</DialogTitle><DialogContent><Typography>La modifica resta privata finché non pubblichi una nuova versione. Gli snapshot già pubblicati non vengono alterati.</Typography></DialogContent><DialogActions><Button onClick={() => setDeleteTarget(null)}>Annulla</Button><Button data-qa="confirm-delete" color="error" variant="contained" disabled={deleteMutation.isPending} onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget)}>Cancella</Button></DialogActions></Dialog>
  </Box>;
}

function ChapterSettings({ chapter, onClose, onSaved, onError }: { chapter?: Chapter; onClose: () => void; onSaved: (chapter: Chapter) => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState(chapter);
  useEffect(() => setDraft(chapter), [chapter]);
  const save = async () => { if (!draft) return; try { onSaved(await api<Chapter>(`/admin/chapters/${draft.id}`, { method: 'PATCH', body: JSON.stringify({ title: draft.title, subtitle: draft.subtitle }) })); onClose(); } catch (error) { onError(error); } };
  return <Dialog open={Boolean(draft)} onClose={onClose} fullWidth maxWidth="xs"><DialogTitle>Modifica capitolo</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><TextField data-qa="chapter-title" label="Titolo" value={draft?.title ?? ''} onChange={(event) => draft && setDraft({ ...draft, title: event.target.value })} /><TextField data-qa="chapter-subtitle" label="Sottotitolo" value={draft?.subtitle ?? ''} onChange={(event) => draft && setDraft({ ...draft, subtitle: event.target.value })} /></Stack></DialogContent><DialogActions><Button onClick={onClose}>Annulla</Button><Button data-qa="save-chapter" variant="contained" onClick={save}>Salva capitolo</Button></DialogActions></Dialog>;
}

function StorySettings({ open, story, onClose, onSaved, onError }: { open: boolean; story: Story; onClose: () => void; onSaved: (story: Story) => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState(story); const [pin, setPin] = useState('');
  useEffect(() => setDraft(story), [story]);
  const save = async () => { try { onSaved(await api<Story>(`/admin/stories/${story.id}`, { method: 'PATCH', body: JSON.stringify({ title: draft.title, subtitle: draft.subtitle, dedication: draft.dedication, defaultSceneDurationMs: draft.defaultSceneDurationMs }) })); onClose(); } catch (error) { onError(error); } };
  const savePin = async () => { try { await api(`/admin/stories/${story.id}/pin`, { method: 'PUT', body: JSON.stringify({ pin }) }); setPin(''); } catch (error) { onError(error); } };
  return <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm"><DialogTitle>Impostazioni storia</DialogTitle><DialogContent><Stack spacing={2} sx={{ pt: 1 }}><TextField data-qa="story-title" label="Titolo" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /><TextField data-qa="story-subtitle" label="Sottotitolo" value={draft.subtitle} onChange={(event) => setDraft({ ...draft, subtitle: event.target.value })} /><TextField data-qa="story-dedication" label="Dedica finale" value={draft.dedication} onChange={(event) => setDraft({ ...draft, dedication: event.target.value })} multiline minRows={3} helperText="Compare nella pagina di chiusura del player." /><TextField label="Durata predefinita (secondi)" type="number" value={draft.defaultSceneDurationMs / 1000} onChange={(event) => setDraft({ ...draft, defaultSceneDurationMs: Math.max(3, Number(event.target.value)) * 1000 })} /><Divider /><TextField data-qa="viewer-pin" label="Nuovo PIN viewer" type="password" value={pin} inputProps={{ inputMode: 'numeric', maxLength: 12 }} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))} helperText="Il PIN entra in vigore subito." /><Button data-qa="save-viewer-pin" disabled={pin.length < 6} onClick={savePin}>Aggiorna PIN</Button></Stack></DialogContent><DialogActions><Button onClick={onClose}>Annulla</Button><Button data-qa="save-story-settings" variant="contained" onClick={save}>Salva impostazioni</Button></DialogActions></Dialog>;
}

function SceneEditor({ deletedSceneId, scene, media, storyId, issues, onSaved, onMediaAdded, onMediaDeleted, onDuplicate, onError }: { deletedSceneId?: string; scene?: Scene; media: MediaAsset[]; storyId: string; issues: PublishIssue[]; onSaved: (scene: Scene) => void; onMediaAdded: (asset: MediaAsset) => void; onMediaDeleted: (id: string) => void; onDuplicate: () => void; onError: (error: unknown) => void }) {
  const [draft, setDraft] = useState<Scene>(); const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved'); const timer = useRef<number | undefined>(undefined);
  const draftRef = useRef<Scene | undefined>(undefined);
  const sceneRef = useRef<Scene | undefined>(undefined);
  const [mediaToDelete, setMediaToDelete] = useState<MediaAsset>();
  const [isDeletingMedia, setIsDeletingMedia] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const createImageBlock = (mediaId: string): ContentBlock => ({ id: crypto.randomUUID(), type: 'image', mediaId, alt: '', focalPoint: { x: .5, y: .5 } });
  const appendImageBlock = (sourceScene: Scene, mediaId: string): Scene => ({ ...sourceScene, blocks: normalizeBlocksForLayout(sourceScene.layout, [...sourceScene.blocks, createImageBlock(mediaId)]) });
  const persistScene = useCallback(async (sourceScene: Scene, sourceDraft: Scene) => {
    const saved = await api<Scene>(`/admin/scenes/${sourceScene.id}`, { method: 'PATCH', body: JSON.stringify({ layout: sourceDraft.layout, durationMs: sourceDraft.durationMs, blocks: sourceDraft.blocks, isHidden: sourceDraft.isHidden }) });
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
    setDraft(scene); setSaveState('saved');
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
  if (!scene || !draft) return <Paper data-qa="scene-editor-empty" sx={{ p: 4, minHeight: 0, overflow: 'auto' }}><Typography color="text.secondary">Seleziona o crea una scena.</Typography></Paper>;
  const addText = () => setDraft((value) => value ? { ...value, blocks: [...value.blocks, { id: crypto.randomUUID(), type: 'text', title: '', body: 'Un ricordo da scrivere.', placement: 'bottom-left' }] } : value);
  const addImage = (mediaId: string) => {
    const asset = media.find((item) => item.id === mediaId);
    if (asset?.sceneId && asset.sceneId !== scene.id) return;
    setDraft((value) => value ? appendImageBlock(value, mediaId) : value);
  };
  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    const targetScene = draftRef.current;
    if (!files.length || !targetScene) return;
    setIsUploading(true);
    try {
      for (const file of files) {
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
      event.target.value = '';
    }
  };
  const updateBlock = (index: number, patch: Partial<ContentBlock>) => setDraft((value) => value ? { ...value, blocks: value.blocks.map((block, item) => item === index ? { ...block, ...patch } as ContentBlock : block) } : value);
  const changeLayout = (layout: Scene['layout']) => setDraft((value) => value ? { ...value, layout, blocks: normalizeBlocksForLayout(layout, value.blocks) } : value);
  const sceneIssues = draft ? validateSceneForPublication(draft) : issues.filter((issue) => issue.sceneId === scene.id);
  const moveBlock = (from: number, to: number) => setDraft((value) => value ? { ...value, blocks: arrayMove(value.blocks, from, to) } : value);
  const allowsText = draft.layout === 'image-caption' || draft.layout === 'text-letter';
  const allowsImages = draft.layout !== 'text-letter';
  const blockLimit = maxBlocksForLayout(draft.layout);
  const atBlockLimit = draft.blocks.length >= blockLimit;
  const selectedMediaIds = draft.blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image').map((block) => block.mediaId);
  const sceneMedia = media.filter((asset) => asset.sceneId === scene.id || selectedMediaIds.includes(asset.id));
  const deleteMedia = async () => { if (!mediaToDelete || isDeletingMedia) return; setIsDeletingMedia(true); try { await api(`/admin/media/${mediaToDelete.id}`, { method: 'DELETE' }); setDraft((value) => value ? { ...value, blocks: value.blocks.filter((block) => block.type !== 'image' || block.mediaId !== mediaToDelete.id) } : value); onMediaDeleted(mediaToDelete.id); setMediaToDelete(undefined); } catch (error) { onError(error); } finally { setIsDeletingMedia(false); } };
  return <Paper data-qa="scene-editor" sx={{ p: { xs: 2, md: 3 }, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}><Stack spacing={2} sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}><Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography fontWeight={700}>Componi la scena</Typography><Typography variant="caption" color={saveState === 'error' ? 'error.main' : 'text.secondary'}>{saveState === 'saving' ? 'Salvataggio…' : saveState === 'error' ? 'Errore di salvataggio' : 'Salvato'}</Typography></Box><IconButton data-qa="duplicate-scene" aria-label="Duplica scena" onClick={onDuplicate}><ContentCopyRoundedIcon /></IconButton></Stack>{sceneIssues.map((issue) => <AutoDismissAlert key={issue.code} severity="warning" messageKey={`${issue.sceneId ?? scene.id}:${issue.code}:${issue.message}`}>Questa scena {issue.message}.</AutoDismissAlert>)}<TextField select data-qa="scene-layout" label="Layout" value={draft.layout} onChange={(event) => changeLayout(event.target.value as Scene['layout'])} SelectProps={{ native: true }}><option value="cover">Copertina</option><option value="fullscreen-image">Foto fullscreen</option><option value="image-caption">Foto e annotazione</option><option value="split-images">Due foto</option><option value="photo-collage">Collage 3×3</option><option value="text-letter">Lettera</option></TextField><TextField label="Durata (secondi)" type="number" value={draft.durationMs / 1000} onChange={(event) => setDraft((value) => value ? { ...value, durationMs: Math.max(3, Number(event.target.value)) * 1000 } : value)} inputProps={{ min: 3, max: 60 }} /><Stack direction="row" spacing={1} flexWrap="wrap"><Button data-qa="add-text-block" size="small" onClick={addText} disabled={!allowsText || atBlockLimit}>Aggiungi testo</Button><Button data-qa="upload-image" size="small" component="label" startIcon={<CloudUploadRoundedIcon />} disabled={!allowsImages || isUploading}>{isUploading ? 'Caricamento…' : 'Carica foto'}<input hidden type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={upload} /></Button></Stack>{sceneMedia.length > 0 && allowsImages && <Stack data-qa="media-library" spacing={.75}><Box><Typography fontWeight={700}>Foto di questa scena</Typography><Typography variant="caption" color="text.secondary">{draft.layout === 'photo-collage' ? `Seleziona 9 foto per il collage (${selectedMediaIds.length}/9).` : 'Le foto caricate qui restano disponibili solo in questa scena.'}</Typography></Box><Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 1 }}>{sceneMedia.map((asset) => {
    const selectedIndex = selectedMediaIds.indexOf(asset.id);
    const isSelected = selectedIndex !== -1;
    return <Box key={asset.id} sx={{ position: 'relative' }}><Button data-qa={`add-media-${asset.id}`} variant="outlined" size="small" disabled={atBlockLimit && !isSelected} onClick={() => addImage(asset.id)} sx={{ width: '100%', p: .75, display: 'grid', gap: .5, justifyItems: 'stretch', borderColor: isSelected ? 'primary.main' : 'divider', bgcolor: isSelected ? 'rgba(171, 106, 122, .16)' : 'background.paper', boxShadow: isSelected ? '0 0 0 2px rgba(171, 106, 122, .18)' : 'none', '&:hover': { borderColor: 'primary.main', bgcolor: isSelected ? 'rgba(171, 106, 122, .22)' : 'rgba(171, 106, 122, .06)' } }}><Box component="img" src={apiUrl(`/media/${asset.id}/thumbnail`)} alt="" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1 }} /><Typography variant="caption" noWrap>{asset.originalFilename}</Typography><Typography variant="caption" fontWeight={700}>{isSelected ? selectedMediaIds.length > 1 ? `Selezionata (${selectedIndex + 1}/${selectedMediaIds.length})` : 'Selezionata' : 'Aggiungi alla scena'}</Typography></Button>{isSelected && <Box data-qa={`selected-media-${asset.id}`} sx={{ position: 'absolute', left: 8, top: 8, px: .75, py: .25, borderRadius: 999, bgcolor: 'primary.main', color: 'primary.contrastText', fontSize: 11, fontWeight: 700, lineHeight: 1.4 }}>In scena</Box>}<IconButton data-qa={`delete-media-${asset.id}`} aria-label={`Cancella foto ${asset.originalFilename}`} size="small" color="error" onClick={() => setMediaToDelete(asset)} sx={{ position: 'absolute', top: 2, right: 2, bgcolor: 'background.paper', boxShadow: 1 }}><DeleteOutlineRoundedIcon fontSize="small" /></IconButton></Box>;
  })}</Box></Stack>}<Divider />{draft.blocks.map((block, index) => <BlockEditor key={block.id} block={block} onChange={(patch) => updateBlock(index, patch)} onRemove={() => setDraft((value) => value ? { ...value, blocks: value.blocks.filter((_, item) => item !== index) } : value)} onMoveUp={index ? () => moveBlock(index, index - 1) : undefined} onMoveDown={index < draft.blocks.length - 1 ? () => moveBlock(index, index + 1) : undefined} />)}<Stack direction="row" justifyContent="flex-end"><Button data-qa="toggle-scene-visibility" onClick={() => setDraft((value) => value ? { ...value, isHidden: !value.isHidden } : value)}>{draft.isHidden ? 'Mostra nella pubblicazione' : 'Nascondi dalla pubblicazione'}</Button></Stack></Stack><Dialog open={Boolean(mediaToDelete)} onClose={() => !isDeletingMedia && setMediaToDelete(undefined)}><DialogTitle>Cancellare {mediaToDelete?.originalFilename}?</DialogTitle><DialogContent><Typography>La foto verrà rimossa da questa scena e da ogni altro riferimento in bozza. Se è presente in una versione già pubblicata, resterà archiviata solo per quella versione.</Typography></DialogContent><DialogActions><Button disabled={isDeletingMedia} onClick={() => setMediaToDelete(undefined)}>Annulla</Button><Button data-qa="confirm-delete-media" color="error" variant="contained" disabled={isDeletingMedia} onClick={deleteMedia}>Cancella foto</Button></DialogActions></Dialog></Paper>;
}

function BlockEditor({ block, onChange, onRemove, onMoveUp, onMoveDown }: { block: ContentBlock; onChange: (patch: Partial<ContentBlock>) => void; onRemove: () => void; onMoveUp?: () => void; onMoveDown?: () => void }) {
  const actions = <Stack direction="row"><IconButton size="small" aria-label="Sposta blocco su" disabled={!onMoveUp} onClick={onMoveUp}><KeyboardArrowUpRoundedIcon fontSize="small" /></IconButton><IconButton size="small" aria-label="Sposta blocco giù" disabled={!onMoveDown} onClick={onMoveDown}><KeyboardArrowDownRoundedIcon fontSize="small" /></IconButton><Button size="small" color="inherit" onClick={onRemove}>Rimuovi</Button></Stack>;
  if (block.type === 'image')   return <Paper data-qa="image-block-editor" variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1}><Stack direction="row" justifyContent="space-between"><Typography>Immagine selezionata</Typography>{actions}</Stack><TextField fullWidth size="small" label="Descrizione" value={block.alt} onChange={(event) => onChange({ alt: event.target.value })} /><Typography variant="caption">Punto focale orizzontale</Typography><Slider value={block.focalPoint.x * 100} onChange={(_, value) => onChange({ focalPoint: { ...block.focalPoint, x: Number(value) / 100 } })} /><Typography variant="caption">Punto focale verticale</Typography><Slider value={block.focalPoint.y * 100} onChange={(_, value) => onChange({ focalPoint: { ...block.focalPoint, y: Number(value) / 100 } })} /><Typography variant="caption" color="text.secondary">Il punto focale dice quale parte della foto deve restare visibile quando il layout la ritaglia. `50 / 50` tiene il centro; spostalo verso il soggetto se la scena è `fullscreen` o `copertina`.</Typography></Stack></Paper>;
  return <Paper data-qa="text-block-editor" variant="outlined" sx={{ p: 1.5 }}><Stack direction="row" justifyContent="space-between"><Typography>Testo</Typography>{actions}</Stack><TextField fullWidth size="small" label="Titolo" value={block.title ?? ''} onChange={(event) => onChange({ title: event.target.value })} sx={{ mt: 1 }} /><TextField fullWidth multiline minRows={3} size="small" label="Annotazione" value={block.body} onChange={(event) => onChange({ body: event.target.value })} sx={{ mt: 1 }} /></Paper>;
}

