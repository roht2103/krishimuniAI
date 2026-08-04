import { DISEASE_CLASSES } from './classes';

export type CropId = 'tomato' | 'banana';

export interface CropConfig {
  id: CropId;
  label: string;
  liveModelAsset: string;
  instantModelAsset: string;
  instantModelType: 'onnx' | 'tflite';
  classNames: string[];
  /** Live models can have different calibration from one crop to another. */
  confidenceThreshold: number;
  vegetationThreshold: number;
  /** Minimum leaf-colour coverage required inside a live detection box. */
  boxVegetationThreshold: number;
}

const BANANA_DISEASE_CLASSES = ['cordana', 'healthy', 'pestalotiopsis', 'sigatoka'];

export const CROP_CONFIGS: Record<CropId, CropConfig> = {
  tomato: {
    id: 'tomato',
    label: 'Tomato',
    liveModelAsset: 'best.tflite',
    instantModelAsset: 'best.onnx',
    instantModelType: 'onnx',
    classNames: DISEASE_CLASSES,
    confidenceThreshold: 0.60,
    vegetationThreshold: 0.01,
    boxVegetationThreshold: 0,
  },
  banana: {
    id: 'banana',
    label: 'Banana',
    liveModelAsset: 'banana.tflite',
    instantModelAsset: 'banana.onnx',
    instantModelType: 'onnx',
    classNames: BANANA_DISEASE_CLASSES,
    confidenceThreshold: 0.35,
    vegetationThreshold: 0.03,
    boxVegetationThreshold: 0.20,
  },
};

export const DEFAULT_CROP: CropId = 'tomato';

export const getCropConfig = (cropId: CropId | undefined | null): CropConfig => (
  cropId != null && cropId in CROP_CONFIGS
    ? CROP_CONFIGS[cropId]
    : CROP_CONFIGS[DEFAULT_CROP]
);
