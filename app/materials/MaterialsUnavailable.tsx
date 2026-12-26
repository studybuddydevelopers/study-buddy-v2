import Link from "next/link";

export default function MaterialsUnavailable({ retryPath }: { retryPath: string }) {
  return (
    <div className="mx-auto w-[90vw] max-w-4xl space-y-5 py-10">
      <h1 className="text-2xl font-bold text-gray-950">We couldn’t load your study materials</h1>
      <p role="alert" className="text-gray-700">
        Check your connection and try again. If this keeps happening, please come back later.
      </p>
      <div className="flex flex-wrap items-center gap-5">
        {/* A full request retries the server fetch even without JavaScript. */}
        <a href={retryPath} className="rounded-lg bg-primary-600 px-5 py-3 font-semibold text-white hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-4">
          Try again
        </a>
        <Link href="/dashboard" prefetch={false} className="font-semibold text-primary-700 underline">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
