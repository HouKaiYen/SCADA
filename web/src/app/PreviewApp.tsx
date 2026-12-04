import { PreviewLogin, type PreviewRole } from '../features/auth/PreviewLogin';
import { PreviewAlarms } from '../features/alarms/PreviewAlarms';
import {
  PreviewGraphic,
  subsystems,
} from '../features/graphics/PreviewGraphics';
import { PreviewSchedules } from '../features/schedules/PreviewSchedules';
import { EquipmentIconGallery } from '../features/graphics/EquipmentIconGallery';
import {
  isConfigured,
  PreviewSubsystemSettings,
} from '../features/subsystems/PreviewSubsystems';
import '../shared/styles/preview.css';

const sessionKey = 'scada-preview-role';

function SubsystemList({ editing = false }: { editing?: boolean }) {
  const prefix = editing ? '/engineering/graphics' : '/monitoring/subsystems';
  const items = editing
    ? subsystems
    : subsystems.filter((item) => isConfigured(item.id));
  return (
    <section className="panel wide">
      <h2>{editing ? '圖控管理' : '案場子系統'}</h2>
      <div className="subsystems">
        {items.length === 0 && <p>此案場尚未配置子系統。</p>}
        {items.map((item) => (
          <a className="subsystem" key={item.id} href={`${prefix}/${item.id}`}>
            <strong>{item.name}</strong>
            <span className="status" data-state={item.state}>
              {item.state}
            </span>
            <small>{item.asset}</small>
          </a>
        ))}
      </div>
    </section>
  );
}

function Overview() {
  return (
    <div className="overview">
      <PreviewAlarms view="summary" />
      <section className="panel">
        <h2>警報歷史</h2>
        <p>今日 08:16 · 照明控制器通訊暫停</p>
        <p>
          <span className="status" data-state="正常">
            已恢復
          </span>
        </p>
        <a href="/monitoring/alarms/history">查看完整歷史</a>
      </section>
      <section className="panel">
        <h2>排程設定</h2>
        <p>查看照明與設備的排程。</p>
        <a href="/monitoring/schedules">查看排程</a>
      </section>
      <SubsystemList />
      <section className="panel wide property">
        <h2>物業管理</h2>
        <p>選購模組 · 此預覽案場尚未啟用</p>
      </section>
    </div>
  );
}

function route(path: string) {
  switch (path) {
    case '/monitoring':
      return { title: '案場總覽', content: <Overview /> };
    case '/monitoring/alarms':
      return { title: '即時警報', content: <PreviewAlarms view="live" /> };
    case '/monitoring/alarms/history':
      return { title: '警報歷史', content: <PreviewAlarms view="history" /> };
    case '/monitoring/alarms/event':
      return { title: '警報詳情', content: <PreviewAlarms view="event" /> };
    case '/monitoring/schedules':
      return {
        title: '排程設定',
        content: <PreviewSchedules detail={false} />,
      };
    case '/monitoring/schedules/lighting':
      return { title: '排程詳情', content: <PreviewSchedules detail /> };
    case '/engineering':
      return {
        title: '工程工作區',
        content: (
          <div className="overview">
            <section className="panel">
              <h2>案場設定</h2>
              <a href="/engineering/subsystems">配置子系統</a>
            </section>
            <section className="panel">
              <h2>排程維護</h2>
              <a href="/engineering/schedules">維護照明排程</a>
            </section>
            <SubsystemList editing />
          </div>
        ),
      };
    case '/engineering/subsystems':
      return { title: '子系統配置', content: <PreviewSubsystemSettings /> };
    case '/engineering/schedules':
      return {
        title: '排程維護',
        content: <PreviewSchedules detail editing />,
      };
    default: {
      const parts = path.split('/');
      const item = subsystems.find(({ id }) => id === parts[3]);
      const editing = parts[1] === 'engineering' && parts[2] === 'graphics';
      if (
        item &&
        parts.length === 4 &&
        (editing ||
          (parts[1] === 'monitoring' &&
            parts[2] === 'subsystems' &&
            isConfigured(item.id)))
      ) {
        return {
          title: item.name,
          content: <PreviewGraphic subsystem={item} editing={editing} />,
        };
      }
      return {
        title: '找不到頁面',
        content: <a href="/monitoring">返回監控總覽</a>,
      };
    }
  }
}

export function PreviewApp() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  const role = sessionStorage.getItem(sessionKey);
  if (path === '/icons') {
    return (
      <main className="content">
        <p>
          <a href="/">SCADA 預覽入口</a>
        </p>
        <h1>設備與狀態圖例</h1>
        <EquipmentIconGallery />
      </main>
    );
  }
  if (path === '/') {
    return (
      <main className="login">
        <section className="panel login-panel">
          <span className="brand">SCADA</span>
          <h1>案場監控與工程管理</h1>
          <p>介面預覽 · 示範案場</p>
          <a className="primary" href={role ? '/monitoring' : '/login'}>
            進入系統
          </a>
        </section>
      </main>
    );
  }
  if (path === '/login' || (role !== 'operator' && role !== 'engineer')) {
    return (
      <PreviewLogin
        onLogin={(selected: PreviewRole) => {
          sessionStorage.setItem(sessionKey, selected);
          window.location.assign(
            selected === 'engineer' ? '/engineering' : '/monitoring',
          );
        }}
      />
    );
  }
  const engineering =
    path === '/engineering' || path.startsWith('/engineering/');
  const current =
    engineering && role !== 'engineer'
      ? {
          title: '無工程區權限',
          content: <a href="/monitoring">返回監控總覽</a>,
        }
      : route(path);

  return (
    <>
      <header className="topbar">
        <a className="brand" href="/">
          SCADA
        </a>
        <span>示範案場 · 介面預覽</span>
        <button
          onClick={() => {
            sessionStorage.removeItem(sessionKey);
            window.location.assign('/');
          }}
        >
          登出
        </button>
      </header>
      <div className="workspace">
        <nav aria-label="工作區導覽">
          <a href="/monitoring">監控總覽</a>
          <a href="/monitoring/alarms">即時警報</a>
          <a href="/monitoring/alarms/history">警報歷史</a>
          <a href="/monitoring/schedules">排程設定</a>
          <a href="/icons">設備與狀態圖例</a>
          {role === 'engineer' && <a href="/engineering">工程工作區</a>}
        </nav>
        <main className="content">
          <p className="breadcrumb">{engineering ? '工程區' : '監控區'}</p>
          <h1>{current.title}</h1>
          {current.content}
        </main>
      </div>
    </>
  );
}
