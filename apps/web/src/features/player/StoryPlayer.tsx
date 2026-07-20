import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Dialog, Drawer, IconButton, LinearProgress, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ContentBlock, PlaybackStory } from '@capitolo30/shared';
import { apiUrl } from '../../api/client.js';

type PlaybackScene = PlaybackStory['scenes'][number];
type ChapterGroup = PlaybackStory['chapters'][number] & { scenes: Array<{ scene: PlaybackScene; sceneIndex: number }> };
type BookPage =
  | { kind: 'chapter'; chapter: ChapterGroup; chapterIndex: number }
  | { kind: 'scene'; chapter: ChapterGroup; chapterIndex: number; scene: PlaybackScene; sceneIndex: number };

function imageBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image'); }
function textBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text'); }

const bookInk = '#2B1F24';
const bookPaper = '#FFF8F4';
const bookRose = '#A96B78';
const playerText = '#FFF8F4';

function imageSrc(block: Extract<ContentBlock, { type: 'image' }> | undefined) {
  return block ? apiUrl(`/media/${block.mediaId}/large`) : undefined;
}

function imageObjectPosition(block: Extract<ContentBlock, { type: 'image' }> | undefined) {
  return block ? `${block.focalPoint.x * 100}% ${block.focalPoint.y * 100}%` : 'center';
}

function SceneImage({ image, alt, overlay = false }: { image?: Extract<ContentBlock, { type: 'image' }>; alt: string; overlay?: boolean }) {
  const src = imageSrc(image);
  const [isPortrait, setIsPortrait] = useState(false);
  if (!image || !src) return null;
  const objectPosition = imageObjectPosition(image);
  const useContainedLayout = isPortrait;

  return <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#2B1F24' }}>
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        inset: -24,
        backgroundImage: `url(${src})`,
        backgroundSize: 'cover',
        backgroundPosition: objectPosition,
        filter: 'blur(28px)',
        transform: 'scale(1.08)',
        opacity: useContainedLayout ? 0.92 : 0.42
      }}
    />
    <Box
      aria-hidden
      sx={{
        position: 'absolute',
        inset: 0,
        background: useContainedLayout
          ? 'linear-gradient(180deg, rgba(14,10,12,.24), rgba(14,10,12,.52))'
          : 'linear-gradient(180deg, rgba(14,10,12,.08), rgba(14,10,12,.28))'
      }}
    />
    <Box
      component="img"
      src={src}
      alt={alt}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        setIsPortrait(naturalHeight > naturalWidth);
      }}
      sx={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        height: '100%',
        objectFit: useContainedLayout ? 'contain' : 'cover',
        objectPosition,
        p: useContainedLayout ? { xs: 1, md: 2 } : 0
      }}
    />
    {overlay && <Box sx={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(14,10,12,.12), rgba(14,10,12,.42))', pointerEvents: 'none', zIndex: 2 }} />}
  </Box>;
}

function StoryCopy({ scene, onPaper = false }: { scene: PlaybackScene; onPaper?: boolean }) {
  const texts = textBlocks(scene.blocks);
  if (!texts.length) return null;
  return <Stack spacing={1.25} sx={{ color: onPaper ? bookInk : playerText, textAlign: 'left' }}>{texts.map((text) => <Box key={text.id}>
    {text.title && <Typography component="h2" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '2.65rem', md: '4.5rem' }, lineHeight: .86, fontWeight: 600 }}>{text.title}</Typography>}
    <Typography sx={{ mt: text.title ? 2 : 0, fontSize: { xs: '1rem', md: '1.28rem' }, lineHeight: 1.65, whiteSpace: 'pre-wrap', color: onPaper ? '#6E5A62' : 'inherit' }}>{text.body}</Typography>
  </Box>)}</Stack>;
}

