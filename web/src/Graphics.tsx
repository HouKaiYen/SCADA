import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { request, RequestError, type Point } from './alarm-api';

type Marker = { pointId: string; x: number; y: number };
type Diagram = {
  slug: string;
  title: string;
  version: number;
  backgroundPath: string;
  placements: Marker[];
};
type Reading = {
  pointId: string;
  name: string;
  value: number | null;
  quality: string;
};
type ImageInput = { mediaType: string; base64: string };
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const arrowOffsets: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function Graphics({
  slug,
  mayEdit,
}: {
  slug: string | null;
  mayEdit: boolean;
}) {
  const [pages, setPages] = useState<Pick<Diagram, 'slug' | 'title'>[]>([]);
  const [points, setPoints] = useState<Point[]>([]);
  const [page, setPage] = useState<Diagram | null>(null);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [background, setBackground] = useState<ImageInput | null>(null);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [offline, setOffline] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const focusMarker = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ id: string; pointer: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void request<Pick<Diagram, 'slug' | 'title'>[]>('/api/graphics', options)
      .then(setPages)
      .catch(() => {
        if (!controller.signal.aborted) setMessage('無法載入圖控清單。');
      });
    if (mayEdit) {
      void request<Point[]>('/api/alarms/points', options)
        .then(setPoints)
        .catch(() => {
          if (!controller.signal.aborted) setMessage('無法載入點位清單。');
        });
    }
    if (slug) {
      void request<Diagram>('/api/graphics/' + slug, options)
        .then((data) => {
          setPage(data);
          setName(data.title);
          setMarkers(data.placements);
        })
        .catch(() => {
          if (!controller.signal.aborted) setMessage('無法開啟這個圖控頁。');
        });
    }
    return () => controller.abort();
  }, [slug, mayEdit]);

  const pageSlug = page?.slug;
  useEffect(() => {
    if (!pageSlug) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const values = await request<Reading[]>(
          '/api/graphics/' + pageSlug + '/samples',
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setReadings(values);
          setOffline(false);
        }
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void poll(), 2000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pageSlug]);

  function chooseBackground(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      setMessage('請選擇 5 MB 以內的 PNG、JPEG 或 WebP 圖片。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBackground({
          mediaType: file.type,
          base64: reader.result.split(',')[1] ?? '',
        });
        setMessage('');
      }
    };
    reader.onerror = () => setMessage('無法讀取背景檔。');
    reader.readAsDataURL(file);
  }

  function move(id: string, x: number, y: number) {
    setMarkers((current) =>
      current.map((marker) =>
        marker.pointId === id
          ? { ...marker, x: clamp(x), y: clamp(y) }
          : marker,
      ),
    );
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    const bounds = canvas.current?.getBoundingClientRect();
    if (bounds && bounds.width && bounds.height) {
      move(
        drag.current.id,
        (event.clientX - bounds.left) / bounds.width,
        (event.clientY - bounds.top) / bounds.height,
      );
    }
  }

  function keyboardMove(
    event: KeyboardEvent<HTMLButtonElement>,
    marker: Marker,
  ) {
    const delta = arrowOffsets[event.key];
    if (!editing || !delta) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.05 : 0.01;
    move(
      marker.pointId,
      marker.x + delta[0] * step,
      marker.y + delta[1] * step,
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = page?.slug ?? newSlug;
    if (!page && !background) {
      setMessage('請先上傳背景圖片。');
      return;
    }
    setBusy(true);
    try {
      const saved = await request<Diagram>('/api/graphics/' + target, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: name,
          version: page?.version ?? null,
          image: background,
          placements: markers,
        }),
      });
      if (!page) {
        window.location.assign('/graphics/' + saved.slug);
        return;
      }
      setPage(saved);
      setMarkers(saved.placements);
      setBackground(null);
      setEditing(false);
      setMessage('圖控已儲存。');
    } catch (error) {
      setMessage(
        error instanceof RequestError && error.status === 409
          ? '這個路徑已存在，或頁面已被更新。請重新開啟後再試。'
          : '無法儲存圖控，請確認名稱、路徑與背景。',
      );
    } finally {
      setBusy(false);
    }
  }

  const image = background
    ? 'data:' + background.mediaType + ';base64,' + background.base64
    : page?.backgroundPath;
  const linkedPoints = new URLSearchParams(window.location.search).getAll(
    'point',
  );
  const focusedPoint = linkedPoints.find((pointId) =>
    markers.some((marker) => marker.pointId === pointId),
  );
  const available = points.filter(
    (point) => !markers.some((marker) => marker.pointId === point.pointId),
  );
  return (
    <section className="panel">
      <div className="section-head">
        <h2>{page?.title ?? '圖控頁面'}</h2>
        {mayEdit && (page || !slug) && !editing && (
          <button
            onClick={() => {
              setMessage('');
              setEditing(true);
            }}
          >
            {page ? '編輯圖控' : '建立圖控'}
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="warning">
          {message}
        </p>
      )}
      {offline && (
        <p role="status" className="warning">
          無法更新即時讀值。
        </p>
      )}
      {!page &&
        !editing &&
        !slug &&
        (pages.length ? (
          <ul>
            {pages.map((item) => (
              <li key={item.slug}>
                <a href={'/graphics/' + item.slug}>{item.title}</a>
              </li>
            ))}
          </ul>
        ) : (
          <p>目前沒有圖控頁。</p>
        ))}
      {editing && (
        <form className="diagram-editor" onSubmit={(event) => void save(event)}>
          <div className="fields">
            <label>
              名稱
              <input
                required
                maxLength={160}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            {!page && (
              <label>
                頁面路徑
                <input
                  required
                  pattern="[a-z0-9][a-z0-9\-]{0,63}"
                  placeholder="例如 3f"
                  value={newSlug}
                  onChange={(event) => setNewSlug(event.target.value)}
                />
              </label>
            )}
            <label>
              背景圖片
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => chooseBackground(event.target.files?.[0])}
              />
            </label>
            <label>
              新增點位
              <select
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
              >
                <option value="">選擇設備與點位</option>
                {available.map((point) => (
                  <option key={point.pointId} value={point.pointId}>
                    {point.deviceName} / {point.pointName}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!selected || !image}
              onClick={() => {
                setMarkers([...markers, { pointId: selected, x: 0.5, y: 0.5 }]);
                setSelected('');
              }}
            >
              放置點位
            </button>
          </div>
          {markers.length > 0 && <p>拖曳點位或以方向鍵微調位置。</p>}
          <div className="diagram-actions">
            <button className="primary" disabled={busy}>
              儲存圖控
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setBackground(null);
                setName(page?.title ?? '');
                setMarkers(page?.placements ?? []);
              }}
            >
              取消
            </button>
          </div>
        </form>
      )}
      {image && (
        <div className="diagram" ref={canvas}>
          <img
            src={image}
            alt="圖控背景"
            onLoad={() => {
              focusMarker.current?.scrollIntoView({
                block: 'center',
                inline: 'nearest',
              });
              focusMarker.current?.focus({ preventScroll: true });
            }}
          />
          {markers.map((marker) => {
            const reading = readings.find(
              (item) => item.pointId === marker.pointId,
            );
            const pointName =
              reading?.name ??
              points.find((point) => point.pointId === marker.pointId)
                ?.pointName ??
              marker.pointId;
            const status = offline
              ? '讀值未更新'
              : reading?.quality === 'good'
                ? String(reading.value)
                : reading?.quality === 'communicationLost'
                  ? '通訊中斷'
                  : reading?.quality === 'disabled'
                    ? '已停用'
                    : '無資料';
            const style = {
              left: marker.x * 100 + '%',
              top: marker.y * 100 + '%',
            };
            return editing ? (
              <button
                type="button"
                className="diagram-marker movable"
                style={style}
                key={marker.pointId}
                onPointerDown={(event) => {
                  drag.current = {
                    id: marker.pointId,
                    pointer: event.pointerId,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={pointerMove}
                onLostPointerCapture={() => {
                  drag.current = null;
                }}
                onKeyDown={(event) => keyboardMove(event, marker)}
              >
                {pointName}
              </button>
            ) : (
              <span
                ref={marker.pointId === focusedPoint ? focusMarker : undefined}
                tabIndex={marker.pointId === focusedPoint ? -1 : undefined}
                className={
                  marker.pointId === focusedPoint
                    ? 'diagram-marker diagram-marker-alarm'
                    : 'diagram-marker'
                }
                style={style}
                key={marker.pointId}
              >
                {pointName} · {status}
              </span>
            );
          })}
        </div>
      )}
      {editing && markers.length > 0 && (
        <ul className="diagram-markers">
          {markers.map((item) => (
            <li key={item.pointId}>
              <span>
                {points.find((point) => point.pointId === item.pointId)
                  ?.pointName ?? item.pointId}
              </span>
              <button
                type="button"
                onClick={() =>
                  setMarkers(
                    markers.filter((marker) => marker.pointId !== item.pointId),
                  )
                }
              >
                移除點位
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
