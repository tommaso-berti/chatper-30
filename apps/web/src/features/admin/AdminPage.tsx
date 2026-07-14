import { ChangeEvent, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, Divider, IconButton, List, ListItemButton, Paper, Stack, TextField, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import PublishRoundedIcon from '@mui/icons-material/PublishRounded';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Chapter, ContentBlock, MediaAsset, Scene, Story } from '@capitolo30/shared';
import { api } from '../../api/client.js';

type EditorData = { story: Story; chapters: Chapter[]; scenes: Scene[]; media: MediaAsset[] };

function SortableChapter({ chapter, selected, onClick }: { chapter: Chapter; selected: boolean; onClick: () => void }) {
  const sortable = useSortable({ id: chapter.id });
  return <ListItemButton ref={sortable.setNodeRef} {...sortable.attributes} {...sortable.listeners} selected={selected} onClick={onClick} sx={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, borderRadius: 2, mb: .5, cursor: 'grab' }}><Stack><Typography fontWeight={700}>{chapter.title}</Typography>{chapter.subtitle && <Typography variant="caption" color="text.secondary">{chapter.subtitle}</Typography>}</Stack></ListItemButton>;
}

function sessionQuery() { return api<{ user: { name: string } | null }>('/auth/session'); }

export function AdminPage() {
  const queryClient = useQueryClient();
  const [selectedChapter, setSelectedChapter] = useState<string>();
  const [selectedScene, setSelectedScene] = useState<string>();
  const [notice, setNotice] = useState('');
  const session = useQuery({ queryKey: ['auth-session'], queryFn: sessionQuery });
  const stories = useQuery({ queryKey: ['stories'], queryFn: () => api<{ stories: Story[] }>('/admin/stories'), enabled: Boolean(session.data?.user) });
  const storyId = stories.data?.stories[0]?.id;
  const editor = useQuery({ queryKey: ['editor', storyId], queryFn: () => api<EditorData>(`/admin/stories/${storyId}`), enabled: Boolean(storyId) });
  const data = editor.data;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['editor', storyId] });
  useEffect(() => { if (data && !selectedChapter) setSelectedChapter(data.chapters[0]?.id); }, [data, selectedChapter]);
  const chapterScenes = useMemo(() => data?.scenes.filter((scene) => scene.chapterId === selectedChapter).sort((a, b) => a.order - b.order) ?? [], [data, selectedChapter]);
  useEffect(() => { if (chapterScenes.length && !chapterScenes.some((scene) => scene.id === selectedScene)) setSelectedScene(chapterScenes[0].id); }, [chapterScenes, selectedScene]);
  const activeScene = chapterScenes.find((scene) => scene.id === selectedScene);

  const createChapter = useMutation({ mutationFn: () => api(`/admin/stories/${storyId}/chapters`, { method: 'POST', body: JSON.stringify({ title: 'Nuovo capitolo', subtitle: '' }) }), onSuccess: refresh });
  const createScene = useMutation({ mutationFn: () => api<Scene>(`/admin/stories/${storyId}/scenes`, { method: 'POST', body: JSON.stringify({ chapterId: selectedChapter, layout: 'image-caption' }) }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); } });
  const publish = useMutation({ mutationFn: () => api<{ version: number }>(`/admin/stories/${storyId}/publish`, { method: 'POST' }), onSuccess: (result) => { setNotice(`Pubblicata versione ${result.version}.`); refresh(); } });
  const duplicate = useMutation({ mutationFn: (id: string) => api<Scene>(`/admin/scenes/${id}/duplicate`, { method: 'POST' }), onSuccess: async (scene) => { await refresh(); setSelectedScene(scene.id); } });
  const handleChapterDrag = async ({ active, over }: DragEndEvent) => { if (!over || active.id === over.id || !data || !storyId) return; const oldIndex = data.chapters.findIndex((chapter) => chapter.id === active.id); const newIndex = data.chapters.findIndex((chapter) => chapter.id === over.id); const ids = arrayMove(data.chapters, oldIndex, newIndex).map((chapter) => chapter.id); await api(`/admin/stories/${storyId}/chapters/reorder`, { method: 'POST', body: JSON.stringify({ ids }) }); refresh(); };
  if (session.isLoading) return <Box sx={{ p: 4 }}>Caricamento…</Box>;
  if (!session.data?.user) return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}><Paper sx={{ p: 5, textAlign: 'center', maxWidth: 450 }}><Typography variant="h2" sx={{ fontSize: '3rem' }}>Editor</Typography><Typography color="text.secondary" sx={{ my: 2 }}>Accedi per continuare a scrivere la storia.</Typography><Button data-qa="admin-login" variant="contained" href="/api/v1/auth/login">Accedi con Auth0</Button></Paper></Box>;
  if (!data) return <Box sx={{ p: 4 }}>Caricamento dell'editor…</Box>;
  return <Box data-qa="story-editor" sx={{ minHeight: '100vh', p: { xs: 1.5, md: 3 }, display: 'grid', gridTemplateRows: 'auto 1fr', gap: 2 }}>
    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1}><Box><Typography variant="h2" sx={{ fontSize: '2.4rem' }}>{data.story.title}</Typography><Typography color="text.secondary">Bozza privata · {session.data.user.name}</Typography></Box><Stack direction="row" spacing={1}><Chip label={data.story.status === 'published' ? 'Pubblicato' : 'Bozza'} color={data.story.status === 'published' ? 'primary' : 'default'} /><Button data-qa="publish-story" variant="contained" startIcon={<PublishRoundedIcon />} onClick={() => publish.mutate()} disabled={publish.isPending}>Pubblica</Button></Stack></Stack>
    {notice && <Alert severity="success" onClose={() => setNotice('')}>{notice}</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '250px minmax(260px, .8fr) minmax(360px, 1.5fr)' }, gap: 2, alignItems: 'start' }}>
      <Paper sx={{ p: 1.25 }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}><Typography fontWeight={700}>Capitoli</Typography><IconButton aria-label="Nuovo capitolo" onClick={() => createChapter.mutate()}><AddRoundedIcon /></IconButton></Stack><DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleChapterDrag}><SortableContext items={data.chapters.map((chapter) => chapter.id)} strategy={verticalListSortingStrategy}><List disablePadding>{data.chapters.map((chapter) => <SortableChapter key={chapter.id} chapter={chapter} selected={chapter.id === selectedChapter} onClick={() => { setSelectedChapter(chapter.id); setSelectedScene(undefined); }} />)}</List></SortableContext></DndContext></Paper>
      <Paper sx={{ p: 1.25 }}><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 1 }}><Typography fontWeight={700}>Scene</Typography><IconButton aria-label="Nuova scena" onClick={() => createScene.mutate()} disabled={!selectedChapter}><AddRoundedIcon /></IconButton></Stack><List disablePadding>{chapterScenes.map((scene) => <ListItemButton key={scene.id} selected={scene.id === selectedScene} onClick={() => setSelectedScene(scene.id)} sx={{ borderRadius: 2, mb: .5 }}><Stack direction="row" justifyContent="space-between" width="100%"><Typography>{scene.order + 1}. {scene.layout}</Typography>{scene.isHidden && <Chip size="small" label="nascosta" />}</Stack></ListItemButton>)}</List></Paper>
      <SceneEditor scene={activeScene} media={data.media} storyId={storyId!} onRefresh={refresh} onDuplicate={() => activeScene && duplicate.mutate(activeScene.id)} />
    </Box>
  </Box>;
}

