import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { CropId, getCropConfig } from '../constants/crops';
import { ImageUtils } from '../utils/ImageUtils';
import { Detection } from '../models/Detection';
import { calculateFrameSeverity, calculateInfectionRatio, FrameSeverity } from '../utils/severityEstimation';

export class OnnxInferenceService {
  private static sessions = new Map<CropId, InferenceSession>();
  private static initializing = new Map<CropId, boolean>();

  private static async copyModelAsset(modelName: string, modelPath: string, forceRefresh = false): Promise<void> {
    if (forceRefresh) {
      await RNFS.unlink(modelPath).catch(() => undefined);
    }

    const exists = await RNFS.exists(modelPath);
    if (!exists) {
      await RNFS.copyFileAssets(modelName, modelPath);
    }
  }

  /**
   * Initializes the ONNX session. Ensures it only loads once.
   */
  static async initialize(cropId: CropId = 'tomato'): Promise<void> {
    if (this.sessions.has(cropId) || this.initializing.get(cropId)) return;
    this.initializing.set(cropId, true);

    const crop = getCropConfig(cropId);

    try {
      const modelName = crop.instantModelAsset;
      let modelPath = `${RNFS.DocumentDirectoryPath}/${modelName}`;

      if (Platform.OS === 'android') {
        await this.copyModelAsset(modelName, modelPath, cropId === 'banana');
      }

      let session: InferenceSession;
      try {
        session = await InferenceSession.create(modelPath);
      } catch (initialError) {
        if (Platform.OS === 'android') {
          await this.copyModelAsset(modelName, modelPath, true);
          session = await InferenceSession.create(modelPath);
        } else {
          throw initialError;
        }
      }
      this.sessions.set(cropId, session);
      console.log(`${crop.label} ONNX model loaded successfully.`);
    } catch (error) {
      console.error('Failed to load ONNX model:', error);
      throw error;
    } finally {
      this.initializing.set(cropId, false);
    }
  }

  /**
   * Orchestrates the full detection pipeline.
   */
  static async detect(imageUri: string, cropId: CropId = 'tomato'): Promise<{ detections: Detection[]; inferenceTime: number; severity: FrameSeverity }> {
    await this.initialize(cropId);

    const crop = getCropConfig(cropId);
    const session = this.sessions.get(cropId);
    if (!session) {
      throw new Error('ONNX Session not initialized.');
    }

    try {
      const float32Data = await ImageUtils.preprocess(imageUri);
      const tensor = new Tensor('float32', float32Data, [1, 3, 640, 640]);

      const start = Date.now();
      const feeds: Record<string, Tensor> = {};
      feeds[session.inputNames[0]] = tensor;
      const outputData = await session.run(feeds);
      const inferenceTime = Date.now() - start;

      const outputTensor = outputData[session.outputNames[0]];
      const detections = ImageUtils.processOutput(
        outputTensor.data as Float32Array,
        crop.classNames,
        0.25,
        0.45,
        outputTensor.dims,
      )
        .filter(detection => detection.confidence >= (
          crop.classConfidenceThresholds?.[detection.className] ?? crop.confidenceThreshold
        ));
      const detectionsWithSeverity = detections.map(detection => ({
        ...detection,
        infectionRatio: calculateInfectionRatio(
          { data: float32Data, width: 640, height: 640 },
          detection,
        ),
      }));
      const severity = calculateFrameSeverity(detectionsWithSeverity);
      
      return { detections: detectionsWithSeverity, inferenceTime, severity };
    } catch (error) {
      console.error('Inference error:', error);
      throw error;
    }
  }
}
