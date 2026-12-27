import { ScanIcon as Icon } from '@/components/resume/ScanIcon';
import { CompareLines } from '@/components/resume/ReportBlocks';

export const examples = [
  ['SQL', 'Reduced reporting time by 25% using SQL.'],
  ['Excel', 'Created Excel forecasts for seasonal demand.'],
  ['Power BI', 'Built Power BI dashboards for weekly inventory reviews.'],
] as const;

export function SkillExamples() {
  return (
    <div className="rvSkills">
      {examples.map(([skill, quote]) => (
        <div key={skill}>
          <b>
            <Icon name="Check" />
            {skill}
          </b>
          <p>{quote}</p>
        </div>
      ))}
    </div>
  );
}
export function EditExample({ scored = false }: { scored?: boolean }) {
  return (
    <CompareLines
      left={scored ? 'Before · 96/100' : 'Original'}
      before={examples[0][1]}
      right={scored ? 'After · 96/100' : 'Revised'}
      after={
        <>
          Used <strong>SQL</strong> to cut reporting time by <strong>25%</strong>.
        </>
      }
    />
  );
}
