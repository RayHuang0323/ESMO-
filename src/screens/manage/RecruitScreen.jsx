import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  ClipboardList,
  Crosshair,
  FileText,
  Filter,
  Layers,
  Search,
} from "lucide-react";
import { useProfileStore } from "../../platform/profileStore.js";
import { recruitmentCenterView } from "../../platform/recruit/managementCenter.js";
import { DAYS_PER_WEEK } from "../../platform/economy/timeline.js";
import { GC } from "../../ui/theme.js";
import Jersey from './PlayerJersey.jsx';
import ManageFrame from "./ManageFrame.jsx";
import {
  cash,
  range,
  dateOf,
  offerLabel,
  statusLabel,
  levelLabel,
  Empty,
  Section,
  Sheet,
  Facts,
  Comparison,
  Terms,
  ScoutingDesk,
  initialRecordFilters,
  matchesRecord,
  RecordFilters,
} from "./RecruitDeskPanels.jsx";
import "./recruitDesk.css";

const sections = [
  ["overview", "總覽", Layers],
  ["market", "招募市場", Search],
  ["reports", "球探室", Crosshair],
  ["contracts", "合約室", FileText],
  ["history", "招募紀錄", ClipboardList],
];
const defaults = {
  query: "",
  role: "",
  source: "",
  nationality: "",
  grade: "",
  confidence: "",
  age: "",
  affordable: false,
  sort: "default",
};
const theme = Object.fromEntries(Object.entries(GC).map(([k, v]) => ["--rc-" + k, v]));
const pending = (o) => ["counter", "ready"].includes(o.status);

