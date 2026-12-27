import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AudioTrackMeta,
  ConcreteTransition,
  FitMode,
  FocusAnchorPreset,
  FocusPoint,
  KenBurnsMotion,
  SlideItem,
  StudioSettings,
} from '../types/studio';
import { ASPECT_DIMENSIONS } from '../types/studio';
import type { StudioAudioEngine } from '../lib/audioEngine';
import {
  easeInOutCubic,
  easeOutQuart,
  generateKenBurnsMotion,
  pickNextTransition,
} from '../lib/slideshowHelpers';
import { analyzeImageFocus, createDefaultFocus } from '../lib/smartFocus';

export interface SlideshowStageHandle {
  getCanvas: () => HTMLCanvasElement | null;
  resetPlaybackClock: () => void;
}

interface SlideshowStageProps {
  slides: SlideItem[];
  currentIndex: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  isRecording: boolean;
  audioEngine: StudioAudioEngine;
  audioMeta: AudioTrackMeta | null;
  settings: StudioSettings;
  onIndexChange: (nextIndex: number, loopedAround: boolean) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onShuffle: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onBeatProgress?: (timeSec: number, energy: number, beatFlash: number) => void;
  onFocusDetected?: (slideId: string, focus: FocusPoint) => void;
  onDropFiles: (files: FileList) => void;
}

interface SlideVisualState {
  slideId: string;
  src: string;
  motion: KenBurnsMotion;
  startedAt: number; // perf seconds
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Checks whether a cover-crop at the given scale would clip the detected
 * face/subject safe bounding box (which already includes headroom & side margin).
 */
function wouldClipFaces(
  imgW: number,
  imgH: number,
  canvasW: number,
  canvasH: number,
  focus: FocusPoint,
  scale: number
): boolean {
  const imgAspect = imgW / imgH;
  const canvasAspect = canvasW / canvasH;
  let drawW = canvasW;
  let drawH = canvasH;
  if (imgAspect > canvasAspect) {
    drawH = canvasH * scale;
    drawW = drawH * imgAspect;
  } else {
    drawW = canvasW * scale;
    drawH = drawW / imgAspect;
  }

  const faceBoxW = (focus.maxX - focus.minX) * drawW;
  const faceBoxH = (focus.maxY - focus.minY) * drawH;
  // Require the entire safe face union box to fit comfortably inside 94% of canvas
  return faceBoxW > canvasW * 0.94 || faceBoxH > canvasH * 0.94;
}

/**
 * Draws an ambient full-frame blurred cinema matte behind the uncropped photo
 * so zero faces or edges are ever clipped when orientations differ.
 */
function drawAmbientFullFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  scale: number,
  panX: number,
  panY: number
): void {
  const iw = img.naturalWidth || 1600;
  const ih = img.naturalHeight || 900;
  const imgAspect = iw / ih;
  const canvasAspect = canvasW / canvasH;

  // 1. Soft, desaturated, color-matched ambient background
  ctx.save();
  let bgW = canvasW;
  let bgH = canvasH;
  if (imgAspect > canvasAspect) {
    bgH = canvasH * 1.18;
    bgW = bgH * imgAspect;
  } else {
    bgW = canvasW * 1.18;
    bgH = bgW / imgAspect;
  }
  ctx.filter = 'blur(42px) brightness(0.42) saturate(1.12)';
  ctx.drawImage(img, (canvasW - bgW) / 2, (canvasH - bgH) / 2, bgW, bgH);
  ctx.restore();

  // Subtle dark tint overlay so the foreground print pops like a cinema frame
  ctx.save();
  ctx.fillStyle = 'rgba(9, 9, 11, 0.22)';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.restore();

  // 2. Full 100% uncropped photograph centered safely with gentle breathing motion
  // Keep scale strictly inside [0.89, 0.955] so edges/heads never touch viewport borders
  const safeScale = clamp(0.9 + (scale - 1) * 0.35, 0.89, 0.955);
  let fgW = canvasW;
  let fgH = canvasH;
  if (imgAspect > canvasAspect) {
    fgW = canvasW * safeScale;
    fgH = fgW / imgAspect;
  } else {
    fgH = canvasH * safeScale;
    fgW = fgH * imgAspect;
  }

  // Ultra-subtle floating drift strictly inside empty matte padding
  const maxDriftX = Math.max(0, (canvasW - fgW) * 0.14);
  const maxDriftY = Math.max(0, (canvasH - fgH) * 0.14);
  const dx = (canvasW - fgW) / 2 + panX * maxDriftX;
  const dy = (canvasH - fgH) / 2 + panY * maxDriftY;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 10;
  ctx.drawImage(img, dx, dy, fgW, fgH);
  ctx.restore();

  // Hairline photographic frame edge for a crisp editorial finish
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(dx + 0.5, dy + 0.5, fgW - 1, fgH - 1);
  ctx.restore();
}

