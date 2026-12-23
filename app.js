const SUPABASE_URL = "https://sseiwaokcsmfppdxoamr.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_445W2OQi4ix8umBNFzlN_A_oRO0Ji-q";
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = (id) => document.getElementById(id);
let mode = "login";
let currentUser = null;

function showStatus(id, message, type = "") {
  const el = $(id); el.textContent = message; el.className = "status " + type;
}
function setMode(next) {
  mode = next;
  $("login-tab").classList.toggle("active", mode === "login");
  $("signup-tab").classList.toggle("active", mode === "signup");
  $("username-wrap").classList.toggle("hidden", mode !== "signup");
  $("auth-title").textContent = mode === "login" ? "Welcome back" : "Create your account";
  $("auth-submit").textContent = mode === "login" ? "Log in" : "Create account";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  showStatus("auth-status", "");
}
$("login-tab").addEventListener("click", () => setMode("login"));
$("signup-tab").addEventListener("click", () => setMode("signup"));

$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("email").value.trim();
  const password = $("password").value;
  const submitButton = $("auth-submit");
  submitButton.disabled = true;
  showStatus("auth-status", mode === "login" ? "Checking your login details..." : "Creating your account...");
  try {
    if (mode === "signup") {
      const username = $("username").value.trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw new Error("Username must be 3–20 characters using letters, numbers or underscores.");
      const referralCode = new URLSearchParams(location.search).get("ref");
      const { error } = await db.auth.signUp({
        email, password,
        options: { emailRedirectTo: "https://vatar-money-generator.vercel.app/", data: { username, referral_code: referralCode || null } }
      });
      if (error) throw error;
      showStatus("auth-status", "Account created. Check your email if confirmation is enabled, then log in.", "success");
      setMode("login");
    } else {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error("Login was not completed. Please try again.");
      showStatus("auth-status", "Login successful. Opening your dashboard...");
      await loadDashboard();
      if ($("dashboard").classList.contains("hidden")) {
        showStatus("auth-status", "You are signed in, but your player profile could not be loaded. Refresh once; if it continues, contact support.", "error");
      }
    }
  } catch (error) {
    showStatus("auth-status", error.message || "Login failed. Please check your details and try again.", "error");
  } finally { submitButton.disabled = false; }
});

async function loadDashboard() {
  const { data, error: authError } = await db.auth.getUser();
  const user = data?.user;
  if (authError) throw authError;
  if (!user) throw new Error("Please enter your email and password, then tap Log in.");
  currentUser = user;
  const { data: profile, error } = await db.from("profiles")
    .select("username,coin_balance,referral_code,referral_count")
    .eq("id", user.id).maybeSingle();
  if (error) throw new Error("Could not load your player profile: " + error.message);
  if (!profile) throw new Error("Your account has no player profile yet. Please contact support.");
  $("player-name").textContent = profile.username || user.email.split("@")[0];
  $("balance").textContent = Number(profile.coin_balance || 0).toLocaleString();
  $("ref-count").textContent = Number(profile.referral_count || 0);
  $("ref-progress").style.width = Math.min(Number(profile.referral_count || 0) * 10, 100) + "%";
  $("ref-link").value = location.origin + location.pathname + "?ref=" + encodeURIComponent(profile.referral_code || "");
  $("auth-panel").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  await loadTransactions();
  await loadWithdrawalRequests();
  await loadAdminDashboard();
}
async function loadTransactions() {
  const { data, error } = await db.from("coin_transactions").select("amount,reason,created_at").order("created_at", { ascending: false }).limit(12);
  if (error) return;
  const container = $("transactions");
  if (!data.length) { container.innerHTML = '<p class="wallet-note">No activity yet. Claim your daily reward to get started.</p>'; return; }
  container.replaceChildren(...data.map((item) => {
    const row = document.createElement("div"); row.className = "transaction";
    const left = document.createElement("div"); left.textContent = item.reason;
    const date = document.createElement("small"); date.textContent = new Date(item.created_at).toLocaleString(); left.append(date);
    const amount = document.createElement("span"); amount.className = "positive"; amount.textContent = "+" + Number(item.amount).toLocaleString() + " coins";
    row.append(left, amount); return row;
  }));
}
$("daily-claim").addEventListener("click", async () => {
  $("daily-claim").disabled = true; showStatus("daily-status", "Checking your daily reward...");
  const { data, error } = await db.rpc("claim_daily_coins");
  if (error) showStatus("daily-status", "Could not claim. Check that schema.sql has been run.", "error");
  else if (data?.claimed) {
    $("balance").textContent = Number(data.new_balance).toLocaleString();
    showStatus("daily-status", "100 coins added to your wallet!", "success");
    await loadTransactions();
  } else showStatus("daily-status", "You've already claimed today's reward. Come back tomorrow.");
  $("daily-claim").disabled = false;
});
$("copy-link").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("ref-link").value); showStatus("ref-status", "Referral link copied!", "success"); }
  catch { $("ref-link").select(); showStatus("ref-status", "Select and copy your link."); }
});
$("logout").addEventListener("click", async () => { await db.auth.signOut(); location.reload(); });

