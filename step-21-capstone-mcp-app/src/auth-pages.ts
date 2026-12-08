
const PAGE_STYLE = `
  :root {
    color-scheme: dark;
    --ink: #f2f7ff;
    --muted: #aab8ce;
    --line: #303f57;
    --accent: #8becd2;
    --accent-hover: #aaf7e2;
    --focus: #8bdcff;
    font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif;
    color: var(--ink);
    background: #080f20;
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body {
    position: relative;
    isolation: isolate;
    margin: 0;
    min-height: 100vh;
    min-height: 100svh;
    display: grid;
    place-items: center;
    padding: clamp(1rem, 5vw, 4rem);
    background: radial-gradient(ellipse at 25% 4%, #183d67, transparent 48%),
      radial-gradient(ellipse at 84% 88%, #123e3c, transparent 45%), #080f20;
  }
  .auth-scene {
    position: fixed;
    z-index: -1;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .auth-scene::before {
    content: "";
    position: absolute;
    inset: -12%;
    background: radial-gradient(ellipse at 28% 24%, #5085ed38, transparent 38%),
      radial-gradient(ellipse at 71% 75%, #57dbb82b, transparent 36%);
    animation: ambient-drift 16s ease-in-out infinite alternate;
  }
  .shelf-object {
    position: absolute;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
    width: clamp(9rem, 16vw, 15rem);
    padding: 10px;
    aspect-ratio: 1.18;
    border: 1px solid #a5c8fa30;
    border-radius: 25px;
    background: linear-gradient(135deg, #4f77bf26, #101d320a);
    box-shadow: 0 25px 50px #03081652, inset 0 1px #fff2;
    animation: shelf-drift 9s ease-in-out infinite alternate;
  }
  .shelf-object span {
    border: 1px solid #abc7f135;
    border-radius: 12px;
    background: linear-gradient(145deg, #7ba7ef40, #42669315);
  }
  .shelf-object span:nth-child(2) { background: linear-gradient(145deg, #84d3e94d, #42669315); }
  .shelf-left { --tilt: -16deg; --direction: -1; left: max(4%, calc(50% - 36rem)); top: 26%; }
  .shelf-right {
    --tilt: 14deg; --direction: 1;
    right: max(4%, calc(50% - 36rem)); bottom: 19%;
    background: linear-gradient(135deg, #53ab8b36, #101d320a);
    animation-delay: -4s;
  }
  .shelf-right span:first-child { grid-row: span 2; background: linear-gradient(150deg, #75e3be52, #245a5317); }
  .shell {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    width: min(100%, 510px);
    border: 1px solid #40536f;
    border-radius: 26px;
    overflow: hidden;
    background: #111c31;
    box-shadow: 0 32px 85px #030816b8, 0 1px 0 #ffffff12 inset;
    animation: enter .52s cubic-bezier(.16,1,.3,1) both;
  }
  .brand {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    display: flex;
    align-items: center;
    min-height: 96px;
    padding: 1.2rem clamp(1.4rem, 5vw, 2.4rem);
    border-bottom: 1px solid var(--line);
    color: #fff;
    background:
      radial-gradient(ellipse at 84% 10%, #163d86, transparent 58%),
      linear-gradient(155deg, #0d1530 16%, #112e59 62%, #155b65);
  }
  .brand::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    background: repeating-linear-gradient(90deg, #c5dfff1c 0 1px, transparent 1px 34px),
      repeating-linear-gradient(#c5dfff1c 0 1px, transparent 1px 34px);
    mask-image: linear-gradient(165deg, #0000 12%, #000 87%);
  }
  .wordmark { display: flex; align-items: center; gap: .65rem; font-weight: 730; font-size: 1.22rem; letter-spacing: -.03em; }
  .logo {
    flex: none;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: .72rem;
    border: 1px solid #ffffff42;
    box-shadow: inset 0 1px #fff5;
    background: linear-gradient(#fff 0 0) 50% 10px / 14px 2px no-repeat,
      linear-gradient(#fff 0 0) 50% 16px / 14px 2px no-repeat,
      linear-gradient(#fff 0 0) 50% 22px / 14px 2px no-repeat, linear-gradient(145deg, #4882e7, #267a8a);
  }
  .shelves {
    position: absolute;
    inset: -34% -4% -43% 55%;
    z-index: -1;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-auto-rows: 1fr;
    gap: .55rem;
    transform: perspective(600px) rotateX(19deg) rotateZ(-16deg);
  }
  .shelves span {
    border: 1px solid #a4d8ff60;
    border-radius: .85rem;
    background: linear-gradient(142deg, #8eb8f52e, #68dabe10);
    box-shadow: inset 0 1px #fff2;
    animation: tile-in .55s cubic-bezier(.2,.65,.3,1) both;
  }
  .shelves span:nth-child(2), .shelves span:nth-child(6) { background: linear-gradient(135deg, #597edc85, #68aeea4d); animation-delay: .09s; }
  .shelves span:nth-child(4) { background: linear-gradient(135deg, #46aeab8a, #bceabf52); animation-delay: .14s; }
  main { min-width: 0; padding: clamp(1.45rem, 5vw, 2.4rem); }
  h1 { margin: 0; font-size: clamp(1.85rem, 4vw, 2.7rem); line-height: 1.06; letter-spacing: -.055em; text-wrap: balance; }
  p { margin: .65rem 0 0; color: var(--muted); }
  form, .permissions { margin-top: 1.45rem; }
  label, legend { display: block; margin-top: .87rem; font-size: .88rem; font-weight: 650; }
  input:not([type="radio"]) {
    width: 100%;
    min-height: 49px;
    padding: .7rem .9rem;
    margin-top: .35rem;
    border: 1px solid var(--line);
    border-radius: 13px;
    color: var(--ink);
    background: #0c1528;
    font: inherit;
    transition: background-color .18s, border-color .18s, box-shadow .18s;
  }
  input:not([type="radio"]):focus { background: #13213a; border-color: var(--focus); box-shadow: 0 0 0 3px #8bdcff25; }
  .password-wrap { position: relative; }
  .password-wrap input { padding-right: 3.6rem; }
  .password-toggle {
    position: absolute; right: .45rem; top: .45rem; width: 2.7rem; min-height: 2.7rem;
    margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 10px;
    background: #15223a; color: var(--muted); font-size: 1.05rem;
  }
  .password-toggle:hover:not(:disabled) { color: var(--ink); background: #202f49; box-shadow: none; }
  :is(button, input):focus-visible { outline: 2px solid var(--focus); outline-offset: 3px; }
  button {
    width: 100%;
    min-height: 48px;
    margin-top: 1.1rem;
    padding: .7rem 1rem;
    border: 1px solid transparent;
    border-radius: 13px;
    background: var(--accent);
    color: #092722;
    font: inherit;
    font-weight: 680;
    cursor: pointer;
    transition: translate .18s, background-color .18s, box-shadow .18s;
  }
  button:hover:not(:disabled) { translate: 0 -1px; background: var(--accent-hover); box-shadow: 0 6px 12px #18498225; }
  button:active:not(:disabled) { translate: 0 1px; }
  button:disabled { opacity: .65; cursor: wait; }
  .secondary { background: #15223a; color: var(--ink); border-color: var(--line); }
  .secondary:hover:not(:disabled) { background: #202f49; box-shadow: none; }
  #toggle-button { margin-top: .65rem; }
  #name-field:not([hidden]) { animation: enter .32s cubic-bezier(.16,1,.3,1) both; }
  .company-list { border: 0; padding: 0; margin: 0; min-width: 0; }
  .company-list legend { margin: 0 0 .45rem; }
  .company-option {
    display: flex; align-items: center; gap: .75rem; margin: 0 0 .6rem;
    min-height: 65px; padding: .65rem .8rem; border: 1px solid var(--line);
    border-radius: 14px; background: #0c1528; cursor: pointer;
    transition: background-color .18s, border-color .18s;
  }
  .company-option:hover { background: #182941; border-color: #6e9ed7; }
  .company-option:has(:checked) { background: #142e36; border-color: var(--accent); }
  .company-option input { flex: none; width: 1.05rem; height: 1.05rem; margin: 0; accent-color: var(--accent); }
  .company-option strong { display: block; overflow-wrap: anywhere; }
  .company-option small { color: var(--muted); font-weight: 500; text-transform: capitalize; }
  .client { margin: 1.2rem 0 0; padding: .75rem .9rem; border: 1px solid var(--line); background: #0c1528; border-radius: 13px; }
  .client dt, .permissions h2 { font-size: .9rem; font-weight: 700; }
  .client dd { margin: .2rem 0 0; color: var(--muted); font: .82rem/1.5 ui-monospace, monospace; overflow-wrap: anywhere; }
  .permissions h2 { margin: 0 0 .55rem; }
  .permissions ul { margin: 0; padding: 0; list-style: none; color: var(--muted); overflow-wrap: anywhere; }
  .permissions li { padding: .5rem .65rem .5rem .9rem; border-left: 2px solid #6ba9bd; background: #14213a; border-radius: 0 .45rem .45rem 0; }
  .permissions li + li { margin-top: .35rem; }
  .actions { display: grid; grid-template-columns: 2fr 1fr; gap: .65rem; }
  .error, .success { padding: .7rem .85rem; border-radius: 13px; overflow-wrap: anywhere; animation: enter .22s ease-out both; }
  .error { background: #402233; color: #ffd0da; white-space: pre-wrap; }
  .success { background: #133630; color: #aff5dd; }
  @keyframes enter {
    from { opacity: 0; transform: translateY(9px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes tile-in {
    from { opacity: 0; transform: translateY(12px) scale(.94); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes ambient-drift {
    from { transform: translate3d(-2%, -1%, 0); opacity: .65; }
    to { transform: translate3d(3%, 2%, 0); opacity: 1; }
  }
  @keyframes shelf-drift {
    from { transform: translateY(0) rotate(var(--tilt)); }
    to { transform: translateY(-18px) rotate(calc(var(--tilt) + var(--direction) * 3deg)); }
  }
  @media (max-width: 950px) {
    .shelf-object { width: 8rem; opacity: .55; }
    .shelf-left { left: -3rem; }
    .shelf-right { right: -3rem; }
  }
  @media (max-width: 680px) {
    .shell { border-radius: 21px; }
    .brand { min-height: 78px; }
    .shelf-object { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
    .shelf-object { transform: rotate(var(--tilt)); }
    button:hover:not(:disabled), button:active:not(:disabled) { translate: none; }
  }
`;

