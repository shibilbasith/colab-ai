/* ------------------------------------------------------------------ *
 * The chart's own panel.
 *
 * A chart block carries data, not just style, so the left style island —
 * which speaks stroke, fill and sloppiness — is the wrong place for it.
 * This one opens on the right whenever a single chart is selected and the
 * comments/activity/share rail is closed, and it edits the block directly:
 * the form is the chart's state, there is no draft to apply.
 *
 * History is opened once per field, on the first keystroke into it, so one
 * undo returns the value you started typing over rather than replaying
 * every character.
 * ------------------------------------------------------------------ */

import { useRef, useState } from "react";
import { SERIES_LIGHT, themed } from "../lib/theme";
import { placeTableFromChart } from "../state/insert";
import { useStore } from "../state/store";
import type { CanvasElement, ChartElement, ChartKind, Series } from "../types";
import { IconChevronDown, IconTable, IconTrash } from "./Icons";
import { SourceSection } from "./Sources";

const KINDS: { value: ChartKind; label: string; hint: string }[] = [
  { value: "bar", label: "Bar", hint: "One bar per point, grouped by series" },
  {
    value: "hbar",
    label: "Bars →",
    hint: "Bars on their side — room for long names",
  },
  {
    value: "stacked",
    label: "Stacked",
    hint: "Series stacked into one bar per point",
  },
  { value: "line", label: "Line", hint: "A line through the points" },
  {
    value: "area",
    label: "Area",
    hint: "A line with the ground under it shaded",
  },
  {
    value: "scatter",
    label: "Scatter",
    hint: "The readings alone, with nothing drawn between them",
  },
  {
    value: "donut",
    label: "Donut",
    hint: "First series only, as a share of the whole",
  },
  {
    value: "pie",
    label: "Pie",
    hint: "The same shares, with no hole in the middle",
  },
  {
    value: "radar",
    label: "Radar",
    hint: "An axis per point — reads shape, not size",
  },
  {
    value: "funnel",
    label: "Funnel",
    hint: "Stages narrowing down, first series only",
  },
  {
    value: "gauge",
    label: "Gauge",
    hint: "First value only, read as a percentage",
  },
];

/** Kinds drawn against x and y. A donut, radar or funnel has no axes to name. */
const AXIAL = new Set<ChartKind>([
  "bar",
  "hbar",
  "stacked",
  "line",
  "area",
  "scatter",
]);

/** Kinds that plot one series and ignore the rest. */
const SINGLE = new Set<ChartKind>(["donut", "pie", "gauge", "funnel"]);

export function ChartPanel() {
  const selection = useStore((s) => s.selection);
  const elements = useStore((s) => s.elements);
  const canEdit = useStore((s) => s.canEdit());
  const rightPanel = useStore((s) => s.rightPanel);
  const showStylePanel = useStore((s) => s.showStylePanel);
  const theme = useStore((s) => s.resolvedTheme);
  // Held out here, not in the panel, so it survives picking another chart.
  const [collapsed, setCollapsed] = useState(false);

  const picked =
    selection.length === 1
      ? elements.find((e) => e.id === selection[0])
      : undefined;
  const el =
    picked && picked.family === "block" && picked.kind === "chart"
      ? picked
      : null;

  // The rail owns the right edge when it is open, and the panel toggle in the
  // style island hides this the same way it hides that one.
  if (!el || !canEdit || rightPanel !== "none" || !showStylePanel) return null;

  return (
    <Panel
      el={el}
      theme={theme}
      collapsed={collapsed}
      onToggle={() => setCollapsed((c) => !c)}
    />
  );
}