db.auth.onAuthStateChange((_event, session) => {
  if (session?.user) setTimeout(loadDashboard, 0);
});
loadDashboard();
// Withdrawal requests are recorded for history only; this does not initiate a game transfer.
let chosenPackage = null;
document.querySelectorAll(".package-button").forEach((button) => {
  button.addEventListener("click", () => {
    chosenPackage = { coins: Number(button.dataset.coins), reward: button.dataset.reward };
    $("selected-package-title").textContent = chosenPackage.coins.toLocaleString() + " website coins selected";
    $("selected-package-message").textContent = "Proposed amount: " + chosenPackage.reward + " Lagos Life currency. Enter your Lagos Life username below to review this preview.";
    $("preview-confirm").disabled = false;
    $("withdrawal-confirmation").classList.add("hidden");
    $("package-selection").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
});
$("withdrawal-preview-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser || !chosenPackage) {
    $("withdrawal-confirmation").textContent = "Please log in and choose a package first.";
    $("withdrawal-confirmation").classList.remove("hidden");
    return;
  }
  const username = $("lagos-life-username").value.trim();
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
    $("withdrawal-confirmation").textContent = "Please enter a valid username (3–30 letters, numbers, dots, underscores or hyphens).";
    $("withdrawal-confirmation").classList.remove("hidden");
    return;
  }
  const submit = $("preview-confirm");
  submit.disabled = true;
  submit.textContent = "Saving request...";
  try {
    const { data, error } = await db.from("withdrawal_requests").insert({
      user_id: currentUser.id,
      lagos_life_username: username,
      package_coins: chosenPackage.coins,
      proposed_reward: chosenPackage.reward
    }).select("id,status,created_at").single();
    if (error) throw error;
    const confirmation = $("withdrawal-confirmation");
    confirmation.replaceChildren();
    const title = document.createElement("b"); title.textContent = "Request saved — pending review";
    const details = document.createElement("p");
    details.textContent = "Lagos Life username: " + username + ". Package: " + chosenPackage.coins.toLocaleString() + " website coins. Proposed amount: " + chosenPackage.reward + ". Request status: Pending. No coins were deducted and no game transfer was made.";
    confirmation.append(title, details);
    confirmation.classList.remove("hidden");
    await loadWithdrawalRequests();
  } catch (error) {
    $("withdrawal-confirmation").textContent = error.message || "Could not save request. Please check the database setup.";
    $("withdrawal-confirmation").classList.remove("hidden");
  } finally {
    submit.disabled = false;
    submit.textContent = "Review request";
  }
});

async function loadWithdrawalRequests() {
  if (!currentUser) return;
  const container = $("withdrawal-requests");
  const { data, error } = await db.from("withdrawal_requests")
    .select("lagos_life_username,package_coins,proposed_reward,status,created_at")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false }).limit(20);
  if (error) {
    container.textContent = "Withdrawal history is not available yet. Run the updated schema.sql in Supabase.";
    return;
  }
  if (!data.length) {
    container.innerHTML = '<p class="wallet-note">No withdrawal requests yet.</p>';
    return;
  }
  container.replaceChildren(...data.map((item) => {
    const row = document.createElement("div"); row.className = "transaction";
    const left = document.createElement("div");
    left.textContent = item.package_coins.toLocaleString() + " coins · " + item.lagos_life_username;
    const date = document.createElement("small"); date.textContent = new Date(item.created_at).toLocaleString();
    left.append(date);
    const right = document.createElement("span"); right.className = "request-status " + item.status;
    right.textContent = item.status.charAt(0).toUpperCase() + item.status.slice(1);
    row.append(left, right); return row;
  }));
}


