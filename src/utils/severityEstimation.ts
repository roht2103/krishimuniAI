import { Detection } from '../models/Detection';

export type SeverityLevel = 'Healthy' | 'Mild' | 'Moderate' | 'Severe';

export interface DiseaseSeveritySummary {
  count: number;
  severity: SeverityLevel;
  avgRatio: number;
}

export interface FrameSeverity {
  dosagePct: number;
  smoothedDosagePct?: number;
  severity: SeverityLevel;
  rawRatio: number;
  numDetections: number;
  infectedLeaves: number;
  healthyLeaves: number;
  diseaseSummary: Record<string, DiseaseSeveritySummary>;
}

export interface PlanarRgbFrame {
  data: Float32Array;
  width: number;
  height: number;
}

const clamp = (value: number, minimum = 0, maximum = 1) =>
  Math.max(minimum, Math.min(maximum, value));

const isHealthy = (className: string) => className.toLowerCase().includes('healthy');

const diseaseRanges = (className: string): Array<[number, number, number, number, number, number]> => {
  const key = className.toLowerCase().replace(/\s+/g, '_');

  if (key.includes('septoria')) {
    return [[5, 40, 20, 40, 255, 220], [0, 20, 0, 45, 255, 130]];
  }
  if (key.includes('early_blight')) {
    return [[5, 45, 20, 40, 255, 220], [0, 20, 20, 45, 255, 200]];
  }
  if (key.includes('late_blight')) {
    // Brown/necrotic leaf lesions only. Do not use a low-saturation dark
    // range here: that also matches soil, shadows, bark, and backgrounds.
    return [[0, 25, 15, 45, 255, 190]];
  }
  if (key.includes('leaf_mold')) {
    return [[15, 30, 50, 40, 180, 220]];
  }
  if (key.includes('yellow_leaf_curl')) {
    return [[15, 70, 100, 40, 255, 255]];
  }
  if (key.includes('cordana')) {
    return [[0, 25, 15, 45, 255, 220], [0, 20, 0, 35, 255, 120]];
  }
  if (key.includes('pestalotiopsis')) {
    return [[0, 30, 15, 45, 255, 190], [0, 20, 0, 35, 255, 110]];
  }
  if (key.includes('sigatoka')) {
    return [[0, 25, 15, 50, 255, 200], [0, 20, 0, 35, 255, 120]];
  }
  if (key.includes('leaf_miner') || key.includes('mosaic') || key.includes('spider_mites')) {
    // These are texture/pale-symptom diseases; color ranges alone are too
    // broad and are handled with local contrast below.
    return [];
  }

  return [[0, 30, 20, 35, 255, 220], [0, 0, 0, 180, 80, 90]];
};

const rgbToHsv = (red: number, green: number, blue: number) => {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;

  if (delta > 0) {
    if (max === red) hue = ((green - blue) / delta) % 6;
    else if (max === green) hue = (blue - red) / delta + 2;
    else hue = (red - green) / delta + 4;
    hue *= 30; // OpenCV HSV hue is half of the 0..360 degree hue.
    if (hue < 0) hue += 180;
  }

  return {
    hue,
    saturation: max === 0 ? 0 : (delta / max) * 255,
    value: max * 255,
  };
};

const inRange = (
  hue: number,
  saturation: number,
  value: number,
  range: [number, number, number, number, number, number],
) => hue >= range[0] && hue <= range[3]
  && saturation >= range[1] && saturation <= range[4]
  && value >= range[2] && value <= range[5];

const morphology = (mask: Uint8Array, width: number, height: number, dilate: boolean) => {
  const result = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let match = dilate ? 0 : 1;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          const value = nx >= 0 && nx < width && ny >= 0 && ny < height
            ? mask[ny * width + nx]
            : 0;
          if (dilate) match = Math.max(match, value);
          else match = Math.min(match, value);
        }
      }
      result[y * width + x] = match;
    }
  }
  return result;
};

