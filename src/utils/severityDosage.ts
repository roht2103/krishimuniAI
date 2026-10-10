import type { SeverityLevel } from './severityEstimation';

/** Display-only dosage guidance for the severity shown in detection cards. */
const DOSAGE_BY_SEVERITY: Record<SeverityLevel, number> = {
  Healthy: 20,
  Mild: 40,
  Moderate: 70,
  Severe: 100,
};

export const severityDosagePercent = (
  severity: SeverityLevel,
  hasDetection: boolean,
): number => hasDetection ? DOSAGE_BY_SEVERITY[severity] : 0;
