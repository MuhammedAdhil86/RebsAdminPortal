import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@iconify/react";
import { toast } from "react-toastify";
import { makePayment } from "../../services/PaymentService"; // adjust path
import {
  getSubscriptionPlans,
  getServices,
  getBillingPeriods, // adjust to your MasterService export name
  getOrganisationTypes, // adjust to your MasterService export name
  getCountries, // GET /teqbae/country/list
} from "../../services/MasterService"; // adjust path

const SILENT = { silent: true };
const toList = (res) => (Array.isArray(res) ? res : res?.data || []);
// "101" -> 101 (leaves non-numeric values as they are)
const toNum = (v) => (v !== "" && !isNaN(Number(v)) ? Number(v) : v);

/**
 * Direct payment only.
 * Plans, billing periods and services are loaded inside the modal.
 * options = {
 *   countries: [{ value, label }],
 *   organisationTypes: [{ value, label }],
 * }
 * Any list left empty falls back to a plain number input (ids).
 */

const EMPTY_EXT = { service_id: "", additional_users: "" };

const INITIAL = {
  email: "",
  plan_id: "",
  billing_period_id: "",
  payment_ref_no: "",
  service_ids: [],
  service_extensions: [{ ...EMPTY_EXT }],
  name: "",
  phone_number: "",
  address: "",
  country: "",
  organisation_type: "",
  contact_person: "",
};

const inputCls = (err) =>
  `w-full px-3.5 py-2.5 text-sm border rounded-lg bg-white focus:outline-none focus:border-black focus:ring-4 focus:ring-black/5 disabled:opacity-50 transition-shadow ${
    err ? "border-red-400" : "border-gray-200"
  }`;

/* ------------------------------------------------------------------ */
/*  Small shared pieces (defined outside the modal so inputs keep     */
/*  focus while typing)                                               */
/* ------------------------------------------------------------------ */

function Label({ text, required }) {
  return (
    <label className="text-xs font-normal text-gray-700">
      {text}
      {required && <span className="text-red-500"> *</span>}
    </label>
  );
}

function Err({ message }) {
  return message ? <p className="text-xs text-red-600">{message}</p> : null;
}

/** Select with a custom chevron, vertically centred with 12px right gap */
function SelectBox({ error, className = "", children, ...props }) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <select
        {...props}
        className={`${inputCls(error)} appearance-none pr-10 cursor-pointer`}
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

function TextField({
  name,
  label,
  required,
  type = "text",
  placeholder,
  upper,
  value,
  error,
  disabled,
  onChange,
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label text={label} required={required} />
      <input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) =>
          onChange(name, upper ? e.target.value.toUpperCase() : e.target.value)
        }
        className={inputCls(error)}
      />
      <Err message={error} />
    </div>
  );
}