const AUTH_SCENE = `
<div class="auth-scene" aria-hidden="true">
  <div class="shelf-object shelf-left"><span></span><span></span><span></span><span></span></div>
  <div class="shelf-object shelf-right"><span></span><span></span><span></span></div>
</div>`;

const BRAND_PANEL = `
<header class="brand">
  <div class="wordmark"><span class="logo" aria-hidden="true"></span>Stockroom</div>
  <div class="shelves" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span></div>
</header>`;

function htmlResponse(html: string): Response {
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer"
    }
  });
}

export function signInPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sign in | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
${AUTH_SCENE}
<div class="shell">
${BRAND_PANEL}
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
      Email address
      <input name="email" type="email" required autocomplete="email">
    </label>

    <label>
      Password
      <span class="password-wrap">
        <input name="password" type="password" required minlength="8"
          autocomplete="current-password">
        <button class="password-toggle" id="password-toggle" type="button"
          aria-label="Show password" aria-pressed="false">◉</button>
      </span>
    </label>

    <button id="submit-button" type="submit">Sign in</button>
  </form>

  <button id="toggle-button" class="secondary" type="button">
    Create an account
  </button>

  <p class="error" id="error" role="alert" hidden></p>
  <p class="success" id="success" role="status" hidden></p>
</main>
</div>

