export function validateFeedbackEligibility(
  orderStatus: string,
  existingFeedback?: { editCount: number; createdAt: Date | string } | null,
  nowMs = Date.now()
): { eligible: boolean; isEdit: boolean; reason?: string } {
  if (orderStatus !== 'SERVED' && orderStatus !== 'COMPLETED') {
    return {
      eligible: false,
      isEdit: false,
      reason: 'Feedback can only be submitted after your order is served or completed.',
    };
  }

  if (!existingFeedback) {
    return { eligible: true, isEdit: false };
  }

  if (existingFeedback.editCount >= 2) {
    return {
      eligible: false,
      isEdit: true,
      reason: 'Maximum number of feedback edits (2) has been reached for this order.',
    };
  }

  const ageHours = (nowMs - new Date(existingFeedback.createdAt).getTime()) / (60 * 60 * 1000);
  if (ageHours > 24) {
    return {
      eligible: false,
      isEdit: true,
      reason: 'Feedback can only be edited within 24 hours of initial submission.',
    };
  }

  return { eligible: true, isEdit: true };
}

export function computeFeedbackAnalytics(
  rows: Array<{
    overallRating: number;
    foodRating: number;
    serviceRating: number;
    waitTimeRating: number;
    isComplaint: boolean;
  }>
) {
  const count = rows.length;
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  if (count === 0) {
    return {
      count: 0,
      averageOverall: null,
      averageFood: null,
      averageService: null,
      averageWaitTime: null,
      complaintsCount: 0,
      distribution,
    };
  }

  let overallSum = 0;
  let foodSum = 0;
  let serviceSum = 0;
  let waitSum = 0;
  let complaintsCount = 0;

  for (const r of rows) {
    overallSum += r.overallRating;
    foodSum += r.foodRating;
    serviceSum += r.serviceRating;
    waitSum += r.waitTimeRating;
    if (r.isComplaint) complaintsCount += 1;
    const bucket = Math.max(1, Math.min(5, Math.round(r.overallRating))) as 1 | 2 | 3 | 4 | 5;
    distribution[bucket] += 1;
  }

  return {
    count,
    averageOverall: Number((overallSum / count).toFixed(2)),
    averageFood: Number((foodSum / count).toFixed(2)),
    averageService: Number((serviceSum / count).toFixed(2)),
    averageWaitTime: Number((waitSum / count).toFixed(2)),
    complaintsCount,
    distribution,
  };
}
