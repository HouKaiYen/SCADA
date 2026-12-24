// 攝影機影像代理驗收：camera 為 bdd.mjs 啟動的假串流（camera-stream.mjs），結果（檢視者帳號）供後續情境使用。
export const scenario = {
  name: 'camera-viewer',
  order: 20,
  run: async ({ url, administrator, camera, shared }) => {
    shared.cameraViewer = await camera.verify(url, administrator);
  },
};
