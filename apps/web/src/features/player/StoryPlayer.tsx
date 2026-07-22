import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Box, Button, Drawer, IconButton, LinearProgress, List, ListItemButton, ListItemText, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FullscreenRoundedIcon from '@mui/icons-material/FullscreenRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ContentBlock, PlaybackStory } from '@capitolo30/shared';
import { collageGrid, collageSlotCount, resolveCollageFormat } from '@capitolo30/shared';
import { apiUrl } from '../../api/client.js';

type PlaybackScene = PlaybackStory['scenes'][number];
type ChapterGroup = PlaybackStory['chapters'][number] & { scenes: Array<{ scene: PlaybackScene; sceneIndex: number }> };
type BookPage =
  | { kind: 'section'; section: { id: string; title: string; subtitle: string }; chapterIndex: number }
  | { kind: 'chapter'; chapter: ChapterGroup; chapterIndex: number }
  | { kind: 'scene'; chapter: ChapterGroup; chapterIndex: number; scene: PlaybackScene; sceneIndex: number }
  | { kind: 'closing' };
type IndexEntry =
  | { kind: 'chapter'; chapter: ChapterGroup; chapterIndex: number }
  | {
      kind: 'section';
      section: { id: string; title: string; subtitle: string };
      chapters: Array<{ chapter: ChapterGroup; chapterIndex: number }>;
    };
type PlayerImage = { mediaId: string; alt: string; focalPoint: { x: number; y: number } };

function buildIndexEntries(
  groups: ChapterGroup[],
  sections: PlaybackStory['sections'] = []
): IndexEntry[] {
  const sectionById = new Map(sections.map((section) => [section.id, section]));
  const entries: IndexEntry[] = [];
  let index = 0;
  while (index < groups.length) {
    const chapter = groups[index];
    const sectionId = chapter.sectionId ?? null;
    if (!sectionId || !sectionById.has(sectionId)) {
      entries.push({ kind: 'chapter', chapter, chapterIndex: index });
      index += 1;
      continue;
    }
    const section = sectionById.get(sectionId)!;
    const nested: Array<{ chapter: ChapterGroup; chapterIndex: number }> = [];
    while (index < groups.length && (groups[index].sectionId ?? null) === sectionId) {
      nested.push({ chapter: groups[index], chapterIndex: index });
      index += 1;
    }
    entries.push({ kind: 'section', section, chapters: nested });
  }
  return entries;
}

function imageBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'image' }> => block.type === 'image'); }
function videoBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'video' }> => block.type === 'video'); }
function textBlocks(blocks: ContentBlock[]) { return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text'); }

const bookInk = '#2B1F24';
const bookPaper = '#FFF8F4';
const bookRose = '#A96B78';
const playerText = '#FFF8F4';
const mobileImageQuery = '(max-width: 767.98px)';
const indexNumberSx = {
  flex: '0 0 2.25rem',
  width: '2.25rem',
  mr: 1.25,
  color: bookRose,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '.02em',
  lineHeight: 1.25
} as const;
const indexRowSx = {
  borderRadius: 2,
  mb: .35,
  py: 1.2,
  minHeight: 48,
  alignItems: 'center',
  '&.Mui-selected': { backgroundColor: 'rgba(169,107,120,.12)' },
  '&.Mui-selected:hover': { backgroundColor: 'rgba(169,107,120,.16)' }
} as const;

function IndexChapterNumber({ value }: { value: number | null }) {
  return <Typography component="span" aria-hidden={value == null} sx={indexNumberSx}>{value != null ? String(value).padStart(2, '0') : '\u00A0'}</Typography>;
}

function usePlayerImageVariant() {
  const [variant, setVariant] = useState<'medium' | 'large'>(() =>
    typeof window !== 'undefined' && window.matchMedia(mobileImageQuery).matches ? 'medium' : 'large'
  );
  useEffect(() => {
    const media = window.matchMedia(mobileImageQuery);
    const sync = () => setVariant(media.matches ? 'medium' : 'large');
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return variant;
}

type ImageVariant = 'thumbnail' | 'medium' | 'large';

function imageSrc(block: PlayerImage | undefined, variant: ImageVariant) {
  return block ? apiUrl(`/media/${block.mediaId}/${variant}`) : undefined;
}

/** Dense grids stay sharp enough with 480px thumbs; full-size only for lightbox. */
function collageGridVariant(slotCount: number, playerVariant: 'medium' | 'large'): ImageVariant {
  return slotCount > 9 ? 'thumbnail' : playerVariant;
}

function imageObjectPosition(block: PlayerImage | undefined) {
  return block ? `${block.focalPoint.x * 100}% ${block.focalPoint.y * 100}%` : 'center';
}

function SceneImage({ image, alt, overlay = false, kenBurnsMs, fit }: { image?: PlayerImage; alt: string; overlay?: boolean; kenBurnsMs?: number; fit?: 'contain' | 'cover' | 'auto' }) {
  const variant = usePlayerImageVariant();
  const reducedMotion = useReducedMotion();
  const src = imageSrc(image, variant);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setIsPortrait(false);
  }, [src]);

  useEffect(() => {
    const element = imgRef.current;
    if (!element || !src) return;
    if (element.complete && element.naturalWidth > 0) {
      setIsPortrait(element.naturalHeight > element.naturalWidth);
      setLoaded(true);
    }
  }, [src]);

  if (!image || !src) return null;
  const objectPosition = imageObjectPosition(image);
  const useContainedLayout = fit === 'contain' || (fit !== 'cover' && isPortrait);
  const kenBurns = Boolean(kenBurnsMs && kenBurnsMs > 0 && !reducedMotion && !useContainedLayout);

  return <Box sx={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', background: '#2B1F24' }}>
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
        opacity: loaded ? (useContainedLayout ? 0.92 : 0.42) : 0,
        transition: 'opacity .45s ease'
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
      ref={imgRef}
      src={src}
      alt={alt}
      onLoad={(event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget;
        setIsPortrait(naturalHeight > naturalWidth);
        setLoaded(true);
      }}
      sx={{
        position: 'relative',
        zIndex: 1,
        width: '100%',
        height: '100%',
        objectFit: useContainedLayout ? 'contain' : 'cover',
        objectPosition,
        p: useContainedLayout ? { xs: 1, md: 2 } : 0,
        opacity: loaded ? 1 : 0,
        transition: 'opacity .45s ease',
        transformOrigin: objectPosition,
        ...(kenBurns ? {
          animation: `ken-burns ${kenBurnsMs}ms ease-out forwards`,
          '@keyframes ken-burns': {
            from: { transform: 'scale(1)' },
            to: { transform: 'scale(1.06)' }
          },
          '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
        } : {})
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

const contentBottomPad = { xs: 'calc(112px + env(safe-area-inset-bottom, 0px))', md: 'calc(120px + env(safe-area-inset-bottom, 0px))' } as const;

const letterPaperSx = {
  maxHeight: 'calc(100dvh - 168px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
  overflowY: 'auto',
  p: { xs: '42px 28px 34px', md: '54px 64px 48px' },
  color: bookInk,
  backgroundColor: bookPaper,
  backgroundImage: 'linear-gradient(90deg, transparent 0, transparent 42px, rgba(193,104,104,.22) 42px, rgba(193,104,104,.22) 44px, transparent 44px), repeating-linear-gradient(to bottom, transparent 0, transparent 30px, rgba(126,157,188,.28) 31px, transparent 32px)',
  backgroundSize: '100% 100%, 100% 32px',
  boxShadow: '0 28px 70px rgba(0,0,0,.43)',
  border: '1px solid rgba(111,72,60,.18)',
  borderRadius: { xs: 1.5, md: .5 }
} as const;

function LetterScene({ scene }: { scene: PlaybackScene }) {
  const reducedMotion = useReducedMotion();
  return <Box data-qa="book-letter-page" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', pt: { xs: 2, md: 5 }, px: { xs: 2, md: 5 }, pb: contentBottomPad, overflow: 'hidden', background: 'radial-gradient(circle at 50% 18%, #4A303A, #171315 70%)' }}>
    <motion.div
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={reducedMotion ? { duration: 0 } : { duration: .55, ease: 'easeOut' }}
      style={{ width: 'min(100%, 650px)' }}
      data-qa="letter-note-stage"
    >
      <Box data-qa="letter-paper" sx={letterPaperSx}><StoryCopy scene={scene} onPaper /></Box>
    </motion.div>
  </Box>;
}

function useFineHover() {
  const [fineHover, setFineHover] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches
  );
  useEffect(() => {
    const media = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setFineHover(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return fineHover;
}

const collageAvailableHeight = {
  xs: 'calc(100dvh - 184px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
  md: 'calc(100dvh - 208px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))'
} as const;

function CollageCell({
  image,
  src,
  fineHover,
  reducedMotion,
  dense,
  active,
  onOpen
}: {
  image: Extract<ContentBlock, { type: 'image' }>;
  src?: string;
  fineHover: boolean;
  reducedMotion: boolean | null;
  dense: boolean;
  active?: boolean;
  onOpen: () => void;
}) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const objectPosition = imageObjectPosition(image);
  const useContain = !dense && isPortrait;
  // Dense cells are small: scale more on hover so contain still reads clearly.
  const hoverScale = dense ? 1.72 : 1.52;
  const revealSx = {
    transform: `scale(${hoverScale})`,
    zIndex: 3,
    boxShadow: '0 18px 48px rgba(0,0,0,.55)',
    '& [data-collage-blur]': { opacity: 0.88 },
    '& img': { objectFit: 'contain' }
  } as const;

  useEffect(() => {
    setLoaded(false);
    setIsPortrait(false);
  }, [src]);

  useEffect(() => {
    const element = imgRef.current;
    if (!element || !src) return;
    if (element.complete && element.naturalWidth > 0) {
      setIsPortrait(element.naturalHeight > element.naturalWidth * 1.05);
      setLoaded(true);
    }
  }, [src]);

  return <Box
    component="button"
    type="button"
    data-qa="book-collage-cell"
    data-collage-active={active ? 'true' : undefined}
    aria-label={image.alt || 'Ingrandisci foto'}
    tabIndex={fineHover ? -1 : 0}
    onClick={(event) => {
      if (fineHover && !dense) return;
      (event.currentTarget as HTMLButtonElement).blur();
      onOpen();
    }}
    sx={{
      position: 'relative',
      minWidth: 0,
      minHeight: 0,
      p: 0,
      border: 'none',
      appearance: 'none',
      WebkitAppearance: 'none',
      overflow: 'hidden',
      cursor: fineHover && !dense ? 'default' : 'pointer',
      background: '#2B1F24',
      borderRadius: dense ? { xs: .4, md: .75 } : { xs: .75, md: 1 },
      transition: reducedMotion ? 'none' : 'transform .38s cubic-bezier(.22,1,.36,1), box-shadow .38s ease, z-index 0s',
      ...(active ? {
        ...revealSx,
        outline: '2px solid rgba(255,248,244,.9)',
        outlineOffset: 3
      } : {}),
      '@media (hover: hover) and (pointer: fine)': reducedMotion ? {} : {
        '&:hover': revealSx
      },
      '&:focus-visible': {
        outline: '2px solid rgba(255,248,244,.9)',
        outlineOffset: 3,
        zIndex: 4,
        '& [data-collage-blur]': { opacity: 0.88 },
        '& img': { objectFit: 'contain' }
      }
    }}
  >
    {src && <>
      <Box
        aria-hidden
        data-collage-blur
        sx={{
          position: 'absolute',
          inset: -10,
          backgroundImage: `url(${src})`,
          backgroundSize: 'cover',
          backgroundPosition: objectPosition,
          filter: 'blur(22px)',
          transform: 'scale(1.12)',
          opacity: loaded && useContain ? 0.88 : 0,
          transition: 'opacity .4s ease'
        }}
      />
      <Box
        component="img"
        ref={imgRef}
        src={src}
        alt={image.alt}
        draggable={false}
        decoding="async"
        loading="eager"
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          setIsPortrait(naturalHeight > naturalWidth * 1.05);
          setLoaded(true);
        }}
        sx={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          height: '100%',
          objectFit: useContain ? 'contain' : 'cover',
          objectPosition,
          display: 'block',
          pointerEvents: 'none',
          opacity: loaded ? 1 : 0,
          transition: 'opacity .35s ease'
        }}
      />
    </>}
  </Box>;
}

function CollageScene({
  scene,
  onLightboxChange,
  onNavigatePage
}: {
  scene: PlaybackScene;
  onLightboxChange?: (open: boolean) => void;
  onNavigatePage?: (delta: number) => void;
}) {
  const format = resolveCollageFormat(scene.collageFormat);
  const authored = collageGrid(format);
  const playerVariant = usePlayerImageVariant();
  // Landscape formats (3×2, 4×2) waste phone height — flip to portrait grid under ~768px.
  const narrow = playerVariant === 'medium';
  const columns = narrow && authored.columns > authored.rows ? authored.rows : authored.columns;
  const rows = narrow && authored.columns > authored.rows ? authored.columns : authored.rows;
  const slotCount = collageSlotCount(format);
  const dense = slotCount > 9;
  const images = useMemo(() => imageBlocks(scene.blocks).slice(0, slotCount), [scene.blocks, slotCount]);
  const texts = useMemo(() => textBlocks(scene.blocks), [scene.blocks]);
  const gridVariant = collageGridVariant(slotCount, playerVariant);
  const reducedMotion = useReducedMotion();
  const fineHover = useFineHover();
  const [cursorIndex, setCursorIndex] = useState(0);
  // Remote/TV cursor highlight only after keyboard nav — never sticky on touch taps.
  const [remoteCursorVisible, setRemoteCursorVisible] = useState(false);
  const [lightboxId, setLightboxId] = useState<string>();
  const cursorRef = useRef(0);
  const lightboxIdRef = useRef<string | undefined>(undefined);
  const lightboxIndex = lightboxId ? images.findIndex((image) => image.id === lightboxId) : -1;
  const lightboxImage = lightboxIndex >= 0 ? images[lightboxIndex] : undefined;
  const lightboxSrc = imageSrc(lightboxImage, playerVariant);
  const gridAspect = `${columns} / ${rows}`;
  const hasCaption = texts.length > 0;

  cursorRef.current = cursorIndex;
  lightboxIdRef.current = lightboxId;

  const closeLightbox = useCallback(() => setLightboxId(undefined), []);
  const openLightboxAt = useCallback((index: number, fromRemote = false) => {
    const image = images[index];
    if (!image) return;
    setCursorIndex(index);
    if (!fromRemote) setRemoteCursorVisible(false);
    setLightboxId(image.id);
  }, [images]);

  useEffect(() => {
    setLightboxId(undefined);
    setCursorIndex(0);
    setRemoteCursorVisible(false);
  }, [scene.id]);
  useEffect(() => { onLightboxChange?.(Boolean(lightboxId)); return () => onLightboxChange?.(false); }, [lightboxId, onLightboxChange]);
  useEffect(() => {
    setCursorIndex((value) => Math.min(value, Math.max(0, images.length - 1)));
  }, [images.length]);

  useEffect(() => {
    if (!images.length) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const activeLightboxId = lightboxIdRef.current;

      if (activeLightboxId) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeLightbox();
          return;
        }
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          const index = images.findIndex((image) => image.id === activeLightboxId);
          if (index < 0) return;
          const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
          if (next >= 0 && next < images.length) {
            setCursorIndex(next);
            setLightboxId(images[next].id);
          }
          return;
        }
        return;
      }

      // Desktop mouse: page arrows stay with BookPlayer; TV/remote owns the grid.
      if (fineHover) return;

      const cursor = cursorRef.current;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setRemoteCursorVisible(true);
        openLightboxAt(cursor, true);
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setRemoteCursorVisible(true);
        if (cursor > 0) setCursorIndex(cursor - 1);
        else onNavigatePage?.(-1);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setRemoteCursorVisible(true);
        if (cursor < images.length - 1) setCursorIndex(cursor + 1);
        else onNavigatePage?.(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setRemoteCursorVisible(true);
        if (cursor >= columns) setCursorIndex(cursor - columns);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setRemoteCursorVisible(true);
        if (cursor + columns < images.length) setCursorIndex(cursor + columns);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeLightbox, columns, fineHover, images, onNavigatePage, openLightboxAt]);

  return <>
    <Box
      data-qa="book-collage-page"
      sx={{
        minHeight: '100%',
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        pt: { xs: 'calc(72px + env(safe-area-inset-top, 0px))', md: 'calc(88px + env(safe-area-inset-top, 0px))' },
        px: { xs: dense ? 1 : 1.25, md: dense ? 2 : 3 },
        pb: contentBottomPad,
        background: 'radial-gradient(circle at 50% 20%, #3A262E, #171315 68%)',
        overflow: 'visible',
        '@media (max-height: 500px)': {
          pt: 'calc(56px + env(safe-area-inset-top, 0px))',
          px: 1,
          pb: 'calc(88px + env(safe-area-inset-bottom, 0px))'
        }
      }}
    >
      <Box
        data-qa="book-collage-grid"
        data-collage-format={format}
        data-collage-columns={columns}
        data-collage-rows={rows}
        sx={{
          width: {
            xs: rows >= columns
              ? `min(100%, calc((${collageAvailableHeight.xs}) * ${columns} / ${rows}))`
              : '100%',
            md: `min(100%, ${dense ? 980 : 920}px, calc((${collageAvailableHeight.md}) * ${columns} / ${rows}))`
          },
          aspectRatio: gridAspect,
          maxHeight: { xs: collageAvailableHeight.xs, md: collageAvailableHeight.md },
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          gap: dense ? { xs: .35, md: .65 } : { xs: .5, md: 1.25 },
          position: 'relative',
          overflow: 'visible',
          zIndex: 1,
          '@media (max-height: 500px)': {
            width: `min(100%, calc((100dvh - 144px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)) * ${columns} / ${rows}))`,
            maxHeight: 'calc(100dvh - 144px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
            gap: dense ? .25 : .4
          }
        }}
      >
        {images.map((image, index) => (
          <CollageCell
            key={image.id}
            image={image}
            src={imageSrc(image, gridVariant)}
            fineHover={fineHover}
            reducedMotion={reducedMotion}
            dense={dense}
            active={!fineHover && remoteCursorVisible && !lightboxId && index === cursorIndex}
            onOpen={() => openLightboxAt(index)}
          />
        ))}
      </Box>
      {hasCaption && <>
        <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%', zIndex: 2, background: 'linear-gradient(180deg, rgba(14,10,12,0), rgba(14,10,12,.55) 70%, rgba(14,10,12,.72))', pointerEvents: 'none' }} />
        <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none' }}>
          <Box data-qa="book-collage-caption" sx={{ width: 'min(100%, 760px)', color: playerText, textShadow: '0 3px 20px rgba(0,0,0,.55)' }}>
            <StoryCopy scene={scene} />
          </Box>
        </Box>
      </>}
    </Box>
    {lightboxImage && lightboxSrc && <Box
      data-qa="book-collage-lightbox"
      role="dialog"
      aria-modal
      aria-label={lightboxImage.alt || 'Foto ingrandita'}
      onClick={closeLightbox}
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 6,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(12,9,10,.92)',
        backdropFilter: 'blur(10px)',
        pt: 'calc(16px + env(safe-area-inset-top, 0px))',
        px: 2,
        pb: 'calc(16px + env(safe-area-inset-bottom, 0px))'
      }}
    >
      <IconButton
        data-qa="book-collage-lightbox-close"
        aria-label="Chiudi foto"
        onClick={(event) => { event.stopPropagation(); closeLightbox(); }}
        sx={{ position: 'absolute', top: 'calc(12px + env(safe-area-inset-top, 0px))', right: 12, color: playerText, bgcolor: 'rgba(23,19,21,.7)', '&:hover': { bgcolor: 'rgba(23,19,21,.9)' } }}
      >
        <CloseRoundedIcon />
      </IconButton>
      {images.length > 1 && <>
        <IconButton
          data-qa="book-collage-lightbox-prev"
          aria-label="Foto precedente"
          disabled={lightboxIndex <= 0}
          onClick={(event) => {
            event.stopPropagation();
            if (lightboxIndex > 0) {
              setCursorIndex(lightboxIndex - 1);
              setLightboxId(images[lightboxIndex - 1].id);
            }
          }}
          sx={{ position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)', color: playerText, bgcolor: 'rgba(23,19,21,.7)', '&:hover': { bgcolor: 'rgba(23,19,21,.9)' }, '&.Mui-disabled': { color: 'rgba(255,248,244,.28)' } }}
        >
          <ArrowBackRoundedIcon />
        </IconButton>
        <IconButton
          data-qa="book-collage-lightbox-next"
          aria-label="Foto successiva"
          disabled={lightboxIndex >= images.length - 1}
          onClick={(event) => {
            event.stopPropagation();
            if (lightboxIndex < images.length - 1) {
              setCursorIndex(lightboxIndex + 1);
              setLightboxId(images[lightboxIndex + 1].id);
            }
          }}
          sx={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', color: playerText, bgcolor: 'rgba(23,19,21,.7)', '&:hover': { bgcolor: 'rgba(23,19,21,.9)' }, '&.Mui-disabled': { color: 'rgba(255,248,244,.28)' } }}
        >
          <ArrowForwardRoundedIcon />
        </IconButton>
      </>}
      <Box
        component="img"
        src={lightboxSrc}
        alt={lightboxImage.alt}
        draggable={false}
        onClick={(event) => event.stopPropagation()}
        sx={{
          width: 'min(100%, 920px)',
          height: 'min(100%, calc(100dvh - 48px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)))',
          objectFit: 'contain',
          objectPosition: imageObjectPosition(lightboxImage),
          borderRadius: 1,
          boxShadow: '0 24px 80px rgba(0,0,0,.55)'
        }}
      />
    </Box>}
  </>;
}

function useDelayedMutedAutoplay(videoRef: RefObject<HTMLVideoElement | null>, mediaKey: string | undefined) {
  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.muted = true;
    node.pause();
    node.currentTime = 0;
    const timer = window.setTimeout(() => {
      const play = node.play();
      if (play) void play.catch(() => undefined);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      node.pause();
    };
  }, [mediaKey, videoRef]);
}

function VideoScene({ scene, autoplay, onPlaybackEnded }: { scene: PlaybackScene; autoplay?: boolean; onPlaybackEnded?: () => void }) {
  const video = videoBlocks(scene.blocks)[0];
  const texts = textBlocks(scene.blocks);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  const hasCaption = texts.length > 0;
  useDelayedMutedAutoplay(videoRef, video?.mediaId);

  if (!video) {
    return <Box data-qa="book-video-page" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', background: '#171315' }}>
      <Typography sx={{ color: 'rgba(255,248,244,.7)' }}>Video non disponibile.</Typography>
    </Box>;
  }

  return <Box data-qa="book-video-page" sx={{ minHeight: '100%', position: 'relative', isolation: 'isolate', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#171315', pb: contentBottomPad }}>
    <Box
      component="video"
      ref={videoRef}
      data-qa="book-video"
      key={video.mediaId}
      src={apiUrl(`/media/${video.mediaId}/file`)}
      controls
      playsInline
      muted
      preload="auto"
      aria-label={video.alt || 'Video'}
      onLoadedMetadata={(event) => {
        const node = event.currentTarget;
        setIsPortrait(node.videoHeight > node.videoWidth);
      }}
      onEnded={() => {
        if (autoplay) onPlaybackEnded?.();
      }}
      sx={{
        position: 'relative',
        zIndex: 0,
        width: '100%',
        height: '100%',
        maxHeight: '100dvh',
        objectFit: isPortrait ? 'contain' : 'cover',
        background: '#0E0A0C'
      }}
    />
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 1, pointerEvents: 'none', background: 'radial-gradient(circle at center, transparent 45%, rgba(14,10,12,.35) 100%)' }} />
    {hasCaption && <>
      <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%', zIndex: 2, background: 'linear-gradient(180deg, rgba(14,10,12,0), rgba(14,10,12,.55) 70%, rgba(14,10,12,.72))', pointerEvents: 'none' }} />
      <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none', transform: 'translateZ(0)' }}>
        <Box data-qa="book-video-caption" sx={{ width: 'min(100%, 760px)', color: playerText, textShadow: '0 3px 20px rgba(0,0,0,.55)' }}>
          <StoryCopy scene={scene} />
        </Box>
      </Box>
    </>}
  </Box>;
}

function SplitVideoPanel({ video, autoplay, onEnded }: { video: Extract<ContentBlock, { type: 'video' }>; autoplay?: boolean; onEnded: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPortrait, setIsPortrait] = useState(false);
  useDelayedMutedAutoplay(videoRef, video.mediaId);

  return <Box sx={{ minHeight: 0, position: 'relative', zIndex: 0, overflow: 'hidden', background: '#0E0A0C' }}>
    <Box
      component="video"
      ref={videoRef}
      data-qa="book-split-video"
      key={video.mediaId}
      src={apiUrl(`/media/${video.mediaId}/file`)}
      controls
      playsInline
      muted
      preload="auto"
      aria-label={video.alt || 'Video'}
      onLoadedMetadata={(event) => {
        const node = event.currentTarget;
        setIsPortrait(node.videoHeight > node.videoWidth);
      }}
      onEnded={() => {
        if (autoplay) onEnded();
      }}
      sx={{
        width: '100%',
        height: '100%',
        objectFit: isPortrait ? 'contain' : 'cover',
        background: '#0E0A0C'
      }}
    />
  </Box>;
}

function SplitVideosScene({ scene, autoplay, onPlaybackEnded }: { scene: PlaybackScene; autoplay?: boolean; onPlaybackEnded?: () => void }) {
  const videos = videoBlocks(scene.blocks).slice(0, 2);
  const texts = textBlocks(scene.blocks);
  const hasCaption = texts.length > 0;
  const endedRef = useRef([false, false]);
  const mediaKey = videos.map((video) => video.mediaId).join('|');

  useEffect(() => {
    endedRef.current = [false, false];
  }, [mediaKey]);

  const markEnded = (index: number) => {
    endedRef.current[index] = true;
    // Advance after the longer clip: the shorter one ends first, then we wait for the other.
    if (endedRef.current[0] && endedRef.current[1]) onPlaybackEnded?.();
  };

  if (videos.length < 2) {
    return <Box data-qa="book-split-videos-page" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', background: '#171315' }}>
      <Typography sx={{ color: 'rgba(255,248,244,.7)' }}>Video non disponibili.</Typography>
    </Box>;
  }

  return <Box data-qa="book-split-videos-page" sx={{ minHeight: '100%', position: 'relative', isolation: 'isolate', display: 'grid', gridTemplateRows: { xs: '1fr 1fr', md: '1fr' }, gridTemplateColumns: { md: '1fr 1fr' }, gap: { xs: 1, md: 2 }, p: { xs: 1, md: 2 }, pb: contentBottomPad, background: '#171315' }}>
    {videos.map((video, index) => (
      <SplitVideoPanel key={video.id} video={video} autoplay={autoplay} onEnded={() => markEnded(index)} />
    ))}
    {hasCaption && <>
      <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%', zIndex: 2, background: 'linear-gradient(180deg, rgba(14,10,12,0), rgba(14,10,12,.55) 70%, rgba(14,10,12,.72))', pointerEvents: 'none' }} />
      <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none', transform: 'translateZ(0)' }}>
        <Box data-qa="book-split-videos-caption" sx={{ width: 'min(100%, 760px)', color: playerText, textShadow: '0 3px 20px rgba(0,0,0,.55)' }}>
          <StoryCopy scene={scene} />
        </Box>
      </Box>
    </>}
  </Box>;
}

function StoryScene({ scene, onCollageLightboxChange, onNavigatePage, autoplay, onVideoEnded }: { scene: PlaybackScene; onCollageLightboxChange?: (open: boolean) => void; onNavigatePage?: (delta: number) => void; autoplay?: boolean; onVideoEnded?: () => void }) {
  const images = imageBlocks(scene.blocks);
  const texts = textBlocks(scene.blocks);
  const firstImage = images[0];
  const kenBurnsMs = scene.layout === 'cover' || scene.layout === 'fullscreen-image' ? scene.durationMs : undefined;

  if (scene.layout === 'text-letter') return <LetterScene scene={scene} />;

  if (scene.layout === 'fullscreen-video') return <VideoScene scene={scene} autoplay={autoplay} onPlaybackEnded={onVideoEnded} />;

  if (scene.layout === 'split-videos') return <SplitVideosScene scene={scene} autoplay={autoplay} onPlaybackEnded={onVideoEnded} />;

  if (scene.layout === 'photo-collage') return <CollageScene scene={scene} onLightboxChange={onCollageLightboxChange} onNavigatePage={onNavigatePage} />;

  if (scene.layout === 'split-images') return <Box data-qa="book-diptych-page" sx={{ minHeight: '100%', position: 'relative', isolation: 'isolate', display: 'grid', gridTemplateRows: { xs: '1fr 1fr', md: '1fr' }, gridTemplateColumns: { md: '1fr 1fr' }, gap: { xs: 1, md: 2 }, p: { xs: 1, md: 2 }, pb: contentBottomPad, background: '#171315' }}>
    {images.slice(0, 2).map((image) => <Box key={image.id} sx={{ minHeight: 0, position: 'relative', zIndex: 0, overflow: 'hidden', background: '#2B1F24' }}><SceneImage image={image} alt={image.alt} /></Box>)}
    {texts.length > 0 && <>
      <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%', zIndex: 2, background: 'linear-gradient(180deg, rgba(14,10,12,0), rgba(14,10,12,.55) 70%, rgba(14,10,12,.72))', pointerEvents: 'none' }} />
      <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none', transform: 'translateZ(0)' }}>
        <Box data-qa="book-diptych-caption" sx={{ width: 'min(100%, 760px)', color: playerText, textShadow: '0 3px 20px rgba(0,0,0,.55)' }}>
          <StoryCopy scene={scene} />
        </Box>
      </Box>
    </>}
  </Box>;

  if (scene.layout === 'image-caption') {
    const captionBody = texts.map((text) => [text.title?.trim(), text.body.trim()].filter(Boolean).join('\n')).filter(Boolean).join('\n\n')
      || firstImage?.alt.trim()
      || '';
    const hasCaption = Boolean(captionBody);
    return <Box data-qa="book-caption-page" sx={{ height: '100%', minHeight: '100%', position: 'relative', isolation: 'isolate', overflow: 'hidden', background: '#171315' }}>
      <Box data-qa="book-caption-image" sx={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', background: '#2B1F24' }}>
        <SceneImage image={firstImage} alt={firstImage?.alt ?? ''} fit="contain" />
      </Box>
      {hasCaption && <>
        <Box sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '42%', zIndex: 2, background: 'linear-gradient(180deg, rgba(14,10,12,0), rgba(14,10,12,.55) 70%, rgba(14,10,12,.72))', pointerEvents: 'none' }} />
        <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none', transform: 'translateZ(0)' }}>
          <Box data-qa="book-caption-text" sx={{ width: 'min(100%, 760px)', color: playerText, textShadow: '0 3px 20px rgba(0,0,0,.55)' }}>
            {texts.length > 0
              ? <StoryCopy scene={scene} />
              : <Typography sx={{ fontSize: { xs: '1rem', md: '1.28rem' }, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{captionBody}</Typography>}
          </Box>
        </Box>
      </>}
    </Box>;
  }

  const cover = scene.layout === 'cover';
  return <Box data-qa={cover ? 'book-cover-scene' : 'book-photo-page'} sx={{ minHeight: '100%', position: 'relative', isolation: 'isolate', display: 'grid', placeItems: 'center', overflow: 'hidden', background: '#171315' }}>
    <SceneImage image={firstImage} alt={firstImage?.alt ?? ''} kenBurnsMs={kenBurnsMs} />
    {texts.length > 0 && (
      <Box sx={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: cover ? 'center' : 'end', pt: { xs: 3, md: 7 }, px: { xs: 3, md: 7 }, pb: contentBottomPad, pointerEvents: 'none', transform: 'translateZ(0)' }}>
        <Box sx={{ width: 'min(100%, 760px)', textShadow: '0 3px 20px rgba(0,0,0,.5)' }}><StoryCopy scene={scene} /></Box>
      </Box>
    )}
  </Box>;
}

function chapterOpenerDurationMs(chapter: ChapterGroup): number {
  const readingMs = Math.ceil((chapter.subtitle?.trim().length ?? 0) * 55);
  return Math.min(20000, Math.max(3400, readingMs || 3400));
}

function sectionOpenerDurationMs(section: { subtitle: string }): number {
  const readingMs = Math.ceil((section.subtitle?.trim().length ?? 0) * 55);
  return Math.min(16000, Math.max(2800, readingMs || 2800));
}

function chapterDisplayNumber(groups: ChapterGroup[], chapterId: string): number | null {
  let number = 0;
  for (const chapter of groups) {
    if (chapter.scenes.length === 0) {
      if (chapter.id === chapterId) return null;
      continue;
    }
    number += 1;
    if (chapter.id === chapterId) return number;
  }
  return null;
}

function SectionOpener({ section, onContinue }: { section: { id: string; title: string; subtitle: string }; onContinue: () => void }) {
  const reducedMotion = useReducedMotion();
  return <Box data-qa="book-section-opener" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', pt: { xs: 2, md: 5 }, px: { xs: 2, md: 5 }, pb: contentBottomPad, background: 'radial-gradient(circle at 50% 18%, #463038, #171315 68%)' }}>
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: .9, ease: [0.22, 1, 0.36, 1] }}
      style={{ width: 'min(100%, 800px)' }}
    >
      <Stack alignItems="center" spacing={3} textAlign="center" sx={{ px: { xs: 2, md: 5 } }}>
        <Typography sx={{ color: '#E1B4A2', letterSpacing: '.28em', fontSize: '.72rem', fontWeight: 700 }}>SEZIONE</Typography>
        <Typography component="h1" sx={{ color: playerText, fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '4.6rem', md: '7.6rem' }, lineHeight: .78, fontWeight: 600, pb: 1 }}>{section.title}</Typography>
        {section.subtitle && <Typography sx={{ maxWidth: 560, color: 'rgba(255,248,244,.78)', fontSize: { xs: '1rem', md: '1.25rem' }, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{section.subtitle}</Typography>}
        <Button data-qa="book-section-continue" onClick={onContinue} variant="outlined" sx={{ mt: { xs: 8, md: 10 }, color: playerText, borderColor: 'rgba(255,248,244,.55)', px: 3, '&:hover': { borderColor: playerText, background: 'rgba(255,248,244,.1)' } }}>Continua</Button>
      </Stack>
    </motion.div>
  </Box>;
}

function ChapterOpener({ chapter, chapterNumber, onContinue }: { chapter: ChapterGroup; chapterNumber: number | null; onContinue: () => void }) {
  const hasScenes = chapter.scenes.length > 0;
  return <Box data-qa="book-chapter-opener" sx={{ minHeight: '100%', display: 'grid', placeItems: 'center', pt: { xs: 2, md: 5 }, px: { xs: 2, md: 5 }, pb: contentBottomPad, background: 'radial-gradient(circle at 50% 16%, #51343E, #171315 65%)' }}>
    <Stack alignItems="center" spacing={3} textAlign="center" sx={{ width: 'min(100%, 800px)', px: { xs: 2, md: 5 } }}>
      {chapterNumber != null && <Typography sx={{ color: '#E1B4A2', letterSpacing: '.2em', fontSize: '.78rem', fontWeight: 700 }}>CAPITOLO {String(chapterNumber).padStart(2, '0')}</Typography>}
      <Typography component="h1" sx={{ color: playerText, fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '4.25rem', md: '7rem' }, lineHeight: .8, fontWeight: 600, pb: 2 }}>{chapter.title}</Typography>
      {chapter.subtitle && <Typography sx={{ maxWidth: 560, color: 'rgba(255,248,244,.78)', fontSize: { xs: '1rem', md: '1.25rem' }, lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{chapter.subtitle}</Typography>}
      <Button data-qa="book-chapter-continue" onClick={onContinue} variant="outlined" sx={{ mt: { xs: 8, md: 10 }, color: playerText, borderColor: 'rgba(255,248,244,.55)', px: 3, '&:hover': { borderColor: playerText, background: 'rgba(255,248,244,.1)' } }}>{hasScenes ? 'Apri il capitolo' : 'Continua'}</Button>
    </Stack>
  </Box>;
}

function CoverPage({ playback, onStart }: { playback: PlaybackStory; onStart: () => void }) {
  const reducedMotion = useReducedMotion();
  const coverImage = playback.story.coverImage ?? undefined;
  const coverKenBurnsMs = playback.story.defaultSceneDurationMs;
  const [ctaReady, setCtaReady] = useState(() => reducedMotion === true);

  useEffect(() => {
    if (reducedMotion) {
      setCtaReady(true);
      return;
    }
    setCtaReady(false);
    const timer = window.setTimeout(() => setCtaReady(true), 800);
    return () => window.clearTimeout(timer);
  }, [reducedMotion]);

  return <Box data-qa="book-cover" sx={{ position: 'fixed', inset: 0, minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 3, overflow: 'hidden', color: playerText, background: 'radial-gradient(circle at 50% 12%, #563743, #171315 65%)' }}>
    {coverImage && <SceneImage image={coverImage} alt={coverImage.alt || playback.story.title} kenBurnsMs={coverKenBurnsMs} />}
    <Box sx={{ position: 'absolute', inset: 0, zIndex: 1, background: coverImage ? 'linear-gradient(180deg, rgba(14,10,12,.38), rgba(14,10,12,.72))' : undefined, pointerEvents: 'none' }} />
    <Box sx={{ position: 'absolute', inset: 18, border: '1px solid rgba(255,248,244,.17)', pointerEvents: 'none', zIndex: 1 }} />
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
      style={{ position: 'relative', zIndex: 2, width: 'min(100%, 760px)' }}
    >
      <Stack alignItems="center" spacing={3} textAlign="center">
        <Typography sx={{ color: '#E1B4A2', letterSpacing: '.25em', fontSize: '.75rem', fontWeight: 700 }}>PER TE</Typography>
        <Typography component="h1" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '5.4rem', md: '9.5rem' }, lineHeight: .76, fontWeight: 600, textShadow: coverImage ? '0 4px 28px rgba(0,0,0,.45)' : undefined }}>{playback.story.title}</Typography>
        {playback.story.subtitle && <Typography sx={{ maxWidth: 510, color: 'rgba(255,248,244,.78)', fontSize: { xs: '1.05rem', md: '1.3rem' }, lineHeight: 1.6 }}>{playback.story.subtitle}</Typography>}
        <Box sx={{ minHeight: 56, display: 'grid', placeItems: 'center' }}>
          <AnimatePresence>
            {ctaReady && <motion.div
              key="cover-cta"
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: .55, ease: 'easeOut' }}
            >
              <Button data-qa="book-open-gift" onClick={onStart} variant="contained" sx={{ px: 4, py: 1.25, color: bookPaper, background: bookRose, '&:hover': { background: '#8F5665' } }}>Apri il tuo regalo</Button>
            </motion.div>}
          </AnimatePresence>
        </Box>
      </Stack>
    </motion.div>
  </Box>;
}