async function loadAdminDashboard() {
  const panel = $("admin-panel");
  const { data: allowed, error } = await db.rpc("is_vatar_admin");
  if (error || !allowed) { panel.classList.add("hidden"); return; }
  panel.classList.remove("hidden");
  const { data, error: listError } = await db.from("withdrawal_requests")
    .select("id,user_id,lagos_life_username,package_coins,proposed_reward,status,created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (listError) { $("admin-status").textContent = "Could not load requests: " + listError.message; return; }
  $("admin-total").textContent = data.length;
  $("admin-pending").textContent = data.filter(x => x.status === "pending").length;
  const container = $("admin-requests");
  if (!data.length) { container.innerHTML = '<p class="wallet-note">No requests have been submitted yet.</p>'; return; }
  container.replaceChildren(...data.map(item => {
    const card = document.createElement("div"); card.className = "transaction admin-request";
    const info = document.createElement("div");
    info.textContent = item.lagos_life_username + " · " + item.package_coins.toLocaleString() + " coins · " + item.proposed_reward;
    const meta = document.createElement("small"); meta.textContent = "User ID: " + item.user_id + " · " + new Date(item.created_at).toLocaleString();
    info.append(meta);
    const actions = document.createElement("div"); actions.className = "admin-actions";
    const status = document.createElement("span"); status.className = "request-status " + item.status; status.textContent = item.status.toUpperCase(); actions.append(status);
    if (item.status === "pending") {
      for (const choice of ["approved","rejected"]) {
        const btn = document.createElement("button"); btn.type = "button"; btn.className = "outline-button"; btn.textContent = choice === "approved" ? "Approve" : "Reject";
        btn.addEventListener("click", async () => {
          btn.disabled = true; $("admin-status").textContent = "Updating request...";
          const { error: updateError } = await db.rpc("admin_set_withdrawal_status", { p_request_id: item.id, p_status: choice });
          if (updateError) { $("admin-status").textContent = updateError.message; btn.disabled = false; return; }
          $("admin-status").textContent = "Request marked " + choice + ".";
          await loadAdminDashboard();
          if (currentUser?.id === item.user_id) await loadWithdrawalRequests();
        });
        actions.append(btn);
      }
    }
    card.append(info, actions); return card;
  }));
}


// Vatar Games SDK verification: works only when launched inside an authorized Vatar Games frame.
// This verifies the signed player session, not an arbitrary typed Lagos Life username.
$("verify-vatar-player").addEventListener("click", async () => {
  const button = $("verify-vatar-player");
  button.disabled = true;
  showStatus("vatar-verification-status", "Checking for a Vatar Games session...");
  try {
    if (!window.Vatar || typeof window.Vatar.init !== "function" || typeof window.Vatar.session !== "function") {
      throw new Error("Vatar session not detected. Open this website from its approved Vatar Games app environment.");
    }
    await window.Vatar.init();
    const session = await window.Vatar.session();
    if (!session || typeof session !== "string") throw new Error("Vatar did not provide a valid session. Please reopen the game and try again.");
    const response = await fetch("/api/vatar/session-verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.verified) throw new Error(result.error || "Vatar player verification failed.");
    const verifiedName = result.name || "Vatar player";
    const playerId = result.playerId || "Unavailable";
    showStatus("vatar-verification-status", "Verified Vatar player: " + verifiedName + " · Player ID: " + playerId + " · Mode: " + (result.mode || "unknown"), "success");
  } catch (error) {
    showStatus("vatar-verification-status", error.message || "Could not verify Vatar player.", "error");
  } finally {
    button.disabled = false;
  }
});
