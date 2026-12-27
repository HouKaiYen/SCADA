import { pointLinks } from '../point-links';

/** 刪除點位時一併說明受影響的排程與連動。 */
export const withUsage = (text: string, pointId: string) => {
  const warning = pointLinks.usageWarning(pointId, 'any', '刪除');
  return warning
    ? `${text}
${warning}`
    : text;
};
