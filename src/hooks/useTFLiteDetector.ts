import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFrameOutput } from 'react-native-vision-camera';
import type { Frame } from 'react-native-vision-camera';
import { loadTensorflowModel } from 'react-native-fast-tflite';
import type { TfliteModel } from 'react-native-fast-tflite';
import { runOnJS } from 'react-native-worklets';
import { useSharedValue } from 'react-native-reanimated';
import RNFS from 'react-native-fs';
import { Detection } from '../utils/tflitePostprocess';
import { CropId, getCropConfig } from '../constants/crops';

type TensorflowState =
  | { state: 'loading'; model: undefined }
  | { state: 'loaded'; model: TfliteModel }
  | { state: 'error'; model: undefined; error: Error };

const cachedTfliteModels = new Map<CropId, TfliteModel>();
const tfliteModelPromises = new Map<CropId, Promise<TfliteModel>>();
const lastModelLoadMs = new Map<CropId, number>();

const loadLiveModel = (cropId: CropId): Promise<TfliteModel> => {
  const cachedModel = cachedTfliteModels.get(cropId);
  if (cachedModel != null) return Promise.resolve(cachedModel);

  const existingPromise = tfliteModelPromises.get(cropId);
  if (existingPromise != null) return existingPromise;

  const crop = getCropConfig(cropId);

  const loadPromise = (async () => {
    const startedAt = Date.now();
    let source: number | { url: string } = require('../assets/best.tflite');
    if (Platform.OS === 'android') {
      try {
        const localPath = `${RNFS.CachesDirectoryPath}/${crop.liveModelAsset}`;
        if (!(await RNFS.exists(localPath))) {
          await RNFS.copyFileAssets(crop.liveModelAsset, localPath);
        }
        source = { url: `file://${localPath}` };
      } catch (error) {
        if (crop.id === 'banana') {
          throw error;
        }

        // Keep the Metro asset as a fallback for installations that were
        // built before the native Android asset was added.
        console.warn('Could not prepare local TFLite asset; using bundle asset.', error);
      }
    } else if (crop.id === 'banana') {
      throw new Error('Banana live detection is currently supported on Android only.');
    }

    const loadedModel = await loadTensorflowModel(source, []);
    lastModelLoadMs.set(cropId, Date.now() - startedAt);
    cachedTfliteModels.set(cropId, loadedModel);
    return loadedModel;
  })().catch(error => {
    tfliteModelPromises.delete(cropId);
    throw error;
  });

  tfliteModelPromises.set(cropId, loadPromise);
  return loadPromise;
};

// Start loading before the live screen is opened. The hook below uses the
// same cached promise, so preloading never creates a second interpreter.
export const preloadTfliteModel = (cropId: CropId = 'tomato'): Promise<TfliteModel> => loadLiveModel(cropId);
// The model has no explicit background class, so use a conservative threshold
// and a small vegetation gate below to avoid classifying arbitrary scenery.
const CONF_THRESHOLD = 0.60;
const VEGETATION_THRESHOLD = 0.01;
// The model is evaluated periodically; this keeps the camera thread and
// native TFLite interpreter from being held continuously on mobile devices.
const INFERENCE_INTERVAL_MS = 1500;
const MAX_CANDIDATES = 32;
const MIN_VEGETATION_CLUSTER = 8;
const MODEL_WIDTH = 640;
const MODEL_HEIGHT = 640;
// This is the camera analysis resolution, not the model input resolution.
// The frame is still resized to 640x640 below.
const FRAME_RESOLUTION = { width: 640, height: 480 };
type WorkletDetection = Pick<Detection, 'classId' | 'confidence' | 'x' | 'y' | 'w' | 'h'>;

