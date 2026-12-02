import { API_URL } from "./auth";

export type ClinicianAccount = {
  id: string;
  username: string;
  email: string;
  role: "CLINICIAN";
};

type GraphQLResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

const CLINICIANS_QUERY = `
  query Clinicians {
    clinicians { id username email role }
  }
`;

const CREATE_CLINICIAN_MUTATION = `
  mutation CreateClinician($username: String!, $password: String!, $email: String) {
    createClinician(username: $username, password: $password, email: $email) {
      success
      message
      user { id username email role }
    }
  }
`;

async function request<T>(query: string, variables: Record<string, unknown>, token: string): Promise<T> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  let json: GraphQLResponse<T>;
  try { json = await response.json(); }
  catch { throw new Error(`The server returned an invalid response (${response.status}).`); }
  if (!response.ok) throw new Error(`Server returned ${response.status}.`);
  if (json.errors?.length) throw new Error(json.errors[0].message);
  if (!json.data) throw new Error("The server returned no data.");
  return json.data;
}

export async function fetchClinicians(token: string): Promise<ClinicianAccount[]> {
  const data = await request<{ clinicians: ClinicianAccount[] }>(CLINICIANS_QUERY, {}, token);
  return data.clinicians ?? [];
}

export async function createClinician(
  token: string, username: string, password: string, email: string,
): Promise<{ success: boolean; message: string; user: ClinicianAccount | null }> {
  const data = await request<{ createClinician: { success: boolean; message: string; user: ClinicianAccount | null } }>(
    CREATE_CLINICIAN_MUTATION, { username, password, email: email || null }, token,
  );
  return data.createClinician;
}