function Overview({ view, mode, go, findRole, open }) {
  const deadlines = view.contracts
    .filter((c) => ["expiring", "expired"].includes(c.status))
    .sort((a, b) => a.days - b.days);
  const offers = view.offers.filter(pending);
  const nextScout = [...view.jobs].sort((a, b) => a.dueDay - b.dueDay)[0];
  return (
    <>
      <div className="rc-stats">
        {[
          ["可用預算", cash(view.budget)],
          ["隊伍週薪", cash(view.weeklyPayroll)],
          ["球探出勤", view.jobs.length + " 件"],
          ["合約提醒", deadlines.length + " 人"],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="rc-overview">
        <Section
          title="陣容深度"
          aside={
            <small>
              名單 {view.rosterSize} / {view.capacity}
            </small>
          }
        >
          <p className="rc-caption">選擇位置，查看可補強的人選。</p>
          <div className={"rc-depth rc-depth-" + mode}>
            {view.needs.map((n) => (
              <button key={n.role} data-position={n.role} onClick={() => findRole(n.role)}>
                <span className="rc-depth-mark" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <i className={i < n.count ? "filled" : ""} key={i} />
                  ))}
                </span>
                <strong>{n.role}</strong>
                <small>{n.count ? n.count + " 人" : "位置缺額"}</small>
              </button>
            ))}
          </div>
          <button className="rc-primary" onClick={() => go("market")}>
            開啟招募市場
            <ArrowRight size={16} />
          </button>
        </Section>
        <Section title="待辦決策">
          {[
            [
              "reports",
              "等待球探回報",
              view.jobs.length + " 件",
              nextScout && nextScout.name + "・" + dateOf(nextScout.dueDay),
            ],
            [
              "contracts",
              "即將到期或已到期",
              deadlines.length + " 份",
              deadlines[0] && deadlines[0].name + "・剩 " + deadlines[0].days + " 天",
            ],
            [
              "contracts",
              "等待回應的報價",
              offers.length + " 件",
              offers[0] && offers[0].name + "・" + offerLabel[offers[0].status],
            ],
          ].map(([dest, label, count, detail]) => (
            <button key={label} className="rc-task" onClick={() => go(dest)}>
              <span>
                {label}
                {detail && <small>{detail}</small>}
              </span>
              <b>{count}</b>
              <ChevronRight size={14} />
            </button>
          ))}
        </Section>
      </div>
      <Section title="資金預估" aside={<strong>{cash(view.forecast.endFunds)}</strong>}>
        <details className="rc-disclosure">
          <summary>未來 {view.forecast.weeks.length} 週末餘額</summary>
          <Facts values={view.forecast.weeks.map((week) => [
            dateOf(week.week * DAYS_PER_WEEK),
            cash(week.funds),
          ])} />
          <p className="rc-caption">按目前名單和已知收入推估。</p>
        </details>
        {view.forecast.bankruptWeek !== null && (
          <p className="rc-caption">預估 {dateOf(view.forecast.bankruptWeek * DAYS_PER_WEEK)} 結算後資金為負。</p>
        )}
      </Section>
      <Section title="觀察名單" aside={<small>{view.watchlist.length} 人</small>}>
        {view.watchlist.length ? (
          view.watchlist.slice(0, 5).map((r) => (
            <button key={r.key} className="rc-line" onClick={() => open(r.key)}>
              <span>
                <b>{r.name}</b>
                <small>
                  {r.role} · {r.source}
                </small>
              </span>
              <span>
                {r.confidence}
                <ChevronRight size={14} />
              </span>
            </button>
          ))
        ) : (
          <Empty>在招募市場收藏選手，即可持續追蹤對方的情報與報價。</Empty>
        )}
      </Section>
    </>
  );
}
function SelectFilter({ label, value, change, options }) {
  return (
    <label>
      {label}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">全部</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
function Market({
  view,
  filters,
  setFilters,
  scope,
  setScope,
  open,
  command,
  compare,
  setCompare,
  showComparison,
}) {
  const update = (k, v) => setFilters((old) => ({ ...old, [k]: v }));
  const all = scope === "watch" ? view.watchlist : view.market;
  const canRefresh = view.nextPoolDay === view.day;
  const unique = (k) => [...new Set(all.map((r) => r[k]).filter((v) => v && v !== "待偵查"))];
  const list = all.filter(
    (r) =>
      (!filters.query || r.name.toLocaleLowerCase().includes(filters.query.toLocaleLowerCase().trim())) &&
      ["role", "source", "nationality", "grade", "confidence"].every(
        (k) => !filters[k] || r[k] === filters[k],
      ) &&
      (!filters.age || r.age <= Number(filters.age)) &&
      (!filters.affordable || r.fee <= view.budget),
  );
  if (filters.sort === "fee") list.sort((a, b) => a.fee - b.fee);
  if (filters.sort === "age") list.sort((a, b) => a.age - b.age);
  if (filters.sort === "current") list.sort((a, b) => (b.current?.[0] ?? -1) - (a.current?.[0] ?? -1));
  if (filters.sort === "potential") list.sort((a, b) => (b.potential?.[0] ?? -1) - (a.potential?.[0] ?? -1));
  const toggleCompare = (k) =>
    setCompare((old) => (old.includes(k) ? old.filter((x) => x !== k) : [...old, k]));
  return (
    <Section
      title="招募市場"
      aside={
        <button className="rc-btn" disabled={!canRefresh}
          onClick={() => command({ type: "nextPool", seed: view.seed, day: view.day })}>
          {canRefresh ? "查看下一批" : "今日已換批"}
        </button>
      }
    >
      {!canRefresh && <p className="rc-caption">下一次換批時間 {dateOf(view.nextPoolDay)}。</p>}
      <div className="rc-topline">
        <div className="rc-pills">
          <button aria-pressed={scope === "all"} onClick={() => setScope("all")}>
            全部選手 {view.market.length}
          </button>
          <button aria-pressed={scope === "watch"} onClick={() => setScope("watch")}>
            觀察名單 {view.watchlist.length}
          </button>
        </div>
        <button className="rc-btn" disabled={compare.length < 2} onClick={showComparison}>
          比較選手 {compare.length}/3
        </button>
      </div>
      <div className="rc-search">
        <Search size={17} />
        <input
          aria-label="搜尋選手姓名"
          placeholder="搜尋選手姓名"
          value={filters.query}
          onChange={(e) => update("query", e.target.value)}
        />
      </div>
      <details className="rc-disclosure">
        <summary>
          <Filter size={14} />
          位置、來源與條件篩選
        </summary>
        <div className="rc-filters">
          {[
            ["role", "位置"],
            ["source", "來源"],
            ["nationality", "國籍"],
            ["grade", "已知競技分級"],
            ["confidence", "情報可信度"],
          ].map(([k, l]) => (
            <SelectFilter
              key={k}
              label={l}
              value={filters[k]}
              change={(v) => update(k, v)}
              options={unique(k)}
            />
          ))}
          <label>
            年齡上限
            <input
              type="number"
              min="1"
              max="100"
              value={filters.age}
              placeholder="不限"
              onChange={(e) => update("age", e.target.value)}
            />
          </label>
          <label className="rc-check">
            <input
              type="checkbox"
              checked={filters.affordable}
              onChange={(e) => update("affordable", e.target.checked)}
            />
            預算內
          </label>
        </div>
      </details>
      <div className="rc-topline">
        <span className="rc-caption">
          {list.length} 名選手 {filters.role && " · " + filters.role}
        </span>
        {Object.keys(defaults).some((k) => defaults[k] !== filters[k]) && (
          <button className="rc-text" onClick={() => setFilters(defaults)}>
            重設條件
          </button>
        )}
        <select aria-label="選手排序" value={filters.sort} onChange={(e) => update("sort", e.target.value)}>
          {[
            ["default", "市場順序"],
            ["fee", "簽約金由低至高"],
            ["age", "年齡由小至大"],
            ["current", "已知即戰力由高至低"],
            ["potential", "已知潛力由高至低"],
          ].map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div className="rc-market-head" aria-hidden="true">
        <span>選手／來源</span>
        <span>即戰力／潛力</span>
        <span>簽約金要求</span>
        <span>收藏／比較</span>
      </div>
      {list.map((r) => (
        <div className="rc-market-row" key={r.key}>
          <button
            className="rc-candidate"
            data-testid="recruit-player-card"
            data-player-id={r.id ?? r.key}
            onClick={() => open(r.key)}
          >
            <span className="rc-id rc-shirt">
              <Jersey player={r} size={32}/>
              <b>{r.name}</b>
              <small>
                {r.role} · {r.age} 歲 · {r.source}
              </small>
            </span>
            <span className="rc-scores">
              <em>
                <span className="rc-mobile-label">即戰力 </span>
                {range(r.current)}
              </em>
              <small>潛力 {range(r.potential)}</small>
            </span>
            <span className="rc-value">
              <b>{cash(r.fee)}</b>
              <small>{r.signed ? "已簽約" : r.job ? "偵查中" : r.confidence}</small>
            </span>
          </button>
          <div className="rc-row-tools">
            <button
              className="rc-icon"
              aria-label={(r.watched ? "取消收藏 " : "收藏 ") + r.name}
              aria-pressed={r.watched}
              onClick={() => command({ type: "watch", key: r.key, value: !r.watched })}
            >
              <Bookmark size={15} fill={r.watched ? "currentColor" : "none"} />
            </button>
            <label className="rc-compare-check" title="加入選手比較">
              <input
                type="checkbox"
                aria-label={"比較 " + r.name}
                checked={compare.includes(r.key)}
                disabled={!compare.includes(r.key) && compare.length >= 3}
                onChange={() => toggleCompare(r.key)}
              />
            </label>
          </div>
        </div>
      ))}
      {!list.length && (
        <Empty>
          {scope === "watch"
            ? "目前沒有符合條件的觀察對象，可至全部選手加入收藏。"
            : "此批名單沒有符合條件的選手，可調整篩選條件。"}
        </Empty>
      )}
    </Section>
  );
}

function Contracts({ view, open }) {
  const active = view.offers.filter(pending);
  return (
    <>
      <Section title="進行中的談判" aside={<small>{active.length} 件</small>}>
        {!active.length && <Empty>從市場中的候選人或隊內選手開出第一份報價。</Empty>}
        {active.map((o) => (
          <button key={o.key} className="rc-line" onClick={() => open(o.key)}>
            <span>
              <b>{o.name}</b>
              <small>{dateOf(o.day)}</small>
            </span>
            <span>
              {offerLabel[o.status]}
              <ChevronRight size={14} />
            </span>
          </button>
        ))}
      </Section>
      <Section title="隊內合約" aside={<small>依到期日排序</small>}>
        <p className="rc-caption">合約歸零後，選手會在年度結束時離隊。</p>
        {[...view.contracts]
          .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
          .map((c) => (
            <button key={c.key} className="rc-line" onClick={() => open(c.key)}>
              <span className="rc-shirt"><Jersey player={c} size={32}/>
                <b>{c.name}</b>
                <small>
                  {c.role} · 週薪 {cash(c.wage)}
                </small>
              </span>
              <span>
                <strong>{c.days == null ? "期限未登錄" : "剩 " + c.days + " 天"}</strong>
                <small>{statusLabel[c.status] ?? c.status}</small>
              </span>
            </button>
          ))}
      </Section>
    </>
  );
}
function Candidate({ r, view, mode, command, goReports }) {
  return (
    <>
      <div className="rc-topline">
        <span className="rc-badge">{r.grade || "競技分級待評估"}</span>
        <button
          className="rc-btn"
          aria-pressed={r.watched}
          onClick={() => command({ type: "watch", key: r.key, value: !r.watched })}
        >
          <Bookmark size={15} />
          {r.watched ? "已收藏" : "加入觀察名單"}
        </button>
      </div>
      <div className="rc-grade-pair">
        <div>
          <small>目前競技能力</small>
          <strong>{range(r.current)}</strong>
        </div>
        <div>
          <small>長期潛力</small>
          <strong>{range(r.potential)}</strong>
        </div>
      </div>
      <Facts
        values={[
          ["來源", r.source],
          ["國籍", r.nationality ?? "未登錄"],
          ["年齡", r.age + " 歲"],
          ["職涯階段", r.stage],
          ["打法風格", r.style],
          ["市場身價", r.value == null ? "未估價" : cash(r.value)],
          ["週薪要求", cash(r.wage)],
          ["簽約金要求", cash(r.fee)],
        ]}
      />
      <Section title="球探評估" aside={<span className="rc-badge">{r.confidence}</span>}>
        <Facts
          values={[
            ["戰隊適配", r.fit],
            ["優勢", r.strength],
            ["待加強", r.weakness],
            ["風險", r.risk],
          ]}
        />
        {r.job ? (
          <p className="rc-caption">球探出勤中，預計 {dateOf(r.job.dueDay)} 回報。</p>
        ) : (
          r.scout &&
          !r.signed && (
            <button
              className="rc-btn"
              disabled={r.scout.cost > view.budget}
              onClick={() => command({ type: "scout", key: r.key, mode, level: r.scout.level })}
            >
              <Crosshair size={15} />
              {r.scout.cost > view.budget ? "偵查預算不足" : "安排" + levelLabel[r.scout.level]} ·{" "}
              {r.scout.days} 天 · {cash(r.scout.cost)}
            </button>
          )
        )}
        {r.details && (
          <details className="rc-disclosure">
            <summary>個性、能力與最適位置</summary>
            <Facts
              values={[
                ["個性", r.details.personality],
                ["個人特質", r.details.traits.join("・")],
                ...r.details.positions.map((pos) => [pos.label, "適配 " + pos.fit]),
              ]}
            />
            <div className="rc-abilities">
              {r.details.stats.map((stat) => (
                <div key={stat.key}>
                  <span>{stat.label}</span>
                  <meter min="0" max="100" value={stat.value} />
                  <b>{stat.value}</b>
                </div>
              ))}
            </div>
          </details>
        )}
        {view.reports.some((report) => report.key === r.key) && (
          <button className="rc-text" onClick={goReports}>
            查看歷次偵查報告
          </button>
        )}
      </Section>
      {r.signed ? (
        <p className="rc-badge">
          <Check size={16} />
          已簽約
        </p>
      ) : (
        <Terms
          key={r.offer?.revision ?? 0}
          row={r}
          command={command}
          budget={view.budget}
          day={view.day}
          full={view.rosterSize >= view.capacity}
        />
      )}
    </>
  );
}
function ContractDetail({ row, view, command, release }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Facts
        values={[
          ["剩餘期限", row.days == null ? "未登錄" : row.days + " 天"],
          ["目前週薪", cash(row.wage)],
          ["期限內預估薪資", row.remainingPayroll == null ? "期限未登錄" : cash(row.remainingPayroll)],
          ["合約狀態", statusLabel[row.status] ?? row.status],
        ]}
      />
      {row.status === "expired" && <p className="rc-caption">年度結算前仍可續約，屆時未續約將離隊。</p>}
      <Terms key={row.offer?.revision ?? 0} row={row} command={command} budget={view.budget} day={view.day} renewal />
      <Section title="解除合約">
        {confirm ? (
          <div>
            <p>確定讓 {row.name} 離隊？解約免費，名單不足時將由青訓補位。</p>
            <div className="rc-actions">
              <button className="rc-btn" onClick={() => setConfirm(false)}>
                保留選手
              </button>
              <button className="rc-danger" onClick={() => release(row)}>
                確認解約
              </button>
            </div>
          </div>
        ) : (
          <button className="rc-btn" onClick={() => setConfirm(true)}>
            安排解約
          </button>
        )}
      </Section>
    </>
  );
}
export default function RecruitScreen({ onBack, initialKey = null }) {
  const profile = useProfileStore();
  useLayoutEffect(() => {
    // 手機從名單底部的招募入口進場時，瀏覽器會保留上一頁的文件捲動位置。
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  const [mode, setMode] = useState("moba"),
    [tab, setTab] = useState(
      initialKey?.startsWith("player:") ? "contracts" : initialKey ? "market" : "overview",
    );
  const [selected, select] = useState(initialKey),
    [scope, setScope] = useState("all"),
    [filters, setFilters] = useState(defaults);
  const [compared, setCompared] = useState([]),
    [comparing, setComparing] = useState(false),
    [notice, setNotice] = useState(null);
  const [logKind, setLogKind] = useState("");
  const [logFilters, setLogFilters] = useState(initialRecordFilters);
  const nav = useRef(null);
  const view = useMemo(() => recruitmentCenterView(profile, mode), [profile, mode]);
  const history = tab === "history"
    ? view.history.filter((h) => (!logKind || h.action === logKind) && matchesRecord(h, logFilters, view.day))
    : [];
  const pool = useMemo(
    () => new Map([...view.contacts, ...view.watchlist, ...view.market].map((r) => [r.key, r])),
    [view],
  );
  const contract = view.contracts.find((c) => c.key === selected),
    candidate = pool.get(selected);
  const comparison = compared.filter((k) => pool.has(k));
  const open = (k) => {
    setNotice(null);
    select(k);
  };
  const close = () => {
    select(null);
    setNotice(null);
  };
  const go = (dest) => {
    close();
    setTab(dest);
    nav.current?.scrollIntoView({ block: "nearest" });
  };
  const command = (cmd) => {
    const result = profile.recruitCommand({ mode, ...cmd });
    const msg = {
      watch: cmd.value ? "已加入觀察名單" : "已移出觀察名單",
      nextPool: "已開啟下一批市場名單",
      scout: "已派出球探",
      offer: "報價已送出",
      accept: "雙方已簽署合約",
      withdraw: "報價已撤回",
    };
    setNotice({ ok: result.ok, text: result.ok ? msg[cmd.type] : result.reason });
    if (result.ok && cmd.type === "nextPool")
      setCompared(comparison.filter((k) => view.watchlist.some((r) => r.key === k)));
  };
  const release = (row) => {
    const result = profile.releasePlayer(row.playerId);
    if (result.ok) select(null);
    setNotice({ ok: result.ok, text: result.ok ? row.name + " 已解約離隊" : result.reason });
  };
  const alert = notice && (
    <div role="status" className={"rc-notice " + (notice.ok ? "ok" : "error")}>
      {notice.text}
    </div>
  );
  return (
    <ManageFrame title="俱樂部經營" wide onBack={onBack}>
      <main className="rc" style={theme}>
        <header className="rc-mast">
          <div>
            <small>{dateOf(view.day)}</small>
            <h1>招募與合約中心</h1>
          </div>
          <div className="rc-mode" aria-label="競技項目">
            {["moba", "cs"].map((v) => (
              <button
                aria-pressed={v === mode}
                key={v}
                onClick={() => {
                  setMode(v);
                  setFilters((f) => ({ ...f, role: "", grade: "", confidence: "" }));
                }}
              >
                {v.toUpperCase()}
              </button>
            ))}
          </div>
        </header>
        <nav className="rc-nav" aria-label="招募中心分頁" ref={nav}>
          {sections.map(([k, l, Icon]) => (
            <button key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>
              <Icon size={16} />
              {l}
            </button>
          ))}
        </nav>
        {!selected && alert}
        {tab === "overview" && (
          <Overview
            view={view}
            mode={mode}
            go={go}
            open={open}
            findRole={(role) => {
              setFilters({ ...defaults, role });
              setScope("all");
              go("market");
            }}
          />
        )}
        {tab === "market" && (
          <Market
            view={view}
            filters={filters}
            setFilters={setFilters}
            scope={scope}
            setScope={setScope}
            open={open}
            command={command}
            compare={comparison}
            setCompare={setCompared}
            showComparison={() => setComparing(true)}
          />
        )}
        {tab === "reports" && (
          <ScoutingDesk view={view} open={open} goMarket={() => go("market")} back={onBack} />
        )}
        {tab === "contracts" && <Contracts view={view} open={open} />}
        {tab === "history" && (
          <Section title="招募紀錄">
            {view.history.length > 0 && (
              <RecordFilters filters={logFilters} setFilters={setLogFilters} showAmount>
                <SelectFilter
                  label="事件"
                  value={logKind}
                  change={setLogKind}
                  options={[...new Set(view.history.map((h) => h.action))]}
                />
              </RecordFilters>
            )}
            {history.length > 0 ? (
              history
                .sort((a, b) => b.day - a.day)
                .map((h) => (
                  <article className="rc-record" key={h.id}>
                    <div>
                      <small>{dateOf(h.day)}</small>
                      <b>
                        {h.name} · {h.action}
                      </b>
                      <p>{h.reason}</p>
                      {h.terms && (
                        <small>
                          週薪 {cash(h.terms.wage)}・簽約金 {cash(h.terms.bonus)}・{h.terms.days} 天
                        </small>
                      )}
                    </div>
                    <strong>{h.cost ? "支出 " + cash(h.cost) : "無支出"}</strong>
                  </article>
                ))
            ) : (
              <Empty>{view.history.length ? "沒有符合條件的招募紀錄。" : "偵查、報價與合約異動將依遊戲日期留存在此。"}</Empty>
            )}
          </Section>
        )}
        {(candidate || contract) && (
          <Sheet
            key={selected}
            data-testid="recruit-player-detail"
            data-player-id={(candidate ?? contract).id ?? selected}
            close={close}
            title={(candidate ?? contract).name}
            subtitle={mode.toUpperCase() + " · " + (candidate ?? contract).role}
          >
            {alert}
            {contract ? (
              <ContractDetail row={contract} view={view} command={command} release={release} />
            ) : (
              <Candidate
                r={candidate}
                view={view}
                mode={mode}
                command={command}
                goReports={() => go("reports")}
              />
            )}
          </Sheet>
        )}
        {comparing && (
          <Sheet
            close={() => setComparing(false)}
            closeLabel="關閉選手比較"
            title="選手比較"
            subtitle={mode.toUpperCase() + " · 已揭露情報"}
          >
            <Comparison rows={comparison.map((k) => pool.get(k))} />
          </Sheet>
        )}
      </main>
    </ManageFrame>
  );
}
