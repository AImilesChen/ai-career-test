-- Persist the selected ATS-safe resume layout with each private project.
-- Existing projects remain compatible and restore to the original Modern layout.
ALTER TABLE resume_projects_v2
  ADD COLUMN selected_template TEXT NOT NULL DEFAULT 'modern'
  CHECK (selected_template IN (
    'modern',
    'classic',
    'minimal',
    'executive',
    'tech',
    'career-switcher',
    'graduate',
    'contemporary-clean',
    'sales-impact',
    'project-portfolio',
    'academic-research',
    'one-page-focus'
  ));
