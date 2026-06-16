import { timingSafeEqual } from "node:crypto";
import { getDatabase } from "@netlify/database";
import { mergeThreeWay } from "./lib/merge.mjs";

const STATE_ID = "primary";
const MAX_BODY_BYTES = 4_500_000;

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8"
    }
  });
}

function hasValidAccessKey(request) {
  const expected = String(process.env.SHARED_APP_KEY || "");
  const supplied = String(request.headers.get("x-app-key") || "");
  if (!expected || !supplied) return false;
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer);
}

async function getCurrentState(database) {
  const rows = await database.sql`
    SELECT data, version, updated_at, updated_by
    FROM shared_app_state
    WHERE id = ${STATE_ID}
  `;
  return rows[0] || { data: null, version: 0, updated_at: null, updated_by: "" };
}

export default async (request) => {
  if (!process.env.SHARED_APP_KEY) {
    return json({ error: "Shared data is not configured on this site." }, 503);
  }
  if (!hasValidAccessKey(request)) {
    return json({ error: "The shared access key is not correct." }, 401);
  }

  const database = getDatabase();

  if (request.method === "GET") {
    try {
      const state = await getCurrentState(database);
      return json({
        data: state.data,
        version: Number(state.version || 0),
        updatedAt: state.updated_at,
        updatedBy: state.updated_by
      });
    } catch (error) {
      console.error("Shared data read failed", error);
      return json({ error: "Unable to load shared data." }, 500);
    }
  }

  if (request.method !== "PUT") {
    return json({ error: "Method not allowed." }, 405);
  }

  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return json({
      error: "The shared data is too large to save in one request. Remove large attachments and try again."
    }, 413);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  if (!payload?.data || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    return json({ error: "A valid data object is required." }, 400);
  }

  const expectedVersion = Number(payload.expectedVersion || 0);
  const clientId = String(payload.clientId || "").slice(0, 120);
  const client = await database.pool.connect();

  try {
    await client.query("BEGIN");
    let result = await client.query(
      "SELECT data, version FROM shared_app_state WHERE id = $1 FOR UPDATE",
      [STATE_ID]
    );

    if (!result.rows.length) {
      await client.query(
        "INSERT INTO shared_app_state (id, data, version, updated_by) VALUES ($1, NULL, 0, '')",
        [STATE_ID]
      );
      result = { rows: [{ data: null, version: 0 }] };
    }

    const current = result.rows[0];
    const currentVersion = Number(current.version || 0);
    const mergedData = currentVersion === expectedVersion
      ? payload.data
      : mergeThreeWay(payload.base, payload.data, current.data);
    const nextVersion = currentVersion + 1;

    const update = await client.query(
      `UPDATE shared_app_state
       SET data = $2::jsonb, version = $3, updated_at = now(), updated_by = $4
       WHERE id = $1
       RETURNING data, version, updated_at, updated_by`,
      [STATE_ID, JSON.stringify(mergedData), nextVersion, clientId]
    );
    await client.query("COMMIT");

    const state = update.rows[0];
    return json({
      data: state.data,
      version: Number(state.version),
      updatedAt: state.updated_at,
      updatedBy: state.updated_by,
      merged: currentVersion !== expectedVersion
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Shared data save failed", error);
    return json({ error: "Unable to save shared data." }, 500);
  } finally {
    client.release();
  }
};

export const config = {
  path: "/api/shared-data"
};