function ImageAnnotationButton({ onClick }: { onClick: () => void }) {
  return <IconButton
    data-qa="image-annotation-trigger"
    aria-label="Apri annotazione"
    onClick={onClick}
    sx={{
      width: 52,
      height: 52,
      color: bookPaper,
      background: 'rgba(23,19,21,.74)',
      backdropFilter: 'blur(16px)',
      boxShadow: '0 10px 28px rgba(0,0,0,.32)',
      border: '1px solid rgba(255,248,244,.18)',
      animation: 'annotation-pulse 2.4s ease-in-out infinite',
      '@keyframes annotation-pulse': {
        '0%, 100%': { transform: 'scale(1)', boxShadow: '0 10px 28px rgba(0,0,0,.32)' },
        '50%': { transform: 'scale(1.09)', boxShadow: '0 12px 34px rgba(0,0,0,.42), 0 0 0 7px rgba(255,248,244,.13)' }
      },
      '&:hover': { background: 'rgba(23,19,21,.88)', animationPlayState: 'paused' },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
    }}
  >
    <ChatBubbleOutlineRoundedIcon />
  </IconButton>;
}

function ImageAnnotationDialog({ open, onClose, scene }: { open: boolean; onClose: () => void; scene: PlaybackScene }) {
  return <Dialog
    open={open}
    onClose={onClose}
    fullWidth
    maxWidth="sm"
    slotProps={{
      paper: {
        sx: {
          overflow: 'hidden',
          color: bookInk,
          background: 'linear-gradient(180deg, #FFF8F4 0%, #F8EEE8 100%)',
          borderRadius: { xs: 2, md: 3 },
          boxShadow: '0 28px 90px rgba(0,0,0,.42)'
        }
      },
      backdrop: { sx: { background: 'rgba(12,9,10,.72)', backdropFilter: 'blur(8px)' } }
    }}
  >
    <Box data-qa="image-annotation-dialog" sx={{ position: 'relative', px: { xs: 2.5, md: 3.5 }, py: { xs: 2.5, md: 3.5 } }}>
      <Box sx={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at top right, rgba(169,107,120,.12), transparent 40%)', pointerEvents: 'none' }} />
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2} sx={{ position: 'relative' }}>
        <Box>
          <Typography sx={{ color: bookRose, letterSpacing: '.16em', fontSize: '.74rem', fontWeight: 700, textTransform: 'uppercase' }}>Annotazione</Typography>
          <Typography component="h2" sx={{ mt: .75, fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '2.4rem', md: '3.2rem' }, lineHeight: .9, fontWeight: 600 }}>Dietro questa foto</Typography>
        </Box>
        <IconButton data-qa="image-annotation-close" aria-label="Chiudi annotazione" onClick={onClose} sx={{ color: bookInk, mt: -.5, mr: -.5 }}>
          <CloseRoundedIcon />
        </IconButton>
      </Stack>
      <Box sx={{ position: 'relative', mt: 2.5, maxHeight: 'min(70dvh, 720px)', overflowY: 'auto', pr: { xs: .5, md: 1 } }}>
        <StoryCopy scene={scene} onPaper />
      </Box>
    </Box>
  </Dialog>;
}

