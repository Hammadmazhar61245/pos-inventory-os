import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lock, Mail, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

export function LoginPage() {
  const navigate = useNavigate();
  const { setUser, setSettings } = useAppStore();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { data: sessionInfo } = useQuery({
    queryKey: ['auth-session-info'],
    queryFn: () => api('/api/auth/session'),
  });

  const shopName = sessionInfo?.shopName || 'Five Star Electronics Plus';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setUser(res.user);
      const settings = await api('/api/settings');
      setSettings(settings);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{
        background:
          'radial-gradient(circle at 86% 86%, #1f1a4d 0%, #10142c 42%, #070b18 100%)',
      }}
    >
      <div className="w-full max-w-[390px] bg-white rounded-[22px] shadow-[0_24px_70px_rgba(0,0,0,0.5)] overflow-hidden">
        {/* Header */}
        <div className="bg-[#FAFBFD] px-8 pt-9 pb-7 text-center border-b border-slate-100/80">
          <h1 className="text-[25px] font-extrabold text-[#111827] tracking-tight leading-[1.22] max-w-[270px] mx-auto">
            {shopName}
          </h1>
          <p className="mt-2.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#5B4CE6]">
            POS &amp; INVENTORY MANAGEMENT SYSTEM
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="bg-white px-7 pt-7 pb-6 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-[12px] font-semibold text-[#1E293B] mb-1.5"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-email"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Enter your email"
                className="w-full pl-10 pr-4 py-2.5 text-[13px] text-slate-800 bg-[#F8FAFC] border border-slate-200 rounded-xl placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B45F6]/20 focus:border-[#5B45F6] transition"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-[12px] font-semibold text-[#1E293B] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-10 pr-10 py-2.5 text-[13px] text-slate-800 bg-[#F8FAFC] border border-slate-200 rounded-xl placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5B45F6]/20 focus:border-[#5B45F6] transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition cursor-pointer p-0.5"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div className="pt-1.5">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-full bg-gradient-to-r from-[#5B45F6] to-[#4E38E8] hover:from-[#503AE6] hover:to-[#432DD8] text-white text-[13px] font-bold shadow-md shadow-[#5B45F6]/30 flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

        {/* Footer */}
        <div className="bg-[#F8F9FC] border-t border-slate-100 px-6 py-4 text-center">
          <p className="text-[11px] font-bold text-[#1E293B]">
            Software By Technovola Pvt Ltd (03299522398)
          </p>
        </div>
      </div>
    </div>
  );
}
