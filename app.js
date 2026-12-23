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
  $("auth-submit").disabled = true;
  showStatus("auth-status", mode === "login" ? "Logging in..." : "Creating your account...");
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
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await loadDashboard();
    }
  } catch (error) {
    showStatus("auth-status", error.message || "Something went wrong.", "error");
  } finally { $("auth-submit").disabled = false; }
});

async function loadDashboard() {
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) return;
  currentUser = user;
  const { data: profile, error } = await db.from("profiles").select("username,coin_balance,referral_code,referral_count").eq("id", user.id).single();
  if (error) { showStatus("auth-status", "Your account is signed in, but the database setup is not complete. Run schema.sql in Supabase SQL Editor.", "error"); return; }
  $("auth-panel").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  $("player-name").textContent = profile.username || user.email.split("@")[0];
  $("balance").textContent = Number(profile.coin_balance).toLocaleString();
  $("ref-count").textContent = profile.referral_count;
  $("ref-progress").style.width = Math.min(profile.referral_count * 10, 100) + "%";
  $("ref-link").value = location.origin + location.pathname + "?ref=" + encodeURIComponent(profile.referral_code);
  await loadTransactions();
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
// Withdrawal details are a local preview only; no transfer request or coin deduction occurs.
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
$("withdrawal-preview-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!chosenPackage) return;
  const username = $("lagos-life-username").value.trim();
  if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
    $("withdrawal-confirmation").textContent = "Please enter a valid username (3–30 letters, numbers, dots, underscores or hyphens).";
    $("withdrawal-confirmation").classList.remove("hidden");
    return;
  }
  const confirmation = $("withdrawal-confirmation");
  confirmation.replaceChildren();
  const title = document.createElement("b"); title.textContent = "Preview ready — not submitted";
  const details = document.createElement("p");
  details.textContent = "Lagos Life username: " + username + ". Package: " + chosenPackage.coins.toLocaleString() + " website coins. Proposed amount: " + chosenPackage.reward + ". No coins were deducted and no transfer or request was sent. Official Vatar transfer authorization is required first.";
  confirmation.append(title, details);
  confirmation.classList.remove("hidden");
});
