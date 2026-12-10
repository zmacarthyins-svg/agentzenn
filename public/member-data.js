(function () {
  const TOKEN_KEYS = ["az_token", "token", "agentzenn_token"];
  const CACHE_KEY = "agentzenn_live_client";

  function getToken() {
    for (const key of TOKEN_KEYS) {
      const value = localStorage.getItem(key);
      if (value) return value;
    }
    return "";
  }

  function clearTokens() {
    TOKEN_KEYS.forEach(key => localStorage.removeItem(key));
  }

  function redirectToAuth() {
    window.location.replace("/auth.html");
  }

  function getCachedMember() {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }
  }

  function normalizeMember(data, cached) {
    const clientData = data.client_data && typeof data.client_data === "object"
      ? data.client_data
      : {};
    const cachedProfile = cached?.profile && typeof cached.profile === "object"
      ? cached.profile
      : {};
    const profileData = clientData.profile && typeof clientData.profile === "object"
      ? clientData.profile
      : {};
    const billingData = clientData.billing && typeof clientData.billing === "object"
      ? clientData.billing
      : {};

    const sectionDefaults = {
      auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "No information on file" },
      home: { label: "Home", icon: "fa-house", percent: 0, statusText: "No information on file" },
      life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "No information on file" }
    };

    const sections = Object.fromEntries(
      Object.entries(sectionDefaults).map(([key, defaults]) => [
        key,
        { ...defaults, ...(profileData.sections?.[key] || {}) }
      ])
    );

    const profile = {
      name: "",
      email: "",
      phone: "",
      address: "",
      mailingAddress: "",
      memberSince: "",
      approxMonthly: 0,
      dueDates: [],
      sections,
      ...cachedProfile,
      ...profileData
    };

    profile.name = data.full_name || profile.name || "";
    profile.email = data.email || profile.email || "";
    profile.approxMonthly = Number(profile.approxMonthly) || 0;
    profile.dueDates = Array.isArray(profile.dueDates) ? profile.dueDates : [];
    profile.sections = Object.fromEntries(
      Object.entries(sectionDefaults).map(([key, defaults]) => [
        key,
        { ...defaults, ...(sections[key] || {}), ...(profileData.sections?.[key] || {}) }
      ])
    );

    const billing = {
      annualPremium: billingData.annualPremium || "",
      paymentMethod: billingData.paymentMethod || "",
      initialPaymentAmount: billingData.initialPaymentAmount || "",
      initialPaymentDueDate: billingData.initialPaymentDueDate || "",
      regularInstallmentAmount: billingData.regularInstallmentAmount || "",
      installmentFeeNote: billingData.installmentFeeNote || "",
      schedule: Array.isArray(billingData.schedule) ? billingData.schedule : []
    };

    return {
      id: data.id,
      profile,
      billing,
      policies: clientData.policies || null,
      quotes: clientData.quotes || null,
      policyKnowledge: typeof clientData.policyKnowledge === "string" ? clientData.policyKnowledge : ""
    };
  }

  async function loadMemberData() {
    const token = getToken();
    if (!token) {
      redirectToAuth();
      throw new Error("Authentication required.");
    }

    const response = await fetch("/api/me", {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (response.status === 401) {
      clearTokens();
      redirectToAuth();
      throw new Error("Your session has expired.");
    }

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Unable to load your account (${response.status}).`);
    }

    const data = await response.json();
    const member = normalizeMember(data, getCachedMember());
    localStorage.setItem(CACHE_KEY, JSON.stringify(member));
    localStorage.setItem("az_token", token);
    return member;
  }

  window.AgentZennMember = {
    getToken,
    loadMemberData
  };
})();