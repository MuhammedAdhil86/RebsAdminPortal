import React, { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import { UniversalTable, SearchBox } from "../dashboard/CompaniesTab";
import DeleteConfirmModal from "../modals/DeleteConfirmModal"; // adjust path as needed
import { getEnquiries, deleteEnquiry } from "../../services/Enquiries";
import { showSuccess, showError } from "../../utils/toest";
import { makePayment } from "../../services/PaymentService"; // adjust path
import {
  getSubscriptionPlans,
  getServices,
  getBillingPeriods, // adjust to your MasterService export name
} from "../../services/MasterService"; // adjust path
import ExcelJS from "exceljs";
import {
  titleStyle,
  headerStyle,
  textCellStyle,
  centerCellStyle,
} from "../../helpers/excelStyles"; // adjust path to where your styles file lives

/* ------------------------------------------------------------------ */
/*  HELPERS                                                           */
/* ------------------------------------------------------------------ */

// Local-date formatter (avoids UTC shift, e.g. IST) -> YYYY-MM-DD
const fmtDate = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// Default range: 1st of current month -> today
const getDefaultRange = () => {
  const now = new Date();
  return {
    from: fmtDate(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: fmtDate(now),
  };
};

// ISO timestamp -> "02 Nov 2026" (local time, date only)
const fmtDateOnly = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// ISO timestamp -> "22 Nov 2026, 09:14 PM" (local time)
const fmtDateTime = (iso) => {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

// Flatten one API enquiry into the shape the table columns use
const toRow = (e) => ({
  id: e.id,
  name: e.contact_person || "-",
  company: e.name || "-",
  email: e.email || "-",
  phone: e.phone_number || "-",
  type: e.organisation_type || "-",
  country: e.country || "-",
  address: e.address || "-",
  pan: e.pan || "-",
  website: e.website || "-",
  createdDate: fmtDateOnly(e.created_at),
  createdAt: fmtDateTime(e.created_at),
  updatedAt: fmtDateTime(e.updated_at),
  serviceList: Array.isArray(e.services) ? e.services.map((s) => s.name) : [],
  // keep id + name so the Make Payment modal can pre-select them
  serviceItems: Array.isArray(e.services)
    ? e.services.map((s) => ({ id: s.id, name: s.name }))
    : [],
  services: Array.isArray(e.services)
    ? e.services.map((s) => s.name).join(", ") || "-"
    : "-",
});

// Excel export using the shared styles (includes every detail field)
const exportToExcel = async (rows, from, to) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Enquiries");

  const wrapText = {
    ...textCellStyle.alignment,
    wrapText: true,
  };

  const headers = [
    {
      header: "CREATED AT",
      key: "createdAt",
      width: 24,
      style: centerCellStyle,
    },
    { header: "COMPANY", key: "company", width: 30, style: textCellStyle },
    { header: "CONTACT PERSON", key: "name", width: 24, style: textCellStyle },
    { header: "EMAIL", key: "email", width: 32, style: textCellStyle },
    { header: "PHONE NUMBER", key: "phone", width: 18, style: centerCellStyle },
    { header: "TYPE", key: "type", width: 18, style: centerCellStyle },
    { header: "SERVICES", key: "services", width: 24, style: textCellStyle },
    { header: "COUNTRY", key: "country", width: 14, style: centerCellStyle },
    {
      header: "ADDRESS",
      key: "address",
      width: 48,
      style: { ...textCellStyle, alignment: wrapText },
    },
    { header: "PAN", key: "pan", width: 16, style: centerCellStyle },
    { header: "WEBSITE", key: "website", width: 28, style: textCellStyle },
    {
      header: "UPDATED AT",
      key: "updatedAt",
      width: 24,
      style: centerCellStyle,
    },
  ];
  const colCount = headers.length;

  // Row 1: title
  sheet.mergeCells(1, 1, 1, colCount);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = "ENQUIRIES REPORT";
  titleCell.font = titleStyle.font;
  titleCell.alignment = titleStyle.alignment;

  // Row 2: filters used
  sheet.mergeCells(2, 1, 2, colCount);
  const rangeCell = sheet.getCell(2, 1);
  rangeCell.value = `From: ${from}    To: ${to}`;
  rangeCell.alignment = titleStyle.alignment;

  // Row 4: headers
  const headerRowIdx = 4;
  headers.forEach((h, i) => {
    const cell = sheet.getCell(headerRowIdx, i + 1);
    cell.value = h.header;
    cell.font = headerStyle.font;
    cell.alignment = headerStyle.alignment;
    cell.fill = headerStyle.fill;
    cell.border = headerStyle.border;
    sheet.getColumn(i + 1).width = h.width;
  });

  // Data rows
  rows.forEach((r, idx) => {
    headers.forEach((h, i) => {
      const cell = sheet.getCell(headerRowIdx + 1 + idx, i + 1);
      cell.value = r[h.key];
      cell.alignment = h.style.alignment;
      cell.border = h.style.border;
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `enquiries_${from}_to_${to}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
};

/* ------------------------------------------------------------------ */
/*  DATE FIELD  (same look as the search field, calendar icon on right) */
/* ------------------------------------------------------------------ */

function DateField({ value, onChange, min, max, title }) {
  const inputRef = useRef(null);

  // Open the native calendar when anywhere in the field is clicked
  const openPicker = () => {
    const el = inputRef.current;
    if (el && typeof el.showPicker === "function") {
      try {
        el.showPicker();
      } catch {
        /* some browsers block showPicker outside user gestures */
      }
    }
  };

  return (
    <div className="relative flex-1 min-w-[112px] sm:flex-none sm:w-[124px]">
      <input
        ref={inputRef}
        type="date"
        value={value}
        min={min}
        max={max}
        title={title}
        onClick={openPicker}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        style={{ colorScheme: "light", accentColor: "#000" }}
        className="w-full pl-2.5 pr-7 py-2 text-xs text-gray-800 bg-white border border-gray-200 rounded-lg shadow-sm cursor-pointer focus:outline-none focus:border-gray-800 focus:ring-1 focus:ring-gray-800 transition-colors [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
      />
      <Icon
        icon="solar:calendar-outline"
        className="w-3.5 h-3.5 text-gray-700 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  ACTION MENU (three horizontal dots -> Make Payment / Delete)      */
/*  Fixed positioning so the table's overflow doesn't clip it.        */
/* ------------------------------------------------------------------ */

function ActionMenu({ items }) {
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
          {items
            .filter((item) => !item.hidden)
            .map((item) => (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  item.onClick();
                }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-left ${
                  item.danger
                    ? "text-red-600 hover:bg-red-50"
                    : "text-gray-700 hover:bg-gray-50"
                }`}
              >
                <Icon icon={item.icon} className="w-4 h-4" />
                {item.label}
              </button>
            ))}
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  MAKE PAYMENT MODAL (enquiry tenants only, defined in this file)   */
/*  POST /tenant/enquiry/make-payment                                 */
/* ------------------------------------------------------------------ */

const SILENT = { silent: true };
const toList = (res) => (Array.isArray(res) ? res : res?.data || []);
const EMPTY_EXT = { service_id: "", additional_users: "" };

const fieldCls = (err) =>
  `w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white focus:outline-none focus:border-black focus:ring-4 focus:ring-black/5 disabled:opacity-50 transition-shadow ${
    err ? "border-red-400" : "border-gray-200"
  }`;

function FieldLabel({ text, required }) {
  return (
    <label className="text-xs font-normal text-gray-700">
      {text}
      {required && <span className="text-red-500"> *</span>}
    </label>
  );
}

function FieldError({ message }) {
  return message ? <p className="text-xs text-red-600">{message}</p> : null;
}

/** Select with a custom chevron, centred with a 12px right gap */
function ModalSelect({ error, className = "", children, ...props }) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <select
        {...props}
        className={`${fieldCls(error)} appearance-none pr-10 cursor-pointer`}
      >
        {children}
      </select>
      <Icon
        icon="mdi:chevron-down"
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500"
      />
    </div>
  );
}

// `services` = the enquiry's own services: [{ id, name }]
function MakePaymentModal({ email, services = [], onClose, onSuccess }) {
  const [values, setValues] = useState(() => ({
    plan_id: "",
    billing_period_id: "",
    payment_ref_no: "",
    service_extensions: [{ ...EMPTY_EXT }],
  }));
  // Toggle starts OFF; enquiry services are loaded when it is switched ON
  const [extEnabled, setExtEnabled] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [visible, setVisible] = useState(false);
  const [lookups, setLookups] = useState({
    plans: [],
    billingPeriods: [],
    services: [],
  });

  const close = useCallback(() => {
    if (submitting) return;
    setVisible(false);
    setTimeout(onClose, 160);
  }, [submitting, onClose]);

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

  // Dropdown data: plans, billing periods, services
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [plansRes, periodsRes, servicesRes] = await Promise.all([
          getSubscriptionPlans(SILENT),
          getBillingPeriods(SILENT),
          getServices(SILENT),
        ]);
        if (cancelled) return;
        setLookups({
          plans: toList(plansRes).map((p) => ({
            value: p.id,
            label: `${p.name || p.title}${p.code ? ` (${p.code})` : ""}`,
          })),
          billingPeriods: toList(periodsRes).map((b) => ({
            value: b.id,
            label: b.name || b.code,
          })),
          services: toList(servicesRes).map((svc) => ({
            value: svc.id,
            label: svc.name || svc.service_name,
          })),
        });
      } catch (err) {
        console.error("Failed to load payment lookups:", err);
        showError("Failed to load plans / services");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: "" }));
  };

  const setExt = (i, key, val) =>
    setValues((v) => ({
      ...v,
      service_extensions: v.service_extensions.map((r, idx) =>
        idx === i ? { ...r, [key]: val } : r,
      ),
    }));
  const addExt = () =>
    setValues((v) => ({
      ...v,
      service_extensions: [...v.service_extensions, { ...EMPTY_EXT }],
    }));
  const removeExt = (i) =>
    setValues((v) => ({
      ...v,
      service_extensions: v.service_extensions.filter((_, idx) => idx !== i),
    }));
  const toggleExt = () => {
    const turningOn = !extEnabled;
    setExtEnabled(turningOn);
    setErrors((e) => ({ ...e, service_extensions: "" }));

    if (turningOn) {
      // Take the services from the enquiry when the toggle is switched ON
      setValues((v) => ({
        ...v,
        service_extensions: services.length
          ? services.map((s) => ({ service_id: s.id, additional_users: "0" }))
          : [{ ...EMPTY_EXT }],
      }));
    }
  };

  const validate = () => {
    const e = {};
    if (!values.plan_id) e.plan_id = "Select a plan.";
    if (!values.billing_period_id)
      e.billing_period_id = "Select a billing period.";
    if (!values.payment_ref_no.trim())
      e.payment_ref_no = "Enter the payment reference number.";

    const badExt =
      extEnabled &&
      values.service_extensions.some(
        (r) =>
          r.service_id === "" ||
          r.additional_users === "" ||
          Number(r.additional_users) < 0,
      );
    if (badExt)
      e.service_extensions = "Select a service and users for every row.";
    return e;
  };

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await makePayment(
        {
          email,
          plan_id: values.plan_id,
          billing_period_id: values.billing_period_id,
          payment_ref_no: values.payment_ref_no.trim(),
          // toggle off -> []
          service_extensions: extEnabled ? values.service_extensions : [],
        },
        { isDirect: false },
      );
      showSuccess("Payment recorded successfully.");
      onSuccess?.();
      setVisible(false);
      setTimeout(onClose, 160);
    } catch (err) {
      showError(err?.message || "Payment failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const pick = (name, label, list) => (
    <div className="flex flex-col gap-1.5">
      <FieldLabel text={label} required />
      {list.length > 0 ? (
        <ModalSelect
          value={values[name]}
          disabled={submitting}
          error={errors[name]}
          onChange={(e) => set(name, e.target.value)}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {list.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </ModalSelect>
      ) : (
        <input
          type="number"
          min="0"
          value={values[name]}
          disabled={submitting}
          placeholder="Enter id"
          onChange={(e) => set(name, e.target.value)}
          className={fieldCls(errors[name])}
        />
      )}
      <FieldError message={errors[name]} />
    </div>
  );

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
        aria-labelledby="make-payment-title"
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
              <Icon icon="mdi:credit-card-outline" className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="make-payment-title"
                className="text-lg font-normal text-gray-900"
              >
                Make payment
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Record a manual payment for this enquiry.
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

        <form onSubmit={handleSubmit} noValidate>
          <div className="px-6 pb-2 flex flex-col gap-4 max-h-[60vh] overflow-y-auto">
            {/* Email (locked) */}
            <div className="flex flex-col gap-1.5">
              <FieldLabel text="Tenant email" />
              <input
                type="email"
                value={email}
                disabled
                readOnly
                className={fieldCls(false)}
              />
            </div>

            {pick("plan_id", "Plan", lookups.plans)}
            {pick(
              "billing_period_id",
              "Billing period",
              lookups.billingPeriods,
            )}

            <div className="flex flex-col gap-1.5">
              <FieldLabel text="Payment reference no." required />
              <input
                type="text"
                value={values.payment_ref_no}
                disabled={submitting}
                placeholder="MANUAL-PAY-2026-001"
                autoComplete="off"
                onChange={(e) => set("payment_ref_no", e.target.value)}
                className={fieldCls(errors.payment_ref_no)}
              />
              <FieldError message={errors.payment_ref_no} />
            </div>

            {/* Service extensions (toggle) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div>
                  <FieldLabel text="Service extensions" />
                  <p className="text-[11px] text-gray-400">
                    {extEnabled
                      ? "Add additional users per service."
                      : "Off: sent as an empty list."}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {extEnabled && (
                    <button
                      type="button"
                      onClick={addExt}
                      disabled={submitting}
                      className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-black"
                    >
                      <Icon icon="mdi:plus" className="w-4 h-4" /> Add
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={extEnabled}
                    aria-label="Toggle service extensions"
                    disabled={submitting}
                    onClick={toggleExt}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 ${
                      extEnabled ? "bg-black" : "bg-gray-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        extEnabled ? "translate-x-[18px]" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {extEnabled &&
                values.service_extensions.map((row, i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-3 p-3 border border-gray-200 rounded-xl bg-gray-50/60"
                  >
                    {/* Row header */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-700">
                        Service {i + 1}
                      </span>
                      {values.service_extensions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeExt(i)}
                          disabled={submitting}
                          aria-label={`Remove service ${i + 1}`}
                          className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-600"
                        >
                          <Icon
                            icon="mdi:trash-can-outline"
                            className="w-4 h-4"
                          />
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Service (own full-width row) */}
                    <div className="flex flex-col gap-1.5">
                      <FieldLabel text="Service" />
                      {lookups.services.length > 0 ? (
                        <ModalSelect
                          value={row.service_id}
                          disabled={submitting}
                          onChange={(e) =>
                            setExt(i, "service_id", e.target.value)
                          }
                        >
                          <option value="">Select service</option>
                          {lookups.services.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </ModalSelect>
                      ) : (
                        <input
                          type="number"
                          min="0"
                          placeholder="Service id"
                          value={row.service_id}
                          disabled={submitting}
                          onChange={(e) =>
                            setExt(i, "service_id", e.target.value)
                          }
                          className={fieldCls(false)}
                        />
                      )}
                    </div>

                    {/* Additional users (own full-width row) */}
                    <div className="flex flex-col gap-1.5">
                      <FieldLabel text="Additional users" />
                      <input
                        type="number"
                        min="0"
                        placeholder="e.g. 12"
                        value={row.additional_users}
                        disabled={submitting}
                        onChange={(e) =>
                          setExt(i, "additional_users", e.target.value)
                        }
                        className={fieldCls(false)}
                      />
                    </div>
                  </div>
                ))}
              <FieldError message={errors.service_extensions} />
            </div>
          </div>

          {/* Footer */}
          <div className="flex justify-end gap-2 px-6 py-4 mt-2 bg-gray-50 border-t border-gray-100">
            <button
              type="button"
              onClick={close}
              disabled={submitting}
              className="px-4 py-2 text-sm rounded-lg border border-gray-200 bg-white hover:bg-gray-100 transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm rounded-lg bg-black text-white hover:bg-gray-800 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting && (
                <Icon icon="mdi:loading" className="w-4 h-4 animate-spin" />
              )}
              Make payment
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/*  ENQUIRIES TAB                                                     */
/* ------------------------------------------------------------------ */

