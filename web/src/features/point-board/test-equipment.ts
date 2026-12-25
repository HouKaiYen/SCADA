import { http, HttpResponse, type HttpHandler } from 'msw';
import { QueryClient } from '@tanstack/react-query';
import { equipmentQuery } from '@/features/equipment';

/** 測試用：以伺服器回應載入泵浦與受信總機（含偵煙點位）。 */
export async function loadTestEquipment(
  register: (...handlers: HttpHandler[]) => void,
) {
  const equipment = (id: string, name: string, extra = {}) => ({
    id,
    name,
    subsystemId: 'fire',
    pageId: 'f',
    revision: 1,
    ...extra,
  });
  register(
    http.get('*/api/equipment', () =>
      HttpResponse.json([
        equipment('panel', '受信總機', { firePanel: true }),
        equipment('pump', '泵'),
      ]),
    ),
    http.get('*/api/equipment/:id/points', ({ params }) =>
      HttpResponse.json({
        revision: 1,
        points:
          params.id === 'panel'
            ? [
                {
                  id: 'smoke',
                  name: '偵煙',
                  decode: { mode: 'direct' },
                  alarm: {
                    enabled: true,
                    condition: 'on',
                    text: '火警',
                    level: 1,
                  },
                },
              ]
            : [],
      }),
    ),
  );
  await new QueryClient().fetchQuery(equipmentQuery);
}
