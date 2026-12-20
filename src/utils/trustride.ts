import type {
  BackupDriverCandidate,
  CancellationCategory,
  CommuteGroup,
  CommuteRide,
  ReliabilityRecord,
} from '../types/trustride';

export interface ReliabilityScoreBreakdown {
  score: number;
  baseScore: number;
  completionBonus: number;
  punctualityRate: number;
  earlyCount: number;
  emergencyCount: number;
  lateCount: number;
  noShowCount: number;
  excusedCount: number;
  totalPenalty: number;
  tierLabel: 'Exemplary' | 'Reliable' | 'Watch' | 'Restricted';
}

export const SCORE_RULES = {
  baseScore: 86,
  completedOnTimeDelta: 1,
  completedLateDelta: -1,
  earlyCancelPenalty: -2,
  emergencyCancelPenalty: 0,
  lateCancelPenalty: -8,
  noShowPenalty: -15,
  maxCompletionBonus: 14,
} as const;

export function calculateReliabilityScore(
  records: ReliabilityRecord[],
  userId?: string
): ReliabilityScoreBreakdown {
  const scoped = userId ? records.filter((r) => r.userId === userId) : records;
  let completionDelta = 0;
  let completedTotal = 0;
  let onTimeTotal = 0;
  let earlyCount = 0;
  let emergencyCount = 0;
  let lateCount = 0;
  let noShowCount = 0;
  let excusedCount = 0;
  let totalPenalty = 0;

  for (const record of scoped) {
    if (record.excusedByAppeal) {
      excusedCount += 1;
      continue;
    }
    switch (record.type) {
      case 'completed_ontime':
        completedTotal += 1;
        onTimeTotal += 1;
        completionDelta += SCORE_RULES.completedOnTimeDelta;
        break;
      case 'completed_late':
        completedTotal += 1;
        completionDelta += SCORE_RULES.completedLateDelta;
        break;
      case 'early':
        earlyCount += 1;
        totalPenalty += Math.abs(SCORE_RULES.earlyCancelPenalty);
        break;
      case 'emergency':
        emergencyCount += 1;
        totalPenalty += Math.abs(SCORE_RULES.emergencyCancelPenalty);
        break;
      case 'late':
        lateCount += 1;
        totalPenalty += Math.abs(SCORE_RULES.lateCancelPenalty);
        break;
      case 'no_show':
        noShowCount += 1;
        totalPenalty += Math.abs(SCORE_RULES.noShowPenalty);
        break;
    }
  }

  const completionBonus = Math.min(SCORE_RULES.maxCompletionBonus, Math.max(-10, completionDelta));
  const rawScore = SCORE_RULES.baseScore + completionBonus - totalPenalty;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const punctualityRate =
    completedTotal === 0 ? 100 : Math.round((onTimeTotal / completedTotal) * 100);

  let tierLabel: ReliabilityScoreBreakdown['tierLabel'] = 'Reliable';
  if (score >= 92) tierLabel = 'Exemplary';
  else if (score >= 80) tierLabel = 'Reliable';
  else if (score >= 65) tierLabel = 'Watch';
  else tierLabel = 'Restricted';

  return {
    score,
    baseScore: SCORE_RULES.baseScore,
    completionBonus,
    punctualityRate,
    earlyCount,
    emergencyCount,
    lateCount,
    noShowCount,
    excusedCount,
    totalPenalty,
    tierLabel,
  };
}

export interface CancellationAssessment {
  category: CancellationCategory;
  label: string;
  refundPct: number;
  scoreDelta: number;
  policySummary: string;
  triggersImmediateBackup: boolean;
}

export function categorizeCancellation(params: {
  minutesBeforePickup: number;
  isEmergency: boolean;
  isNoShow?: boolean;
}): CancellationAssessment {
  if (params.isNoShow || params.minutesBeforePickup <= -10) {
    return {
      category: 'no_show',
      label: 'Confirmed No-Show',
      refundPct: 100,
      scoreDelta: SCORE_RULES.noShowPenalty,
      policySummary:
        'Full refund issued immediately. Driver receives a confirmed no-show deduction, eligible for appeal within 48 hours.',
      triggersImmediateBackup: true,
    };
  }

  if (params.isEmergency) {
    return {
      category: 'emergency',
      label: 'Emergency Cancellation',
      refundPct: 100,
      scoreDelta: SCORE_RULES.emergencyCancelPenalty,
      policySummary:
        'Zero penalty pending verification. Full fare refund to affected riders and automatic backup matching engaged.',
      triggersImmediateBackup: true,
    };
  }

  if (params.minutesBeforePickup >= 120) {
    return {
      category: 'early',
      label: 'Early Cancellation',
      refundPct: 100,
      scoreDelta: SCORE_RULES.earlyCancelPenalty,
      policySummary:
        'Cancelled 2+ hours before pickup. Minimal reliability impact and full fare refunded with early backup scheduling.',
      triggersImmediateBackup: false,
    };
  }

  return {
    category: 'late',
    label: 'Late Cancellation',
    refundPct: 100,
    scoreDelta: SCORE_RULES.lateCancelPenalty,
    policySummary:
      'Cancelled within 2 hours of pickup. Full refund plus priority backup dispatch; late deduction logged transparently.',
    triggersImmediateBackup: true,
  };
}

