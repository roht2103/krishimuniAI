import RNFS from 'react-native-fs';
import ImageResizer from '@bam.tech/react-native-image-resizer';
import jpeg from 'jpeg-js';
import { Buffer } from 'buffer';
import { Detection } from '../models/Detection';
import { DISEASE_CLASSES } from '../constants/classes';

export class ImageUtils {
  /**
   * Resizes an image to 640x640, decodes it, normalizes it, and builds a Float32Array tensor [1, 3, 640, 640].
   */
  static async preprocess(imageUri: string): Promise<Float32Array> {
    // 1. Resize Image
    const resizedImage = await ImageResizer.createResizedImage(
      imageUri,
      640,
      640,
      'JPEG',
      100,
      0,
      undefined,
      false,
      { mode: 'stretch' }
    );

    // 2. Read as Base64
    const base64Str = await RNFS.readFile(resizedImage.uri, 'base64');
    
    // 3. Decode JPEG to RGBA array
    const rawImageData = jpeg.decode(Buffer.from(base64Str, 'base64'), { useTArray: true });
    const { width, height, data } = rawImageData;
    
    // 4. Convert to Float32Array and Normalize to 0.0 - 1.0 (RGB channels only)
    // YOLO expects [1, 3, 640, 640] layout (NCHW)
    const float32Data = new Float32Array(3 * width * height);
    
    const channelSize = width * height;
    
    for (let i = 0; i < channelSize; i++) {
      // data is RGBA layout: R G B A R G B A ...
      // float32Data is planar: RRR... GGG... BBB...
      float32Data[i] = data[i * 4] / 255.0;                   // R
      float32Data[i + channelSize] = data[i * 4 + 1] / 255.0; // G
      float32Data[i + channelSize * 2] = data[i * 4 + 2] / 255.0; // B
    }

    return float32Data;
  }

  /**
   * Builds an interleaved RGB tensor for TFLite models that expect NHWC input.
   */
  static async preprocessTflite(imageUri: string): Promise<Float32Array> {
    const resizedImage = await ImageResizer.createResizedImage(
      imageUri,
      640,
      640,
      'JPEG',
      100,
      0,
      undefined,
      false,
      { mode: 'stretch' },
    );

    const base64Str = await RNFS.readFile(resizedImage.uri, 'base64');
    const rawImageData = jpeg.decode(Buffer.from(base64Str, 'base64'), { useTArray: true });
    const { width, height, data } = rawImageData;
    const float32Data = new Float32Array(width * height * 3);

    for (let i = 0; i < width * height; i += 1) {
      const sourceOffset = i * 4;
      const destinationOffset = i * 3;
      float32Data[destinationOffset] = data[sourceOffset] / 255.0;
      float32Data[destinationOffset + 1] = data[sourceOffset + 1] / 255.0;
      float32Data[destinationOffset + 2] = data[sourceOffset + 2] / 255.0;
    }

    return float32Data;
  }

  /**
   * Parses YOLOv8 tensor output and applies NMS.
   * Expected YOLOv8 output shape: [1, num_classes + 4, 8400]
   */
  static processOutput(
    outputData: Float32Array,
    classNames: string[] = DISEASE_CLASSES,
    confidenceThreshold = 0.25,
    iouThreshold = 0.45,
  ): Detection[] {
    const numClasses = classNames.length;
    const numElements = numClasses + 4;
    const numAnchors = outputData.length / numElements;

    let boxes: Detection[] = [];

    // YOLOv8 output is usually transposed [1, 4 + classes, 8400]
    // So outputData[anchor_index * numElements + class_offset] if NWC
    // Wait, usually ONNX output is flat. Let's assume shape [1, numElements, 8400]
    // i.e., elements are grouped by feature (x, y, w, h, c1, c2...), then anchor.
    // Let's extract them correctly.
    for (let anchor = 0; anchor < numAnchors; anchor++) {
      let maxClassConf = 0;
      let classId = -1;

      // Find the class with highest probability for this anchor
      for (let c = 0; c < numClasses; c++) {
        const conf = outputData[(4 + c) * numAnchors + anchor];
        if (conf > maxClassConf) {
          maxClassConf = conf;
          classId = c;
        }
      }

      if (maxClassConf >= confidenceThreshold) {
        const xCenter = outputData[0 * numAnchors + anchor];
        const yCenter = outputData[1 * numAnchors + anchor];
        const width = outputData[2 * numAnchors + anchor];
        const height = outputData[3 * numAnchors + anchor];

        boxes.push({
          classId,
          className: classNames[classId] || 'Unknown',
          confidence: maxClassConf,
          x: xCenter - width / 2, // Convert center to top-left x
          y: yCenter - height / 2, // Convert center to top-left y
          width,
          height,
          w: width,
          h: height,
        });
      }
    }

    return this.nonMaxSuppression(boxes, iouThreshold);
  }

  /**
   * Standard Non-Maximum Suppression (NMS)
   */
  private static nonMaxSuppression(boxes: Detection[], iouThreshold: number): Detection[] {
    boxes.sort((a, b) => b.confidence - a.confidence);
    const selected: Detection[] = [];

    for (const box of boxes) {
      let shouldSelect = true;
      for (const selectedBox of selected) {
        if (box.classId === selectedBox.classId) {
          const iou = this.calculateIOU(box, selectedBox);
          if (iou > iouThreshold) {
            shouldSelect = false;
            break;
          }
        }
      }
      if (shouldSelect) {
        selected.push(box);
      }
    }

    return selected;
  }

  private static calculateIOU(box1: Detection, box2: Detection): number {
    const xA = Math.max(box1.x, box2.x);
    const yA = Math.max(box1.y, box2.y);
    const xB = Math.min(box1.x + box1.width, box2.x + box2.width);
    const yB = Math.min(box1.y + box1.height, box2.y + box2.height);

    const interArea = Math.max(0, xB - xA) * Math.max(0, yB - yA);
    const box1Area = box1.width * box1.height;
    const box2Area = box2.width * box2.height;

    return interArea / (box1Area + box2Area - interArea);
  }
}