<script>
(() => {
  const form = document.getElementById("sign-in-form");
  const nameField = document.getElementById("name-field");
  const nameInput = form.elements.namedItem("name");
  const emailInput = form.elements.namedItem("email");
  const passwordInput = form.elements.namedItem("password");
  const passwordToggle = document.getElementById("password-toggle");
  const submitButton = document.getElementById("submit-button");
  const toggleButton = document.getElementById("toggle-button");
  const title = document.getElementById("page-title");
  const description = document.getElementById("page-description");
  const errorEl = document.getElementById("error");
  const successEl = document.getElementById("success");

  let creatingAccount = false;

  passwordToggle.addEventListener("click", () => {
    const visible = passwordInput.type === "text";
    passwordInput.type = visible ? "password" : "text";
    passwordToggle.textContent = visible ? "◉" : "◎";
    passwordToggle.setAttribute("aria-label", visible ? "Show password" : "Hide password");
    passwordToggle.setAttribute("aria-pressed", String(!visible));
  });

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
    toggleButton.disabled = true;
    submitButton.textContent = creatingAccount ? "Creating account…" : "Signing in…";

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

      const returnTo = oauthParams.get("return_to");
      if (returnTo?.startsWith("/accept-invitation?id=")) {
        window.location.assign(returnTo);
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
      toggleButton.disabled = false;
      submitButton.textContent = creatingAccount ? "Create account" : "Sign in";
    }
  });
})();
</script>
</body>
</html>`;

  return htmlResponse(html);
}

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function companyPage(companies: { id: string; name: string; role: string }[]): Response {
  const options = companies.map(company =>
    `<label class="company-option">
      <input type="radio" name="company" value="${escapeHtml(company.id)}" required>
      <span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(company.role)}</small></span>
    </label>`
  ).join("");
  const form = companies.length ? `
  <form id="company-form">
    <fieldset class="company-list">
      <legend>Available companies</legend>
      ${options}
    </fieldset>
    <button type="submit">Continue to access review</button>
  </form>` : "<p>Your account has no company membership. Ask your company administrator for access.</p>";

  return htmlResponse(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Choose a company | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
${AUTH_SCENE}
<div class="shell">
${BRAND_PANEL}
<main>
  <h1>Choose a company</h1>
  <p>This connector will use the company you choose. Reconnect to use a different company.</p>
  ${form}
  <p class="error" id="error" role="alert" hidden></p>
</main>
</div>
<script>
(() => {
  const form = document.getElementById("company-form");
  if (!form) return;
  const button = form.querySelector("button");
  const error = document.getElementById("error");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    error.hidden = true;
    button.disabled = true;
    button.textContent = "Connecting…";
    try {
      const company = new FormData(form).get("company");
      const response = await fetch("/api/auth/oauth2/continue", {
        method: "POST",
        headers: { "content-type": "application/json", "x-stockroom-company": company },
        body: JSON.stringify({ postLogin: true, oauth_query: location.search.slice(1) })
      });
      const result = await response.json();
      if (!response.ok || !result.url) {
        throw new Error(result.message || result.error_description || "Could not select this company. Reconnect and try again.");
      }
      location.assign(result.url);
    } catch (failure) {
      error.textContent = failure.message || "Could not continue. Try again.";
      error.hidden = false;
      button.disabled = false;
      button.textContent = "Continue to access review";
    }
  });
})();
</script>
</body>
</html>`);
}

