
// Minimal server-rendered sign-in and consent pages for the OAuth
// authorization_code flow. Better Auth's `mcp()`/oauth-provider only redirects
// the browser to `loginPage` ("/sign-in") and `consentPage` ("/consent") with
// a signed continuation query string — it renders no UI of its own, so
// without these routes the flow 404s the moment a client (Claude, ChatGPT)
// tries to sign a user in.
//
// Nothing from the request is interpolated into the HTML server-side: each
// page is a static shell, and its inline script reads `location.search`
// client-side and writes it into the DOM with `textContent`, never
// `innerHTML`, so a malicious `scope`/`client_id` value from a registered
// client can't inject markup.

const PAGE_STYLE = `
  body { font: 16px system-ui, sans-serif; max-width: 420px; margin: 4rem auto; padding: 0 1rem; color: #1a1a1a; }
  h1 { font-size: 1.25rem; }
  label { display: block; margin-top: 1rem; font-size: 0.9rem; }
  input { width: 100%; padding: 0.5rem; margin-top: 0.25rem; box-sizing: border-box; }
  button { margin-top: 1.5rem; padding: 0.6rem 1rem; cursor: pointer; }
  .error { color: #b00020; margin-top: 1rem; white-space: pre-wrap; }
  .scope-list { margin: 0.5rem 0 1.5rem; padding-left: 1.25rem; }
  .actions { display: flex; gap: 0.75rem; }
  .deny { background: none; }
`;

export function signInPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Sign in</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<h1>Sign in to continue</h1>
<form id="sign-in-form">
  <label>Email<input type="email" name="email" required autocomplete="email"></label>
  <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
  <button type="submit">Sign in</button>
</form>
<p class="error" id="error" hidden></p>
<script>
  const form = document.getElementById("sign-in-form");
  const errorEl = document.getElementById("error");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;

    const email = form.email.value;
    const password = form.password.value;

    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password })
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        errorEl.textContent = body?.message || "Sign in failed. Check your email and password.";
        errorEl.hidden = false;
        return;
      }

      // Resume the original authorization request now that a session
      // cookie exists; Better Auth's oauth-provider re-evaluates it and
      // moves on to consent (or straight to the client's redirect_uri).
      window.location.href = "/api/auth/oauth2/authorize" + window.location.search;
    } catch {
      errorEl.textContent = "Network error. Please try again.";
      errorEl.hidden = false;
    }
  });
</script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}

export function consentPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Authorize access</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<h1 id="heading">An application is requesting access</h1>
<p id="client-id"></p>
<p>It is requesting the following permissions:</p>
<ul class="scope-list" id="scope-list"></ul>
<div class="actions">
  <button id="approve">Approve</button>
  <button id="deny" class="deny">Deny</button>
</div>
<p class="error" id="error" hidden></p>
<script>
  const params = new URLSearchParams(window.location.search);
  const scopes = (params.get("scope") || "").split(" ").filter(Boolean);
  const clientId = params.get("client_id") || "(unknown client)";

  document.getElementById("client-id").textContent = "Client: " + clientId;

  const list = document.getElementById("scope-list");
  for (const scope of scopes.length ? scopes : ["(no scopes requested)"]) {
    const item = document.createElement("li");
    item.textContent = scope;
    list.appendChild(item);
  }

  const errorEl = document.getElementById("error");

  async function respond(accept) {
    errorEl.hidden = true;
    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accept,
          oauth_query: window.location.search.slice(1)
        })
      });

      const body = await response.json().catch(() => null);

      if (!response.ok || !body?.url) {
        errorEl.textContent = body?.message || "Could not complete authorization.";
        errorEl.hidden = false;
        return;
      }

      window.location.href = body.url;
    } catch {
      errorEl.textContent = "Network error. Please try again.";
      errorEl.hidden = false;
    }
  }

  document.getElementById("approve").addEventListener("click", () => respond(true));
  document.getElementById("deny").addEventListener("click", () => respond(false));
</script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" }
  });
}
