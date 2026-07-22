import { useCallback, useEffect, useRef, useState } from 'react';
import { useFrameOutput } from 'react-native-vision-camera';
import type { Frame } from 'react-native-vision-camera';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { runOnJS } from 'react-native-worklets';
import { Detection } from '../utils/tflitePostprocess';

const CLASS_NAMES = [
  'Early Blight', 'Healthy', 'Late Blight', 'Leaf Miner',
  'Leaf Mold', 'Mosaic Virus', 'Septoria', 'Spider Mites',
  'Yellow Leaf Curl Virus',
];
const NUM_CLASSES = CLASS_NAMES.length;
const CONF_THRESHOLD = 0.25;
const MODEL_WIDTH = 640;
const MODEL_HEIGHT = 640;
const MODEL_RESOLUTION = { width: MODEL_WIDTH, height: MODEL_HEIGHT };

export const useTFLiteDetector = () => {
  const [detections, setDetections] = useState<Detection[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [debugInfo, setDebugInfo] = useState('Loading model...');
  const [metrics, setMetrics] = useState({ fps: 0, inferenceTime: 0 });
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(Date.now());

  const tensorflow = useTensorflowModel(require('../assets/best.tflite'), []);
  const model = tensorflow.state === 'loaded' ? tensorflow.model : undefined;

  useEffect(() => {
    if (tensorflow.state === 'loading') {
      setDebugInfo('Loading model...');
      return;
    }

    if (tensorflow.state === 'error') {
      setDebugInfo(`Model load ERROR: ${tensorflow.error.message}`);
      return;
    }

    const inputInfo = tensorflow.model.inputs
      .map(tensor => `${tensor.name}[${tensor.shape.join(',')}]${tensor.dataType}`)
      .join('; ');
    const outputInfo = tensorflow.model.outputs
      .map(tensor => `${tensor.name}[${tensor.shape.join(',')}]${tensor.dataType}`)
      .join('; ');
    setDebugInfo(`Model loaded!\nIN: ${inputInfo}\nOUT: ${outputInfo}\nCamera resizer: Custom Safe JS Resizer`);
  }, [tensorflow]);

  const onResultsFromWorklet = useCallback((
    topClassId: number,
    topConf: number,
    secondClassId: number,
    secondConf: number,
    totalDets: number,
    inferenceMs: number,
    resizeMs: number,
    debugMessage: string,
  ) => {
    const nextDetections: Detection[] = [];

    if (topClassId >= 0 && topConf >= CONF_THRESHOLD) {
      nextDetections.push({
        classId: topClassId,
        className: CLASS_NAMES[topClassId],
        confidence: topConf,
        x: 0.5,
        y: 0.5,
        w: 0.3,
        h: 0.3,
      });
    }
    if (secondClassId >= 0 && secondConf >= CONF_THRESHOLD) {
      nextDetections.push({
        classId: secondClassId,
        className: CLASS_NAMES[secondClassId],
        confidence: secondConf,
        x: 0.5,
        y: 0.5,
        w: 0.3,
        h: 0.3,
      });
    }

    setDetections(nextDetections);
    setDebugInfo(debugMessage);

    const now = Date.now();
    frameCountRef.current += 1;
    if (now - lastFpsTimeRef.current >= 1000) {
      setMetrics({
        fps: Math.round((frameCountRef.current * 1000) / (now - lastFpsTimeRef.current)),
        inferenceTime: Math.round(inferenceMs),
      });
      frameCountRef.current = 0;
      lastFpsTimeRef.current = now;
    } else {
      setMetrics(previous => ({ ...previous, inferenceTime: Math.round(inferenceMs) }));
    }
  }, []);

  const onFrame = useCallback((frame: Frame) => {
    'worklet';

    if (!isDetecting || model == null) {
      frame.dispose();
      return;
    }

    try {
      if (!frame.hasPixelBuffer) {
        runOnJS(onResultsFromWorklet)(-1, 0, -1, 0, 0, 0, 0, 'Camera frame has no pixel buffer');
        return;
      }

      const sourceWidth = frame.width;
      const sourceHeight = frame.height;
      const pixels = new Uint8Array(frame.getPixelBuffer());
      
      // ADAPTIVE BUFFER PARSING (Fix for Android devices with broken buffer sizing)
      // Some devices report pixelFormat="rgb-bgra-8-bit" but actual buffer is 1 byte per pixel (Grayscale/Y plane)!
      const actualSize = pixels.byteLength;
      
      // Determine the actual channels and stride based on the real buffer size
      let channels = 1;
      if (actualSize >= sourceWidth * sourceHeight * 4) {
        channels = 4;
      } else if (actualSize >= sourceWidth * sourceHeight * 3) {
        channels = 3;
      } else if (actualSize >= sourceWidth * sourceHeight) {
        channels = 1;
      } else {
        runOnJS(onResultsFromWorklet)(-1, 0, -1, 0, 0, 0, 0, `Buffer too small: w=${sourceWidth}, h=${sourceHeight}, bytes=${actualSize}`);
        return;
      }
      
      // Approximate the stride (bytes per row) based on the buffer size
      const stride = Math.floor(actualSize / sourceHeight);
      
      const resizeStart = Date.now();
      const input = new Float32Array(MODEL_WIDTH * MODEL_HEIGHT * 3);
      const scaleX = sourceWidth / MODEL_WIDTH;
      const scaleY = sourceHeight / MODEL_HEIGHT;
      
      // If channels == 4 and the format is BGRA, we swap R and B
      const isBgra = frame.pixelFormat === 'rgb-bgra-8-bit';

      for (let y = 0; y < MODEL_HEIGHT; y += 1) {
        const sourceY = Math.min(sourceHeight - 1, Math.floor(y * scaleY));
        const sourceRow = sourceY * stride;
        const destinationRow = y * MODEL_WIDTH * 3;

        for (let x = 0; x < MODEL_WIDTH; x += 1) {
          const sourceX = Math.min(sourceWidth - 1, Math.floor(x * scaleX));
          const sourceOffset = sourceRow + (sourceX * channels);
          const destinationOffset = destinationRow + (x * 3);

          if (channels === 4) {
            if (isBgra) {
              input[destinationOffset] = pixels[sourceOffset + 2] / 255;
              input[destinationOffset + 1] = pixels[sourceOffset + 1] / 255;
              input[destinationOffset + 2] = pixels[sourceOffset] / 255;
            } else {
              input[destinationOffset] = pixels[sourceOffset] / 255;
              input[destinationOffset + 1] = pixels[sourceOffset + 1] / 255;
              input[destinationOffset + 2] = pixels[sourceOffset + 2] / 255;
            }
          } else if (channels === 3) {
            input[destinationOffset] = pixels[sourceOffset] / 255;
            input[destinationOffset + 1] = pixels[sourceOffset + 1] / 255;
            input[destinationOffset + 2] = pixels[sourceOffset + 2] / 255;
          } else if (channels === 1) {
            // Grayscale to RGB
            const val = pixels[sourceOffset] / 255;
            input[destinationOffset] = val;
            input[destinationOffset + 1] = val;
            input[destinationOffset + 2] = val;
          }
        }
      }

      const resizeMs = Date.now() - resizeStart;
      const inferenceStart = Date.now();
      const outputs = model.runSync([input.buffer]);
      const inferenceMs = Date.now() - inferenceStart;

      if (outputs.length === 0) {
        runOnJS(onResultsFromWorklet)(-1, 0, -1, 0, 0, inferenceMs, resizeMs, 'Model returned no output tensors');
        return;
      }

      const output = new Float32Array(outputs[0]);
      const channelCount = NUM_CLASSES + 4;
      const anchors = Math.floor(output.length / channelCount);
      let topClassId = -1;
      let topConf = 0;
      let secondClassId = -1;
      let secondConf = 0;
      let totalDets = 0;

      // This model exports YOLO predictions as [anchor, x/y/w/h + classes].
      for (let anchor = 0; anchor < anchors; anchor += 1) {
        const offset = anchor * channelCount;
        let classId = -1;
        let confidence = 0;

        for (let classIndex = 0; classIndex < NUM_CLASSES; classIndex += 1) {
          const classConfidence = output[offset + 4 + classIndex];
          if (classConfidence > confidence) {
            confidence = classConfidence;
            classId = classIndex;
          }
        }

        if (confidence < CONF_THRESHOLD) continue;

        totalDets += 1;
        if (confidence > topConf) {
          secondClassId = topClassId;
          secondConf = topConf;
          topClassId = classId;
          topConf = confidence;
        } else if (confidence > secondConf) {
          secondClassId = classId;
          secondConf = confidence;
        }
      }

      const debugMessage =
        `Frame: ${sourceWidth}x${sourceHeight} | Channels: ${channels}\n`
        + `Tensor: ${output.length} | Anchors: ${anchors}\n`
        + `Resize: ${resizeMs}ms | Infer: ${inferenceMs}ms | Dets: ${totalDets}\n`
        + (topClassId >= 0
          ? `#1: ${CLASS_NAMES[topClassId]} ${(topConf * 100).toFixed(1)}%`
          : 'No detections');
      runOnJS(onResultsFromWorklet)(
        topClassId,
        topConf,
        secondClassId,
        secondConf,
        totalDets,
        inferenceMs,
        resizeMs,
        debugMessage,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      runOnJS(onResultsFromWorklet)(-1, 0, -1, 0, 0, 0, 0, `Frame processing error: ${message}`);
    } finally {
      frame.dispose();
    }
  }, [isDetecting, model, onResultsFromWorklet]);

  const frameOutput = useFrameOutput({
    targetResolution: MODEL_RESOLUTION,
    pixelFormat: 'rgb',
    enablePreviewSizedOutputBuffers: true,
    dropFramesWhileBusy: true,
    onFrame,
  });

  const setDetecting = useCallback((detecting: boolean) => {
    if (detecting && model == null) {
      setDebugInfo('Model is still loading. Please wait before starting detection.');
      return;
    }

    setIsDetecting(detecting);
    frameCountRef.current = 0;
    lastFpsTimeRef.current = Date.now();

    if (detecting) {
      setDebugInfo('Starting detection...');
    } else {
      setDetections([]);
      setMetrics({ fps: 0, inferenceTime: 0 });
      setDebugInfo('Detection stopped.');
    }
  }, [model]);

  return {
    isReady: tensorflow.state === 'loaded',
    isDetecting,
    detections,
    metrics,
    frameOutput,
    setDetecting,
    debugInfo,
  };
};
