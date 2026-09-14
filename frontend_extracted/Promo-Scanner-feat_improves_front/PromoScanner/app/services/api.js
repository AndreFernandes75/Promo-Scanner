import { getToken } from "../storage/authService";

export const apiFetch = async (url, options = {}) => {
  const token = await getToken();

  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  });
};