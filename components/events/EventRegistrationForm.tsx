"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { registerForEvent } from "@/app/actions/event-registration";
import { Button } from "@/components/ui/button";
import { Card, Stamp } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { RECEIPT_ACCEPT } from "@/lib/receipts";
import { formatNaira } from "@/lib/format";
import { minimumEventPayment } from "@/lib/event-payment";
import { cn } from "@/lib/cn";

export function EventRegistrationForm({
  eventId,
  eventName,
  minimumPerTicket,
}: {
  eventId: string;
  eventName: string;
  minimumPerTicket: number;
}) {
  const [state, formAction] = useActionState(registerForEvent, { ok: false });
  const [guestCount, setGuestCount] = useState(1);
  const minimumTotal = minimumEventPayment(minimumPerTicket, guestCount);

  if (state.ok) {
    return (
      <Card className="p-8 text-center">
        <Stamp tone="pitch">Submitted</Stamp>
        <h2 className="mt-4 text-2xl font-bold text-[var(--ink)]">We&apos;ve got your details.</h2>
        <p className="mt-2 text-[var(--ink-2)]">
          Your place for {eventName} is registered. The organiser will check your receipt and
          confirm payment.
        </p>
        <p className="mt-3 text-sm text-[var(--ink-3)]">
          Your phone number is stored for the organiser only and is never shown on the site.
        </p>
        <Button
          variant="secondary"
          className="mt-6"
          onClick={() => window.location.reload()}
        >
          Register another person
        </Button>
      </Card>
    );
  }

  return (
    <Card className="p-6 sm:p-8">
      <form action={formAction} className="space-y-5" noValidate>
        <input type="hidden" name="eventId" value={eventId} />

        <Field
          label="Full name"
          htmlFor="fullName"
          required
          error={state.fieldErrors?.fullName?.[0]}
        >
          <Input
            id="fullName"
            name="fullName"
            placeholder="e.g. Ahmed Yusuf"
            autoComplete="name"
            required
            aria-invalid={Boolean(state.fieldErrors?.fullName)}
          />
        </Field>

        <Field
          label="Phone number"
          htmlFor="phone"
          required
          hint="Used to recognise returning guests. Never displayed publicly."
          error={state.fieldErrors?.phone?.[0]}
        >
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            placeholder="e.g. 0803 123 4567"
            autoComplete="tel"
            required
            aria-invalid={Boolean(state.fieldErrors?.phone)}
          />
        </Field>

        <Field
          label="Number of tickets"
          htmlFor="guestCount"
          required
          hint="Include yourself in the count. Maximum 20 per registration."
          error={state.fieldErrors?.guestCount?.[0]}
        >
          <Input
            id="guestCount"
            name="guestCount"
            type="number"
            min={1}
            max={20}
            value={guestCount}
            onChange={(event) =>
              setGuestCount(Math.min(20, Math.max(1, Number(event.target.value) || 1)))
            }
            required
            aria-invalid={Boolean(state.fieldErrors?.guestCount)}
          />
        </Field>

        <Field
          label="Amount paid (₦)"
          htmlFor="amountPaid"
          required
          hint={`Minimum ${formatNaira(minimumTotal)} for ${guestCount} ${
            guestCount === 1 ? "ticket" : "tickets"
          }. You may pay more.`}
          error={state.fieldErrors?.amountPaid?.[0]}
        >
          <Input
            id="amountPaid"
            name="amountPaid"
            type="number"
            inputMode="numeric"
            min={minimumTotal}
            step={1}
            placeholder={String(minimumTotal || 0)}
            required
            aria-invalid={Boolean(state.fieldErrors?.amountPaid)}
          />
        </Field>

        <Field
          label="Payment receipt"
          htmlFor="receipt"
          required
          hint="JPG, PNG, WebP or PDF. Upload the transfer confirmation after paying."
          error={state.fieldErrors?.receipt?.[0]}
        >
          <Input
            id="receipt"
            name="receipt"
            type="file"
            accept={RECEIPT_ACCEPT}
            required
            className="py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--pitch-a12)] file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-[var(--pitch)]"
            aria-invalid={Boolean(state.fieldErrors?.receipt)}
          />
        </Field>

        <Field
          label="Anything we should know?"
          htmlFor="note"
          hint="Optional — dietary needs, plus-one name, or a question."
          error={state.fieldErrors?.note?.[0]}
        >
          <Input
            id="note"
            name="note"
            placeholder="Optional note"
            maxLength={280}
            aria-invalid={Boolean(state.fieldErrors?.note)}
          />
        </Field>

        {state.message ? (
          <p
            role="alert"
            className={cn(
              "rounded-lg border px-3 py-2.5 text-sm font-medium",
              "border-[var(--live)]/40 bg-[var(--live-tint)] text-[var(--live)]",
            )}
          >
            {state.message}
          </p>
        ) : null}

        <SubmitButton />
      </form>
    </Card>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" block disabled={pending}>
      {pending ? "Submitting…" : "Submit registration"}
    </Button>
  );
}
