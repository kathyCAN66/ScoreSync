-- New personal notes use the lighter half of a paired palette. Existing user
-- choices and existing annotation colors are deliberately left untouched.
alter table public.annotation_preferences
  alter column personal_color set default '#bfdbfe';
