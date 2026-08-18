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
import { addDosageToHistory, calculateFrameSeverity, FrameSeverity } from '../utils/severityEstimation';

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
        // Always refresh the banana asset. During development it is common to
        // replace banana.tflite while the old copy remains in the app cache;
        // loading that stale interpreter produces a healthy model with no
        // useful banana detections.
        if (crop.id === 'banana' || !(await RNFS.exists(localPath))) {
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
type WorkletDetection = Pick<Detection, 'classId' | 'confidence' | 'x' | 'y' | 'w' | 'h' | 'infectionRatio'>;
type InputBuffer = Float32Array | Uint8Array | Int8Array;

export type FrameQualityStatus = 'good' | 'no-leaf' | 'low-light' | 'overexposed';

export interface FrameQuality {
  status: FrameQualityStatus;
  vegetationRatio: number;
  brightness: number;
}

const getInputSpec = (shape: number[] | undefined) => {
  // Ultralytics exports are normally NHWC, but some TFLite conversions keep
  // the NCHW layout. Read the model metadata instead of assuming 640x640.
  if (shape != null && shape.length >= 4) {
    const dims = shape.slice(-4);
    if (dims[3] === 3 && dims[1] > 0 && dims[2] > 0) {
      return { width: dims[2], height: dims[1], channelFirst: false };
    }
    if (dims[1] === 3 && dims[2] > 0 && dims[3] > 0) {
      return { width: dims[3], height: dims[2], channelFirst: true };
    }
  }
  return { width: MODEL_WIDTH, height: MODEL_HEIGHT, channelFirst: false };
};

const detectionIoU = (a: Detection, b: Detection) => {
  const left = Math.max(a.x - a.w / 2, b.x - b.w / 2);
  const top = Math.max(a.y - a.h / 2, b.y - b.h / 2);
  const right = Math.min(a.x + a.w / 2, b.x + b.w / 2);
  const bottom = Math.min(a.y + a.h / 2, b.y + b.h / 2);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const union = a.w * a.h + b.w * b.h - intersection;
  return union > 0 ? intersection / union : 0;
};

const smoothDetections = (previous: Detection[], current: Detection[]) => {
  const usedPrevious = new Set<number>();
  const positionAlpha = 0.45;
  const confidenceAlpha = 0.35;

  return current.map(detection => {
    let matchIndex = -1;
    let bestIoU = 0.25;
    for (let index = 0; index < previous.length; index += 1) {
      if (usedPrevious.has(index) || previous[index].classId !== detection.classId) continue;
      const overlap = detectionIoU(previous[index], detection);
      if (overlap > bestIoU) {
        bestIoU = overlap;
        matchIndex = index;
      }
    }
    if (matchIndex < 0) return detection;

    usedPrevious.add(matchIndex);
    const old = previous[matchIndex];
    return {
      ...detection,
      x: old.x * (1 - positionAlpha) + detection.x * positionAlpha,
      y: old.y * (1 - positionAlpha) + detection.y * positionAlpha,
      w: old.w * (1 - positionAlpha) + detection.w * positionAlpha,
      h: old.h * (1 - positionAlpha) + detection.h * positionAlpha,
      width: old.width * (1 - positionAlpha) + detection.width * positionAlpha,
      height: old.height * (1 - positionAlpha) + detection.height * positionAlpha,
      confidence: old.confidence * (1 - confidenceAlpha) + detection.confidence * confidenceAlpha,
      infectionRatio: old.infectionRatio == null || detection.infectionRatio == null
        ? detection.infectionRatio
        : old.infectionRatio * (1 - confidenceAlpha) + detection.infectionRatio * confidenceAlpha,
    };
  });
};

export const useTFLiteDetector = (cropId: CropId = 'tomato') => {
  const crop = getCropConfig(cropId);
  const classNames = crop.classNames;
  const numClasses = classNames.length;
  const confidenceThreshold = crop.confidenceThreshold;
  const classConfidenceThresholds = useMemo(
    () => classNames.map(className => crop.classConfidenceThresholds?.[className] ?? confidenceThreshold),
    [classNames, crop.classConfidenceThresholds, confidenceThreshold],
  );
  const vegetationThreshold = crop.vegetationThreshold;
  const boxVegetationThreshold = crop.boxVegetationThreshold;
  const healthyBoxVegetationThreshold = crop.healthyBoxVegetationThreshold ?? boxVegetationThreshold;
  const [detections, setDetections] = useState<Detection[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [debugInfo, setDebugInfo] = useState('Loading model...');
  const [severity, setSeverity] = useState<FrameSeverity>(() => calculateFrameSeverity([]));
  const [quality, setQuality] = useState<FrameQuality>({ status: 'no-leaf', vegetationRatio: 0, brightness: 0 });
  const [metrics, setMetrics] = useState({ fps: 0, inferenceTime: 0 });
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(Date.now());
  const lastInferenceTime = useSharedValue(0);
  const lastNoLeafReport = useSharedValue(0);
  const isProcessing = useSharedValue(false);
  const regionDetectionsRef = useRef<{ left: Detection[]; right: Detection[] }>({ left: [], right: [] });
  const stabilizedDetectionsRef = useRef<Detection[]>([]);
  const missedDetectionFramesRef = useRef(0);
  const analysisRegion = useSharedValue(0);
  const dosageHistoryRef = useRef<number[]>([]);
  const vegetationMask = useMemo(() => new Uint8Array(20 * 20), []);
  const visitedVegetation = useMemo(() => new Uint8Array(20 * 20), []);
  const vegetationStack = useMemo(() => new Int32Array(20 * 20), []);
  // Reuse the 32x32 severity workspace across boxes and frames. Allocating
  // seven arrays plus morphology buffers for every detection can trigger a
  // long-running Android GC pause after a minute of live scanning.
  const liveSeverityScratch = useMemo(() => ({
    gray: new Float32Array(32 * 32),
    hues: new Float32Array(32 * 32),
    saturations: new Float32Array(32 * 32),
    values: new Float32Array(32 * 32),
    leaf: new Uint8Array(32 * 32),
    baseLeaf: new Uint8Array(32 * 32),
    disease: new Uint8Array(32 * 32),
    morphologyA: new Uint8Array(32 * 32),
    morphologyB: new Uint8Array(32 * 32),
  }), []);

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
  const inputTensor = model?.inputs?.[0];
  const inputSpec = getInputSpec(inputTensor?.shape);
  const inputDataType = inputTensor?.dataType ?? 'float32';
  const outputShape = model?.outputs?.[0]?.shape;
  // Reuse the model-sized tensor instead of allocating several MB per frame.
  const inputBuffer = useMemo(
    (): InputBuffer => {
      const length = inputSpec.width * inputSpec.height * 3;
      if (inputDataType === 'uint8') return new Uint8Array(length);
      if (inputDataType === 'int8') return new Int8Array(length);
      return new Float32Array(length);
    },
    [inputSpec.width, inputSpec.height, inputDataType],
  );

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
    frameQuality?: FrameQuality,
    regionIndex = 0,
  ) => {
    const nextDetections: Detection[] = [];

    const appendResult = (result: WorkletDetection | null) => {
      if (result == null || result.classId < 0 || result.classId >= numClasses) return;
      const confidence = Math.max(0, Math.min(1, result.confidence));
      if (confidence < (classConfidenceThresholds[result.classId] ?? confidenceThreshold)) return;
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
        infectionRatio: result.infectionRatio,
      });
    };

    // Results are sorted by confidence; the screen selects the strongest
    // result in each half for its row summary while the overlay renders all.
    for (const result of results) appendResult(result);

    if (regionIndex === 0) regionDetectionsRef.current.left = nextDetections;
    else regionDetectionsRef.current.right = nextDetections;
    const mergedDetections = [
      ...regionDetectionsRef.current.left,
      ...regionDetectionsRef.current.right,
    ];

    let stabilizedDetections: Detection[];
    if (mergedDetections.length === 0) {
      missedDetectionFramesRef.current += 1;
      stabilizedDetections = missedDetectionFramesRef.current <= 1
        ? stabilizedDetectionsRef.current
        : [];
    } else {
      missedDetectionFramesRef.current = 0;
      stabilizedDetections = smoothDetections(stabilizedDetectionsRef.current, mergedDetections);
    }
    stabilizedDetectionsRef.current = stabilizedDetections;
    setDetections(stabilizedDetections);
    const frameSeverity = calculateFrameSeverity(stabilizedDetections);
    setSeverity({
      ...frameSeverity,
      smoothedDosagePct: addDosageToHistory(dosageHistoryRef.current, frameSeverity.dosagePct),
    });
    if (frameQuality != null) setQuality(frameQuality);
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
  }, [numClasses, classNames, classConfidenceThresholds, confidenceThreshold]);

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
    const regionIndex = analysisRegion.value;
    analysisRegion.value = regionIndex === 0 ? 1 : 0;

    try {
      if (!frame.hasPixelBuffer) {
        runOnJS(onResultsFromWorklet)([], 0, 0, 0, 'Camera frame has no pixel buffer');
        return;
      }

      const sourceWidth = frame.width;
      const sourceHeight = frame.height;
      // The phone is mounted between the two crop rows. Analyze one half at
      // a time so each row gets the model's full input resolution instead of
      // both rows competing for pixels in one wide frame. Alternating keeps
      // the camera thread bounded while the JS side retains the last result
      // for the other row.
      const regionLeft = regionIndex === 0 ? 0 : Math.floor(sourceWidth / 2);
      const regionWidth = Math.max(1, sourceWidth - regionLeft);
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
      const isVegetationPixel = (sourceX: number, sourceY: number) => {
        const red = readSourceChannel(sourceX, sourceY, 0);
        const green = readSourceChannel(sourceX, sourceY, 1);
        const blue = readSourceChannel(sourceX, sourceY, 2);
        const maxChannel = Math.max(red, green, blue);
        const minChannel = Math.min(red, green, blue);
        if (maxChannel - minChannel <= 0.10) return false;
        const greenLeaf = green > 0.12 && green >= red * 0.85 && green > blue * 1.05;
        const yellowLeaf = red > 0.18 && green > 0.18 && blue < Math.min(red, green) * 0.85;
        return greenLeaf || yellowLeaf;
      };

      // Check a small sample before allocating the 4.9 MB model tensor.
      let vegetationSamples = 0;
      let sampleCount = 0;
      let brightnessSum = 0;
      vegetationMask.fill(0);
      const sourceSampleStep = 24;
      for (let sourceY = 0; sourceY < sourceHeight; sourceY += sourceSampleStep) {
        for (let sourceX = regionLeft; sourceX < regionLeft + regionWidth; sourceX += sourceSampleStep) {
          const sampleRed = readSourceChannel(sourceX, sourceY, 0);
          const sampleGreen = readSourceChannel(sourceX, sourceY, 1);
          const sampleBlue = readSourceChannel(sourceX, sourceY, 2);
          brightnessSum += sampleRed * 0.2126 + sampleGreen * 0.7152 + sampleBlue * 0.0722;
          if (isVegetationPixel(sourceX, sourceY)) {
            vegetationSamples += 1;
            const gridX = Math.min(19, Math.floor((sourceX - regionLeft) * 20 / regionWidth));
            const gridY = Math.min(19, Math.floor(sourceY * 20 / sourceHeight));
            vegetationMask[gridY * 20 + gridX] = 1;
          }
          sampleCount += 1;
        }
      }
      const vegetationRatio = vegetationSamples / sampleCount;
      const brightness = brightnessSum / Math.max(1, sampleCount);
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
      const qualityStatus: FrameQualityStatus = vegetationRatio < vegetationThreshold
        || largestVegetationCluster < MIN_VEGETATION_CLUSTER
        ? 'no-leaf'
        : brightness < 0.16
          ? 'low-light'
          : brightness > 0.94
            ? 'overexposed'
            : 'good';
      const frameQuality: FrameQuality = { status: qualityStatus, vegetationRatio, brightness };
      if (vegetationRatio < vegetationThreshold || largestVegetationCluster < MIN_VEGETATION_CLUSTER) {
        if (now - lastNoLeafReport.value >= 2000) {
          lastNoLeafReport.value = now;
          runOnJS(onResultsFromWorklet)(
            [], 0, 0, 0,
            `No leaf area detected (${Math.round(vegetationRatio * 100)}% vegetation, cluster ${largestVegetationCluster})`,
            frameQuality,
            regionIndex,
          );
        }
        return;
      }
      // Do not feed severely under/over-exposed frames to the classifier. A
      // quality message is more useful than a confident guess from clipped
      // pixels, and skipping the interpreter also saves work in poor light.
      if (qualityStatus === 'low-light' || qualityStatus === 'overexposed') {
        if (now - lastNoLeafReport.value >= 2000) {
          lastNoLeafReport.value = now;
          runOnJS(onResultsFromWorklet)(
            [], 0, 0, 0,
            qualityStatus === 'low-light' ? 'Low light; move toward a brighter leaf' : 'Overexposed frame; reduce glare',
            frameQuality,
            regionIndex,
          );
        }
        return;
      }

      const resizeStart = Date.now();
      const input = inputBuffer;
      // Preserve the camera aspect ratio. Stretching a 4:3 frame to a square
      // makes leaves at the two row edges unnaturally wide and hurts detector
      // calibration. The model receives a gray letterbox instead.
      const letterboxScale = Math.min(inputSpec.width / regionWidth, inputSpec.height / sourceHeight);
      const resizedWidth = regionWidth * letterboxScale;
      const resizedHeight = sourceHeight * letterboxScale;
      const letterboxPadX = (inputSpec.width - resizedWidth) / 2;
      const letterboxPadY = (inputSpec.height - resizedHeight) / 2;
      const modelPlaneSize = inputSpec.width * inputSpec.height;
      const writeInput = (offset: number, value: number) => {
        if (inputDataType === 'uint8') {
          input[offset] = Math.round(value * 255);
        } else if (inputDataType === 'int8') {
          input[offset] = Math.round(value * 255 - 128);
        } else {
          input[offset] = value;
        }
      };
      const setPixel = (destinationOffset: number, red: number, green: number, blue: number) => {
        if (inputSpec.channelFirst) {
          writeInput(destinationOffset, red);
          writeInput(modelPlaneSize + destinationOffset, green);
          writeInput((modelPlaneSize * 2) + destinationOffset, blue);
        } else {
          writeInput(destinationOffset, red);
          writeInput(destinationOffset + 1, green);
          writeInput(destinationOffset + 2, blue);
        }
      };
      
      for (let y = 0; y < inputSpec.height; y += 1) {
        const destinationRow = y * inputSpec.width * 3;

        for (let x = 0; x < inputSpec.width; x += 1) {
          const destinationOffset = inputSpec.channelFirst
            ? y * inputSpec.width + x
            : destinationRow + (x * 3);
          const insideImage = x >= letterboxPadX
            && x < letterboxPadX + resizedWidth
            && y >= letterboxPadY
            && y < letterboxPadY + resizedHeight;
          if (!insideImage) {
            setPixel(destinationOffset, 114 / 255, 114 / 255, 114 / 255);
            continue;
          }
          const sourceX = Math.min(regionLeft + regionWidth - 1, Math.max(regionLeft, regionLeft + Math.floor((x - letterboxPadX) / letterboxScale)));
          const sourceY = Math.min(sourceHeight - 1, Math.max(0, Math.floor((y - letterboxPadY) / letterboxScale)));
          const sourceRow = sourceY * stride;

          if (planar) {
            const uvX = Math.min(uvWidth - 1, Math.floor(sourceX * uvWidth / sourceWidth));
            const uvY = Math.min(uvHeight - 1, Math.floor(sourceY * uvHeight / sourceHeight));
            const yIndex = sourceRow + sourceX;
            const uvIndex = uvY * uvStride + uvX * uvPixelStride;
            const yValue = yPlane![yIndex];
            const uValue = uPlane![uvIndex];
            const vValue = vPlane![uvInterleaved ? uvIndex + 1 : uvIndex];
            setPixel(destinationOffset,
              Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (vValue - 128) * 1.596)) / 255,
              Math.max(0, Math.min(255, (yValue - 16) * 1.164 - (uValue - 128) * 0.392 - (vValue - 128) * 0.813)) / 255,
              Math.max(0, Math.min(255, (yValue - 16) * 1.164 + (uValue - 128) * 2.017)) / 255,
            );
          } else if (channels === 4) {
            const sourceOffset = sourceRow + (sourceX * channels);
            if (isBgra) {
              setPixel(destinationOffset, pixels![sourceOffset + 2] / 255, pixels![sourceOffset + 1] / 255, pixels![sourceOffset] / 255);
            } else {
              setPixel(destinationOffset, pixels![sourceOffset] / 255, pixels![sourceOffset + 1] / 255, pixels![sourceOffset + 2] / 255);
            }
          } else if (channels === 3) {
            const sourceOffset = sourceRow + (sourceX * channels);
            setPixel(destinationOffset, pixels![sourceOffset] / 255, pixels![sourceOffset + 1] / 255, pixels![sourceOffset + 2] / 255);
          } else if (channels === 1) {
            const sourceOffset = sourceRow + sourceX;
            // Grayscale to RGB
            const val = pixels![sourceOffset] / 255;
            setPixel(destinationOffset, val, val, val);
          }
        }
      }

      const resizeMs = Date.now() - resizeStart;

      const inferenceStart = Date.now();
      const outputs = model.runSync([input.buffer as ArrayBuffer]);
      const inferenceMs = Date.now() - inferenceStart;

      if (outputs.length === 0) {
        runOnJS(onResultsFromWorklet)([], 0, inferenceMs, resizeMs, 'Model returned no output tensors', undefined, regionIndex);
        return;
      }

      const output = new Float32Array(outputs[0]);
      const minimumChannelCount = numClasses + 4;
      const shapeSecondLast = outputShape != null && outputShape.length >= 3
        ? outputShape[outputShape.length - 2]
        : undefined;
      const shapeLast = outputShape != null && outputShape.length >= 3
        ? outputShape[outputShape.length - 1]
        : undefined;
      // Accept both the decoded Ultralytics layout ([1,C,N]) and exports that
      // keep anchors first ([1,N,C]). A few converters retain an objectness
      // channel, so C may be numClasses+5 rather than numClasses+4.
      const shapeIsChannelFirst = shapeSecondLast != null
        && shapeLast != null
        && shapeSecondLast >= minimumChannelCount
        && shapeSecondLast <= minimumChannelCount + 2
        && shapeLast > shapeSecondLast;
      const outputChannelCount = shapeIsChannelFirst
        ? shapeSecondLast!
        : shapeLast != null && shapeLast >= minimumChannelCount && shapeLast <= minimumChannelCount + 2
          ? shapeLast
          : minimumChannelCount;
      const anchors = shapeIsChannelFirst
        ? shapeLast!
        : shapeSecondLast ?? Math.floor(output.length / outputChannelCount);
      const readOutput = (channel: number, anchor: number) => shapeIsChannelFirst
        ? output[channel * anchors + anchor]
        : output[anchor * outputChannelCount + channel];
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
        infectionRatio: number;
      }> = [];
      const classStart = outputChannelCount - numClasses;

      for (let anchor = 0; anchor < anchors; anchor += 1) {
        let classId = -1;
        let classConfidence = 0;
        for (let classIndex = 0; classIndex < numClasses; classIndex += 1) {
          const score = toProbability(readOutput(classStart + classIndex, anchor));
          if (score > classConfidence) {
            classConfidence = score;
            classId = classIndex;
          }
        }
        const objectness = classStart === 5 ? toProbability(readOutput(4, anchor)) : 1;
        const confidence = classConfidence * objectness;
        if (classId < 0 || confidence < (classConfidenceThresholds[classId] ?? confidenceThreshold)) continue;

        const rawX = readOutput(0, anchor);
        const rawY = readOutput(1, anchor);
        const rawW = Math.abs(readOutput(2, anchor));
        const rawH = Math.abs(readOutput(3, anchor));
        const coordinatesAreNormalized = Math.max(rawW, rawH, Math.abs(rawX), Math.abs(rawY)) <= 1.5;
        const modelX = rawX * (coordinatesAreNormalized ? inputSpec.width : 1);
        const modelY = rawY * (coordinatesAreNormalized ? inputSpec.height : 1);
        const modelW = rawW * (coordinatesAreNormalized ? inputSpec.width : 1);
        const modelH = rawH * (coordinatesAreNormalized ? inputSpec.height : 1);
        // Decode the local ROI back into full camera-frame coordinates so a
        // left/right crop result remains attached to its own row.
        const localCenterX = (modelX - letterboxPadX) / letterboxScale;
        const localCenterY = (modelY - letterboxPadY) / letterboxScale;
        const x = (regionLeft + localCenterX) / sourceWidth;
        const y = localCenterY / sourceHeight;
        const w = modelW / letterboxScale / sourceWidth;
        const h = modelH / letterboxScale / sourceHeight;
        if (!Number.isFinite(x) || !Number.isFinite(y) || w < 0.02 || h < 0.02 || w > 1.2 || h > 1.2) continue;

        // A banana model can be overconfident on scenery. Check the centre of
        // each proposed box against the same vegetation mask used for the
        // frame gate. This rejects boxes over walls, screens and furniture
        // even when another leaf is visible elsewhere in the frame.
        const isHealthyPrediction = (classNames[classId] ?? '').toLowerCase().includes('healthy');
        const requiredBoxVegetation = isHealthyPrediction
          ? healthyBoxVegetationThreshold
          : boxVegetationThreshold;
        if (requiredBoxVegetation > 0) {
          let boxVegetationSamples = 0;
          let boxSamples = 0;
          const boxLeft = x - w / 2;
          const boxTop = y - h / 2;
          for (let sampleY = 1; sampleY <= 4; sampleY += 1) {
            for (let sampleX = 1; sampleX <= 4; sampleX += 1) {
              const sampleXNorm = Math.max(0, Math.min(1, boxLeft + (sampleX - 0.5) * w / 4));
              const sampleYNorm = Math.max(0, Math.min(1, boxTop + (sampleY - 0.5) * h / 4));
              const sourceX = Math.min(sourceWidth - 1, Math.floor(sampleXNorm * sourceWidth));
              const sourceY = Math.min(sourceHeight - 1, Math.floor(sampleYNorm * sourceHeight));
              if (isVegetationPixel(sourceX, sourceY)) boxVegetationSamples += 1;
              boxSamples += 1;
            }
          }
          if (boxVegetationSamples / boxSamples < requiredBoxVegetation) continue;
        }

        // Frame coordinates must match the displayed preview. VisionCamera
        // reports when the pixel buffer is presented mirrored, so compensate
        // before assigning a detection to the left or right row.
        const displayX = frame.isMirrored ? 1 - x : x;
        const candidate = { classId, confidence, x: displayX, y, w, h, infectionRatio: 0 };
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
          const left = Math.max(candidate.x - candidate.w / 2, existing.x - existing.w / 2);
          const top = Math.max(candidate.y - candidate.h / 2, existing.y - existing.h / 2);
          const right = Math.min(candidate.x + candidate.w / 2, existing.x + existing.w / 2);
          const bottom = Math.min(candidate.y + candidate.h / 2, existing.y + existing.h / 2);
          const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
          const union = candidate.w * candidate.h + existing.w * existing.h - intersection;
          const iouThreshold = existing.classId === candidate.classId ? 0.45 : 0.75;
          // A single leaf should not simultaneously be reported as two
          // diseases when boxes almost completely overlap. Different leaves
          // can still overlap slightly, so cross-class suppression is stricter.
          if (union > 0 && intersection / union > iouThreshold) {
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
      // Estimate diseased pixels inside each final box on the model tensor.
      // This is the same HSV/leaf-mask/adaptive-threshold idea as the Python
      // implementation, sampled at 32x32 so thin leaf-miner trails are not
      // erased by downsampling. It does not copy a camera frame
      // back to JavaScript or stall the camera thread.
      const computeLiveInfectionRatio = (boxX: number, boxY: number, boxW: number, boxH: number, className: string) => {
        'worklet';
        if (className.toLowerCase().includes('healthy')) return 0;
        const key = className.toLowerCase().replace(/\s+/g, '_');
        const gridSize = 32;
        const size = gridSize * gridSize;
        const gray = liveSeverityScratch.gray;
        const hues = liveSeverityScratch.hues;
        const saturations = liveSeverityScratch.saturations;
        const values = liveSeverityScratch.values;
        const leaf = liveSeverityScratch.leaf;
        const baseLeaf = liveSeverityScratch.baseLeaf;
        const disease = liveSeverityScratch.disease;
        const modelSpecPlaneSize = inputSpec.width * inputSpec.height;
        const readModelChannel = (modelX: number, modelY: number, channel: number) => {
          const pixel = modelY * inputSpec.width + modelX;
          const offset = inputSpec.channelFirst
            ? channel * modelSpecPlaneSize + pixel
            : pixel * 3 + channel;
          const raw = input[offset];
          if (inputDataType === 'uint8') return raw / 255;
          if (inputDataType === 'int8') return (raw + 128) / 255;
          return raw;
        };

        for (let gy = 0; gy < gridSize; gy += 1) {
          for (let gx = 0; gx < gridSize; gx += 1) {
            const nx = Math.max(0, Math.min(1, boxX - boxW / 2 + ((gx + 0.5) / gridSize) * boxW));
            const ny = Math.max(0, Math.min(1, boxY - boxH / 2 + ((gy + 0.5) / gridSize) * boxH));
            const modelX = Math.min(inputSpec.width - 1, Math.floor(nx * inputSpec.width));
            const modelY = Math.min(inputSpec.height - 1, Math.floor(ny * inputSpec.height));
            const index = gy * gridSize + gx;
            const red = readModelChannel(modelX, modelY, 0);
            const green = readModelChannel(modelX, modelY, 1);
            const blue = readModelChannel(modelX, modelY, 2);
            const maxChannel = Math.max(red, green, blue);
            const minChannel = Math.min(red, green, blue);
            const delta = maxChannel - minChannel;
            let hue = 0;
            if (delta > 0) {
              if (maxChannel === red) hue = ((green - blue) / delta) % 6;
              else if (maxChannel === green) hue = (blue - red) / delta + 2;
              else hue = (red - green) / delta + 4;
              hue *= 30;
              if (hue < 0) hue += 180;
            }
            const saturation = maxChannel === 0 ? 0 : (delta / maxChannel) * 255;
            const value = maxChannel * 255;
            hues[index] = hue;
            saturations[index] = saturation;
            values[index] = value;
            gray[index] = red * 0.2126 + green * 0.7152 + blue * 0.0722;
            baseLeaf[index] = hue >= 20 && hue <= 95 && saturation >= 20 && value >= 20 ? 1 : 0;
          }
        }

        const isLeafMiner = key.includes('leaf_miner');
        const isMosaic = key.includes('mosaic');
        const isSpotDisease = key.includes('early_blight') || key.includes('late_blight');
        const isLateBlight = key.includes('late_blight');
        const isSpiderMite = key.includes('spider_mites');
        const isLeafMold = key.includes('leaf_mold');
        const isBrightDisease = key.includes('yellow_leaf_curl') || isLeafMold || isSpiderMite;
        const isDarkDisease = !isBrightDisease && !isLeafMiner && !isMosaic;

        const diseaseColor = (index: number) => {
          const hue = hues[index];
          const saturation = saturations[index];
          const value = values[index];
          const yellowBrown = hue >= 0 && hue <= 35 && saturation >= 30 && value >= 20 && value <= 220;
          if (key.includes('septoria')) return (hue >= 5 && hue <= 40 && saturation >= 40 && value >= 20 && value <= 220) || (hue <= 45 && saturation >= 20 && value <= 130);
          if (key.includes('early_blight')) return (hue >= 5 && hue <= 40 && saturation >= 45 && value >= 20 && value <= 220) || (hue <= 45 && saturation >= 20 && value >= 20 && value <= 200);
          if (key.includes('late_blight')) return hue >= 0 && hue <= 45 && saturation >= 25 && value >= 15 && value <= 190;
          if (key.includes('leaf_mold')) return hue >= 15 && hue <= 40 && saturation >= 30 && saturation <= 180 && value >= 50 && value <= 220;
          if (key.includes('yellow_leaf_curl')) return hue >= 15 && hue <= 40 && saturation >= 70 && value >= 100;
          if (key.includes('cordana')) return yellowBrown || (hue <= 35 && saturation >= 20 && value <= 120);
          if (key.includes('pestalotiopsis')) return hue <= 45 && saturation >= 30 && value <= 190;
          if (key.includes('sigatoka')) return hue <= 50 && saturation >= 25 && value <= 200;
          if (isLeafMiner || isMosaic || isSpiderMite) return false;
          return yellowBrown || (saturation >= 20 && value <= 110);
        };
        const radius = 4;
        for (let y = 0; y < gridSize; y += 1) {
          for (let x = 0; x < gridSize; x += 1) {
            const index = y * gridSize + x;
            let sum = 0;
            let count = 0;
            for (let dy = -radius; dy <= radius; dy += 1) {
              for (let dx = -radius; dx <= radius; dx += 1) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize) {
                  sum += gray[ny * gridSize + nx];
                  count += 1;
                }
              }
            }
            const local = sum / Math.max(1, count);
            const localContrast = Math.abs(gray[index] - local);
            let hasGreenNeighbour = false;
            if ((isLeafMiner || isSpotDisease || isSpiderMite || isLeafMold) && baseLeaf[index] === 0) {
              for (let dy = -1; dy <= 1 && !hasGreenNeighbour; dy += 1) {
                for (let dx = -1; dx <= 1; dx += 1) {
                  const nx = x + dx;
                  const ny = y + dy;
                  if (nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize && baseLeaf[ny * gridSize + nx] !== 0) {
                    hasGreenNeighbour = true;
                    break;
                  }
                }
              }
            }
            const paleLeafMinerTrail = isLeafMiner
              && hasGreenNeighbour
              && saturations[index] < 110
              && values[index] > 100
              && localContrast > 0.03;
            const paleSymptom = paleLeafMinerTrail || ((isSpiderMite || isLeafMold)
              && (baseLeaf[index] !== 0 || hasGreenNeighbour)
              && saturations[index] < 140
              && values[index] > 100
              && localContrast > 0.025);
            const neutralBlightSpot = isSpotDisease
              && (baseLeaf[index] !== 0 || hasGreenNeighbour)
              && saturations[index] >= (isLateBlight ? 25 : 0)
              && saturations[index] <= 130
              && values[index] >= 35
              && values[index] <= 230
              && localContrast > 0.025;
            leaf[index] = baseLeaf[index] !== 0 || paleSymptom || neutralBlightSpot ? 1 : 0;
            const adaptiveDisease = isBrightDisease
              ? baseLeaf[index] !== 0 && gray[index] > local + (5 / 255)
              : isDarkDisease && gray[index] < local - (5 / 255);
            disease[index] = diseaseColor(index)
              || adaptiveDisease
              || paleSymptom
              || neutralBlightSpot
              || (isMosaic && baseLeaf[index] !== 0 && localContrast > 0.04)
              ? 1
              : 0;
          }
        }
        const morphology = (source: Uint8Array, dilate: boolean, result: Uint8Array) => {
          for (let y = 0; y < gridSize; y += 1) {
            for (let x = 0; x < gridSize; x += 1) {
              let value = dilate ? 0 : 1;
              for (let dy = -1; dy <= 1; dy += 1) {
                for (let dx = -1; dx <= 1; dx += 1) {
                  const nx = x + dx;
                  const ny = y + dy;
                  const sample = nx >= 0 && nx < gridSize && ny >= 0 && ny < gridSize
                    ? source[ny * gridSize + nx]
                    : 0;
                  value = dilate ? Math.max(value, sample) : Math.min(value, sample);
                }
              }
              result[y * gridSize + x] = value;
            }
          }
          return result;
        };
        const opened = morphology(morphology(disease, false, liveSeverityScratch.morphologyA), true, liveSeverityScratch.morphologyB);
        // At the sampled resolution, a leaf-miner trail can be only one cell
        // wide. Preserve those cells instead of eroding the complete trail.
        const cleaned = isLeafMiner || isSpotDisease
          ? disease
          : morphology(morphology(opened, true, liveSeverityScratch.morphologyA), false, liveSeverityScratch.morphologyB);
        let leafPixels = 0;
        let diseasePixels = 0;
        for (let index = 0; index < size; index += 1) {
          if (leaf[index] !== 0) {
            leafPixels += 1;
            if (cleaned[index] !== 0) diseasePixels += 1;
          }
        }
        return leafPixels === 0 ? 0 : Math.max(0, Math.min(1, diseasePixels / leafPixels));
      };
      const selectedWithSeverity = selected.map(candidate => {
        // Severity sampling reads the letterboxed model tensor. Convert the
        // full-frame box back to local ROI coordinates before sampling it.
        const sourceCenterX = frame.isMirrored ? 1 - candidate.x : candidate.x;
        const localCenterX = (sourceCenterX * sourceWidth - regionLeft) / regionWidth;
        const modelBoxX = (localCenterX * resizedWidth + letterboxPadX) / inputSpec.width;
        const modelBoxY = (candidate.y * sourceHeight * letterboxScale + letterboxPadY) / inputSpec.height;
        const modelBoxW = candidate.w * sourceWidth * letterboxScale / inputSpec.width;
        const modelBoxH = candidate.h * sourceHeight * letterboxScale / inputSpec.height;
        return {
          ...candidate,
          infectionRatio: computeLiveInfectionRatio(
            modelBoxX,
            modelBoxY,
            modelBoxW,
            modelBoxH,
            classNames[candidate.classId] ?? '',
          ),
        };
      });
      const results: WorkletDetection[] = selectedWithSeverity.map(candidate => ({ ...candidate }));
      const totalDets = candidates.length;

      const debugMessage =
        `Frame: ${sourceWidth}x${sourceHeight} | Channels: ${channels}\n`
        + `Tensor: ${output.length} | Layout: ${shapeIsChannelFirst ? 'channels-first' : 'anchors-first'} | Channels: ${outputChannelCount} | Anchors: ${anchors}\n`
        + `ROI: ${regionIndex === 0 ? 'L' : 'R'} | Vegetation: ${Math.round(vegetationRatio * 100)}%\n`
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
        frameQuality,
        regionIndex,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      runOnJS(onResultsFromWorklet)([], 0, 0, 0, `Frame processing error: ${message}`, undefined, regionIndex);
    } finally {
      isProcessing.value = false;
      frame.dispose();
    }
  }, [isDetecting, model, onResultsFromWorklet, outputShape, isProcessing, lastInferenceTime, lastNoLeafReport, analysisRegion, inputBuffer, vegetationMask, visitedVegetation, vegetationStack, liveSeverityScratch, numClasses, classNames, classConfidenceThresholds, confidenceThreshold, vegetationThreshold, boxVegetationThreshold, healthyBoxVegetationThreshold, inputSpec.width, inputSpec.height, inputSpec.channelFirst, inputDataType]);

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
    stabilizedDetectionsRef.current = [];
    missedDetectionFramesRef.current = 0;
    regionDetectionsRef.current = { left: [], right: [] };
    analysisRegion.value = 0;

    if (detecting) {
      setDebugInfo('Starting detection...');
    } else {
      setDetections([]);
      dosageHistoryRef.current = [];
      setSeverity(calculateFrameSeverity([]));
      setQuality({ status: 'no-leaf', vegetationRatio: 0, brightness: 0 });
      setMetrics({ fps: 0, inferenceTime: 0 });
      setDebugInfo('Detection stopped.');
    }
  }, [model, isProcessing, lastInferenceTime, lastNoLeafReport, analysisRegion]);

  return {
    isReady: tensorflow.state === 'loaded',
    isDetecting,
    detections,
    severity,
    metrics,
    quality,
    frameOutput,
    setDetecting,
    debugInfo,
  };
};
