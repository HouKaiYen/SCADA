type NavigableAlarm = {
  id: string;
  priority: number;
  raisedAt: string;
  recoveredAt: string | null;
  pagePath: string | null;
  triggeredPointIds: string[];
};

const graphicRoute = /^\/graphics\/[a-z0-9][a-z0-9-]{0,63}$/;
const cameraRoute = /^\/events\/[a-zA-Z0-9_-]{1,80}$/;
const guid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function destinationForAlarm(alarm: NavigableAlarm): string | null {
  if (!alarm.pagePath || !guid.test(alarm.id)) return null;
  if (cameraRoute.test(alarm.pagePath)) return '/events/' + alarm.id;
  if (!graphicRoute.test(alarm.pagePath)) return null;
  const points = new URLSearchParams();
  for (const id of alarm.triggeredPointIds) {
    if (guid.test(id)) points.append('point', id);
  }
  return points.size ? alarm.pagePath + '?' + points : alarm.pagePath;
}

export function chooseAlarmDestination<T extends NavigableAlarm>(
  alarms: T[],
  viewed: ReadonlySet<string>,
  currentId?: string,
): T | null {
  const active = alarms.filter((alarm) => !alarm.recoveredAt);
  const current = active.find((alarm) => alarm.id === currentId);
  const highest = active
    .filter(destinationForAlarm)
    .sort(
      (left, right) =>
        right.priority - left.priority ||
        Date.parse(left.raisedAt) - Date.parse(right.raisedAt) ||
        left.id.localeCompare(right.id),
    )[0];
  if (
    !highest ||
    viewed.has(highest.id) ||
    (current && current.priority >= highest.priority)
  )
    return null;
  return highest;
}
