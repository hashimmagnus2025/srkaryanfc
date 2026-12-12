import { useForm } from 'react-hook-form';
import api from '../lib/api.js';
import { useAction } from '../lib/useAction.js';
import { FormField, Spinner } from './ui.jsx';
import { label } from '../lib/format.js';

const NOTIFY = ['new_registration', 'payment_received', 'payment_pending', 'booking_confirmation', 'booking_cancellation'];

export default function BranchSettingsForm({ branch, onSaved, canEdit = true, whatsappReady }) {
  const s = branch.settings;
  const { register, handleSubmit, formState: { errors } } = useForm({
    defaultValues: { confirmationMode: s.confirmationMode, duplicateRule: s.duplicateRule, maxBookingsPerContact: s.maxBookingsPerContact, whatsappEnabled: s.whatsappEnabled, notify: s.notify },
  });
  const { busy, run } = useAction();
  const submit = (d) => run(async () => {
    const { data } = await api.patch(`/branches/${branch._id}`, { settings: { ...d, maxBookingsPerContact: Number(d.maxBookingsPerContact) } });
    onSaved?.(data);
  }, 'Settings saved');
  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4">
      <fieldset disabled={!canEdit || busy} className="space-y-4">
        <FormField as="select" label="Booking confirmation process" hint="Public registrations always start as Pending; this decides when they become Confirmed." {...register('confirmationMode')}>
          <option value="on_full_payment">Auto-confirm when fully paid</option>
          <option value="on_first_payment">Auto-confirm on first payment</option>
          <option value="manual">Manual confirmation only</option>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField as="select" label="Duplicate registration rule" {...register('duplicateRule')}>
            <option value="mobile">Same mobile number</option>
            <option value="mobile_or_whatsapp">Same mobile or WhatsApp number</option>
            <option value="none">Allow duplicates</option>
          </FormField>
          <FormField label="Max bookings per contact / event" type="number" min="1" max="50" error={errors.maxBookingsPerContact} {...register('maxBookingsPerContact', { min: 1, max: 50, required: true })} />
        </div>
        <div className="rounded-lg border border-line p-3">
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 accent-[#E50914]" {...register('whatsappEnabled')} />
            <span><span className="font-medium">Send WhatsApp messages to members</span><br /><span className="text-xs text-muted">{whatsappReady === false ? 'The server has no WhatsApp provider configured yet – messages will be logged as "skipped".' : 'Uses the provider configured on the server.'}</span></span></label>
          <p className="label mt-3">Notify on</p>
          <div className="grid gap-1 sm:grid-cols-2">{NOTIFY.map((n) => <label key={n} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#E50914]" {...register(`notify.${n}`)} />{label(n)}</label>)}</div>
        </div>
      </fieldset>
      {canEdit && <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy && <Spinner className="!text-white" />}Save settings</button></div>}
    </form>
  );
}
