'use client';
import { useRef, useState } from 'react';
import { ScanIcon as Icon } from '@/components/resume/ScanIcon';
import { examples } from '../Example';

export function ExampleSources() {
  const ref = useRef<HTMLDialogElement>(null);
  const [job, setJob] = useState(false);
  function open(isJob: boolean) {
    setJob(isJob);
    ref.current?.showModal();
  }
  return (
    <div className="rvSources">
      <button className="link" onClick={() => open(false)}>
        View sample resume <Icon name="ArrowUpRight" />
      </button>
      <button className="link" onClick={() => open(true)}>
        View job posting <Icon name="ArrowUpRight" />
      </button>
      <dialog ref={ref} aria-labelledby="source-title">
        <div className="rvRow">
          <h2 id="source-title">{job ? 'Data Analyst' : 'Maya Chen'}</h2>
          <button aria-label="Close" onClick={() => ref.current?.close()}>
            <Icon name="XMark" />
          </button>
        </div>
        {job ? (
          <>
            <h3>Responsibilities</h3>
            <p>
              Build weekly inventory dashboards in Power BI, analyze demand and present findings to regional
              managers.
            </p>
            <h3>Minimum qualifications</h3>
            <ul>
              <li>Experience writing SQL queries and building forecasts in Excel.</li>
              <li>Proficiency in Python for data cleaning.</li>
              <li>Experience with Power BI dashboards.</li>
              <li>At least 2 years of experience in data analytics.</li>
              <li>Bachelor’s degree in Statistics or a related field.</li>
            </ul>
            <h3>Preferred</h3>
            <p>Experience building Tableau dashboards.</p>
          </>
        ) : (
          <>
            <p>maya@example.com</p>
            <h3>Summary</h3>
            <p>Data analyst focused on retail operations, demand trends and reporting for regional teams.</p>
            <h3>Experience</h3>
            <p>Data Analyst · Alder Market · 2023 – Present</p>
            <ul>
              {[examples[2], examples[0], examples[1]].map(([skill, line]) => (
                <li key={skill}>{line}</li>
              ))}
              <li>Shared weekly findings with regional managers.</li>
            </ul>
            <h3>Education</h3>
            <p>BSc in Statistics · Summit College</p>
            <h3>Skills</h3>
            <p>SQL, Excel, Power BI, Python</p>
          </>
        )}
      </dialog>
    </div>
  );
}
