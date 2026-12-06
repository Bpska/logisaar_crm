import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { PwaInstallPrompt } from '@/components/layout/pwa-install-prompt';
import { Toaster } from '@/components/ui/toast';
import { queryClient } from '@/lib/query';
import { router } from '@/routes';

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <PwaInstallPrompt />
        <Toaster richColors position="top-right" />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
