import Image from "next/image";
import { SectionHeading } from "@/components/ui/card";
import type { EventPhoto } from "@/lib/db/schema";

/** Public gallery for a gathering. Photos live in a public Supabase bucket;
 *  uploads remain admin-only through a Server Action. */
export function EventPhotoGallery({ photos, eventName }: { photos: EventPhoto[]; eventName: string }) {
  if (photos.length === 0) return null;

  return (
    <section id="photos" className="mt-9 scroll-mt-32">
      <SectionHeading
        title="Photos"
        eyebrow="From the event"
        action={
          <span className="text-xs text-[var(--ink-3)]">
            {photos.length} {photos.length === 1 ? "photo" : "photos"}
          </span>
        }
      />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((photo) => (
          <li key={photo.id} className="overflow-hidden rounded-xl border border-[var(--rule)]">
            <a href={photo.url} target="_blank" rel="noopener noreferrer" className="group block">
              <div className="relative aspect-[4/3] bg-[var(--sunken)]">
                <Image
                  src={photo.url}
                  alt={photo.caption ?? `${eventName} photo`}
                  fill
                  sizes="(max-width: 640px) 50vw, 33vw"
                  className="object-cover transition group-hover:scale-[1.02]"
                />
              </div>
              {photo.caption ? (
                <p className="truncate px-3 py-2 text-xs text-[var(--ink-2)]">{photo.caption}</p>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