export const useTFLiteDetector = (cropId: CropId = 'tomato') => {
  const crop = getCropConfig(cropId);
  const classNames = crop.classNames;
  const numClasses = classNames.length;
  const [detections, setDetections] = useState<Detection[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [debugInfo, setDebugInfo] = useState('Loading model...');
  const [metrics, setMetrics] = useState({ fps: 0, inferenceTime: 0 });
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(Date.now());
  const lastInferenceTime = useSharedValue(0);
  const lastNoLeafReport = useSharedValue(0);
  const isProcessing = useSharedValue(false);
  // Reuse the 640x640x3 float tensor instead of allocating ~4.9 MB per frame.
  const inputBuffer = useMemo(
    () => new Float32Array(MODEL_WIDTH * MODEL_HEIGHT * 3),
    [],
  );
  const vegetationMask = useMemo(() => new Uint8Array(20 * 20), []);
  const visitedVegetation = useMemo(() => new Uint8Array(20 * 20), []);
  const vegetationStack = useMemo(() => new Int32Array(20 * 20), []);

  const [tensorflow, setTensorflow] = useState<TensorflowState>(() => (
    cachedTfliteModels.get(cropId) != null
      ? { state: 'loaded', model: cachedTfliteModels.get(cropId)! }
      : { state: 'loading', model: undefined }
  ));

  useEffect(() => {
    if (cachedTfliteModels.get(cropId) != null) return;

    let cancelled = false;
    loadLiveModel(cropId)
      .then(loadedModel => {
        if (!cancelled) setTensorflow({ state: 'loaded', model: loadedModel });
      })
      .catch(error => {
        if (!cancelled) {
          setTensorflow({
            state: 'error',
            model: undefined,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cropId]);

  const model = tensorflow.state === 'loaded' ? tensorflow.model : undefined;
  const outputShape = model?.outputs?.[0]?.shape;

  useEffect(() => {
    if (tensorflow.state === 'loading') {
      setDebugInfo(Platform.OS === 'android' ? `Loading ${crop.label} model...` : 'Loading model...');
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
    const loadTimeValue = lastModelLoadMs.get(cropId);
    const loadTime = loadTimeValue == null ? 'cached' : `${loadTimeValue}ms`;
    setDebugInfo(`Model loaded in ${loadTime}!\nIN: ${inputInfo}\nOUT: ${outputInfo}\nCamera resizer: Custom Safe JS Resizer`);
  }, [tensorflow, cropId, crop.label]);

  const onResultsFromWorklet = useCallback((
    results: WorkletDetection[],
    totalDets: number,
    inferenceMs: number,
    resizeMs: number,
    debugMessage: string,
  ) => {
    const nextDetections: Detection[] = [];

    const appendResult = (result: WorkletDetection | null) => {
      if (result == null || result.classId < 0 || result.classId >= numClasses) return;
      const confidence = Math.max(0, Math.min(1, result.confidence));
      if (confidence < CONF_THRESHOLD) return;
      nextDetections.push({
        classId: result.classId,
        className: classNames[result.classId] ?? `Class ${result.classId}`,
        confidence,
        x: result.x,
        y: result.y,
        w: result.w,
        h: result.h,
        width: result.w,
        height: result.h,
      });
    };

    // Results are sorted by confidence; the screen selects the strongest
    // result in each half for its row summary while the overlay renders all.
    for (const result of results) appendResult(result);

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
  }, [numClasses, classNames]);

  const onFrame = useCallback((frame: Frame) => {
    'worklet';

    if (!isDetecting || model == null) {
      frame.dispose();
      return;
    }

    const now = Date.now();
    if (isProcessing.value || now - lastInferenceTime.value < INFERENCE_INTERVAL_MS) {
      frame.dispose();
      return;
    }
    lastInferenceTime.value = now;
    isProcessing.value = true;

    try {
      if (!frame.hasPixelBuffer) {
        runOnJS(onResultsFromWorklet)([], 0, 0, 0, 'Camera frame has no pixel buffer');
        return;
      }

      const sourceWidth = frame.width;
      const sourceHeight = frame.height;
      const planar = frame.isPlanar;
      let channels = 4;
      let pixels: Uint8Array | undefined;
      let stride = 0;
      let yPlane: Uint8Array | undefined;
      let uPlane: Uint8Array | undefined;
      let vPlane: Uint8Array | undefined;
      let uvStride = 0;
      let uvPixelStride = 1;
      let uvWidth = 0;
      let uvHeight = 0;
      let uvInterleaved = false;

      if (planar) {
        // Android may still deliver YUV planes even when RGB was requested.
        // Convert those planes to RGB instead of treating the Y plane as a
        // one-channel RGB image (which causes very confident false positives).
        const planes = frame.getPlanes();
        if (planes.length < 2) {
          runOnJS(onResultsFromWorklet)([], 0, 0, 0, 'Camera returned incomplete YUV planes');
          return;
        }
        yPlane = new Uint8Array(planes[0].getPixelBuffer());
        uPlane = new Uint8Array(planes[1].getPixelBuffer());
        if (planes.length >= 3) {
          vPlane = new Uint8Array(planes[2].getPixelBuffer());
        } else {
          // Bi-planar YUV (common on iOS): U and V share an interleaved plane.
          vPlane = uPlane;
          uvInterleaved = true;
        }
        stride = planes[0].bytesPerRow;
        uvStride = planes[1].bytesPerRow;
        uvWidth = planes[1].width;
        uvHeight = planes[1].height;
        uvPixelStride = Math.max(1, Math.floor(uvStride / Math.max(1, uvWidth)));
        channels = 3;
      } else {
        pixels = new Uint8Array(frame.getPixelBuffer());
        const actualSize = pixels.byteLength;
        if (actualSize < sourceWidth * sourceHeight) {
          runOnJS(onResultsFromWorklet)([], 0, 0, 0, `Buffer too small: w=${sourceWidth}, h=${sourceHeight}, bytes=${actualSize}`);
          return;
        }
        if (actualSize >= sourceWidth * sourceHeight * 4) channels = 4;
        else if (actualSize >= sourceWidth * sourceHeight * 3) channels = 3;
        else channels = 1;
        stride = Math.floor(actualSize / sourceHeight);
      }

      const isBgra = frame.pixelFormat === 'rgb-bgra-8-bit';
      const readSourceChannel = (sourceX: number, sourceY: number, channel: number) => {
        if (planar) {
          const uvX = Math.min(uvWidth - 1, Math.floor(sourceX * uvWidth / sourceWidth));
          const uvY = Math.min(uvHeight - 1, Math.floor(sourceY * uvHeight / sourceHeight));
          const yValue = yPlane![sourceY * stride + sourceX];
          const uvIndex = uvY * uvStride + uvX * uvPixelStride;
          const uValue = uPlane![uvIndex];
          const vValue = vPlane![uvInterleaved ? uvIndex + 1 : uvIndex];
          const red = Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (vValue - 128) * 1.596));
          const green = Math.max(0, Math.min(255, (yValue - 16) * 1.164 - (uValue - 128) * 0.392 - (vValue - 128) * 0.813));
          const blue = Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (uValue - 128) * 2.017));
          return (channel === 0 ? red : channel === 1 ? green : blue) / 255;
        }

        const sourceOffset = sourceY * stride + sourceX * channels;
        if (channels === 1) return pixels![sourceOffset] / 255;
        if (isBgra) return pixels![sourceOffset + (channel === 0 ? 2 : channel === 1 ? 1 : 0)] / 255;
        return pixels![sourceOffset + channel] / 255;
      };

      // Check a small sample before allocating the 4.9 MB model tensor.
      let vegetationSamples = 0;
      let sampleCount = 0;
      vegetationMask.fill(0);
      for (let y = 0; y < MODEL_HEIGHT; y += 32) {
        for (let x = 0; x < MODEL_WIDTH; x += 32) {
          const sourceX = Math.min(sourceWidth - 1, Math.floor(x * sourceWidth / MODEL_WIDTH));
          const sourceY = Math.min(sourceHeight - 1, Math.floor(y * sourceHeight / MODEL_HEIGHT));
          const red = readSourceChannel(sourceX, sourceY, 0);
          const green = readSourceChannel(sourceX, sourceY, 1);
          const blue = readSourceChannel(sourceX, sourceY, 2);
          const maxChannel = Math.max(red, green, blue);
          const minChannel = Math.min(red, green, blue);
          const saturated = maxChannel - minChannel > 0.10;
          const greenLeaf = green > 0.12 && green >= red * 0.85 && green > blue * 1.05;
          const yellowLeaf = red > 0.18 && green > 0.18 && blue < Math.min(red, green) * 0.85;
          if (saturated && (greenLeaf || yellowLeaf)) {
            vegetationSamples += 1;
            vegetationMask[(y / 32) * 20 + (x / 32)] = 1;
          }
          sampleCount += 1;
        }
      }
      const vegetationRatio = vegetationSamples / sampleCount;
      let largestVegetationCluster = 0;
      visitedVegetation.fill(0);
      const visited = visitedVegetation;
      const stack = vegetationStack;
      let stackSize = 0;
      const visitNeighbour = (neighbour: number, cx: number, cy: number) => {
        const nx = neighbour % 20;
        const ny = Math.floor(neighbour / 20);
        if (neighbour >= 0 && neighbour < vegetationMask.length && Math.abs(nx - cx) + Math.abs(ny - cy) === 1 && vegetationMask[neighbour] !== 0 && visited[neighbour] === 0) {
          visited[neighbour] = 1;
          stack[stackSize] = neighbour;
          stackSize += 1;
        }
      };
      for (let start = 0; start < vegetationMask.length; start += 1) {
        if (vegetationMask[start] === 0 || visited[start] !== 0) continue;
        let clusterSize = 0;
        stackSize = 1;
        stack[0] = start;
        visited[start] = 1;
        while (stackSize > 0) {
          const current = stack[stackSize - 1];
          stackSize -= 1;
          clusterSize += 1;
          const cx = current % 20;
          const cy = Math.floor(current / 20);
          visitNeighbour(current - 1, cx, cy);
          visitNeighbour(current + 1, cx, cy);
          visitNeighbour(current - 20, cx, cy);
          visitNeighbour(current + 20, cx, cy);
        }
        if (clusterSize > largestVegetationCluster) largestVegetationCluster = clusterSize;
      }
      if (vegetationRatio < VEGETATION_THRESHOLD || largestVegetationCluster < MIN_VEGETATION_CLUSTER) {
        if (now - lastNoLeafReport.value >= 2000) {
          lastNoLeafReport.value = now;
          runOnJS(onResultsFromWorklet)(
            [], 0, 0, 0,
            `No leaf area detected (${Math.round(vegetationRatio * 100)}% vegetation, cluster ${largestVegetationCluster})`,
          );
        }
        return;
      }

      const resizeStart = Date.now();
      const input = inputBuffer;
      const scaleX = sourceWidth / MODEL_WIDTH;
      const scaleY = sourceHeight / MODEL_HEIGHT;
      
      for (let y = 0; y < MODEL_HEIGHT; y += 1) {
        const sourceY = Math.min(sourceHeight - 1, Math.floor(y * scaleY));
        const sourceRow = sourceY * stride;
        const destinationRow = y * MODEL_WIDTH * 3;

        for (let x = 0; x < MODEL_WIDTH; x += 1) {
          const sourceX = Math.min(sourceWidth - 1, Math.floor(x * scaleX));
          const destinationOffset = destinationRow + (x * 3);

          if (planar) {
            const uvX = Math.min(uvWidth - 1, Math.floor(sourceX * uvWidth / sourceWidth));
            const uvY = Math.min(uvHeight - 1, Math.floor(sourceY * uvHeight / sourceHeight));
            const yIndex = sourceRow + sourceX;
            const uvIndex = uvY * uvStride + uvX * uvPixelStride;
            const yValue = yPlane![yIndex];
            const uValue = uPlane![uvIndex];
            const vValue = vPlane![uvInterleaved ? uvIndex + 1 : uvIndex];
            input[destinationOffset] = Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (vValue - 128) * 1.596)) / 255;
            input[destinationOffset + 1] = Math.max(0, Math.min(255, (yValue - 16) * 1.164 - (uValue - 128) * 0.392 - (vValue - 128) * 0.813)) / 255;
            input[destinationOffset + 2] = Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (uValue - 128) * 2.017)) / 255;
          } else if (channels === 4) {
            const sourceOffset = sourceRow + (sourceX * channels);
            if (isBgra) {
              input[destinationOffset] = pixels![sourceOffset + 2] / 255;
              input[destinationOffset + 1] = pixels![sourceOffset + 1] / 255;
              input[destinationOffset + 2] = pixels![sourceOffset] / 255;
            } else {
              input[destinationOffset] = pixels![sourceOffset] / 255;
              input[destinationOffset + 1] = pixels![sourceOffset + 1] / 255;
              input[destinationOffset + 2] = pixels![sourceOffset + 2] / 255;
            }
          } else if (channels === 3) {
            const sourceOffset = sourceRow + (sourceX * channels);
            input[destinationOffset] = pixels![sourceOffset] / 255;
            input[destinationOffset + 1] = pixels![sourceOffset + 1] / 255;
            input[destinationOffset + 2] = pixels![sourceOffset + 2] / 255;
          } else if (channels === 1) {
            const sourceOffset = sourceRow + sourceX;
            // Grayscale to RGB
            const val = pixels![sourceOffset] / 255;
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
        runOnJS(onResultsFromWorklet)([], 0, inferenceMs, resizeMs, 'Model returned no output tensors');
        return;
      }

      const output = new Float32Array(outputs[0]);
      const channelCount = numClasses + 4;
      const shapeIsChannelFirst = outputShape != null
        && outputShape.length >= 3
        && outputShape[outputShape.length - 2] === channelCount;
      const anchors = shapeIsChannelFirst
        ? outputShape[outputShape.length - 1]
        : Math.floor(output.length / channelCount);
      const readOutput = (channel: number, anchor: number) => shapeIsChannelFirst
        ? output[channel * anchors + anchor]
        : output[anchor * channelCount + channel];
      const toProbability = (value: number) => {
        if (value >= 0 && value <= 1) return value;
        return 1 / (1 + Math.exp(-value));
      };
      const candidates: Array<{
        classId: number;
        confidence: number;
        x: number;
        y: number;
        w: number;
        h: number;
      }> = [];

      for (let anchor = 0; anchor < anchors; anchor += 1) {
        let classId = -1;
        let confidence = 0;
        for (let classIndex = 0; classIndex < numClasses; classIndex += 1) {
          const classConfidence = toProbability(readOutput(4 + classIndex, anchor));
          if (classConfidence > confidence) {
            confidence = classConfidence;
            classId = classIndex;
          }
        }
        if (classId < 0 || confidence < CONF_THRESHOLD) continue;

        const rawX = readOutput(0, anchor);
        const rawY = readOutput(1, anchor);
        const rawW = Math.abs(readOutput(2, anchor));
        const rawH = Math.abs(readOutput(3, anchor));
        const scale = Math.max(rawW, rawH, Math.abs(rawX), Math.abs(rawY)) <= 1.5 ? 1 : MODEL_WIDTH;
        const x = rawX / scale;
        const y = rawY / scale;
        const w = rawW / scale;
        const h = rawH / scale;
        if (!Number.isFinite(x) || !Number.isFinite(y) || w < 0.02 || h < 0.02 || w > 1.2 || h > 1.2) continue;

        // Frame coordinates must match the displayed preview. VisionCamera
        // reports when the pixel buffer is presented mirrored, so compensate
        // before assigning a detection to the left or right row.
        const displayX = frame.isMirrored ? 1 - x : x;
        const candidate = { classId, confidence, x: displayX, y, w, h };
        if (candidates.length < MAX_CANDIDATES) {
          candidates.push(candidate);
        } else {
          let weakest = 0;
          for (let index = 1; index < candidates.length; index += 1) {
            if (candidates[index].confidence < candidates[weakest].confidence) weakest = index;
          }
          if (confidence > candidates[weakest].confidence) candidates[weakest] = candidate;
        }
      }

      candidates.sort((a, b) => b.confidence - a.confidence);
      const selected: typeof candidates = [];
      for (const candidate of candidates) {
        let keep = true;
        for (const existing of selected) {
          if (existing.classId !== candidate.classId) continue;
          const left = Math.max(candidate.x - candidate.w / 2, existing.x - existing.w / 2);
          const top = Math.max(candidate.y - candidate.h / 2, existing.y - existing.h / 2);
          const right = Math.min(candidate.x + candidate.w / 2, existing.x + existing.w / 2);
          const bottom = Math.min(candidate.y + candidate.h / 2, existing.y + existing.h / 2);
          const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
          const union = candidate.w * candidate.h + existing.w * existing.h - intersection;
          if (union > 0 && intersection / union > 0.45) {
            keep = false;
            break;
          }
        }
        if (keep) selected.push(candidate);
      }

      // Pick independently by the horizontal center of each box. Sorting by
      // confidence alone was the source of left/right labels being swapped.
      let leftCandidate: (typeof candidates)[number] | undefined;
      let rightCandidate: (typeof candidates)[number] | undefined;
      for (const candidate of selected) {
        if (candidate.x < 0.5) {
          if (leftCandidate == null || candidate.confidence > leftCandidate.confidence) {
            leftCandidate = candidate;
          }
        } else if (rightCandidate == null || candidate.confidence > rightCandidate.confidence) {
          rightCandidate = candidate;
        }
      }
      const results: WorkletDetection[] = selected.map(candidate => ({ ...candidate }));
      const totalDets = candidates.length;

      const debugMessage =
        `Frame: ${sourceWidth}x${sourceHeight} | Channels: ${channels}\n`
        + `Tensor: ${output.length} | Layout: ${shapeIsChannelFirst ? 'channels-first' : 'anchors-first'} | Anchors: ${anchors}\n`
        + `Vegetation: ${Math.round(vegetationRatio * 100)}%\n`
        + `Resize: ${resizeMs}ms | Infer: ${inferenceMs}ms | Dets: ${totalDets}\n`
        + (leftCandidate != null
          ? `L: ${classNames[leftCandidate.classId] ?? `Class ${leftCandidate.classId}`} ${(leftCandidate.confidence * 100).toFixed(1)}%`
          : 'L: none')
        + (rightCandidate != null
            ? ` | R: ${classNames[rightCandidate.classId] ?? `Class ${rightCandidate.classId}`} ${(rightCandidate.confidence * 100).toFixed(1)}%`
          : ' | R: none');
      runOnJS(onResultsFromWorklet)(
        results,
        totalDets,
        inferenceMs,
        resizeMs,
        debugMessage,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      runOnJS(onResultsFromWorklet)([], 0, 0, 0, `Frame processing error: ${message}`);
    } finally {
      isProcessing.value = false;
      frame.dispose();
    }
  }, [isDetecting, model, onResultsFromWorklet, outputShape, isProcessing, lastInferenceTime, lastNoLeafReport, inputBuffer, vegetationMask, visitedVegetation, vegetationStack, numClasses, classNames]);

  const frameOutput = useFrameOutput({
    targetResolution: FRAME_RESOLUTION,
    // Request YUV explicitly. Some Android camera devices report an RGB
    // output but expose only the luminance plane through getPixelBuffer().
    // The frame callback converts YUV planes to RGB before inference.
    pixelFormat: 'yuv',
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
    lastInferenceTime.value = 0;
    lastNoLeafReport.value = 0;
    isProcessing.value = false;

    if (detecting) {
      setDebugInfo('Starting detection...');
    } else {
      setDetections([]);
      setMetrics({ fps: 0, inferenceTime: 0 });
      setDebugInfo('Detection stopped.');
    }
  }, [model, isProcessing, lastInferenceTime, lastNoLeafReport]);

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
