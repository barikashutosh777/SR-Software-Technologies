import { Navigate } from 'react-router-dom';
import { useAuth, lastSlug } from '@/auth/AuthProvider';
import { Spinner } from '@/components/ui';

export function HomeRedirect() {
  const { status } = useAuth();
  if (status === 'loading') return <Spinner className="h-screen" />;
  if (status === 'authenticated') return <Navigate to="/app/dashboard" replace />;
  const slug = lastSlug();
  return <Navigate to={slug ? `/i/${slug}/login` : '/login'} replace />;
}