function ClosingPage({ playback, onReread, onOpenIndex }: { playback: PlaybackStory; onReread: () => void; onOpenIndex: () => void }) {
  const reducedMotion = useReducedMotion();
  const dedication = (playback.story.dedication ?? '').trim() || (playback.story.subtitle ?? '').trim() || 'Questa storia resta qui, per te.';

  return <Box
    data-qa="book-closing"
    sx={{
      minHeight: '100%',
      height: '100%',
      boxSizing: 'border-box',
      display: 'grid',
      alignContent: 'center',
      justifyItems: 'center',
      pt: { xs: 3, md: 5 },
      px: { xs: 3, md: 5 },
      pb: contentBottomPad,
      overflowX: 'hidden',
      overflowY: 'auto',
      background: 'radial-gradient(circle at 50% 16%, #51343E, #171315 65%)'
    }}
  >
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: .85, ease: [0.22, 1, 0.36, 1] }}
      style={{ width: 'min(100%, 720px)' }}
    >
      <Stack alignItems="center" spacing={3} textAlign="center" sx={{ px: { xs: 1, md: 3 }, py: { xs: 1, md: 0 } }}>
        <Typography sx={{ color: '#E1B4A2', letterSpacing: '.22em', fontSize: '.75rem', fontWeight: 700 }}>FINE</Typography>
        <Typography component="h1" sx={{ color: playerText, fontFamily: 'Cormorant Garamond, serif', fontSize: { xs: '3.2rem', md: '5.4rem' }, lineHeight: .82, fontWeight: 600 }}>Per te</Typography>
        <Typography data-qa="book-closing-dedication" sx={{ maxWidth: 520, color: 'rgba(255,248,244,.82)', fontSize: { xs: '1.05rem', md: '1.28rem' }, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{dedication}</Typography>
        <Box sx={{ width: 48, height: 1, background: 'rgba(225,180,162,.55)' }} />
        <Typography data-qa="book-closing-date" sx={{ color: 'rgba(255,248,244,.55)', letterSpacing: '.08em', fontSize: '.86rem' }}>22 luglio</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ pt: 1 }}>
          <Button data-qa="book-reread" onClick={onReread} variant="contained" sx={{ px: 3.5, py: 1.15, color: bookPaper, background: bookRose, '&:hover': { background: '#8F5665' } }}>Rileggi da capo</Button>
          <Button data-qa="book-closing-index" onClick={onOpenIndex} variant="outlined" sx={{ px: 3.5, py: 1.15, color: playerText, borderColor: 'rgba(255,248,244,.55)', '&:hover': { borderColor: playerText, background: 'rgba(255,248,244,.1)' } }}>Indice</Button>
        </Stack>
      </Stack>
    </motion.div>
  </Box>;
}

