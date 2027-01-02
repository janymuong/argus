import { API_URL } from "./predict";

export type AdminAuditEvent = {
  id: string; action: string; actorUsername: string | null;
  targetUsername: string; targetRole: string; details: Record<string, unknown> | null; createdAt: string;
};

const QUERY = `query AdminAuditLog($limit: Int!) { adminAuditLog(limit: $limit) { id action actorUsername targetUsername targetRole details createdAt } }`;

type Response<T> = { data?: T; errors?: { message: string }[] };

export async function fetchAdminAuditLog(token: string, limit = 200): Promise<AdminAuditEvent[]> {
  const response = await fetch(API_URL, {
    method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ query: QUERY, variables: { limit } }),
  });
  const json = await response.json() as Response<{ adminAuditLog: AdminAuditEvent[] }>;
  if (!response.ok) throw new Error(`Server returned ${response.status}.`);
  if (json.errors?.length) throw new Error(json.errors[0].message);
  if (!json.data) throw new Error("The server returned an invalid audit-log response.");
  return json.data.adminAuditLog ?? [];
}
