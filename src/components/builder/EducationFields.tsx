import { useId, useState } from 'react';
import { newSchool, qualifications, schoolText, structured, type Education, type School } from '@/lib/builder-education';
import { Action } from './StudioControls';

const year = new Date().getFullYear();
const years = Array.from({ length: 96 }, (_, i) => String(year + 8 - i));
export function EducationFields({ draft, change, error, editing }: {
  draft: Education; change: (value: Education) => void; error?: string; editing?: boolean;
}) {
  const id = useId();
  const current = structured(draft);
  const legacy = current ? draft.educationLegacy || '' : draft.education;
  const [existing] = useState(!!legacy);
  const entries = current && draft.educationEntries?.length ? draft.educationEntries : legacy || existing ? [] : [newSchool('first')];
  const save = (rows: School[], text = legacy) => change({
    educationEntries: rows, educationLegacy: text, education: schoolText(rows, text),
  });
  return (
    <div className="educationFields">
      {!editing && <strong>Education</strong>}
      {(legacy || existing) && (
        <label>Existing education
          <textarea data-key="education" rows={3} value={legacy}
            onChange={e => save(entries, e.target.value)} />
        </label>
      )}
      {entries.map((entry, index) => {
        const set = (patch: Partial<School>) => save(entries.map(r => r.id === entry.id ? {...r, ...patch} : r));
        return <fieldset key={entry.id} aria-label={'Education ' + (index + 1)}>
          {(entries.length > 1 || legacy || existing) && <div className="row between">
            <strong>School {index + 1}</strong>
            <Action c="text" label={'Remove school ' + (index + 1)}
              onClick={() => save(entries.filter(r => r.id !== entry.id))}>Remove</Action>
          </div>}
          <label>School or university
            <input data-key={index === 0 && !legacy ? 'education' : undefined}
              aria-invalid={!!error} aria-describedby={error ? id : undefined}
              maxLength={200} value={entry.school} placeholder="School name"
              onChange={e => set({school:e.target.value})} />
          </label>
          <div className="schoolPair">
            <label>Degree
              <select aria-label="Degree" value={entry.custom ? 'custom' : entry.degree}
                onChange={e => set({custom:e.target.value === 'custom', degree:e.target.value === 'custom' ? '' : e.target.value})}>
                <option value="">Select degree</option>
                {qualifications.map(q => <option key={q}>{q}</option>)}
                <option value="custom">Other</option>
              </select>
            </label>
            <label>Field of study
              <input maxLength={200} placeholder="Major or subject" value={entry.field}
                onChange={e => set({field:e.target.value})} />
            </label>
          </div>
          {entry.custom && <label>Degree name
            <input maxLength={200} value={entry.degree} onChange={e => set({degree:e.target.value})} />
          </label>}
          <div className="schoolPair schoolDates">
            <label>{entry.studying ? 'Expected graduation' : 'Graduation year'}
              <select aria-label={entry.studying ? 'Expected graduation' : 'Graduation year'} value={entry.year} onChange={e => set({year:e.target.value})}>
                <option value="">Select year</option>
                {entry.year && !years.includes(entry.year) && <option>{entry.year}</option>}
                {years.map(y => <option key={y}>{y}</option>)}
              </select>
            </label>
            <label className="studying"><input type="checkbox" checked={entry.studying}
              onChange={e => set({studying:e.target.checked})} />Still studying</label>
          </div>
        </fieldset>;
      })}
      {error && <span id={id} role="alert" className="error">{error}</span>}
      <Action c="text" n="plus" disabled={entries.length >= 50}
        onClick={() => save([...entries, newSchool(crypto.randomUUID())])}>Add education</Action>
    </div>
  );
}
