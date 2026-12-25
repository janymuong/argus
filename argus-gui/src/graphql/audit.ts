import { API_URL } from "./predict";

export type ScreeningAuditEvent = {
    id: string;
    action: "CREATED" | "REVIEWED" | "CANCELLED" | "EXPIRED" | "COMPLETED" | string;
    actorUsername: string | null;
    sessionId: string | null;
    recordId: string | null;
    details: Record<string, unknown> | null;
    createdAt: string;
};

type GraphQLResponse<T> = {
    data?: T;
    errors?: { message: string }[];
};

const SCREENING_AUDIT_LOG_QUERY = `
  query ScreeningAuditLog($limit: Int!) {
    screeningAuditLog(limit: $limit) {
      id
      action
      actorUsername
      sessionId
      recordId
      details
      createdAt
    }
  }
`;

export async function fetchScreeningAuditLog(
    accessToken: string,
    limit = 200,
): Promise<ScreeningAuditEvent[]> {
    const response = await fetch(API_URL, {
        method: "POST",
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
            query: SCREENING_AUDIT_LOG_QUERY,
            variables: { limit },
        }),
    });

    const json = await response.json() as GraphQLResponse<{
        screeningAuditLog: ScreeningAuditEvent[];
    }>;

    if (!response.ok) {
        throw new Error(`Server returned ${response.status}.`);
    }

    if (json.errors?.length) {
        throw new Error(json.errors[0].message);
    }

    if (!json.data) {
        throw new Error("The server returned an invalid audit-log response.");
    }

    return json.data.screeningAuditLog ?? [];
}
