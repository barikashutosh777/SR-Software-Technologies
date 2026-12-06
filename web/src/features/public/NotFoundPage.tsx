import { Link } from 'react-router-dom';
export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <p className="text-6xl font-black text-slate-200">404</p>
      <h1 className="mt-2 text-lg font-semibold text-slate-800">Page not found</h1>
      <Link to="/" className="mt-4 text-sm font-medium text-brand hover:underline">Go to home</Link>
    </div>
  );
}
