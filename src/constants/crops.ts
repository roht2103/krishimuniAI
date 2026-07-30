import { DISEASE_CLASSES } from './classes';

export type CropId = 'tomato' | 'banana';

export interface CropConfig {
  id: CropId;
  label: string;
  liveModelAsset: string;
  instantModelAsset: string;
  instantModelType: 'onnx' | 'tflite';
  classNames: string[];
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
  },
  banana: {
    id: 'banana',
    label: 'Banana',
    liveModelAsset: 'banana.tflite',
    instantModelAsset: 'banana.onnx',
    instantModelType: 'onnx',
    classNames: BANANA_DISEASE_CLASSES,
  },
};

export const DEFAULT_CROP: CropId = 'tomato';

export const getCropConfig = (cropId: CropId | undefined | null): CropConfig => (
  cropId != null && cropId in CROP_CONFIGS
    ? CROP_CONFIGS[cropId]
    : CROP_CONFIGS[DEFAULT_CROP]
);