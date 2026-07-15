import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Button, ButtonBase, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { PlaybackStory, ContentBlock } from '@capitolo30/shared';
import { apiUrl } from '../../api/client.js';

type PlaybackScene = PlaybackStory['scenes'][number];

function imageBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image'); }
function textBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text'); }

function sceneLabel(scene: PlaybackScene, index: number) {
  return textBlocks(scene.blocks).find((block) => block.title)?.title ?? `Ricordo ${index + 1}`;
}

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

function Scene({ scene }: { scene: PlaybackScene }) {
  const images = imageBlocks(scene.blocks);
  const texts = textBlocks(scene.blocks);
  const image = (index: number) => images[index] ? <Box component="img" src={apiUrl(`/media/${images[index].mediaId}/large`)} alt={images[index].alt} sx={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${images[index].focalPoint.x * 100}% ${images[index].focalPoint.y * 100}%` }} /> : null;
  const copy = <Stack spacing={1.25} sx={copyPanelSx}>{texts.map((text) => <Box key={text.id}>{text.title && <Typography variant="h2" sx={{ fontSize: { xs: '2.5rem', md: '4.25rem' }, lineHeight: .92, color: 'inherit' }}>{text.title}</Typography>}<Typography sx={{ mt: text.title ? 2 : 0, fontSize: { xs: '1rem', md: '1.35rem' }, color: 'inherit', whiteSpace: 'pre-wrap' }}>{text.body}</Typography></Box>)}</Stack>;
  if (scene.layout === 'text-letter') return <Box sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', p: 3, background: 'radial-gradient(circle at 50% 20%, #39242d, #171315 70%)' }}>{copy}</Box>;
  if (scene.layout === 'split-images') return <Box sx={{ minHeight: '100%', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, position: 'relative' }}><Box sx={{ minHeight: { xs: '50vh', md: '100vh' } }}>{image(0)}</Box><Box sx={{ minHeight: { xs: '50vh', md: '100vh' } }}>{image(1)}</Box>{texts.length > 0 && <><Box sx={imageOverlaySx} /><Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'end', p: { xs: 2, md: 5 }, pointerEvents: 'none' }}>{copy}</Box></>}</Box>;
  return <Box sx={{ minHeight: '100%', position: 'relative', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#171315' }}>{image(0)}{texts.length > 0 && <><Box sx={imageOverlaySx} /><Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: scene.layout === 'cover' ? 'center' : 'end', p: { xs: 2, md: 5 } }}>{copy}</Box></>}</Box>;
}

function useDocumentScrollLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const { documentElement, body } = document;
    const root = document.getElementById('root');
    const scrollY = window.scrollY;
    const previousHtmlOverflow = documentElement.style.overflow;
    const previousHtmlHeight = documentElement.style.height;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyHeight = body.style.height;
    const previousBodyPosition = body.style.position;
    const previousBodyTop = body.style.top;
    const previousBodyWidth = body.style.width;
    const previousBodyOverscrollBehavior = body.style.overscrollBehavior;
    const previousRootHeight = root?.style.height ?? '';
    const previousRootOverflow = root?.style.overflow ?? '';

    documentElement.style.overflow = 'hidden';
    documentElement.style.height = '100%';
    body.style.overflow = 'hidden';
    body.style.height = '100%';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';
    body.style.overscrollBehavior = 'none';
    if (root) {
      root.style.height = '100%';
      root.style.overflow = 'hidden';
    }

    return () => {
      documentElement.style.overflow = previousHtmlOverflow;
      documentElement.style.height = previousHtmlHeight;
      body.style.overflow = previousBodyOverflow;
      body.style.height = previousBodyHeight;
      body.style.position = previousBodyPosition;
      body.style.top = previousBodyTop;
      body.style.width = previousBodyWidth;
      body.style.overscrollBehavior = previousBodyOverscrollBehavior;
      if (root) {
        root.style.height = previousRootHeight;
        root.style.overflow = previousRootOverflow;
      }
      window.scrollTo(0, scrollY);
    };
  }, [enabled]);
}

function PresentationPlayer({ playback }: { playback: PlaybackStory }) {
  const scenes = useMemo(() => playback.scenes, [playback]);
  const [index, setIndex] = useState(0);
  const [autoplay, setAutoplay] = useState(false);
  const reducedMotion = useReducedMotion();
  const current = scenes[index];
  useDocumentScrollLock(true);
  const change = useCallback((delta: number) => {
    setIndex((value) => Math.max(0, Math.min(scenes.length - 1, value + delta)));
  }, [scenes.length]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'ArrowRight' || event.key === 'Enter') change(1); if (event.key === 'ArrowLeft') change(-1); if (event.key === ' ') { event.preventDefault(); setAutoplay((value) => !value); } };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, [change]);
  useEffect(() => { if (!autoplay || !current) return; const timer = window.setTimeout(() => change(1), current.durationMs); return () => window.clearTimeout(timer); }, [autoplay, change, current, index]);

  if (!current) return <EmptyPlayer />;
  return <Box data-qa="story-player" sx={{ position: 'fixed', inset: 0, height: '100dvh', minHeight: '100dvh', color: '#FFF8F4', background: '#171315', overflow: 'hidden', touchAction: 'none', '& .MuiIconButton-root': { color: '#FFF8F4' }, '& .MuiButton-root': { color: '#FFF8F4' } }}>
    <AnimatePresence mode="wait"><motion.div key={current.id} initial={reducedMotion ? false : { opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={reducedMotion ? undefined : { opacity: 0 }} transition={{ duration: .65 }} style={{ minHeight: '100dvh', height: '100dvh' }}><Scene scene={current} /></motion.div></AnimatePresence>
    <Box data-qa="player-controls" sx={{ position: 'fixed', zIndex: 2, left: 0, right: 0, bottom: 0, p: { xs: 1.5, md: 3 }, background: 'linear-gradient(transparent, rgba(0,0,0,.7))', opacity: .15, transition: 'opacity .2s', '&:hover': { opacity: 1 } }}>
      <LinearProgress variant="determinate" value={((index + 1) / scenes.length) * 100} sx={{ mb: 1.5, backgroundColor: 'rgba(255,248,244,.2)', '& .MuiLinearProgress-bar': { backgroundColor: '#FFF8F4' } }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="caption">{index + 1} / {scenes.length}</Typography><Stack direction="row" spacing={.5}><IconButton aria-label="Indietro" data-qa="player-previous" onClick={() => change(-1)} disabled={index === 0}><ArrowBackRoundedIcon /></IconButton><IconButton aria-label="Riproduzione automatica" data-qa="player-autoplay" onClick={() => setAutoplay((value) => !value)}>{autoplay ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}</IconButton><IconButton aria-label="Fullscreen" data-qa="player-fullscreen" onClick={() => document.documentElement.requestFullscreen?.()}><FullscreenRoundedIcon /></IconButton><IconButton aria-label="Avanti" data-qa="player-next" onClick={() => change(1)} disabled={index === scenes.length - 1}><ArrowForwardRoundedIcon /></IconButton></Stack></Stack>
    </Box>
  </Box>;
}

const chapterColors = ['#D78777', '#D86B78', '#55AAB6', '#B0BE79', '#A58CA7'] as const;

const timelineRailLeft = { xs: 24, md: '8%' } as const;
const timelineContentPadding = { xs: 7, md: '16%' } as const;
const mobileTimelineOverlap = 4;
const timelineHitArea = { xs: 64, md: 72 } as const;

function ChapterMemories({ scenes }: { scenes: Array<{ scene: PlaybackScene; index: number }> }) {
  return <Stack spacing={2.5} data-qa="timeline-expanded-panel">{scenes.map(({ scene, index }) => {
    const texts = textBlocks(scene.blocks);
    const images = imageBlocks(scene.blocks);
    return <Box key={scene.id}>{texts.map((text) => <Box key={text.id} sx={{ mb: 1.5 }}>{text.title && <Typography sx={{ fontSize: '1.1rem', fontWeight: 600 }}>{text.title}</Typography>}<Typography sx={{ mt: text.title ? .5 : 0, color: 'rgba(255,248,244,.76)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{text.body}</Typography></Box>)}{texts.length === 0 && <Typography sx={{ color: 'rgba(255,248,244,.72)' }}>{sceneLabel(scene, index)}</Typography>}{images.length > 0 && <Box data-qa="timeline-chapter-media" sx={{ display: 'grid', gridTemplateColumns: scene.layout === 'split-images' ? '1fr 1fr' : '1fr', gap: 1, mt: 1.5 }}>{images.map((image) => <Box key={image.id} component="img" src={apiUrl(`/media/${image.mediaId}/large`)} alt={image.alt} sx={{ width: '100%', minHeight: 180, maxHeight: 360, objectFit: 'cover', borderRadius: 2, objectPosition: `${image.focalPoint.x * 100}% ${image.focalPoint.y * 100}%` }} />)}</Box>}</Box>;
  })}</Stack>;
}

function TimelinePlayer({ playback }: { playback: PlaybackStory }) {
  const scenes = useMemo(() => playback.scenes, [playback]);
  const groups = useMemo(() => {
    const entries = scenes.map((scene, index) => ({ scene, index }));
    const known = playback.chapters.map((chapter) => ({ ...chapter, scenes: entries.filter((entry) => entry.scene.chapterId === chapter.id) })).filter((chapter) => chapter.scenes.length > 0);
    const orphans = entries.filter((entry) => !playback.chapters.some((chapter) => chapter.id === entry.scene.chapterId));
    return orphans.length ? [...known, { id: 'other-memories', title: 'Ricordi', subtitle: '', scenes: orphans }] : known;
  }, [playback.chapters, scenes]);
  const [selectedChapterId, setSelectedChapterId] = useState(groups[0]?.id);
  const [hoveredChapterId, setHoveredChapterId] = useState<string>();
  const reducedMotion = useReducedMotion();
  const selectedChapter = groups.find((group) => group.id === selectedChapterId) ?? groups[0];

  useDocumentScrollLock(true);
  useEffect(() => { setSelectedChapterId((value) => groups.some((group) => group.id === value) ? value : groups[0]?.id); }, [groups]);
  if (groups.length === 0) return <EmptyPlayer />;
  return <Box data-qa="story-player" sx={{ position: 'fixed', inset: 0, height: '100dvh', minHeight: '100dvh', color: '#FFF8F4', background: 'radial-gradient(circle at 50% 5%, #36252A, #171315 58rem)', overflow: 'hidden' }}>
    <Box data-qa="story-timeline" sx={{ position: 'relative', width: '100%', height: '100%', px: { xs: 2, md: 3 }, py: { xs: 2, md: 2.5 } }}>
      <Box sx={{ display: { xs: 'block', md: 'none' }, position: 'relative', height: '100%', overflowY: 'auto', pr: .5 }}>
        <Box sx={{ position: 'relative', pl: timelineContentPadding, pb: 5 }}><Typography component="h1" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '3.2rem', lineHeight: .9 }}>{playback.story.title}</Typography>{playback.story.subtitle && <Typography sx={{ maxWidth: 620, mt: 1.5, color: 'rgba(255,248,244,.7)' }}>{playback.story.subtitle}</Typography>}</Box>
        <Stack spacing={0}>{groups.map((chapter, chapterIndex) => {
          const isSelected = selectedChapterId === chapter.id;
          const isHovered = hoveredChapterId === chapter.id;
          const color = chapterColors[chapterIndex % chapterColors.length];
          const panelId = `chapter-panel-mobile-${chapter.id}`;
          return <Box key={chapter.id} data-qa="timeline-item" sx={{ position: 'relative', pl: timelineContentPadding, pb: mobileTimelineOverlap }}>
            <ButtonBase
              data-qa="timeline-item-trigger"
              onMouseEnter={() => setHoveredChapterId(chapter.id)}
              onMouseLeave={() => setHoveredChapterId(undefined)}
              onClick={() => setSelectedChapterId(chapter.id)}
              aria-expanded={isSelected}
              aria-controls={panelId}
              aria-label={`Apri il capitolo ${chapter.title}`}
              sx={{ display: 'block', width: '100%', textAlign: 'left', borderRadius: 2, py: .25, pr: 1.5, '&:focus-visible': { outline: '2px solid rgba(255,248,244,.7)', outlineOffset: 4 } }}
            >
            <Box sx={{ textAlign: 'left' }}>
              <Typography sx={{ color, fontWeight: 600, fontSize: '1.6rem', lineHeight: 1.05 }}>{chapter.title}</Typography>
              {chapter.subtitle && <Typography sx={{ mt: 1, color: 'rgba(255,248,244,.7)', lineHeight: 1.55 }}>{chapter.subtitle}</Typography>}
            </Box>
            </ButtonBase>
            <Button data-qa="timeline-segment" variant="text" tabIndex={-1} disableRipple sx={{ position: 'absolute', zIndex: 1, top: 0, bottom: 0, left: timelineRailLeft, width: timelineHitArea, minWidth: 0, p: 0, borderRadius: 0, transform: 'translateX(-50%)', pointerEvents: 'none' }}>
              <Box component="span" sx={{ position: 'absolute', top: chapterIndex === 0 ? 0 : `calc(-1 * ${mobileTimelineOverlap * 8}px)`, bottom: chapterIndex === groups.length - 1 ? 0 : `calc(-1 * ${mobileTimelineOverlap * 8}px)`, left: '50%', width: isSelected ? 24 : 18, transform: isHovered ? 'translateX(-15%)' : 'translateX(-50%)', borderTopLeftRadius: chapterIndex === 0 ? 999 : 0, borderTopRightRadius: chapterIndex === 0 ? 999 : 0, borderBottomLeftRadius: chapterIndex === groups.length - 1 ? 999 : 0, borderBottomRightRadius: chapterIndex === groups.length - 1 ? 999 : 0, backgroundColor: color, transition: 'width .28s ease, transform .32s cubic-bezier(.2,.8,.2,1), box-shadow .32s ease', boxShadow: isHovered || isSelected ? `0 10px 26px ${color}55` : 'none' }} />
            </Button>
            <AnimatePresence initial={false}>{isSelected && <motion.div id={panelId} initial={reducedMotion ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={reducedMotion ? undefined : { opacity: 0, height: 0 }} transition={{ duration: .3, ease: 'easeOut' }} style={{ overflow: 'hidden' }}><Box sx={{ mt: 2.5 }}><ChapterMemories scenes={chapter.scenes} /></Box></motion.div>}</AnimatePresence>
          </Box>;
        })}</Stack>
      </Box>

      <Box sx={{ display: { xs: 'none', md: 'grid' }, gridTemplateColumns: '260px minmax(0, 1fr)', gap: 8, alignItems: 'stretch', height: '100%', minHeight: 0 }}>
        <Box sx={{ position: 'relative', pl: 4, pr: 2, py: 2 }}>
          <Stack spacing={0} sx={{ height: '100%' }}>{groups.map((chapter, chapterIndex) => {
            const isSelected = selectedChapterId === chapter.id;
            const isHovered = hoveredChapterId === chapter.id;
            const color = chapterColors[chapterIndex % chapterColors.length];
            return <ButtonBase key={chapter.id} data-qa="timeline-item" onMouseEnter={() => setHoveredChapterId(chapter.id)} onMouseLeave={() => setHoveredChapterId(undefined)} onClick={() => setSelectedChapterId(chapter.id)} aria-expanded={isSelected} aria-controls="timeline-desktop-panel" aria-label={`Apri il capitolo ${chapter.title}`} sx={{ position: 'relative', minHeight: 0, flex: 1, display: 'flex', alignItems: 'center', width: '100%', textAlign: 'left', borderRadius: 3, '&:focus-visible': { outline: '2px solid rgba(255,248,244,.7)', outlineOffset: 4 } }}>
              <Button data-qa="timeline-segment" variant="text" tabIndex={-1} disableRipple sx={{ position: 'absolute', left: 32, top: '50%', width: timelineHitArea.md, height: '100%', minWidth: 0, p: 0, borderRadius: 0, transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}>
                <Box component="span" sx={{ position: 'absolute', top: 0, bottom: 0, left: '50%', width: isSelected ? 26 : 18, transform: isHovered ? 'translateX(-10%)' : 'translateX(-50%)', borderTopLeftRadius: chapterIndex === 0 ? 999 : 0, borderTopRightRadius: chapterIndex === 0 ? 999 : 0, borderBottomLeftRadius: chapterIndex === groups.length - 1 ? 999 : 0, borderBottomRightRadius: chapterIndex === groups.length - 1 ? 999 : 0, backgroundColor: color, transition: 'width .28s ease, transform .32s cubic-bezier(.2,.8,.2,1), box-shadow .32s ease', boxShadow: isHovered || isSelected ? `0 12px 30px ${color}55` : 'none' }} />
              </Button>
              <Box sx={{ pl: 6, transition: 'transform .28s ease, opacity .28s ease', transform: isSelected ? 'translateX(8px)' : 'translateX(0)', opacity: isSelected ? 1 : .68 }}>
                <Typography sx={{ color: isSelected ? '#FFF8F4' : 'rgba(255,248,244,.82)', fontSize: '1.1rem', fontWeight: isSelected ? 600 : 500, lineHeight: 1.1 }}>{chapter.title}</Typography>
                {chapter.subtitle && <Typography sx={{ mt: .6, fontSize: '.9rem', color: 'rgba(255,248,244,.52)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{chapter.subtitle}</Typography>}
              </Box>
            </ButtonBase>;
          })}</Stack>
        </Box>

        <Box id="timeline-desktop-panel" data-qa="timeline-expanded-panel" sx={{ minWidth: 0, height: '100%', overflow: 'hidden', borderRadius: 5, border: '1px solid rgba(255,248,244,.1)', background: 'linear-gradient(180deg, rgba(255,248,244,.08), rgba(255,248,244,.03))', boxShadow: '0 26px 60px rgba(0,0,0,.28)', backdropFilter: 'blur(14px)' }}>
          <AnimatePresence mode="wait">
            <motion.div key={selectedChapter.id} initial={reducedMotion ? false : { opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? undefined : { opacity: 0, y: -18 }} transition={{ duration: .28, ease: 'easeOut' }} style={{ height: '100%' }}>
              <Box sx={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', height: '100%' }}>
                <Box sx={{ p: 4.5, pb: 3, borderBottom: '1px solid rgba(255,248,244,.08)' }}>
                  <Typography component="h1" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '4.8rem', lineHeight: .88 }}>{playback.story.title}</Typography>
                  {playback.story.subtitle && <Typography sx={{ mt: 1.25, maxWidth: 760, color: 'rgba(255,248,244,.66)' }}>{playback.story.subtitle}</Typography>}
                  <Typography sx={{ mt: 3, color: chapterColors[groups.findIndex((group) => group.id === selectedChapter.id) % chapterColors.length], fontWeight: 600, fontSize: '2.2rem', lineHeight: 1 }}>{selectedChapter.title}</Typography>
                  {selectedChapter.subtitle && <Typography sx={{ mt: 1, maxWidth: 760, color: 'rgba(255,248,244,.74)', lineHeight: 1.6 }}>{selectedChapter.subtitle}</Typography>}
                </Box>
                <Box sx={{ overflowY: 'auto', p: 4.5, pr: 3.5 }}>
                  <ChapterMemories scenes={selectedChapter.scenes} />
                </Box>
              </Box>
            </motion.div>
          </AnimatePresence>
        </Box>
      </Box>
    </Box>
  </Box>;
}

function EmptyPlayer() {
  return <Box data-qa="story-player-empty" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#FFF8F4', background: '#171315' }}><Typography>Nessun ricordo pubblicato.</Typography></Box>;
}

export function StoryPlayer({ playback, present }: { playback: PlaybackStory; present: boolean }) {
  return present ? <PresentationPlayer playback={playback} /> : <TimelinePlayer playback={playback} />;
}
