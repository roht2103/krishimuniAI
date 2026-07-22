export interface Detection {
  classId: number;
  className: string;
  confidence: number;
  x: number; // Box center X relative to frame (0-1)
  y: number; // Box center Y relative to frame (0-1)
  w: number; // Box width relative to frame (0-1)
  h: number; // Box height relative to frame (0-1)
}

const CLASS_NAMES = [
  'Early Blight',
  'Healthy',
  'Late Blight',
  'Leaf Miner',
  'Leaf Mold',
  'Mosaic Virus',
  'Septoria',
  'Spider Mites',
  'Yellow Leaf Curl Virus'
];

/**
 * Parses YOLO11 TFLite output tensor and applies NMS.
 * TFLite output tensors for YOLO are typically flattened Float32Array.
 * Based on NHWC standard in TFLite, the shape is likely [1, 8400, 13] (where 13 = 4 bbox + 9 classes).
 * If the model was not transposed, it could be [1, 13, 8400].
 */
export const parseYoloTFLiteOutput = (
  data: Float32Array,
  confidenceThreshold: number = 0.25,
  iouThreshold: number = 0.45
): Detection[] => {
  const numClasses = CLASS_NAMES.length; // 9
  const numChannels = numClasses + 4; // 13
  
  // Total elements = 8400 * 13 = 109200
  // Let's determine if it's 8400 x 13 or 13 x 8400.
  const anchors = data.length / numChannels;
  
  if (!Number.isInteger(anchors)) {
    console.error(`[TFLite] Unexpected output size: ${data.length}`);
    return [];
  }

  const detections: Detection[] = [];

  // Assuming TFLite transposed shape: [1, anchors, channels] -> [1, 8400, 13]
  // Each anchor is contiguous in memory: [x, y, w, h, c0, c1, ..., c8]
  // If we detect the max values are completely out of range (like x,y > 1) 
  // but wait, YOLO predicts x, y, w, h usually in pixel coordinates (e.g., 0-640) or normalized (0-1).
  // Ultralytics YOLOv8/11 outputs x,y,w,h in absolute pixels of the input size (e.g. 640x640).

  for (let i = 0; i < anchors; i++) {
    const offset = i * numChannels;
    
    // Find highest class confidence
    let maxClassConf = 0;
    let maxClassId = -1;
    
    for (let c = 0; c < numClasses; c++) {
      const conf = data[offset + 4 + c];
      if (conf > maxClassConf) {
        maxClassConf = conf;
        maxClassId = c;
      }
    }

    if (maxClassConf >= confidenceThreshold) {
      // Bounding boxes from Ultralytics are typically absolute to model input size (e.g. 640)
      const cx = data[offset + 0] / 640.0;
      const cy = data[offset + 1] / 640.0;
      const w = data[offset + 2] / 640.0;
      const h = data[offset + 3] / 640.0;

      detections.push({
        classId: maxClassId,
        className: CLASS_NAMES[maxClassId],
        confidence: maxClassConf,
        x: cx,
        y: cy,
        w: w,
        h: h
      });
    }
  }

  // If we found zero detections, maybe it's in ONNX format [1, 13, 8400]?
  // We can add a fallback parser if needed, but TFLite is standard NHWC.
  
  return applyNMS(detections, iouThreshold);
};

const applyNMS = (detections: Detection[], iouThreshold: number): Detection[] => {
  // Sort by confidence descending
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
