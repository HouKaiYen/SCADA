import { createRoot } from 'react-dom/client';
import { PreviewApp } from '@/app/PreviewApp';

const root = document.getElementById('root');
if (!root) {
  throw new Error('SCADA root element is missing.');
}

createRoot(root).render(<PreviewApp />);
