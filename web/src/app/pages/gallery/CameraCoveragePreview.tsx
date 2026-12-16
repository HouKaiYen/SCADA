import { useState } from 'react';
import './camera-coverage-preview.css';

const camera = { x: 200, y: 140, range: 110 };

function pointAt(bearing: number) {
  const radians = (bearing * Math.PI) / 180;
  return {
    x: camera.x + camera.range * Math.sin(radians),
    y: camera.y - camera.range * Math.cos(radians),
  };
}

export function CameraCoveragePreview() {
  const [bearing, setBearing] = useState(90);
  const [fieldOfView, setFieldOfView] = useState(70);
  const start = pointAt(bearing - fieldOfView / 2);
  const end = pointAt(bearing + fieldOfView / 2);
  const center = pointAt(bearing);
  const coverage = `M ${camera.x} ${camera.y} L ${start.x} ${start.y} A ${camera.range} ${camera.range} 0 0 1 ${end.x} ${end.y} Z`;

  return (
    <section
      className="panel wide camera-preview"
      id="camera-preview"
      aria-labelledby="camera-preview-title"
    >
      <h2 id="camera-preview-title">攝影機視角預覽</h2>
      <div className="camera-preview__layout">
        <svg
          viewBox="0 0 400 280"
          role="img"
          aria-labelledby="camera-map-title camera-map-description"
        >
          <title id="camera-map-title">CAM-01 平面圖視角</title>
          <desc id="camera-map-description">
            示範攝影機朝向 {bearing} 度，水平視角 {fieldOfView} 度。
          </desc>
          <rect
            className="camera-preview__floor"
            x="16"
            y="16"
            width="368"
            height="248"
            rx="4"
          />
          <path
            className="camera-preview__walls"
            d="M16 102h117m34 0h33V16m0 124h72m34 0h78M118 264v-60h266"
          />
          <path className="camera-preview__sector" d={coverage} />
          <line
            className="camera-preview__centerline"
            x1={camera.x}
            y1={camera.y}
            x2={center.x}
            y2={center.y}
          />
          <text className="camera-preview__map-label" x="33" y="42">
            設備室
          </text>
          <text className="camera-preview__map-label" x="223" y="42">
            梯廳
          </text>
          <text className="camera-preview__map-label" x="33" y="182">
            走廊
          </text>
          <text className="camera-preview__map-label" x="135" y="237">
            入口
          </text>
          <text className="camera-preview__map-label" x="342" y="42">
            ↑ 北
          </text>
          <g
            transform={`translate(${camera.x} ${camera.y}) rotate(${bearing - 90})`}
            className="camera-preview__marker"
          >
            <circle r="13" />
            <path d="M-7-4h9v8h-9zM2-2l5-3v10L2 2" />
          </g>
        </svg>
        <div className="camera-preview__controls">
          <label htmlFor="camera-bearing">
            攝影機朝向 <output htmlFor="camera-bearing">{bearing}°</output>
          </label>
          <input
            id="camera-bearing"
            type="range"
            min="0"
            max="359"
            value={bearing}
            onChange={(event) => setBearing(event.currentTarget.valueAsNumber)}
          />
          <small>0° 朝北，90° 朝東。</small>
          <label htmlFor="camera-fov">
            水平視角 <output htmlFor="camera-fov">{fieldOfView}°</output>
          </label>
          <input
            id="camera-fov"
            type="range"
            min="15"
            max="150"
            value={fieldOfView}
            onChange={(event) =>
              setFieldOfView(event.currentTarget.valueAsNumber)
            }
          />
          <small>
            扇形示意朝向與角度，牆面遮擋及實際可視距離需依案場確認。
          </small>
        </div>
      </div>
    </section>
  );
}
