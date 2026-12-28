'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { passFile } from './local';
import { Icon } from './Shared';
import './studio.css';
export function StartPanel({
  onFile,
  onAction,
  hasDraft = false,
}: {
  onFile?: (file: File) => void;
  onAction?: (action: string) => void;
  hasDraft?: boolean;
}) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  function action(start: string) {
    if (onAction) return onAction(start);
    router.push('/workspace/resumes/new?start=' + start);
  }
  function accept(f?: File) {
    if (!f) return;
    if (onFile) return onFile(f);
    passFile(f);
    action('import');
  }
  return (
    <div className="resumeStudio">
      <section className="start">
        <div className="hero">
          <h1>
            Free Resume <em>Builder</em>
          </h1>
          <p>Turn your experience into a polished, job-ready resume.</p>
        </div>
        <div className="startcard">
          <div
            className={'drop' + (drag ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDrag(false);
              accept(e.dataTransfer.files[0]);
            }}
          >
            <input
              hidden
              type="file"
              ref={file}
              accept=".pdf,.docx,.json"
              onChange={(e) => {
                accept(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="docart">
              <Icon name="doc" />
              <Icon name="check" />
            </div>
            <button className="primary big" onClick={() => file.current?.click()}>
              <Icon name="upload" />
              Import your resume
            </button>
            <p>or drop a PDF or DOCX here · Up to 10 MB</p>
            <button className="text" onClick={() => action('paste')}>
              Paste resume text
            </button>
          </div>
          <button className="outline wide big" onClick={() => action('create')}>
            <Icon name="plus" />
            Start from scratch
          </button>
        </div>
        <div className="row startlinks">
          <button className="text" onClick={() => action('demo')}>
            Try sample resume
          </button>
          <button className="text" onClick={() => action('preview')}>
            See finished example
            <Icon name="right" />
          </button>
        </div>
        <div className="libraryLinks">
          {hasDraft && (
            <button className="soft" onClick={() => action('continue')}>
              Return to draft
            </button>
          )}
          <button className="text" onClick={() => action('drafts')}>
            <Icon name="folder" />
            My resumes
          </button>
          {onAction ? (
            <button className="text" onClick={() => action('target')}>
              Tailor to a job
            </button>
          ) : (
            <Link className="text" href="/workspace/resumes/new?start=target">
              Tailor to a job
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
