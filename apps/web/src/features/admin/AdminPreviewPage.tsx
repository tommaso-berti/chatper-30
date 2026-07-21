import { Alert, Box, Button, CircularProgress, Stack } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { PlaybackStory, PublishIssue } from '@capitolo30/shared';
import { api } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';
import { StoryPlayer } from '../player/StoryPlayer.js';

export function AdminPreviewPage() {
  const { storyId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sceneId = searchParams.get('scene') ?? undefined;
  const chapterId = searchParams.get('chapter') ?? undefined;
  const preview = useQuery({ queryKey: ['admin-preview', storyId], queryFn: () => api<{ playback: PlaybackStory; issues: PublishIssue[] }>(`/admin/stories/${storyId}/preview`), enabled: Boolean(storyId) });

  const backToEditor = () => {
    const params = new URLSearchParams();
    if (chapterId) params.set('chapter', chapterId);
    if (sceneId) params.set('scene', sceneId);
    const query = params.toString();
    navigate(query ? `/admin?${query}` : '/admin');
  };

  if (preview.isLoading) return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
  if (preview.isError || !preview.data) return <Box sx={{ p: 3 }}><Alert severity="error">Impossibile aprire l’anteprima.</Alert></Box>;
  return <Box data-qa="draft-preview" sx={{ minHeight: '100vh' }}>
    <Box sx={{ position: 'fixed', zIndex: 4, top: 16, right: 16 }}>
      <Stack spacing={1} alignItems="end">
        <Button data-qa="back-to-editor" variant="contained" startIcon={<ArrowBackRoundedIcon />} onClick={backToEditor}>Torna all’editor</Button>
        {preview.data.issues.length > 0 && (
          <AutoDismissAlert severity="warning" messageKey={preview.data.issues.map((issue) => `${issue.sceneId}:${issue.code}:${issue.message}`).join('|')}>
            Anteprima bozza: {preview.data.issues.map((issue) => issue.message).join(' · ')}
          </AutoDismissAlert>
        )}
      </Stack>
    </Box>
    <StoryPlayer playback={preview.data.playback} present={false} initialSceneId={sceneId} initialChapterId={chapterId} />
  </Box>;
}