function drawImageProfessional(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  fitMode: FitMode,
  focusAnchor: FocusAnchorPreset,
  rawFocus: FocusPoint | undefined,
  scale: number,
  panX: number,
  panY: number
): boolean {
  const iw = img.naturalWidth || 1600;
  const ih = img.naturalHeight || 900;
  const imgAspect = iw / ih;
  const canvasAspect = canvasW / canvasH;
  const cropRatio = Math.max(imgAspect / canvasAspect, canvasAspect / imgAspect);
  const isPortrait = ih > iw * 1.05;
  const focus = rawFocus ?? createDefaultFocus(isPortrait);

  // Determine whether to use uncropped ambient matte frame
  const hasRealFaces = focus.faceCount > 0 && focus.confidence >= 0.6;
  const smartWantsFullFrame =
    fitMode === 'smart' &&
    (cropRatio > 1.32 ||
      (hasRealFaces && cropRatio > 1.16) ||
      (hasRealFaces && wouldClipFaces(iw, ih, canvasW, canvasH, focus, scale)));

  if (fitMode === 'blur' || smartWantsFullFrame) {
    drawAmbientFullFrame(ctx, img, canvasW, canvasH, scale, panX, panY);
    return true; // rendered in uncropped full-frame mode
  }

  // Compute safe cover scale — gentle cap when faces are present so zoom stays composed
  const effectiveScale = hasRealFaces ? Math.min(scale, 1.095) : scale;
  let drawW = canvasW;
  let drawH = canvasH;
  if (imgAspect > canvasAspect) {
    drawH = canvasH * effectiveScale;
    drawW = drawH * imgAspect;
  } else {
    drawW = canvasW * effectiveScale;
    drawH = drawW / imgAspect;
  }

  // Resolve anchor point (0..1 in image coordinates)
  let anchorX = focus.cx;
  let anchorY = focus.cy;
  if (focusAnchor === 'top') {
    anchorX = focus.cx;
    anchorY = Math.min(focus.cy, isPortrait ? 0.2 : 0.24);
  } else if (focusAnchor === 'center') {
    anchorX = 0.5;
    anchorY = 0.5;
  } else if (isPortrait) {
    // Auto portrait headroom safeguard
    anchorY = Math.min(anchorY, 0.3);
  }

  // Place image so anchor point aligns naturally toward optical center (slightly upper-third for Y)
  const targetScreenX = canvasW * 0.5;
  const targetScreenY =
    focusAnchor === 'center' ? canvasH * 0.5 : canvasH * (hasRealFaces ? 0.42 : 0.45);

  const overflowX = Math.max(0, drawW - canvasW);
  const overflowY = Math.max(0, drawH - canvasH);

  // Reduced Ken Burns drift when protecting faces so heads never wander near borders
  const driftFactor = hasRealFaces ? 0.14 : 0.32;
  let dx = targetScreenX - anchorX * drawW + panX * (overflowX * driftFactor);
  let dy = targetScreenY - anchorY * drawH + panY * (overflowY * driftFactor);

  // Strictly clamp face union box inside visible canvas bounds whenever mathematically possible
  const safeMinX = Math.min(canvasW - drawW, 0);
  const safeMaxX = 0;
  const safeMinY = Math.min(canvasH - drawH, 0);
  const safeMaxY = 0;

  // Compute preferred bounds keeping the entire face bounding box visible inside viewport
  if (focusAnchor !== 'center') {
    const faceLeftOffset = focus.minX * drawW;
    const faceRightOffset = focus.maxX * drawW;
    const faceTopOffset = focus.minY * drawH;
    const faceBottomOffset = focus.maxY * drawH;

    // Require: dx + faceLeft >= 0  =>  dx >= -faceLeft
    //          dx + faceRight <= W =>  dx <= W - faceRight
    const xLower = -faceLeftOffset;
    const xUpper = canvasW - faceRightOffset;
    if (xLower <= xUpper) {
      dx = clamp(dx, Math.max(safeMinX, xLower), Math.min(safeMaxX, xUpper));
    }

    const yLower = -faceTopOffset;
    const yUpper = canvasH - faceBottomOffset;
    if (yLower <= yUpper) {
      dy = clamp(dy, Math.max(safeMinY, yLower), Math.min(safeMaxY, yUpper));
    }
  }

  // Final hard viewport coverage clamp so zero black gaps appear around edges
  dx = clamp(dx, safeMinX, safeMaxX);
  dy = clamp(dy, safeMinY, safeMaxY);

  ctx.drawImage(img, dx, dy, drawW, drawH);
  return false;
}

function drawFallbackFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  label: string
): void {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#18181b');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(244, 244, 245, 0.45)';
  ctx.font = '500 20px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label || 'Naglo-load ng larawan…', w / 2, h / 2);
}

export const SlideshowStage = React.forwardRef<SlideshowStageHandle, SlideshowStageProps>(
  function SlideshowStage(
    {
      slides,
      currentIndex,
      isPlaying,
      isMuted,
      volume,
      isRecording,
      audioEngine,
      audioMeta,
      settings,
      onIndexChange,
      onTogglePlay,
      onPrev,
      onNext,
      onShuffle,
      onToggleMute,
      onVolumeChange,
      onBeatProgress,
      onFocusDetected,
      onDropFiles,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
    const focusCacheRef = useRef<Map<string, FocusPoint>>(new Map());
    const analyzingRef = useRef<Set<string>>(new Set());

    const activeStateRef = useRef<SlideVisualState | null>(null);
    const prevStateRef = useRef<SlideVisualState | null>(null);
    const transitionStartRef = useRef<number>(0);
    const activeTransitionRef = useRef<ConcreteTransition>('crossfade');
    const lastSwitchAtRef = useRef<number>(0);
    const lastBeatIdxRef = useRef<number>(-1);
    const beatCountRef = useRef<number>(0);
    const smoothedBassRef = useRef<number>(0);
    const beatFlashRef = useRef<number>(0);
    const lastReportedTimeRef = useRef<number>(0);
    const lastSlideTimeRef = useRef<number>(0);

    const propsRef = useRef({
      slides,
      currentIndex,
      isPlaying,
      audioMeta,
      settings,
      onIndexChange,
      onBeatProgress,
      onFocusDetected,
    });
    propsRef.current = {
      slides,
      currentIndex,
      isPlaying,
      audioMeta,
      settings,
      onIndexChange,
      onBeatProgress,
      onFocusDetected,
    };

    const [isFullscreen, setIsFullscreen] = useState(false);
    const [controlsVisible, setControlsVisible] = useState(true);
    const [isDraggingStage, setIsDraggingStage] = useState(false);
    const hideTimerRef = useRef<number | null>(null);

    const dims = ASPECT_DIMENSIONS[settings.aspectRatio];

    useImperativeHandle(ref, () => ({
      getCanvas: () => canvasRef.current,
      resetPlaybackClock: () => {
        const now = performance.now() / 1000;
        lastSwitchAtRef.current = now;
        lastSlideTimeRef.current = now;
        lastBeatIdxRef.current = -1;
        beatCountRef.current = 0;
      },
    }));

    // Preload images and run smart face/portrait focus analysis automatically
    useEffect(() => {
      slides.forEach((slide) => {
        if (slide.focus && !focusCacheRef.current.has(slide.src)) {
          focusCacheRef.current.set(slide.src, slide.focus);
        }

        const runAnalysis = (img: HTMLImageElement) => {
          if (focusCacheRef.current.has(slide.src) || analyzingRef.current.has(slide.src)) {
            return;
          }
          analyzingRef.current.add(slide.src);
          void analyzeImageFocus(img).then((focus) => {
            focusCacheRef.current.set(slide.src, focus);
            analyzingRef.current.delete(slide.src);
            propsRef.current.onFocusDetected?.(slide.id, focus);
          });
        };

        let img = imgCacheRef.current.get(slide.src);
        if (!img) {
          img = new Image();
          img.crossOrigin = 'anonymous';
          img.referrerPolicy = 'no-referrer';
          img.onload = () => runAnalysis(img!);
          img.src = slide.src;
          imgCacheRef.current.set(slide.src, img);
        } else if (img.complete && img.naturalWidth > 0) {
          runAnalysis(img);
        }
      });
    }, [slides]);

    // Trigger transition whenever currentIndex or active slide changes
    useEffect(() => {
      const target = slides[currentIndex];
      if (!target) {
        activeStateRef.current = null;
        prevStateRef.current = null;
        return;
      }

      const now = performance.now() / 1000;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const kbEnabled = settings.kenBurnsEnabled && !prefersReduced;

      if (!activeStateRef.current) {
        activeStateRef.current = {
          slideId: target.id,
          src: target.src,
          motion: generateKenBurnsMotion(kbEnabled, currentIndex * 0.17),
          startedAt: now,
        };
        lastSwitchAtRef.current = now;
        lastSlideTimeRef.current = now;
        return;
      }

      if (activeStateRef.current.slideId !== target.id || activeStateRef.current.src !== target.src) {
        prevStateRef.current = activeStateRef.current;
        activeStateRef.current = {
          slideId: target.id,
          src: target.src,
          motion: generateKenBurnsMotion(kbEnabled, Math.random()),
          startedAt: now,
        };
        transitionStartRef.current = now;
        lastSwitchAtRef.current = now;
        lastSlideTimeRef.current = now;
        activeTransitionRef.current = pickNextTransition(
          settings.transition,
          activeTransitionRef.current
        );
      }
    }, [currentIndex, slides, settings.kenBurnsEnabled, settings.transition]);

    useEffect(() => {
      const handleFsChange = () => {
        setIsFullscreen(Boolean(document.fullscreenElement));
      };
      document.addEventListener('fullscreenchange', handleFsChange);
      return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }, []);

    // Main 60fps canvas animation & beat-sync scheduler loop
    useEffect(() => {
      let rafId = 0;

      const tick = (nowMs: number) => {
        const now = nowMs / 1000;
        const canvas = canvasRef.current;
        const {
          slides: curSlides,
          currentIndex: curIdx,
          isPlaying: playing,
          audioMeta: meta,
          settings: curSettings,
          onIndexChange: changeIdx,
          onBeatProgress: reportBeat,
        } = propsRef.current;

        if (!canvas) {
          rafId = requestAnimationFrame(tick);
          return;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          rafId = requestAnimationFrame(tick);
          return;
        }

        const targetDims = ASPECT_DIMENSIONS[curSettings.aspectRatio];
        if (canvas.width !== targetDims.width || canvas.height !== targetDims.height) {
          canvas.width = targetDims.width;
          canvas.height = targetDims.height;
        }
        const W = canvas.width;
        const H = canvas.height;

        // 1. Sample audio energy & beat clock
        const frame = audioEngine.sampleFrame();
        const audioTime = audioEngine.getCurrentTime();

        const targetBass = playing ? frame.bass : 0;
        const lerpRate = targetBass > smoothedBassRef.current ? 0.36 : 0.12;
        smoothedBassRef.current += (targetBass - smoothedBassRef.current) * lerpRate;

        if (frame.beatHit && playing) {
          beatFlashRef.current = Math.min(1, beatFlashRef.current + 0.85);
        } else {
          beatFlashRef.current *= 0.88;
        }

        if (reportBeat && now - lastReportedTimeRef.current > 0.04) {
          lastReportedTimeRef.current = now;
          reportBeat(audioTime, smoothedBassRef.current, beatFlashRef.current);
        }

        // 2. Beat-synced slide switching scheduler
        if (playing && curSlides.length > 1) {
          const timeSinceLast = now - lastSlideTimeRef.current;
          const bpm = meta?.bpm || 96;
          const beatSec = 60 / bpm;

          let shouldAdvance = false;

          if (curSettings.syncMode === 'smooth') {
            if (timeSinceLast >= curSettings.secondsPerSlide) {
              shouldAdvance = true;
            }
          } else if (curSettings.syncMode === 'beat') {
            const useLiveOnly = audioEngine.isUsingElementFallback();
            const minSafeGap = Math.max(
              0.28,
              beatSec * curSettings.beatsPerSlide * 0.72
            );

            if (useLiveOnly) {
              // Video-element fallback: lock directly onto live kick/bass peaks
              if (frame.beatHit) {
                beatCountRef.current += 1;
                if (
                  beatCountRef.current >= curSettings.beatsPerSlide &&
                  timeSinceLast >= minSafeGap
                ) {
                  beatCountRef.current = 0;
                  shouldAdvance = true;
                  beatFlashRef.current = 1;
                }
              } else if (timeSinceLast >= beatSec * curSettings.beatsPerSlide * 1.5) {
                beatCountRef.current = 0;
                shouldAdvance = true;
              }
            } else {
              // Pre-decoded audio or video audio track: tight beat-peak grid + live onset lock
              let beatIdx = Math.floor(audioTime / beatSec);
              if (meta?.beatTimes && meta.beatTimes.length > 4) {
                let found = -1;
                for (let i = 0; i < meta.beatTimes.length; i++) {
                  if (meta.beatTimes[i] <= audioTime + 0.025) found = i;
                  else break;
                }
                beatIdx = found;
              }

              if (beatIdx !== lastBeatIdxRef.current) {
                if (beatIdx < lastBeatIdxRef.current) {
                  lastBeatIdxRef.current = beatIdx;
                  beatCountRef.current = 0;
                } else {
                  const jumped = Math.min(2, beatIdx - lastBeatIdxRef.current);
                  lastBeatIdxRef.current = beatIdx;
                  beatCountRef.current += jumped;
                }

                if (
                  beatCountRef.current >= curSettings.beatsPerSlide &&
                  timeSinceLast >= minSafeGap
                ) {
                  beatCountRef.current = 0;
                  shouldAdvance = true;
                  beatFlashRef.current = 1;
                }
              } else if (
                timeSinceLast >= Math.max(0.35, beatSec * curSettings.beatsPerSlide * 1.25)
              ) {
                beatCountRef.current = 0;
                shouldAdvance = true;
                beatFlashRef.current = 0.8;
              }
            }
          } else if (curSettings.syncMode === 'dynamic') {
            const isHighEnergy = frame.overall > 0.36 || frame.beatHit;
            const targetHold = isHighEnergy
              ? Math.max(0.65, beatSec * 1.5)
              : Math.max(2.2, beatSec * 4);
            if (timeSinceLast >= targetHold && (frame.beatHit || timeSinceLast >= targetHold + 0.4)) {
              shouldAdvance = true;
            }
          }

          if (shouldAdvance) {
            lastSlideTimeRef.current = now;
            const nextIdx = (curIdx + 1) % curSlides.length;
            const looped = nextIdx === 0;
            changeIdx(nextIdx, looped);
          }
        }

        // 3. Draw active frame
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, W, H);

        const active = activeStateRef.current;
        const prev = prevStateRef.current;

        if (!active) {
          drawFallbackFrame(ctx, W, H, 'Maglagay ng larawan para magsimula');
          rafId = requestAnimationFrame(tick);
          return;
        }

        const intensity = curSettings.beatIntensity;
        // Crisp, cinema-grade bass pulse keeping faces composed and natural
        const pulseScale = 1 + smoothedBassRef.current * intensity * 0.036;
        const bpmForDur = meta?.bpm || 96;
        const beatWindow = (60 / bpmForDur) * curSettings.beatsPerSlide;
        // In Beat Sync mode, clamp transition inside the beat window so every change lands ON the beat
        const transDur =
          curSettings.syncMode === 'beat'
            ? Math.max(0.18, Math.min(curSettings.transitionDuration, beatWindow * 0.56))
            : Math.max(0.28, curSettings.transitionDuration);
        const rawT = prev ? (now - transitionStartRef.current) / transDur : 1;
        const t = clamp(rawT, 0, 1);
        const eased = easeInOutCubic(t);
        const easedOut = easeOutQuart(t);

        const drawSlideLayer = (
          state: SlideVisualState,
          extraScale = 1,
          offsetX = 0,
          alpha = 1
        ) => {
          const img = imgCacheRef.current.get(state.src);
          const focus = focusCacheRef.current.get(state.src);
          const slideElapsed = Math.max(0, now - state.startedAt);
          const expectedHold =
            curSettings.syncMode === 'smooth'
              ? curSettings.secondsPerSlide
              : (60 / (meta?.bpm || 96)) * curSettings.beatsPerSlide;
          const motionProgress = Math.min(1, slideElapsed / Math.max(2.2, expectedHold + transDur));
          const kbT = easeInOutCubic(motionProgress);

          const m = state.motion;
          const curScale = (m.startScale + (m.endScale - m.startScale) * kbT) * extraScale;
          const panX = m.startX + (m.endX - m.startX) * kbT;
          const panY = m.startY + (m.endY - m.startY) * kbT;

          ctx.save();
          ctx.globalAlpha = clamp(alpha, 0, 1);
          if (offsetX !== 0) {
            ctx.translate(offsetX, 0);
          }

          if (img && img.complete && img.naturalWidth > 0) {
            drawImageProfessional(
              ctx,
              img,
              W,
              H,
              curSettings.fitMode,
              curSettings.focusAnchor,
              focus,
              curScale,
              panX,
              panY
            );
          } else {
            drawFallbackFrame(ctx, W, H, curSlides[curIdx]?.name || 'Naglo-load…');
          }
          ctx.restore();
        };

        if (prev && t < 1) {
          const mode = activeTransitionRef.current;

          if (mode === 'crossfade') {
            drawSlideLayer(prev, pulseScale, 0, 1);
            drawSlideLayer(active, pulseScale, 0, eased);
          } else if (mode === 'zoom') {
            // Refined cinema zoom that stays composed without cropping foreheads
            drawSlideLayer(prev, pulseScale * (1 + eased * 0.07), 0, 1 - eased);
            drawSlideLayer(active, pulseScale * (1.06 - easedOut * 0.06), 0, easedOut);
          } else if (mode === 'slide') {
            const slideDist = W * 0.1;
            drawSlideLayer(prev, pulseScale, -eased * slideDist, 1 - eased);
            drawSlideLayer(active, pulseScale, (1 - easedOut) * W * 0.14, easedOut);
          } else if (mode === 'dissolve') {
            drawSlideLayer(prev, pulseScale, 0, 1 - eased);
            drawSlideLayer(active, pulseScale, 0, eased);
            const dipAlpha = Math.sin(t * Math.PI) * 0.2;
            ctx.fillStyle = `rgba(18, 15, 12, ${dipAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
          } else if (mode === 'wipe') {
            drawSlideLayer(prev, pulseScale, 0, 1);
            ctx.save();
            const edge = eased * (W + 120) - 60;
            ctx.beginPath();
            ctx.rect(0, 0, Math.max(0, edge), H);
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.02 - easedOut * 0.02), 0, 1);
            ctx.restore();
            const feather = ctx.createLinearGradient(edge - 56, 0, edge + 20, 0);
            feather.addColorStop(0, 'rgba(9,9,11,0)');
            feather.addColorStop(0.5, 'rgba(242,183,5,0.12)');
            feather.addColorStop(1, 'rgba(9,9,11,0)');
            ctx.fillStyle = feather;
            ctx.fillRect(edge - 56, 0, 76, H);
          }
        } else {
          prevStateRef.current = null;
          drawSlideLayer(active, pulseScale, 0, 1);
        }

        // 4. Subtle beat-reactive exposure bloom & soft vignette
        if (intensity > 0 && beatFlashRef.current > 0.04) {
          const bloomAlpha = beatFlashRef.current * intensity * 0.075;
          ctx.fillStyle = `rgba(255, 240, 200, ${bloomAlpha.toFixed(3)})`;
          ctx.fillRect(0, 0, W, H);
        }

        const vigStrength = 0.22 + smoothedBassRef.current * intensity * 0.12;
        const vignette = ctx.createRadialGradient(
          W / 2,
          H / 2,
          Math.min(W, H) * 0.36,
          W / 2,
          H / 2,
          Math.max(W, H) * 0.8
        );
        vignette.addColorStop(0, 'rgba(0,0,0,0)');
        vignette.addColorStop(1, `rgba(0,0,0,${vigStrength.toFixed(3)})`);
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, W, H);

        // 5. Refined hairline beat rim glow
        if (propsRef.current.isPlaying && beatFlashRef.current > 0.3 && intensity > 0.25) {
          ctx.strokeStyle = `rgba(242, 183, 5, ${(beatFlashRef.current * intensity * 0.28).toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.strokeRect(1, 1, W - 2, H - 2);
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [audioEngine]);

    const handleToggleFullscreen = async () => {
      if (!containerRef.current) return;
      try {
        if (!document.fullscreenElement) {
          await containerRef.current.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch {
        // Silently ignore if fullscreen blocked in iframe
      }
    };

    const handleMouseMove = () => {
      setControlsVisible(true);
      if (hideTimerRef.current) {
        window.clearTimeout(hideTimerRef.current);
      }
      if (isPlaying) {
        hideTimerRef.current = window.setTimeout(() => {
          setControlsVisible(false);
        }, 2400);
      }
    };

    const currentSlide = slides[currentIndex];
    const currentFocus = currentSlide?.focus;
    const isPortraitStage = settings.aspectRatio === '9:16' || settings.aspectRatio === '4:5';

    return (
      <div
        ref={containerRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setControlsVisible(true)}
        onMouseLeave={() => {
          if (isPlaying) setControlsVisible(false);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingStage(true);
        }}
        onDragLeave={() => setIsDraggingStage(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingStage(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            onDropFiles(e.dataTransfer.files);
          }
        }}
        className={`relative w-full overflow-hidden rounded-xl bg-[#050506] border border-[#27272A] flex items-center justify-center select-none ${
          isFullscreen ? 'h-screen w-screen rounded-none border-0' : 'min-h-[340px] sm:min-h-[420px] lg:h-[520px]'
        }`}
      >
        <div
          className={`relative flex items-center justify-center w-full h-full ${
            isPortraitStage ? 'py-3' : ''
          }`}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            onClick={onTogglePlay}
            className={`block cursor-pointer transition-opacity duration-200 ${
              isFullscreen
                ? 'max-h-full max-w-full object-contain'
                : isPortraitStage
                ? 'h-full max-h-[500px] w-auto rounded-lg'
                : 'w-full h-full object-contain'
            }`}
          />
        </div>

        {isRecording && (
          <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 rounded-md bg-black/75 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] backdrop-blur-sm border border-[#3F3F46]">
            <span className="h-2 w-2 rounded-full bg-[#E11D48] animate-pulse" aria-hidden="true" />
            <span>Nagre-record ng video…</span>
          </div>
        )}

        {isDraggingStage && (
          <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm border-2 border-dashed border-[#F2B705] rounded-xl">
            <p className="font-display text-xl font-semibold text-[#F4F4F5]">
              I-drop ang mga larawan, audio, o video dito
            </p>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              JPG, PNG, WebP · MP3, WAV, M4A · MP4, MOV, WebM (audio lang)
            </p>
          </div>
        )}

        <div
          className={`absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-12 pb-3.5 transition-opacity duration-200 ${
            controlsVisible || !isPlaying || isRecording ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Clean unboxed slide metadata */}
            <div className="min-w-0 flex items-center gap-2 text-xs text-[#D4D4D8]">
              <span className="font-mono tabular-nums text-[#F4F4F5]">
                {slides.length > 0 ? `${currentIndex + 1} / ${slides.length}` : '0 / 0'}
              </span>
              {currentSlide && (
                <>
                  <span aria-hidden="true" className="text-[#71717A]">·</span>
                  <span className="truncate max-w-[140px] sm:max-w-[210px]">
                    {currentSlide.name}
                  </span>
                </>
              )}
              {currentFocus && currentFocus.faceCount > 0 && currentFocus.source === 'face-api' && (
                <>
                  <span aria-hidden="true" className="text-[#71717A] hidden sm:inline">·</span>
                  <span className="text-[#A1A1AA] hidden sm:inline whitespace-nowrap">
                    {currentFocus.faceCount} {currentFocus.faceCount === 1 ? 'face protected' : 'faces protected'}
                  </span>
                </>
              )}
            </div>

            {/* Playback Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onShuffle}
                title="I-shuffle ang ayos (R)"
                aria-label="I-shuffle ang ayos ng mga larawan"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                <Shuffle className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                title="Nakaraang larawan (←)"
                aria-label="Nakaraang larawan"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? 'I-pause (Space)' : 'I-play (Space)'}
                aria-label={isPlaying ? 'I-pause ang slideshow' : 'I-play ang slideshow'}
                className="flex h-10 px-4 items-center gap-2 rounded-lg bg-[#F2B705] text-[#09090B] font-medium text-sm hover:bg-[#F5C52E] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-4 w-4 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                title="Susunod na larawan (→)"
                aria-label="Susunod na larawan"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            {/* Volume & Fullscreen */}
            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'I-unmute ang audio' : 'I-mute ang audio'}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="Lakas ng audio"
                  className="studio-slider w-20"
                />
              </div>

              <button
                type="button"
                onClick={handleToggleFullscreen}
                title="Fullscreen (F)"
                aria-label={isFullscreen ? 'Lumabas sa fullscreen' : 'Buksan sa fullscreen'}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#D4D4D8] hover:bg-white/10 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
