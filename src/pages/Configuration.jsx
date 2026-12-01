import React, {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import MasterDataTab from "../components/configpage/MasterDataTab"; // adjust path if needed
import DeleteConfirmModal from "../components/modals/DeleteConfirmModal"; // adjust path if needed
import AddClientModal from "../components/modals/AddClientModal"; // adjust path if needed
import {
  UniversalTable,
  SearchBox,
  statusPill,
  companyCell,
} from "../components/dashboard/CompaniesTab"; // adjust path to where CompaniesTab lives
import {
  getActiveTenants,
  deleteTenantSubscription,
} from "../services/SubscriptionService"; // adjust path if needed
import { showSuccess, showError } from "../utils/toest"; // adjust path if needed

/* ------------------------------------------------------------------ */
/*  MOCK DATA (Teqbae tab only)                                       */
/* ------------------------------------------------------------------ */

const TEQBAE_PROFILE = [
  { label: "Legal Name", value: "Teqbae Technologies Pvt Ltd" },
  { label: "Registration No.", value: "U72900KL2020PTC000000" },
  { label: "Support Email", value: "support@teqbae.com" },
  { label: "Contact Number", value: "+91 00000 00000" },
  { label: "Time Zone", value: "Asia/Kolkata (IST, UTC+05:30)" },
  { label: "Default Currency", value: "INR (₹)" },
];

const TEQBAE_MODULES = [
  {
    id: 1,
    name: "HRMS",
    description: "Employee records, leave and performance",
    version: "v3.2.1",
    clients: 2,
    enabled: true,
  },
  {
    id: 2,
    name: "CRM",
    description: "Lead, pipeline and customer management",
    version: "v1.9.2",
    clients: 1,
    enabled: false,
  },
];

/* ------------------------------------------------------------------ */
/*  PAYMENT FORM OPTIONS (replace with real ids / load from your APIs) */
/*  Any list left empty makes the modal show a plain id input.        */
/* ------------------------------------------------------------------ */

const PAYMENT_OPTIONS = {
  plans: [{ value: 1, label: "Basic" }],
  billingPeriods: [{ value: 1, label: "Monthly" }],
  services: [
    { value: 1, label: "HRMS" },
    { value: 2, label: "CRM" },
  ],
  countries: [{ value: 101, label: "India" }],
  organisationTypes: [{ value: 1, label: "Private Limited" }],
};

/* ------------------------------------------------------------------ */
/*  SHARED PIECES (same look as CompaniesTab / EnquiriesTab)          */
/* ------------------------------------------------------------------ */

const initials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

/** Enabled / Disabled pill, same shape as statusPill */
const modulePill = (enabled) => (
  <span
    className={`px-3 py-1 rounded-full text-[12px] font-medium capitalize ${
      enabled ? "bg-green-100 text-green-600" : "bg-gray-100 text-gray-600"
    }`}
  >
    {enabled ? "enabled" : "disabled"}
  </span>
);

/** Filter dropdown, same look as the Enquiries payment filter */
function FilterSelect({ value, onChange, options, title }) {
  return (
    <div className="relative w-full sm:w-[140px]">
      <select
        value={value}
        title={title}
        onChange={(e) => onChange(e.target.value)}
        style={{ colorScheme: "light" }}
        className="w-full appearance-none pl-3 pr-9 py-2 text-xs text-gray-800 bg-white border border-gray-200 rounded-lg shadow-sm cursor-pointer focus:outline-none focus:border-gray-800 focus:ring-1 focus:ring-gray-800 transition-colors"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon
        icon="solar:alt-arrow-down-outline"
        className="w-4 h-4 text-gray-700 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
      />
    </div>
  );
}

function IconButton({ icon, label, onClick }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-black transition-colors"
    >
      <Icon icon={icon} className="w-[18px] h-[18px]" />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  ACTION MENU (three horizontal dots -> Update / Delete)            */
/*  Fixed positioning so the table's overflow doesn't clip it.        */
/* ------------------------------------------------------------------ */

function ActionMenu({ onUpdate, onDelete }) {
  const [pos, setPos] = useState(null); // { top, right } or null when closed
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  const close = useCallback(() => setPos(null), []);

  const toggle = (e) => {
    e.stopPropagation();
    if (pos) return close();
    const rect = btnRef.current.getBoundingClientRect();
    setPos({
      top: rect.bottom + 4,
      right: window.innerWidth - rect.right,
    });
  };

  useEffect(() => {
    if (!pos) return undefined;
    const onDocClick = (e) => {
      if (
        menuRef.current?.contains(e.target) ||
        btnRef.current?.contains(e.target)
      )
        return;
      close();
    };
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos, close]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title="More actions"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={toggle}
        className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-black transition-colors"
      >
        <Icon icon="mdi:dots-horizontal" className="w-[18px] h-[18px]" />
      </button>

      {pos && (
        <div
          ref={menuRef}
          role="menu"
          style={{ position: "fixed", top: pos.top, right: pos.right }}
          className="z-[80] w-40 bg-white border border-gray-100 rounded-lg shadow-lg py-1 text-xs text-left"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onUpdate();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left text-gray-700 hover:bg-gray-50"
          >
            <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
            Update
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onDelete();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50"
          >
            <Icon icon="mdi:trash-can-outline" className="w-4 h-4" />
            Delete
          </button>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  TAB 1: CLIENTS (data from company GET API)                        */
/* ------------------------------------------------------------------ */

const capitalize = (s = "") =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "Active";

const mapApiTenantToClient = (t) => ({
  id: t.company_id,
  name: t.company_name || "—",
  email: t.email || "—",
  contact: t.contact_person || "—",
  phone: t.phone_number || "—",
  organisationType: t.organisation_type || "—",
  status: capitalize(t.status || "ACTIVE"),
  raw: t,
});

function ClientsTab() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const [deleteRequest, setDeleteRequest] = useState(null);
  const [editingClient, setEditingClient] = useState(null);
  const [showAdd, setShowAdd] = useState(false); // Add Client (make payment) modal

  const fetchClients = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getActiveTenants();
      const list = Array.isArray(res) ? res : res?.data || [];
      setClients(list.map(mapApiTenantToClient));
    } catch (err) {
      console.error("Failed to fetch companies:", err);
      setError("Failed to load clients. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  /* ---------- Delete (uses deleteTenantSubscription endpoint) ---------- */
  const promptDelete = (row) => {
    setDeleteRequest({
      singular: "Client",
      name: row.name,
      onConfirm: async () => {
        try {
          await deleteTenantSubscription(row.id);
          setClients((prev) => prev.filter((c) => c.id !== row.id));
          showSuccess(`Client "${row.name}" deleted successfully`);
          return true; // closes DeleteConfirmModal
        } catch (err) {
          console.error("Failed to delete client:", err);
          showError(
            err?.message || "Failed to delete client. Please try again.",
          );
          return false; // keeps modal open
        }
      },
    });
  };

  /* ---------- Update ---------- */
  const saveUpdate = (updated) => {
    // TODO: call your update endpoint here, e.g.
    // await updateTenant(updated.id, { ...payload });
    setClients((prev) =>
      prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)),
    );
    showSuccess(`Client "${updated.name}" updated`);
    setEditingClient(null);
  };

  const statusOptions = useMemo(
    () => [
      { value: "All", label: "All statuses" },
      ...Array.from(new Set(clients.map((c) => c.status))).map((s) => ({
        value: s,
        label: s,
      })),
    ],
    [clients],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter(
      (c) =>
        (statusFilter === "All" || c.status === statusFilter) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.contact.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.organisationType.toLowerCase().includes(q)),
    );
  }, [clients, search, statusFilter]);

  const columns = [
    {
      label: "Client",
      key: "name",
      width: 230,
      align: "left",
      render: (v) => companyCell(v),
    },
    { label: "Contact Person", key: "contact", width: 160, align: "center" },
    { label: "Email", key: "email", width: 230, align: "center" },
    { label: "Phone", key: "phone", width: 140, align: "center" },
    {
      label: "Organization Type",
      key: "organisationType",
      width: 180,
      align: "center",
    },
    {
      label: "Status",
      key: "status",
      width: 110,
      align: "center",
      render: (v) => statusPill(v),
    },
    {
      label: "Actions",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <div className="flex items-center justify-center">
          <ActionMenu
            onUpdate={() => setEditingClient(row)}
            onDelete={() => promptDelete(row)}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="flex-1 grid grid-cols-1 gap-4 px-4 pb-4 bg-[#f9fafb] rounded-xl w-full mx-auto font-[Poppins]">
      {/* Title & filters */}
      <div className="flex flex-col xl:flex-row xl:justify-between xl:items-center gap-3 pt-2 min-w-0">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900">Clients</h2>
          <p className="text-[11px] text-gray-500">
            Manage client organizations and their subscriptions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <FilterSelect
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusOptions}
            title="Status"
          />
          <SearchBox value={search} onChange={setSearch} />
          <button
            type="button"
            onClick={fetchClients}
            className="p-2 border border-gray-200 bg-white hover:bg-gray-50 rounded-lg text-gray-700 transition-colors shadow-sm"
            title="Refresh list"
          >
            <Icon
              icon="mdi:refresh"
              className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
            />
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs rounded-lg bg-black text-white hover:bg-gray-800 transition-colors shadow-sm"
          >
            <Icon icon="mdi:plus" className="w-4 h-4" />
            Add Client
          </button>
        </div>
      </div>

      {/* Table & States */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-12 bg-white rounded-lg shadow-sm border border-gray-100">
          <Icon
            icon="eos-icons:loading"
            className="w-6 h-6 animate-spin text-gray-500 mb-2"
          />
          <p className="text-xs text-gray-500">Loading clients...</p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center p-8 bg-white rounded-lg shadow-sm border border-red-100">
          <p className="text-xs text-red-500 mb-3">{error}</p>
          <button
            onClick={fetchClients}
            className="px-3.5 py-1.5 text-xs bg-black text-white rounded-lg hover:bg-gray-800 transition-colors"
          >
            Retry
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-8 sm:p-12 text-center bg-white rounded-lg shadow-sm border border-gray-100">
          <Icon
            icon="solar:document-text-linear"
            className="w-8 h-8 text-gray-400 mx-auto mb-2"
          />
          <p className="text-xs text-gray-500">
            {search || statusFilter !== "All"
              ? "No clients match your filters."
              : "No clients found."}
          </p>
        </div>
      ) : (
        <UniversalTable
          columns={columns}
          data={rows}
          rowsPerPage={8}
          className="rounded-lg shadow-sm bg-white"
        />
      )}

      {/* Add client (make payment) modal */}
      {showAdd && (
        <AddClientModal
          options={PAYMENT_OPTIONS}
          onClose={() => setShowAdd(false)}
          onSuccess={fetchClients}
        />
      )}

      {/* Update modal */}
      {editingClient && (
        <EditClientModal
          client={editingClient}
          onClose={() => setEditingClient(null)}
          onSave={saveUpdate}
        />
      )}

      {/* Delete confirmation */}
      {deleteRequest && (
        <DeleteConfirmModal
          request={deleteRequest}
          onClose={() => setDeleteRequest(null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  UPDATE CLIENT MODAL (same look as Add Client / Make Payment)      */
/* ------------------------------------------------------------------ */

const fieldCls =
  "w-full px-3.5 py-2.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:border-black focus:ring-4 focus:ring-black/5 disabled:opacity-50 transition-shadow";

function EditClientModal({ client, onClose, onSave }) {
  const [visible, setVisible] = useState(false);
  const [form, setForm] = useState({
    name: client.name === "—" ? "" : client.name,
    email: client.email === "—" ? "" : client.email,
    contact: client.contact === "—" ? "" : client.contact,
    phone: client.phone === "—" ? "" : client.phone,
    organisationType:
      client.organisationType === "—" ? "" : client.organisationType,
  });

  const close = useCallback(() => {
    setVisible(false);
    setTimeout(onClose, 160);
  }, [onClose]);

  // Enter animation + lock page scroll
  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = prev;
    };
  }, []);

  // Escape closes
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const fields = [
    ["name", "Company name"],
    ["email", "Email"],
    ["contact", "Contact person"],
    ["phone", "Phone"],
    ["organisationType", "Organization type"],
  ];

  return createPortal(
    <div
      className={`poppins-root font-sans font-normal fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-client-title"
        className={`w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden transform transition-all duration-200 ${
          visible
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 translate-y-3 scale-95"
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0 shadow-sm">
              <Icon icon="mdi:pencil-outline" className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="edit-client-title"
                className="text-lg font-normal text-gray-900"
              >
                Update client
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Edit the client's details.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="p-1.5 -mr-1.5 rounded-full hover:bg-gray-100 transition-colors"
          >
            <Icon
              icon="heroicons:x-mark-20-solid"
              className="w-5 h-5 text-gray-400"
            />
          </button>
        </div>

        <div className="px-6 pb-2 flex flex-col gap-4 max-h-[60vh] overflow-y-auto">
          {fields.map(([key, label]) => (
            <div key={key} className="flex flex-col gap-1.5">
              <label className="text-xs font-normal text-gray-700">
                {label}
              </label>
              <input
                type="text"
                value={form[key]}
                onChange={set(key)}
                autoComplete="off"
                className={fieldCls}
              />
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-6 py-4 mt-2 bg-gray-50 border-t border-gray-100">
          <button
            type="button"
            onClick={close}
            className="px-4 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-100 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave({ id: client.id, ...form })}
            className="px-4 py-2 text-sm rounded-lg bg-black text-white hover:bg-gray-800 transition-colors"
          >
            Save changes
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/*  TAB 2: TEQBAE (OUR COMPANY)                                       */
/* ------------------------------------------------------------------ */

function TeqbaeTab() {
  const [modules, setModules] = useState(TEQBAE_MODULES);
  const [isConfiguring, setIsConfiguring] = useState(false);

  const toggleModule = (id) =>
    setModules((list) =>
      list.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m)),
    );

  const columns = [
    {
      label: "Module",
      key: "name",
      width: 260,
      align: "left",
      render: (v, row) => (
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-black text-white text-[11px] font-medium flex items-center justify-center shrink-0">
            {initials(v)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-medium text-gray-900">{v}</p>
            <p className="text-[11px] text-gray-500 truncate">
              {row.description}
            </p>
          </div>
        </div>
      ),
    },
    { label: "Version", key: "version", width: 110, align: "center" },
    { label: "Active Clients", key: "clients", width: 130, align: "center" },
    {
      label: "Status",
      key: "enabled",
      width: 110,
      align: "center",
      render: (v) => modulePill(v),
    },
    {
      label: "Assignable",
      key: "toggle",
      width: 110,
      align: "center",
      render: (_, row) => (
        <div className="flex items-center justify-center">
          <button
            type="button"
            role="switch"
            aria-checked={row.enabled}
            aria-label={`Toggle ${row.name}`}
            onClick={() => toggleModule(row.id)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
              row.enabled ? "bg-black" : "bg-gray-300"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                row.enabled ? "translate-x-[18px]" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
      ),
    },
    {
      label: "Actions",
      key: "actions",
      width: 80,
      align: "center",
      render: () => (
        <div className="flex items-center justify-center">
          <IconButton icon="mdi:cog-outline" label="Configure module" />
        </div>
      ),
    },
  ];

  if (isConfiguring) {
    return <MasterDataTab onCancel={() => setIsConfiguring(false)} />;
  }

  return (
    <div className="flex-1 grid grid-cols-1 gap-4 px-4 pb-4 bg-[#f9fafb] rounded-xl w-full mx-auto font-[Poppins]">
      {/* Company profile */}
      <div className="bg-white border border-gray-100 rounded-lg shadow-sm mt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-black text-white text-[11px] font-medium flex items-center justify-center">
              TB
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900">
                Company Profile
              </h2>
              <p className="text-[11px] text-gray-500">
                Teqbae corporate details and platform defaults
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsConfiguring(true)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs border border-gray-200 bg-white hover:bg-gray-50 rounded-lg text-gray-700 transition-colors shadow-sm"
            >
              <Icon icon="mdi:cog-outline" className="w-4 h-4" />
              Configure
            </button>
            <button
              type="button"
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs border border-gray-200 bg-white hover:bg-gray-50 rounded-lg text-gray-700 transition-colors shadow-sm"
            >
              <Icon icon="mdi:pencil-outline" className="w-4 h-4" />
              Edit Details
            </button>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 p-5">
          {TEQBAE_PROFILE.map((item) => (
            <div key={item.label}>
              <dt className="text-[11px] text-gray-500">{item.label}</dt>
              <dd className="text-xs text-gray-900 mt-1">{item.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Modules */}
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-gray-900">
          Product Modules
        </h2>
        <p className="text-[11px] text-gray-500">
          Control which modules can be assigned to clients
        </p>
      </div>
      <UniversalTable
        columns={columns}
        data={modules}
        rowsPerPage={8}
        className="rounded-lg shadow-sm bg-white"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  PAGE (sidebar + header come from MainLayout)                      */
/* ------------------------------------------------------------------ */

const TABS = [
  { label: "Clients", key: "clients" },
  { label: "Teqbae", key: "teqbae" },
];

function Configuration() {
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = localStorage.getItem("configurationActiveTab");
      return TABS.some((t) => t.key === saved) ? saved : "clients";
    } catch {
      return "clients";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("configurationActiveTab", activeTab);
    } catch {
      /* ignore */
    }
  }, [activeTab]);

  return (
    <>
      <section className="bg-white mt-4 sm:mt-6 w-full px-4 sm:px-6">
        <div className="border-b  border-gray-300 flex flex-wrap gap-4 sm:gap-6 pt-4 text-sm">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`pb-2 whitespace-nowrap transition-all ${
                activeTab === tab.key
                  ? "border-b-2 border-black text-black"
                  : "text-[#AFAFAF]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <div className="mt-6 mb-8 w-full">
        {activeTab === "clients" && <ClientsTab />}
        {activeTab === "teqbae" && <TeqbaeTab />}
      </div>
    </>
  );
}

export default Configuration;