function SceneEditor({ scene, media, storyId, onRefresh, onDuplicate }: { scene?: Scene; media: MediaAsset[]; storyId: string; onRefresh: () => void; onDuplicate: () => void }) {
  const [draft, setDraft] = useState<Scene>();
  useEffect(() => setDraft(scene), [scene]);
  if (!scene || !draft) return <Paper sx={{ p: 4 }}><Typography color="text.secondary">Seleziona o crea una scena.</Typography></Paper>;
  const save = async () => { await api(`/admin/scenes/${scene.id}`, { method: 'PATCH', body: JSON.stringify({ layout: draft.layout, durationMs: draft.durationMs, blocks: draft.blocks, isHidden: draft.isHidden }) }); onRefresh(); };
  const addText = () => setDraft((value) => value && ({ ...value, blocks: [...value.blocks, { id: crypto.randomUUID(), type: 'text', title: '', body: 'Un ricordo da scrivere.', placement: 'bottom-left' }] }));
  const addImage = (mediaId: string) => setDraft((value) => value && ({ ...value, blocks: [...value.blocks, { id: crypto.randomUUID(), type: 'image', mediaId, alt: '', focalPoint: { x: .5, y: .5 } }] }));
  const upload = async (event: ChangeEvent<HTMLInputElement>) => { const file = event.target.files?.[0]; if (!file) return; const form = new FormData(); form.set('storyId', storyId); form.set('file', file); const result = await api<MediaAsset>('/admin/media', { method: 'POST', body: form }); addImage(result.id); onRefresh(); };
  const updateBlock = (index: number, patch: Partial<ContentBlock>) => setDraft((value) => value && ({ ...value, blocks: value.blocks.map((block, itemIndex) => itemIndex === index ? { ...block, ...patch } as ContentBlock : block) }));
  return <Paper sx={{ p: { xs: 2, md: 3 } }}><Stack spacing={2}><Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>Componi la scena</Typography><IconButton aria-label="Duplica scena" onClick={onDuplicate}><ContentCopyRoundedIcon /></IconButton></Stack><TextField select label="Layout" value={draft.layout} onChange={(event) => setDraft({ ...draft, layout: event.target.value as Scene['layout'] })} SelectProps={{ native: true }}><option value="cover">Copertina</option><option value="fullscreen-image">Foto fullscreen</option><option value="image-caption">Foto e annotazione</option><option value="split-images">Due foto</option><option value="text-letter">Lettera</option></TextField><TextField label="Durata (secondi)" type="number" value={draft.durationMs / 1000} onChange={(event) => setDraft({ ...draft, durationMs: Math.max(3, Number(event.target.value)) * 1000 })} inputProps={{ min: 3, max: 60 }} /><Stack direction="row" spacing={1} flexWrap="wrap"><Button size="small" onClick={addText} disabled={draft.blocks.length >= 4}>Aggiungi testo</Button><Button size="small" component="label" startIcon={<CloudUploadRoundedIcon />} disabled={draft.blocks.length >= 4}>Carica foto<input hidden type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={upload} /></Button>{media.slice(0, 8).map((asset) => <Button key={asset.id} size="small" onClick={() => addImage(asset.id)} disabled={draft.blocks.length >= 4}>Foto</Button>)}</Stack><Divider />{draft.blocks.map((block, index) => <BlockEditor key={block.id} block={block} onChange={(patch) => updateBlock(index, patch)} onRemove={() => setDraft({ ...draft, blocks: draft.blocks.filter((_, itemIndex) => itemIndex !== index) })} />)}<Stack direction="row" justifyContent="flex-end" spacing={1}><Button onClick={() => setDraft({ ...draft, isHidden: !draft.isHidden })}>{draft.isHidden ? 'Mostra' : 'Nascondi'}</Button><Button variant="contained" onClick={save}>Salva scena</Button></Stack></Stack></Paper>;
}

function BlockEditor({ block, onChange, onRemove }: { block: ContentBlock; onChange: (patch: Partial<ContentBlock>) => void; onRemove: () => void }) {
  if (block.type === 'image') return <Paper variant="outlined" sx={{ p: 1.5 }}><Stack direction="row" justifyContent="space-between"><Typography>Immagine selezionata</Typography><Button size="small" color="inherit" onClick={onRemove}>Rimuovi</Button></Stack><TextField fullWidth size="small" label="Descrizione" value={block.alt} onChange={(event) => onChange({ alt: event.target.value })} sx={{ mt: 1 }} /></Paper>;
  return <Paper variant="outlined" sx={{ p: 1.5 }}><Stack direction="row" justifyContent="space-between"><Typography>Testo</Typography><Button size="small" color="inherit" onClick={onRemove}>Rimuovi</Button></Stack><TextField fullWidth size="small" label="Titolo" value={block.title ?? ''} onChange={(event) => onChange({ title: event.target.value })} sx={{ mt: 1 }} /><TextField fullWidth multiline minRows={3} size="small" label="Annotazione" value={block.body} onChange={(event) => onChange({ body: event.target.value })} sx={{ mt: 1 }} /></Paper>;
}