export function rankBackupDrivers(
  candidates: BackupDriverCandidate[],
  options: {
    seatsNeeded: number;
    rejectedIds?: string[];
    preselectedIds?: string[];
    preferGroupName?: string;
    onlyExternal?: boolean;
  }
): BackupDriverCandidate[] {
  const rejected = new Set(options.rejectedIds ?? []);
  const preselected = new Set(options.preselectedIds ?? []);

  return candidates
    .filter((c) => {
      if (rejected.has(c.id)) return false;
      if (c.availableSeats < options.seatsNeeded) return false;
      if (options.onlyExternal && c.isGroupFallback) return false;
      return true;
    })
    .map((c) => {
      const overlapScore = c.routeOverlapPct * 0.32;
      const reliabilityWeighted = c.reliabilityScore * 0.28;
      const etaScore = Math.max(0, 100 - c.etaMinutes * 4.5) * 0.2;
      const timeAlignScore = Math.max(0, 100 - Math.abs(c.timeDeltaMinutes) * 5) * 0.1;
      const groupBonus =
        c.isGroupFallback && (!options.preferGroupName || c.groupName === options.preferGroupName)
          ? 8
          : c.isGroupFallback
            ? 5
            : 0;
      const preselectedBonus = preselected.has(c.id) ? 4 : 0;

      const matchScore = Math.min(
        100,
        Math.round(overlapScore + reliabilityWeighted + etaScore + timeAlignScore + groupBonus + preselectedBonus)
      );

      let rankReason = `${c.routeOverlapPct}% route overlap · ${c.etaMinutes} min ETA`;
      if (c.isGroupFallback) {
        rankReason = `Group fallback · ${c.routeOverlapPct}% overlap · ${c.etaMinutes} min ETA`;
      } else if (preselected.has(c.id)) {
        rankReason = `Pre-selected backup · ${c.etaMinutes} min ETA`;
      }

      return {
        ...c,
        matchScore,
        rankReason,
      };
    })
    .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
}

export interface BaselineRiskResult {
  probability: number;
  level: 'Low' | 'Moderate' | 'High';
  factors: string[];
  recommendation: string;
}

export function computeBaselineRisk(ride: Pick<
  CommuteRide,
  | 'passengerConfirmed'
  | 'driverConfirmed'
  | 'driverScore'
  | 'minutesUntilPickup'
  | 'historicalLateCount'
  | 'historicalCancelCount'
  | 'weatherCondition'
>): BaselineRiskResult {
  let score = 8;
  const factors: string[] = [];

  if (!ride.driverConfirmed && ride.minutesUntilPickup <= 90) {
    score += 28;
    factors.push('Driver has not confirmed attendance within 90 minutes of pickup');
  } else if (!ride.driverConfirmed) {
    score += 12;
    factors.push('Driver confirmation still pending');
  }

  if (ride.driverScore < 85) {
    score += 20;
    factors.push(`Driver reliability score (${ride.driverScore}) is below corridor average`);
  } else if (ride.driverScore < 92) {
    score += 8;
    factors.push(`Driver reliability score (${ride.driverScore}) shows occasional minor delays`);
  }

  if (ride.historicalCancelCount >= 2) {
    score += 22;
    factors.push(`${ride.historicalCancelCount} recent cancellations on this schedule pattern`);
  } else if (ride.historicalCancelCount === 1) {
    score += 10;
    factors.push('1 cancellation recorded in the past 30 days');
  }

  if (ride.historicalLateCount >= 2) {
    score += 12;
    factors.push(`${ride.historicalLateCount} late pickups recorded on similar departure times`);
  }

  if (ride.weatherCondition === 'rain') {
    score += 11;
    factors.push('Wet weather corridor advisory increasing arrival variance');
  } else if (ride.weatherCondition === 'heavy_traffic') {
    score += 14;
    factors.push('Heavy arterial congestion predicted along pickup segment');
  }

  const probability = Math.max(4, Math.min(95, Math.round(score)));
  const level: BaselineRiskResult['level'] =
    probability >= 55 ? 'High' : probability >= 28 ? 'Moderate' : 'Low';

  const recommendation =
    level === 'High'
      ? 'Pre-warm group backup driver and send priority confirmation check. No penalty applied from prediction alone.'
      : level === 'Moderate'
        ? 'Keep one nearby backup driver on standby and remind both parties 30 minutes before pickup.'
        : 'Nominal schedule health. Standard automated reminders remain active.';

  if (factors.length === 0) {
    factors.push('Both parties verified with consistent on-time history on this route');
  }

  return { probability, level, factors, recommendation };
}

export function verifyRideOtp(expectedOtp: string, enteredOtp: string): boolean {
  const cleanExpected = expectedOtp.replace(/\s+/g, '').trim();
  const cleanEntered = enteredOtp.replace(/\s+/g, '').trim();
  if (!/^\d{4}$/.test(cleanExpected) || !/^\d{4}$/.test(cleanEntered)) {
    return false;
  }
  return cleanExpected === cleanEntered;
}

export function computeGroupFallbackPlan(group: CommuteGroup): {
  activeDriver: string;
  tier: 'primary' | 'group_backup' | 'external_network';
  message: string;
} {
  if (group.primaryAvailable) {
    return {
      activeDriver: group.primaryDriverName,
      tier: 'primary',
      message: `Primary driver ${group.primaryDriverName} is confirmed for ${group.schedule}.`,
    };
  }
  if (group.backupAvailable) {
    return {
      activeDriver: group.backupDriverName,
      tier: 'group_backup',
      message: `Primary unavailable — group backup ${group.backupDriverName} activated automatically.`,
    };
  }
  return {
    activeDriver: 'External Network Match',
    tier: 'external_network',
    message: 'No internal group driver available. Expanding smart backup search to verified corridor drivers.',
  };
}

export function calculateFareAdjustment(fare: number, refundPct: number): {
  refundAmount: number;
  netCharge: number;
} {
  const clamped = Math.max(0, Math.min(100, refundPct));
  const refundAmount = Number(((fare * clamped) / 100).toFixed(2));
  const netCharge = Number((fare - refundAmount).toFixed(2));
  return { refundAmount, netCharge };
}
