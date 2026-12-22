import { useEffect, useState } from "react";

export interface ActiveComputeJob {
  id: string;
  label: string;
  routeHash: string;
  startedAt: number;
}

const COMPUTE_EVENT = "mollab:compute-jobs";
const activeJobs = new Map<string, ActiveComputeJob>();

function emitJobs() {
  try {
    window.dispatchEvent(new CustomEvent(COMPUTE_EVENT));
  } catch {
    // ignore
  }
}

export function startComputeJob(id: string, label: string, routeHash: string): void {
  const existing = activeJobs.get(id);
  activeJobs.set(id, {
    id,
    label,
    routeHash,
    startedAt: existing?.startedAt ?? Date.now(),
  });
  emitJobs();
}

export function endComputeJob(id: string): void {
  if (activeJobs.delete(id)) {
    emitJobs();
  }
}

export function getActiveComputeJobs(): ActiveComputeJob[] {
  return Array.from(activeJobs.values());
}

export function useTrackComputeJob(
  active: boolean,
  id: string,
  label: string,
  routeHash: string
): void {
  useEffect(() => {
    if (active) {
      startComputeJob(id, label, routeHash);
    } else {
      endComputeJob(id);
    }
    return () => {
      endComputeJob(id);
    };
  }, [active, id, label, routeHash]);
}

export function useActiveComputeJobs(): { jobs: ActiveComputeJob[]; nowMs: number } {
  const [jobs, setJobs] = useState<ActiveComputeJob[]>(() => getActiveComputeJobs());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const sync = () => {
      const next = getActiveComputeJobs();
      setJobs(next);
      if (next.length > 0) setNowMs(Date.now());
    };
    window.addEventListener(COMPUTE_EVENT, sync);
    return () => window.removeEventListener(COMPUTE_EVENT, sync);
  }, []);

  useEffect(() => {
    if (jobs.length === 0) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [jobs.length]);

  return { jobs, nowMs };
}
