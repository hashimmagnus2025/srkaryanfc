import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { CalendarClock, Check, CheckCircle2, Info, MapPin, Phone, Search, Users, X } from 'lucide-react';
import api, { errMsg } from '../lib/api.js';
import { ErrorState, FormField, Logo, PageLoader, Spinner, StatusBadge } from '../components/ui.jsx';
import { fmtDateTime, inr } from '../lib/format.js';

const mobileRule = { required: 'Mobile number is required', pattern: { value: /^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Enter a valid 10-digit mobile number' } };
const get = (url) => api.get(url, { skipBranch: true });

function StatusCheck({ base }) {
  const [res, setRes] = useState(null); const [err, setErr] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const submit = async (d) => { setErr(''); setRes(null); try { setRes((await api.post('/public/status', { bookingCode: d.bookingCode, mobile: d.mobile })).data); } catch (e) { setErr(errMsg(e)); } };
  return (
    <section className="card p-5">
      <h2 className="h-display flex items-center gap-2 text-lg font-semibold"><Search size={16} className="text-brand" />Check your booking</h2>
      <form onSubmit={handleSubmit(submit)} className="mt-3 grid gap-3 sm:grid-cols-3" noValidate>
        <FormField label="Booking ID" placeholder="SRK-XXX-00001" error={errors.bookingCode} {...register('bookingCode', { required: 'Required' })} />
        <FormField label="Mobile" error={errors.mobile} {...register('mobile', mobileRule)} />
        <div className="flex items-end"><button className="btn-ghost w-full" disabled={isSubmitting}>{isSubmitting ? <Spinner /> : 'Check status'}</button></div>
      </form>
      {err && <p className="mt-3 text-sm text-red-400" role="alert">{err}</p>}
      {res && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-3 text-sm"><span className="font-semibold">{res.bookingCode}</span><span className="text-muted">{res.packageName}</span><StatusBadge status={res.status} /><StatusBadge status={res.paymentStatus} />{res.amountDue > 0 && res.status !== 'cancelled' && <span className="text-amber-300">Amount due {inr(res.amountDue)}</span>}</div>}
      <span className="hidden">{base}</span>
    </section>
  );
}

export default function PublicRegister() {
  const { branchSlug, eventSlug } = useParams();
  const base = `/public/events/${branchSlug}/${eventSlug}`;
  const [state, setState] = useState({ loading: true });
  const [done, setDone] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm({ defaultValues: { packageId: '' } });
  const packageId = watch('packageId');

  useEffect(() => {
    get(base).then((r) => setState({ data: r.data })).catch((e) => setState({ error: e.response?.status === 404 ? 'This event page was not found or is not open to the public.' : errMsg(e) }));
  }, [base]);
  useEffect(() => { document.title = state.data ? `${state.data.event.title} · ${state.data.branch.name}` : 'SRK Aryan FC'; }, [state.data]);

  if (state.error) return <div className="mx-auto max-w-lg px-4 py-16"><div className="mb-6 flex justify-center"><Logo className="h-20" textSize="text-3xl" /></div><ErrorState message={state.error} /></div>;
  if (!state.data) return <PageLoader />;
  const { branch, event, packages, tshirtSizes, confirmationNote } = state.data;
  const pkg = packages.find((p) => p.id === packageId);

  const submit = async (d) => {
    setSubmitError('');
    try {
      const r = await api.post(`${base}/register`, { fullName: d.fullName, mobile: d.mobile, whatsapp: d.whatsapp || undefined, packageId: d.packageId, tshirtSize: pkg?.hasTshirt ? d.tshirtSize : undefined, paymentReference: d.paymentReference || '', website: d.website || '' });
      setDone(r.data); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { setSubmitError(errMsg(e)); }
  };

  return (
    <div className="min-h-full pb-16">
      <header className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 bg-[radial-gradient(700px_320px_at_50%_-10%,rgba(229,9,20,.35),transparent)]" />
        <div className="relative mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5">
          <Logo className="h-14" textSize="text-2xl" />
          <div className="text-right"><p className="h-display text-sm font-semibold">{branch.name}</p>{branch.contactNumber && <a href={`tel:${branch.contactNumber}`} className="inline-flex items-center gap-1 text-xs text-muted hover:text-white"><Phone size={12} />{branch.contactNumber}</a>}</div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <section className="grid gap-6 md:grid-cols-5">
          <div className="md:col-span-2">
            {event.poster ? <img src={event.poster} alt={`${event.title} poster`} className="w-full rounded-xl border border-line object-cover shadow-2xl shadow-brand/20" />
              : <div className="grid aspect-[3/4] place-items-center rounded-xl border border-line bg-gradient-to-br from-brand-dark/40 to-panel p-6 text-center"><p className="h-display text-4xl font-bold leading-tight">{event.title}</p></div>}
          </div>
          <div className="space-y-4 md:col-span-3">
            <div><p className="h-display text-sm tracking-[.25em] text-brand">SRK Aryan FC {branch.city}</p><h1 className="h-display mt-1 text-4xl font-bold leading-tight sm:text-5xl">{event.title}</h1></div>
            <ul className="space-y-2 text-sm text-zinc-200">
              <li className="flex items-center gap-2"><CalendarClock size={16} className="text-brand" />{fmtDateTime(event.date)}</li>
              <li className="flex items-center gap-2"><MapPin size={16} className="text-brand" />{event.venue}</li>
              {event.slotsLeft !== null && <li className="flex items-center gap-2"><Users size={16} className="text-brand" />{event.slotsLeft > 0 ? `${event.slotsLeft} slots left` : 'Sold out'}</li>}
            </ul>
            {event.description && <p className="whitespace-pre-line text-sm leading-relaxed text-zinc-300">{event.description}</p>}
          </div>
        </section>

        {done ? (
          <section className="card border-emerald-800/60 p-6 text-center" role="status">
            <CheckCircle2 className="mx-auto text-emerald-400" size={44} />
            <h2 className="h-display mt-3 text-2xl font-semibold">Registration received</h2>
            <p className="mt-3 inline-block rounded-lg border border-line bg-panel px-5 py-2 font-display text-2xl tracking-wider">{done.bookingCode}</p>
            <p className="mx-auto mt-4 max-w-xl text-sm text-zinc-300">{done.message}</p>
            <p className="mt-3 text-xs text-muted">{done.packageName} · {inr(done.amount)}{done.contactNumber ? ` · Questions? Call ${done.contactNumber}` : ''}</p>
          </section>
        ) : !event.registrationOpen ? (
          <section className="card flex items-start gap-3 p-5"><Info className="mt-0.5 shrink-0 text-amber-300" /><div><h2 className="h-display text-lg font-semibold">Registrations are not open</h2><p className="text-sm text-muted">{event.closedReason}</p></div></section>
        ) : (
          <>
            <section aria-labelledby="pk">
              <h2 id="pk" className="h-display mb-3 text-2xl font-semibold">Choose your package</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {packages.map((p) => (
                  <button type="button" key={p.id} onClick={() => setValue('packageId', p.id, { shouldValidate: true })} aria-pressed={packageId === p.id}
                    className={`card relative overflow-hidden p-5 text-left transition ${packageId === p.id ? 'border-brand ring-2 ring-brand/50' : 'hover:border-zinc-500'}`}>
                    <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand to-brand-dark" />
                    <div className="flex items-start justify-between gap-2"><h3 className="h-display text-xl font-semibold">{p.name}</h3>{packageId === p.id && <CheckCircle2 className="text-brand" size={22} />}</div>
                    <p className="mt-1 font-display text-4xl font-bold text-brand">{inr(p.price)}</p>
                    <ul className="mt-3 space-y-1.5 text-sm">{p.inclusions.map((i) => <li key={i} className="flex items-center gap-2"><Check size={15} className="shrink-0 text-emerald-400" />{i}</li>)}{!p.hasTshirt && <li className="flex items-center gap-2 text-muted"><X size={15} />No T-shirt</li>}</ul>
                  </button>))}
                {!packages.length && <p className="text-sm text-muted">No packages are available right now.</p>}
              </div>
            </section>

            <section aria-labelledby="rg" className="card p-5">
              <h2 id="rg" className="h-display mb-4 text-2xl font-semibold">Register</h2>
              <form onSubmit={handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2" noValidate>
                <input type="hidden" {...register('packageId', { required: 'Please choose a package above' })} />
                <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" {...register('website')} />
                <FormField label="Full name" className="sm:col-span-2" autoComplete="name" error={errors.fullName} {...register('fullName', { required: 'Full name is required', minLength: { value: 2, message: 'Too short' } })} />
                <FormField label="Mobile number" inputMode="tel" autoComplete="tel" error={errors.mobile} {...register('mobile', mobileRule)} />
                <FormField label="WhatsApp number (if different)" inputMode="tel" error={errors.whatsapp} {...register('whatsapp', { pattern: { value: /^$|^(\+?91[\s-]?)?0?[6-9]\d{9}$/, message: 'Enter a valid number' } })} />
                {pkg?.hasTshirt && <FormField as="select" label="T-shirt size" error={errors.tshirtSize} {...register('tshirtSize', { required: 'Please select a T-shirt size' })}><option value="">Select size…</option>{tshirtSizes.map((s) => <option key={s}>{s}</option>)}</FormField>}
                <FormField label="Payment reference (if you have already paid)" hint="UPI transaction ID – optional. We verify every payment before confirming." className={pkg?.hasTshirt ? '' : 'sm:col-span-2'} {...register('paymentReference')} />
                {errors.packageId && <p className="text-sm text-red-400 sm:col-span-2" role="alert">{errors.packageId.message}</p>}
                <div className="rounded-lg border border-amber-800/50 bg-amber-950/20 p-3 text-sm text-amber-100 sm:col-span-2"><Info size={14} className="mr-1 inline" />{confirmationNote} Submitting this form does not confirm your booking.</div>
                {submitError && <p className="rounded-lg border border-red-900 bg-red-950/60 px-3 py-2 text-sm text-red-200 sm:col-span-2" role="alert">{submitError}</p>}
                <button className="btn-primary sm:col-span-2" disabled={isSubmitting}>{isSubmitting && <Spinner className="!text-white" />}{pkg ? `Register · ${inr(pkg.price)}` : 'Register'}</button>
              </form>
            </section>
          </>
        )}
        <StatusCheck base={base} />
      </main>
      <footer className="px-4 text-center text-xs text-muted">© SRK Aryan FC {branch.city}{branch.contactNumber ? ` · ${branch.contactNumber}` : ''}</footer>
    </div>
  );
}