function LetterScene({ scene }: { scene: PlaybackScene }) {
  const [letterState, setLetterState] = useState<'sealed' | 'opening' | 'extracted'>('sealed');
  const reducedMotion = useReducedMotion();
  const isOpening = letterState !== 'sealed';
  const isExtracted = letterState === 'extracted';

  useEffect(() => setLetterState('sealed'), [scene.id]);
  useEffect(() => {
    if (letterState !== 'opening') return;
    const timer = window.setTimeout(() => setLetterState('extracted'), reducedMotion ? 0 : 620);
    return () => window.clearTimeout(timer);
  }, [letterState, reducedMotion]);

  const paperTransition = reducedMotion ? { duration: 0 } : { duration: .82, delay: .18, ease: [0.22, 1, 0.36, 1] as const };
  return <Box data-qa="book-letter-page" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', p: { xs: 2, md: 5 }, overflow: 'hidden', background: 'radial-gradient(circle at 50% 15%, #4A303A, #171315 68%)' }}>
    <Box data-qa="letter-envelope-stage" sx={{ position: 'relative', width: 'min(100%, 720px)', minHeight: { xs: 520, md: 620 }, display: 'grid', placeItems: 'center' }}>
      <motion.div
        initial={false}
        animate={isExtracted ? { y: 158, scale: .94 } : { y: 0, scale: 1 }}
        transition={reducedMotion ? { duration: 0 } : { duration: .7, ease: [0.22, 1, 0.36, 1] }}
        style={{ position: 'absolute', zIndex: 1, width: 'min(100%, 620px)' }}
      >
        <Box
          component="button"
          type="button"
          data-qa="letter-envelope-trigger"
          aria-label={isExtracted ? 'Lettera aperta' : 'Apri la lettera sigillata'}
          aria-expanded={isExtracted}
          onClick={() => setLetterState('opening')}
          disabled={isOpening}
          sx={{
            position: 'relative', display: 'block', width: '100%', aspectRatio: '1.58', p: 0, border: 0, borderRadius: 1.5, overflow: 'visible', cursor: isOpening ? 'default' : 'pointer', background: '#D9B89A', boxShadow: '0 24px 45px rgba(0,0,0,.36)',
            '&:focus-visible': { outline: '3px solid #FFF8F4', outlineOffset: 6 },
            '&:not(:disabled):hover': { transform: 'translateY(-5px)', boxShadow: '0 30px 52px rgba(0,0,0,.44)' },
            transition: 'transform .25s ease, box-shadow .25s ease'
          }}
        >
          <Box aria-hidden sx={{ position: 'absolute', inset: 0, borderRadius: 1.5, overflow: 'hidden', background: 'linear-gradient(145deg, #E8C9AA, #C99D7C)' }}>
            <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '72%', background: 'linear-gradient(35deg, transparent 49.4%, rgba(115,70,54,.22) 50%, transparent 50.7%), linear-gradient(-35deg, transparent 49.4%, rgba(115,70,54,.22) 50%, transparent 50.7%)' }} />
            <motion.div initial={false} animate={isOpening ? { rotateX: -172 } : { rotateX: 0 }} transition={reducedMotion ? { duration: 0 } : { duration: .58, ease: [0.32, 0, 0.2, 1] }} style={{ position: 'absolute', inset: 0, transformOrigin: '50% 0%' }}>
              <Box sx={{ position: 'absolute', inset: 0, clipPath: 'polygon(0 0, 100% 0, 50% 66%)', background: 'linear-gradient(180deg, #F0D6B9, #D5AB8A)', borderBottom: '1px solid rgba(105,62,47,.25)' }} />
            </motion.div>
          </Box>
          <Box sx={{ position: 'absolute', zIndex: 2, left: '50%', top: '44%', transform: 'translate(-50%, -50%)' }}><motion.div initial={false} animate={isOpening ? { opacity: 0, y: 20, scale: .78, rotate: -12 } : { opacity: 1, y: 0, scale: 1, rotate: 0 }} transition={reducedMotion ? { duration: 0 } : { duration: .28, ease: 'easeIn' }}><Box data-qa="letter-wax-seal" aria-hidden sx={{ width: { xs: 68, md: 82 }, height: { xs: 68, md: 82 }, display: 'grid', placeItems: 'center', borderRadius: '50%', color: '#F6D6C0', fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '2.2rem', md: '2.65rem' }, fontWeight: 700, lineHeight: 1, background: 'radial-gradient(circle at 33% 27%, #C65C55, #8E302E 68%, #68211F)', border: '2px solid rgba(89,25,25,.58)', boxShadow: 'inset 3px 3px 7px rgba(255,210,190,.32), inset -5px -5px 9px rgba(68,18,18,.38), 0 5px 8px rgba(66,29,23,.33)' }}>30</Box></motion.div></Box>
        </Box>
      </motion.div>

      <motion.div initial={false} animate={isExtracted ? { y: 0, opacity: 1, rotate: 0, scale: 1 } : { y: 184, opacity: 0, rotate: -2, scale: .96 }} transition={paperTransition} style={{ position: 'relative', zIndex: 2, width: 'min(100%, 650px)', pointerEvents: isExtracted ? 'auto' : 'none' }}>
        <Box data-qa="letter-paper" sx={{ maxHeight: 'calc(100dvh - 128px)', overflowY: 'auto', p: { xs: '42px 28px 34px', md: '54px 64px 48px' }, color: bookInk, backgroundColor: bookPaper, backgroundImage: 'linear-gradient(90deg, transparent 0, transparent 42px, rgba(193,104,104,.22) 42px, rgba(193,104,104,.22) 44px, transparent 44px), repeating-linear-gradient(to bottom, transparent 0, transparent 30px, rgba(126,157,188,.28) 31px, transparent 32px)', backgroundSize: '100% 100%, 100% 32px', boxShadow: '0 28px 70px rgba(0,0,0,.43)', border: '1px solid rgba(111,72,60,.18)', borderRadius: { xs: 1.5, md: .5 } }}>
          <StoryCopy scene={scene} onPaper />
        </Box>
      </motion.div>
    </Box>
  </Box>;
}

