import type { PublicProfileRecord } from "@gituni/contracts";
import { ExternalLink, Github, GraduationCap, MapPin } from "lucide-react";
import { Badge, Card } from "@/components/ui/Primitives";

export interface PublicProfileViewProps {
  readonly profile: PublicProfileRecord;
}

function PublicMetaRow({ profile }: { readonly profile: PublicProfileRecord }) {
  return (
    <section className="flex flex-wrap gap-4 text-body-sm text-on-surface-variant">
      {profile.location ? (
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="w-4 h-4" aria-hidden="true" />
          {profile.location}
        </span>
      ) : null}
      {profile.university_name ? (
        <span className="inline-flex items-center gap-1.5">
          <GraduationCap className="w-4 h-4" aria-hidden="true" />
          {profile.university_name}
          <Badge tone="warning">Self-declared</Badge>
        </span>
      ) : null}
      {profile.github_login ? (
        <a href={`https://github.com/${profile.github_login}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-secondary hover:underline font-mono text-mono-sm">
          <Github className="w-4 h-4" aria-hidden="true" />@{profile.github_login}
        </a>
      ) : null}
      {profile.website_url ? (
        <a href={profile.website_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-secondary hover:underline">
          <ExternalLink className="w-4 h-4" aria-hidden="true" />
          {profile.website_url}
        </a>
      ) : null}
    </section>
  );
}

export function PublicProfileView({ profile }: PublicProfileViewProps) {
  const name = profile.display_name || `@${profile.username}`;
  const initial = name[0]?.toUpperCase() ?? "U";

  return (
    <Card className="max-w-3xl mx-auto p-6 sm:p-8 space-y-6">
      <div className="flex flex-wrap items-start gap-4 border-b border-outline-variant pb-5">
        {profile.avatar_url ? (
          <img src={profile.avatar_url} alt={name} className="w-16 h-16 rounded-full border border-outline-variant object-cover" />
        ) : (
          <div className="w-16 h-16 rounded-full bg-secondary-container text-on-secondary-container font-headline text-headline-md flex items-center justify-center">
            {initial}
          </div>
        )}
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-headline-md text-on-surface">{name}</h1>
            <Badge tone="secondary" className="capitalize">{profile.category}</Badge>
          </div>
          <p className="font-mono text-mono-md text-on-surface-variant">@{profile.username}</p>
          {profile.headline ? <p className="font-body text-body-md text-on-surface pt-1">{profile.headline}</p> : null}
        </div>
      </div>
      {profile.bio ? (
        <section className="space-y-1">
          <h2 className="font-label text-label-md text-on-surface-variant uppercase">About</h2>
          <p className="font-body text-body-md text-on-surface whitespace-pre-line">{profile.bio}</p>
        </section>
      ) : null}
      <PublicMetaRow profile={profile} />
      {profile.skills.length > 0 ? (
        <section className="space-y-2 pt-4 border-t border-outline-variant">
          <h2 className="font-label text-label-md text-on-surface-variant">Self-declared skills</h2>
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((skill) => (
              <Badge key={skill} tone="neutral" mono>{skill}</Badge>
            ))}
          </div>
        </section>
      ) : null}
    </Card>
  );
}
