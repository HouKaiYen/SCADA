import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (!root) {
  throw new Error('SCADA root element is missing.');
}

createRoot(root).render(
  <main>
    <h1>SCADA</h1>
  </main>,
);