function StoryScene({ scene }: { scene: PlaybackScene }) {
  const images = imageBlocks(scene.blocks);
  const texts = textBlocks(scene.blocks);
  const firstImage = images[0];
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const hasAnnotation = texts.length > 0;

  if (scene.layout === 'text-letter') return <LetterScene scene={scene} />;

  if (scene.layout === 'split-images') return <Box data-qa="book-diptych-page" sx={{ minHeight: '100%', display: 'grid', gridTemplateRows: { xs: '1fr 1fr', md: '1fr' }, gridTemplateColumns: { md: '1fr 1fr' }, gap: { xs: 1, md: 2 }, p: { xs: 1, md: 2 }, background: '#171315' }}>
    {images.slice(0, 2).map((image) => <Box key={image.id} sx={{ minHeight: 0, position: 'relative', overflow: 'hidden', background: '#2B1F24' }}><SceneImage image={image} alt={image.alt} /></Box>)}
  </Box>;

  if (scene.layout === 'image-caption') {
    return <>
      <Box data-qa="book-caption-page" sx={{ minHeight: '100%', background: '#171315' }}>
        <Box data-qa="book-caption-image" sx={{ gridArea: 'image', position: 'relative', minHeight: { xs: '100dvh', md: '100%' }, overflow: 'hidden', background: '#2B1F24' }}>
          <SceneImage image={firstImage} alt={firstImage?.alt ?? ''} overlay={hasAnnotation} />
          {hasAnnotation && <Box sx={{ position: 'absolute', top: { xs: 96, md: 104 }, right: { xs: 16, md: 24 }, zIndex: 2 }}>
            <ImageAnnotationButton onClick={() => setAnnotationOpen(true)} />
          </Box>}
        </Box>
      </Box>
      {hasAnnotation && <ImageAnnotationDialog open={annotationOpen} onClose={() => setAnnotationOpen(false)} scene={scene} />}
    </>;
  }

  const cover = scene.layout === 'cover';
  return <Box data-qa={cover ? 'book-cover-scene' : 'book-photo-page'} sx={{ minHeight: '100%', position: 'relative', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#171315' }}>
    <SceneImage image={firstImage} alt={firstImage?.alt ?? ''} />
    {texts.length > 0 && <><Box sx={{ position: 'absolute', inset: 0, background: cover ? 'linear-gradient(180deg, rgba(14,10,12,.32), rgba(14,10,12,.72))' : 'linear-gradient(180deg, rgba(14,10,12,.08), rgba(14,10,12,.7))' }} />
      <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: cover ? 'center' : 'end', p: { xs: 3, md: 7 }, pointerEvents: 'none' }}><Box sx={{ width: 'min(100%, 760px)', textShadow: '0 3px 20px rgba(0,0,0,.5)' }}><StoryCopy scene={scene} /></Box></Box>
    </>}
  </Box>;
}

