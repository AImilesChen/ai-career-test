import { useId, useState } from 'react';

const skills: [RegExp, string[]][] = [
  [/\b(database|dba|databases)\b/i, ['SQL', 'Database administration', 'Query optimization', 'Backup & recovery', 'SQL Server', 'Indexing', 'Access control']],
  [/\b(data|analyst|analytics|analysts|reporting)\b/i, ['Excel', 'SQL', 'Power BI', 'Python', 'Tableau', 'Data analysis', 'Statistics', 'Forecasting', 'Power Query', 'Machine learning']],
  [/\b(marketing|communications|social media)\b/i, ['SEO', 'Google Analytics', 'Copywriting', 'Email marketing', 'Content marketing', 'Google Ads', 'Market research', 'HubSpot']],
  [/\b(sales|account executive|retail)\b/i, ['Salesforce', 'CRM', 'Negotiation', 'Lead generation', 'Sales', 'Customer service']],
  [/\b(support|service|success|help desk)\b/i, ['Customer support', 'Zendesk', 'Live chat', 'Ticket management', 'Conflict resolution']],
  [/\b(design\w*|ux|ui)\b/i, ['Figma', 'User research', 'Prototyping', 'Usability testing', 'Wireframing', 'Photoshop', 'Canva']],
  [/\b(developer\w*|engineer\w*|programmer\w*|software)\b/i, ['Git', 'Python', 'JavaScript', 'TypeScript', 'Java', 'C++', 'React', 'Node.js', 'REST APIs', 'PostgreSQL', 'AWS', 'Docker', 'Linux', 'Kubernetes']],
  [/\b(nurs\w*|clinical|medical)\b/i, ['Patient assessment', 'Patient education', 'Care coordination', 'Triage', 'Clinical documentation']],
  [/\b(teacher\w*|instructor\w*|educator\w*)\b/i, ['Lesson planning', 'Classroom management', 'Curriculum development', 'Tutoring']],
  [/\b(product|project|manager\w*|lead)\b/i, ['Project management', 'Team leadership', 'Agile', 'Scrum', 'Jira', 'Product management', 'Coaching', 'Mentoring']],
  [/./, ['Excel', 'Communication', 'Scheduling', 'Google Sheets', 'Training', 'Teamwork', 'Public speaking', 'Microsoft Word', 'PowerPoint']],
];
const degrees = [
  'High school diploma', 'Associate degree', 'Bachelor of Arts', 'Bachelor of Science',
  'Bachelor of Engineering', 'Master of Arts', 'Master of Science', 'MBA', 'PhD',
];

type Props = {
  field: 'education' | 'skills';
  value: string;
  role: string;
  change: (value: string) => void;
  editing?: boolean;
  error?: string;
};

export function ResumeChoices({ field, value, role, change, editing, error }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const id = useId();
  const education = field === 'education';
  const label = education ? 'Education' : 'Skills';
  const selected = value.toLowerCase().split(/[,;|•:\n]/).map((v) => v.trim());
  const related = skills.find(([pattern]) => pattern.test(role)) || skills[skills.length - 1];
  const choices = Array.from(new Set([...related[1], ...skills.flatMap(([, terms]) => terms)]))
    .filter((skill) => !selected.includes(skill.toLowerCase()) && skill.toLowerCase().includes(search.trim().toLowerCase()));
  function add(skill: string) {
    const text = value.trimEnd();
    const separator = !text ? '' : /[,;|•:]$/.test(text) ? ' ' : /[:\n]/.test(text) ? '\n' : ', ';
    change(text + separator + skill);
    setSearch('');
  }
  return (
    <div className="resumeChoices">
      <div className="choiceHeading">
        {!editing && <label htmlFor={id}>{label}</label>}
        {education ? (
          <select
            aria-label="Add degree"
            value=""
            onChange={(e) => {
              if (e.target.value) change([value.trimEnd(), e.target.value].filter(Boolean).join('\n'));
            }}
          >
            <option value="">Add degree</option>
            {degrees.map((degree) => <option key={degree}>{degree}</option>)}
          </select>
        ) : (
          <button type="button" className="text" aria-expanded={open} aria-controls={id + '-list'}
            onClick={() => { setOpen(!open); setSearch(''); }}>
            {open ? 'Done' : 'Browse skills'}
          </button>
        )}
      </div>
      <textarea
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        data-key={field}
        aria-label={label}
        rows={editing ? 5 : 2}
        value={value}
        placeholder={education ? 'Degree, school and year' : 'Choose below or enter your own skills'}
        onChange={(e) => change(e.target.value)}
      />
      {error && <span id={id + '-error'} role="alert" className="error">{error}</span>}
      {education && !error && /^\S+$/.test(value.trim()) && (
        <small>For a complete entry, add the school name, degree and field of study if applicable.</small>
      )}
      {!education && (
        <div id={id + '-list'}>
          {open && (
            <input type="search" aria-label="Search skills" placeholder="Search skills" value={search}
              onChange={(e) => setSearch(e.target.value)} />
          )}
          <div className={'skillPicks' + (open ? ' expanded' : '')}>
            {(open ? choices : choices.slice(0, 3)).map((skill) => (
              <button type="button" key={skill} onClick={() => add(skill)}>+ {skill}</button>
            ))}
            {open && !choices.length && <p>Enter your own skill in the Skills field.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
