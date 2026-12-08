import { SELF } from "cloudflare:test";
import { expect } from "vitest";

export const testOrigin = "http://localhost:8787";

export function chooseCompany(picker: URL, cookie: string, company: string, origin = testOrigin) {
  return SELF.fetch(testOrigin + "/api/auth/oauth2/continue", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-stockroom-company": company,
      cookie,
      origin
    },
    body: JSON.stringify({ postLogin: true, oauth_query: picker.search.slice(1) })
  });
}

export async function consentUrl(picker: URL, cookie: string, company: string) {
  expect(picker.pathname).toBe("/choose-company");
  const response = await chooseCompany(picker, cookie, company);
  expect(response.status, await response.clone().text()).toBe(200);
  const { url } = await response.json() as { url: string };
  const consent = new URL(url, testOrigin);
  expect(consent.pathname).toBe("/consent");
  return consent;
}

