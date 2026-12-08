import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) {
  throw new Error('SCADA root element is missing.');
}

const app = createRoot(root);

if (import.meta.env.DEV) {
  void import('./app/PreviewApp').then(({ PreviewApp }) =>
    app.render(<PreviewApp />),
  );
} else {
  app.render(
    <main>
      <h1>SCADA</h1>
    </main>,
  );
}
