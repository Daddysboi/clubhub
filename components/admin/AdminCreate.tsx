"use client";

import { useState } from "react";
import { NewTournamentForm } from "./NewTournamentForm";
import { NewEventForm } from "./NewEventForm";
import { SectionHeading } from "@/components/ui/card";
import { cn } from "@/lib/cn";

type CreateKind = "tournament" | "event";

/** One creation entry point: choose a competition or a gathering, then fill
 *  the matching form. Lists stay read-only so each item has a single home. */
export function AdminCreate() {
  const [kind, setKind] = useState<CreateKind>("tournament");

  return (
    <section className="space-y-6">
      <SectionHeading
        title={kind === "tournament" ? "New tournament" : "New event"}
        eyebrow="Create"
      />

      <div
        role="tablist"
        aria-label="What do you want to create?"
        className="inline-flex rounded-lg border border-[var(--rule)] bg-[var(--surface)]/60 p-1"
      >
        {[
          { id: "tournament" as const, label: "Tournament" },
          { id: "event" as const, label: "Event" },
        ].map((option) => {
          const selected = kind === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`create-${option.id}-panel`}
              id={`create-${option.id}-tab`}
              onClick={() => setKind(option.id)}
              className={cn(
                "rounded-lg px-4 py-2 text-sm font-semibold transition",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pitch)]",
                selected
                  ? "bg-[var(--pitch)] text-white"
                  : "text-[var(--ink-3)] hover:text-[var(--ink)]",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <p className="max-w-2xl text-sm text-[var(--ink-2)]">
        {kind === "tournament"
          ? "Tournaments run teams, fixtures and standings. They appear in Your tournaments."
          : "Events are parties and gatherings with paid registration — no teams, fixtures or standings. They appear in Events."}
      </p>

      <div
        role="tabpanel"
        id="create-tournament-panel"
        aria-labelledby="create-tournament-tab"
        hidden={kind !== "tournament"}
      >
        <NewTournamentForm />
      </div>

      <div
        role="tabpanel"
        id="create-event-panel"
        aria-labelledby="create-event-tab"
        hidden={kind !== "event"}
      >
        <NewEventForm />
      </div>
    </section>
  );
}
