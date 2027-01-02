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
  DescriptionConfig,
  FitMode,
  FocusAnchorPreset,
  FocusPoint,
  KenBurnsMotion,
  SlideItem,
  StudioSettings,
  VisualEffect,
  WatermarkConfig,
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

function getEffectFilter(effect: VisualEffect, extraBlurPx = 0): string {
  let base = '';
  switch (effect) {
    case 'warm':
      base = 'contrast(1.06) saturate(1.18) sepia(0.22) brightness(1.02)';
      break;
    case 'bw':
      base = 'grayscale(1) contrast(1.18) brightness(1.03)';
      break;
    case 'cool':
      base = 'contrast(1.08) saturate(0.92) hue-rotate(8deg) brightness(0.98)';
      break;
    case 'vintage':
      base = 'contrast(0.92) saturate(0.82) sepia(0.38) brightness(1.05)';
      break;
    case 'dreamy':
      base = 'contrast(0.96) saturate(1.12) brightness(1.08)';
      break;
    case 'vivid':
      base = 'contrast(1.12) saturate(1.32) brightness(1.02)';
      break;
    default:
      base = '';
  }
  if (extraBlurPx > 0.2) {
    return `${base} blur(${extraBlurPx.toFixed(1)}px)`.trim();
  }
  return base || 'none';
}

function createGrainPatternCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 160;
  const gctx = c.getContext('2d');
  if (!gctx) return c;
  const imgData = gctx.createImageData(c.width, c.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 90;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 28;
  }
  gctx.putImageData(imgData, 0, 0);
  return c;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTopDescription(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  desc: DescriptionConfig
): void {
  if (!desc.enabled) return;
  const title = desc.title.trim();
  const subtitle = desc.subtitle.trim();
  if (!title && !subtitle) return;

  const minSide = Math.min(W, H);
  const titleSize = Math.max(20, Math.round(minSide * 0.05));
  const subSize = Math.max(13, Math.round(minSide * 0.025));
  const maxTextW = W * 0.78;
  const topPad = Math.round(H * 0.055);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.font = `600 ${titleSize}px "Outfit", "DM Sans", sans-serif`;
  const titleLines = title ? wrapCanvasText(ctx, title, maxTextW) : [];

  ctx.font = `400 ${subSize}px "DM Sans", sans-serif`;
  const subLines = subtitle ? wrapCanvasText(ctx, subtitle, maxTextW) : [];

  const titleLH = Math.round(titleSize * 1.18);
  const subLH = Math.round(subSize * 1.32);
  const gapBetween = titleLines.length > 0 && subLines.length > 0 ? Math.round(minSide * 0.01) : 0;
  const totalTextH = titleLines.length * titleLH + gapBetween + subLines.length * subLH;

  // Measure widest line for softbox container
  let maxMeasuredW = 0;
  ctx.font = `600 ${titleSize}px "Outfit", "DM Sans", sans-serif`;
  titleLines.forEach((l) => {
    maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(l).width);
  });
  ctx.font = `400 ${subSize}px "DM Sans", sans-serif`;
  subLines.forEach((l) => {
    maxMeasuredW = Math.max(maxMeasuredW, ctx.measureText(l).width);
  });

  if (desc.style === 'clean') {
    // Smooth top scrim ensures strong WCAG legibility across bright sky frames
    const scrimH = Math.min(H * 0.42, topPad + totalTextH + Math.round(H * 0.09));
    const scrim = ctx.createLinearGradient(0, 0, 0, scrimH);
    scrim.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    scrim.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
    scrim.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, scrimH);
  } else if (desc.style === 'softbox') {
    const padX = Math.round(minSide * 0.036);
    const padY = Math.round(minSide * 0.02);
    const boxW = Math.min(W * 0.9, maxMeasuredW + padX * 2);
    const boxH = totalTextH + padY * 2;
    const boxX = (W - boxW) / 2;
    const boxY = Math.max(14, topPad - padY);
    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 12);
    ctx.fillStyle = 'rgba(9, 9, 11, 0.62)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  let cursorY = topPad;

  if (titleLines.length > 0) {
    ctx.font = `600 ${titleSize}px "Outfit", "DM Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = desc.style === 'minimal' ? 18 : 12;
    ctx.shadowOffsetY = 2;
    titleLines.forEach((line) => {
      ctx.fillText(line, W / 2, cursorY);
      cursorY += titleLH;
    });
  }

  cursorY += gapBetween;

  if (subLines.length > 0) {
    ctx.font = `400 ${subSize}px "DM Sans", sans-serif`;
    ctx.fillStyle = 'rgba(244, 244, 245, 0.9)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 1;
    subLines.forEach((line) => {
      ctx.fillText(line, W / 2, cursorY);
      cursorY += subLH;
    });
  }

  ctx.restore();
}

function drawWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  wm: WatermarkConfig,
  logoImg: HTMLImageElement | null
): void {
  if (!wm.enabled) return;
  const hasImage = Boolean(wm.imageSrc && logoImg && logoImg.complete && logoImg.naturalWidth > 0);
  const text = wm.text.trim();
  if (!hasImage && !text) return;

  const minSide = Math.min(W, H);
  const marginX = Math.round(W * 0.04);
  const marginY = Math.round(H * 0.045);
  const sizeScale = wm.size === 'sm' ? 0.78 : wm.size === 'lg' ? 1.28 : 1;

  ctx.save();
  ctx.globalAlpha = clamp(wm.opacity, 0.15, 1);

  if (hasImage && logoImg) {
    const targetH = Math.round(minSide * 0.08 * sizeScale);
    const aspect = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight);
    const drawH = targetH;
    const drawW = Math.round(drawH * aspect);

    let x = W - drawW - marginX;
    let y = H - drawH - marginY;

    if (wm.position === 'bottom-left') {
      x = marginX;
      y = H - drawH - marginY;
    } else if (wm.position === 'top-right') {
      x = W - drawW - marginX;
      y = marginY;
    } else if (wm.position === 'top-left') {
      x = marginX;
      y = marginY;
    } else if (wm.position === 'center') {
      x = (W - drawW) / 2;
      y = (H - drawH) / 2;
    }

    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 10;
    ctx.drawImage(logoImg, x, y, drawW, drawH);
  } else if (text) {
    const fontSize = Math.max(13, Math.round(minSide * 0.028 * sizeScale));
    ctx.font = `600 ${fontSize}px "Outfit", "DM Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 1;

    let x = W - marginX;
    let y = H - marginY;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';

    if (wm.position === 'bottom-left') {
      x = marginX;
      y = H - marginY;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
    } else if (wm.position === 'top-right') {
      x = W - marginX;
      y = marginY;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
    } else if (wm.position === 'top-left') {
      x = marginX;
      y = marginY;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    } else if (wm.position === 'center') {
      x = W / 2;
      y = H / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }

    ctx.fillText(text, x, y);
  }

  ctx.restore();
}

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
  return faceBoxW > canvasW * 0.94 || faceBoxH > canvasH * 0.94;
}

function drawAmbientFullFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  scale: number,
  panX: number,
  panY: number,
  filterStr: string
): void {
  const iw = img.naturalWidth || 1600;
  const ih = img.naturalHeight || 900;
  const imgAspect = iw / ih;
  const canvasAspect = canvasW / canvasH;

  // Ambient blurred matte background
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
  ctx.filter = `blur(42px) brightness(0.42) saturate(1.12) ${filterStr !== 'none' ? filterStr : ''}`.trim();
  ctx.drawImage(img, (canvasW - bgW) / 2, (canvasH - bgH) / 2, bgW, bgH);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(9, 9, 11, 0.22)';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.restore();

  // Centered full uncropped print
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

  const maxDriftX = Math.max(0, (canvasW - fgW) * 0.14);
  const maxDriftY = Math.max(0, (canvasH - fgH) * 0.14);
  const dx = (canvasW - fgW) / 2 + panX * maxDriftX;
  const dy = (canvasH - fgH) / 2 + panY * maxDriftY;

  ctx.save();
  ctx.filter = filterStr;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 10;
  ctx.drawImage(img, dx, dy, fgW, fgH);
  ctx.restore();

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
  panY: number,
  filterStr: string
): boolean {
  const iw = img.naturalWidth || 1600;
  const ih = img.naturalHeight || 900;
  const imgAspect = iw / ih;
  const canvasAspect = canvasW / canvasH;
  const cropRatio = Math.max(imgAspect / canvasAspect, canvasAspect / imgAspect);
  const isPortrait = ih > iw * 1.05;
  const focus = rawFocus ?? createDefaultFocus(isPortrait);

  const hasRealFaces = focus.faceCount > 0 && focus.confidence >= 0.6;
  const smartWantsFullFrame =
    fitMode === 'smart' &&
    (cropRatio > 1.32 ||
      (hasRealFaces && cropRatio > 1.16) ||
      (hasRealFaces && wouldClipFaces(iw, ih, canvasW, canvasH, focus, scale)));

  if (fitMode === 'blur' || smartWantsFullFrame) {
    drawAmbientFullFrame(ctx, img, canvasW, canvasH, scale, panX, panY, filterStr);
    return true;
  }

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

  let anchorX = focus.cx;
  let anchorY = focus.cy;
  if (focusAnchor === 'top') {
    anchorX = focus.cx;
    anchorY = Math.min(focus.cy, isPortrait ? 0.2 : 0.24);
  } else if (focusAnchor === 'center') {
    anchorX = 0.5;
    anchorY = 0.5;
  } else if (isPortrait) {
    anchorY = Math.min(anchorY, 0.3);
  }

  const targetScreenX = canvasW * 0.5;
  const targetScreenY =
    focusAnchor === 'center' ? canvasH * 0.5 : canvasH * (hasRealFaces ? 0.42 : 0.45);

  const overflowX = Math.max(0, drawW - canvasW);
  const overflowY = Math.max(0, drawH - canvasH);

  const driftFactor = hasRealFaces ? 0.14 : 0.32;
  let dx = targetScreenX - anchorX * drawW + panX * (overflowX * driftFactor);
  let dy = targetScreenY - anchorY * drawH + panY * (overflowY * driftFactor);

  const safeMinX = Math.min(canvasW - drawW, 0);
  const safeMaxX = 0;
  const safeMinY = Math.min(canvasH - drawH, 0);
  const safeMaxY = 0;

  if (focusAnchor !== 'center') {
    const faceLeftOffset = focus.minX * drawW;
    const faceRightOffset = focus.maxX * drawW;
    const faceTopOffset = focus.minY * drawH;
    const faceBottomOffset = focus.maxY * drawH;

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

  dx = clamp(dx, safeMinX, safeMaxX);
  dy = clamp(dy, safeMinY, safeMaxY);

  ctx.save();
  ctx.filter = filterStr;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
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

interface TileRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function isMultiPhotoTransition(mode: ConcreteTransition): boolean {
  return mode === 'collage' || mode === 'polaroid' || mode === 'filmstrip' || mode === 'mosaic';
}

function drawCoverInRect(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  focus: FocusPoint | undefined,
  filterStr: string,
  radius = 0
): void {
  if (w <= 1 || h <= 1) return;
  ctx.save();
  if (radius > 0) {
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
  } else {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
  }

  if (!img || !img.complete || img.naturalWidth === 0) {
    ctx.fillStyle = '#18181b';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
    return;
  }

  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const imgAspect = iw / ih;
  const rectAspect = w / h;
  let drawW = w;
  let drawH = h;
  if (imgAspect > rectAspect) {
    drawH = h;
    drawW = h * imgAspect;
  } else {
    drawW = w;
    drawH = w / imgAspect;
  }

  const isPortrait = ih > iw * 1.05;
  const fx = focus?.cx ?? 0.5;
  const fy = focus?.cy ?? (isPortrait ? 0.28 : 0.45);
  const dx = clamp(x + w * 0.5 - fx * drawW, x + w - drawW, x);
  const dy = clamp(y + h * 0.45 - fy * drawH, y + h - drawH, y);

  ctx.filter = filterStr;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawBlurredBackdrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | undefined,
  W: number,
  H: number,
  filterStr: string,
  dimAlpha = 0.58
): void {
  ctx.save();
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, W, H);
  if (img && img.complete && img.naturalWidth > 0) {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const imgAspect = iw / ih;
    const canvasAspect = W / H;
    let bgW = W * 1.15;
    let bgH = H * 1.15;
    if (imgAspect > canvasAspect) {
      bgH = H * 1.18;
      bgW = bgH * imgAspect;
    } else {
      bgW = W * 1.18;
      bgH = bgW / imgAspect;
    }
    ctx.filter = `blur(36px) brightness(0.45) saturate(1.1) ${filterStr !== 'none' ? filterStr : ''}`.trim();
    ctx.drawImage(img, (W - bgW) / 2, (H - bgH) / 2, bgW, bgH);
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = `rgba(9, 9, 11, ${dimAlpha.toFixed(2)})`;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function pickCollageSlides(
  slides: SlideItem[],
  activeSlideId: string,
  prevSlideId: string,
  maxCount: number,
  fillTo?: number
): SlideItem[] {
  if (slides.length === 0) return [];
  const unique: SlideItem[] = [];
  const seen = new Set<string>();
  const add = (s: SlideItem | undefined) => {
    if (!s || seen.has(s.src) || unique.length >= maxCount) return;
    seen.add(s.src);
    unique.push(s);
  };

  const prevItem = slides.find((s) => s.id === prevSlideId);
  const activeItem = slides.find((s) => s.id === activeSlideId);
  // Keep natural gallery order while guaranteeing prev & active are included
  if (slides.length <= maxCount) {
    slides.forEach((s) => add(s));
  } else {
    const activeIdx = Math.max(0, slides.findIndex((s) => s.id === activeSlideId));
    add(prevItem);
    add(activeItem);
    for (let offset = 1; offset < slides.length && unique.length < maxCount; offset++) {
      add(slides[(activeIdx + offset) % slides.length]);
    }
  }

  if (fillTo && unique.length > 0 && unique.length < fillTo) {
    const base = [...unique];
    let i = 0;
    while (unique.length < fillTo) {
      const candidate = base[i % base.length];
      if (candidate.src !== activeItem?.src || unique.length === fillTo - 1) {
        unique.push(candidate);
      } else {
        unique.push(base[(i + 1) % base.length]);
      }
      i += 1;
    }
  }

  return unique;
}

function computeBalancedGridRects(
  count: number,
  areaX: number,
  areaY: number,
  areaW: number,
  areaH: number,
  gap: number
): TileRect[] {
  if (count <= 0) return [];
  const isPortrait = areaH > areaW * 1.1;
  let cols = Math.ceil(Math.sqrt(count * (areaW / Math.max(1, areaH))));
  if (isPortrait) {
    cols = clamp(count <= 2 ? 1 : count <= 6 ? 2 : 3, 1, count);
  } else {
    cols = clamp(count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4, 1, count);
  }
  const rows = Math.ceil(count / cols);
  const cellH = (areaH - gap * (rows - 1)) / rows;
  const rects: TileRect[] = [];

  for (let r = 0; r < rows; r++) {
    const isLastRow = r === rows - 1;
    const itemsInRow = isLastRow ? count - r * cols : cols;
    const rowCols = Math.max(1, itemsInRow);
    const cellW = (areaW - gap * (rowCols - 1)) / rowCols;
    for (let c = 0; c < itemsInRow; c++) {
      rects.push({
        x: areaX + c * (cellW + gap),
        y: areaY + r * (cellH + gap),
        w: cellW,
        h: cellH,
      });
    }
  }
  return rects;
}

function deterministicHash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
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
    const watermarkImgRef = useRef<HTMLImageElement | null>(null);
    const grainCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

    const [nativeFullscreen, setNativeFullscreen] = useState(false);
    const [cssFullscreen, setCssFullscreen] = useState(false);
    const isFullscreen = nativeFullscreen || cssFullscreen;
    const [controlsVisible, setControlsVisible] = useState(true);
    const [isDraggingStage, setIsDraggingStage] = useState(false);
    const hideTimerRef = useRef<number | null>(null);

    const propsRef = useRef({
      slides,
      currentIndex,
      isPlaying,
      isRecording,
      isFullscreen,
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
      isRecording,
      isFullscreen,
      audioMeta,
      settings,
      onIndexChange,
      onBeatProgress,
      onFocusDetected,
    };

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

    // Create lightweight film grain tile once
    useEffect(() => {
      grainCanvasRef.current = createGrainPatternCanvas();
    }, []);

    // Load custom watermark logo image when selected
    useEffect(() => {
      const src = settings.watermark.imageSrc;
      if (!src) {
        watermarkImgRef.current = null;
        return;
      }
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => {
        watermarkImgRef.current = img;
      };
      img.src = src;
    }, [settings.watermark.imageSrc]);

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
          motion: generateKenBurnsMotion(kbEnabled, currentIndex * 0.17, settings.animationStyle),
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
          motion: generateKenBurnsMotion(kbEnabled, Math.random(), settings.animationStyle),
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
    }, [currentIndex, slides, settings.kenBurnsEnabled, settings.transition, settings.animationStyle]);

    useEffect(() => {
      const handleFsChange = () => {
        const fsEl =
          document.fullscreenElement ||
          (document as Document & { webkitFullscreenElement?: Element | null })
            .webkitFullscreenElement;
        setNativeFullscreen(Boolean(fsEl));
      };
      document.addEventListener('fullscreenchange', handleFsChange);
      document.addEventListener('webkitfullscreenchange', handleFsChange);
      return () => {
        document.removeEventListener('fullscreenchange', handleFsChange);
        document.removeEventListener('webkitfullscreenchange', handleFsChange);
      };
    }, []);

    // Lock background body scroll while in fullscreen mode (important for mobile/iOS)
    useEffect(() => {
      if (!isFullscreen) return;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && cssFullscreen) {
          setCssFullscreen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        document.body.style.overflow = prevOverflow;
        window.removeEventListener('keydown', onKeyDown);
      };
    }, [cssFullscreen, isFullscreen]);

    // Main 60fps canvas animation, FX, overlays, and beat-sync scheduler loop
    useEffect(() => {
      let rafId = 0;

      const tick = (nowMs: number) => {
        const now = nowMs / 1000;
        const canvas = canvasRef.current;
        const {
          slides: curSlides,
          currentIndex: curIdx,
          isPlaying: playing,
          isRecording: recording,
          isFullscreen: fullscreen,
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

        const presetDims = ASPECT_DIMENSIONS[curSettings.aspectRatio];
        let targetW = presetDims.width;
        let targetH = presetDims.height;

        // Dynamically match the actual screen size & orientation when fullscreen
        // (skip while recording so exported video keeps the chosen aspect ratio)
        if (fullscreen && !recording && typeof window !== 'undefined') {
          const vw = Math.max(1, containerRef.current?.clientWidth || window.innerWidth);
          const vh = Math.max(1, containerRef.current?.clientHeight || window.innerHeight);
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          let scaledW = Math.round(vw * dpr);
          let scaledH = Math.round(vh * dpr);
          const maxSide = 1920;
          if (Math.max(scaledW, scaledH) > maxSide) {
            const ratio = maxSide / Math.max(scaledW, scaledH);
            scaledW = Math.round(scaledW * ratio);
            scaledH = Math.round(scaledH * ratio);
          }
          targetW = Math.max(320, scaledW);
          targetH = Math.max(320, scaledH);
        }

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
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

        // 2. Tight Beat-Sync Scheduler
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
            const minSafeGap = Math.max(0.28, beatSec * curSettings.beatsPerSlide * 0.72);

            if (useLiveOnly) {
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

        // 3. Draw background canvas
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
        const bounceBoost =
          curSettings.animationStyle === 'bounce'
            ? smoothedBassRef.current * Math.max(0.5, intensity) * 0.055
            : 0;
        const pulseScale = 1 + smoothedBassRef.current * intensity * 0.036 + bounceBoost;

        const activeMode = activeTransitionRef.current;
        const multiPhotoMode = isMultiPhotoTransition(activeMode);
        const bpmForDur = meta?.bpm || 96;
        const beatWindow = (60 / bpmForDur) * curSettings.beatsPerSlide;
        const transDur = multiPhotoMode
          ? curSettings.syncMode === 'beat'
            ? Math.max(0.85, Math.min(Math.max(curSettings.transitionDuration, 1.45), beatWindow * 0.9))
            : Math.max(1.45, curSettings.transitionDuration)
          : curSettings.syncMode === 'beat'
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
          offsetY = 0,
          alpha = 1,
          extraRotateDeg = 0,
          extraBlurPx = 0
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
          const tiltDeg = (m.rotationDeg * (kbT - 0.5)) + extraRotateDeg;
          const filterStr = getEffectFilter(curSettings.visualEffect, extraBlurPx);

          ctx.save();
          ctx.globalAlpha = clamp(alpha, 0, 1);
          if (offsetX !== 0 || offsetY !== 0) {
            ctx.translate(offsetX, offsetY);
          }
          if (Math.abs(tiltDeg) > 0.05) {
            ctx.translate(W / 2, H / 2);
            ctx.rotate((tiltDeg * Math.PI) / 180);
            ctx.scale(1.06, 1.06); // cover rotated corners cleanly
            ctx.translate(-W / 2, -H / 2);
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
              panY,
              filterStr
            );
          } else {
            drawFallbackFrame(ctx, W, H, curSlides[curIdx]?.name || 'Naglo-load…');
          }
          ctx.restore();
        };

        // 4. Render active transition (20 smooth cinema + multi-photo page transitions)
        if (prev && t < 1) {
          const mode = activeTransitionRef.current;
          const effectFilter = getEffectFilter(curSettings.visualEffect);

          if (mode === 'crossfade') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            drawSlideLayer(active, pulseScale, 0, 0, eased);
          } else if (mode === 'zoom') {
            drawSlideLayer(prev, pulseScale * (1 + eased * 0.07), 0, 0, 1 - eased);
            drawSlideLayer(active, pulseScale * (1.06 - easedOut * 0.06), 0, 0, easedOut);
          } else if (mode === 'slide') {
            const slideDist = W * 0.1;
            drawSlideLayer(prev, pulseScale, -eased * slideDist, 0, 1 - eased);
            drawSlideLayer(active, pulseScale, (1 - easedOut) * W * 0.16, 0, easedOut);
          } else if (mode === 'pushup') {
            const distY = H * 0.12;
            drawSlideLayer(prev, pulseScale, 0, -eased * distY, 1 - eased);
            drawSlideLayer(active, pulseScale, 0, (1 - easedOut) * H * 0.18, easedOut);
          } else if (mode === 'dissolve') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1 - eased);
            drawSlideLayer(active, pulseScale, 0, 0, eased);
            const dipAlpha = Math.sin(t * Math.PI) * 0.22;
            ctx.fillStyle = `rgba(18, 15, 12, ${dipAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
          } else if (mode === 'wipe') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            ctx.save();
            const edge = eased * (W + 120) - 60;
            ctx.beginPath();
            ctx.rect(0, 0, Math.max(0, edge), H);
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.02 - easedOut * 0.02), 0, 0, 1);
            ctx.restore();
            const feather = ctx.createLinearGradient(edge - 56, 0, edge + 20, 0);
            feather.addColorStop(0, 'rgba(9,9,11,0)');
            feather.addColorStop(0.5, 'rgba(242,183,5,0.14)');
            feather.addColorStop(1, 'rgba(9,9,11,0)');
            ctx.fillStyle = feather;
            ctx.fillRect(edge - 56, 0, 76, H);
          } else if (mode === 'iris') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            ctx.save();
            const maxR = Math.hypot(W / 2, H / 2) + 20;
            ctx.beginPath();
            ctx.arc(W / 2, H / 2, Math.max(0, eased * maxR), 0, Math.PI * 2);
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.05 - easedOut * 0.05), 0, 0, 1);
            ctx.restore();
          } else if (mode === 'split') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            ctx.save();
            const halfW = (W / 2) * eased;
            ctx.beginPath();
            ctx.rect(W / 2 - halfW, 0, halfW * 2, H);
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.04 - easedOut * 0.04), 0, 0, 1);
            ctx.restore();
          } else if (mode === 'blurfade') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1 - eased, 0, eased * 14);
            drawSlideLayer(active, pulseScale, 0, 0, eased, 0, (1 - easedOut) * 14);
          } else if (mode === 'rotatezoom') {
            drawSlideLayer(prev, pulseScale * (1 + eased * 0.08), 0, 0, 1 - eased, eased * 2.2);
            drawSlideLayer(
              active,
              pulseScale * (1.08 - easedOut * 0.08),
              0,
              0,
              easedOut,
              (1 - easedOut) * -3.5
            );
          } else if (mode === 'flash') {
            if (t < 0.45) {
              drawSlideLayer(prev, pulseScale * (1 + t * 0.04), 0, 0, 1);
            } else {
              drawSlideLayer(active, pulseScale * (1.05 - easedOut * 0.05), 0, 0, 1);
            }
            const flashAlpha = Math.sin(t * Math.PI) * 0.82;
            ctx.fillStyle = `rgba(255, 250, 236, ${flashAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
          } else if (mode === 'flip') {
            const half = t < 0.5;
            const angle = t * Math.PI;
            const scaleX = Math.max(0.02, Math.abs(Math.cos(angle)));
            const shadowAlpha = Math.sin(angle) * 0.45;
            ctx.save();
            ctx.fillStyle = '#050506';
            ctx.fillRect(0, 0, W, H);
            ctx.translate(W / 2, H / 2);
            ctx.scale(scaleX, 0.96 + scaleX * 0.04);
            ctx.translate(-W / 2, -H / 2);
            if (half) {
              drawSlideLayer(prev, pulseScale, 0, 0, 1);
            } else {
              drawSlideLayer(active, pulseScale, 0, 0, 1);
            }
            ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
            ctx.restore();
          } else if (mode === 'diamond') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            const rx = (W * 0.78 + H * 0.78) * eased;
            const ry = rx * 0.72;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(W / 2, H / 2 - ry);
            ctx.lineTo(W / 2 + rx, H / 2);
            ctx.lineTo(W / 2, H / 2 + ry);
            ctx.lineTo(W / 2 - rx, H / 2);
            ctx.closePath();
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.05 - easedOut * 0.05), 0, 0, 1);
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(W / 2, H / 2 - ry);
            ctx.lineTo(W / 2 + rx, H / 2);
            ctx.lineTo(W / 2, H / 2 + ry);
            ctx.lineTo(W / 2 - rx, H / 2);
            ctx.closePath();
            ctx.strokeStyle = `rgba(242, 183, 5, ${((1 - t) * 0.45).toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          } else if (mode === 'curtain') {
            drawSlideLayer(active, pulseScale * (1.05 - easedOut * 0.05), 0, 0, 1);
            const shift = eased * (W / 2 + 12);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, W / 2, H);
            ctx.clip();
            drawSlideLayer(prev, pulseScale, -shift, 0, 1);
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.rect(W / 2, 0, W / 2, H);
            ctx.clip();
            drawSlideLayer(prev, pulseScale, shift, 0, 1);
            ctx.restore();
            // Subtle center seam highlight
            const seamAlpha = (1 - t) * 0.35;
            ctx.fillStyle = `rgba(242, 183, 5, ${seamAlpha.toFixed(3)})`;
            ctx.fillRect(W / 2 - shift - 2, 0, 2, H);
            ctx.fillRect(W / 2 + shift, 0, 2, H);
          } else if (mode === 'blinds') {
            drawSlideLayer(prev, pulseScale, 0, 0, 1);
            const slats = 7;
            const slatH = H / slats;
            ctx.save();
            ctx.beginPath();
            for (let i = 0; i < slats; i++) {
              const localT = clamp((t - i * 0.04) / 0.72, 0, 1);
              const openH = slatH * easeInOutCubic(localT);
              const cy = i * slatH + slatH / 2;
              ctx.rect(0, cy - openH / 2, W, openH);
            }
            ctx.clip();
            drawSlideLayer(active, pulseScale * (1.03 - easedOut * 0.03), 0, 0, 1);
            ctx.restore();
          } else if (mode === 'spin') {
            drawSlideLayer(
              prev,
              pulseScale * (1 - eased * 0.14),
              0,
              0,
              1 - eased,
              eased * 22,
              eased * 5
            );
            drawSlideLayer(
              active,
              pulseScale * (1.22 - easedOut * 0.22),
              0,
              0,
              easedOut,
              (1 - easedOut) * -22,
              (1 - easedOut) * 5
            );
          } else if (mode === 'collage') {
            // All photos gathered neatly on a single editorial page, then zoom into the active photo
            const items = pickCollageSlides(curSlides, active.slideId, prev.slideId, 12);
            const activeTileIdx = Math.max(0, items.findIndex((s) => s.src === active.src));
            const pad = Math.round(Math.min(W, H) * 0.045);
            const gap = Math.round(Math.min(W, H) * 0.018);
            const rects = computeBalancedGridRects(
              items.length,
              pad,
              pad,
              W - pad * 2,
              H - pad * 2,
              gap
            );

            const bgImg = imgCacheRef.current.get(active.src);
            drawBlurredBackdrop(ctx, bgImg, W, H, effectFilter, 0.56);

            // Enter 0..0.34, Showcase together 0.34..0.68, Expand active 0.68..1.0
            const exitT = clamp((t - 0.68) / 0.32, 0, 1);
            const exitEase = easeInOutCubic(exitT);

            items.forEach((slide, idx) => {
              if (idx === activeTileIdx && exitT > 0) return;
              const r = rects[idx];
              const enterDelay = (idx / Math.max(1, items.length)) * 0.18;
              const enterT = clamp((t - enterDelay) / 0.24, 0, 1);
              const enterE = easeOutQuart(enterT);
              const tileScale = lerpNum(0.84, 1, enterE) * lerpNum(1, 0.9, exitEase);
              const tileAlpha = enterE * (1 - exitEase);
              if (tileAlpha <= 0.01) return;

              const tw = r.w * tileScale;
              const th = r.h * tileScale;
              const tx = r.x + (r.w - tw) / 2;
              const ty = r.y + (r.h - th) / 2;
              const tileImg = imgCacheRef.current.get(slide.src);
              const tileFocus = focusCacheRef.current.get(slide.src) ?? slide.focus;

              ctx.save();
              ctx.globalAlpha = tileAlpha;
              ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
              ctx.shadowBlur = 18;
              ctx.shadowOffsetY = 6;
              drawCoverInRect(ctx, tileImg, tx, ty, tw, th, tileFocus, effectFilter, 10);
              ctx.shadowColor = 'transparent';
              drawRoundedRectPath(ctx, tx, ty, tw, th, 10);
              ctx.strokeStyle =
                idx === activeTileIdx
                  ? `rgba(242, 183, 5, ${(0.85 * enterE).toFixed(2)})`
                  : 'rgba(255, 255, 255, 0.16)';
              ctx.lineWidth = idx === activeTileIdx ? 2.5 : 1;
              ctx.stroke();
              ctx.restore();
            });

            // Smoothly zoom active photo from its collage tile into full frame
            if (rects[activeTileIdx] && exitT > 0) {
              const r = rects[activeTileIdx];
              const tx = lerpNum(r.x, 0, exitEase);
              const ty = lerpNum(r.y, 0, exitEase);
              const tw = lerpNum(r.w, W, exitEase);
              const th = lerpNum(r.h, H, exitEase);
              const rad = lerpNum(10, 0, exitEase);
              const activeImg = imgCacheRef.current.get(active.src);
              const activeFocus = focusCacheRef.current.get(active.src);
              ctx.save();
              ctx.shadowColor = `rgba(0, 0, 0, ${(0.6 * (1 - exitEase)).toFixed(2)})`;
              ctx.shadowBlur = 28;
              drawCoverInRect(ctx, activeImg, tx, ty, tw, th, activeFocus, effectFilter, rad);
              if (exitEase < 0.85) {
                drawRoundedRectPath(ctx, tx, ty, tw, th, rad);
                ctx.strokeStyle = `rgba(242, 183, 5, ${((1 - exitEase) * 0.9).toFixed(2)})`;
                ctx.lineWidth = 2.5;
                ctx.stroke();
              }
              ctx.restore();
            }
          } else if (mode === 'polaroid') {
            // Scattered instant-film Polaroid prints gathering on one page, active lands fullscreen
            const items = pickCollageSlides(curSlides, active.slideId, prev.slideId, 8);
            const others = items.filter((s) => s.src !== active.src);
            const ordered = [...others, curSlides.find((s) => s.src === active.src) || items[0]];

            const bgImg = imgCacheRef.current.get(prev.src);
            drawBlurredBackdrop(ctx, bgImg, W, H, effectFilter, 0.52);

            const minSide = Math.min(W, H);
            const cardW = Math.round(minSide * (ordered.length <= 4 ? 0.44 : 0.36));
            const border = Math.round(cardW * 0.052);
            const bottomChin = Math.round(cardW * 0.16);
            const imgW = cardW - border * 2;
            const imgH = Math.round(imgW * 0.76);
            const cardH = border + imgH + bottomChin;

            const exitT = clamp((t - 0.7) / 0.3, 0, 1);
            const exitEase = easeInOutCubic(exitT);

            const total = ordered.length;
            ordered.forEach((slide, idx) => {
              const isActiveCard = idx === total - 1;
              const dropDelay = (idx / Math.max(1, total)) * 0.3;
              const enterT = clamp((t - dropDelay) / 0.28, 0, 1);
              const enterE = easeOutQuart(enterT);
              if (enterE <= 0.01) return;

              let targetX = W * 0.5;
              let targetY = H * 0.5;
              let rotDeg = 0;

              if (!isActiveCard) {
                const slotCount = Math.max(1, total - 1);
                const cols = W > H ? Math.min(4, Math.ceil(slotCount / 2)) : 2;
                const rows = Math.ceil(slotCount / cols);
                const col = idx % cols;
                const row = Math.floor(idx / cols);
                const jitterX = (deterministicHash(idx + 1.3) - 0.5) * W * 0.08;
                const jitterY = (deterministicHash(idx + 4.7) - 0.5) * H * 0.08;
                targetX = W * (0.22 + (cols === 1 ? 0.28 : (col / (cols - 1)) * 0.56)) + jitterX;
                targetY = H * (0.28 + (rows === 1 ? 0.22 : (row / (rows - 1)) * 0.44)) + jitterY;
                rotDeg = (deterministicHash(idx + 9.2) - 0.5) * 20;
              } else {
                rotDeg = -2.5;
              }

              const startY = targetY - H * 0.26;
              const curY = lerpNum(startY, targetY, enterE);
              const curScale = isActiveCard
                ? lerpNum(1.16, 1.0, enterE)
                : lerpNum(1.18, 1.0, enterE) * lerpNum(1, 0.9, exitEase);
              const curAlpha = isActiveCard ? enterE : enterE * (1 - exitEase);
              const slideImg = imgCacheRef.current.get(slide.src);
              const slideFocus = focusCacheRef.current.get(slide.src) ?? slide.focus;

              if (isActiveCard && exitT > 0) {
                // Smoothly morph active Polaroid card into fullscreen edge-to-edge frame
                const startCardX = targetX - cardW / 2;
                const startCardY = curY - cardH / 2;
                const curRot = lerpNum(rotDeg, 0, exitEase);
                const px = lerpNum(startCardX + border, 0, exitEase);
                const py = lerpNum(startCardY + border, 0, exitEase);
                const pw = lerpNum(imgW, W, exitEase);
                const ph = lerpNum(imgH, H, exitEase);
                const padFade = 1 - exitEase;

                ctx.save();
                ctx.translate(W / 2, H / 2);
                ctx.rotate((curRot * Math.PI) / 180);
                ctx.translate(-W / 2, -H / 2);

                if (padFade > 0.04) {
                  ctx.save();
                  ctx.globalAlpha = padFade;
                  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
                  ctx.shadowBlur = 30;
                  ctx.shadowOffsetY = 12;
                  drawRoundedRectPath(
                    ctx,
                    px - border * padFade,
                    py - border * padFade,
                    pw + border * 2 * padFade,
                    ph + (border + bottomChin) * padFade,
                    4
                  );
                  ctx.fillStyle = '#F5F4F0';
                  ctx.fill();
                  ctx.restore();
                }

                drawCoverInRect(ctx, slideImg, px, py, pw, ph, slideFocus, effectFilter, 0);
                ctx.restore();
                return;
              }

              ctx.save();
              ctx.globalAlpha = curAlpha;
              ctx.translate(targetX, curY);
              ctx.rotate((rotDeg * Math.PI) / 180);
              ctx.scale(curScale, curScale);
              ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
              ctx.shadowBlur = 24;
              ctx.shadowOffsetY = 10;
              drawRoundedRectPath(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 4);
              ctx.fillStyle = '#F5F4F0';
              ctx.fill();
              ctx.shadowColor = 'transparent';
              drawCoverInRect(
                ctx,
                slideImg,
                -cardW / 2 + border,
                -cardH / 2 + border,
                imgW,
                imgH,
                slideFocus,
                effectFilter,
                1
              );
              ctx.restore();
            });
          } else if (mode === 'filmstrip') {
            // Cinema contact-sheet filmstrip showing multiple photos gliding together on one page
            const items = pickCollageSlides(curSlides, active.slideId, prev.slideId, 6, 3);
            const activeIdx = Math.max(0, items.findIndex((s) => s.src === active.src));
            const prevIdx = Math.max(0, items.findIndex((s) => s.src === prev.src));

            const bgImg = imgCacheRef.current.get(active.src);
            drawBlurredBackdrop(ctx, bgImg, W, H, effectFilter, 0.68);

            // Zoom out 0..0.24, glide across photos together 0.24..0.72, zoom in 0.72..1.0
            const zoomOutT = easeOutQuart(clamp(t / 0.24, 0, 1));
            const zoomInT = easeInOutCubic(clamp((t - 0.72) / 0.28, 0, 1));
            const glideT = easeInOutCubic(clamp((t - 0.16) / 0.6, 0, 1));

            const stripScale =
              zoomInT > 0 ? lerpNum(0.56, 1.0, zoomInT) : lerpNum(1.0, 0.56, zoomOutT);
            const frameW = W * 0.92;
            const frameH = H * 0.9;
            const frameGap = W * 0.045;
            const stepX = frameW + frameGap;

            const startScroll = prevIdx * stepX;
            const endScroll = activeIdx * stepX;
            // Ensure subtle visual travel even if prev and active happen to be adjacent
            const scrollX = lerpNum(startScroll, endScroll, glideT);

            ctx.save();
            ctx.translate(W / 2, H / 2);
            ctx.scale(stripScale, stripScale);

            const filmBarH = Math.round(H * 0.14 * (1 - zoomInT));
            const totalStripW = items.length * stepX + frameGap;
            const stripLeft = -scrollX - frameW / 2 - frameGap;
            if (1 - zoomInT > 0.03) {
              ctx.save();
              ctx.globalAlpha = 1 - zoomInT;
              ctx.fillStyle = '#0B0B0E';
              ctx.fillRect(
                stripLeft - W,
                -frameH / 2 - filmBarH,
                totalStripW + W * 2,
                frameH + filmBarH * 2
              );
              // Sprocket holes top & bottom
              const holeW = 28;
              const holeH = Math.max(8, Math.round(filmBarH * 0.45));
              const holeStep = 58;
              ctx.fillStyle = 'rgba(244, 244, 245, 0.14)';
              for (let hx = stripLeft - W * 0.5; hx < stripLeft + totalStripW + W * 0.5; hx += holeStep) {
                drawRoundedRectPath(ctx, hx, -frameH / 2 - filmBarH + (filmBarH - holeH) / 2, holeW, holeH, 5);
                ctx.fill();
                drawRoundedRectPath(ctx, hx, frameH / 2 + (filmBarH - holeH) / 2, holeW, holeH, 5);
                ctx.fill();
              }
              ctx.restore();
            }

            items.forEach((slide, idx) => {
              const cx = idx * stepX - scrollX;
              const isTarget = idx === activeIdx;
              const targetExpandW = isTarget ? lerpNum(frameW, W, zoomInT) : frameW;
              const targetExpandH = isTarget ? lerpNum(frameH, H, zoomInT) : frameH;
              const slideImg = imgCacheRef.current.get(slide.src);
              const slideFocus = focusCacheRef.current.get(slide.src) ?? slide.focus;

              ctx.save();
              if (!isTarget) {
                ctx.globalAlpha = 1 - zoomInT;
              }
              drawCoverInRect(
                ctx,
                slideImg,
                cx - targetExpandW / 2,
                -targetExpandH / 2,
                targetExpandW,
                targetExpandH,
                slideFocus,
                effectFilter,
                lerpNum(8, 0, zoomInT)
              );
              if (isTarget && zoomInT < 0.85) {
                drawRoundedRectPath(
                  ctx,
                  cx - targetExpandW / 2,
                  -targetExpandH / 2,
                  targetExpandW,
                  targetExpandH,
                  8
                );
                ctx.strokeStyle = `rgba(242, 183, 5, ${((1 - zoomInT) * 0.85).toFixed(2)})`;
                ctx.lineWidth = 3;
                ctx.stroke();
              }
              ctx.restore();
            });

            ctx.restore();
          } else if (mode === 'mosaic') {
            // Dense edge-to-edge photo wall mosaic revealing all photos together then diving into active
            const targetTiles = curSlides.length <= 9 ? curSlides.length : 12;
            const items = pickCollageSlides(
              curSlides,
              active.slideId,
              prev.slideId,
              Math.max(4, targetTiles),
              Math.min(9, Math.max(4, curSlides.length))
            );
            const activeTileIdx = Math.max(0, items.findIndex((s) => s.src === active.src));
            const gap = Math.max(3, Math.round(Math.min(W, H) * 0.006));
            const rects = computeBalancedGridRects(items.length, 0, 0, W, H, gap);

            // 0..0.28 pull back from full previous frame to wall, 0.28..0.64 showcase all, 0.64..1.0 dive into active
            const pullOutT = easeOutQuart(clamp(t / 0.28, 0, 1));
            const diveT = easeInOutCubic(clamp((t - 0.64) / 0.36, 0, 1));

            ctx.fillStyle = '#09090B';
            ctx.fillRect(0, 0, W, H);

            // Subtle spotlight sweep during showcase
            const sweepX = lerpNum(-W * 0.3, W * 1.3, clamp((t - 0.22) / 0.45, 0, 1));

            items.forEach((slide, idx) => {
              const r = rects[idx];
              const isAct = idx === activeTileIdx;
              const img = imgCacheRef.current.get(slide.src);
              const focus = focusCacheRef.current.get(slide.src) ?? slide.focus;

              let tx = r.x;
              let ty = r.y;
              let tw = r.w;
              let th = r.h;

              if (isAct && diveT > 0) {
                tx = lerpNum(r.x, 0, diveT);
                ty = lerpNum(r.y, 0, diveT);
                tw = lerpNum(r.w, W, diveT);
                th = lerpNum(r.h, H, diveT);
              }

              const alpha = isAct
                ? 1
                : pullOutT * (1 - diveT);
              if (alpha <= 0.01) return;
              if (isAct && diveT > 0) return; // drawn on top below

              ctx.save();
              ctx.globalAlpha = alpha;
              drawCoverInRect(ctx, img, tx, ty, tw, th, focus, effectFilter, 0);
              ctx.restore();
            });

            if (pullOutT < 0.99) {
              ctx.save();
              ctx.globalAlpha = 1 - pullOutT;
              drawSlideLayer(prev, pulseScale * (1 - pullOutT * 0.06), 0, 0, 1);
              ctx.restore();
            }

            // Light sheen sweep across the mosaic wall
            if (t > 0.2 && t < 0.68) {
              ctx.save();
              const sheen = ctx.createLinearGradient(sweepX - 180, 0, sweepX + 180, 0);
              sheen.addColorStop(0, 'rgba(255,255,255,0)');
              sheen.addColorStop(0.5, 'rgba(255,244,214,0.16)');
              sheen.addColorStop(1, 'rgba(255,255,255,0)');
              ctx.fillStyle = sheen;
              ctx.fillRect(0, 0, W, H);
              ctx.restore();
            }

            // Active tile dive-in on top of mosaic wall
            if (rects[activeTileIdx] && diveT > 0) {
              const r = rects[activeTileIdx];
              const tx = lerpNum(r.x, 0, diveT);
              const ty = lerpNum(r.y, 0, diveT);
              const tw = lerpNum(r.w, W, diveT);
              const th = lerpNum(r.h, H, diveT);
              const img = imgCacheRef.current.get(active.src);
              const focus = focusCacheRef.current.get(active.src);
              drawCoverInRect(ctx, img, tx, ty, tw, th, focus, effectFilter, 0);
              if (diveT < 0.9) {
                ctx.save();
                ctx.strokeStyle = `rgba(242, 183, 5, ${((1 - diveT) * 0.8).toFixed(2)})`;
                ctx.lineWidth = 3;
                ctx.strokeRect(tx, ty, tw, th);
                ctx.restore();
              }
            }
          }
        } else {
          prevStateRef.current = null;
          drawSlideLayer(active, pulseScale, 0, 0, 1);
        }

        // 5. Color Atmosphere Effects (Dreamy glow, Light Leaks, Film Grain)
        if (curSettings.visualEffect === 'dreamy') {
          ctx.save();
          ctx.fillStyle = 'rgba(255, 232, 204, 0.09)';
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        } else if (curSettings.visualEffect === 'cool') {
          ctx.save();
          ctx.fillStyle = 'rgba(18, 42, 68, 0.14)';
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        } else if (curSettings.visualEffect === 'vintage') {
          ctx.save();
          ctx.fillStyle = 'rgba(112, 74, 34, 0.12)';
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        if (curSettings.lightLeaks) {
          const leakStrength = 0.16 + smoothedBassRef.current * 0.18 + beatFlashRef.current * 0.12;
          const driftX = W * (0.12 + 0.08 * Math.sin(now * 0.55));
          const leak = ctx.createRadialGradient(
            driftX,
            H * 0.18,
            10,
            driftX,
            H * 0.18,
            Math.max(W, H) * 0.65
          );
          leak.addColorStop(0, `rgba(255, 166, 68, ${Math.min(0.42, leakStrength).toFixed(3)})`);
          leak.addColorStop(0.5, `rgba(235, 94, 72, ${(leakStrength * 0.35).toFixed(3)})`);
          leak.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.fillStyle = leak;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
        }

        if (curSettings.filmGrain && grainCanvasRef.current) {
          const pat = ctx.createPattern(grainCanvasRef.current, 'repeat');
          if (pat) {
            ctx.save();
            const gx = Math.floor(Math.random() * 160);
            const gy = Math.floor(Math.random() * 160);
            ctx.translate(-gx, -gy);
            ctx.fillStyle = pat;
            ctx.fillRect(gx, gy, W + gx, H + gy);
            ctx.restore();
          }
        }

        // 6. Subtle beat-reactive exposure bloom & soft vignette
        if (intensity > 0 && beatFlashRef.current > 0.04) {
          const bloomAlpha = beatFlashRef.current * intensity * 0.075;
          ctx.fillStyle = `rgba(255, 240, 200, ${bloomAlpha.toFixed(3)})`;
          ctx.fillRect(0, 0, W, H);
        }

        const vigStrength =
          (curSettings.visualEffect === 'vintage' ? 0.42 : 0.22) +
          smoothedBassRef.current * intensity * 0.12;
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

        // 7. Crisp overlays (drawn AFTER color FX so text & watermark remain clean!)
        drawTopDescription(ctx, W, H, curSettings.description);
        drawWatermarkOverlay(ctx, W, H, curSettings.watermark, watermarkImgRef.current);

        // 8. Refined hairline beat rim glow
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
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const el = containerRef.current as HTMLDivElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };

      if (isFullscreen) {
        setCssFullscreen(false);
        try {
          if (document.fullscreenElement) {
            await document.exitFullscreen();
          } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen();
          }
        } catch {
          // Already exited CSS fallback
        }
        return;
      }

      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else {
          // iPhone Safari & browsers without element fullscreen API
          setCssFullscreen(true);
        }
      } catch {
        // Fallback smoothly to viewport-fit fullscreen (e.g. inside iframes)
        setCssFullscreen(true);
      }
    };

    // Keyboard shortcut: F toggles fit-to-screen fullscreen
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.key.toLowerCase() === 'f') {
          e.preventDefault();
          void handleToggleFullscreen();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    });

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
        className={`overflow-hidden bg-[#050506] flex items-center justify-center select-none ${
          isFullscreen
            ? 'fixed inset-0 z-50 h-dvh w-screen rounded-none border-0'
            : 'relative w-full rounded-xl border border-[#27272A] min-h-[340px] sm:min-h-[420px] lg:h-[540px]'
        }`}
      >
        <div
          className={`relative flex items-center justify-center w-full h-full ${
            !isFullscreen && isPortraitStage ? 'py-3' : ''
          }`}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            onClick={onTogglePlay}
            className={`block cursor-pointer transition-opacity duration-200 ${
              isFullscreen
                ? 'w-full h-full'
                : isPortraitStage
                ? 'h-full max-h-[520px] w-auto rounded-lg'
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
