import { useCallback, useMemo, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Paper, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DriveFileMoveRoundedIcon from '@mui/icons-material/DriveFileMoveRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Chapter, MediaAsset, PublishIssue, Scene, Section, Story } from '@capitolo30/shared';
import { api, apiUrl } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';
import { MoveMediaDialogs, type MoveMediaResult } from './MoveMediaDialogs.js';

type EditorData = {
  story: Story;
  sections?: Section[];
  chapters: Chapter[];
  scenes: Scene[];
  media: MediaAsset[];
  publication: { version: number; publishedAt: string } | null;
  hasUnpublishedChanges: boolean;
  issues: PublishIssue[];
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'REQUEST_FAILED';
}

export function AdminGalleryPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const [mediaToDelete, setMediaToDelete] = useState<MediaAsset>();
  const [moveSource, setMoveSource] = useState<{ sceneId: string; media: MediaAsset[] }>();
  const session = useQuery({ queryKey: ['auth-session'], queryFn: () => api<{ user: { name: string } | null }>('/auth/session') });
  const stories = useQuery({ queryKey: ['stories'], queryFn: () => api<{ stories: Story[] }>('/admin/stories'), enabled: Boolean(session.data?.user) });
  const storyId = stories.data?.stories[0]?.id;
  const editor = useQuery({ queryKey: ['editor', storyId], queryFn: () => api<EditorData>(`/admin/stories/${storyId}`), enabled: Boolean(storyId) });
  const data = editor.data;
  const fail = useCallback((value: unknown) => setError(message(value)), []);

  const deleteMedia = useMutation({
    mutationFn: (id: string) => api(`/admin/media/${id}`, { method: 'DELETE' }),
    onSuccess: async (_, id) => {
      setMediaToDelete(undefined);
      queryClient.setQueryData<EditorData>(['editor', storyId], (old) => {
        if (!old) return old;
        const media = old.media.filter((asset) => asset.id !== id);
        const scenes = old.scenes.map((scene) => ({ ...scene, blocks: scene.blocks.filter((block) => !(block.type === 'image' || block.type === 'video') || block.mediaId !== id) }));
        const story = old.story.coverImage?.mediaId === id ? { ...old.story, coverImage: null } : old.story;
        return { ...old, media, scenes, story, hasUnpublishedChanges: true };
      });
      await queryClient.invalidateQueries({ queryKey: ['editor', storyId] });
    },
    onError: fail
  });

  const applyMove = useCallback((result: MoveMediaResult) => {
    queryClient.setQueryData<EditorData>(['editor', storyId], (old) => {
      if (!old) return old;
      const movedSet = new Set(result.mediaIds);
      const mediaById = new Map(result.media.map((asset) => [asset.id, asset]));
      const media = old.media.map((asset) => mediaById.get(asset.id) ?? asset);
      let scenes = old.scenes.map((scene) => ({
        ...scene,
        blocks: scene.blocks.filter((block) => !(block.type === 'image' || block.type === 'video') || !movedSet.has(block.mediaId))
      }));
      if (result.createdScene && !scenes.some((scene) => scene.id === result.createdScene!.id)) {
        scenes = [...scenes, result.createdScene];
      }
      return { ...old, media, scenes, hasUnpublishedChanges: true };
    });
    setMoveSource(undefined);
  }, [queryClient, storyId]);

  const logout = async () => {
    try {
      const result = await api<{ logoutUrl: string | null }>('/auth/logout', { method: 'POST' });
      window.location.assign(result.logoutUrl ?? '/admin');
    } catch (reason) {
      fail(reason);
    }
  };

  const sections = useMemo(() => {
    if (!data) return { chapters: [] as Array<{ chapter: Chapter; scenes: Array<{ scene: Scene; media: MediaAsset[] }> }>, orphans: [] as MediaAsset[] };
    const sceneById = new Map(data.scenes.map((scene) => [scene.id, scene]));
    const mediaByScene = new Map<string, MediaAsset[]>();
    const orphans: MediaAsset[] = [];
    for (const asset of data.media) {
      const scene = asset.sceneId ? sceneById.get(asset.sceneId) : undefined;
      if (!scene) {
        orphans.push(asset);
        continue;
      }
      const list = mediaByScene.get(scene.id) ?? [];
      list.push(asset);
      mediaByScene.set(scene.id, list);
    }
    const chapters = [...data.chapters].sort((a, b) => a.order - b.order).flatMap((chapter) => {
      const scenes = data.scenes
        .filter((scene) => scene.chapterId === chapter.id)
        .sort((a, b) => a.order - b.order)
        .flatMap((scene) => {
          const media = mediaByScene.get(scene.id) ?? [];
          return media.length ? [{ scene, media }] : [];
        });
      return scenes.length ? [{ chapter, scenes }] : [];
    });
    return { chapters, orphans };
  }, [data]);

  if (session.isLoading) return <Box sx={{ p: 4 }}>Caricamento…</Box>;
  if (!session.data?.user) {
    return <Box data-qa="admin-login-page" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}>
      <Paper sx={{ p: 5, textAlign: 'center', maxWidth: 450 }}>
        <Typography variant="h2" sx={{ fontSize: '3rem' }}>Editor</Typography>
        <Typography color="text.secondary" sx={{ my: 2 }}>Accedi per continuare a scrivere la storia.</Typography>
        <Button data-qa="admin-login" variant="contained" href={apiUrl('/auth/login')}>Accedi con Auth0</Button>
      </Paper>
    </Box>;
  }
  if (editor.isError) return <Box sx={{ p: 4 }}><Alert severity="error">{message(editor.error)}</Alert></Box>;
  if (!data || !storyId) return <Box sx={{ p: 4 }}>Caricamento della galleria…</Box>;

  const isEmpty = sections.chapters.length === 0 && sections.orphans.length === 0;
  const moveSourceScene = moveSource ? data.scenes.find((scene) => scene.id === moveSource.sceneId) : undefined;

  return <Box data-qa="admin-gallery" sx={{ minHeight: '100vh', boxSizing: 'border-box', p: { xs: 1.5, md: 2 }, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 1.5 }}>
    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={1}>
      <Box>
        <Typography variant="h2" sx={{ fontSize: '2.4rem' }}>Galleria</Typography>
        <Typography color="text.secondary">{data.story.title} · {session.data.user.name}</Typography>
      </Box>
      <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" sx={{ '& .MuiButton-root': { minHeight: 48 }, '& .MuiIconButton-root': { width: 48, height: 48 } }}>
        <Button data-qa="back-to-editor" variant="contained" startIcon={<ArrowBackRoundedIcon />} onClick={() => navigate('/admin')}>Torna all’editor</Button>
        <IconButton data-qa="admin-logout" aria-label="Esci" onClick={logout}><LogoutRoundedIcon /></IconButton>
      </Stack>
    </Stack>
    {error && <AutoDismissAlert severity="error" messageKey={error} onDismiss={() => setError(undefined)} onClose={() => setError(undefined)}>{error}</AutoDismissAlert>}
    <Box sx={{ minHeight: 0, overflowY: 'auto', pr: .5 }}>
      {isEmpty && <Paper sx={{ p: 4 }}><Typography color="text.secondary">Nessun media caricato. Carica foto o video dall’editor di scena.</Typography></Paper>}
      <Stack spacing={3}>
        {sections.chapters.map(({ chapter, scenes }) => (
          <Stack key={chapter.id} data-qa={`gallery-chapter-${chapter.id}`} spacing={2}>
            <Typography fontWeight={700} sx={{ fontSize: '1.25rem' }}>{chapter.title}</Typography>
            {scenes.map(({ scene, media }) => (
              <Paper key={scene.id} data-qa={`gallery-scene-${scene.id}`} variant="outlined" sx={{ p: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} sx={{ mb: 1.5 }}>
                  <Typography fontWeight={700}>Scena {scene.order + 1} · {scene.layout}</Typography>
                  <Button
                    data-qa="move-media-open"
                    size="small"
                    startIcon={<DriveFileMoveRoundedIcon />}
                    onClick={() => setMoveSource({ sceneId: scene.id, media })}
                  >
                    Sposta…
                  </Button>
                </Stack>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 1.25 }}>
                  {media.map((asset) => (
                    <GalleryMediaCard
                      key={asset.id}
                      asset={asset}
                      onDelete={() => setMediaToDelete(asset)}
                      onGoToScene={() => navigate(`/admin?chapter=${chapter.id}&scene=${scene.id}`)}
                    />
                  ))}
                </Box>
              </Paper>
            ))}
          </Stack>
        ))}
        {sections.orphans.length > 0 && (
          <Stack data-qa="gallery-orphans" spacing={2}>
            <Typography fontWeight={700} sx={{ fontSize: '1.25rem' }}>Apertura regalo e senza scena</Typography>
            <Paper variant="outlined" sx={{ p: 2 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 1.25 }}>
                {sections.orphans.map((asset) => (
                  <GalleryMediaCard key={asset.id} asset={asset} onDelete={() => setMediaToDelete(asset)} />
                ))}
              </Box>
            </Paper>
          </Stack>
        )}
      </Stack>
    </Box>
    <Dialog open={Boolean(mediaToDelete)} onClose={() => !deleteMedia.isPending && setMediaToDelete(undefined)}>
      <DialogTitle>Cancellare {mediaToDelete?.originalFilename}?</DialogTitle>
      <DialogContent>
        <Typography>Il media verrà rimosso da questa scena e da ogni altro riferimento in bozza. Se è presente in una versione già pubblicata, resterà archiviato solo per quella versione.</Typography>
      </DialogContent>
      <DialogActions>
        <Button disabled={deleteMedia.isPending} onClick={() => setMediaToDelete(undefined)}>Annulla</Button>
        <Button data-qa="confirm-delete-media" color="error" variant="contained" disabled={deleteMedia.isPending} onClick={() => mediaToDelete && deleteMedia.mutate(mediaToDelete.id)}>Cancella media</Button>
      </DialogActions>
    </Dialog>
    {moveSource && (
      <MoveMediaDialogs
        open={Boolean(moveSource)}
        storyId={storyId}
        sourceMedia={moveSource.media}
        chapters={data.chapters}
        scenes={data.scenes}
        sourceSceneId={moveSource.sceneId}
        defaultChapterId={moveSourceScene?.chapterId}
        onClose={() => setMoveSource(undefined)}
        onMoved={applyMove}
        onError={fail}
      />
    )}
  </Box>;
}

