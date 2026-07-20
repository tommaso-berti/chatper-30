import { Alert, Box, Button, CircularProgress, Stack } from '@mui/material';
import { useQuery } from '@tanstack/react-query';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import type { PlaybackStory } from '@capitolo30/shared';
import { api } from './api/client.js';
import { AdminGalleryPage } from './features/admin/AdminGalleryPage.js';
import { AdminPage } from './features/admin/AdminPage.js';
import { AdminPreviewPage } from './features/admin/AdminPreviewPage.js';
import { StoryPlayer } from './features/player/StoryPlayer.js';
import { UnlockPage } from './features/player/UnlockPage.js';

function StoryRoute({ present }: { present: boolean }) {
  const { slug = 'capitolo-30' } = useParams();
  const playback = useQuery({ queryKey: ['playback', slug], queryFn: () => api<PlaybackStory>(`/stories/${slug}/playback`) });
  if (playback.isLoading) return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
  if (playback.isError) {
    const code = playback.error instanceof Error ? playback.error.message : 'REQUEST_FAILED';
    const storyNotPublished = code === 'STORY_NOT_PUBLISHED';
    return <Box data-qa="story-playback-error" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3 }}><Stack spacing={2} alignItems="center">
      <Alert severity="info">{storyNotPublished ? 'Il PIN è stato accettato, ma questo capitolo non è ancora stato pubblicato.' : 'Per vedere questo capitolo devi prima inserire il PIN.'}</Alert>
      <Button data-qa="story-playback-error-action" variant="contained" href={storyNotPublished ? '/admin' : '/'}>{storyNotPublished ? 'Vai all’editor' : 'Vai all’accesso'}</Button>
    </Stack></Box>;
  }
  return <StoryPlayer playback={playback.data!} present={present} />;
}

export function App() {
  return <Routes><Route path="/" element={<UnlockPage />} /><Route path="/story/:slug" element={<StoryRoute present={false} />} /><Route path="/story/:slug/present" element={<StoryRoute present />} /><Route path="/admin" element={<AdminPage />} /><Route path="/admin/galleria" element={<AdminGalleryPage />} /><Route path="/admin/preview/:storyId" element={<AdminPreviewPage />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>;
}
