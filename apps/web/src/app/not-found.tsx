import Link from "next/link";
import { ErrorState } from "@/components/shell/PageState";

export default function NotFoundPage() {
  return (
    <ErrorState
      title="Page not found"
      description="The page or profile you requested does not exist or is set to private."
    >
      <Link
        href="/"
        className="inline-flex items-center justify-center h-10 px-4 rounded bg-primary text-on-primary font-label text-label-lg hover:opacity-90"
      >
        Back to home
      </Link>
    </ErrorState>
  );
}