function EnquiriesTab() {
  const defaults = getDefaultRange();

  const [search, setSearch] = useState("");
  const [enquiries, setEnquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [serviceFilter] = useState(null); // null = all
  const [fromDate, setFromDate] = useState(defaults.from);
  const [toDate, setToDate] = useState(defaults.to);
  const [exporting, setExporting] = useState(false);

  // Delete modal request object: { singular, name, onConfirm } | null
  const [deleteRequest, setDeleteRequest] = useState(null);

  // Row whose payment is being recorded (opens the Make Payment modal)
  const [paymentRow, setPaymentRow] = useState(null);

  const loadEnquiries = useCallback(async () => {
    setLoading(true);
    try {
      // Sends: ?from=YYYY-MM-DD&to=YYYY-MM-DD
      const res = await getEnquiries({ from: fromDate, to: toDate });
      const list = Array.isArray(res) ? res : res?.items || res?.data || [];

      setEnquiries(list.map(toRow));
    } catch {
      setEnquiries([]);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadEnquiries();
  }, [loadEnquiries]);

  // Triggers the DeleteConfirmModal
  const promptDelete = (row) => {
    setDeleteRequest({
      singular: "Enquiry",
      name: row.company || row.name,
      onConfirm: async () => {
        try {
          await deleteEnquiry(row.id, { silent: true });

          setEnquiries((prev) => prev.filter((item) => item.id !== row.id));

          showSuccess(`Enquiry for "${row.company}" deleted successfully`);

          return true; // closes modal on success
        } catch (err) {
          console.error("Failed to delete enquiry:", err);

          showError(
            err?.message || "Failed to delete enquiry. Please try again.",
          );

          return false; // keeps modal open if failed
        }
      },
    });
  };

  const q = search.toLowerCase();

  // Columns that fit the screen without scrolling.
  // Full details (country, address, PAN, website, updated) are in the Excel export.
  const columns = [
    { label: "Date", key: "createdDate", width: 110, align: "center" },
    { label: "Company", key: "company", width: 170, align: "left" },
    { label: "Contact Person", key: "name", width: 140, align: "center" },
    { label: "Email", key: "email", width: 210, align: "center" },
    { label: "Phone Number", key: "phone", width: 130, align: "center" },
    { label: "Type", key: "type", width: 100, align: "center" },
    { label: "Services", key: "services", width: 110, align: "center" },
    {
      label: "Actions",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <div className="flex items-center justify-center">
          <ActionMenu
            items={[
              {
                key: "pay",
                label: "Make Payment",
                icon: "mdi:credit-card-outline",
                onClick: () => setPaymentRow(row),
              },
              {
                key: "delete",
                label: "Delete",
                icon: "mdi:trash-can-outline",
                danger: true,
                onClick: () => promptDelete(row),
              },
            ]}
          />
        </div>
      ),
    },
  ];

  const data = enquiries.filter(
    (r) =>
      (!serviceFilter || r.serviceList.includes(serviceFilter)) &&
      (r.name.toLowerCase().includes(q) ||
        r.company.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q) ||
        r.address.toLowerCase().includes(q) ||
        r.pan.toLowerCase().includes(q) ||
        r.website.toLowerCase().includes(q) ||
        r.createdDate.toLowerCase().includes(q) ||
        r.services.toLowerCase().includes(q)),
  );

  const handleExport = async () => {
    if (data.length === 0) {
      showError("No enquiries to export.");
      return;
    }
    setExporting(true);
    try {
      await exportToExcel(data, fromDate, toDate);
      showSuccess("Enquiries exported successfully");
    } catch (err) {
      console.error("Export failed:", err);
      showError("Failed to export enquiries.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 grid grid-cols-[minmax(0,1fr)] gap-4 px-3 sm:px-4 pb-4 bg-[#f9fafb] rounded-xl w-full max-w-full min-w-0 mx-auto overflow-hidden font-[Poppins]">
      {/* Title & filters */}
      <div className="flex flex-col xl:flex-row xl:justify-between xl:items-center gap-3 pt-2 min-w-0">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-gray-800">Enquiries</h3>
          <p className="text-[11px] text-gray-500 whitespace-nowrap truncate">
            Manage onboarding enquiries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Date range */}
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <DateField
              value={fromDate}
              max={toDate}
              onChange={setFromDate}
              title="From date"
            />
            <span className="text-xs text-gray-500">to</span>
            <DateField
              value={toDate}
              min={fromDate}
              onChange={setToDate}
              title="To date"
            />
          </div>

          {/* Search */}
          <div className="w-full sm:w-auto sm:flex-1 xl:flex-none min-w-[180px]">
            <SearchBox value={search} onChange={setSearch} />
          </div>

          {/* Export */}
          <button
            onClick={handleExport}
            disabled={exporting || loading}
            className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs border border-gray-200 bg-white hover:bg-gray-50 rounded-lg text-gray-700 transition-colors shadow-sm disabled:opacity-50 w-full sm:w-auto"
            title="Export to Excel"
          >
            <Icon
              icon={exporting ? "eos-icons:loading" : "mdi:microsoft-excel"}
              className={`w-4 h-4 ${exporting ? "animate-spin" : ""}`}
            />
            Export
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
          <p className="text-xs text-gray-500">Loading enquiries...</p>
        </div>
      ) : data.length === 0 ? (
        <div className="p-8 sm:p-12 text-center bg-white rounded-lg shadow-sm border border-gray-100">
          <Icon
            icon="mdi:clipboard-text-off-outline"
            className="w-8 h-8 text-gray-400 mx-auto mb-2"
          />
          <p className="text-xs text-gray-500">
            {search
              ? "No enquiries match your filters."
              : "No enquiries found."}
          </p>
        </div>
      ) : (
        <div className="w-full min-w-0 overflow-hidden rounded-lg">
          <UniversalTable
            columns={columns}
            data={data}
            rowsPerPage={8}
            className="rounded-lg shadow-sm bg-white"
          />
        </div>
      )}

      {/* Make Payment modal (defined above in this file) */}
      {paymentRow && (
        <MakePaymentModal
          email={paymentRow.email}
          services={paymentRow.serviceItems}
          onClose={() => setPaymentRow(null)}
          onSuccess={loadEnquiries}
        />
      )}

      {/* Standalone Portal Delete Confirm Modal */}
      {deleteRequest && (
        <DeleteConfirmModal
          request={deleteRequest}
          onClose={() => setDeleteRequest(null)}
        />
      )}
    </div>
  );
}

export default EnquiriesTab;
