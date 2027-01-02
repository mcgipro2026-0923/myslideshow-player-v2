import type {
  AnimationStyle,
  ConcreteTransition,
  KenBurnsMotion,
  SlideItem,
  TransitionStyle,
} from '../types/studio';
import coastGoldenImg from '../assets/images/sample_coast_golden_1798365271186.jpg';
import manilaRainImg from '../assets/images/sample_manila_rain_1798365272366.jpg';
import coffeeMorningImg from '../assets/images/sample_coffee_morning_1798365272729.jpg';
import mountainMistImg from '../assets/images/sample_mountain_mist_1798365273666.jpg';
import nightLightsImg from '../assets/images/sample_night_lights_1798365273570.jpg';

export const SAMPLE_SLIDES: SlideItem[] = [
  {
    id: 'sample-coast',
    src: coastGoldenImg,
    name: 'Golden Hour Coastline',
    isSample: true,
  },
  {
    id: 'sample-rain',
    src: manilaRainImg,
    name: 'Blue Hour Rain',
    isSample: true,
  },
  {
    id: 'sample-coffee',
    src: coffeeMorningImg,
    name: 'Morning Coffee Journal',
    isSample: true,
  },
  {
    id: 'sample-mountain',
    src: mountainMistImg,
    name: 'Emerald Mountain Mist',
    isSample: true,
  },
  {
    id: 'sample-night',
    src: nightLightsImg,
    name: 'Patio String Lights',
    isSample: true,
  },
];

export const CONCRETE_TRANSITIONS: ConcreteTransition[] = [
  'crossfade',
  'zoom',
  'slide',
  'dissolve',
  'wipe',
  'pushup',
  'iris',
  'split',
  'blurfade',
  'rotatezoom',
  'flash',
  'collage',
  'polaroid',
  'filmstrip',
  'mosaic',
  'flip',
  'diamond',
  'curtain',
  'blinds',
  'spin',
];

export function shuffleSlides<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickNextTransition(
  setting: TransitionStyle,
  lastTransition?: ConcreteTransition
): ConcreteTransition {
  if (setting !== 'random') {
    return setting;
  }
  const pool = lastTransition
    ? CONCRETE_TRANSITIONS.filter((t) => t !== lastTransition)
    : CONCRETE_TRANSITIONS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function generateKenBurnsMotion(
  enabled: boolean,
  seedOffset = 0,
  style: AnimationStyle = 'random'
): KenBurnsMotion {
  if (!enabled || style === 'still') {
    return {
      startScale: 1.0,
      endScale: 1.0,
      startX: 0,
      endX: 0,
      startY: 0,
      endY: 0,
      rotationDeg: 0,
    };
  }

  let effectiveStyle: AnimationStyle = style;
  if (style === 'random') {
    const options: Exclude<AnimationStyle, 'random' | 'still'>[] = [
      'zoom',
      'pan',
      'tilt',
      'bounce',
    ];
    effectiveStyle =
      options[Math.floor((Math.random() + seedOffset) * options.length) % options.length];
  }

  const subtleZoomIn = 1.02 + Math.random() * 0.025;
  const deeperZoom = 1.08 + Math.random() * 0.035;
  const pan = 0.35 + Math.random() * 0.25;
  const dir = Math.random() > 0.5 ? 1 : -1;

  if (effectiveStyle === 'zoom') {
    return dir > 0
      ? {
          startScale: subtleZoomIn,
          endScale: deeperZoom,
          startX: 0,
          endX: 0,
          startY: 0.05,
          endY: -0.05,
          rotationDeg: 0,
        }
      : {
          startScale: deeperZoom,
          endScale: subtleZoomIn,
          startX: 0,
          endX: 0,
          startY: -0.05,
          endY: 0.05,
          rotationDeg: 0,
        };
  }

  if (effectiveStyle === 'pan') {
    const horizontal = Math.random() > 0.35;
    if (horizontal) {
      return {
        startScale: 1.07,
        endScale: 1.07,
        startX: -pan * dir,
        endX: pan * dir,
        startY: 0,
        endY: 0,
        rotationDeg: 0,
      };
    }
    return {
      startScale: 1.07,
      endScale: 1.07,
      startX: 0,
      endX: 0,
      startY: pan * 0.55 * dir,
      endY: -pan * 0.55 * dir,
      rotationDeg: 0,
    };
  }

  if (effectiveStyle === 'tilt') {
    return {
      startScale: 1.06,
      endScale: 1.11,
      startX: -pan * 0.35 * dir,
      endX: pan * 0.35 * dir,
      startY: 0.08 * dir,
      endY: -0.08 * dir,
      rotationDeg: dir * 1.4,
    };
  }

  // 'bounce' (steady slight zoom base; rhythmic bounce applied live from bass energy!)
  return {
    startScale: 1.03,
    endScale: 1.06,
    startX: -0.1 * dir,
    endX: 0.1 * dir,
    startY: 0,
    endY: 0,
    rotationDeg: 0,
  };
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutQuart(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 4);
}