const openAndClose = (mask: Uint8Array, width: number, height: number) => {
  const opened = morphology(morphology(mask, width, height, false), width, height, true);
  const closed = morphology(morphology(opened, width, height, true), width, height, false);
  return closed;
};

const localMean = (integral: Float32Array, width: number, height: number, x: number, y: number, radius: number) => {
  const left = Math.max(0, x - radius);
  const top = Math.max(0, y - radius);
  const right = Math.min(width - 1, x + radius);
  const bottom = Math.min(height - 1, y + radius);
  const stride = width + 1;
  const sum = integral[(bottom + 1) * stride + right + 1]
    - integral[top * stride + right + 1]
    - integral[(bottom + 1) * stride + left]
    + integral[top * stride + left];
  return sum / ((right - left + 1) * (bottom - top + 1));
};

/**
 * Ports the Python HSV/leaf-mask severity calculation to the normalized
 * NCHW tensor already produced by the instant ONNX pipeline. CLAHE is
 * represented by local luminance contrast enhancement; this avoids adding
 * OpenCV to the Android application while retaining the same masks,
 * adaptive threshold, and morphology stages.
 */
export const calculateInfectionRatio = (
  frame: PlanarRgbFrame,
  detection: Detection,
): number => {
  // Live TFLite detections use normalized centre coordinates. The instant
  // ONNX parser keeps pixel-space top-left coordinates for its image overlay.
  // Accept both representations so the same severity code works in both
  // pipelines without changing the existing overlay contract.
  const isPixelTopLeftBox = Math.max(
    Math.abs(detection.x),
    Math.abs(detection.y),
    Math.abs(detection.w),
    Math.abs(detection.h),
  ) > 1.5;
  const left = isPixelTopLeftBox
    ? Math.max(0, Math.floor(detection.x))
    : Math.max(0, Math.floor((detection.x - detection.w / 2) * frame.width));
  const top = isPixelTopLeftBox
    ? Math.max(0, Math.floor(detection.y))
    : Math.max(0, Math.floor((detection.y - detection.h / 2) * frame.height));
  const right = isPixelTopLeftBox
    ? Math.min(frame.width, Math.ceil(detection.x + detection.w))
    : Math.min(frame.width, Math.ceil((detection.x + detection.w / 2) * frame.width));
  const bottom = isPixelTopLeftBox
    ? Math.min(frame.height, Math.ceil(detection.y + detection.h))
    : Math.min(frame.height, Math.ceil((detection.y + detection.h / 2) * frame.height));
  if (right <= left || bottom <= top) return 0;

  // Keep lesion sampling dense enough that small spots are represented. A
  // 400px crop is sampled pixel-for-pixel; larger crops are downsampled by
  // at most 2x instead of skipping every third pixel.
  const step = Math.max(1, Math.ceil(Math.max(right - left, bottom - top) / 400));
  const width = Math.max(1, Math.ceil((right - left) / step));
  const height = Math.max(1, Math.ceil((bottom - top) / step));
  const size = width * height;
  const redValues = new Float32Array(size);
  const greenValues = new Float32Array(size);
  const blueValues = new Float32Array(size);
  const grayValues = new Float32Array(size);
  const integral = new Float32Array((width + 1) * (height + 1));
  const channelSize = frame.width * frame.height;

  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    const sourceY = Math.min(frame.height - 1, top + y * step);
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(frame.width - 1, left + x * step);
      const pixel = sourceY * frame.width + sourceX;
      const index = y * width + x;
      const red = clamp(frame.data[pixel] ?? 0);
      const green = clamp(frame.data[channelSize + pixel] ?? 0);
      const blue = clamp(frame.data[(channelSize * 2) + pixel] ?? 0);
      const gray = (red * 0.2126) + (green * 0.7152) + (blue * 0.0722);
      redValues[index] = red;
      greenValues[index] = green;
      blueValues[index] = blue;
      grayValues[index] = gray;
      rowSum += gray;
      integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + rowSum;
    }
  }

  const leafMask = new Uint8Array(size);
  const baseLeafMask = new Uint8Array(size);
  const diseaseMask = new Uint8Array(size);
  const ranges = diseaseRanges(detection.className);
  const diseaseKey = detection.className.toLowerCase().replace(/\s+/g, '_');
  const isLeafMiner = diseaseKey.includes('leaf_miner');
  const isMosaic = diseaseKey.includes('mosaic');
  const isSpotDisease = diseaseKey.includes('early_blight') || diseaseKey.includes('late_blight');
  const isLateBlight = diseaseKey.includes('late_blight');
  const isSpiderMite = diseaseKey.includes('spider_mites');
  const isLeafMold = diseaseKey.includes('leaf_mold');
  const isBrightDisease = diseaseKey.includes('yellow_leaf_curl')
    || isLeafMold
    || isSpiderMite;
  const isDarkDisease = !isBrightDisease && !isLeafMiner && !isMosaic;
  const adaptiveRadius = Math.max(1, Math.round(10 / step));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const hsv = rgbToHsv(redValues[index], greenValues[index], blueValues[index]);
      baseLeafMask[index] = hsv.hue >= 20 && hsv.hue <= 95
        && hsv.saturation >= 20 && hsv.value >= 20 ? 1 : 0;
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const local = localMean(integral, width, height, x, y, adaptiveRadius);
      const enhancedGray = clamp((grayValues[index] - local) * 1.2 + local);
      const hsv = rgbToHsv(redValues[index], greenValues[index], blueValues[index]);
      const baseLeaf = baseLeafMask[index];
      const localContrast = Math.abs(grayValues[index] - local);
      let hasGreenNeighbour = false;
      if ((isLeafMiner || isSpotDisease || isSpiderMite || isLeafMold) && baseLeaf === 0) {
        for (let dy = -1; dy <= 1 && !hasGreenNeighbour; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height && baseLeafMask[ny * width + nx] !== 0) {
              hasGreenNeighbour = true;
              break;
            }
          }
        }
      }
      const paleLeafMinerTrail = isLeafMiner
        && hasGreenNeighbour
        && hsv.saturation < 110
        && hsv.value > 100
        && localContrast > 0.03;
      const paleSymptom = paleLeafMinerTrail || ((isSpiderMite || isLeafMold)
        && (baseLeaf !== 0 || hasGreenNeighbour)
        && hsv.saturation < 140
        && hsv.value > 100
        && localContrast > 0.025);
      const neutralBlightSpot = isSpotDisease
        && (baseLeaf !== 0 || hasGreenNeighbour)
        // Keep neutral/gray lesion support, but reject near-gray shadows and
        // soil. Late blight lesions still have a visible brown chroma.
        && hsv.saturation >= (isLateBlight ? 25 : 0)
        && hsv.saturation <= 130
        && hsv.value >= 35
        && hsv.value <= 230
        && localContrast > 0.025;
      leafMask[index] = baseLeaf || paleSymptom || neutralBlightSpot ? 1 : 0;
      const adaptiveDisease = isBrightDisease
        ? baseLeaf !== 0 && enhancedGray > local + (5 / 255)
        : isDarkDisease && enhancedGray < local - (5 / 255);
      let diseased = adaptiveDisease;
      for (const range of ranges) {
        if (inRange(hsv.hue, hsv.saturation, hsv.value, range)) {
          diseased = true;
          break;
        }
      }
      if (paleSymptom || neutralBlightSpot || (isMosaic && baseLeaf !== 0 && localContrast > 0.04)) diseased = true;
      diseaseMask[index] = diseased ? 1 : 0;
    }
  }

  // Small brown lesions are clinically important. Opening/closing can erase
  // them completely at the mobile sampling resolution, so preserve the raw
  // mask for spot diseases and keep morphology for noisy texture diseases.
  const cleanedDiseaseMask = isSpotDisease ? diseaseMask : openAndClose(diseaseMask, width, height);
  let diseasePixels = 0;
  let leafPixels = 0;
  for (let index = 0; index < size; index += 1) {
    if (leafMask[index] !== 0) {
      leafPixels += 1;
      if (cleanedDiseaseMask[index] !== 0) diseasePixels += 1;
    }
  }

  return leafPixels === 0 ? 0 : clamp(diseasePixels / leafPixels);
};

