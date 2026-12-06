
const PAGE_STYLE = `
  * { box-sizing: border-box; }
  body {
    font: 16px system-ui, sans-serif;
    max-width: 440px;
    margin: 4rem auto;
    padding: 0 1rem;
    color: #17211c;
    background: #f7f8f5;
  }
  main {
    background: white;
    border: 1px solid #e5e9e4;
    border-radius: 16px;
    padding: 28px;
  }
  h1 { font-size: 1.4rem; margin-top: 0; }
  p { color: #66736b; line-height: 1.5; }
  label { display: block; margin-top: 1rem; font-size: .9rem; }
  input {
    width: 100%;
    padding: .8rem;
    margin-top: .35rem;
    border: 1px solid #d5ddd6;
    border-radius: 8px;
    font: inherit;
  }
  button {
    width: 100%;
    margin-top: 1.2rem;
    padding: .85rem 1rem;
    border: 0;
    border-radius: 8px;
    background: #183d32;
    color: white;
    font: inherit;
    cursor: pointer;
  }
  button:disabled { opacity: .6; cursor: wait; }
  .secondary {
    background: transparent;
    color: #183d32;
    border: 1px solid #d5ddd6;
  }
  .error { color: #b00020; white-space: pre-wrap; }
  .success { color: #183d32; }
`;

function htmlResponse(html: string): Response {
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

export function signInPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in | Learn MCP</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
  <h1 id="page-title">Sign in to continue</h1>
  <p id="page-description">Sign in to access your Stockroom account.</p>

  <form id="sign-in-form">
    <div id="name-field" hidden>
      <label>
        Full name
        <input name="name" type="text" autocomplete="name" minlength="2">
      </label>
    </div>

    <label>
      Email
      <input name="email" type="email" required autocomplete="email">
    </label>

    <label>
      Password
      <input name="password" type="password" required minlength="8"
        autocomplete="current-password">
    </label>

    <button id="submit-button" type="submit">Sign in</button>
  </form>

  <button id="toggle-button" class="secondary" type="button">
    Create an account
  </button>

  <p class="error" id="error" role="alert" hidden></p>
  <p class="success" id="success" role="status" hidden></p>
</main>

<script>
(() => {
  const form = document.getElementById("sign-in-form");
  const nameField = document.getElementById("name-field");
  const nameInput = form.elements.namedItem("name");
  const emailInput = form.elements.namedItem("email");
  const passwordInput = form.elements.namedItem("password");
  const submitButton = document.getElementById("submit-button");
  const toggleButton = document.getElementById("toggle-button");
  const title = document.getElementById("page-title");
  const description = document.getElementById("page-description");
  const errorEl = document.getElementById("error");
  const successEl = document.getElementById("success");

  let creatingAccount = false;

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    successEl.hidden = true;
  }

  toggleButton.addEventListener("click", () => {
    creatingAccount = !creatingAccount;
    nameField.hidden = !creatingAccount;
    nameInput.required = creatingAccount;

    title.textContent = creatingAccount
      ? "Create your account"
      : "Sign in to continue";

    description.textContent = creatingAccount
      ? "Create an account to access your Stockroom."
      : "Sign in to access your Stockroom account.";

    submitButton.textContent = creatingAccount
      ? "Create account"
      : "Sign in";

    toggleButton.textContent = creatingAccount
      ? "Already have an account? Sign in"
      : "Create an account";

    passwordInput.autocomplete = creatingAccount
      ? "new-password"
      : "current-password";

    errorEl.hidden = true;
    successEl.hidden = true;
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.hidden = true;
    successEl.hidden = true;
    submitButton.disabled = true;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    const endpoint = creatingAccount
      ? "/api/auth/sign-up/email"
      : "/api/auth/sign-in/email";

    const payload = creatingAccount
      ? {
          name: nameInput.value.trim(),
          email,
          password
        }
      : { email, password };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        showError(
          body?.message ||
          (creatingAccount
            ? "Account creation failed."
            : "Sign in failed. Check your email and password.")
        );
        return;
      }

      const oauthParams = new URLSearchParams(window.location.search);
      const hasOAuthRequest =
        oauthParams.has("client_id") &&
        oauthParams.has("response_type");

      if (hasOAuthRequest) {
        window.location.assign(
          "/api/auth/oauth2/authorize" + window.location.search
        );
        return;
      }

      successEl.textContent = creatingAccount
        ? "Account created successfully. You are signed in."
        : "Signed in successfully.";

      successEl.hidden = false;
      title.textContent = "You're signed in";
      description.textContent = "Your Stockroom account is ready.";

      form.hidden = true;
      toggleButton.hidden = true;

      setTimeout(() => {
        window.location.assign("/");
      }, 1200);

    } catch {
      showError("Network error. Please try again.");
    } finally {
      submitButton.disabled = false;
    }
  });
})();
</script>
</body>
</html>`;

  return htmlResponse(html);
}

export function consentPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Authorize access | Learn MCP</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
  <h1>Authorize application</h1>
  <p>An application is requesting access to your Stockroom account.</p>

  <p id="client-id"></p>
  <p>Requested permissions:</p>
  <ul id="scope-list"></ul>

  <div>
    <button id="approve" type="button">Approve</button>
    <button id="deny" class="secondary" type="button">Deny</button>
  </div>

  <p class="error" id="error" role="alert" hidden></p>
</main>

<script>
(() => {
  const params = new URLSearchParams(window.location.search);
  const scopes = (params.get("scope") || "").split(" ").filter(Boolean);
  const clientId = params.get("client_id") || "(unknown client)";

  document.getElementById("client-id").textContent =
    "Client ID: " + clientId;

  const list = document.getElementById("scope-list");

  for (const scope of scopes.length ? scopes : ["No scopes specified"]) {
    const item = document.createElement("li");
    item.textContent = scope;
    list.appendChild(item);
  }

  const errorEl = document.getElementById("error");
  const approveButton = document.getElementById("approve");
  const denyButton = document.getElementById("deny");

  async function respond(accept) {
    errorEl.hidden = true;
    approveButton.disabled = true;
    denyButton.disabled = true;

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
        errorEl.textContent =
          body?.message || "Could not complete authorization.";
        errorEl.hidden = false;
        return;
      }

      window.location.assign(body.url);
    } catch {
      errorEl.textContent = "Network error. Please try again.";
      errorEl.hidden = false;
    } finally {
      approveButton.disabled = false;
      denyButton.disabled = false;
    }
  }

  approveButton.addEventListener("click", () => respond(true));
  denyButton.addEventListener("click", () => respond(false));
})();
</script>
</body>
</html>`;

  return htmlResponse(html);
}
