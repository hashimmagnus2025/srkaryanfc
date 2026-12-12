import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '../context/AuthContext.jsx';
import api, { errMsg } from '../lib/api.js';
import { FormField, Logo, Spinner } from '../components/ui.jsx';

function Shell({ title, subtitle, children }) {
  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_300px_at_50%_0%,rgba(229,9,20,.25),transparent)]" />
      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2 text-center"><Logo className="h-20" textSize="text-4xl" /><p className="h-display text-sm tracking-[.3em] text-muted">Event Management</p></div>
        <div className="card p-6 shadow-2xl shadow-brand/10">
          <h1 className="h-display text-2xl font-semibold">{title}</h1>
          {subtitle && <p className="mb-4 mt-1 text-sm text-muted">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate(); const loc = useLocation();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const submit = async (d) => {
    setError('');
    try { await login(d.email, d.password); nav(loc.state?.from || '/', { replace: true }); } catch (e) { setError(errMsg(e)); }
  };
  return (
    <Shell title="Sign in" subtitle="Welcome back. Log in to manage your branch.">
      <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
        <FormField label="Email" type="email" autoComplete="username" error={errors.email} {...register('email', { required: 'Email is required' })} />
        <FormField label="Password" type="password" autoComplete="current-password" error={errors.password} {...register('password', { required: 'Password is required' })} />
        {error && <p className="rounded-lg border border-red-900 bg-red-950/60 px-3 py-2 text-sm text-red-200" role="alert">{error}</p>}
        <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting && <Spinner className="!text-white" />}Sign in</button>
        <p className="text-center text-sm"><Link to="/forgot-password" className="text-muted hover:text-white">Forgot password?</Link></p>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const submit = async (d) => { setError(''); try { const { data } = await api.post('/auth/forgot-password', d); setDone(data.message); } catch (e) { setError(errMsg(e)); } };
  return (
    <Shell title="Reset password" subtitle="Enter your account email and we'll send a reset link.">
      {done ? <p className="rounded-lg border border-emerald-900 bg-emerald-950/50 p-3 text-sm text-emerald-200">{done}</p> : (
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <FormField label="Email" type="email" error={errors.email} {...register('email', { required: 'Email is required' })} />
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting && <Spinner className="!text-white" />}Send reset link</button>
        </form>
      )}
      <p className="mt-4 text-center text-sm"><Link to="/login" className="text-muted hover:text-white">Back to sign in</Link></p>
    </Shell>
  );
}

export function ResetPassword() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [error, setError] = useState(''); const [done, setDone] = useState(false);
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm();
  const submit = async (d) => { setError(''); try { await api.post('/auth/reset-password', { token: sp.get('token'), password: d.password }); setDone(true); setTimeout(() => nav('/login'), 1800); } catch (e) { setError(errMsg(e)); } };
  return (
    <Shell title="Choose a new password">
      {done ? <p className="text-sm text-emerald-300">Password updated. Redirecting to sign in…</p> : (
        <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
          <FormField label="New password" type="password" autoComplete="new-password" hint="At least 8 characters with letters and numbers" error={errors.password}
            {...register('password', { required: 'Required', minLength: { value: 8, message: 'At least 8 characters' }, validate: (v) => (/[A-Za-z]/.test(v) && /\d/.test(v)) || 'Use letters and numbers' })} />
          <FormField label="Confirm password" type="password" autoComplete="new-password" error={errors.confirm} {...register('confirm', { validate: (v) => v === watch('password') || 'Passwords do not match' })} />
          {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
          <button className="btn-primary w-full" disabled={isSubmitting || !sp.get('token')}>Update password</button>
        </form>
      )}
    </Shell>
  );
}
