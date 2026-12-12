import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, FileText, X } from "lucide-react";
import { deriveTime } from "../../platform/economy/timeline.js";
import { SALARY } from "../../platform/economy/economyConfig.js";
import { CONTRACT } from "../../platform/progress/contract.js";
import { contractCommitment } from "../../platform/recruit/managementCenter.js";

export const cash = (n) => (Number.isFinite(n) ? "$" + (n / 10000).toFixed(1) + "萬" : "未提供");
export const range = (values) => {
  if (!Array.isArray(values) || values.length !== 2) return "待偵查";
  const [low, high] = values;
  if (low === 1 && high === 99) return "待偵查";
  return low === high ? String(low) : low + "–" + high;
};
export const dateOf = (day) => {
  if (!Number.isFinite(day)) return "日期未登錄";
  const t = deriveTime(day);
  return "S" + t.season + "・第 " + t.weekOfSeason + " 週・第 " + t.dayOfWeek + "/7 天";
};
export const offerLabel = {
  ready: "可簽署",
  counter: "選手反報價",
  rejected: "遭拒絕",
  withdrawn: "已撤回",
  signed: "已簽約",
  renewed: "已續約",
};
export const statusLabel = { active: "合約中", expired: "已到期", expiring: "即將到期", none: "無期限資料" };
export const levelLabel = ["未偵查", "初步偵查", "深入偵查"];

export function Empty({ children }) {
  return <p className="rc-empty">{children}</p>;
}
export function Section({ title, aside, children }) {
  return (
    <section className="rc-section">
      <header className="rc-heading">
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export const initialRecordFilters = { name: "", period: "", amount: "" };

export function matchesRecord(row, filters, day) {
  const query = filters.name.trim().toLocaleLowerCase();
  return (!query || String(row.name ?? "").toLocaleLowerCase().includes(query))
    && (!filters.period || (row.day <= day && row.day > day - Number(filters.period)))
    && (!filters.amount || (filters.amount === "paid" ? row.cost > 0 : !(row.cost > 0)));
}

export function RecordFilters({ filters, setFilters, showAmount = false, children }) {
  const change = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  return (
    <div className="rc-filters rc-record-filters">
      <label>
        選手姓名
        <input type="search" value={filters.name} onChange={(e) => change("name", e.target.value)} />
      </label>
      <label>
        遊戲日期
        <select value={filters.period} onChange={(e) => change("period", e.target.value)}>
          <option value="">所有日期</option>
          <option value="7">最近 7 天</option>
          <option value="30">最近 30 天</option>
        </select>
      </label>
      {showAmount && (
        <label>
          支出金額
          <select value={filters.amount} onChange={(e) => change("amount", e.target.value)}>
            <option value="">所有金額</option>
            <option value="paid">有支出</option>
            <option value="free">無支出</option>
          </select>
        </label>
      )}
      {children}
    </div>
  );
}
export function Sheet({ close, closeLabel = "關閉候選選手詳情", title, subtitle, children, ...props }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className="rc-dialog"
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) {
          const box = e.target.getBoundingClientRect();
          if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
            close();
        }
      }}
      {...props}
    >
      <div className="rc-sheet-head">
        <div>
          <small>{subtitle}</small>
          <h2>{title}</h2>
        </div>
        <button type="button" className="rc-icon" aria-label={closeLabel} onClick={close}>
          <X size={19} />
        </button>
      </div>
      <div className="rc-sheet-body">{children}</div>
    </dialog>
  );
}

