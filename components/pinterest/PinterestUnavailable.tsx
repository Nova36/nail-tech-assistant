import Link from 'next/link';

export function PinterestUnavailable() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 md:px-6 md:py-16 lg:py-20">
      <section
        aria-labelledby="pinterest-unavailable-heading"
        data-component="PinterestUnavailable"
        className="rounded-3xl border border-[color:rgb(212_203_197_/_0.75)] bg-card p-8 shadow-[0_16px_40px_rgba(61,53,48,0.08)] sm:p-10"
      >
        <p className="font-body text-[11px] font-semibold uppercase tracking-[0.24em] text-primary">
          Boards temporarily unavailable
        </p>
        <h1
          id="pinterest-unavailable-heading"
          className="mt-3 font-heading-display text-4xl font-light tracking-[-0.03em] text-foreground sm:text-5xl"
        >
          We&apos;re restoring Pinterest access.
        </h1>
        <p className="mt-5 max-w-xl font-body text-sm leading-6 text-muted-foreground">
          The Pinterest connection is temporarily offline, so boards and pins
          cannot be loaded right now. You can still start a design by uploading
          a reference image.
        </p>
        <Link
          href="/design/new"
          className="mt-8 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 font-body text-sm font-medium text-primary-foreground shadow-[0_6px_16px_rgba(107,63,94,0.25)] transition hover:bg-[color:rgb(91_50_79)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Start with an upload
        </Link>
      </section>
    </main>
  );
}
