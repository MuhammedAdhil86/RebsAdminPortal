import React, { useEffect, useState, useCallback, useMemo } from "react";
import { Icon } from "@iconify/react";
import { SearchBox } from "./CompaniesTab"; // adjust path if needed
import { getTrialDashboard } from "../../services/SubscriptionService"; // adjust path
import { showError } from "../../utils/toest";

const ROWS_PER_PAGE = 8;

/* ------------------------------------------------------------------ */
/*  HELPERS                                                           */
/* ------------------------------------------------------------------ */

const fmtShort = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};

const fmtFull = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

const capitalize = (s = "") =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "-";

// API trial -> flat row used by the table
const toRow = (t) => {
  const status = (t.effective_status || t.status || "").toLowerCase();
  const duration = Number(t.duration_days) || 0;
  const remaining = Number.isFinite(t.days_remaining) ? t.days_remaining : 0;

  // how much of the trial has been used (0-100)
  let pct = 0;
  if (status === "active" && duration > 0) {
    pct = Math.min(100, Math.max(0, ((duration - remaining) / duration) * 100));
  } else if (status !== "active") {
    pct = 100;
  }

  return {
    id: t.trial_subscription_id,
    company: t.name || "-",
    contact: t.contact_person || "-",
    email: t.email || "-",
    phone: t.phone_number || "-",
    type: t.organisation_type || "-",
    country: t.country || "-",
    pack: t.trial_pack_name || t.trial_pack_code || "-",
    durationDays: duration,
    daysRemaining: remaining,
    startedAt: t.started_at,
    endsAt: t.ends_at,
    pct,
    serviceNames: Array.isArray(t.services)
      ? t.services.map((s) => s.service_name || s.service_code)
      : [],
    status, // active | expired | converted | cancelled
  };
};

/* status look: badge colours + progress bar colour */
const STATUS_THEME = {
  active: {
    badge: "bg-green-100 text-green-600",
    bar: "bg-green-500",
    pill: "bg-green-500",
  },
  expired: {
    badge: "bg-red-100 text-red-600",
    bar: "bg-red-400",
    pill: "bg-red-500",
  },
  converted: {
    badge: "bg-blue-100 text-blue-600",
    bar: "bg-blue-500",
    pill: "bg-blue-500",
  },
  cancelled: {
    badge: "bg-gray-100 text-gray-600",
    bar: "bg-gray-300",
    pill: "bg-gray-400",
  },
};