function ChapterOpener({ chapter, chapterIndex, onContinue }: { chapter: ChapterGroup; chapterIndex: number; onContinue: () => void }) {
  return <Box data-qa="book-chapter-opener" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', p: { xs: 2, md: 5 }, background: 'radial-gradient(circle at 50% 16%, #51343E, #171315 65%)' }}>
    <Stack alignItems="center" spacing={3} textAlign="center" sx={{ width: 'min(100%, 800px)', px: { xs: 2, md: 5 } }}>
      <Typography sx={{ color: '#E1B4A2', letterSpacing: '.2em', fontSize: '.78rem', fontWeight: 700 }}>CAPITOLO {String(chapterIndex + 1).padStart(2, '0')}</Typography>
      <Typography component="h1" sx={{ color: playerText, fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '4.25rem', md: '7rem' }, lineHeight: .8, fontWeight: 600 }}>{chapter.title}</Typography>
      {chapter.subtitle && <Typography sx={{ maxWidth: 560, color: 'rgba(255,248,244,.78)', fontSize: { xs: '1rem', md: '1.25rem' }, lineHeight: 1.65 }}>{chapter.subtitle}</Typography>}
      <Button data-qa="book-chapter-continue" onClick={onContinue} variant="outlined" sx={{ mt: 2, color: playerText, borderColor: 'rgba(255,248,244,.55)', px: 3, '&:hover': { borderColor: playerText, background: 'rgba(255,248,244,.1)' } }}>Apri il capitolo</Button>
    </Stack>
  </Box>;
}

function CoverPage({ playback, onStart }: { playback: PlaybackStory; onStart: () => void }) {
  return <Box data-qa="book-cover" sx={{ position: 'fixed', inset: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3, overflow: 'hidden', color: playerText, background: 'radial-gradient(circle at 50% 12%, #563743, #171315 65%)' }}>
    <Box sx={{ position: 'absolute', inset: 18, border: '1px solid rgba(255,248,244,.17)', pointerEvents: 'none' }} />
    <Stack alignItems="center" spacing={3} textAlign="center" sx={{ position: 'relative', width: 'min(100%, 760px)' }}>
      <Typography sx={{ color: '#E1B4A2', letterSpacing: '.25em', fontSize: '.75rem', fontWeight: 700 }}>PER TE</Typography>
      <Typography component="h1" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '5.4rem', md: '9.5rem' }, lineHeight: .76, fontWeight: 600 }}>{playback.story.title}</Typography>
      {playback.story.subtitle && <Typography sx={{ maxWidth: 510, color: 'rgba(255,248,244,.78)', fontSize: { xs: '1.05rem', md: '1.3rem' }, lineHeight: 1.6 }}>{playback.story.subtitle}</Typography>}
      <Button data-qa="book-open-gift" onClick={onStart} variant="contained" sx={{ mt: 2, px: 4, py: 1.25, color: bookPaper, background: bookRose, '&:hover': { background: '#8F5665' } }}>Apri il tuo regalo</Button>
    </Stack>
  </Box>;
}

function EmptyPlayer() {
  return <Box data-qa="story-player-empty" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: playerText, background: '#171315' }}><Typography>Nessun ricordo pubblicato.</Typography></Box>;
}