export const calculateFrameSeverity = (detections: Detection[]): FrameSeverity => {
  if (detections.length === 0) {
    return {
      dosagePct: 0,
      severity: 'Healthy',
      rawRatio: 0,
      numDetections: 0,
      infectedLeaves: 0,
      healthyLeaves: 0,
      diseaseSummary: {},
    };
  }

  let totalLeafArea = 0;
  let infectedLeafArea = 0;
  let weightedInfection = 0;
  let weightedArea = 0;
  let infectedLeaves = 0;
  let healthyLeaves = 0;
  let worstLeafInfection = 0;
  const stats: Record<string, { count: number; severitySum: number }> = {};

  for (const detection of detections) {
    const area = Math.max(detection.w * detection.h, 0.000001);
    totalLeafArea += area;
    if (isHealthy(detection.className)) {
      healthyLeaves += 1;
      continue;
    }

    infectedLeaves += 1;
    infectedLeafArea += area;
    const ratio = clamp(detection.infectionRatio ?? 0);
    worstLeafInfection = Math.max(worstLeafInfection, ratio);
    weightedInfection += ratio * area;
    weightedArea += area;
    if (!stats[detection.className]) stats[detection.className] = { count: 0, severitySum: 0 };
    stats[detection.className].count += 1;
    stats[detection.className].severitySum += ratio;
  }

  if (infectedLeaves === 0) {
    return {
      dosagePct: 0,
      severity: 'Healthy',
      rawRatio: 0,
      numDetections: detections.length,
      infectedLeaves: 0,
      healthyLeaves,
      diseaseSummary: {},
    };
  }

  const averageInfection = weightedArea > 0 ? weightedInfection / weightedArea : 0;
  const infectedFraction = totalLeafArea > 0 ? infectedLeafArea / totalLeafArea : 0;
  const rawRatio = averageInfection * infectedFraction;
  const fieldDosage = rawRatio * 150;
  // Do not let several healthy detections hide one badly infected leaf. The
  // floor follows the same per-leaf thresholds used by disease severity:
  // moderate infection starts at 15%, severe infection at 40%.
  const worstLeafFloor = worstLeafInfection >= 0.25
    ? 40
    : worstLeafInfection >= 0.10
      ? 15
      : worstLeafInfection * 150;
  const dosagePct = Math.round(Math.min(Math.max(fieldDosage, worstLeafFloor), 100));
  const severity: SeverityLevel = dosagePct < 15 ? 'Mild' : dosagePct < 40 ? 'Moderate' : 'Severe';
  const diseaseSummary: Record<string, DiseaseSeveritySummary> = {};

  for (const [disease, info] of Object.entries(stats)) {
    const avgRatio = info.count > 0 ? info.severitySum / info.count : 0;
    diseaseSummary[disease] = {
      count: info.count,
      avgRatio,
      severity: avgRatio < 0.10 ? 'Mild' : avgRatio < 0.25 ? 'Moderate' : 'Severe',
    };
  }

  return {
    dosagePct,
    severity,
    rawRatio,
    numDetections: detections.length,
    infectedLeaves,
    healthyLeaves,
    diseaseSummary,
  };
};

export const addDosageToHistory = (history: number[], dosagePct: number, windowSize = 5) => {
  history.push(dosagePct);
  while (history.length > windowSize) history.shift();
  return Math.round(history.reduce((sum, value) => sum + value, 0) / Math.max(1, history.length));
};
