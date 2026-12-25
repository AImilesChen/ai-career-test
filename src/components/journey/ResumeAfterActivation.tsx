'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { localTask } from '@/lib/continuation';

const key = 'career:activation-return';

export function rememberTool(fallback: string) {
  const current = localTask(location.pathname + location.search);
  const path = current?.startsWith('/workspace/') ? current : localTask(fallback);
  if (!path?.startsWith('/workspace/')) return;
  try { sessionStorage.setItem(key, JSON.stringify({path, until: Date.now() + 1800000})); } catch { /* optional */ }
}

export function ResumeAfterActivation() {
  const [path, setPath] = useState('');
  useEffect(() => {
    try {
      const data = JSON.parse(sessionStorage.getItem(key) || 'null');
      const target = localTask(data?.path);
      if (target?.startsWith('/workspace/') && data.until > Date.now()) setPath(target);
      else sessionStorage.removeItem(key);
    } catch { /* optional */ }
  }, []);
  return path ? <Link className="btn btn-primary" href={path} onClick={() => {
    try { sessionStorage.removeItem(key); } catch { /* optional */ }
  }}>Return to your tool</Link> : null;
}
