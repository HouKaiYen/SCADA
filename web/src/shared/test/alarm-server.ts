/** 測試用警報資料的必要欄位；其餘欄位照原樣回傳。 */
export type ServedAlarm = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly level: string | null;
  readonly subsystemId: string | null;
  readonly raisedAt: string;
  recoveredAt: string | null;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  readonly triggeredPointIds?: readonly string[];
};

const levels = ['重大', '一般', '提示'];
const levelOf = (alarm: ServedAlarm) => alarm.level ?? '一般';

/**
 * 依伺服器的規則回應即時警報的則數、分批清單與全部確認；其他請求回傳 undefined。
 * 直接讀寫傳入的陣列，測試增減警報後下一次請求就會反映。
 */
export function alarmServer(alarms: ServedAlarm[]) {
  const open = (scope: {
    readonly level?: string | null;
    readonly subsystem?: string | null;
  }) =>
    alarms.filter(
      (item) =>
        !(item.recoveredAt && item.acknowledgedAt) &&
        (!scope.level || levelOf(item) === scope.level) &&
        (!scope.subsystem || item.subsystemId === scope.subsystem),
    );
  const waiting = (items: readonly ServedAlarm[]) =>
    items.filter((item) => !item.acknowledgedAt);

  return async (request: Request): Promise<Response | undefined> => {
    const { pathname, searchParams: query } = new URL(request.url);
    const scope = {
      level: query.get('level'),
      subsystem: query.get('subsystem'),
    };
    if (pathname === '/api/alarm-counts') {
      const items = open(scope);
      return Response.json({
        through:
          waiting(items)
            .map(({ raisedAt }) => raisedAt)
            .sort()
            .at(-1) ?? null,
        levels: levels.map((level) => {
          const own = items.filter((item) => levelOf(item) === level);
          return {
            level,
            active: own.length,
            unacknowledged: waiting(own).length,
          };
        }),
      });
    }
    if (pathname === '/api/alarm-acknowledgements') {
      const body = (await request.json()) as typeof scope & { through: string };
      const items = waiting(open(body)).filter(
        ({ raisedAt }) => raisedAt <= body.through,
      );
      for (const item of items) {
        item.acknowledgedAt = new Date().toISOString();
        item.acknowledgedBy = 'op';
      }
      return Response.json({ acknowledged: items.length });
    }
    if (pathname !== '/api/alarms' || query.get('state') !== 'active')
      return undefined;
    const points = query.getAll('pointId');
    const flag = (name: string, value: string | null) =>
      !query.has(name) || String(!!value) === query.get(name);
    const rank = (item: ServedAlarm) => levels.indexOf(levelOf(item));
    const newest = query.get('order') === 'newest';
    const compare = (a: ServedAlarm, b: ServedAlarm) =>
      newest
        ? b.raisedAt.localeCompare(a.raisedAt)
        : rank(a) - rank(b) ||
          a.raisedAt.localeCompare(b.raisedAt) ||
          a.id.localeCompare(b.id);
    const after = alarms.find(({ id }) => id === query.get('after'));
    return Response.json(
      open(scope)
        .filter(
          (item) =>
            flag('acknowledged', item.acknowledgedAt) &&
            flag('recovered', item.recoveredAt) &&
            (points.length === 0 ||
              item.triggeredPointIds?.some((id) => points.includes(id))) &&
            (!after || compare(item, after) > 0),
        )
        .sort(compare)
        .slice(0, Number(query.get('limit') ?? 100)),
    );
  };
}

/** 以 alarmServer 回應全部請求並記錄；沒有對應的請求回傳空清單。 */
export function serveAlarms(alarms: ServedAlarm[]) {
  const respond = alarmServer(alarms);
  const requests: Request[] = [];
  return {
    requests,
    /** 已送出的請求路徑與參數，解碼後方便比對 */
    paths: () =>
      requests.map(({ method, url }) => {
        const { pathname, search } = new URL(url);
        return `${method} ${pathname}${decodeURIComponent(search)}`;
      }),
    fetch: async (request: Request) => {
      requests.push(request.clone());
      return (await respond(request)) ?? Response.json([]);
    },
  };
}
