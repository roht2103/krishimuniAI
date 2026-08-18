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
    outputDims?: readonly number[],
  ): Detection[] {
    const numClasses = classNames.length;
    const minimumChannels = numClasses + 4;
    const secondLast = outputDims != null && outputDims.length >= 3
      ? outputDims[outputDims.length - 2]
      : undefined;
    const last = outputDims != null && outputDims.length >= 3
      ? outputDims[outputDims.length - 1]
      : undefined;
    const channelsFirst = secondLast != null
      && last != null
      && secondLast >= minimumChannels
      && secondLast <= minimumChannels + 2
      && last > secondLast;
    const numElements = channelsFirst
      ? secondLast!
      : last != null && last >= minimumChannels && last <= minimumChannels + 2
        ? last
        : minimumChannels;
    const numAnchors = channelsFirst
      ? last!
      : secondLast ?? outputData.length / numElements;

    if (!Number.isInteger(numAnchors) || numAnchors <= 0) {
      console.error(`[ONNX] Unexpected output shape: ${outputData.length} values`);
      return [];
    }

    const readOutput = (channel: number, anchor: number) => channelsFirst
      ? outputData[channel * numAnchors + anchor]
      : outputData[anchor * numElements + channel];
    const toProbability = (value: number) => (
      value >= 0 && value <= 1 ? value : 1 / (1 + Math.exp(-value))
    );
    const classStart = numElements - numClasses;
    const hasObjectness = classStart === 5;
    const boxes: Detection[] = [];

    for (let anchor = 0; anchor < numAnchors; anchor++) {
      let maxClassConf = 0;
      let classId = -1;

      // Find the class with highest probability for this anchor
      for (let c = 0; c < numClasses; c++) {
        const conf = toProbability(readOutput(classStart + c, anchor));
        if (conf > maxClassConf) {
          maxClassConf = conf;
          classId = c;
        }
      }

      const objectness = hasObjectness ? toProbability(readOutput(4, anchor)) : 1;
      const confidence = maxClassConf * objectness;
      if (confidence >= confidenceThreshold) {
        const rawX = readOutput(0, anchor);
        const rawY = readOutput(1, anchor);
        const rawWidth = Math.abs(readOutput(2, anchor));
        const rawHeight = Math.abs(readOutput(3, anchor));
        const coordinatesAreNormalized = Math.max(rawWidth, rawHeight, Math.abs(rawX), Math.abs(rawY)) <= 1.5;
        const xCenter = rawX * (coordinatesAreNormalized ? 640 : 1);
        const yCenter = rawY * (coordinatesAreNormalized ? 640 : 1);
        const width = rawWidth * (coordinatesAreNormalized ? 640 : 1);
        const height = rawHeight * (coordinatesAreNormalized ? 640 : 1);
        if (!Number.isFinite(xCenter) || !Number.isFinite(yCenter) || width < 2 || height < 2) continue;

        boxes.push({
          classId,
          className: classNames[classId] || 'Unknown',
          confidence,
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
        const iou = this.calculateIOU(box, selectedBox);
        const overlapThreshold = box.classId === selectedBox.classId ? iouThreshold : 0.75;
        if (iou > overlapThreshold) {
          shouldSelect = false;
          break;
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