function BookPlayer({ playback, present }: { playback: PlaybackStory; present: boolean }) {
  const groups = useMemo<ChapterGroup[]>(() => {
    const entries = playback.scenes.map((scene, sceneIndex) => ({ scene, sceneIndex }));
    const known = playback.chapters.map((chapter) => ({ ...chapter, scenes: entries.filter((entry) => entry.scene.chapterId === chapter.id) })).filter((chapter) => chapter.scenes.length > 0);
    const orphans = entries.filter((entry) => !playback.chapters.some((chapter) => chapter.id === entry.scene.chapterId));
    return orphans.length ? [...known, { id: 'other-memories', title: 'Ricordi', subtitle: '', order: known.length, scenes: orphans }] : known;
  }, [playback.chapters, playback.scenes]);
  const pages = useMemo<BookPage[]>(() => groups.flatMap((chapter, chapterIndex) => [{ kind: 'chapter' as const, chapter, chapterIndex }, ...chapter.scenes.map(({ scene, sceneIndex }) => ({ kind: 'scene' as const, chapter, chapterIndex, scene, sceneIndex }))]), [groups]);
  const [started, setStarted] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [indexOpen, setIndexOpen] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const touchStartX = useRef<number | undefined>(undefined);
  const reducedMotion = useReducedMotion();
  const current = pages[pageIndex];

  const change = useCallback((delta: number) => setPageIndex((value) => Math.max(0, Math.min(pages.length - 1, value + delta))), [pages.length]);
  const goToChapter = useCallback((chapterId: string) => {
    const target = pages.findIndex((page) => page.kind === 'chapter' && page.chapter.id === chapterId);
    if (target >= 0) setPageIndex(target);
    setIndexOpen(false);
  }, [pages]);

  useEffect(() => { setPageIndex((value) => Math.min(value, Math.max(0, pages.length - 1))); }, [pages.length]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!started) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setStarted(true); } return; }
      if (event.key === 'ArrowRight' || event.key === 'Enter') change(1);
      if (event.key === 'ArrowLeft') change(-1);
      if (event.key === 'Escape') setIndexOpen(false);
      if (event.key === ' ' && present) { event.preventDefault(); setAutoplay((value) => !value); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [change, present, started]);
  useEffect(() => {
    if (!autoplay || !present || !started || !current || pageIndex === pages.length - 1) return;
    const duration = current.kind === 'scene' ? current.scene.durationMs : 3400;
    const timer = window.setTimeout(() => change(1), duration);
    return () => window.clearTimeout(timer);
  }, [autoplay, change, current, pageIndex, pages.length, present, started]);

  if (!pages.length) return <EmptyPlayer />;
  if (!started) return <CoverPage playback={playback} onStart={() => setStarted(true)} />;

  const currentChapterIndex = current.chapterIndex;
  const scenePosition = current.kind === 'scene' ? current.chapter.scenes.findIndex(({ scene }) => scene.id === current.scene.id) + 1 : 0;
  return <Box data-qa="story-player" onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX; }} onTouchEnd={(event) => {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    if (startX !== undefined && endX !== undefined && Math.abs(endX - startX) > 52) change(endX < startX ? 1 : -1);
    touchStartX.current = undefined;
  }} sx={{ position: 'fixed', inset: 0, height: '100dvh', minHeight: '100dvh', color: playerText, background: '#171315', overflow: 'hidden', touchAction: 'pan-y', '& .MuiIconButton-root': { color: playerText } }}>
    <Box data-qa="book-header" sx={{ position: 'fixed', zIndex: 4, top: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', p: { xs: 1.5, md: 2.5 }, pointerEvents: 'none' }}>
      <Stack
        component="button"
        type="button"
        data-qa="book-index-toggle"
        aria-label="Apri l’indice dei capitoli"
        onClick={() => setIndexOpen(true)}
        spacing={.25}
        sx={{
          pointerEvents: 'auto',
          px: { xs: 1.25, md: 1.5 },
          py: { xs: 1, md: 1.25 },
          textAlign: 'left',
          color: playerText,
          border: '1px solid rgba(255,248,244,.16)',
          borderRadius: 1.5,
          background: 'rgba(23,19,21,.7)',
          backdropFilter: 'blur(18px)',
          boxShadow: '0 10px 30px rgba(0,0,0,.24)',
          cursor: 'pointer',
          appearance: 'none',
          WebkitAppearance: 'none',
          '&:hover': { background: 'rgba(23,19,21,.84)', transform: 'translateY(-1px)' },
          '&:focus-visible': { outline: '2px solid rgba(255,248,244,.9)', outlineOffset: 3 },
          transition: 'background .2s ease, transform .2s ease, box-shadow .2s ease'
        }}
      >
        <Typography sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '1.8rem', md: '2.15rem' }, lineHeight: .85 }}>{playback.story.title}</Typography>
        <Typography variant="caption" sx={{ color: 'rgba(255,248,244,.78)' }}>Capitolo {currentChapterIndex + 1} di {groups.length}{scenePosition ? ` · ricordo ${scenePosition}` : ''}</Typography>
      </Stack>
    </Box>

    <AnimatePresence mode="wait"><motion.div key={`${current.kind}-${current.kind === 'scene' ? current.scene.id : current.chapter.id}`} initial={reducedMotion ? false : { opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={reducedMotion ? undefined : { opacity: 0, x: -20 }} transition={{ duration: .42, ease: 'easeOut' }} style={{ width: '100%', height: '100%', minHeight: '100dvh' }}>
      {current.kind === 'chapter' ? <ChapterOpener chapter={current.chapter} chapterIndex={current.chapterIndex} onContinue={() => change(1)} /> : <StoryScene scene={current.scene} />}
    </motion.div></AnimatePresence>

    <Box data-qa="player-controls" sx={{ position: 'fixed', zIndex: 4, left: 0, right: 0, bottom: 0, p: { xs: 1.5, md: 2.5 }, background: 'linear-gradient(transparent, rgba(0,0,0,.72))', opacity: present ? .22 : 1, transition: 'opacity .2s', '&:hover, &:focus-within': { opacity: 1 } }}>
      <Stack direction="row" spacing={.7} sx={{ mb: 1.3 }}>{groups.map((chapter, chapterIndex) => <Box key={chapter.id} data-qa="book-progress-chapter" sx={{ height: 3, flex: 1, borderRadius: 999, background: chapterIndex <= currentChapterIndex ? '#E1B4A2' : 'rgba(255,248,244,.28)' }} />)}</Stack>
      <LinearProgress data-qa="book-progress-pages" variant="determinate" value={((pageIndex + 1) / pages.length) * 100} sx={{ mb: 1.2, height: 2, backgroundColor: 'rgba(255,248,244,.16)', '& .MuiLinearProgress-bar': { backgroundColor: playerText } }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="caption">{pageIndex + 1} / {pages.length}</Typography><Stack direction="row" spacing={.5}>
        <IconButton aria-label="Indietro" data-qa="player-previous" onClick={() => change(-1)} disabled={pageIndex === 0}><ArrowBackRoundedIcon /></IconButton>
        {present && <IconButton aria-label="Riproduzione automatica" data-qa="player-autoplay" onClick={() => setAutoplay((value) => !value)}>{autoplay ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}</IconButton>}
        <IconButton aria-label="Fullscreen" data-qa="player-fullscreen" onClick={() => document.documentElement.requestFullscreen?.()}><FullscreenRoundedIcon /></IconButton>
        <IconButton aria-label="Avanti" data-qa="player-next" onClick={() => change(1)} disabled={pageIndex === pages.length - 1}><ArrowForwardRoundedIcon /></IconButton>
      </Stack></Stack>
    </Box>

    <Drawer anchor="left" open={indexOpen} onClose={() => setIndexOpen(false)} slotProps={{ paper: { sx: { width: 'min(100%, 390px)', color: bookInk, background: bookPaper, p: 1.5 } } }}>
      <Box data-qa="book-index">
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 1.5, pt: 1 }}><Typography component="h2" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '2.7rem', fontWeight: 600 }}>Indice</Typography><IconButton data-qa="book-index-close" aria-label="Chiudi l’indice" onClick={() => setIndexOpen(false)}><CloseRoundedIcon /></IconButton></Stack>
      <Typography sx={{ px: 1.5, pb: 2, color: '#6E5A62' }}>Tutti i capitoli del tuo regalo.</Typography>
      <List data-qa="book-index-list">{groups.map((chapter, chapterIndex) => <ListItemButton key={chapter.id} data-qa="book-index-chapter" selected={chapterIndex === currentChapterIndex} onClick={() => goToChapter(chapter.id)} sx={{ alignItems: 'flex-start', borderRadius: 2, mb: .5 }}><Typography sx={{ mr: 1.5, pt: .4, color: bookRose, fontWeight: 700 }}>{String(chapterIndex + 1).padStart(2, '0')}</Typography><ListItemText primary={chapter.title} secondary={chapter.subtitle || undefined} slotProps={{ primary: { fontWeight: 700 }, secondary: { sx: { mt: .35 } } }} /></ListItemButton>)}</List>
      </Box>
    </Drawer>
  </Box>;
}

export function StoryPlayer({ playback, present }: { playback: PlaybackStory; present: boolean }) {
  return <BookPlayer playback={playback} present={present} />;
}
