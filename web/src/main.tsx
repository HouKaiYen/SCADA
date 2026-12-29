import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';

const root = document.getElementById('root');
if (!root) {
  throw new Error('SCADA root element is missing.');
}

createRoot(root).render(<App />);
