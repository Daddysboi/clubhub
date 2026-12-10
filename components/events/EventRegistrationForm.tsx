"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { registerForEvent } from "@/app/actions/event-registration";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { RECEIPT_ACCEPT } from "@/lib/receipts";
import { formatNaira } from "@/lib/format";
import { minimumEventPayment } from "@/lib/event-payment";
import { cn } from "@/lib/cn";

export function EventRegistrationForm({
  eventId,
  eventName,
  minimumAmount,
}: {
  eventId: string;
  eventName: string;
  minimumAmount: number;
}) {
  const [state, formAction] = useActionState(registerForEvent, { ok: false });
  const minimum = minimumEventPayment(minimumAmount);

  if (state.ok) {
    return <EventRegistrationSuccess eventName={eventName} />;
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
          label="Amount paid (₦)"
          htmlFor="amountPaid"
          required
          hint={
            minimum > 0
              ? `Minimum ${formatNaira(minimum)}. You may pay more.`
              : "Enter the amount you paid."
          }
          error={state.fieldErrors?.amountPaid?.[0]}
        >
          <Input
            id="amountPaid"
            name="amountPaid"
            type="number"
            inputMode="numeric"
            min={minimum}
            step={1}
            placeholder={String(minimum || 0)}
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

/**
 * The post-registration screen: just a big green tick. It is also rendered by
 * the event page for `?preview=success`, so the organiser can check the UI
 * without making a real registration or payment.
 */
export function EventRegistrationSuccess({
  eventName,
  showAction = true,
}: {
  eventName: string;
  showAction?: boolean;
}) {
  return (
    <Card className="p-10 text-center">
      <div role="status" aria-label={`Registered for ${eventName}`}>
        <span aria-hidden className="text-7xl leading-none">
          ✅
        </span>
      </div>
      {showAction ? (
        <Button
          variant="secondary"
          className="mt-8"
          onClick={() => window.location.reload()}
        >
          Register another person
        </Button>
      ) : null}
    </Card>
  );
}