/* Same badge design as the employee attendance table (no dot) */
function TrialStatusBadge({ status }) {
  const theme = STATUS_THEME[status];
  return (
    <span
      className={`inline-block px-1 py-1 min-w-[85px] text-center rounded-full text-[12px] font-poppins whitespace-nowrap cursor-default ${
        theme?.badge || "bg-gray-100 text-gray-600"
      }`}
    >
      {capitalize(status)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  FILTER TABS (with live counts)                                    */
/* ------------------------------------------------------------------ */

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "expired", label: "Expired" },
  { key: "converted", label: "Converted" },
  { key: "cancelled", label: "Cancelled" },
];

function FilterTabs({ value, onChange, counts }) {
  return (
    <div className="flex items-center gap-1 p-1 bg-white border border-gray-200 rounded-xl shadow-sm overflow-x-auto scrollbar-hide max-w-full">
      {FILTERS.map((f) => {
        const selected = value === f.key;
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => onChange(f.key)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs whitespace-nowrap transition-colors ${
              selected
                ? "bg-black text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {f.key !== "all" && (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  STATUS_THEME[f.key]?.pill || "bg-gray-400"
                }`}
              />
            )}
            {f.label}
            <span
              className={`min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] text-center ${
                selected
                  ? "bg-white/20 text-white"
                  : "bg-gray-100 text-gray-600"
              }`}
            >
              {counts[f.key] ?? 0}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  CELLS (all use min-w-0 + truncate so nothing forces a scrollbar)  */
/* ------------------------------------------------------------------ */

function CompanyCell({ row }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-full bg-black text-white text-xs flex items-center justify-center shrink-0">
        {initials(row.company)}
      </div>
      <div className="min-w-0">
        <p className="text-[13px] text-gray-900 truncate" title={row.company}>
          {row.company}
        </p>
        <p
          className="text-[11px] text-gray-500 truncate flex items-center gap-1"
          title={row.email}
        >
          <Icon icon="mdi:email-outline" className="w-3 h-3 shrink-0" />
          <span className="truncate">{row.email}</span>
        </p>
        {/* organisation type moves here on screens too narrow for its own column */}
        <p className="text-[11px] text-gray-400 truncate 2xl:hidden">
          {row.type}
          {row.country !== "-" ? ` · ${row.country}` : ""}
        </p>
      </div>
    </div>
  );
}

function ContactCell({ row }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-800 truncate" title={row.contact}>
        {row.contact}
      </p>
      <p
        className="text-[11px] text-gray-500 truncate flex items-center gap-1"
        title={row.phone}
      >
        <Icon icon="mdi:phone-outline" className="w-3 h-3 shrink-0" />
        <span className="truncate">{row.phone}</span>
      </p>
    </div>
  );
}

function ServiceChips({ names }) {
  if (names.length === 0) return <span className="text-gray-400">-</span>;
  const shown = names.slice(0, 2);
  const extra = names.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {shown.map((n) => (
        <span
          key={n}
          className="px-2 py-0.5 rounded-md text-[11px] bg-gray-100 text-gray-700 border border-gray-200"
        >
          {n}
        </span>
      ))}
      {extra > 0 && (
        <span
          title={names.slice(2).join(", ")}
          className="px-1.5 py-0.5 rounded-md text-[11px] bg-black text-white"
        >
          +{extra}
        </span>
      )}
    </div>
  );
}

/** Progress bar showing how much of the trial has been used */
function TrialProgress({ row }) {
  const theme = STATUS_THEME[row.status] || STATUS_THEME.cancelled;
  const low = row.status === "active" && row.daysRemaining <= 3;

  let caption = capitalize(row.status);
  if (row.status === "active") {
    caption = `${row.daysRemaining} ${row.daysRemaining === 1 ? "day" : "days"} left`;
  }

  return (
    <div className="w-full min-w-0">
      <p className="text-[11px] text-gray-500 mb-1.5 truncate">
        {fmtShort(row.startedAt)} → {fmtFull(row.endsAt)}
      </p>
      <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            low ? "bg-red-500" : theme.bar
          }`}
          style={{ width: `${row.pct}%` }}
        />
      </div>
      <p
        className={`text-[11px] mt-1.5 flex items-center gap-1 truncate ${
          low ? "text-red-600" : "text-gray-600"
        }`}
      >
        <Icon
          icon={
            row.status === "active" ? "mdi:timer-sand" : "mdi:calendar-check"
          }
          className="w-3 h-3 shrink-0"
        />
        <span className="truncate">
          {caption}
          {row.durationDays > 0 && (
            <span className="text-gray-400">
              {" "}
              · {row.durationDays}-day trial
            </span>
          )}
        </span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  PAGINATION                                                        */
/* ------------------------------------------------------------------ */

function Pagination({ page, totalPages, total, pageSize, onChange }) {
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
      <p>{`Showing ${start}–${end} of ${total}`}</p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, page - 1))}
          disabled={page === 1}
          aria-label="Previous page"
          className="p-1.5 rounded-md hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Icon icon="mdi:chevron-left" className="w-5 h-5" />
        </button>
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={`w-7 h-7 rounded-md ${
              n === page
                ? "bg-black text-white"
                : "hover:bg-gray-100 text-gray-600"
            }`}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          aria-label="Next page"
          className="p-1.5 rounded-md hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Icon icon="mdi:chevron-right" className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  TRIALS TAB                                                        */
/* ------------------------------------------------------------------ */

function TrialsTab() {
  const [summary, setSummary] = useState(null);
  const [trials, setTrials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const loadTrials = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getTrialDashboard();
      setSummary(res?.summary || null);
      setTrials((res?.trials || []).map(toRow));
    } catch (err) {
      setSummary(null);
      setTrials([]);
      showError(err?.message || "Failed to load trials.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrials();
  }, [loadTrials]);

  // counts for the filter tabs (API summary, else computed from rows)
  const counts = useMemo(() => {
    const computed = { all: trials.length };
    trials.forEach((t) => {
      computed[t.status] = (computed[t.status] || 0) + 1;
    });
    if (!summary) return computed;
    return {
      all: summary.total ?? computed.all,
      active: summary.active ?? computed.active ?? 0,
      expired: summary.expired ?? computed.expired ?? 0,
      converted: summary.converted ?? computed.converted ?? 0,
      cancelled: summary.cancelled ?? computed.cancelled ?? 0,
    };
  }, [summary, trials]);

  const q = search.toLowerCase();

  const data = useMemo(
    () =>
      trials.filter(
        (r) =>
          (statusFilter === "all" || r.status === statusFilter) &&
          (r.company.toLowerCase().includes(q) ||
            r.contact.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.phone.toLowerCase().includes(q) ||
            r.type.toLowerCase().includes(q) ||
            r.country.toLowerCase().includes(q) ||
            r.pack.toLowerCase().includes(q) ||
            r.serviceNames.join(" ").toLowerCase().includes(q)),
      ),
    [trials, statusFilter, q],
  );

  // back to page 1 whenever the filters change
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(data.length / ROWS_PER_PAGE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const visible = data.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE);

  const th =
    "px-4 py-3 text-left font-normal whitespace-nowrap text-[11px] uppercase tracking-wider text-gray-500";

  return (
    <div className="flex-1 grid grid-cols-[minmax(0,1fr)] gap-4 px-3 sm:px-4 pb-4 bg-[#f9fafb] rounded-xl w-full max-w-full min-w-0 mx-auto overflow-hidden font-[Poppins]">
      {/* Title */}
      <div className="flex items-center justify-between gap-3 pt-2 min-w-0">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-800">Trials</h3>
          <p className="text-[11px] text-gray-500 truncate">
            Track free trial subscriptions and when they end
          </p>
        </div>

        <button
          type="button"
          onClick={loadTrials}
          disabled={loading}
          title="Refresh"
          className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs border border-gray-200 bg-white hover:bg-gray-50 rounded-lg text-gray-700 transition-colors shadow-sm disabled:opacity-50 shrink-0"
        >
          <Icon
            icon="mdi:refresh"
            className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
          />
          Refresh
        </button>
      </div>

      {/* Status tabs + search */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 min-w-0">
        <FilterTabs
          value={statusFilter}
          onChange={setStatusFilter}
          counts={counts}
        />
        <div className="w-full lg:w-auto lg:min-w-[260px]">
          <SearchBox value={search} onChange={setSearch} />
        </div>
      </div>

      {/* Table & states */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-lg shadow-sm border border-gray-100">
          <Icon
            icon="eos-icons:loading"
            className="w-6 h-6 animate-spin text-gray-500 mb-2"
          />
          <p className="text-xs text-gray-500">Loading trials...</p>
        </div>
      ) : data.length === 0 ? (
        <div className="p-8 sm:p-12 text-center bg-white rounded-lg shadow-sm border border-gray-100">
          <Icon
            icon="mdi:clipboard-text-off-outline"
            className="w-8 h-8 text-gray-400 mx-auto mb-2"
          />
          <p className="text-xs text-gray-500">
            {search || statusFilter !== "all"
              ? "No trials match your filters."
              : "No trials found."}
          </p>
        </div>
      ) : (
        <div className="w-full min-w-0 bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          {/* Desktop / laptop: fixed layout, percentage widths, never scrolls */}
          <table className="hidden lg:table w-full table-fixed text-left">
            <thead className="bg-gray-50">
              <tr>
                <th className={`${th} w-[29%] 2xl:w-[24%]`}>Company</th>
                <th className={`${th} w-[18%] 2xl:w-[16%]`}>Contact</th>
                <th className={`${th} hidden 2xl:table-cell 2xl:w-[12%]`}>
                  Type
                </th>
                <th className={`${th} w-[16%] 2xl:w-[14%]`}>Services</th>
                <th className={`${th} w-[26%] 2xl:w-[24%]`}>Trial Period</th>
                <th className={`${th} w-[11%] 2xl:w-[10%] text-center`}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visible.map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-gray-50/70 transition-colors align-middle"
                >
                  <td className="px-4 py-3.5">
                    <CompanyCell row={row} />
                  </td>
                  <td className="px-4 py-3.5">
                    <ContactCell row={row} />
                  </td>
                  <td className="px-4 py-3.5 hidden 2xl:table-cell">
                    <p
                      className="text-xs text-gray-800 truncate"
                      title={row.type}
                    >
                      {row.type}
                    </p>
                    <p className="text-[11px] text-gray-500 truncate">
                      {row.country}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <ServiceChips names={row.serviceNames} />
                  </td>
                  <td className="px-4 py-3.5">
                    <TrialProgress row={row} />
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    <TrialStatusBadge status={row.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Tablet / mobile: stacked rows */}
          <ul className="lg:hidden divide-y divide-gray-100">
            {visible.map((row) => (
              <li key={row.id} className="p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <CompanyCell row={row} />
                  </div>
                  <TrialStatusBadge status={row.status} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ContactCell row={row} />
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-gray-400 mb-1">
                      Services
                    </p>
                    <ServiceChips names={row.serviceNames} />
                  </div>
                </div>

                <TrialProgress row={row} />
              </li>
            ))}
          </ul>

          <Pagination
            page={page}
            totalPages={totalPages}
            total={data.length}
            pageSize={ROWS_PER_PAGE}
            onChange={setPage}
          />
        </div>
      )}
    </div>
  );
}

export default TrialsTab;