export function Facts({ values }) {
  return (
    <dl className="rc-facts">
      {values.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value ?? "待偵查"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Comparison({ rows, reports = false }) {
  const fields = reports
    ? [
        ["報告日期", (r) => dateOf(r.day)],
        ["競技項目", (r) => r.mode?.toUpperCase()],
        ["偵查階段", (r) => levelLabel[r.level]],
        ["即戰力", (r) => range(r.current)],
        ["潛力", (r) => range(r.potential)],
        ["情報可信度", (r) => r.confidence],
        ["優勢", (r) => r.strength],
        ["待加強", (r) => r.weakness],
        ["風險", (r) => r.risk],
        ["戰隊適配", (r) => r.fit],
      ]
    : [
        ["位置", (r) => r.role],
        ["年齡", (r) => r.age + " 歲"],
        ["職涯階段", (r) => r.stage],
        ["情報可信度", (r) => r.confidence],
        ["即戰力", (r) => range(r.current)],
        ["潛力", (r) => range(r.potential)],
        ["競技分級", (r) => r.grade],
        ["簽約金要求", (r) => cash(r.fee)],
        ["週薪要求", (r) => cash(r.wage)],
        ["打法", (r) => r.style],
        ["戰隊適配", (r) => r.fit],
      ];
  return (
    <div
      className="rc-comparison"
      style={{ "--rc-count": rows.length }}
      role="table"
      aria-label={reports ? "偵查報告比較" : "選手比較"}
    >
      <div className="rc-compare-line rc-compare-label" role="row">
        <span role="columnheader">項目</span>
        {rows.map((r, i) => (
          <strong key={i} role="columnheader">
            {r.name}
          </strong>
        ))}
      </div>
      {fields.map(([label, read]) => (
        <div role="row" className="rc-compare-line" key={label}>
          <span role="rowheader">{label}</span>
          {rows.map((r, i) => (
            <b role="cell" key={i}>
              {read(r) ?? "待偵查"}
            </b>
          ))}
        </div>
      ))}
    </div>
  );
}

function Commitment({ day, terms, remainingDays, renewal }) {
  const commitment = contractCommitment(day, terms, remainingDays);
  if (!commitment) return null;
  return (
    <>
      <Facts values={[
        ["期限內預估薪資", cash(commitment.payroll)],
        [renewal ? "續約後總承諾" : "合約預估總成本", cash(commitment.total)],
      ]} />
      {renewal && <p className="rc-caption">新週薪簽署後生效，剩餘合約共 {commitment.days} 天。</p>}
    </>
  );
}

export function Terms({ row, command, budget, day, renewal = false, full = false }) {
  const offer = row.offer;
  const base = offer?.terms || row.terms;
  const [wage, setWage] = useState(String(base.wage / 10000));
  const [bonus, setBonus] = useState(String(base.bonus / 10000));
  const [days, setDays] = useState(String(base.days));
  const active = ["ready", "counter"].includes(offer?.status);
  const isDone = row.signed;
  const draft = {
    wage: wage.trim() ? Math.round(Number(wage) * 10000) : NaN,
    bonus: bonus.trim() ? Math.round(Number(bonus) * 10000) : NaN,
    days: Number(days),
  };
  const remainingDays = renewal ? (row.days ?? 0) : 0;
  const send = (type, terms) => command({ type, key: row.key, terms, revision: offer?.revision ?? 0 });
  return (
    <Section
      title={renewal ? "續約協商" : "合約談判"}
      aside={<span className="rc-badge">{offerLabel[offer?.status] || "尚未報價"}</span>}
    >
      {active && (
        <div className="rc-term-sheet">
          <strong>{offer.status === "counter" ? "選手開出的條件" : "待簽署的條件"}</strong>
          <Facts
            values={[
              ["週薪", cash(offer.terms.wage)],
              [renewal ? "續約金" : "簽約金", cash(offer.terms.bonus)],
              [renewal ? "延長期限" : "期限", offer.terms.days + " 天"],
            ]}
          />
          <Commitment day={day} terms={offer.terms} remainingDays={remainingDays} renewal={renewal} />
          <div className="rc-actions">
            <button
              className="rc-primary"
              disabled={offer.terms.bonus > budget || full}
              onClick={() => send("accept")}
            >
              <Check size={16} />
              {full
                ? "名單已滿"
                : offer.terms.bonus > budget
                  ? "簽約金超出預算"
                  : renewal
                    ? "接受並續約"
                    : "接受並簽約"}
            </button>
            <button className="rc-btn" onClick={() => send("withdraw")}>
              撤回報價
            </button>
          </div>
        </div>
      )}
      {!isDone && (
        <details className="rc-disclosure" open={!active && offer?.status !== "renewed"}>
          <summary>{active ? "修改條件再報價" : "擬定報價"}</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send("offer", draft);
            }}
          >
            <div className="rc-term-fields">
              <label>
                每週薪資（萬）
                <input
                  type="number"
                  inputMode="decimal"
                  min={SALARY.min}
                  max={SALARY.max}
                  step="0.1"
                  required
                  value={wage}
                  onChange={(e) => setWage(e.target.value)}
                />
              </label>
              <label>
                {renewal ? "續約金" : "簽約金"}（萬）
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.1"
                  required
                  value={bonus}
                  onChange={(e) => setBonus(e.target.value)}
                />
              </label>
              <label>
                合約期限
                <select value={days} onChange={(e) => setDays(e.target.value)}>
                  {CONTRACT.termOptions.map((d) => (
                    <option key={d} value={d}>
                      {renewal ? "延長 " : ""}{d} 天
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Commitment day={day} terms={draft} remainingDays={remainingDays} renewal={renewal} />
            <button type="submit" className="rc-primary" disabled={full}>
              {full ? "名單已滿" : "送出報價"}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </details>
      )}
    </Section>
  );
}

export function ScoutingDesk({ view, open, goMarket, back }) {
  const reports = [...view.reports].sort((a, b) => b.day - a.day || b.level - a.level);
  const [filters, setFilters] = useState(initialRecordFilters);
  const [mode, setMode] = useState("");
  const [selected, select] = useState([]);
  const [comparing, setComparing] = useState(false);
  const reportKey = (r) => [r.key, r.day, r.level, r.mode].join("|");
  const selectedReports = reports.filter((r) => selected.includes(reportKey(r)));
  const visible = reports.filter((r) => matchesRecord(r, filters, view.day) && (!mode || r.mode === mode));
  return (
    <>
      <Section title="球探出勤" aside={<small>{view.jobs.length} 件進行中</small>}>
        {!view.jobs.length ? (
          <Empty>
            選擇市場中的選手，安排下一階段偵查。<button onClick={goMarket}>前往市場</button>
          </Empty>
        ) : (
          <>
            <div className="rc-list">
              {view.jobs.map((j) => (
                <button key={j.key} className="rc-line" onClick={() => open(j.key)}>
                  <span>
                    <b>{j.name}</b>
                    <small>
                      {levelLabel[j.level]} · 已支出 {cash(j.cost)}
                    </small>
                  </span>
                  <span>
                    <strong>剩 {Math.max(0, j.dueDay - view.day)} 天</strong>
                    <small>{dateOf(j.dueDay)} 回報</small>
                  </span>
                </button>
              ))}
            </div>
            <button className="rc-btn" onClick={back}>
              返回首頁安排日程
            </button>
          </>
        )}
      </Section>
      <Section
        title="偵查報告"
        aside={
          <button
            className="rc-btn"
            disabled={selectedReports.length !== 2}
            onClick={() => setComparing(true)}
          >
            比較報告 {selectedReports.length}/2
          </button>
        }
      >
        {reports.length > 0 && (
          <RecordFilters filters={filters} setFilters={setFilters}>
            <label>
              報告項目
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="">全部項目</option>
                <option value="moba">MOBA</option>
                <option value="cs">CS</option>
              </select>
            </label>
          </RecordFilters>
        )}
        {reports.length === 0 ? (
          <Empty>球探回報後，可在此查閱首次評估與後續更新。</Empty>
        ) : visible.length === 0 ? (
          <Empty>沒有符合條件的偵查報告。</Empty>
        ) : (
          visible.map((r) => (
            <details className="rc-report" key={reportKey(r)}>
              <summary>
                <FileText size={17} />
                <span>
                  <b>{r.name}</b>
                  <small>
                    {dateOf(r.day)} · {r.mode?.toUpperCase()}
                  </small>
                </span>
                <strong>{levelLabel[r.level]}</strong>
              </summary>
              <Facts
                values={[
                  ["情報可信度", r.confidence],
                  ["即戰力", range(r.current)],
                  ["潛力", range(r.potential)],
                  ["優勢", r.strength],
                  ["待加強", r.weakness],
                  ["風險", r.risk],
                  ["戰隊適配", r.fit],
                ]}
              />
              <div className="rc-actions">
                <button className="rc-btn" onClick={() => open(r.key)}>
                  目前選手檔案
                </button>
                <button
                  className="rc-btn"
                  disabled={!selected.includes(reportKey(r)) && selected.length >= 2}
                  aria-pressed={selected.includes(reportKey(r))}
                  onClick={() =>
                    select((prev) =>
                      prev.includes(reportKey(r))
                        ? prev.filter((k) => k !== reportKey(r))
                        : [...prev, reportKey(r)],
                    )
                  }
                >
                  {selected.includes(reportKey(r)) ? "移出比較" : "加入比較"}
                </button>
              </div>
            </details>
          ))
        )}
      </Section>
      {comparing && (
        <Sheet
          close={() => setComparing(false)}
          closeLabel="關閉報告比較"
          title="報告比較"
          subtitle="偵查報告"
        >
          <Comparison rows={selectedReports} reports />
        </Sheet>
      )}
    </>
  );
}