function Panel({
  el,
  theme,
  collapsed,
  onToggle,
}: {
  el: ChartElement;
  theme: "light" | "dark";
  collapsed: boolean;
  onToggle: () => void;
}) {
  const openField = useRef<string | null>(null);

  /**
   * Mutations read the block back out of the store rather than off the render
   * that drew the form. Two edits landing in one frame — a click and the
   * keystroke that follows it — would otherwise both build their patch from
   * the same stale copy, and the second would undo the first.
   */
  const live = () => {
    const found = useStore.getState().elements.find((e) => e.id === el.id);
    return found && found.family === "block" && found.kind === "chart"
      ? found
      : el;
  };

  /** Typing: history opens once per field, then stays shut until you leave it. */
  const type = (
    field: string,
    label: string,
    patch: (c: ChartElement) => Partial<ChartElement>,
  ) => {
    const s = useStore.getState();
    if (openField.current !== field) {
      openField.current = field;
      s.pushHistory(label);
    }
    s.updateElement(el.id, patch(live()) as Partial<CanvasElement>);
  };

  /** A discrete change — a button, a swatch, a picked kind. Always undoable. */
  const act = (
    label: string,
    patch: (c: ChartElement) => Partial<ChartElement>,
  ) => {
    openField.current = null;
    const s = useStore.getState();
    s.pushHistory(label);
    s.updateElement(el.id, patch(live()) as Partial<CanvasElement>);
  };

  const seal = () => {
    openField.current = null;
  };

  const axial = AXIAL.has(el.chart);
  const drawn = el.sketch !== false;

  /* ------------------------------ data edits ----------------------------- */

  const setLabel = (i: number, value: string) =>
    type(`label-${i}`, "Rename point", (c) => {
      const labels = c.labels.slice();
      labels[i] = value;
      return { labels };
    });

  const setValue = (si: number, i: number, raw: string) =>
    type(`value-${si}-${i}`, "Edit value", (c) => ({
      series: c.series.map((s, k) => {
        if (k !== si) return s;
        const data = padded(s.data, c.labels.length);
        // A cleared field reads as nothing plotted, not as NaN.
        data[i] =
          raw.trim() === "" || Number.isNaN(Number(raw)) ? 0 : Number(raw);
        return { ...s, data };
      }),
    }));

  const setSeriesName = (si: number, name: string) =>
    type(`series-${si}`, "Rename series", (c) => ({
      series: c.series.map((s, k) => (k === si ? { ...s, name } : s)),
    }));

  const setSeriesColor = (si: number, color?: string) =>
    act("Recolour series", (c) => ({
      series: c.series.map((s, k) => (k === si ? { ...s, color } : s)),
    }));

  const addPoint = () =>
    act("Add point", (c) => ({
      labels: [...c.labels, `Point ${c.labels.length + 1}`],
      series: c.series.map((s) => ({
        ...s,
        data: [...padded(s.data, c.labels.length), 0],
      })),
    }));

  const removePoint = (i: number) =>
    act("Remove point", (c) => ({
      labels: c.labels.filter((_, k) => k !== i),
      series: c.series.map((s) => ({
        ...s,
        data: padded(s.data, c.labels.length).filter((_, k) => k !== i),
      })),
    }));

  const addSeries = () =>
    act("Add series", (c) => {
      const next: Series = {
        name: `Series ${c.series.length + 1}`,
        data: c.labels.map(() => 0),
      };
      return { series: [...c.series, next] };
    });

  const removeSeries = (si: number) =>
    act("Remove series", (c) =>
      c.series.length < 2
        ? {}
        : { series: c.series.filter((_, k) => k !== si) },
    );

  return (
    <aside
      data-interactive
      className={`island island-solid thin-scroll rise pointer-events-auto absolute top-[74px] right-3 z-20 flex w-[326px] flex-col overflow-hidden ${collapsed ? "" : "bottom-[92px]"}`}
    >
      <header
        className={`flex items-center justify-between px-3.5 py-2.5 ${collapsed ? "" : "border-b border-[var(--color-line)]"}`}
      >
        <h2 className="text-[13px] font-semibold text-[var(--color-ink-900)]">
          Chart
        </h2>
        <button
          className="grid h-6 w-6 place-items-center rounded-md text-[var(--color-ink-400)] transition hover:bg-[var(--color-shell)] hover:text-[var(--color-ink-900)]"
          onClick={onToggle}
          title={collapsed ? "Expand" : "Hide"}
          aria-expanded={!collapsed}
        >
          <IconChevronDown
            size={15}
            className={`transition-transform ${collapsed ? "" : "rotate-180"}`}
          />
        </button>
      </header>

      {!collapsed && (
        <div className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
          <Section label="Type">
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--color-shell)] p-1">
              {KINDS.map((k) => (
                <button
                  key={k.value}
                  title={k.hint}
                  className="seg text-[11px] font-medium"
                  data-active={el.chart === k.value}
                  onClick={() =>
                    act("Change chart type", () => ({ chart: k.value }))
                  }
                >
                  {k.label}
                </button>
              ))}
            </div>
          </Section>

          <Section label="Titles">
            <input
              className="field"
              value={el.title}
              placeholder="Chart title"
              onChange={(e) =>
                type("title", "Rename chart", () => ({ title: e.target.value }))
              }
              onBlur={seal}
              {...typingProps}
            />
            <input
              className="field mt-1.5"
              value={el.subtitle ?? ""}
              placeholder="Subtitle — optional"
              onChange={(e) =>
                type("subtitle", "Edit subtitle", () => ({
                  subtitle: e.target.value,
                }))
              }
              onBlur={seal}
              {...typingProps}
            />
          </Section>

          {axial && (
            <Section label="Axis names">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  className="field"
                  value={el.xTitle ?? ""}
                  placeholder="X — e.g. Month"
                  onChange={(e) =>
                    type("xTitle", "Name x axis", () => ({
                      xTitle: e.target.value,
                    }))
                  }
                  onBlur={seal}
                  {...typingProps}
                />
                <input
                  className="field"
                  value={el.yTitle ?? ""}
                  placeholder="Y — e.g. Revenue"
                  onChange={(e) =>
                    type("yTitle", "Name y axis", () => ({
                      yTitle: e.target.value,
                    }))
                  }
                  onBlur={seal}
                  {...typingProps}
                />
              </div>
            </Section>
          )}

          {(el.chart === "donut" || el.chart === "gauge") && (
            <Section label="Centre">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  className="field"
                  value={el.centerLabel ?? ""}
                  placeholder="Caption"
                  onChange={(e) =>
                    type("centerLabel", "Edit centre caption", () => ({
                      centerLabel: e.target.value,
                    }))
                  }
                  onBlur={seal}
                  {...typingProps}
                />
                <input
                  className="field"
                  value={el.centerValue ?? ""}
                  placeholder="Value"
                  onChange={(e) =>
                    type("centerValue", "Edit centre value", () => ({
                      centerValue: e.target.value,
                    }))
                  }
                  onBlur={seal}
                  {...typingProps}
                />
              </div>
            </Section>
          )}

          {!SINGLE.has(el.chart) && (
            <Section
              label="Series"
              action={
                <button className="ghost-btn" onClick={addSeries}>
                  + Series
                </button>
              }
            >
              <div className="space-y-1">
                {el.series.map((s, si) => (
                  <div key={si} className="flex items-center gap-1.5">
                    <ColorDot
                      color={s.color}
                      fallback={SERIES_LIGHT[si % SERIES_LIGHT.length]}
                      theme={theme}
                      onPick={(c) => setSeriesColor(si, c)}
                    />
                    <input
                      className="field min-w-0 flex-1"
                      value={s.name}
                      placeholder={`Series ${si + 1}`}
                      onChange={(e) => setSeriesName(si, e.target.value)}
                      onBlur={seal}
                      {...typingProps}
                    />
                    <button
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[var(--color-ink-400)] transition enabled:hover:bg-rose-50 enabled:hover:text-rose-500 disabled:opacity-30"
                      title="Remove series"
                      disabled={el.series.length < 2}
                      onClick={() => removeSeries(si)}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            label={
              el.chart === "gauge"
                ? "Data — first value only"
                : SINGLE.has(el.chart)
                  ? "Data — first series only"
                  : "Data"
            }
          >
            <div className="thin-scroll -mx-0.5 overflow-x-auto px-0.5 pb-1">
              <table
                className="w-full border-collapse"
                style={{ minWidth: 112 + el.series.length * 70 }}
              >
                <thead>
                  <tr>
                    <th className="pb-1 text-left text-[10px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
                      {el.chart === "donut" || el.chart === "pie"
                        ? "Slice"
                        : el.chart === "funnel"
                          ? "Stage"
                          : el.xTitle || "X"}
                    </th>
                    {el.series.map((s, si) => (
                      <th key={si} className="px-1 pb-1" title={s.name}>
                        <span className="flex items-center justify-end gap-1">
                          <span
                            className="h-2 w-2 shrink-0 rounded-[3px]"
                            style={{
                              background: themed(
                                s.color ??
                                  SERIES_LIGHT[si % SERIES_LIGHT.length],
                                theme,
                              ),
                            }}
                          />
                          <span className="truncate text-[10px] font-semibold text-[var(--color-ink-400)]">
                            {s.name}
                          </span>
                        </span>
                      </th>
                    ))}
                    <th className="w-5" />
                  </tr>
                </thead>
                <tbody>
                  {el.labels.map((label, i) => (
                    <tr key={i}>
                      <td className="py-[2px] pr-1">
                        <input
                          className="field field-sm"
                          value={label}
                          placeholder={`Point ${i + 1}`}
                          onChange={(e) => setLabel(i, e.target.value)}
                          onBlur={seal}
                          {...typingProps}
                        />
                      </td>
                      {el.series.map((s, si) => (
                        <td key={si} className="px-1 py-[2px]">
                          <input
                            className="field field-sm tnum text-right"
                            type="number"
                            value={String(s.data[i] ?? 0)}
                            onChange={(e) => setValue(si, i, e.target.value)}
                            onBlur={seal}
                            {...typingProps}
                          />
                        </td>
                      ))}
                      <td className="py-[2px]">
                        <button
                          className="grid h-6 w-5 place-items-center rounded text-[var(--color-ink-400)] transition enabled:hover:bg-rose-50 enabled:hover:text-rose-500 disabled:opacity-30"
                          title="Remove point"
                          disabled={el.labels.length < 2}
                          onClick={() => removePoint(i)}
                        >
                          <IconTrash size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="ghost-btn mt-1.5 w-full" onClick={addPoint}>
              + Add{" "}
              {el.chart === "donut" || el.chart === "pie"
                ? "slice"
                : el.chart === "funnel"
                  ? "stage"
                  : "point"}
            </button>
          </Section>

          <Section label="Live data">
            <SourceSection el={el} />
          </Section>

          <Section label="Data as a table">
            <button
              className="panel-btn w-full"
              title="The readings behind this chart, as a table beside it"
              onClick={() => {
                const table = placeTableFromChart(live());
                if (table) useStore.getState().setSelection([table.id]);
              }}
            >
              <IconTable size={14} />
              Table this chart
            </button>
          </Section>

          <Section label="Hand">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--color-shell)] p-1">
              <button
                className="seg text-[11px] font-medium"
                data-active={drawn}
                title="Drawn with the same pen as the rectangle and ellipse tools"
                onClick={() =>
                  act("Draw chart by hand", () => ({ sketch: true }))
                }
              >
                Doodle
              </button>
              <button
                className="seg text-[11px] font-medium"
                data-active={!drawn}
                title="Ruled marks and set type"
                onClick={() => act("Rule chart", () => ({ sketch: false }))}
              >
                Clean
              </button>
            </div>
            {drawn && (
              <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-[var(--color-shell)] p-1">
                {[
                  { value: 0.5, label: "Tidy" },
                  { value: 1, label: "Hand" },
                  { value: 1.8, label: "Loose" },
                ].map((o) => (
                  <button
                    key={o.label}
                    className="seg text-[11px] font-medium"
                    data-active={(el.roughness ?? 1) === o.value}
                    onClick={() =>
                      act("Change sloppiness", () => ({ roughness: o.value }))
                    }
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </Section>
        </div>
      )}
    </aside>
  );
}

/* -------------------------------- helpers ------------------------------- */

/** Keep the board's shortcut layer and pointer machine off the form. */
const typingProps = {
  "data-typing": true,
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
};

/** A series shorter than the label list is padded, never left ragged. */
function padded(data: number[], length: number): number[] {
  const out = data.slice(0, length);
  while (out.length < length) out.push(0);
  return out;
}

function Section({
  label,
  action,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold tracking-wide text-[var(--color-ink-400)] uppercase">
          {label}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * The series colour. Clicking cycles the ramp; the last step hands the slot
 * back to the theme, which is what an unset colour means.
 */
function ColorDot({
  color,
  fallback,
  theme,
  onPick,
}: {
  color?: string;
  fallback: string;
  theme: "light" | "dark";
  onPick: (color?: string) => void;
}) {
  const next = () => {
    if (!color) return onPick(SERIES_LIGHT[0]);
    const i = SERIES_LIGHT.indexOf(color);
    if (i < 0 || i === SERIES_LIGHT.length - 1) return onPick(undefined);
    onPick(SERIES_LIGHT[i + 1]);
  };
  return (
    <button
      className="h-[14px] w-[14px] shrink-0 rounded-[4px] border border-black/10 transition hover:scale-110"
      style={{ background: themed(color ?? fallback, theme) }}
      title={
        color
          ? "Series colour — click for the next"
          : "Automatic colour — click to pick one"
      }
      onClick={next}
    />
  );
}
