import { Orientation, SideColor } from './fen.js';

export interface BoardBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RecognitionOptions {
  /** Whether the input image is already cropped tightly to the board (e.g., Select Area). */
  preCropped?: boolean;
  /** Default side to move to embed into the full FEN. */
  defaultTurn?: SideColor;
  /** Optional hint for board orientation if known. */
  orientation?: Orientation;
}

export interface RecognitionResult {
  /** Piece placement part of FEN (e.g., "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"). */
  placement: string;
  /** Full normalized 6-field FEN. */
  fen: string;
  /** Estimated board orientation (which color is at the bottom). */
  orientation: Orientation;
  /** Confidence score in [0, 1]. */
  confidence: number;
  /** Detected bounding box in source image pixel coordinates, if available. */
  bbox?: BoardBoundingBox;
  /** Processing time in milliseconds. */
  elapsedMs: number;
  /** Recognizer backend identifier (e.g. "fenshot-onnx-v2"). */
  engine: string;
}

export interface ImageInput {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

/**
 * Platform-agnostic recognition contract implemented by:
 * - Web / Chrome Extension: onnxruntime-web + @scoriiu/fenshot
 * - iOS (planned): ONNX Runtime Mobile / CoreML + Vision rectangle detector
 */
export interface BoardRecognizer {
  readonly id: string;
  init(): Promise<void>;
  recognize(image: ImageInput, options?: RecognitionOptions): Promise<RecognitionResult>;
}
