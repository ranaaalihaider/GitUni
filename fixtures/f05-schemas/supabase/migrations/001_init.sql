CREATE TABLE public.teams (
  id uuid PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE public.members (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id)
);
