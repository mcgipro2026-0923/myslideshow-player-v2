import type { FocusPoint } from '../types/studio';

interface FaceDetectorResult {
  boundingBox: DOMRectReadOnly;
}

interface NativeFaceDetector {
  detect(image: HTMLImageElement): Promise<FaceDetectorResult[]>;
}

declare global {
  interface Window {
    FaceDetector?: new (options?: {
      maxDetectedFaces?: number;
      fastMode?: boolean;
    }) => NativeFaceDetector;
  }
}

let cachedDetector: NativeFaceDetector | null | undefined;

function getNativeFaceDetector(): NativeFaceDetector | null {
  if (cachedDetector !== undefined) return cachedDetector;
  try {
    if (typeof window !== 'undefined' && typeof window.FaceDetector === 'function') {
      cachedDetector = new window.FaceDetector({
        maxDetectedFaces: 12,
        fastMode: true,
      });
    } else {
      cachedDetector = null;
    }
  } catch {
    cachedDetector = null;
  }
  return cachedDetector;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Fallback skin-tone + contrast saliency detector that works in every browser
 * when native FaceDetector is unavailable. Biases naturally toward upper-center
 * rule-of-thirds portrait regions so heads/faces keep generous headroom.
 */
function detectSaliencyFocus(img: HTMLImageElement): FocusPoint {
  const iw = img.naturalWidth || 1600;
  const ih = img.naturalHeight || 900;
  const isPortrait = ih > iw * 1.05;

  try {
    const sampleW = 128;
    const sampleH = Math.max(64, Math.min(192, Math.round((ih / iw) * sampleW)));
    const off = document.createElement('canvas');
    off.width = sampleW;
    off.height = sampleH;
    const ctx = off.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return createDefaultFocus(isPortrait);
    }

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

    // Build skin + luminance contrast map
    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    const scores = new Float32Array(sampleW * sampleH);
    let maxScore = 0;

    for (let y = 1; y < sampleH - 1; y++) {
      const ny = y / sampleH;
      // Portrait-aware vertical prior (strongest around upper 14%..58% of frame)
      const yPrior = isPortrait
        ? ny < 0.08
          ? 0.25
          : ny < 0.52
          ? 1.35
          : ny < 0.72
          ? 0.75
          : 0.2
        : ny < 0.08
        ? 0.45
        : ny < 0.62
        ? 1.2
        : 0.45;

      for (let x = 1; x < sampleW - 1; x++) {
        const idx = (y * sampleW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // YCbCr skin likelihood (broad inclusive range for diverse skin tones)
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        const isSkinTone =
          luma > 42 &&
          luma < 245 &&
          cb >= 76 &&
          cb <= 129 &&
          cr >= 132 &&
          cr <= 176 &&
          r > g * 0.92 &&
          r > b * 1.04;

        // Local edge contrast magnitude (helps catch eyes, glasses, hairlines)
        const idxRight = idx + 4;
        const idxDown = idx + sampleW * 4;
        const edge =
          Math.abs(r - data[idxRight]) +
          Math.abs(g - data[idxRight + 1]) +
          Math.abs(r - data[idxDown]) +
          Math.abs(g - data[idxDown + 1]);
        const normEdge = Math.min(1, edge / 220);

        const nx = x / sampleW;
        // Mild horizontal center preference so corner clutter doesn't pull frame
        const xPrior = 0.7 + 0.35 * (1 - Math.abs(nx - 0.5) * 1.6);

        const skinBonus = isSkinTone ? 2.4 : 0.0;
        const score = (skinBonus + normEdge * 0.75) * yPrior * Math.max(0.25, xPrior);

        const cellIdx = y * sampleW + x;
        scores[cellIdx] = score;
        if (score > maxScore) maxScore = score;
      }
    }

    if (maxScore < 0.8) {
      return createDefaultFocus(isPortrait);
    }

    // Keep pixels above strong threshold to approximate face/subject bounds
    const thresh = maxScore * 0.58;
    let minX = sampleW;
    let maxX = 0;
    let minY = sampleH;
    let maxY = 0;
    let hitCount = 0;

    for (let y = 1; y < sampleH - 1; y++) {
      for (let x = 1; x < sampleW - 1; x++) {
        const s = scores[y * sampleW + x];
        if (s >= thresh) {
          sumW += s;
          sumX += x * s;
          sumY += y * s;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          hitCount++;
        }
      }
    }

    if (hitCount < 10 || sumW <= 0) {
      return createDefaultFocus(isPortrait);
    }

    const rawCx = sumX / sumW / sampleW;
    const rawCy = sumY / sumW / sampleH;

    // Pad bounding region gently for headroom and shoulders
    const boxMinX = clamp01(minX / sampleW - 0.04);
    const boxMaxX = clamp01(maxX / sampleW + 0.04);
    const boxMinY = clamp01(minY / sampleH - 0.08);
    const boxMaxY = clamp01(maxY / sampleH + 0.06);

    // Subtle upward headroom bias for detected faces/portraits
    const biasedCy = clamp01(Math.min(rawCy, isPortrait ? 0.34 : 0.44));

    // Confidence grows when skin/saliency cluster is concentrated, not flat noise
    const spreadRatio = hitCount / (sampleW * sampleH);
    const confidence = spreadRatio > 0.01 && spreadRatio < 0.38 ? 0.72 : 0.45;

    return {
      cx: clamp01(rawCx),
      cy: biasedCy,
      minX: boxMinX,
      maxX: boxMaxX,
      minY: boxMinY,
      maxY: boxMaxY,
      faceCount: spreadRatio > 0.015 && spreadRatio < 0.28 ? 1 : 0,
      confidence,
      source: 'saliency',
    };
  } catch {
    return createDefaultFocus(isPortrait);
  }
}

export function createDefaultFocus(isPortrait = false): FocusPoint {
  return {
    cx: 0.5,
    cy: isPortrait ? 0.26 : 0.38,
    minX: 0.22,
    maxX: 0.78,
    minY: isPortrait ? 0.06 : 0.14,
    maxY: isPortrait ? 0.62 : 0.76,
    faceCount: 0,
    confidence: 0.2,
    source: 'portrait-bias',
  };
}

/**
 * Analyzes an HTMLImageElement to find all face bounding boxes (via native
 * FaceDetector when supported) or falls back to a fast skin-tone & saliency
 * analyzer with portrait headroom bias.
 */
export async function analyzeImageFocus(img: HTMLImageElement): Promise<FocusPoint> {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (!iw || !ih) {
    return createDefaultFocus(false);
  }
  const isPortrait = ih > iw * 1.05;

  const detector = getNativeFaceDetector();
  if (detector) {
    try {
      const faces = await detector.detect(img);
      if (faces && faces.length > 0) {
        let minX = 1;
        let maxX = 0;
        let minY = 1;
        let maxY = 0;
        let sumX = 0;
        let sumY = 0;
        let sumArea = 0;

        for (const f of faces) {
          const b = f.boundingBox;
          const x0 = clamp01(b.left / iw);
          const x1 = clamp01(b.right / iw);
          const y0 = clamp01(b.top / ih);
          const y1 = clamp01(b.bottom / ih);
          const boxW = Math.max(0.01, x1 - x0);
          const boxH = Math.max(0.01, y1 - y0);

          // Generous professional headroom above forehead (+38% of face height)
          // and chin/shoulder room below (+30% of face height)
          const padTop = boxH * 0.38;
          const padBottom = boxH * 0.32;
          const padSide = boxW * 0.28;

          minX = Math.min(minX, clamp01(x0 - padSide));
          maxX = Math.max(maxX, clamp01(x1 + padSide));
          minY = Math.min(minY, clamp01(y0 - padTop));
          maxY = Math.max(maxY, clamp01(y1 + padBottom));

          const area = boxW * boxH;
          sumX += ((x0 + x1) / 2) * area;
          sumY += ((y0 + y1) / 2) * area;
          sumArea += area;
        }

        const cx = sumArea > 0 ? clamp01(sumX / sumArea) : clamp01((minX + maxX) / 2);
        const cy = sumArea > 0 ? clamp01(sumY / sumArea) : clamp01((minY + maxY) / 2);

        return {
          cx,
          cy: clamp01(Math.min(cy, (minY + maxY) / 2)),
          minX,
          maxX,
          minY,
          maxY,
          faceCount: faces.length,
          confidence: 0.98,
          source: 'face-api',
        };
      }
    } catch {
      // Fall through cleanly to saliency analyzer
    }
  }

  // Fallback for browsers without native FaceDetector or images without frontal faces
  const saliency = detectSaliencyFocus(img);
  if (saliency.source === 'portrait-bias') {
    return createDefaultFocus(isPortrait);
  }
  return saliency;
}
