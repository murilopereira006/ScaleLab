import type { PricingCatalog } from "@scalelab/cost-estimator";
import { averageLoadFraction, type CostAssumptions } from "@scalelab/domain";
import { useI18n } from "../../i18n";
import type { MessageKey } from "../../i18n/message-types";
import { CostAssumptionsForm } from "./CostAssumptionsForm";
import type { CostEstimate } from "./estimate-cost";

interface CostPanelProps {
  /** Null while the project is not complete enough to be priced. */
  readonly estimate: CostEstimate | null;
  readonly catalogs: readonly PricingCatalog[];
  readonly catalog: PricingCatalog;
  readonly regions: readonly string[];
  readonly region: string;
  readonly onCatalog: (catalogId: string) => void;
  readonly onRegion: (region: string) => void;
  readonly assumptions: CostAssumptions;
  readonly onAssumptions: (assumptions: CostAssumptions) => void;
  readonly onResetAssumptions: () => void;
  readonly isCustomized: boolean;
  /** Requests per second the load assumption uses. */
  readonly ratePerSecond: number;
  readonly nameOfComponent: (componentId: string) => string;
}

const FIELD = "rounded border border-border bg-surface-raised px-2 py-1";

export function CostPanel({
  estimate,
  catalogs,
  catalog,
  regions,
  region,
  onCatalog,
  onRegion,
  assumptions,
  onAssumptions,
  onResetAssumptions,
  isCustomized,
  ratePerSecond,
  nameOfComponent,
}: CostPanelProps) {
  const { t, formatNumber } = useI18n();
  const money = (amount: number) =>
    formatNumber(amount, { style: "currency", currency: catalog.currency });
  const itemName = (item: string) => t(`cost.item.${item}` as MessageKey);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-content-muted">{t("cost.note")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          {t("cost.catalog")}
          <select
            className={FIELD}
            value={catalog.id}
            onChange={(event) => {
              onCatalog(event.target.value);
            }}
          >
            {catalogs.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t("cost.region")}
          <select
            className={FIELD}
            value={region}
            onChange={(event) => {
              onRegion(event.target.value);
            }}
          >
            {regions.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm text-content-muted">
        {t("cost.catalogSource", {
          name: catalog.name,
          version: catalog.version,
          date: catalog.effectiveDate,
        })}
      </p>

      {estimate === null ? (
        <p className="text-content-muted">{t("cost.incomplete")}</p>
      ) : (
        <>
          <p role="status" className="text-lg font-semibold">
            {t("cost.total", {
              hours: formatNumber(assumptions.hours),
              amount: money(estimate.total),
            })}
          </p>

          {estimate.byComponent.length === 0 ? (
            <p className="text-content-muted">{t("cost.empty")}</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section aria-labelledby="cost-by-component">
                <h3 id="cost-by-component" className="font-semibold">
                  {t("cost.byComponent")}
                </h3>
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col">{t("cost.col.component")}</th>
                      <th scope="col">{t("cost.col.amount", { currency: catalog.currency })}</th>
                      <th scope="col">{t("cost.col.share")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.byComponent.map((entry) => (
                      <tr key={entry.componentId} className="border-t border-border">
                        <th scope="row" className="font-normal">
                          {nameOfComponent(entry.componentId)}
                        </th>
                        <td>{money(entry.amount)}</td>
                        <td>
                          <span
                            aria-hidden="true"
                            className="mr-2 inline-block h-2 rounded bg-current align-middle"
                            style={{ width: `${String((entry.amount / estimate.total) * 80)}px` }}
                          />
                          {formatNumber(entry.amount / estimate.total, {
                            style: "percent",
                            maximumFractionDigits: 0,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section aria-labelledby="cost-by-item">
                <h3 id="cost-by-item" className="font-semibold">
                  {t("cost.byItem")}
                </h3>
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col">{t("cost.col.resource")}</th>
                      <th scope="col">{t("cost.col.amount", { currency: catalog.currency })}</th>
                      <th scope="col">{t("cost.col.share")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.byItem.map((entry) => (
                      <tr key={entry.item} className="border-t border-border">
                        <th scope="row" className="font-normal">
                          {itemName(entry.item)}
                        </th>
                        <td>{money(entry.amount)}</td>
                        <td>
                          {formatNumber(entry.amount / estimate.total, {
                            style: "percent",
                            maximumFractionDigits: 0,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </div>
          )}

          {estimate.result.missing.length === 0 ? null : (
            <section aria-labelledby="cost-missing">
              <h3 id="cost-missing" className="font-semibold">
                {t("cost.missingTitle")}
              </h3>
              <ul className="text-sm">
                {estimate.result.missing.map((entry) => (
                  <li key={`${entry.componentId}-${entry.resource}`}>
                    {t("cost.missing", {
                      component: nameOfComponent(entry.componentId),
                      resource: itemName(entry.resource),
                      region: entry.region,
                    })}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <section aria-labelledby="cost-prices">
        <h3 id="cost-prices" className="font-semibold">
          {t("cost.pricesTitle", { region })}
        </h3>
        <p className="text-sm text-content-muted">{t("cost.sourcesOptional")}</p>
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th scope="col">{t("cost.col.resource")}</th>
              <th scope="col">{t("cost.col.price")}</th>
              <th scope="col">{t("cost.col.source")}</th>
              <th scope="col">{t("cost.col.checkedOn")}</th>
            </tr>
          </thead>
          <tbody>
            {catalog.prices
              .filter((price) => price.region === region)
              .map((price) => (
                <tr key={price.resource} className="border-t border-border">
                  <th scope="row" className="font-normal">
                    {itemName(price.resource)}
                  </th>
                  <td>
                    {formatNumber(price.amount, { maximumFractionDigits: 6 })} {price.currency} /{" "}
                    {price.unit}
                  </td>
                  <td>
                    {price.source.url === undefined ? (
                      price.source.name
                    ) : (
                      <a
                        href={price.source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        {price.source.name}
                      </a>
                    )}
                    {price.source.note === undefined ? null : (
                      <span className="block text-xs text-content-muted">{price.source.note}</span>
                    )}
                  </td>
                  <td>{price.source.checkedOn}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <CostAssumptionsForm
        assumptions={assumptions}
        onChange={onAssumptions}
        onReset={onResetAssumptions}
        isCustomized={isCustomized}
      />

      <section aria-labelledby="cost-assumptions">
        <h3 id="cost-assumptions" className="font-semibold">
          {t("cost.assumptionsTitle")}
        </h3>
        <ul className="list-disc pl-5 text-sm">
          <li>
            {t("cost.assumption.load", {
              rate: formatNumber(ratePerSecond, { maximumFractionDigits: 1 }),
              average: formatNumber(averageLoadFraction(assumptions), {
                style: "percent",
                maximumFractionDigits: 1,
              }),
            })}
          </li>
          <li>
            {t("cost.assumption.response", {
              size: formatNumber(assumptions.bytesPerResponse / 1024, { maximumFractionDigits: 1 }),
            })}
          </li>
          <li>{t("cost.assumption.memory", { gib: assumptions.memoryGibPerCore })}</li>
          <li>{t("cost.assumption.cache", { cores: assumptions.cacheCores })}</li>
        </ul>
      </section>
    </div>
  );
}
