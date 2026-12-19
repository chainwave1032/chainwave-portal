"use strict";

/*
 * CHAINWAVE SHARED FABRIC CONNECTION
 *
 * Microsoft Fabric -> Gold -> Azure API -> Portal
 *
 * One reusable connection implementation.
 * Fabric owns calculations and reconciliation.
 * API endpoints only retrieve governed results.
 */

const {
  Connection,
  Request,
  TYPES
} = require("tedious");

const DATABASE = "Chainwave_Data";

function createConnection() {
  const server = process.env.FABRIC_SQL_SERVER;

  if (!server) {
    throw new Error(
      "FABRIC_SQL_SERVER is not configured."
    );
  }

  return new Connection({
    server,

    authentication: {
      type: "azure-active-directory-default",
      options: {}
    },

    options: {
      database: DATABASE,
      encrypt: true,
      trustServerCertificate: false,
      connectTimeout: 30000,
      requestTimeout: 30000
    }
  });
}

function connect(connection) {
  return new Promise((resolve, reject) => {
    connection.once("connect", error => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });

    try {
      connection.connect();
    } catch (error) {
      reject(error);
    }
  });
}

function executeQuery(connection, sql, parameters = []) {
  return new Promise((resolve, reject) => {
    const rows = [];

    const request = new Request(sql, error => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });

    for (const parameter of parameters) {
      request.addParameter(
        parameter.name,
        parameter.type,
        parameter.value
      );
    }

    request.on("row", columns => {
      const row = {};

      for (const column of columns) {
        row[column.metadata.colName] =
          column.value;
      }

      rows.push(row);
    });

    try {
      connection.execSql(request);
    } catch (error) {
      reject(error);
    }
  });
}

/*
 * Shared query entry point.
 *
 * Opens a connection, executes the query,
 * and closes the connection afterward.
 */

async function queryFabric(sql, parameters = []) {
  if (
    typeof sql !== "string" ||
    !sql.trim()
  ) {
    throw new Error("A SQL query is required.");
  }

  const connection = createConnection();

  try {
    await connect(connection);

    return await executeQuery(
      connection,
      sql,
      parameters
    );
  } finally {
    connection.close();
  }
}

/*
 * Parameter helpers.
 *
 * All user-supplied filter values should be
 * passed as SQL parameters.
 */

const sqlTypes = Object.freeze({
  Date: TYPES.Date,
  Int: TYPES.Int,
  Float: TYPES.Float,
  Text: TYPES.NVarChar
});

function sqlParameter(name, type, value) {
  return {
    name,
    type,
    value
  };
}

/*
 * Shared date validation.
 */

function isIsoDate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(
    `${value}T00:00:00.000Z`
  );

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function toSqlDate(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Invalid SQL date.");
    }

    return value;
  }

  if (!isIsoDate(value)) {
    throw new Error(
      "Date must use YYYY-MM-DD format."
    );
  }

  return new Date(
    `${value}T00:00:00.000Z`
  );
}

/*
 * Public shared module.
 */

module.exports = {
  queryFabric,
  sqlParameter,
  sqlTypes,
  isIsoDate,
  toSqlDate
};
