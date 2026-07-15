import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Button, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { PlaybackStory, ContentBlock } from '@capitolo30/shared';
import { apiUrl } from '../../api/client.js';

function imageBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image'); }
function textBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text'); }

const copyPanelSx = {
  maxWidth: 660,
  p: { xs: 3, md: 6 },
  borderRadius: 3,
  color: '#FFF8F4',
  background: 'linear-gradient(180deg, rgba(17, 14, 15, .92), rgba(17, 14, 15, .66))',
  border: '1px solid rgba(255,248,244,.14)',
  boxShadow: '0 18px 44px rgba(0,0,0,.34)',
  backdropFilter: 'blur(12px)',
  textShadow: '0 2px 18px rgba(0,0,0,.55)'
} as const;

const imageOverlaySx = {
  position: 'absolute',
  inset: 0,
  background: 'linear-gradient(180deg, rgba(10, 10, 10, .14), rgba(10, 10, 10, .34) 54%, rgba(10, 10, 10, .72))',
  pointerEvents: 'none'
} as const;

// A solid surface keeps the label readable over either bright or dark photos.
const adaptiveControlSx = {
  color: '#241A1D',
  backgroundColor: '#FFF8F4',
  border: '1px solid rgba(36, 26, 29, .12)',
  boxShadow: '0 4px 18px rgba(0,0,0,.14)',
  '&&': { color: '#241A1D' },
  '&:hover': {
    backgroundColor: '#FFF8F4',
    boxShadow: '0 6px 22px rgba(0,0,0,.2)'
  }
} as const;

function Scene({ scene }: { scene: PlaybackStory['scenes'][number] }) {
  const images = imageBlocks(scene.blocks);
  const texts = textBlocks(scene.blocks);
  const image = (index: number) => images[index] ? <Box component="img" src={apiUrl(`/media/${images[index].mediaId}/large`)} alt={images[index].alt} sx={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${images[index].focalPoint.x * 100}% ${images[index].focalPoint.y * 100}%` }} /> : null;
  const copy = <Stack spacing={1.25} sx={copyPanelSx}>{texts.map((text) => <Box key={text.id}>{text.title && <Typography variant="h2" sx={{ fontSize: { xs: '2.5rem', md: '4.25rem' }, lineHeight: .92, color: 'inherit' }}>{text.title}</Typography>}<Typography sx={{ mt: text.title ? 2 : 0, fontSize: { xs: '1rem', md: '1.35rem' }, color: 'inherit', whiteSpace: 'pre-wrap' }}>{text.body}</Typography></Box>)}</Stack>;
  if (scene.layout === 'text-letter') return <Box sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', p: 3, background: 'radial-gradient(circle at 50% 20%, #39242d, #171315 70%)' }}>{copy}</Box>;
  if (scene.layout === 'split-images') return <Box sx={{ minHeight: '100%', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, position: 'relative' }}><Box sx={{ minHeight: { xs: '50vh', md: '100vh' } }}>{image(0)}</Box><Box sx={{ minHeight: { xs: '50vh', md: '100vh' } }}>{image(1)}</Box>{texts.length > 0 && <><Box sx={imageOverlaySx} /><Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'end', p: { xs: 2, md: 5 }, pointerEvents: 'none' }}>{copy}</Box></>}</Box>;
  return <Box sx={{ minHeight: '100%', position: 'relative', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#171315' }}>{image(0)}{texts.length > 0 && <><Box sx={imageOverlaySx} /><Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: scene.layout === 'cover' ? 'center' : 'end', p: { xs: 2, md: 5 } }}>{copy}</Box></>}</Box>;
}

export function StoryPlayer({ playback, present }: { playback: PlaybackStory; present: boolean }) {
  const scenes = useMemo(() => playback.scenes, [playback]);
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const reducedMotion = useReducedMotion();
  const current = scenes[index];
  const change = useCallback((delta: number) => {
    setIndex((value) => Math.max(0, Math.min(scenes.length - 1, value + delta)));
  }, [scenes.length]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'ArrowRight' || event.key === 'Enter') change(1); if (event.key === 'ArrowLeft') change(-1); if (event.key === ' ') { event.preventDefault(); setAutoplay((value) => !value); } };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, [change]);
  useEffect(() => { if (!autoplay || !current) return; const timer = window.setTimeout(() => change(1), current.durationMs); return () => window.clearTimeout(timer); }, [autoplay, change, current, index]);
  if (!current) return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Typography>Nessun ricordo pubblicato.</Typography></Box>;
  return <Box data-qa="story-player" sx={{ minHeight: '100vh', color: '#FFF8F4', background: '#171315', overflow: 'hidden', position: 'relative', '& .MuiIconButton-root': { color: '#FFF8F4' } }}>
    <AnimatePresence mode="wait"><motion.div key={current.id} initial={reducedMotion ? false : { opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={reducedMotion ? undefined : { opacity: 0 }} transition={{ duration: .65 }} style={{ minHeight: '100vh' }}><Scene scene={current} /></motion.div></AnimatePresence>
    <Box sx={{ position: 'fixed', zIndex: 2, left: 0, right: 0, bottom: 0, p: { xs: 1.5, md: 3 }, background: 'linear-gradient(transparent, rgba(0,0,0,.7))', opacity: present ? .15 : 1, transition: 'opacity .2s', '&:hover': { opacity: 1 } }}>
      <LinearProgress variant="determinate" value={((index + 1) / scenes.length) * 100} sx={{ mb: 1.5, backgroundColor: 'rgba(255,248,244,.2)', '& .MuiLinearProgress-bar': { backgroundColor: '#FFF8F4' } }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="caption">{index + 1} / {scenes.length}</Typography><Stack direction="row" spacing={.5}><IconButton aria-label="Indietro" data-qa="player-previous" onClick={() => change(-1)} disabled={index === 0}><ArrowBackRoundedIcon /></IconButton>{present && <IconButton aria-label="Riproduzione automatica" onClick={() => setAutoplay((value) => !value)}>{autoplay ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}</IconButton>}<IconButton aria-label="Fullscreen" onClick={() => document.documentElement.requestFullscreen?.()}><FullscreenRoundedIcon /></IconButton><IconButton aria-label="Avanti" data-qa="player-next" onClick={() => change(1)} disabled={index === scenes.length - 1}><ArrowForwardRoundedIcon /></IconButton></Stack></Stack>
    </Box>
    {!present && <Box data-qa="player-chapter-label" sx={{ position: 'fixed', top: 20, left: { xs: 18, md: 36 }, zIndex: 2 }}><Button href={`#chapters`} variant="text" sx={adaptiveControlSx}>Capitolo {playback.chapters.find((chapter) => chapter.id === current.chapterId)?.title}</Button></Box>}
  </Box>;
}
