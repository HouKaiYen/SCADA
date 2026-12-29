export type FeedbackStatus = 'no-feedback' | 'waiting' | 'match' | 'mismatch';

export function feedbackStatus({
  hasFeedback,
  command,
  feedback,
  waiting,
}: {
  hasFeedback: boolean;
  command: boolean;
  feedback: boolean;
  waiting: boolean;
}): FeedbackStatus {
  if (!hasFeedback) return 'no-feedback';
  if (waiting) return 'waiting';
  return command === feedback ? 'match' : 'mismatch';
}
