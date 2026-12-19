"use strict";

/*
 * CHAINWAVE CENTRAL DATA API
 *
 * Portal -> One Azure API -> Fabric Gold
 *
 * All components use the same backend.
 * Fabric owns financial calculations.
 * Only approved analytical contracts are accessible.
 */

const { app } = require("@azure/functions");

const {
  queryFabric,
  sqlParameter,
  sqlTypes,
  isIsoDate,
  toSqlDate
} = require("../shared/fabric");

/*
 * Approved analytical contracts.
 *
 * Add validated contracts here as they become ready.
 * Never accept arbitrary SQL or table names from users.
 */

const CONTRACTS = Object.freeze({
  overview: "overview"
});

/*
 * Date formatting.
 */

function formatDate(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Invalid Fabric date.");
    }

    return value.toISOString().slice(0, 10);
  }

  if (typeof value === "string") {
    const date = value.slice(0, 10);

    if (isIsoDate(date)) {
      return date;
    }
  }

  throw new Error("Invalid Fabric date.");
}

/*
 * Shared reporting-date selection.
 *
 * Fabric determines the default reporting period.
 * The API accepts optional custom dates.
 */

async function resolveReportingPeriod(request) {
  const rows = await queryFabric(`
    SELECT
      Earliest_Data_Date,
      Latest_Data_Date,
      Default_Year,
      Default_Start_Date,
      Default_End_Date,
      Default_Through_Month
    FROM dbo.CW_Overview_Date_Control;
  `);

  if (rows.length !== 1) {
    throw new Error(
      "Fabric date-control contract is unavailable."
    );
  }

  const dateControl = rows[0];

  const requestedStartDate =
    request.query.get("startDate");

  const requestedEndDate =
    request.query.get("endDate");

  if (
    requestedStartDate &&
    !isIsoDate(requestedStartDate)
  ) {
    throw new RangeError(
      "startDate must use YYYY-MM-DD."
    );
  }

  if (
    requestedEndDate &&
    !isIsoDate(requestedEndDate)
  ) {
    throw new RangeError(
      "endDate must use YYYY-MM-DD."
    );
  }

  const startDate =
    requestedStartDate ||
    formatDate(dateControl.Default_Start_Date);

  const endDate =
    requestedEndDate ||
    formatDate(dateControl.Default_End_Date);

  if (startDate > endDate) {
    throw new RangeError(
      "startDate cannot be later than endDate."
    );
  }

  return {
    dateControl,
    selection: {
      startDate,
      endDate,
      selectionSource:
        requestedStartDate || requestedEndDate
          ? "request"
          : "Fabric default"
    }
  };
}

/*
 * Validated Network Overview.
 *
 * Uses the existing Fabric-owned calculation function.
 * End date is exclusive inside the SQL contract.
 */

async function getOverview(request) {
  const period =
    await resolveReportingPeriod(request);

  const rows = await queryFabric(
    `
    SELECT *
    FROM dbo.CW_Overview_KPI_By_Date(
      @StartDate,
      DATEADD(DAY, 1, @EndDate)
    );
    `,
    [
      sqlParameter(
        "StartDate",
        sqlTypes.Date,
        toSqlDate(period.selection.startDate)
      ),
      sqlParameter(
        "EndDate",
        sqlTypes.Date,
        toSqlDate(period.selection.endDate)
      )
    ]
  );

  if (rows.length !== 1) {
    throw new Error(
      "Fabric Overview KPI contract is unavailable."
    );
  }

  return {
    status: "ok",
    source: "Fabric",
    dataset: "CW_Overview_KPI_By_Date",
    dateControl: period.dateControl,
    selection: period.selection,
    data: rows
  };
}

/*
 * Central request handler.
 *
 * Every approved analytical request enters here.
 */

async function handleChainwaveRequest(
  request,
  context,
  contract
) {
  try {
    let result;

    switch (contract) {
      case CONTRACTS.overview:
        result = await getOverview(request);
        break;

      default:
        return {
          status: 404,
          jsonBody: {
            status: "error",
            message: "Unknown Chainwave contract."
          }
        };
    }

    return {
      status: 200,
      jsonBody: result
    };

  } catch (error) {
    const validationError =
      error instanceof RangeError;

    context.error(
      "Chainwave API request failed.",
      error
    );

    return {
      status: validationError ? 400 : 500,
      jsonBody: {
        status: "error",
        message: validationError
          ? error.message
          : "Chainwave data is temporarily unavailable."
      }
    };
  }
}

/*
 * Central API route.
 *
 * Future components use approved contract names
 * through this same handler.
 */

app.http("chainwaveData", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "data/{contract}",

  handler: async (request, context) => {
    return handleChainwaveRequest(
      request,
      context,
      request.params.contract
    );
  }
});

/*
 * Compatibility route.
 *
 * Preserves the existing portal request:
 *
 * /api/overview/kpi
 *
 * Both routes use the same handler and Fabric module.
 */

app.http("chainwaveOverviewKpi", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "overview/kpi",

  handler: async (request, context) => {
    return handleChainwaveRequest(
      request,
      context,
      CONTRACTS.overview
    );
  }
});
