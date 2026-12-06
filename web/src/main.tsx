import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { env } from '@/config/env';
import { http } from '@/lib/http';
import './index.css';

async function bootstrap() {
  if (env.useMock) {
    // Demo API is code-split and only downloaded in demo mode.
    const { installMock } = await import('./mock/server');
    installMock(http);
  }
  const { App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}
bootstrap();
