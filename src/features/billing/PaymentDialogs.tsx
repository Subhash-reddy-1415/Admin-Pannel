import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer, X } from 'lucide-react'
import { api, newIdempotencyKey } from '@/lib/api-client'
import { errorMessage } from '@/lib/errors'
import { formatDateTimeIST, formatINR } from '@/lib/format'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, inputCls, secondaryBtn } from '@/components/Field'
import { StatusBadge } from '@/components/StatusBadge'
import { PaymentStatusBadge } from './badges'
import type { PaymentDetail, PaymentRow } from './types'

function useEscape(onClose: () => void) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
}

/** Refund to the original payment method. Carries an Idempotency-Key so a double click or retry never refunds twice. */
export function RefundDialog({ pay, onClose, onDone }: { pay: PaymentRow; onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const detail = useQuery({ queryKey: ['payment', pay.id], queryFn: () => api<PaymentDetail>('GET', `/payments/${pay.id}`) })
  const left = detail.data?.refundable_inr ?? pay.amount_inr - pay.refunded_inr
  const [amount, setAmount] = useState<string | null>(null)
  const idem = useRef(newIdempotencyKey())
  const value = amount ?? String(left)
  return (
    <ConfirmDialog title={`Refund ${pay.user.name}`} destructive requireTotp confirmLabel="Refund" onClose={onClose}
      description={`Paid ${formatINR(pay.amount_inr)} for ${pay.plan.name}. The money goes back to the original payment method. The payment shows "Refund pending" until Razorpay confirms it. This does not cancel the member's plan.`}
      reasonLabel="Reason for the refund" reasonHint="Saved in the audit log."
      onConfirm={async (v) => {
        const res = await api<{ amount_inr: number }>('POST', `/payments/${pay.id}/refund`, { amount: Number(value), ...v }, { idempotencyKey: idem.current })
        await onDone(`Refund of ${formatINR(res.amount_inr)} sent to Razorpay for ${pay.user.name}. It stays pending until Razorpay confirms it.`)
      }}>
      {(e) => (
        <Field id="rf-amount" label="Amount (₹)" error={e.amount} hint={`Up to ${formatINR(left)} can still be refunded.`}>
          <input id="rf-amount" inputMode="numeric" value={value} onChange={(ev) => setAmount(ev.target.value)} className={inputCls} />
        </Field>
      )}
    </ConfirmDialog>
  )
}

export function InvoiceDialog({ invoice, paymentId, onClose }: { invoice: NonNullable<PaymentDetail['invoice']>; paymentId: string; onClose: () => void }) {
  useEscape(onClose)
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="inv-h" className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-card border border-border bg-card p-6">
        <div className="mb-4 flex items-start justify-between"><div><h2 id="inv-h" className="text-[20px] font-semibold">Invoice {invoice.number}</h2><p className="text-[12px] text-muted">Issued {formatDateTimeIST(invoice.issued_at)}</p></div><button onClick={onClose} aria-label="Close" className="rounded-control p-1"><X size={18} /></button></div>
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1"><dt className="text-muted">Billed to</dt><dd>{invoice.billed_to}</dd><dt className="text-muted">For</dt><dd>{invoice.description}</dd><dt className="text-muted">Amount paid</dt><dd className="font-medium">{formatINR(invoice.amount_inr)}</dd><dt className="text-muted">Razorpay payment</dt><dd className="break-all">{paymentId}</dd></dl>
        <p className="mb-4 text-[12px] text-muted">Tax details are not in the documentation yet and are not shown here.</p>
        <button onClick={() => window.print()} className={`${secondaryBtn} inline-flex items-center gap-2`}><Printer size={16} aria-hidden /> Print</button>
      </div>
    </div>
  )
}

/** Payment details: webhook confirmation, refund history and the invoice. */
export function PaymentDialog({ pay, onClose, onRefund }: { pay: PaymentRow; onClose: () => void; onRefund: () => void }) {
  useEscape(onClose)
  const q = useQuery({ queryKey: ['payment', pay.id], queryFn: () => api<PaymentDetail>('GET', `/payments/${pay.id}`) })
  const [invoice, setInvoice] = useState(false)
  const d = q.data
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="pay-h" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-card border border-border bg-card p-6">
        <div className="mb-4 flex items-start justify-between"><div><h2 id="pay-h" className="text-[20px] font-semibold">{formatINR(pay.amount_inr)} from {pay.user.name}</h2><p className="break-all text-[12px] text-muted">{pay.id}, order {pay.order_id}</p></div><button onClick={onClose} aria-label="Close" className="rounded-control p-1"><X size={18} /></button></div>
        {q.isLoading && <p role="status" className="text-muted">Loading…</p>}
        {!!q.error && <p role="alert" className="text-destructive">{errorMessage(q.error)}</p>}
        {d && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4"><PaymentStatusBadge status={d.status} />{d.refund_pending && <StatusBadge tone="warning">Refund pending</StatusBadge>}</div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
              <dt className="text-muted">Plan</dt><dd>{d.plan.name}</dd><dt className="text-muted">Method</dt><dd>{d.method}</dd><dt className="text-muted">Started</dt><dd>{formatDateTimeIST(d.created_at)}</dd>
              <dt className="text-muted">Confirmed by Razorpay</dt><dd>{d.webhook_verified_at ? formatDateTimeIST(d.webhook_verified_at) : <span className="text-warning">No confirmation received yet</span>}</dd>
              {d.failure_reason && <><dt className="text-muted">Why it failed</dt><dd>{d.failure_reason}</dd></>}
              {d.refunded_inr > 0 && <><dt className="text-muted">Refunded so far</dt><dd>{formatINR(d.refunded_inr)}</dd></>}
            </dl>
            <p className="text-[12px] text-muted">The status above only changes when Razorpay sends a verified confirmation. It cannot be edited by hand.</p>
            <section><h3 className="mb-2 font-medium">Refunds</h3>
              {d.refunds.length === 0 ? <p className="text-muted">No refunds.</p> : <ul className="divide-y divide-border">{d.refunds.map((r) => <li key={r.id} className="py-2"><p>{formatINR(r.amount_inr)} {r.status === 'processed' ? <StatusBadge tone="success">Processed</StatusBadge> : <StatusBadge tone="warning">Pending</StatusBadge>}</p><p className="text-[12px] text-muted">{r.reason}. {r.by}, {formatDateTimeIST(r.created_at)}</p></li>)}</ul>}
            </section>
            <div className="flex flex-wrap justify-end gap-2">
              {d.invoice && <button onClick={() => setInvoice(true)} className={secondaryBtn}>View invoice</button>}
              {d.refundable_inr > 0 && <button onClick={onRefund} className="h-11 rounded-control bg-destructive px-4 font-medium text-background">Refund…</button>}
            </div>
          </div>
        )}
      </div>
      {invoice && d?.invoice && <InvoiceDialog invoice={d.invoice} paymentId={pay.id} onClose={() => setInvoice(false)} />}
    </div>
  )
}
