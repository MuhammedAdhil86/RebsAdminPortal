export const apiEndpoints = {
  // Logo
  getLogo: "/REBS/",

  // Authentication & Session
  login: "/platform/company/login",
  logout: "/platform/company/logout",

  // Tenant Password Management
  forgotPassword: "/tenant/password/forgot",
  resetPassword: "/tenant/password/reset",
  getEnquiries: "/tenant/enquiry/list-all",

  // Master data: Country
  countryList: "/teqbae/country/list",
  countryAdd: "/teqbae/country/add", // PUT: id 0 = create, id > 0 = update
  countryDelete: (id) => `/teqbae/country/delete/${id}`,

  // Master data: Organisation type
  organisationTypeList: "/teqbae/organisation-type/list",
  organisationTypeAdd: "/teqbae/organisation-type/add", // PUT
  organisationTypeDelete: (id) => `/teqbae/organisation-type/delete/${id}`,

  // Master data: Service
  serviceList: "/teqbae/service/list",
  serviceAdd: "/teqbae/service/add", // PUT
  serviceDelete: (id) => `/teqbae/service/delete/${id}`,
  planOptions: "/tenant/subscriptions/plan-options",

  // Master data: Billing period
  billingPeriodList: "/teqbae/billing-period/list",
  billingPeriodAdd: "/teqbae/billing-period/add", // PUT
  billingPeriodDelete: (id) => `/teqbae/billing-period/delete/${id}`,
  planOptions: "/tenant/subscription/plan-options",
  // Master data: Subscription Plan
  subscriptionPlanList: "/teqbae/subscription-plan/list",
  subscriptionPlanAdd: "/teqbae/subscription-plan/add",
  subscriptionPlanDelete: (id) => `/teqbae/subscription-plan/delete/${id}`,

  // Master data: Plan Service
  planServiceList: "/teqbae/plan-service/list",
  planServiceAdd: "/teqbae/plan-service/add",
  planServiceDelete: (id) => `/teqbae/plan-service/delete/${id}`,

  // Master data: Plan Service Pricing
  planServicePricingList: "/teqbae/plan-service-pricing/list",
  planServicePricingAdd: "/teqbae/plan-service-pricing/add", // PUT: id 0 = create, id > 0 = update
  planServicePricingDelete: (id) => `/teqbae/plan-service-pricing/delete/${id}`,

  // Payment
  makePayment: "/tenant/enquiry/make-payment",
  // Payroll / salary templates
  ListSalaryTemplates: "/hrms/service/list/salary-templates",
  AllocateSalaryTemplate: "/hrms/service/allocate/salary-templates",
  //supscription
  // Try with slash:
  tenantSubscriptionInfo: "/tenant/subscription/tenant-info",
  // Trial dashboard
  trialDashboard: "/teqbae/trial/dashboard",
  hrmsListUsers: "/hrms/service/list-users",

  // Tenant / Company Subscription endpoints
  activeTenants: "/tenant/subscription/active-tenants",
  deleteTenantCompany: (companyId) =>
    `/tenant/subscription/delete/${companyId}`,
  upcomingSubscriptions: (companyId) =>
    `/tenant/subscription/upcoming-subscriptions/${companyId}`,
  updateSubscriptionStatus: (subscriptionId) =>
    `/tenant/subscription/${subscriptionId}/update-status`,

  updateSubscriptionStatus: (subscriptionId) =>
    `/tenant/subscription/${subscriptionId}/update-status`,
  renewSubscription: (id) => `/tenant/subscription/${id}/renew`, // matches your other tenant endpoints
  changeSubscriptionPlan: (subscriptionId) =>
    `/tenant/subscription/${subscriptionId}/change-plan`,

  deleteTenantSubscription: (companyId) =>
    `/tenant/subscription/delete/${companyId}`, // Enquiry Endpoints
  deleteEnquiry: (enquiryId) => `/tenant/enquiry/delete/${enquiryId}`,

  hrmsListUsers: "/hrms/service/list-users",
  hrmsLeavePolicyList: "/hrms/service/list/leave-policies",
  AllocateLeavePolicyStaffs: "/hrms/service/allocate-staffs/leave-policy",
  hrmsBulkAddUsers: "/hrms/service/bulk-add/users",
  ShiftList: "/hrms/service/list/shift-allocations",
  ShiftMappedPolicies: "/hrms/service/mapped-policies",
  AllocateShift: "/hrms/service/allocate-shift",
  ListUsers: "/hrms/service/list-users",
  FetchShifts: "/hrms/service/fetch-shifts", // Master data: Trial Packs
  trialPackList: "/teqbae/trial/packs/all", // GET
  trialPackUpsert: "/teqbae/trial/upsert-packs", // POST: no id = create, id = update
  trialPackDelete: (id) => `/teqbae/trial/delete-pack/${id}`, // DELETE
  trialPackUpdateStatus: (id) => `/teqbae/trial/packs/${id}/update-status`, // PATCH { is_active }
};

export default apiEndpoints;
