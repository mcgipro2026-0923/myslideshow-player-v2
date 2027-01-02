export type TransitionStyle =
  | 'random'
  | 'crossfade'
  | 'zoom'
  | 'slide'
  | 'dissolve'
  | 'wipe'
  | 'pushup'
  | 'iris'
  | 'split'
  | 'blurfade'
  | 'rotatezoom'
  | 'flash'
  | 'collage'
  | 'polaroid'
  | 'filmstrip'
  | 'mosaic'
  | 'flip'
  | 'diamond'
  | 'curtain'
  | 'blinds'
  | 'spin';

export type ConcreteTransition = Exclude<TransitionStyle, 'random'>;

export type AnimationStyle =
  | 'random'
  | 'zoom'
  | 'pan'
  | 'bounce'
  | 'tilt'
  | 'still';

export type VisualEffect =
  | 'none'
  | 'warm'
  | 'bw'
  | 'cool'
  | 'vintage'
  | 'dreamy'
  | 'vivid';

export type SyncMode = 'beat' | 'smooth' | 'dynamic';

export type AspectRatioPreset = '16:9' | '9:16' | '4:5' | '1:1';

export type FitMode = 'smart' | 'blur' | 'cover';

export type FocusAnchorPreset = 'auto' | 'top' | 'center';

export type DescriptionStyle = 'clean' | 'softbox' | 'minimal';

export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'center';

export type WatermarkSize = 'sm' | 'md' | 'lg';

export interface DescriptionConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  style: DescriptionStyle;
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  imageSrc: string | null;
  position: WatermarkPosition;
  opacity: number; // 0.15..1
  size: WatermarkSize;
}

export interface FocusPoint {
  cx: number; // 0..1 normalized horizontal focus center
  cy: number; // 0..1 normalized vertical focus center
  minX: number; // 0..1 safe subject/face bounding box left
  maxX: number; // 0..1 safe subject/face bounding box right
  minY: number; // 0..1 safe subject/face bounding box top (includes headroom)
  maxY: number; // 0..1 safe subject/face bounding box bottom (includes chin/shoulders)
  faceCount: number;
  confidence: number; // 0..1
  source: 'face-api' | 'saliency' | 'portrait-bias';
}

export interface SlideItem {
  id: string;
  src: string;
  name: string;
  isSample?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  focus?: FocusPoint;
}

export interface KenBurnsMotion {
  startScale: number;
  endScale: number;
  startX: number; // -1 to 1 fraction of overflow pan
  endX: number;
  startY: number;
  endY: number;
  rotationDeg: number;
}

export interface AudioTrackMeta {
  name: string;
  duration: number;
  bpm: number;
  isDemo: boolean;
  sourceType: 'demo' | 'audio' | 'video';
  beatTimes: number[];
  waveform: number[];
  fileSizeBytes?: number;
}

export interface AudioAnalysisFrame {
  bass: number; // 0..1 normalized low-end energy
  mid: number; // 0..1 normalized mid energy
  overall: number; // 0..1 normalized rms
  beatHit: boolean;
}

export interface StudioSettings {
  syncMode: SyncMode;
  beatsPerSlide: 1 | 2 | 4 | 8;
  secondsPerSlide: number;
  transition: TransitionStyle;
  transitionDuration: number; // seconds
  animationStyle: AnimationStyle;
  visualEffect: VisualEffect;
  filmGrain: boolean;
  lightLeaks: boolean;
  beatIntensity: number; // 0..1
  aspectRatio: AspectRatioPreset;
  fitMode: FitMode;
  focusAnchor: FocusAnchorPreset;
  autoShuffleLoop: boolean;
  kenBurnsEnabled: boolean;
  description: DescriptionConfig;
  watermark: WatermarkConfig;
}

export interface ExportState {
  status: 'idle' | 'recording' | 'processing' | 'done' | 'error';
  progress: number; // 0..1
  errorMessage?: string;
  downloadUrl?: string;
  fileName?: string;
}

export const ASPECT_DIMENSIONS: Record<
  AspectRatioPreset,
  { width: number; height: number; label: string; cssClass: string }
> = {
  '16:9': { width: 1280, height: 720, label: '16:9', cssClass: 'aspect-video' },
  '9:16': { width: 720, height: 1280, label: '9:16', cssClass: 'aspect-[9/16]' },
  '4:5': { width: 960, height: 1200, label: '4:5', cssClass: 'aspect-[4/5]' },
  '1:1': { width: 1024, height: 1024, label: '1:1', cssClass: 'aspect-square' },
};
