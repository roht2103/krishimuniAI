import type { SeverityLevel } from './severityEstimation';

/**
 * The operator-visible dosage guidance. This is also the dosage sent to
 * E-Bull, so the value shown in the row card always agrees with its level.
 */
const DOSAGE_BY_SEVERITY: Record<SeverityLevel, number> = {
  Healthy: 25,
  Mild: 50,
  Moderate: 75,
  Severe: 100,
};

export const severityDosagePercent = (
  severity: SeverityLevel,
  hasDetection: boolean,
): number => hasDetection ? DOSAGE_BY_SEVERITY[severity] : 0;
