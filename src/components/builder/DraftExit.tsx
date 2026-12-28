import { useEffect, useRef, useState } from 'react';
import { Action, Modal } from './StudioControls';

type Props = {
  answers: boolean;
  changes: boolean;
  versions: boolean;
  saveLocal?: () => void;
  updating?: boolean;
};

export function DraftExit({ answers, changes, versions, saveLocal, updating }: Props) {
  const [destination, setDestination] = useState('');
  const [error, setError] = useState('');
  const approved = useRef(false);
  const pending = answers || changes || versions;

  useEffect(() => {
    if (!pending) return;
    const reset = () => {
      approved.current = false;
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (approved.current) return reset();
      event.preventDefault();
      event.returnValue = true;
    };
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        (link.target && link.target !== '_self') ||
        link.hasAttribute('download') ||
        link.origin !== location.origin ||
        (link.pathname === location.pathname && link.search === location.search && link.href.includes('#'))
      ) return;
      // Let the header close its drawer. Next Link respects the cancelled default action.
      event.preventDefault();
      setError('');
      setDestination(link.href);
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener('pageshow', reset);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener('pageshow', reset);
      document.removeEventListener('click', navigate, true);
      reset();
    };
  }, [pending]);

  if (!destination) return null;
  const close = () => setDestination('');
  const canSave = changes && !answers && !versions && saveLocal;
  const leave = () => {
    // Only the explicitly approved navigation may skip the native warning.
    approved.current = true;
    close();
    window.location.assign(destination);
    window.setTimeout(() => { approved.current = false; }, 1000);
  };
  return (
    <div className="resumeStudio">
      <Modal title={canSave ? 'Save before leaving?' : 'Leave the resume builder?'} close={close}>
        <p>
          {canSave
            ? 'Anyone using this browser profile can open a local copy.'
            : versions
              ? 'Unsaved versions will be lost. Download a backup from Resume versions to keep them.'
              : answers
                ? 'Your unfinished answers will be lost.'
                : 'Your unsaved changes will be lost.'}
        </p>
        {error && <p role="alert" className="error">{error}</p>}
        {canSave && (
          <Action
            c="wide primary"
            onClick={() => {
              try {
                saveLocal();
              } catch {
                setError('Could not save on this device. Your draft is still open.');
                return;
              }
              leave();
            }}
          >
            {updating ? 'Update local copy and leave' : 'Save on this device and leave'}
          </Action>
        )}
        <Action c={canSave ? 'wide outline' : 'wide primary'} onClick={close}>
          Keep editing
        </Action>
        <Action c="text" onClick={leave}>Leave without saving</Action>
      </Modal>
    </div>
  );
}
