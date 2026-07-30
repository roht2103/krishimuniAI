import { Detection } from '../models/Detection';

export type { Detection } from '../models/Detection';

const DEFAULT_CLASS_NAMES = [
  'Early Blight',
  'Healthy',
  'Late Blight',
  'Leaf Miner',
  'Leaf Mold',
  'Mosaic Virus',
  'Septoria',
  'Spider Mites',
  'Yellow Leaf Curl Virus',
];

export const parseYoloTFLiteOutput = (
  data: Float32Array,
  classNames: string[] = DEFAULT_CLASS_NAMES,
  confidenceThreshold: number = 0.25,
  iouThreshold: number = 0.45,
): Detection[] => {
  const numClasses = classNames.length;
  const numChannels = numClasses + 4;
  const anchors = data.length / numChannels;

  if (!Number.isInteger(anchors)) {
    console.error(`[TFLite] Unexpected output size: ${data.length}`);
    return [];
  }

  const detections: Detection[] = [];

  for (let i = 0; i < anchors; i += 1) {
    const offset = i * numChannels;

    let maxClassConf = 0;
    let maxClassId = -1;

    for (let c = 0; c < numClasses; c += 1) {
      const conf = data[offset + 4 + c];
      if (conf > maxClassConf) {
        maxClassConf = conf;
        maxClassId = c;
      }
    }

    if (maxClassId < 0 || maxClassConf < confidenceThreshold) continue;

    const cx = data[offset + 0] / 640.0;
    const cy = data[offset + 1] / 640.0;
    const w = data[offset + 2] / 640.0;
    const h = data[offset + 3] / 640.0;

    detections.push({
      classId: maxClassId,
      className: classNames[maxClassId] ?? `Class ${maxClassId}`,
      confidence: maxClassConf,
      x: cx,
      y: cy,
      w,
      h,
      width: w,
      height: h,
    });
  }

  return applyNMS(detections, iouThreshold);
};

const applyNMS = (detections: Detection[], iouThreshold: number): Detection[] => {
  detections.sort((a, b) => b.confidence - a.confidence);

  const results: Detection[] = [];

  for (const det of detections) {
    let keep = true;
    for (const res of results) {
      if (det.classId === res.classId) {
        const iou = calculateIoU(det, res);
        if (iou > iouThreshold) {
          keep = false;
          break;
        }
      }
    }

    if (keep) {
      results.push(det);
    }
  }

  return results;
};

const calculateIoU = (boxA: Detection, boxB: Detection): number => {
  const xA = Math.max(boxA.x - boxA.w / 2, boxB.x - boxB.w / 2);
  const yA = Math.max(boxA.y - boxA.h / 2, boxB.y - boxB.h / 2);
  const xB = Math.min(boxA.x + boxA.w / 2, boxB.x + boxB.w / 2);
  const yB = Math.min(boxA.y + boxA.h / 2, boxB.y + boxB.h / 2);

  const interArea = Math.max(0, xB - xA) * Math.max(0, yB - yA);
  if (interArea === 0) return 0;

  const boxAArea = boxA.w * boxA.h;
  const boxBArea = boxB.w * boxB.h;

  return interArea / (boxAArea + boxBArea - interArea);
};