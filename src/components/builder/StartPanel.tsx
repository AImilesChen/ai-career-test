'use client';
import { useSessionState } from '@/components/SessionProvider';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { basic } from '@/lib/builder-model';
import { Icon, Sample, templateName } from './Shared';
import { passFile } from './local';

export function StartPanel({ children }: { children: ReactNode }) {
  const { session } = useSessionState();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!session?.user?.id) return;
    const controller = new AbortController();
    fetch('/api/v1/resume-builder', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!controller.signal.aborted) setAvailable(!!data?.list?.length);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [session?.user?.id]);
  const [index, setIndex] = useState(0);
  const router = useRouter();
  const theme = basic[index],
    start = '/workspace/resumes/new?template=' + theme;
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={'work' + (drag ? ' dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files[0];
        if (f) {
          passFile(f);
          router.push(start + '&start=import');
        }
      }}
    >
      <div className="start">
        {children}
        <Link className="btn mainbtn" href={start}>
          <Icon name="plus" /> Start my resume
        </Link>
        <Link className="btn white" href={start + '&start=import'}>
          <Icon name="upload" /> Import resume
        </Link>
        <div className="fine">
          <Icon name="check" /> Free PDF <span>·</span> No watermark
        </div>
        {available && session?.user && (
          <Link className="link" href="/workspace/resumes/new?start=drafts">
            Continue editing <Icon name="right" />
          </Link>
        )}
      </div>
      <div className="show">
        <div className="row split">
          <span className="eyebrow">Sample excerpt</span>
          <Link className="link" href={start + '&start=sample'}>
            Edit this sample <Icon name="up" />
          </Link>
        </div>
        <Link id="sheet" aria-label="Expand sample resume" href={start + '&start=preview'}>
          <Sample theme={theme} />
        </Link>
        <div className="controls">
          <button className="sq" onClick={() => setIndex((index + 2) % 3)} aria-label="Previous template">
            <Icon name="left" />
          </button>
          <b aria-live="polite">{templateName(theme)}</b>
          <button className="sq" onClick={() => setIndex((index + 1) % 3)} aria-label="Next template">
            <Icon name="right" />
          </button>
          <Link className="sq expand" href={start + '&start=preview'} aria-label="View full resume">
            <Icon name="expand" />
          </Link>
        </div>
      </div>
    </div>
  );
}