function GalleryMediaCard({ asset, onDelete, onGoToScene }: {
  asset: MediaAsset;
  onDelete: () => void;
  onGoToScene?: () => void;
}) {
  const isVideo = (asset.kind ?? (asset.mimeType.startsWith('video/') ? 'video' : 'image')) === 'video';
  return <Box data-qa={`gallery-media-${asset.id}`} sx={{ position: 'relative', border: '1px solid', borderColor: 'divider', borderRadius: 2, p: .75, display: 'grid', gap: .75 }}>
    {isVideo
      ? <Box component="video" src={apiUrl(`/media/${asset.id}/file`)} muted preload="metadata" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1, background: '#171315' }} />
      : <Box component="img" src={apiUrl(`/media/${asset.id}/thumbnail`)} alt="" sx={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 1 }} />}
    <Typography variant="caption" noWrap title={asset.originalFilename}>{asset.originalFilename}</Typography>
    <Typography variant="caption" color="text.secondary">{isVideo ? 'Video' : 'Foto'}</Typography>
    <Stack direction="row" spacing={.5} alignItems="center">
      {onGoToScene && (
        <Button data-qa={`gallery-go-scene-${asset.id}`} size="small" startIcon={<OpenInNewRoundedIcon />} onClick={onGoToScene} sx={{ flex: 1, minWidth: 0 }}>
          Vai alla scena
        </Button>
      )}
      <IconButton data-qa={`delete-media-${asset.id}`} aria-label={`Cancella ${isVideo ? 'video' : 'foto'} ${asset.originalFilename}`} size="small" color="error" onClick={onDelete}>
        <DeleteOutlineRoundedIcon fontSize="small" />
      </IconButton>
    </Stack>
  </Box>;
}
