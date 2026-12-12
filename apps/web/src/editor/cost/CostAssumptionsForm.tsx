import {
  MAX_LOAD_SEGMENTS,
  averageLoadFraction,
  type CostAssumptions,
  type LoadSegment,
} from "@scalelab/domain";
import { useRef, useState } from "react";
import { useI18n } from "../../i18n";
import { NumberField } from "../forms/NumberField";

interface CostAssumptionsFormProps {
  readonly assumptions: CostAssumptions;
  /** Called with assumptions that are valid as a whole. */
  readonly onChange: (assumptions: CostAssumptions) => void;
  /** Goes back to the defaults. */
  readonly onReset: () => void;
  /** Whether the assumptions differ from the defaults, to offer going back. */
  readonly isCustomized: boolean;
}

const BYTES_PER_KIB = 1024;
const TOTAL_TOLERANCE_PERCENT = 1e-6;

/** A stretch of the load profile as it is typed: in percent, with an identity of its own. */
interface SegmentRow {
  readonly id: string;
  readonly sharePercent: number;
  readonly loadPercent: number;
}

const rowsTotal = (rows: readonly SegmentRow[]) =>
  rows.reduce((sum, row) => sum + row.sharePercent, 0);

/** The rows of a profile that comes from the project: told apart by their place, which is theirs. */
const rowsOf = (profile: readonly LoadSegment[]): readonly SegmentRow[] =>
  profile.map((segment, index) => ({
    id: `kept-${String(index)}`,
    sharePercent: Math.round(segment.shareOfPeriod * 100 * 1e6) / 1e6,
    loadPercent: Math.round(segment.loadFraction * 100 * 1e6) / 1e6,
  }));

const toProfile = (rows: readonly SegmentRow[]): readonly LoadSegment[] =>
  rows.map((row) => ({
    shareOfPeriod: row.sharePercent / 100,
    loadFraction: row.loadPercent / 100,
  }));

/** The assumptions of the cost estimate, each one a field that is kept with the project. */
export function CostAssumptionsForm({
  assumptions,
  onChange,
  onReset,
  isCustomized,
}: CostAssumptionsFormProps) {
  const { t, formatNumber } = useI18n();
  const nextId = useRef(0);
  const [rows, setRows] = useState<readonly SegmentRow[]>(() => rowsOf(assumptions.loadProfile));
  // What the rows were last made from: when the project changes it from elsewhere (an undo, an
  // import), the rows follow; while they are typed they keep what is typed.
  const [seen, setSeen] = useState(assumptions.loadProfile);
  if (seen !== assumptions.loadProfile) {
    setSeen(assumptions.loadProfile);
    setRows(rowsOf(assumptions.loadProfile));
  }

  const total = rowsTotal(rows);
  const isComplete = Math.abs(total - 100) <= TOTAL_TOLERANCE_PERCENT;

  const changeRows = (next: readonly SegmentRow[]) => {
    setRows(next);
    if (Math.abs(rowsTotal(next) - 100) <= TOTAL_TOLERANCE_PERCENT) {
      const loadProfile = toProfile(next);
      setSeen(loadProfile);
      onChange({ ...assumptions, loadProfile });
    }
  };
  const changeRow = (id: string, change: Partial<SegmentRow>) => {
    changeRows(rows.map((row) => (row.id === id ? { ...row, ...change } : row)));
  };

  const average = averageLoadFraction({ loadProfile: toProfile(rows) });

  return (
    <fieldset className="flex flex-col gap-3 rounded border border-border p-3">
      <legend className="px-1 font-medium">{t("cost.settings.title")}</legend>
      <p className="text-sm text-content-muted">{t("cost.settings.note")}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <NumberField
          label={t("cost.settings.hours")}
          unit="h"
          value={assumptions.hours}
          minimum={0}
          isMinimumExclusive
          onCommit={(hours) => {
            onChange({ ...assumptions, hours });
          }}
        />
        <NumberField
          label={t("cost.settings.response")}
          unit="KiB"
          value={assumptions.bytesPerResponse / BYTES_PER_KIB}
          minimum={0}
          isMinimumExclusive
          onCommit={(kib) => {
            onChange({ ...assumptions, bytesPerResponse: kib * BYTES_PER_KIB });
          }}
        />
        <NumberField
          label={t("cost.settings.memory")}
          unit="GiB"
          value={assumptions.memoryGibPerCore}
          minimum={0}
          onCommit={(memoryGibPerCore) => {
            onChange({ ...assumptions, memoryGibPerCore });
          }}
        />
        <NumberField
          label={t("cost.settings.cacheCores")}
          value={assumptions.cacheCores}
          minimum={0}
          isMinimumExclusive
          onCommit={(cacheCores) => {
            onChange({ ...assumptions, cacheCores });
          }}
        />
        <NumberField
          label={t("cost.settings.iops")}
          unit="IOPS"
          value={assumptions.includedIops}
          minimum={0}
          onCommit={(includedIops) => {
            onChange({ ...assumptions, includedIops });
          }}
        />
      </div>

      <fieldset className="flex flex-col gap-2 rounded border border-border p-2">
        <legend className="px-1 text-sm font-medium">{t("cost.settings.profile")}</legend>
        <p className="text-sm text-content-muted">{t("cost.settings.profileNote")}</p>
        <ol className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <li key={row.id} className="flex flex-wrap items-end gap-3">
              <NumberField
                label={t("cost.settings.segmentShare", { n: index + 1 })}
                unit="%"
                value={row.sharePercent}
                minimum={0}
                isMinimumExclusive
                onCommit={(sharePercent) => {
                  changeRow(row.id, { sharePercent });
                }}
              />
              <NumberField
                label={t("cost.settings.segmentLoad", { n: index + 1 })}
                unit="%"
                value={row.loadPercent}
                minimum={0}
                onCommit={(loadPercent) => {
                  changeRow(row.id, { loadPercent: Math.min(100, loadPercent) });
                }}
              />
              <button
                type="button"
                className="rounded border border-border px-2 py-1 disabled:opacity-50"
                disabled={rows.length === 1}
                onClick={() => {
                  changeRows(rows.filter((entry) => entry.id !== row.id));
                }}
              >
                {t("cost.settings.removeSegment", { n: index + 1 })}
              </button>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="rounded border border-border px-2 py-1 disabled:opacity-50"
            disabled={rows.length >= MAX_LOAD_SEGMENTS}
            onClick={() => {
              nextId.current += 1;
              setRows([
                ...rows,
                {
                  id: `added-${String(nextId.current)}`,
                  sharePercent: Math.max(0, 100 - total),
                  loadPercent: 100,
                },
              ]);
            }}
          >
            {t("cost.settings.addSegment")}
          </button>
          <span className="text-sm text-content-muted">
            {t("cost.settings.average", {
              average: formatNumber(average, { style: "percent", maximumFractionDigits: 1 }),
            })}
          </span>
        </div>
        {isComplete ? null : (
          <p role="alert" className="text-sm text-danger">
            {t("cost.settings.profileTotal", {
              total: formatNumber(total, { maximumFractionDigits: 4 }),
            })}
          </p>
        )}
      </fieldset>

      <div>
        <button
          type="button"
          className="rounded border border-border px-2 py-1 disabled:opacity-50"
          disabled={!isCustomized}
          onClick={onReset}
        >
          {t("cost.settings.reset")}
        </button>
      </div>
    </fieldset>
  );
}
