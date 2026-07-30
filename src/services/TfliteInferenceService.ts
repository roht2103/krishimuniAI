import { loadTensorflowModel } from 'react-native-fast-tflite';
import type { TfliteModel } from 'react-native-fast-tflite';
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { CropId, getCropConfig } from '../constants/crops';
import { Detection } from '../models/Detection';
import { ImageUtils } from '../utils/ImageUtils';
import { parseYoloTFLiteOutput } from '../utils/tflitePostprocess';

const modelCache = new Map<CropId, Promise<TfliteModel>>();

const loadModel = (cropId: CropId): Promise<TfliteModel> => {
  const cached = modelCache.get(cropId);
  if (cached != null) return cached;

  const crop = getCropConfig(cropId);
  const loadPromise = (async () => {
    let source: number | { url: string };
    if (Platform.OS === 'android') {
      const localPath = `${RNFS.CachesDirectoryPath}/${crop.instantModelAsset}`;
      if (!(await RNFS.exists(localPath))) {
        try {
          await RNFS.copyFileAssets(crop.instantModelAsset, localPath);
        } catch (error) {
          if (cropId === 'banana') {
            throw error;
          }
        }
      }
      source = { url: `file://${localPath}` };
    } else if (cropId === 'banana') {
      throw new Error('Banana instant detection is currently supported on Android only.');
    } else {
      source = require('../assets/best.tflite');
    }

    return loadTensorflowModel(source, []);
  })();

  modelCache.set(cropId, loadPromise);
  return loadPromise;
};

export class TfliteInferenceService {
  static async initialize(cropId: CropId): Promise<void> {
    await loadModel(cropId);
  }

  static async detect(imageUri: string, cropId: CropId): Promise<{ detections: Detection[]; inferenceTime: number }> {
    const crop = getCropConfig(cropId);
    const model = await loadModel(cropId);
    const inputData = await ImageUtils.preprocessTflite(imageUri);
    const inputBuffer = new Uint8Array(
      inputData.buffer,
      inputData.byteOffset,
      inputData.byteLength,
    ).slice().buffer as ArrayBuffer;

    const start = Date.now();

    const outputs = model.runSync([inputBuffer]);
    const inferenceTime = Date.now() - start;
    if (outputs.length === 0) {
      return { detections: [], inferenceTime };
    }

    const output = new Float32Array(outputs[0]);
    const detections = parseYoloTFLiteOutput(output, crop.classNames);
    return { detections, inferenceTime };
  }
}