import apiClient from "../api/AxiosClient";
import { apiEndpoints } from "../api/ApiEndpoints";

/**
 * Add to ApiEndpoints.js:
 *   makePayment: "/tenant/enquiry/make-payment",
 *
 * Authorization is attached by apiClient; its response interceptor
 * already returns response.data.
 */

const DEBUG = import.meta.env.DEV || import.meta.env.VITE_DEBUG_LOGS === "true";
const TAG = "[Payment]";

const request = async (label, payload, run) => {
  if (DEBUG) console.log(`${TAG} → ${label}`, payload ?? "(none)");
  try {
    const response = await run();
    if (DEBUG) console.log(`${TAG} ← ${label} OK`, response);
    return response;
  } catch (err) {
    console.error(`${TAG} ✗ ${label} FAILED`, {
      status: err?.status ?? "no response (network / CORS / server down)",
      message: err?.message,
      data: err?.data,
    });
    throw err;
  }
};

const toInt = (v) =>
  v === "" || v === null || v === undefined ? v : Number(v);

const cleanExtensions = (list = []) =>
  list
    .filter((e) => e.service_id !== "" && e.service_id != null)
    .map((e) => ({
      service_id: toInt(e.service_id),
      additional_users: toInt(e.additional_users) || 0,
    }));

// [1, "2", ""] -> [1, 2]
const cleanServiceIds = (list = []) =>
  list.filter((id) => id !== "" && id != null).map(toInt);

/**
 * POST /tenant/enquiry/make-payment
 *
 * Tenant already in enquiry  -> send only the base fields.
 * Tenant not in enquiry      -> also send company details + service_ids
 *                               (direct pay).
 */
export const makePayment = async (form, { isDirect = false } = {}) => {
  const payload = {
    email: form.email,
    plan_id: toInt(form.plan_id),
    billing_period_id: toInt(form.billing_period_id),
    service_extensions: cleanExtensions(form.service_extensions),
  };

  // payment_ref_no is optional: only send it when it has a value
  if (form.payment_ref_no) payload.payment_ref_no = form.payment_ref_no;

  if (isDirect) {
    Object.assign(payload, {
      name: form.name,
      phone_number: form.phone_number,
      address: form.address,
      country: toInt(form.country),
      organisation_type: toInt(form.organisation_type),
      contact_person: form.contact_person,
      service_ids: cleanServiceIds(form.service_ids),
    });
  }

  return request("POST tenant/enquiry/make-payment", payload, () =>
    apiClient.post(apiEndpoints.makePayment, payload),
  );
};
