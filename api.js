/*
 * CHAINWAVE API TRANSPORT
 *
 * Architecture:
 * Client Sources
 *     -> Microsoft Fabric
 *     -> Validated Gold Contracts
 *     -> chainwave-data-api
 *     -> Chainwave Portal
 *
 * One shared API transport for all components.
 *
 * Fabric owns calculations and reconciliation.
 * Azure Functions provides governed data access.
 * The portal handles presentation and interaction.
 *
 * Nova Naturals is the first client.
 */

(() => {
  "use strict";

  const API_BASE = "/api";

  /*
   * Central request handler.
   *
   * All Chainwave components use this function.
   * No direct Fabric connections from the browser.
   */

  async function requestApi(endpoint, options = {}) {
    const {
      params = {},
      signal
    } = options;

    if (
      typeof endpoint !== "string" ||
      !/^\/[a-zA-Z0-9/_-]+$/.test(endpoint) ||
      endpoint.includes("..") ||
      endpoint.includes("//")
    ) {
      throw new Error("Invalid Chainwave API endpoint.");
    }

    const url = new URL(
      API_BASE + endpoint,
      window.location.origin
    );

    for (const [key, value] of Object.entries(params)) {
      if (
        value !== null &&
        value !== undefined &&
        value !== ""
      ) {
        url.searchParams.set(key, String(value));
      }
    }

    const response = await fetch(url.toString(), {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json"
      },
      signal
    });

    if (!response.ok) {
      throw new Error(
        `Chainwave API request failed: HTTP ${response.status}`
      );
    }

    const result = await response.json();

    if (
      result &&
      typeof result === "object" &&
      result.status &&
      String(result.status).toLowerCase() !== "ok"
    ) {
      throw new Error(
        result.message || "Chainwave API returned an error."
      );
    }

    return result;
  }

  /*
   * Shared reporting parameters.
   *
   * Monthly reporting uses the source reporting month
   * when the endpoint supports it.
   *
   * Custom date ranges use standardized reporting dates.
   */

  function reportingParams(filters = {}) {
    const params = {};

    const allowed = [
      "startDate",
      "endDate",
      "month",
      "node",
      "brand",
      "customer",
      "item",
      "carrier",
      "mode"
    ];

    for (const key of allowed) {
      if (
        filters[key] !== undefined &&
        filters[key] !== null &&
        filters[key] !== ""
      ) {
        params[key] = filters[key];
      }
    }

    return params;
  }

  /*
   * Existing validated API endpoints.
   *
   * Additional Gold-backed endpoints can be registered
   * here as they are validated.
   *
   * Do not fabricate routes or return sample data.
   */

  const ENDPOINTS = Object.freeze({
    overviewKpi: "/overview/kpi",
    middleMileKpi: "/middle-mile/overview/kpi"
  });

  /*
   * Public Chainwave API interface.
   *
   * All requests flow through the same Azure backend.
   */

  const chainwaveApi = {

    /*
     * Shared transport for future analytical contracts.
     */
    get(endpoint, filters = {}, options = {}) {
      return requestApi(endpoint, {
        params: reportingParams(filters),
        signal: options.signal
      });
    },

    /*
     * Network Overview
     *
     * Existing working connection.
     * Preserves the original no-argument behavior.
     */
    getOverviewKpi(filters = {}, options = {}) {
      const params = reportingParams(filters);

      // Existing Overview endpoint accepts date ranges.
      delete params.month;

      return requestApi(ENDPOINTS.overviewKpi, {
        params,
        signal: options.signal
      });
    },

    /*
     * Middle Mile
     *
     * Uses the existing Azure Function endpoint.
     * No separate backend or Fabric connection.
     *
     * Endpoint-specific reporting rules remain
     * governed by the backend contract.
     */
    getMiddleMileKpi(filters = {}, options = {}) {
      const params = reportingParams(filters);

      // The currently deployed endpoint supports
      // startDate, endDate, node, and brand.
      delete params.month;
      delete params.customer;
      delete params.item;
      delete params.carrier;
      delete params.mode;

      return requestApi(ENDPOINTS.middleMileKpi, {
        params,
        signal: options.signal
      });
    },

    /*
     * Registered endpoint lookup.
     */
    getEndpoint(name) {
      return ENDPOINTS[name] || null;
    },

    /*
     * Lightweight response validation.
     */
    hasData(response) {
      if (!response || typeof response !== "object") {
        return false;
      }

      const data =
        response.data ??
        response.rows ??
        response.result ??
        response.kpi;

      if (Array.isArray(data)) {
        return data.length > 0;
      }

      return (
        data !== null &&
        data !== undefined &&
        typeof data === "object"
      );
    }
  };

  /*
   * Expose one shared API interface.
   */

  window.chainwaveApi = Object.freeze(chainwaveApi);

})();
