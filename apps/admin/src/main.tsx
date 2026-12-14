import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import RuntimeApp from './RuntimeApp';
import './styles.css';
import './mobile/legacy.css';

const Mobile = lazy(() => import('./mobile/Mobile'));
const mobile = location.pathname === '/m' || location.pathname.startsWith('/m/');

const container = document.getElementById('root');
if (!container) throw new Error('缺少应用挂载节点');

createRoot(container).render(
  <StrictMode>
    {mobile ? (
      <Suspense fallback={<p role="status">正在打开城市球场…</p>}>
        <Mobile />
      </Suspense>
    ) : (
      <RuntimeApp />
    )}
  </StrictMode>,
);
