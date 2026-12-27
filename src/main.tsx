import { createRoot } from 'react-dom/client';
import './showcase.css';
import { ShowcaseApp } from './ShowcaseApp';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<ShowcaseApp />);
}
