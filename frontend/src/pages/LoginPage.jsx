import { Navigate } from 'react-router-dom';
import { Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LoginForm } from '../components/auth/LoginForm';
import { getDashboardRouteForRole } from '../auth/roles';
import { BrandLogo } from '../components/common/BrandLogo';

export function LoginPage() {
  const { user, isConfigured } = useAuth();

  if (user) {
    return <Navigate to={getDashboardRouteForRole(user.role)} replace />;
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_16px_40px_rgba(15,23,42,0.08)] max-w-md w-full p-8 border border-[#E7E0D3]">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandLogo size="lg" className="mb-4" />
          <h1 className="text-xl font-bold tracking-tight text-[#141414]">APDPMS Scrutiny Portal</h1>
          <p className="mt-1.5 text-sm text-[#57534E]">
            Sign in with your account credentials to continue.
          </p>
        </div>

        {!isConfigured ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-xs text-amber-900 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Settings className="h-4 w-4 text-amber-700" />
              Apps Script Configuration Required
            </div>
            <p>
              Create <code className="bg-amber-100 px-1 py-0.5 rounded">frontend/.env</code> from{' '}
              <code className="bg-amber-100 px-1 py-0.5 rounded">.env.example</code> and set{' '}
              <code className="bg-amber-100 px-1 py-0.5 rounded">VITE_APPS_SCRIPT_URL</code> to your
              deployed Google Apps Script Web App <code className="bg-amber-100 px-1 py-0.5 rounded">/exec</code> URL.
            </p>
          </div>
        ) : (
          <LoginForm />
        )}
      </div>
    </div>
  );
}
