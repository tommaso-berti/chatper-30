import { useEffect, useMemo, useState } from 'react';
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, List, ListItemButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import type { Chapter, MediaAsset, Scene, SceneLayout } from '@capitolo30/shared';
import { api, apiUrl } from '../../api/client.js';

export type MoveMediaResult = {
  mediaIds: string[];
  targetSceneId: string;
  media: MediaAsset[];
  createdScene?: Scene;
};

type MoveMediaDialogsProps = {
  open: boolean;
  storyId: string;
  sourceMedia: MediaAsset[];
  chapters: Chapter[];
  scenes: Scene[];
  sourceSceneId?: string;
  defaultChapterId?: string;
  onClose: () => void;
  onMoved: (result: MoveMediaResult) => void;
  onError: (error: unknown) => void;
};

type Step = 'select' | 'destination';

function isVideoAsset(asset: MediaAsset) {
  return (asset.kind ?? (asset.mimeType.startsWith('video/') ? 'video' : 'image')) === 'video';
}

/** Pick a sensible new-scene layout from the selected media count/kind. */
function suggestLayoutForMedia(assets: MediaAsset[]): SceneLayout {
  if (!assets.length) return 'photo-collage';
  const videos = assets.filter(isVideoAsset).length;
  const images = assets.length - videos;
  if (videos > 0 && images === 0) {
    if (videos === 1) return 'fullscreen-video';
    if (videos === 2) return 'split-videos';
    return 'fullscreen-video';
  }
  if (images === 1 && videos === 0) return 'fullscreen-image';
  if (images === 2 && videos === 0) return 'split-images';
  return 'photo-collage';
}

