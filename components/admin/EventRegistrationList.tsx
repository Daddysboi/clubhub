"use client";

import { useActionState } from "react";
import { setEventPaymentStatus } from "@/app/actions/event-admin";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Stamp } from "@/components/ui/card";
import { formatDateTime, formatNaira } from "@/lib/format";
import { paymentLabel, paymentTone } from "@/lib/tones";
import { cn } from "@/lib/cn";

export type AdminEventRegistration = {
  id: string;
  fullName: string;
  phone: string;
  guestCount: number;
  amountPaid: number | null;
  note: string | null;
  paymentStatus: string;
  createdAt: string | Date;
  receiptUrl: string | null;
  receiptType: string;
};

/** Organiser-only list. Receipt links are short-lived signed URLs generated on
 *  the server; the underlying object is never public. */
export function EventRegistrationList({ rows }: { rows: AdminEventRegistration[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No registrations yet"
        hint="Share the event page link. Names, phone numbers and receipts will appear here."
      />
    );
  }

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <RegistrationRow key={row.id} row={row} />
      ))}
    </div>
  );
}

function RegistrationRow({ row }: { row: AdminEventRegistration }) {
  const [state, formAction, pending] = useActionState(setEventPaymentStatus, { ok: false });

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-[var(--ink)]">{row.fullName}</p>
          <p className="mt-0.5 text-sm text-[var(--ink-2)]">{row.phone}</p>
          <p className="mt-0.5 text-xs text-[var(--ink-3)]">
            {row.guestCount} {row.guestCount === 1 ? "ticket" : "tickets"} ·{" "}
            {row.amountPaid === null ? "Amount not recorded" : `Paid ${formatNaira(row.amountPaid)}`}{" "}
            · {formatDateTime(row.createdAt)}
          </p>
        </div>
        <Stamp tone={paymentTone(row.paymentStatus)}>{paymentLabel(row.paymentStatus)}</Stamp>
      </div>

      {row.note ? (
        <p className="mt-3 rounded-lg bg-[var(--sunken)] px-3 py-2 text-sm text-[var(--ink-2)]">
          {row.note}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {row.receiptUrl ? (
          <a
            href={row.receiptUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-lg border border-[var(--rule-strong)] px-3 text-sm font-semibold text-[var(--pitch)] transition hover:border-[var(--pitch)]"
          >
            View receipt
          </a>
        ) : (
          <span className="text-sm text-[var(--ink-3)]">Receipt unavailable</span>
        )}

        {row.paymentStatus !== "verified" ? (
          <StatusForm action={formAction} registrationId={row.id} status="verified" pending={pending}>
            Mark paid
          </StatusForm>
        ) : null}
        {row.paymentStatus !== "rejected" ? (
          <StatusForm action={formAction} registrationId={row.id} status="rejected" pending={pending}>
            Reject
          </StatusForm>
        ) : null}
        {row.paymentStatus !== "unverified" ? (
          <StatusForm action={formAction} registrationId={row.id} status="unverified" pending={pending}>
            Reset
          </StatusForm>
        ) : null}
      </div>

      {state.message ? (
        <p
          role={state.ok ? "status" : "alert"}
          className={cn(
            "mt-3 text-sm font-medium",
            state.ok ? "text-[var(--pitch)]" : "text-[var(--live)]",
          )}
        >
          {state.message}
        </p>
      ) : null}
    </Card>
  );
}

function StatusForm({
  action,
  registrationId,
  status,
  pending,
  children,
}: {
  action: (formData: FormData) => void;
  registrationId: string;
  status: string;
  pending: boolean;
  children: React.ReactNode;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="registrationId" value={registrationId} />
      <input type="hidden" name="status" value={status} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {children}
      </Button>
    </form>
  );
}
