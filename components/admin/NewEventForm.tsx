"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { saveEvent } from "@/app/actions/event-admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckboxField, Field, Input, Select, Textarea } from "@/components/ui/input";
import { localInputToIso, slugify, toLocalInputValue } from "@/lib/format";
import { cn } from "@/lib/cn";

type InitialEvent = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  venue: string | null;
  startsAt: Date | string | null;
  registrationClosesAt: Date | string | null;
  status: string;
  capacity: number | null;
  price: number;
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  paymentNote: string | null;
  featured: boolean;
};

/** Create or edit a non-tournament event. Bank details live on the event so
 *  the organiser can change accounts without touching code. */
export function NewEventForm({ initial }: { initial?: InitialEvent | null }) {
  const [state, formAction] = useActionState(saveEvent, { ok: false });
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [startsAt, setStartsAt] = useState(toLocalInputValue(initial?.startsAt ?? null));
  const [closesAt, setClosesAt] = useState(
    toLocalInputValue(initial?.registrationClosesAt ?? null),
  );

  const shownSlug = slugTouched ? slug : slugify(name);

  return (
    <Card className="p-6">
      <form action={formAction} className="grid gap-5 sm:grid-cols-2">
        {initial ? <input type="hidden" name="eventId" value={initial.id} /> : null}
        {/* datetime-local has no offset; pin the instant in the browser before
            the server sees it, like the fixture form does. */}
        <input type="hidden" name="startsAt" value={localInputToIso(startsAt)} />
        <input type="hidden" name="registrationClosesAt" value={localInputToIso(closesAt)} />

        <Field label="Event name" htmlFor="event-name" required error={state.fieldErrors?.name?.[0]}>
          <Input
            id="event-name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Mastic FC Final Year Party"
            required
          />
        </Field>

        <Field
          label="Page link"
          htmlFor="event-slug"
          required
          hint={`/events/${shownSlug || "your-event"}`}
          error={state.fieldErrors?.slug?.[0]}
        >
          <Input
            id="event-slug"
            name="slug"
            value={shownSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            required
          />
        </Field>

        <div className="sm:col-span-2">
          <Field label="Description" htmlFor="event-description" error={state.fieldErrors?.description?.[0]}>
            <Textarea
              id="event-description"
              name="description"
              defaultValue={initial?.description ?? ""}
              placeholder="What should guests know?"
              maxLength={600}
            />
          </Field>
        </div>

        <Field label="Venue" htmlFor="event-venue" error={state.fieldErrors?.venue?.[0]}>
          <Input
            id="event-venue"
            name="venue"
            defaultValue={initial?.venue ?? ""}
            placeholder="e.g. Efab Bridge"
          />
        </Field>

        <Field label="Starts at" htmlFor="event-starts" error={state.fieldErrors?.startsAt?.[0]}>
          <Input
            id="event-starts"
            name="startsAtLocal"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </Field>

        <Field
          label="Registration closes"
          htmlFor="event-closes"
          hint="Leave blank to keep registration open until you close the event."
          error={state.fieldErrors?.registrationClosesAt?.[0]}
        >
          <Input
            id="event-closes"
            name="registrationClosesAtLocal"
            type="datetime-local"
            value={closesAt}
            onChange={(e) => setClosesAt(e.target.value)}
          />
        </Field>

        <Field label="Status" htmlFor="event-status" required error={state.fieldErrors?.status?.[0]}>
          <Select id="event-status" name="status" defaultValue={initial?.status ?? "draft"}>
            <option value="draft">Draft — hidden from guests</option>
            <option value="live">Live — accepting registrations</option>
            <option value="done">Closed — registrations stopped</option>
          </Select>
        </Field>

        <Field
          label="Capacity"
          htmlFor="event-capacity"
          hint="Blank means no limit. Counts the guest plus their plus-ones."
          error={state.fieldErrors?.capacity?.[0]}
        >
          <Input
            id="event-capacity"
            name="capacity"
            type="number"
            min={1}
            defaultValue={initial?.capacity ?? ""}
            placeholder="No limit"
          />
        </Field>

        <Field
          label="Minimum per ticket (₦)"
          htmlFor="event-price"
          hint="Guests can pay more. The minimum multiplies by the number of tickets they book."
          required
          error={state.fieldErrors?.price?.[0]}
        >
          <Input
            id="event-price"
            name="price"
            type="number"
            min={0}
            defaultValue={initial?.price ?? 0}
            required
          />
        </Field>

        <div className="sm:col-span-2">
          <CheckboxField
            id="event-featured"
            name="featured"
            label="Feature on home page"
            hint="Only one tournament or event is featured at a time."
            defaultChecked={initial?.featured ?? false}
          />
        </div>

        <div className="sm:col-span-2 grid gap-5 sm:grid-cols-2">
          <Field label="Bank name" htmlFor="event-bank" error={state.fieldErrors?.bankName?.[0]}>
            <Input
              id="event-bank"
              name="bankName"
              defaultValue={initial?.bankName ?? ""}
              placeholder="e.g. Access Bank"
            />
          </Field>

          <Field label="Account name" htmlFor="event-account-name" error={state.fieldErrors?.accountName?.[0]}>
            <Input
              id="event-account-name"
              name="accountName"
              defaultValue={initial?.accountName ?? ""}
              placeholder="Name on the account"
            />
          </Field>

          <Field
            label="Account number"
            htmlFor="event-account-number"
            hint="Required before you publish the event."
            error={state.fieldErrors?.accountNumber?.[0]}
          >
            <Input
              id="event-account-number"
              name="accountNumber"
              inputMode="numeric"
              defaultValue={initial?.accountNumber ?? ""}
              placeholder="10-20 digits"
            />
          </Field>

          <Field label="Payment note" htmlFor="event-payment-note" error={state.fieldErrors?.paymentNote?.[0]}>
            <Input
              id="event-payment-note"
              name="paymentNote"
              defaultValue={initial?.paymentNote ?? ""}
              placeholder="e.g. Use your name as reference"
            />
          </Field>
        </div>

        {state.message ? (
          <p
            role="status"
            className={cn(
              "sm:col-span-2 rounded-lg border px-3 py-2.5 text-sm font-medium",
              state.ok
                ? "border-[var(--pitch)]/40 bg-[var(--pitch-a12)] text-[var(--pitch)]"
                : "border-[var(--live)]/40 bg-[var(--live-tint)] text-[var(--live)]",
            )}
          >
            {state.message}
          </p>
        ) : null}

        <div className="sm:col-span-2">
          <SubmitButton label={initial ? "Save event" : "Create event"} />
        </div>
      </form>
    </Card>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : label}
    </Button>
  );
}