function PickField({
  name,
  label,
  required,
  list = [],
  value,
  error,
  disabled,
  onChange,
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label text={label} required={required} />
      {list.length > 0 ? (
        <SelectBox
          value={value}
          disabled={disabled}
          error={error}
          onChange={(e) => onChange(name, e.target.value)}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {list.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </SelectBox>
      ) : (
        <input
          type="number"
          min="0"
          value={value}
          disabled={disabled}
          placeholder="Enter id"
          onChange={(e) => onChange(name, e.target.value)}
          className={inputCls(error)}
        />
      )}
      <Err message={error} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Modal                                                             */
/* ------------------------------------------------------------------ */

export default function AddClientModal({ options = {}, onClose, onSuccess }) {
  const [values, setValues] = useState(INITIAL);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [extEnabled, setExtEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [lookups, setLookups] = useState({
    plans: [],
    billingPeriods: [],
    services: [],
    organisationTypes: [],
    countries: [],
  });

  const close = useCallback(() => {
    if (submitting) return;
    setVisible(false);
    setTimeout(onClose, 160);
  }, [submitting, onClose]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  // Load plans, billing periods and services for the dropdowns
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [plansRes, periodsRes, servicesRes, orgTypesRes, countriesRes] =
          await Promise.all([
            getSubscriptionPlans(SILENT),
            getBillingPeriods(SILENT),
            getServices(SILENT),
            getOrganisationTypes(SILENT),
            getCountries(SILENT),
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
          // Organisation types come from the Organisation Types master data
          organisationTypes: toList(orgTypesRes).map((t) => ({
            value: t.id,
            label: t.name,
          })),
          countries: toList(countriesRes).map((c) => ({
            value: c.id,
            label: c.name || c.country_name,
          })),
        });
      } catch (err) {
        console.error("Failed to load payment lookups:", err);
        toast.error("Failed to load plans / services / countries");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Loaded lists win; fall back to the `options` prop if a list came back empty
  const opts = {
    ...options,
    ...lookups,
    organisationTypes: lookups.organisationTypes.length
      ? lookups.organisationTypes
      : options.organisationTypes,
    countries: lookups.countries.length ? lookups.countries : options.countries,
  };

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: "" }));
  };

  // Services picked in the "Services" field. Only these appear in extensions.
  const selectedServices = (opts.services || []).filter((o) =>
    values.service_ids.includes(o.value),
  );

  const toggleService = (id) => {
    setValues((v) => {
      const on = v.service_ids.includes(id);
      return {
        ...v,
        service_ids: on
          ? v.service_ids.filter((x) => x !== id)
          : [...v.service_ids, id],
        // an unselected service can no longer be used in an extension row
        service_extensions: on
          ? v.service_extensions.map((r) =>
              String(r.service_id) === String(id)
                ? { ...r, service_id: "" }
                : r,
            )
          : v.service_extensions,
      };
    });
  };

  /* service extension rows */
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
    setExtEnabled((on) => !on);
    setErrors((e) => ({ ...e, service_extensions: "" }));
    setValues((v) =>
      v.service_extensions.length
        ? v
        : { ...v, service_extensions: [{ ...EMPTY_EXT }] },
    );
  };

  const validate = () => {
    const e = {};
    const req = (k, msg) => {
      if (!String(values[k] ?? "").trim()) e[k] = msg;
    };

    if (!values.email.trim()) e.email = "Enter the email.";
    else if (!/^\S+@\S+\.\S+$/.test(values.email.trim()))
      e.email = "Enter a valid email.";

    req("plan_id", "Select a plan.");
    req("billing_period_id", "Select a billing period.");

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

    req("name", "Enter the company name.");
    req("contact_person", "Enter the contact person.");
    req("address", "Enter the address.");
    req("country", "Select a country.");
    req("organisation_type", "Select an organisation type.");
    if (!/^\d{10}$/.test(values.phone_number.trim()))
      e.phone_number = "Enter a 10-digit phone number.";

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
      const body = {
        name: values.name.trim(),
        email: values.email.trim(),
        phone_number: values.phone_number.trim(),
        address: values.address.trim(),
        country: toNum(values.country),
        organisation_type: toNum(values.organisation_type),
        contact_person: values.contact_person.trim(),
        plan_id: toNum(values.plan_id),
        billing_period_id: toNum(values.billing_period_id),
        service_ids: values.service_ids,
        // toggle off -> []
        service_extensions: extEnabled
          ? values.service_extensions.map((r) => ({
              service_id: toNum(r.service_id),
              additional_users: toNum(r.additional_users),
            }))
          : [],
      };
      const ref = values.payment_ref_no.trim();
      if (ref) body.payment_ref_no = ref; // optional
      await makePayment(body, { isDirect: true });
      toast.success("Payment recorded and client added.");
      onSuccess?.();
      setVisible(false);
      setTimeout(onClose, 160);
    } catch (err) {
      toast.error(err.message || "Payment failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // shared props for the field components
  const f = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    disabled: submitting,
    onChange: set,
  });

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
        aria-labelledby="add-client-title"
        className={`w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden transform transition-all duration-200 ${
          visible
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 translate-y-3 scale-95"
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-black text-white flex items-center justify-center shrink-0 shadow-sm">
              <Icon icon="mdi:account-plus-outline" className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="add-client-title"
                className="text-lg font-normal text-gray-900"
              >
                Add client
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Record a direct payment to activate a client.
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
            <TextField
              {...f("email")}
              label="Email"
              required
              type="email"
              placeholder="company@example.com"
            />

            <TextField {...f("name")} label="Company name" required />
            <TextField
              {...f("contact_person")}
              label="Contact person"
              required
            />
            <TextField
              {...f("phone_number")}
              label="Phone number"
              required
              type="tel"
              placeholder="9876543210"
            />
            <div className="flex flex-col gap-1.5">
              <Label text="Address" required />
              <textarea
                rows={2}
                value={values.address}
                disabled={submitting}
                onChange={(e) => set("address", e.target.value)}
                className={`${inputCls(errors.address)} resize-none`}
              />
              <Err message={errors.address} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <PickField
                {...f("country")}
                label="Country"
                required
                list={opts.countries}
              />
              <PickField
                {...f("organisation_type")}
                label="Organisation type"
                required
                list={opts.organisationTypes}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <PickField
                {...f("plan_id")}
                label="Plan"
                required
                list={opts.plans}
              />
              <PickField
                {...f("billing_period_id")}
                label="Billing period"
                required
                list={opts.billingPeriods}
              />
            </div>

            {/* Services (service_ids) */}
            <div className="flex flex-col gap-1.5">
              <Label text="Services" />
              {(opts.services || []).length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {opts.services.map((o) => {
                    const on = values.service_ids.includes(o.value);
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={submitting}
                        onClick={() => toggleService(o.value)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border transition-colors disabled:opacity-50 ${
                          on
                            ? "bg-black text-white border-black"
                            : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                        }`}
                      >
                        {on && (
                          <Icon icon="mdi:check" className="w-3.5 h-3.5" />
                        )}
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-gray-400">No services available.</p>
              )}
            </div>

            <TextField
              {...f("payment_ref_no")}
              label="Payment reference no. (optional)"
              placeholder="MANUAL-PAY-2026-001"
            />

            {/* Service extensions (toggle) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label text="Service extensions" />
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
                      <Label text="Service" />
                      <SelectBox
                        value={row.service_id}
                        disabled={submitting}
                        onChange={(e) =>
                          setExt(i, "service_id", e.target.value)
                        }
                      >
                        <option value="">
                          {selectedServices.length
                            ? "Select service"
                            : "Select services above first"}
                        </option>
                        {selectedServices.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectBox>
                    </div>

                    {/* Additional users (own full-width row) */}
                    <div className="flex flex-col gap-1.5">
                      <Label text="Additional users" />
                      <input
                        type="number"
                        min="0"
                        placeholder="e.g. 12"
                        value={row.additional_users}
                        disabled={submitting}
                        onChange={(e) =>
                          setExt(i, "additional_users", e.target.value)
                        }
                        className={inputCls(false)}
                      />
                    </div>
                  </div>
                ))}
              <Err message={errors.service_extensions} />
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
