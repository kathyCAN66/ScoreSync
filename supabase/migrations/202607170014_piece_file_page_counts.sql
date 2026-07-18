-- A null count means the private PDF has not yet been read successfully.
-- The API calculates it for new uploads and lazily backfills visible legacy
-- files through an authorized private Storage read.

alter table public.piece_files
  add column if not exists page_count integer;

alter table public.piece_files
  drop constraint if exists piece_files_page_count_positive;

alter table public.piece_files
  add constraint piece_files_page_count_positive
  check (page_count is null or page_count > 0);

create index if not exists piece_files_missing_page_count_idx
  on public.piece_files (id)
  where page_count is null;