function EmptyPlayer() {
  return <Box data-qa="story-player-empty" sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: playerText, background: '#171315' }}><Typography>Nessun ricordo pubblicato.</Typography></Box>;
}

function BookPlayer({ playback, present, initialSceneId, initialChapterId }: { playback: PlaybackStory; present: boolean; initialSceneId?: string; initialChapterId?: string }) {
  const groups = useMemo<ChapterGroup[]>(() => {
    const entries = playback.scenes.map((scene, sceneIndex) => ({ scene, sceneIndex }));
    const known = playback.chapters.map((chapter) => ({ ...chapter, scenes: entries.filter((entry) => entry.scene.chapterId === chapter.id) }));
    const orphans = entries.filter((entry) => !playback.chapters.some((chapter) => chapter.id === entry.scene.chapterId));
    return orphans.length ? [...known, { id: 'other-memories', title: 'Ricordi', subtitle: '', sectionId: null, order: known.length, scenes: orphans }] : known;
  }, [playback.chapters, playback.scenes]);
  const indexEntries = useMemo(() => buildIndexEntries(groups, playback.sections ?? []), [groups, playback.sections]);
  const pages = useMemo<BookPage[]>(() => {
    const sectionById = new Map((playback.sections ?? []).map((section) => [section.id, section]));
    const content: BookPage[] = [];
    let lastSectionId: string | null = null;
    groups.forEach((chapter, chapterIndex) => {
      const sectionId = chapter.sectionId ?? null;
      if (sectionId && sectionById.has(sectionId) && sectionId !== lastSectionId) {
        const section = sectionById.get(sectionId)!;
        content.push({
          kind: 'section',
          section: { id: section.id, title: section.title, subtitle: section.subtitle },
          chapterIndex
        });
        lastSectionId = sectionId;
      } else if (!sectionId) {
        lastSectionId = null;
      }
      content.push({ kind: 'chapter', chapter, chapterIndex });
      for (const { scene, sceneIndex } of chapter.scenes) {
        content.push({ kind: 'scene', chapter, chapterIndex, scene, sceneIndex });
      }
    });
    return content.length ? [...content, { kind: 'closing' as const }] : content;
  }, [groups, playback.sections]);
  const startAt = useMemo(() => {
    if (initialSceneId) {
      const scenePage = pages.findIndex((page) => page.kind === 'scene' && page.scene.id === initialSceneId);
      if (scenePage >= 0) return { started: true, pageIndex: scenePage };
    }
    if (initialChapterId) {
      const chapterPage = pages.findIndex((page) => page.kind === 'chapter' && page.chapter.id === initialChapterId);
      if (chapterPage >= 0) return { started: true, pageIndex: chapterPage };
    }
    return { started: false, pageIndex: 0 };
  }, [initialChapterId, initialSceneId, pages]);
  const [started, setStarted] = useState(startAt.started);
  const [pageIndex, setPageIndex] = useState(startAt.pageIndex);
  const [indexOpen, setIndexOpen] = useState(false);
  const [autoplay, setAutoplay] = useState(false);
  const [collageLightboxOpen, setCollageLightboxOpen] = useState(false);
  const touchStartX = useRef<number | undefined>(undefined);
  const reducedMotion = useReducedMotion();
  const fineHover = useFineHover();
  const current = pages[pageIndex];
  const onCollagePage = current?.kind === 'scene' && current.scene.layout === 'photo-collage';
  // TV/remote: collage owns arrows/Enter. Desktop mouse keeps page arrows.
  const collageOwnsNav = collageLightboxOpen || (onCollagePage && !fineHover);

  const change = useCallback((delta: number) => setPageIndex((value) => Math.max(0, Math.min(pages.length - 1, value + delta))), [pages.length]);
  const onCollageLightboxChange = useCallback((open: boolean) => setCollageLightboxOpen(open), []);

  const goToChapter = useCallback((chapterId: string) => {
    const target = pages.findIndex((page) => page.kind === 'chapter' && page.chapter.id === chapterId);
    if (target >= 0) setPageIndex(target);
    setIndexOpen(false);
  }, [pages]);

  const goToSection = useCallback((sectionId: string) => {
    const target = pages.findIndex((page) => page.kind === 'section' && page.section.id === sectionId);
    if (target >= 0) setPageIndex(target);
    setIndexOpen(false);
  }, [pages]);

  const reread = useCallback(() => {
    setAutoplay(false);
    setIndexOpen(false);
    setPageIndex(0);
    setStarted(false);
  }, []);

  useEffect(() => { setPageIndex((value) => Math.min(value, Math.max(0, pages.length - 1))); }, [pages.length]);
  useEffect(() => { setCollageLightboxOpen(false); }, [pageIndex]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!started) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setStarted(true); } return; }
      if (collageOwnsNav) {
        if (event.key === 'Escape' && !collageLightboxOpen) setIndexOpen(false);
        return;
      }
      if (event.key === 'ArrowRight' || event.key === 'Enter') change(1);
      if (event.key === 'ArrowLeft') change(-1);
      if (event.key === 'Escape') setIndexOpen(false);
      if (event.key === ' ' && present) { event.preventDefault(); setAutoplay((value) => !value); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [change, collageLightboxOpen, collageOwnsNav, present, started]);
  useEffect(() => {
    if (!autoplay || !present || !started || !current || pageIndex === pages.length - 1 || current.kind === 'closing' || collageLightboxOpen) return;
    if (current.kind === 'scene' && (current.scene.layout === 'fullscreen-video' || current.scene.layout === 'split-videos')) return;
    const duration = current.kind === 'scene'
      ? current.scene.durationMs
      : current.kind === 'section'
        ? sectionOpenerDurationMs(current.section)
        : chapterOpenerDurationMs(current.chapter);
    const timer = window.setTimeout(() => change(1), duration);
    return () => window.clearTimeout(timer);
  }, [autoplay, change, collageLightboxOpen, current, pageIndex, pages.length, present, started]);
  useEffect(() => {
    const playerVariant = window.matchMedia(mobileImageQuery).matches ? 'medium' : 'large';
    const urls = new Set<string>();
    const addSceneImages = (scene: PlaybackScene, limit?: number, variant: ImageVariant = playerVariant) => {
      const blocks = imageBlocks(scene.blocks);
      const selected = limit === undefined ? blocks : blocks.slice(0, limit);
      for (const block of selected) urls.add(apiUrl(`/media/${block.mediaId}/${variant}`));
    };

    if (started && current?.kind === 'scene' && current.scene.layout === 'photo-collage') {
      const slots = collageSlotCount(resolveCollageFormat(current.scene.collageFormat));
      addSceneImages(current.scene, slots, collageGridVariant(slots, playerVariant));
    }

    const startFrom = started ? pageIndex + 1 : 0;
    for (const page of pages.slice(startFrom)) {
      if (page.kind !== 'scene') continue;
      if (page.scene.layout === 'photo-collage') {
        const slots = collageSlotCount(resolveCollageFormat(page.scene.collageFormat));
        addSceneImages(page.scene, slots, collageGridVariant(slots, playerVariant));
      } else addSceneImages(page.scene, 2);
      break;
    }

    for (const url of urls) {
      const preload = new Image();
      preload.src = url;
    }
  }, [current, pageIndex, pages, started]);

  if (!pages.length) return <EmptyPlayer />;
  if (!started) return <CoverPage playback={playback} onStart={() => setStarted(true)} />;
  if (!current) return <EmptyPlayer />;

  const isClosing = current.kind === 'closing';
  const isSection = current.kind === 'section';
  const currentChapterIndex = isClosing ? Math.max(0, groups.length - 1) : current.chapterIndex;
  const scenePosition = current.kind === 'scene' ? current.chapter.scenes.findIndex(({ scene }) => scene.id === current.scene.id) + 1 : 0;
  const canGoPrev = pageIndex > 0;
  const canGoNext = pageIndex < pages.length - 1;
  const hideTapZones = current.kind === 'scene' && current.scene.layout === 'photo-collage';
  const headerCaption = isClosing
    ? 'Fine'
    : isSection
      ? current.section.title
      : `Capitolo ${currentChapterIndex + 1} di ${groups.length}${scenePosition ? ` · ricordo ${scenePosition}` : ''}`;
  const pageMotionKey = current.kind === 'scene'
    ? current.scene.id
    : current.kind === 'chapter'
      ? current.chapter.id
      : current.kind === 'section'
        ? `section-${current.section.id}`
        : 'closing';
  const tapZoneSx = {
    position: 'absolute' as const,
    top: 'calc(84px + env(safe-area-inset-top, 0px))',
    bottom: 'calc(108px + env(safe-area-inset-bottom, 0px))',
    zIndex: 3,
    width: { xs: '26%', md: '18%' },
    WebkitTapHighlightColor: 'transparent',
    touchAction: 'manipulation' as const
  };

  return <Box data-qa="story-player" onTouchStart={(event) => {
    if (collageLightboxOpen) { touchStartX.current = undefined; return; }
    touchStartX.current = event.touches[0]?.clientX;
  }} onTouchEnd={(event) => {
    if (collageLightboxOpen) { touchStartX.current = undefined; return; }
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    if (startX !== undefined && endX !== undefined && Math.abs(endX - startX) > 52) change(endX < startX ? 1 : -1);
    touchStartX.current = undefined;
  }} sx={{ position: 'fixed', inset: 0, height: '100dvh', minHeight: '100dvh', color: playerText, background: '#171315', overflow: 'hidden', touchAction: 'pan-y', '& .MuiIconButton-root': { color: playerText } }}>
    <Box data-qa="book-header" sx={{ position: 'fixed', zIndex: 4, top: 0, left: 0, right: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', pt: { xs: 'calc(12px + env(safe-area-inset-top, 0px))', md: 'calc(20px + env(safe-area-inset-top, 0px))' }, px: { xs: 1.5, md: 2.5 }, pb: { xs: 1.5, md: 2.5 }, pointerEvents: 'none' }}>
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
        <Typography variant="caption" sx={{ color: 'rgba(255,248,244,.78)' }}>{headerCaption}</Typography>
      </Stack>
    </Box>

    <AnimatePresence mode="wait"><motion.div key={pageMotionKey} initial={reducedMotion ? false : { opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={reducedMotion ? undefined : { opacity: 0, x: -20 }} transition={{ duration: .42, ease: 'easeOut' }} style={{ width: '100%', height: '100%', minHeight: '100dvh' }}>
      {current.kind === 'closing'
        ? <ClosingPage playback={playback} onReread={reread} onOpenIndex={() => setIndexOpen(true)} />
        : current.kind === 'section'
          ? <SectionOpener section={current.section} onContinue={() => change(1)} />
          : current.kind === 'chapter'
            ? <ChapterOpener chapter={current.chapter} chapterNumber={chapterDisplayNumber(groups, current.chapter.id)} onContinue={() => change(1)} />
            : <StoryScene scene={current.scene} onCollageLightboxChange={onCollageLightboxChange} onNavigatePage={change} autoplay={autoplay && present} onVideoEnded={() => change(1)} />}
    </motion.div></AnimatePresence>

    {!hideTapZones && <>
      <Box
        data-qa="player-tap-prev"
        aria-hidden
        onClick={() => { if (canGoPrev) change(-1); }}
        sx={{ ...tapZoneSx, left: 0, cursor: canGoPrev ? 'pointer' : 'default', display: { xs: 'block', md: 'none' } }}
      />
      <Box
        data-qa="player-tap-next"
        aria-hidden
        onClick={() => { if (canGoNext) change(1); }}
        sx={{ ...tapZoneSx, right: 0, cursor: canGoNext ? 'pointer' : 'default', display: { xs: 'block', md: 'none' } }}
      />
    </>}

    <Box data-qa="player-controls" sx={{ position: 'fixed', zIndex: 4, left: 0, right: 0, bottom: 0, pt: { xs: 2, md: 2.5 }, px: { xs: 1.5, md: 2.5 }, pb: { xs: 'calc(14px + env(safe-area-inset-bottom, 0px))', md: 'calc(20px + env(safe-area-inset-bottom, 0px))' }, background: 'linear-gradient(transparent, rgba(0,0,0,.78))', opacity: present ? .22 : 1, transition: 'opacity .2s', '&:hover, &:focus-within': { opacity: 1 } }}>
      <Stack direction="row" spacing={.7} sx={{ mb: 1.3 }}>{groups.map((chapter, chapterIndex) => <Box key={chapter.id} data-qa="book-progress-chapter" sx={{ height: 3, flex: 1, borderRadius: 999, background: isClosing || chapterIndex <= currentChapterIndex ? '#E1B4A2' : 'rgba(255,248,244,.28)' }} />)}</Stack>
      <LinearProgress data-qa="book-progress-pages" variant="determinate" value={((pageIndex + 1) / pages.length) * 100} sx={{ mb: 1.2, height: 2, backgroundColor: 'rgba(255,248,244,.16)', '& .MuiLinearProgress-bar': { backgroundColor: playerText } }} />
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography variant="caption">{pageIndex + 1} / {pages.length}</Typography><Stack direction="row" spacing={.5}>
        <IconButton aria-label="Indietro" data-qa="player-previous" onClick={() => change(-1)} disabled={!canGoPrev}><ArrowBackRoundedIcon /></IconButton>
        {present && <IconButton aria-label="Riproduzione automatica" data-qa="player-autoplay" onClick={() => setAutoplay((value) => !value)}>{autoplay ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}</IconButton>}
        <IconButton aria-label="Fullscreen" data-qa="player-fullscreen" onClick={() => document.documentElement.requestFullscreen?.()}><FullscreenRoundedIcon /></IconButton>
        <IconButton aria-label="Avanti" data-qa="player-next" onClick={() => change(1)} disabled={!canGoNext}><ArrowForwardRoundedIcon /></IconButton>
      </Stack></Stack>
    </Box>

    <Drawer anchor="left" open={indexOpen} onClose={() => setIndexOpen(false)} slotProps={{ paper: { sx: { width: 'min(100%, 390px)', color: bookInk, background: bookPaper, p: 1.5 } } }}>
      <Box data-qa="book-index">
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 1.5, pt: 1 }}><Typography component="h2" sx={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '2.7rem', fontWeight: 600 }}>Indice</Typography><IconButton data-qa="book-index-close" aria-label="Chiudi l’indice" onClick={() => setIndexOpen(false)}><CloseRoundedIcon /></IconButton></Stack>
      <Typography sx={{ px: 1.5, pb: 2, color: '#6E5A62' }}>Tutti i capitoli del tuo regalo.</Typography>
      <List data-qa="book-index-list" sx={{ pt: 0 }}>{indexEntries.map((entry) => {
        if (entry.kind === 'chapter') {
          const chapterNumber = chapterDisplayNumber(groups, entry.chapter.id);
          return <ListItemButton key={entry.chapter.id} data-qa="book-index-chapter" selected={!isClosing && entry.chapterIndex === currentChapterIndex} onClick={() => goToChapter(entry.chapter.id)} sx={indexRowSx}><IndexChapterNumber value={chapterNumber} /><ListItemText primary={entry.chapter.title} slotProps={{ primary: { fontWeight: 700, fontSize: '1rem' } }} /></ListItemButton>;
        }
        const onSectionPage = !isClosing && current.kind === 'section' && current.section.id === entry.section.id;
        const onSectionChapter = !isClosing && entry.chapters.some((item) => item.chapterIndex === currentChapterIndex);
        return <Box key={`section-${entry.section.id}`} sx={{ mt: 1.25, mb: .5 }}>
          <ListItemButton
            data-qa="book-index-section"
            selected={onSectionPage || onSectionChapter}
            onClick={() => goToSection(entry.section.id)}
            sx={{
              ...indexRowSx,
              mb: entry.chapters.length ? .15 : .35,
              py: .9,
              minHeight: 40
            }}
          >
            <Typography sx={{ color: bookRose, fontWeight: 700, fontSize: '.78rem', letterSpacing: '.16em', textTransform: 'uppercase' }}>{entry.section.title}</Typography>
          </ListItemButton>
          {entry.chapters.length > 0 && (
            <Box sx={{ ml: 1.25, pl: 1.25, borderLeft: '2px solid rgba(169,107,120,.28)' }}>
              {entry.chapters.map((item) => {
                const chapterNumber = chapterDisplayNumber(groups, item.chapter.id);
                return <ListItemButton key={item.chapter.id} data-qa="book-index-chapter" selected={!isClosing && item.chapterIndex === currentChapterIndex} onClick={() => goToChapter(item.chapter.id)} sx={{ ...indexRowSx, mb: .2, py: 1.05, minHeight: 44 }}><IndexChapterNumber value={chapterNumber} /><ListItemText primary={item.chapter.title} slotProps={{ primary: { fontWeight: 700, fontSize: '1rem' } }} /></ListItemButton>;
              })}
            </Box>
          )}
        </Box>;
      })}</List>
      </Box>
    </Drawer>
  </Box>;
}

export function StoryPlayer({ playback, present, initialSceneId, initialChapterId }: { playback: PlaybackStory; present: boolean; initialSceneId?: string; initialChapterId?: string }) {
  return <BookPlayer playback={playback} present={present} initialSceneId={initialSceneId} initialChapterId={initialChapterId} />;
}
