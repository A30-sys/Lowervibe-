import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initEarlyPwaInstallCapture, registerPwaServiceWorker } from './utils/pwaInstall';

initEarlyPwaInstallCapture();
registerPwaServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
