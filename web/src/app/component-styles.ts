/**
 * 全部組件樣式在入口一次載入，順序固定。頁面程式延後下載時，樣式若跟著分批載入，
 * 先後會隨開啟的頁面改變，同權重的規則就會互相蓋掉；固定順序後不論先開哪一頁外觀都相同。
 * 後面的蓋過前面的；沒有列出的檔案由最後兩段補上，新增功能不必在此登記。
 * package.json 的 sideEffects 只保留樣式與本檔；其他模組不可只靠引用就產生作用。
 */
import.meta.glob('../shared/ui/{alarm-level-badge,dialog,icon-buttons}.css', {
  eager: true,
});
import.meta.glob(
  '../shared/ui/{data-feedback,equipment-icon,keep-content,page-save,page-tabs,point-status-badge,segmented-tabs,switch,toast}.css',
  { eager: true },
);
import.meta.glob('../shared/ui/status-badge.css', { eager: true });
import.meta.glob('../features/auth/components/*.css', { eager: true });
import.meta.glob('../shared/realtime/*.css', { eager: true });
import.meta.glob('../features/licensing/components/*.css', { eager: true });
import.meta.glob(
  '../features/communication/components/{address,communication}.css',
  { eager: true },
);
import.meta.glob(
  '../features/communication/components/communication-status.css',
  { eager: true },
);
import.meta.glob(
  '../features/equipment/components/{equipment,history-sampling,meter,page-placement}.css',
  { eager: true },
);
import.meta.glob('../features/site/components/page-plan.css', { eager: true });
import.meta.glob('../features/subsystems/components/*.css', { eager: true });
import.meta.glob('../features/site/components/site-settings.css', {
  eager: true,
});
import.meta.glob('../shared/edit-lock/*.css', { eager: true });
import.meta.glob('../features/equipment/components/lighting-slots.css', {
  eager: true,
});
import.meta.glob('../shared/floor-plan/status-marker.css', { eager: true });
import.meta.glob('../shared/floor-plan/{floor-plan,plan-legend}.css', {
  eager: true,
});
import.meta.glob('../features/intercom/components/*.css', { eager: true });
import.meta.glob('../features/graphics/components/*.css', { eager: true });
import.meta.glob('../features/alarms/components/{alarm-step,alarms}.css', {
  eager: true,
});
import.meta.glob('../features/alarms/components/alarm-toast.css', {
  eager: true,
});
import.meta.glob('../features/alarms/components/alarm-state-notice.css', {
  eager: true,
});
import.meta.glob('../features/alarms/components/alarm-bell.css', {
  eager: true,
});
import.meta.glob('../shared/date-fields/*.css', { eager: true });
import.meta.glob(
  './pages/gallery/{ats-icon-preview,camera-coverage-preview,scada-icon-catalog}.css',
  { eager: true },
);
import.meta.glob('./pages/gallery/gallery.css', { eager: true });
import.meta.glob('./pages/login/*.css', { eager: true });
import.meta.glob('../features/alarm-location/components/*.css', {
  eager: true,
});
import.meta.glob('../features/cameras/components/*.css', { eager: true });
import.meta.glob('../features/device-templates/components/*.css', {
  eager: true,
});
import.meta.glob('../features/elevator/components/*.css', { eager: true });
import.meta.glob(
  '../features/energy/components/{energy-analysis,energy,load-shedding-card,meter-history}.css',
  { eager: true },
);
import.meta.glob('../shared/charts/*.css', { eager: true });
import.meta.glob(
  '../features/energy/components/{analysis-split,range-comparison,tariff-rates}.css',
  { eager: true },
);
import.meta.glob('../features/config-versions/components/*.css', {
  eager: true,
});
import.meta.glob('../features/operation-log/components/operation-log.css', {
  eager: true,
});
import.meta.glob('../features/operation-log/components/audit-records.css', {
  eager: true,
});
import.meta.glob('../features/reliability/components/*.css', { eager: true });
import.meta.glob('../features/control-history/components/*.css', {
  eager: true,
});
import.meta.glob('../features/control-targets/components/*.css', {
  eager: true,
});
import.meta.glob('../features/virtual-buttons/components/*.css', {
  eager: true,
});
import.meta.glob('../features/schedules/components/*.css', { eager: true });
import.meta.glob('../features/lighting/components/*.css', { eager: true });
import.meta.glob('../features/point-board/components/*.css', { eager: true });
import.meta.glob('../features/surveillance/components/*.css', { eager: true });
import.meta.glob('../features/automation/components/*.css', { eager: true });
import.meta.glob('../features/accounts/components/*.css', { eager: true });
import.meta.glob('../features/point-table/components/*.css', { eager: true });
import.meta.glob('./pages/setup/site-basics.css', { eager: true });
import.meta.glob('./pages/setup/public-view.css', { eager: true });
import.meta.glob('./pages/setup/engineering-setup.css', { eager: true });

import.meta.glob(['../{features,shared}/**/*.css', '!../shared/styles/**'], {
  eager: true,
});
import.meta.glob('./pages/**/*.css', { eager: true });