export function MoveMediaDialogs({
  open,
  storyId,
  sourceMedia,
  chapters,
  scenes,
  sourceSceneId,
  defaultChapterId,
  onClose,
  onMoved,
  onError
}: MoveMediaDialogsProps) {
  const [step, setStep] = useState<Step>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetSceneId, setTargetSceneId] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);
  const [newChapterId, setNewChapterId] = useState('');
  const [newLayout, setNewLayout] = useState<SceneLayout>('photo-collage');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep('select');
    setSelectedIds([]);
    setTargetSceneId('');
    setCreatingNew(false);
    setNewChapterId(defaultChapterId ?? chapters[0]?.id ?? '');
    setNewLayout('photo-collage');
    setBusy(false);
  }, [open, sourceMedia, defaultChapterId, chapters]);

  const destinationGroups = useMemo(() => {
    const sortedChapters = [...chapters].sort((a, b) => a.order - b.order);
    return sortedChapters.map((chapter) => ({
      chapter,
      scenes: scenes
        .filter((scene) => scene.chapterId === chapter.id && scene.id !== sourceSceneId)
        .sort((a, b) => a.order - b.order)
    })).filter((group) => group.scenes.length > 0 || creatingNew);
  }, [chapters, scenes, sourceSceneId, creatingNew]);

  const allSelected = sourceMedia.length > 0 && selectedIds.length === sourceMedia.length;
  const selectedAssets = sourceMedia.filter((asset) => selectedIds.includes(asset.id));
  const suggestedLayout = useMemo(
    () => suggestLayoutForMedia(sourceMedia.filter((asset) => selectedIds.includes(asset.id))),
    [sourceMedia, selectedIds]
  );

  const toggleId = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const close = () => {
    if (busy) return;
    onClose();
  };

  const goToDestination = () => {
    if (!selectedIds.length) return;
    setNewLayout(suggestedLayout);
    setStep('destination');
  };

  const resolveExtractChapterId = () => {
    const sourceScene = sourceSceneId ? scenes.find((scene) => scene.id === sourceSceneId) : undefined;
    return sourceScene?.chapterId ?? defaultChapterId ?? chapters[0]?.id ?? '';
  };

  const runMove = async (options: { create?: { chapterId: string; layout: SceneLayout }; targetSceneId?: string }) => {
    if (!selectedIds.length || busy) return;
    setBusy(true);
    try {
      let createdScene: Scene | undefined;
      let destinationId = options.targetSceneId ?? '';
      if (options.create) {
        if (!options.create.chapterId) throw new Error('CHAPTER_REQUIRED');
        createdScene = await api<Scene>(`/admin/stories/${storyId}/scenes`, {
          method: 'POST',
          body: JSON.stringify({ chapterId: options.create.chapterId, layout: options.create.layout })
        });
        destinationId = createdScene.id;
      }
      if (!destinationId) throw new Error('TARGET_SCENE_REQUIRED');
      const result = await api<{ moved: string[]; targetSceneId: string; media: MediaAsset[] }>('/admin/media/move', {
        method: 'POST',
        body: JSON.stringify({ mediaIds: selectedIds, targetSceneId: destinationId })
      });
      onMoved({ mediaIds: result.moved, targetSceneId: result.targetSceneId, media: result.media, createdScene });
      onClose();
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  const extractToNewScene = () => {
    const chapterId = resolveExtractChapterId();
    if (!chapterId) return;
    void runMove({ create: { chapterId, layout: suggestedLayout } });
  };

  const confirmMove = () => {
    if (creatingNew) {
      void runMove({ create: { chapterId: newChapterId, layout: newLayout } });
      return;
    }
    void runMove({ targetSceneId });
  };

  return <>
    <Dialog open={open && step === 'select'} onClose={close} fullWidth maxWidth="sm" data-qa="move-media-select">
      <DialogTitle>Seleziona media da spostare</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: .5 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="body2" color="text.secondary">{selectedIds.length} di {sourceMedia.length} selezionati</Typography>
            <Button size="small" onClick={() => setSelectedIds(allSelected ? [] : sourceMedia.map((asset) => asset.id))}>
              {allSelected ? 'Deseleziona tutto' : 'Seleziona tutto'}
            </Button>
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 1 }}>
            {sourceMedia.map((asset) => {
              const checked = selectedIds.includes(asset.id);
              const video = isVideoAsset(asset);
              return <Box
                key={asset.id}
                data-qa={`move-media-item-${asset.id}`}
                onClick={() => toggleId(asset.id)}
                sx={{
                  position: 'relative',
                  border: '1px solid',
                  borderColor: checked ? 'primary.main' : 'divider',
                  borderRadius: 2,
                  p: .75,
                  cursor: 'pointer',
                  display: 'grid',
                  gap: .5
                }}
              >
                <Checkbox
                  size="small"
                  checked={checked}
                  onClick={(event) => event.stopPropagation()}
                  onChange={() => toggleId(asset.id)}
                  sx={{ position: 'absolute', top: 0, left: 0, zIndex: 1 }}
                />
                {video
                  ? <Box component="video" src={apiUrl(`/media/${asset.id}/file`)} muted preload="metadata" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1, background: '#171315' }} />
                  : <Box component="img" src={apiUrl(`/media/${asset.id}/thumbnail`)} alt="" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1 }} />}
                <Typography variant="caption" noWrap title={asset.originalFilename}>{asset.originalFilename}</Typography>
              </Box>;
            })}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={close}>Annulla</Button>
        <Button
          data-qa="extract-to-new-scene"
          disabled={!selectedIds.length || busy || !resolveExtractChapterId()}
          onClick={extractToNewScene}
        >
          {busy ? 'Estrazione…' : 'Estrai in nuova scena'}
        </Button>
        <Button variant="contained" disabled={!selectedIds.length || busy} onClick={goToDestination}>Continua</Button>
      </DialogActions>
    </Dialog>

    <Dialog open={open && step === 'destination'} onClose={close} fullWidth maxWidth="sm" data-qa="move-media-destination">
      <DialogTitle>Destinazione</DialogTitle>
      <DialogContent>
        <Stack spacing={1.5} sx={{ pt: .5 }}>
          <Typography variant="body2" color="text.secondary">
            Sposta {selectedAssets.length} media nella libreria di un’altra scena. Non verranno aggiunti automaticamente ai blocchi.
          </Typography>
          <FormControlLabel
            control={<Checkbox data-qa="create-target-scene" checked={creatingNew} onChange={(_, checked) => { setCreatingNew(checked); if (checked) { setTargetSceneId(''); setNewLayout(suggestedLayout); } }} />}
            label="Crea una scena nuova"
          />
          {creatingNew ? (
            <Stack spacing={1.5}>
              <TextField
                select
                label="Capitolo"
                value={newChapterId}
                onChange={(event) => setNewChapterId(event.target.value)}
                slotProps={{ select: { native: false } }}
              >
                {[...chapters].sort((a, b) => a.order - b.order).map((chapter) => (
                  <MenuItem key={chapter.id} value={chapter.id}>{chapter.title}</MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Layout"
                value={newLayout}
                onChange={(event) => setNewLayout(event.target.value as SceneLayout)}
              >
                <MenuItem value="photo-collage">Collage</MenuItem>
                <MenuItem value="image-caption">Foto e annotazione</MenuItem>
                <MenuItem value="fullscreen-image">Foto fullscreen</MenuItem>
                <MenuItem value="split-images">Due foto</MenuItem>
                <MenuItem value="cover">Foto a pagina</MenuItem>
                <MenuItem value="fullscreen-video">Video fullscreen</MenuItem>
                <MenuItem value="split-videos">Due video</MenuItem>
                <MenuItem value="text-letter">Lettera</MenuItem>
              </TextField>
            </Stack>
          ) : (
            <List dense sx={{ maxHeight: 320, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
              {destinationGroups.map(({ chapter, scenes: chapterScenes }) => (
                <Box key={chapter.id}>
                  <Typography variant="caption" color="text.secondary" sx={{ px: 2, pt: 1, display: 'block' }}>{chapter.title}</Typography>
                  {chapterScenes.map((scene) => (
                    <ListItemButton
                      key={scene.id}
                      selected={targetSceneId === scene.id}
                      onClick={() => setTargetSceneId(scene.id)}
                      data-qa={`move-media-target-${scene.id}`}
                    >
                      Scena {scene.order + 1} · {scene.layout}
                    </ListItemButton>
                  ))}
                </Box>
              ))}
              {!destinationGroups.some((group) => group.scenes.length > 0) && (
                <Typography sx={{ p: 2 }} color="text.secondary">Nessuna altra scena disponibile. Crea una scena nuova.</Typography>
              )}
            </List>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setStep('select')}>Indietro</Button>
        <Button disabled={busy} onClick={close}>Annulla</Button>
        <Button
          data-qa="move-media-confirm"
          variant="contained"
          disabled={busy || (!creatingNew && !targetSceneId) || (creatingNew && !newChapterId)}
          onClick={confirmMove}
        >
          {busy ? 'Spostamento…' : 'Sposta'}
        </Button>
      </DialogActions>
    </Dialog>
  </>;
}
