import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { ImageUtils } from '../utils/ImageUtils';
import { Detection } from '../models/Detection';

export class OnnxInferenceService {
  private static session: InferenceSession | null = null;
  private static isInitializing = false;

  /**
   * Initializes the ONNX session. Ensures it only loads once.
   */
  static async initialize(): Promise<void> {
    if (this.session || this.isInitializing) return;
    this.isInitializing = true;

    try {
      // In a real scenario, the model might be in Android assets, which needs copying.
      // For this implementation, we assume best.onnx is located in the Document Directory.
      // E.g., user places it at `RNFS.DocumentDirectoryPath + '/best.onnx'`
      
      const modelName = 'best.onnx';
      let modelPath = `${RNFS.DocumentDirectoryPath}/${modelName}`;

      // (Optional) Copy from Android assets to Document Directory if not exists
      if (Platform.OS === 'android') {
        const exists = await RNFS.exists(modelPath);
        if (!exists) {
          // Attempt to copy from assets folder if it was bundled
          try {
            await RNFS.copyFileAssets(modelName, modelPath);
          } catch (e) {
            console.warn("Could not copy from assets. Provide model at:", modelPath);
          }
        }
      }

      this.session = await InferenceSession.create(modelPath);
      console.log('ONNX Model Loaded Successfully.');
    } catch (error) {
      console.error('Failed to load ONNX model:', error);
      throw error;
    } finally {
      this.isInitializing = false;
    }
  }

  /**
   * Orchestrates the full detection pipeline.
   */
  static async detect(imageUri: string): Promise<{ detections: Detection[]; inferenceTime: number }> {
    await this.initialize();

    if (!this.session) {
      throw new Error('ONNX Session not initialized.');
    }

    try {
      // 1. Preprocess
      const float32Data = await ImageUtils.preprocess(imageUri);
      const tensor = new Tensor('float32', float32Data, [1, 3, 640, 640]);

      // 2. Run Inference
      const start = Date.now();
      const feeds: Record<string, Tensor> = {};
      feeds[this.session.inputNames[0]] = tensor;
      const outputData = await this.session.run(feeds);
      const inferenceTime = Date.now() - start;

      // 3. Postprocess
      const outputTensor = outputData[this.session.outputNames[0]];
      const detections = ImageUtils.processOutput(outputTensor.data as Float32Array);

      // We explicitly free the tensors to prevent memory leaks if possible,
      // but ONNX RN handles JS garbage collection mostly.
      
      return { detections, inferenceTime };
    } catch (error) {
      console.error('Inference error:', error);
      throw error;
    }
  }
}