export function consentPage(): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review access | Stockroom</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
${AUTH_SCENE}
<div class="shell">
${BRAND_PANEL}
<main>
  <h1>Review access</h1>
  <p>Review what this connector is requesting before you connect it to your Stockroom account.</p>

  <dl class="client">
    <dt>Client ID</dt>
    <dd id="client-id"></dd>
  </dl>
  <section class="permissions" aria-labelledby="permissions-title">
    <h2 id="permissions-title">Requested permissions</h2>
    <ul id="scope-list"></ul>
  </section>

  <div class="actions">
    <button id="approve" type="button">Allow access</button>
    <button id="deny" class="secondary" type="button">Deny</button>
  </div>

  <p class="error" id="error" role="alert" hidden></p>
</main>
</div>

<script>
(() => {
  const params = new URLSearchParams(window.location.search);
  const scopes = (params.get("scope") || "").split(" ").filter(Boolean);
  const clientId = params.get("client_id") || "(unknown client)";

  document.getElementById("client-id").textContent = clientId;

  const list = document.getElementById("scope-list");
  const scopeLabels = new Map([
    ["openid", "Identify your Stockroom account"],
    ["profile", "Read your profile information"],
    ["email", "Read your email address"],
    ["offline_access", "Keep the connector signed in between sessions"],
    ["mcp:tools", "Use Stockroom tools with your account permissions"]
  ]);

  for (const scope of scopes.length ? scopes : ["No scopes specified"]) {
    const item = document.createElement("li");
    item.textContent = scopeLabels.get(scope) || scope;
    list.appendChild(item);
  }

  const errorEl = document.getElementById("error");
  const approveButton = document.getElementById("approve");
  const denyButton = document.getElementById("deny");

  async function respond(accept) {
    errorEl.hidden = true;
    approveButton.disabled = true;
    denyButton.disabled = true;
    if (accept) approveButton.textContent = "Allowing access…";
    else denyButton.textContent = "Denying…";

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
      approveButton.textContent = "Allow access";
      denyButton.textContent = "Deny";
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

