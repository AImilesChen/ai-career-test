import type { RequestData, ResultData } from '@/lib/builder-model';

// A worker belongs to one mounted editor. Nothing persists after unmount.
export class Engine {
  private worker?: Worker;
  private id = 0;
  private tasks = new Map<
    number,
    { resolve: (v: ResultData) => void; reject: (error: Error) => void; timer: number }
  >();
  run(payload: RequestData) {
    return new Promise<ResultData>((resolve, reject) => {
      if (!this.worker) {
        this.worker = new Worker('/resume-engine.js?v=15');
        this.worker.onmessage = ({ data }) => {
          const task = this.tasks.get(data.id);
          if (!task) return;
          clearTimeout(task.timer);
          this.tasks.delete(data.id);
          if (data.error) task.reject(Error('Unsupported document'));
          else task.resolve(data.value);
        };
        this.worker.onerror = () => this.stop();
      }
      const id = ++this.id;
      this.tasks.set(id, { resolve, reject, timer: window.setTimeout(() => this.stop(), 30000) });
      this.worker.postMessage({ id, payload });
    });
  }
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
    for (const task of this.tasks.values()) {
      clearTimeout(task.timer);
      task.reject(Error('Stopped'));
    }
    this.tasks.clear();
  }
}

// Transfers a dropped file during client-side navigation, never in a URL or storage.
let transfer: File | undefined;
export function passFile(file: File) {
  transfer = file;
  setTimeout(() => {
    if (transfer === file) transfer = undefined;
  }, 30000);
}
export function takeFile() {
  const file = transfer;
  transfer = undefined;
  return file;
}

import type { ReviewNote } from '@/lib/resume-api';
export type ScanLink = { id: string; canRecheck: boolean; note?: ReviewNote; score?: number; job?: boolean };
let pendingScan: ScanLink | undefined;
export function passScan(id: string, canRecheck: boolean, note?: ReviewNote, score?: number, job?: boolean) {
  const ref = { id, canRecheck, note, score, job };
  pendingScan = ref;
  setTimeout(() => {
    if (pendingScan === ref) pendingScan = undefined;
  }, 30000);
}
export function takeScan() {
  const scan = pendingScan;
  pendingScan = undefined;
  return scan;
}
