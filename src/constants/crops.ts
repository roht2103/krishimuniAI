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
  /** Optional validation-set calibrated thresholds for individual classes. */
  classConfidenceThresholds?: Record<string, number>;
  vegetationThreshold: number;
  /** Minimum leaf-colour coverage required inside a live detection box. */
  boxVegetationThreshold: number;
  /** Healthy/background predictions need stronger leaf evidence. */
  healthyBoxVegetationThreshold?: number;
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
    classConfidenceThresholds: {
      // These classes are visually easy to confuse with background texture;
      // keep their default gate slightly more conservative until a field
      // calibration set supplies better values.
      'Leaf Miner': 0.65,
      'Mosaic Virus': 0.64,
      'Spider Mites': 0.68,
    },
    vegetationThreshold: 0.01,
    // Reject boxes over scenery when a real leaf is present elsewhere in the
    // frame. Keep this lower than banana because tomato lesions can be pale.
    boxVegetationThreshold: 0.05,
    healthyBoxVegetationThreshold: 0.30,
  },
  banana: {
    id: 'banana',
    label: 'Banana',
    liveModelAsset: 'banana.tflite',
    instantModelAsset: 'banana.onnx',
    instantModelType: 'onnx',
    classNames: BANANA_DISEASE_CLASSES,
    confidenceThreshold: 0.35,
    classConfidenceThresholds: {
      cordana: 0.42,
      pestalotiopsis: 0.42,
      sigatoka: 0.42,
    },
    vegetationThreshold: 0.03,
    boxVegetationThreshold: 0.20,
    healthyBoxVegetationThreshold: 0.35,
  },
};

export const DEFAULT_CROP: CropId = 'tomato';

export const getCropConfig = (cropId: CropId | undefined | null): CropConfig => (
  cropId != null && cropId in CROP_CONFIGS
    ? CROP_CONFIGS[cropId]
    : CROP_CONFIGS[DEFAULT_CROP]
);
