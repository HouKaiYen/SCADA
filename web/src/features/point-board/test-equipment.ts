import { http, HttpResponse, type HttpHandler } from 'msw';
import { QueryClient } from '@tanstack/react-query';
import { equipmentQuery } from '@/features/equipment';
import { siteQuery } from '@/features/site';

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
        equipment('panel', '受信總機', { pageId: 'b' }),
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

/** 測試用：案場有平面圖頁與點位總表 b，受信總機的所在頁面是後者。 */
export async function loadTestSite(
  register: (...handlers: HttpHandler[]) => void,
) {
  register(
    http.get('*/api/site/configuration', () =>
      HttpResponse.json({
        revision: 1,
        plans: [],
        pages: [
          { id: 'f', name: '3F', planId: null, kind: 'plan' },
          { id: 'b', name: '消防總表', planId: null, kind: 'board' },
        ],
        subsystems: [],
      }),
    ),
  );
  await new QueryClient().fetchQuery(siteQuery);
}
