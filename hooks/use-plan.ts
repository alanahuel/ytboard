"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { computeStats, estimator, planVideo, type Planning, type PlanVideo } from "@/lib/planning";
import type { Workflow } from "@/lib/workflow";

type PlanData = { planning: Planning; workflow: Workflow; videos: PlanVideo[] };

/** Datos de planificación del servidor + los cálculos (planes, métricas) en el cliente. */
export function usePlan() {
  const [data, setData] = useState<PlanData | null>(null);
  const reload = useCallback(async () => {
    const res = await fetch("/api/planning", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, []);
  useEffect(() => {
    const t = setTimeout(reload, 0);
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [reload]);
  const derived = useMemo(() => {
    if (!data) return null;
    const est = estimator(data.workflow, data.videos);
    return {
      ...data,
      est,
      plans: data.videos.map((v) => planVideo(v, data.workflow, est)),
      stats: computeStats(data.videos, data.workflow, data.planning),
    };
  }, [data]);
  return { plan: derived, reload, setData };
}
