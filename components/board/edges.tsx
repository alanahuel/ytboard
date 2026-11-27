"use client";

import { BaseEdge, EdgeLabelRenderer, getBezierPath, useReactFlow, type EdgeProps } from "@xyflow/react";
import { ArrowRightIcon, MinusIcon, SplineIcon, Trash2Icon, TypeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Conector con etiqueta editable (doble clic), flecha opcional y trazo continuo o
 * discontinuo. Seleccionado muestra su propia barra, como en Miro.
 */
export function LabeledEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
  label,
}: EdgeProps) {
  const { updateEdgeData, setEdges } = useReactFlow();
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const dashed = !!data?.dashed;
  const arrow = data?.arrow !== false;
  const editing = !!data?.editing;
  const text = String(data?.label ?? label ?? "");

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={arrow ? markerEnd : undefined}
        interactionWidth={24}
        style={{
          stroke: selected ? "var(--red)" : "var(--ink-soft)",
          strokeWidth: 2,
          strokeDasharray: dashed ? "7 6" : undefined,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-auto absolute flex flex-col items-center gap-1.5"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          {editing ? (
            <input
              autoFocus
              className="w-40 rounded-md border-2 border-ink bg-card px-2 py-0.5 text-center text-xs font-semibold outline-none"
              defaultValue={text}
              onBlur={(e) => updateEdgeData(id, { label: e.target.value, editing: false })}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") (e.target as HTMLInputElement).blur();
              }}
            />
          ) : text ? (
            <span
              className="rounded-md border border-line bg-card px-2 py-0.5 text-xs font-semibold text-ink-soft"
              onDoubleClick={() => updateEdgeData(id, { editing: true })}
            >
              {text}
            </span>
          ) : null}
          {selected && !editing ? (
            <div className="flex items-center gap-0.5 rounded-[10px] border-2 border-ink bg-card p-0.5 shadow-hard-sm">
              <Button variant="ghost" size="icon-xs" aria-label="Editar texto" onClick={() => updateEdgeData(id, { editing: true })}>
                <TypeIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={dashed ? "Trazo continuo" : "Trazo discontinuo"}
                onClick={() => updateEdgeData(id, { dashed: !dashed })}
              >
                {dashed ? <MinusIcon /> : <SplineIcon />}
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={arrow ? "Quitar flecha" : "Poner flecha"}
                className={arrow ? "bg-paper-2" : undefined}
                onClick={() => updateEdgeData(id, { arrow: !arrow })}
              >
                <ArrowRightIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Borrar conexión"
                onClick={() => setEdges((es) => es.filter((e) => e.id !== id))}
              >
                <Trash2Icon className="text-acento" />
              </Button>
            </div>
          ) : null}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const edgeTypes = { labeled: LabeledEdge };
