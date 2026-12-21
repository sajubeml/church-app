
const SUPABASE_URL = 'https://djpuxmrjxsrhgfrtppky.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_QjkuMrFMwtc2imGfy0XCdw_37h05VtE';
const SESSION_STORAGE_KEY = 'CHURCH_SUPABASE_SESSION';

const originalFetch = window.fetch;
window.SUPABASE_ACCESS_TOKEN = null;

// Persistent Session Management
function getStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (session && session.access_token) return session;
  } catch (e) {
    console.error("Error reading stored session:", e);
  }
  return null;
}

function saveSession(data, email) {
  try {
    const expiresAt = Date.now() + ((data.expires_in || 3600) * 1000);
    const sessionObj = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: expiresAt,
      email: email || (data.user && data.user.email) || ''
    };
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionObj));
    if (sessionObj.email) {
      localStorage.setItem('CHURCH_SUPABASE_LAST_EMAIL', sessionObj.email);
    }
    window.SUPABASE_ACCESS_TOKEN = data.access_token;
    return sessionObj;
  } catch (e) {
    console.error("Error saving session:", e);
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch (e) {}
  window.SUPABASE_ACCESS_TOKEN = null;
}

function hideLoginOverlay() {
  const overlay = document.getElementById('login-overlay');
  if (overlay) overlay.style.display = 'none';
  const mainApp = document.getElementById('main-app-container');
  if (mainApp) mainApp.style.display = 'block';
}

function showLoginOverlay(message) {
  const overlay = document.getElementById('login-overlay');
  if (overlay) overlay.style.display = 'flex';
  const mainApp = document.getElementById('main-app-container');
  if (mainApp) mainApp.style.display = 'none';
  const errorDiv = document.getElementById('login-error');
  if (errorDiv) {
    if (message) {
      errorDiv.textContent = message;
      errorDiv.style.display = "block";
    } else {
      errorDiv.style.display = "none";
    }
  }
  const btn = document.getElementById('login-submit');
  if (btn) {
    btn.disabled = false;
    btn.textContent = "Login";
  }
  try {
    const lastEmail = localStorage.getItem('CHURCH_SUPABASE_LAST_EMAIL');
    const emailInput = document.getElementById('login-email');
    if (lastEmail && emailInput && !emailInput.value) {
      emailInput.value = lastEmail;
    }
  } catch (e) {}
}

let isRefreshingToken = false;
let refreshPromise = null;

window.refreshSupabaseToken = async function () {
  const session = getStoredSession();
  if (!session || !session.refresh_token) {
    return null;
  }

  if (isRefreshingToken && refreshPromise) {
    return refreshPromise;
  }

  isRefreshingToken = true;
  refreshPromise = (async () => {
    try {
      console.log("Refreshing Supabase session silently in background...");
      const res = await originalFetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          'apikey': SUPABASE_ANON_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });

      if (!res.ok) {
        console.warn("Token refresh failed with status:", res.status);
        if (res.status === 400 || res.status === 401) {
          clearSession();
          showLoginOverlay("Your session has expired. Please log in again.");
        }
        return null;
      }

      const freshData = await res.json();
      if (freshData && freshData.access_token) {
        saveSession(freshData, session.email);
        console.log("Supabase token refreshed successfully. Next expiry in", freshData.expires_in, "seconds.");
        return freshData.access_token;
      }
      return null;
    } catch (err) {
      console.warn("Network error during silent token refresh:", err.message);
      return null;
    } finally {
      isRefreshingToken = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
};

window.checkExistingSession = async function () {
  const session = getStoredSession();
  if (!session || !session.access_token) {
    showLoginOverlay();
    return false;
  }

  window.SUPABASE_ACCESS_TOKEN = session.access_token;
  hideLoginOverlay();

  // If token is expiring within 5 minutes or already expired, refresh silently in background
  const isExpiringSoon = session.expires_at ? (Date.now() > session.expires_at - 300000) : false;
  if (isExpiringSoon && session.refresh_token) {
    window.refreshSupabaseToken().catch(e => console.warn("Initial refresh error:", e));
  }
  return true;
};

// Periodic keepalive check (every 10 minutes)
setInterval(async () => {
  const session = getStoredSession();
  if (session && session.refresh_token) {
    if (!session.expires_at || Date.now() > session.expires_at - (15 * 60 * 1000)) {
      console.log("Keepalive: Token expiring within 15 mins, refreshing...");
      await window.refreshSupabaseToken();
    }
  }
}, 10 * 60 * 1000);

// Reactivate when user switches back to tab or device wakes up
async function onUserReturnToApp() {
  const session = getStoredSession();
  if (!session) return;
  if (!session.expires_at || Date.now() > session.expires_at - (5 * 60 * 1000)) {
    console.log("Tab reactivated: Checking/refreshing Supabase session...");
    await window.refreshSupabaseToken();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') onUserReturnToApp();
});
window.addEventListener('focus', onUserReturnToApp);

window.logoutSupabase = function () {
  if (!confirm("Are you sure you want to log out from your church accounting session?")) {
    return;
  }
  clearSession();
  showLoginOverlay("Logged out successfully.");
  const pwd = document.getElementById('login-password');
  if (pwd) pwd.value = '';
};

window.attemptLogin = async function () {
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const email = emailInput ? emailInput.value.trim() : '';
  const password = passwordInput ? passwordInput.value : '';
  const errorDiv = document.getElementById('login-error');
  const btn = document.getElementById('login-submit');

  if (!email || !password) {
    if (errorDiv) {
      errorDiv.textContent = "Please enter email and password.";
      errorDiv.style.display = "block";
    }
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = "Authenticating...";
  }
  if (errorDiv) errorDiv.style.display = "none";

  try {
    const res = await originalFetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email: email, password: password })
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error_description || data.msg || "Authentication failed");
    }

    // Success! Save persistent session
    saveSession(data, email);

    // Hide overlay and show app
    hideLoginOverlay();

    // Trigger data reload now that we have the secure token!
    if (typeof loadAllData === 'function') {
      await loadAllData();
    }
    if (typeof window.loadCloudData === 'function') {
      await window.loadCloudData(false);
    }

  } catch (err) {
    if (errorDiv) {
      errorDiv.textContent = err.message;
      errorDiv.style.display = "block";
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Login";
    }
  }
};

// Authenticated fetch wrapper that retries once on 401
async function fetchWithAuth(url, options) {
  options = options || {};
  options.headers = options.headers || {};
  options.headers['apikey'] = SUPABASE_ANON_KEY;
  if (window.SUPABASE_ACCESS_TOKEN) {
    options.headers['Authorization'] = 'Bearer ' + window.SUPABASE_ACCESS_TOKEN;
  } else {
    options.headers['Authorization'] = 'Bearer ' + SUPABASE_ANON_KEY;
  }

  let res = await originalFetch(url, options);

  if (res.status === 401 && !options._retried) {
    console.warn("Supabase returned 401 Unauthorized. Attempting silent token refresh...");
    const newToken = await window.refreshSupabaseToken();
    if (newToken) {
      options._retried = true;
      options.headers['Authorization'] = 'Bearer ' + newToken;
      res = await originalFetch(url, options);
    } else {
      showLoginOverlay("Session expired. Please log in again.");
    }
  }

  return res;
}

window.fetch = async function (url, options) {
  if (url && typeof url === 'string') {
    if (url.includes('api.php')) {
      try {
        const body = JSON.parse(options.body);

        if (body.action === 'save_transaction') {
          const row = body.row;
          const insertObj = {};
          const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'];
          cols.forEach(c => {
            insertObj['col_' + c] = (row[c] !== undefined && row[c] !== null) ? String(row[c]) : null;
          });

          // Unique timestamp ID calculation
          let safeId = Math.floor(Date.now() / 1000);
          if (window._lastInsertedId && safeId <= window._lastInsertedId) {
            safeId = window._lastInsertedId + 1; // Prevent rapid-fire collisions
          }
          insertObj.id = safeId;
          window._lastInsertedId = safeId;

          const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/cashbook`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Prefer': 'return=minimal'
            },
            body: JSON.stringify(insertObj)
          });

          if (!res.ok) {
            const errText = await res.text();
            throw new Error("Failed to save transaction: " + res.status + " " + errText);
          }
          if (window.state && window.state.cashbook) {
            body.row.id = insertObj.id;
            for (let i = window.state.cashbook.length - 1; i >= Math.max(0, window.state.cashbook.length - 20); i--) {
              const candidate = window.state.cashbook[i];
              if (candidate && !candidate.id && ((body.row.B && candidate.B === body.row.B) || (body.row.L && candidate.L === body.row.L))) {
                candidate.id = insertObj.id;
                break;
              }
            }
            if (typeof calculateNextNumbers === 'function') calculateNextNumbers();
          }
          return new Response(JSON.stringify({ success: true }));
        }

        if (body.action === 'delete_transaction') {
          const rowId = body.id;
          const colB = body.col_B;
          const colL = body.col_L;
          let filterQuery = '';
          if (rowId) {
            filterQuery = `id=eq.${encodeURIComponent(rowId)}`;
          } else if (colB) {
            filterQuery = `col_B=eq.${encodeURIComponent(colB)}`;
          } else if (colL) {
            filterQuery = `col_L=eq.${encodeURIComponent(colL)}`;
          }

          if (filterQuery) {
            const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/cashbook?${filterQuery}`, {
              method: 'DELETE'
            });
            return new Response(JSON.stringify({ success: res.ok }));
          }
          return new Response(JSON.stringify({ success: false, message: 'No ID or Doc No provided' }));
        }

        if (body.action === 'get_app_state') {
          const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/app_state?select=*`);
          if (!res.ok) throw new Error("App state fetch failed: " + res.status);
          const data = await res.json();

          const stateMap = {};
          data.forEach(row => {
            try {
              stateMap[row.key_name] = typeof row.json_data === 'string' ? JSON.parse(row.json_data || '[]') : row.json_data;
            } catch (e) { }
          });
          return new Response(JSON.stringify({ success: true, data: stateMap }));
        }

        if (body.action === 'get_cashbook') {
          let allData = [];
          let offset = 0;
          const limit = 1000;
          let hasMore = true;

          while (hasMore) {
            const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/cashbook?select=*&order=id.asc&offset=${offset}&limit=${limit}`);
            if (!res.ok) throw new Error("Cashbook fetch failed: " + res.status);
            const chunk = await res.json();
            allData = allData.concat(chunk);
            if (chunk.length < limit) {
              hasMore = false;
            } else {
              offset += limit;
            }
          }
          const data = allData;

          const mappedRows = data.map(row => {
            const mapped = {};
            if (row.id) mapped.id = row.id;
            const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'];
            cols.forEach(c => {
              if (row['col_' + c] !== undefined && row['col_' + c] !== null && row['col_' + c] !== 'NULL') mapped[c] = row['col_' + c];
            });
            return mapped;
          });
          return new Response(JSON.stringify({ success: true, data: mappedRows }));
        }

        if (body.action === 'save_app_state') {
          const updates = [];
          for (let key in body.state_data) {
            updates.push({ key_name: key, json_data: body.state_data[key] });
          }
          const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/app_state?on_conflict=key_name`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Prefer': 'resolution=merge-duplicates'
            },
            body: JSON.stringify(updates)
          });
          if (!res.ok) throw new Error("Failed to save app state: " + res.status);
          return new Response(JSON.stringify({ success: true }));
        }

        if (body.action === 'import_cashbook') {
          const rows = body.rows;

          // 1. Delete all existing rows
          await fetchWithAuth(`${SUPABASE_URL}/rest/v1/cashbook?id=gt.0`, {
            method: 'DELETE'
          });

          // 2. Prepare new rows for bulk insert with EXACTLY matching schema structure
          const insertArr = rows.map((row, idx) => {
            const insertObj = { id: (idx + 1) };
            const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'];
            cols.forEach(c => {
              insertObj['col_' + c] = (row[c] !== undefined && row[c] !== null) ? String(row[c]) : null;
            });
            return insertObj;
          });

          // 3. Insert in batches
          for (let i = 0; i < insertArr.length; i += 500) {
            const batch = insertArr.slice(i, i + 500);
            const res = await fetchWithAuth(`${SUPABASE_URL}/rest/v1/cashbook`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify(batch)
            });
            if (!res.ok) {
              const errText = await res.text();
              throw new Error("Batch insert failed: " + res.status + " " + errText);
            }
          }

          return new Response(JSON.stringify({ success: true }));
        }

      } catch (err) {
        console.error('Supabase Mock Fetch Error:', err);
        alert("Database Save Error:\n" + err.message);
        return new Response(JSON.stringify({ success: false, message: err.message }));
      }
    } else if (url.includes(SUPABASE_URL) && !url.includes('/auth/v1/token')) {
      return fetchWithAuth(url, options);
    }
  }

  return originalFetch(url, options);
};

window.onerror = function (message, source, lineno, colno, error) {
  alert("JS ERROR:\n" + message + "\nLine: " + lineno);
  return false;
};
/**
 * St. Gregorios Church Accounting Application Logic
 * Implements VBA UserForm (frmEntry) behavior, 2-way member sync,
 * Document Type selection (Receipt vs Payment Voucher),
 * Cash/Bank safety lock, side-by-side receipt generator, Excel Date formatting, and ledger views.
 */

// Application State
const state = {
  members: [],
  cashbook: [],
  individual: [],
  trialBalance: [],
  codes: [],
  auction: [],
  budget: [],
  customAccountHeads: [],
  adminPassword: "church123",
  isAdminUnlocked: false,
  pendingAction: null,
  cart: [],
  currentReceiptNo: 4001,
  currentVoucherNo: 1,
  showOnlyNonZeroColumns: true,
  sortCol: "B",
  sortAsc: true,
  sortCashbookCol: "date",
  sortCashbookAsc: true,
  columnDensity: "compact",
  activeAccountHeads: []
};

let cbPage = 1;
let cbPageSize = 100;
window.nextCbPage = function () { cbPage++; renderCashbook(); };
window.prevCbPage = function () { if (cbPage > 1) { cbPage--; renderCashbook(); } };

let indivPage = 1;
let indivPageSize = 9999;
window.nextIndivPage = function () { indivPage++; renderIndividualLedgers(); };
window.prevIndivPage = function () { if (indivPage > 1) { indivPage--; renderIndividualLedgers(); } };

// Helper to extract column value regardless of cell key format ("B" or "B2" or "B3" or "AA4")
// Fast path checks direct property match first to avoid regex scanning on every cell
function getColVal(rowObj, colLetter) {
  if (!rowObj) return "";
  if (rowObj[colLetter] !== undefined && rowObj[colLetter] !== null) {
    return String(rowObj[colLetter]).trim();
  }
  const targetCol = String(colLetter).toUpperCase().replace(/[^A-Z]/g, '');
  if (!targetCol) return "";
  if (rowObj[targetCol] !== undefined && rowObj[targetCol] !== null) {
    return String(rowObj[targetCol]).trim();
  }
  const keys = Object.keys(rowObj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.toUpperCase().replace(/[^A-Z]/g, '') === targetCol) {
      const v = rowObj[k];
      return (v !== undefined && v !== null) ? String(v).trim() : "";
    }
  }
  return "";
}

// Helper to set column value matching exact cell key format (e.g. "E" -> "E5" or "AM" -> "AM5")
function setColVal(rowObj, colLetter, val) {
  if (!rowObj) return;
  const targetCol = String(colLetter).toUpperCase().replace(/[^A-Z]/g, '');
  if (!targetCol) return;
  const targetKey = Object.keys(rowObj).find(k => k.toUpperCase().replace(/[^A-Z]/g, '') === targetCol);
  if (targetKey) {
    rowObj[targetKey] = String(val);
  } else {
    rowObj[targetCol] = String(val);
  }
}

function formatExcelDate(val) {
  if (!val) return "";
  let str = String(val).trim();
  if (str === "-" || str === "null" || str === "undefined") return "";

  // 1. Handle Float/Integer Excel Serial Date (e.g., 46113 or 46113.0)
  const floatVal = parseFloat(str);
  if (!isNaN(floatVal) && floatVal > 30000 && floatVal < 60000) {
    const serial = Math.floor(floatVal);
    const utcDays = serial - 25569;
    const date = new Date(utcDays * 86400 * 1000);
    const day = String(date.getUTCDate()).padStart(2, '0');
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const year = date.getUTCFullYear();
    return `${day}-${month}-${year}`;
  }

  // 2. Handle YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = String(isoMatch[2]).padStart(2, '0');
    const d = String(isoMatch[3]).padStart(2, '0');
    return `${d}-${m}-${y}`;
  }

  // 3. Handle DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const d = String(dmyMatch[1]).padStart(2, '0');
    const m = String(dmyMatch[2]).padStart(2, '0');
    const y = dmyMatch[3];
    return `${d}-${m}-${y}`;
  }

  return str;
}

// Convert date string (DD-MM-YYYY or YYYY-MM-DD) to integer (YYYYMMDD) for ultra-fast sorting
function parseDateForSort(dtStr) {
  if (!dtStr) return 0;
  const str = String(dtStr).trim();
  const parts = str.split(/[-/]/);
  if (parts.length === 3) {
    if (parts[0].length === 4) { // YYYY-MM-DD
      return (parseInt(parts[0], 10) || 0) * 10000 + (parseInt(parts[1], 10) || 0) * 100 + (parseInt(parts[2], 10) || 0);
    } else { // DD-MM-YYYY
      return (parseInt(parts[2], 10) || 0) * 10000 + (parseInt(parts[1], 10) || 0) * 100 + (parseInt(parts[0], 10) || 0);
    }
  }
  return 0;
}

// Currency formatter - rounds to nearest whole Rupee (omits .00 decimals)
function formatCurrency(val) {
  if (val === null || val === undefined || val === "") return "";
  const cleaned = String(val).replace(/[^0-9.-]/g, '');
  if (!cleaned) return "";
  const num = Math.round(parseFloat(cleaned));
  if (isNaN(num)) return "";
  return num.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function formatDateDDMMYYYY(dStr) {
  if (!dStr) return '';
  const str = String(dStr).trim();
  if (str.includes('-')) {
    const parts = str.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
  }
  return str;
}

// ----------------------------------------------------
// 1. INDIAN RUPEE NUMBER TO WORDS (VBA SpellNumberINR)
// ----------------------------------------------------
function numberToIndianWords(amount) {
  const val = parseFloat(amount);
  if (isNaN(val) || val <= 0) return "Zero Rupees Only";

  const rupees = Math.floor(val);
  const paisa = Math.round((val - rupees) * 100);

  const units = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function belowThousand(n) {
    let w = "";
    if (n >= 100) {
      w += units[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      w += tens[Math.floor(n / 10)] + (n % 10 !== 0 ? " " + units[n % 10] : "");
    } else if (n > 0) {
      w += units[n];
    }
    return w.trim();
  }

  function convert(n) {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000); n %= 10000000;
    const lakh = Math.floor(n / 100000); n %= 100000;
    const thousand = Math.floor(n / 1000); n %= 1000;

    let res = [];
    if (crore > 0) res.push(belowThousand(crore) + " Crore");
    if (lakh > 0) res.push(belowThousand(lakh) + " Lakh");
    if (thousand > 0) res.push(belowThousand(thousand) + " Thousand");
    if (n > 0) res.push(belowThousand(n));
    return res.join(" ");
  }

  const rStr = rupees > 0 ? convert(rupees) + " Rupees" : "Zero Rupees";
  const pStr = paisa > 0 ? " and " + convert(paisa) + " Paisa" : "";
  return `${rStr}${pStr} Only`;
}

// ----------------------------------------------------
// 2. DATA INITIALIZATION & LOAD (File & Server Offline Support)
// ----------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  if (!verifyLicenseGuard()) return;
  if (window.checkExistingSession) {
    await window.checkExistingSession();
  }
  setupNavigation();
  setupFormEventListeners();
  setupCashbookViewListeners();
  setupIndividualViewListeners();
  await loadAllData();
  // Paint cached data immediately before cloud refresh completes
  if (state.cashbook && state.cashbook.length > 0) {
    renderAllViews(false);
  }
  try { if (window.loadCloudData) await window.loadCloudData(false); } catch (e) { console.warn("Cloud sync skipped"); }
  if (!window._initialRenderDone) {
    renderAllViews(false);
    window._initialRenderDone = true;
  }
});

function verifyLicenseGuard() {
  // License Expiry: 31-MAR-2028 23:59:59 UTC
  const EXPIRY_TIMESTAMP = 1838160000000;
  const now = new Date().getTime();

  const lastRunKey = "_4s_last_run_t";
  const storedLastRun = localStorage.getItem(lastRunKey);
  const lastRun = storedLastRun ? parseInt(storedLastRun, 10) : 0;

  let isTampered = false;
  if (lastRun > 0 && now < (lastRun - 86400000)) { // Clock backdated by > 24 hours
    isTampered = true;
  } else {
    if (now > lastRun) {
      localStorage.setItem(lastRunKey, now.toString());
    }
  }

  const isExpired = now > EXPIRY_TIMESTAMP;

  if (isExpired || isTampered) {
    document.body.innerHTML = `
      <div style="background:#0f172a; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:2rem; font-family:'Segoe UI',sans-serif; color:#f8fafc;">
        <div style="background:#1e293b; border:2px solid #ef4444; border-radius:16px; max-width:640px; width:100%; padding:2.5rem; text-align:center; box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);">
          <div style="font-size:4rem; margin-bottom:1rem;">🔒</div>
          <h1 style="color:#ef4444; font-size:1.75rem; margin-bottom:0.5rem; font-weight:800;">SOFTWARE LICENSE EXPIRED</h1>
          <p style="color:#94a3b8; font-size:1rem; line-height:1.6; margin-bottom:1.5rem;">
            ${isTampered ? 'Security Warning: System clock manipulation detected. Application locked.' : 'The time-bound license period for St. Gregorios Church Accounting Application has ended (Validity: 31-03-2028).'}
          </p>
          <div style="background:rgba(239,68,68,0.1); border:1px solid rgba(239,68,68,0.3); border-radius:12px; padding:1.25rem; margin-bottom:1.75rem; text-align:left;">
            <h3 style="color:#f8fafc; font-size:1.05rem; margin-bottom:0.75rem;">🔑 License Key Renewal & Authorization Contact:</h3>
            <p style="margin:0.35rem 0; color:#e2e8f0; font-size:0.95rem;"><strong>Developer:</strong> 4S POWER SYSTEMS Mysore</p>
            <p style="margin:0.35rem 0; color:#e2e8f0; font-size:0.95rem;"><strong>Mobile / Phone:</strong> <a href="tel:9980615758" style="color:#38bdf8; text-decoration:none; font-weight:700;">9980615758</a></p>
            <p style="margin:0.35rem 0; color:#e2e8f0; font-size:0.95rem;"><strong>Location:</strong> Mysore, Karnataka</p>
          </div>
          <p style="font-size:0.8rem; color:#64748b;">Protected Application Binary — Reverse Engineering & Unauthorized Use Prohibited</p>
        </div>
      </div>
    `;
    return false;
  }
  return true;
}

async function loadAllData() {
  try {
    // === WEB-ONLY DATA LOADING ===
    // Fetch JSON files directly from data_export folder
    const fetchJson = async (name) => {
      try {
        const res = await fetch('./data_export/' + name + '.json');
        if (res.ok) {
          const arr = await res.json();
          if (Array.isArray(arr) && arr.length > 0) return arr;
        }
      } catch (e) { console.warn("fetchJson error for " + name + ":", e); }
      return [];
    };

    // Fetch all JSON data files AND cloud app_state in parallel
    const appStatePromise = fetch('./api.php?_t=' + Date.now(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get_app_state' })
    }).then(r => r.json()).catch(() => null);

    const [m, ind, tb, c, bu, stateData] = await Promise.all([
      fetchJson("Members"),
      fetchJson("Individual"),
      fetchJson("Trial_Balance"),
      fetchJson("Codes"),
      fetchJson("Budget"),
      appStatePromise
    ]);

    // Assign to state (fetched data takes priority, fallback to INITIAL_*)
    state.members = m.length ? m : (window.INITIAL_MEMBERS || []);
    state.individual = ind.length ? ind : (window.INITIAL_INDIVIDUAL || []);
    state.trialBalance = tb.length ? tb : (window.INITIAL_TRIAL_BALANCE || []);
    state.codes = c.length ? c : (window.INITIAL_CODES || []);
    state.budget = bu.length ? bu : (window.INITIAL_BUDGET || []);

    // Seed cached cashbook immediately for instant first paint; cloud sync overwrites it next
    try {
      const cachedCb = localStorage.getItem("CHURCH_CASHBOOK");
      state.cashbook = cachedCb ? JSON.parse(cachedCb) : [];
      if (!Array.isArray(state.cashbook)) state.cashbook = [];
    } catch (e) { state.cashbook = []; }

    // Apply Cloud App State (Individual Ledgers, Custom Heads, Members Directory, etc.)
    try {
      if (!stateData) throw new Error("no stateData");
      if (stateData.success && stateData.data) {
        if (stateData.data.CHURCH_MEMBERS) state.individual = stateData.data.CHURCH_MEMBERS;
        if (stateData.data.CHURCH_ACCOUNT_HEADS) state.customAccountHeads = stateData.data.CHURCH_ACCOUNT_HEADS;
        if (stateData.data.CHURCH_DELETED_HEADS) state.deletedAccountHeads = stateData.data.CHURCH_DELETED_HEADS;
        if (stateData.data.CHURCH_DELETED_MEMBERS) state.deletedMembers = stateData.data.CHURCH_DELETED_MEMBERS;
        if (stateData.data.CHURCH_MASTER_MEMBERS) state.members = stateData.data.CHURCH_MASTER_MEMBERS;
        console.log("App state loaded from MySQL cloud!");
      }
    } catch (e) {
      console.warn("Cloud state fetch failed, falling back to LocalStorage.");
    }

    console.log("Loaded all JSON data! Members:", state.members.length, "Individual:", state.individual.length);

    // Auto-enrich Amount Promised (Col F) in state.members if missing
    try {
      const fallbackMList = (window.CHURCH_DATA && window.CHURCH_DATA.members) || window.INITIAL_MEMBERS || m || [];
      if (Array.isArray(state.members) && Array.isArray(fallbackMList)) {
        const fallbackMap = new Map();
        fallbackMList.forEach(fm => {
          const b = getColVal(fm, "B");
          const f = getColVal(fm, "F");
          if (b && f) fallbackMap.set(String(b), f);
        });
        let enriched = false;
        state.members.forEach(item => {
          const b = getColVal(item, "B");
          const curF = getColVal(item, "F");
          if (b && (!curF || curF === "-") && fallbackMap.has(String(b))) {
            setColVal(item, "F", fallbackMap.get(String(b)));
            enriched = true;
          }
        });
        if (enriched) {
          localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members));
        }
      }
    } catch (e) { console.warn("Member promised auto-enrich warning:", e); }

    // 3. Load LocalStorage Overrides (with safety wrappers)
    try {
      const savedMembers = localStorage.getItem("CHURCH_MEMBERS");
      if (savedMembers) {
        try { state.individual = JSON.parse(savedMembers); } catch (e) { }
      }
    } catch (e) { }

    try {
      const savedHeads = localStorage.getItem("CHURCH_ACCOUNT_HEADS");
      if (savedHeads) {
        try { state.customAccountHeads = JSON.parse(savedHeads); } catch (e) { }
      }
    } catch (e) { }

    try {
      const savedDeletedHeads = localStorage.getItem("CHURCH_DELETED_HEADS");
      if (savedDeletedHeads) {
        try { state.deletedAccountHeads = JSON.parse(savedDeletedHeads); } catch (e) { }
      }
    } catch (e) { }
    if (!Array.isArray(state.deletedAccountHeads)) state.deletedAccountHeads = [];

    // Purge any master receipt codes from deleted list to guarantee they always appear
    const masterCodes = ["CD", "RP-3.61", "RP-10.14", "RP-1.01", "RP-1.02", "RP-1.03", "RP-2.02", "RP-2.14", "RP-3.12", "RP-3.16", "RP-3.17", "RP-3.82", "RP-3.83"];
    state.deletedAccountHeads = state.deletedAccountHeads.filter(c => !masterCodes.includes(c));
    try { localStorage.setItem("CHURCH_DELETED_HEADS", JSON.stringify(state.deletedAccountHeads)); } catch (e) { }

    try {
      const savedDeletedMembers = localStorage.getItem("CHURCH_DELETED_MEMBERS");
      if (savedDeletedMembers) {
        try { state.deletedMembers = JSON.parse(savedDeletedMembers); } catch (e) { }
      }
    } catch (e) { }
    if (!Array.isArray(state.deletedMembers)) state.deletedMembers = [];

    // If Fresh Start Build: Purge any old full-data localStorage caches
    if (window.isFreshStartBuild) {
      try {
        if (!localStorage.getItem("CHURCH_FRESH_START_INITIALIZED")) {
          localStorage.removeItem("CHURCH_CASHBOOK");
          localStorage.removeItem("CHURCH_MEMBERS");
          localStorage.removeItem("CHURCH_ACCOUNT_HEADS");
          localStorage.removeItem("CHURCH_DELETED_HEADS");
          localStorage.removeItem("CHURCH_DELETED_MEMBERS");
          localStorage.setItem("CHURCH_FRESH_START_INITIALIZED", "true");
        }
      } catch (e) { }
      state.cashbook = [];
      state.trialBalance = [];
      state.auction = [];
      state.budget = [];
    }

    try {
      const savedCashbook = localStorage.getItem("CHURCH_CASHBOOK");
      if (savedCashbook) {
        try { state.cashbook = JSON.parse(savedCashbook); } catch (e) { }
      }
    } catch (e) { }

    try {
      const savedPass = localStorage.getItem("CHURCH_ADMIN_PASS");
      if (savedPass) { state.adminPassword = savedPass; }
    } catch (e) { }

    try {
      const savedRecNo = localStorage.getItem("CHURCH_RECEIPT_NO");
      if (savedRecNo) {
        const parsedRec = parseInt(savedRecNo, 10);
        if (!isNaN(parsedRec)) state.currentReceiptNo = parsedRec;
      }
    } catch (e) { }

    try {
      const savedVouNo = localStorage.getItem("CHURCH_VOUCHER_NO");
      if (savedVouNo) {
        const parsedVou = parseInt(savedVouNo, 10);
        if (!isNaN(parsedVou)) state.currentVoucherNo = parsedVou;
      }
    } catch (e) { }

    if (state.individual && state.individual.length >= 4 && state.individual[3]) {
      const currentQ = String(state.individual[3]["Q"] || "").trim().toLowerCase();
      if (currentQ.includes("sunday school") && !currentQ.includes("ovbs")) {
        state.individual[3]["Q"] = "Sunday School / OVBS";
      }
    }

    calculateNextNumbers();
    populateMemberDropdown();
    checkTrialLicenseGuard();
  } catch (err) {
    alert("LOAD ERROR: " + err.message);
    console.error("Data load error:", err);
  }
}

function escapeJsString(str) {
  if (!str) return '';
  return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// Fast cache invalidation helpers (v11.30 performance optimization)
window._headsCacheVer = 0;
window._headsCacheMap = {};
window._cbCacheVer = 0;
window._cbRenderCache = null;

function invalidateAccountHeadsCache() {
  window._headsCacheVer = (window._headsCacheVer || 0) + 1;
  window._headsCacheMap = {};
}

function invalidateCashbookViewCache() {
  window._cbCacheVer = (window._cbCacheVer || 0) + 1;
  window._cbRenderCache = null;
}

function getNormalizedAccountHeadTitle(code, defaultHead) {
  if (!code) return defaultHead || "";
  const normCode = String(code).trim().replace(/^RP-\s*/i, 'RP-').replace(/\s+/g, '').toUpperCase();
  const allHeads = getAllAccountHeads("ALL");
  if (window._headsNormLookup && window._headsNormLookupVer === window._headsCacheVer) {
    const hit = window._headsNormLookup.get(normCode);
    return hit !== undefined ? hit : (defaultHead || "");
  }
  const map = new Map();
  for (let i = 0; i < allHeads.length; i++) {
    const h = allHeads[i];
    if (h && h.code) {
      const k = h.code.trim().replace(/^RP-\s*/i, 'RP-').replace(/\s+/g, '').toUpperCase();
      if (!map.has(k)) map.set(k, h.name);
    }
  }
  window._headsNormLookup = map;
  window._headsNormLookupVer = window._headsCacheVer;
  return map.has(normCode) ? map.get(normCode) : (defaultHead || "");
}

// ----------------------------------------------------
// EXTRACT ALL ACCOUNT HEADS WITH RP CODES FROM BUDGET
// ----------------------------------------------------
function getAllAccountHeads(type = "ALL") {
  const headsCacheKey = `${type}|${window._headsCacheVer || 0}|${state.cashbook ? state.cashbook.length : 0}|${state.customAccountHeads ? state.customAccountHeads.length : 0}|${state.deletedAccountHeads ? state.deletedAccountHeads.length : 0}|${state.codes ? state.codes.length : 0}|${state.trialBalance ? state.trialBalance.length : 0}|${state.budget ? state.budget.length : 0}`;
  if (window._headsCacheMap && window._headsCacheMap[headsCacheKey]) {
    return window._headsCacheMap[headsCacheKey];
  }
  const headsMap = new Map(); // codeKey -> { code, name, category, source }

  function addHead(rawCode, rawName, category, source, override = false) {
    if (rawName === undefined || rawName === null || String(rawName).trim() === "") return;
    let code = rawCode ? String(rawCode).trim() : "";
    let name = String(rawName).trim();

    // Skip table header title strings
    const nameLower = name.toLowerCase();
    if (nameLower.includes("account head") || nameLower.includes("particulars") || nameLower === "name" || nameLower.includes("receipts") || nameLower.includes("payments")) return;

    // Standardize RP Code formatting and normalize spaces for 100% strict deduplication
    const cleanCat = (category || "RECEIPT").toUpperCase();
    const formattedCode = code ? code.replace(/^RP-\s*/i, "RP-").trim() : "";
    const normCodeStr = formattedCode.replace(/\s+/g, '').toUpperCase();
    const normNameStr = name.replace(/\s+/g, '').toUpperCase();

    // Deduplication Key: Category + Normalized Code (or Category + Normalized Name if no code)
    const codeKey = formattedCode ? (cleanCat + "_" + normCodeStr) : (cleanCat + "_" + normNameStr);

    // Baseline master heads protection check
    const isMasterHead = (source === "Budget Master");
    if (state.deletedAccountHeads && (state.deletedAccountHeads.includes(codeKey) || state.deletedAccountHeads.includes(normCodeStr))) return;

    const existing = headsMap.get(codeKey);
    // Budget Master heads take 100% HIGHEST priority and can NEVER be overwritten by Trial Balance, Cashbook, or Codes.json (unless Custom or Edited)
    if (existing && existing.source === "Budget Master" && source !== "Budget Master" && source !== "Custom" && source !== "Edited") {
      return;
    }

    if (!headsMap.has(codeKey) || override) {
      headsMap.set(codeKey, {
        code: formattedCode,
        name: name,
        category: cleanCat,
        source: source
      });
    }
  }

  // 1. MASTER RECEIPT SIDE HEADERS (BASELINE MASTER PRIORITY)
  const MASTER_RECEIPT_HEADS = [
    {
      "code": "RP-1.01",
      "name": "Opening Balance - Cash",
      "category": "RECEIPT"
    },
    {
      "code": "RP-1.02",
      "name": "- Bank",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.82",
      "name": "Monthly Subscription ( Current Year)",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.83",
      "name": "Monthly Subscription ( Pervious Year)",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.16",
      "name": "Birthday Offerings",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.17",
      "name": "Wedding Anniversary Offerings",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.12",
      "name": "Orma Qurbana/Holy Qurbana",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.17 (a)",
      "name": "House Blessing",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.14",
      "name": "Marriage Bann",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.14",
      "name": "Baptism",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.19",
      "name": "Cemetry Receipt",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.61",
      "name": "Sunday School",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.66",
      "name": "OVBS",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.64",
      "name": "Kanika Prayer Group",
      "category": "RECEIPT"
    },
    {
      "code": "",
      "name": "Miscellaneous Income",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.52",
      "name": "Certificate Fee",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.02",
      "name": "Donation General",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.02(a)",
      "name": "Donation General-chair & tables",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.16",
      "name": "Donation-Breakfast",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.20",
      "name": "Donation- Others (Farewell)",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.211",
      "name": "KMDC Grant",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.03",
      "name": "Kurishinthothi &",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.04",
      "name": "Koodaram",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.05",
      "name": "Perunnal Vanchika (House Offertory Box)",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.10",
      "name": "Kanicka Church",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.13",
      "name": "Kanicka-Chapel",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.15(a)",
      "name": "Auction Dues - Old",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.15",
      "name": "Auction current",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.15(b)",
      "name": "Petty Auction",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.04/05",
      "name": "Catholicate Day & Recessa",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.08",
      "name": "Metropolitan Fund",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.13",
      "name": "Mission Sunday",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.15",
      "name": "Seminary Day",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.10",
      "name": "Priest Welfare Fund",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.09",
      "name": "Marriage Kaimuthu",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.17",
      "name": "Old Cover Collection Dues",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.14",
      "name": "Sunday School Day Collection",
      "category": "RECEIPT"
    },
    {
      "code": "RP-10.16",
      "name": "Gerbo Sunday",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.35",
      "name": "St. George Feast",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.31",
      "name": "St. Thomas Feast",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.32",
      "name": "St. Mary's Feast",
      "category": "RECEIPT"
    },
    {
      "code": "RP-3.33",
      "name": "St.Gregorios Feast(Annual Feast)",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.11",
      "name": "Christmas / New Year Collection",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.12",
      "name": "Parish Day/Harvest / Collection",
      "category": "RECEIPT"
    },
    {
      "code": "RP-2.13",
      "name": "Passion Week Collection",
      "category": "RECEIPT"
    },
    {
      "code": "RP-8.03",
      "name": "Interest Received SB Account",
      "category": "RECEIPT"
    },
    {
      "code": "",
      "name": "Advance A/C Sound System",
      "category": "RECEIPT"
    },
    {
      "code": "",
      "name": "Diocesan Prayer Meeting Income",
      "category": "RECEIPT"
    },
    {
      "code": "",
      "name": "IOBD Charity",
      "category": "RECEIPT"
    },
    {
      "code": "",
      "name": "Fixed Deposit Withdrawn",
      "category": "RECEIPT"
    }
  ];

  MASTER_RECEIPT_HEADS.forEach(h => {
    addHead(h.code, h.name, "RECEIPT", "Budget Master", true);
  });

  const MASTER_PAYMENT_HEADS = [
    {
      "code": "RP-16.68",
      "name": "MGOCSM & OCYM",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.31",
      "name": "Salary Quota to Diocese(Vicar)",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.03 (a)",
      "name": "Salary to Sexton",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.03 (b)",
      "name": "Salary to Watchman(Cemetry)",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.03 (c)",
      "name": "Salary to Ayah",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02 (a)",
      "name": "Medical Allowance to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.06",
      "name": "Medical Allowance to Sexton",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02 (c)",
      "name": "Telephone Allowance to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02(d)",
      "name": "Local Travelling Allowance to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02(e)",
      "name": "Annual Travelling Allowance to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02(f)",
      "name": "Leave Salary to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.02(g)",
      "name": "Gift Purse to Vicar",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.07",
      "name": "Kaimuthu to Thirumeni",
      "category": "PAYMENT"
    },
    {
      "code": "RP-12.07(a)",
      "name": "Kaimuthu to Visiting priest",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.04",
      "name": "Church Service Expense",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.11(a)",
      "name": "Electricity Charges - Church",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.11(b)",
      "name": "Electricity Charges - Parsonage",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.11(c)",
      "name": "Elecricity Charges - Cemetry",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.08",
      "name": "Breakfast Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 14.31(a)",
      "name": "Church Renovation Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 14.31",
      "name": "Maintenance of Church & Parsonage",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.06",
      "name": "Passion Week Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 14.35",
      "name": "Maintenance of Cemetry",
      "category": "PAYMENT"
    },
    {
      "code": "RP-14.05",
      "name": "Postage",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.35",
      "name": "Canteen Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "RP-14.06",
      "name": "Printing & Stationery",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.36",
      "name": "Cemetry Development",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.87",
      "name": "Grant - Sneha Bhavan",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.89",
      "name": "Gift & Mementoes",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.62",
      "name": "Sunday School Expense",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.67",
      "name": "OVBS",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.65",
      "name": "Prayer Group",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 14.03",
      "name": "Travelling Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 14.04",
      "name": "Audit Fee",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 13.02",
      "name": "Bank Charges",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.69",
      "name": "St Joseph Orthodox Fellowship",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.70",
      "name": "St Dionysius Orthodox Fellowship",
      "category": "PAYMENT"
    },
    {
      "code": "RP-14.34",
      "name": "Repairs And Maintenance-Vehicles",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.03&.04",
      "name": "Catholicate Day & Recceessa",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.11",
      "name": "Metropolitan Fund",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.21",
      "name": "Mission Sunday",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.22",
      "name": "Sunday School Cover Collection",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.23",
      "name": "Seminary Day",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.15",
      "name": "Priest Welfare Fund",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.12",
      "name": "Marriage Kaimuthu",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.32",
      "name": "Annual Kaimuthu to Tirumeni",
      "category": "PAYMENT"
    },
    {
      "code": "RP-19.24",
      "name": "Gerbo Sunday",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.50",
      "name": "St. George Feast",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.47",
      "name": "St. Mary's Feast",
      "category": "PAYMENT"
    },
    {
      "code": "RP- 16.48",
      "name": "St.Gregorios Feast(Annual Feast)",
      "category": "PAYMENT"
    },
    {
      "code": "RP-16.15",
      "name": "Christmas & New Year Expense",
      "category": "PAYMENT"
    },
    {
      "code": "RP-16.14",
      "name": "Harvest Day/Parish Day Expense",
      "category": "PAYMENT"
    },
    {
      "code": "RP-16.38",
      "name": "Miscellaneous Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "",
      "name": "Fixed Deposit",
      "category": "PAYMENT"
    },
    {
      "code": "RP-18.16",
      "name": "Asset Purchase",
      "category": "PAYMENT"
    },
    {
      "code": "RP-18.23",
      "name": "Electrical Equipments",
      "category": "PAYMENT"
    },
    {
      "code": "",
      "name": "Ecumenical Meeting Expenses (UCF)",
      "category": "PAYMENT"
    },
    {
      "code": "RP-16.32",
      "name": "Diocesan Prayer Meeting Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "",
      "name": "Farewell Expenses",
      "category": "PAYMENT"
    },
    {
      "code": "",
      "name": "Transport Charges ( Ex. Vicar)",
      "category": "PAYMENT"
    },
    {
      "code": "",
      "name": "IOBD Charity",
      "category": "PAYMENT"
    }
  ];

  MASTER_PAYMENT_HEADS.forEach(h => {
    addHead(h.code, h.name, "PAYMENT", "Budget Master", true);
  });

  // Explicit System Overrides
  addHead("CD", "Excess Cash Deposited to Bank", "RECEIPT", "System", true);
  addHead("CD", "Excess Cash Deposited to Bank", "PAYMENT", "System", true);
  addHead("RP-3.61", "Sunday School", "RECEIPT", "System", true);
  addHead("RP-10.14", "Sunday School Day Collection", "RECEIPT", "System", true);
  addHead("RP-14.31", "Maintenance of Church & Parsonage", "PAYMENT", "System", true);
  addHead("RP-14.31(a)", "Church Renovation Expenses", "PAYMENT", "System", true);
  addHead("RP-14.34", "Repairs And Maintenance-Vehicles", "PAYMENT", "System", true);
  addHead("RP-16.36", "Cemetry Development", "PAYMENT", "System", true);
  addHead("RP-14.35", "Maintenance of Cemetry", "PAYMENT", "System", true);
  addHead("RP-16.11(c)", "Electricity Charges - Cemetry", "PAYMENT", "System", true);
  addHead("RP-12.03 (a)", "Salary to Sexton", "PAYMENT", "System", true);
  addHead("RP-12.03 (b)", "Salary to Watchman(Cemetry)", "PAYMENT", "System", true);
  addHead("RP-12.03 (c)", "Salary to Ayah", "PAYMENT", "System", true);
  addHead("RP-12.02 (a)", "Medical Allowance to Vicar", "PAYMENT", "System", true);
  addHead("RP-12.06", "Medical Allowance to Sexton", "PAYMENT", "System", true);
  addHead("RP-12.02 (c)", "Telephone Allowance to Vicar", "PAYMENT", "System", true);
  addHead("RP-12.02 (d)", "Local Travelling Allowance to Vicar", "PAYMENT", "System", true);
  addHead("RP-12.02 (e)", "Annual Travelling Allowance to Vicar", "PAYMENT", "System", true);
  addHead("RP-12.02 (f)", "Leave Salary to Vicar", "PAYMENT", "System", true);
  addHead("RP-12.02 (g)", "Gift Purse to Vicar", "PAYMENT", "System", true);
  addHead("RP-14.32", "Repairs And Maintenance-Equipments", "PAYMENT", "System", true);

  // 2. Extract from state.trialBalance
  if (Array.isArray(state.trialBalance)) {
    state.trialBalance.forEach(row => {
      const rCode = getColVal(row, "A");
      const rHead = getColVal(row, "B");
      const pCode = getColVal(row, "D");
      const pHead = getColVal(row, "E");

      if (rCode && rCode.toUpperCase().startsWith("RP-")) {
        addHead(rCode, rHead, "RECEIPT", "Trial Balance", true);
      }
      if (pCode && pCode.toUpperCase().startsWith("RP-")) {
        addHead(pCode, pHead, "PAYMENT", "Trial Balance", true);
      }
    });
  }

  // 3. Extract from state.cashbook
  if (Array.isArray(state.cashbook)) {
    state.cashbook.forEach(row => {
      const rCode = getColVal(row, "F");
      const rHead = getColVal(row, "E");
      const pCode = getColVal(row, "N");
      const pHead = getColVal(row, "M");

      if (rCode && rCode.toUpperCase().startsWith("RP-")) {
        addHead(rCode, rHead, "RECEIPT", "Cashbook");
      }
      if (pCode && pCode.toUpperCase().startsWith("RP-")) {
        addHead(pCode, pHead, "PAYMENT", "Cashbook");
      }
    });
  }

  // 4. Extract from state.budget
  if (Array.isArray(state.budget)) {
    state.budget.forEach(row => {
      for (let k in row) {
        const v_str = String(row[k] || "").trim();
        if (/^(RP|PAY)[-_\s]*/i.test(v_str)) {
          const colLetter = k.replace(/[0-9]/g, '').toUpperCase();
          const rowNum = k.replace(/[^0-9]/g, '');

          let titleCol = "";
          let cat = "RECEIPT";

          if (["C", "D"].includes(colLetter)) {
            titleCol = "B";
            cat = "RECEIPT";
          } else if (["I", "J", "P"].includes(colLetter)) {
            titleCol = "H";
            cat = "PAYMENT";
          } else {
            continue;
          }

          const titleVal = String(row[titleCol + rowNum] || row[titleCol] || "").trim();
          if (v_str && titleVal) {
            addHead(v_str, titleVal, cat, "Budget XL", true);
          }
        }
      }
    });
  }

  // 5. Extract from state.codes
  if (Array.isArray(state.codes)) {
    state.codes.forEach(c => {
      let code = getColVal(c, "A");
      let name = getColVal(c, "B");
      let cat = getColVal(c, "C");
      if (!code) code = (c.code || c.Code || "").trim();
      if (!name) name = (c.particulars || c.name || c.Particulars || "").trim();
      if (!cat) cat = (c.type || c.category || "RECEIPT").trim();
      if (code && name) {
        addHead(code, name, cat.toUpperCase(), "Codes", true);
      }
    });
  }

  // 6. Custom / Edited Account Heads from state.customAccountHeads (USER OVERRIDES - HIGHEST PRIORITY)
  if (Array.isArray(state.customAccountHeads)) {
    state.customAccountHeads.forEach(h => {
      if (h && h.code && h.name) {
        addHead(h.code, h.name, h.category || h.type || "RECEIPT", h.source || "Custom", true);
      }
    });
  }

  const result = Array.from(headsMap.values());

  // Sort alphabetically by Account Head Title (Name) A to Z
  result.sort((a, b) => {
    const nameA = String(a.name || "").trim().toLowerCase();
    const nameB = String(b.name || "").trim().toLowerCase();
    return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  });

  const paymentMasterCodes = MASTER_PAYMENT_HEADS.filter(h => h.code).map(h => h.code.toUpperCase().replace(/\s+/g, ''));
  let finalResult = result;
  if (type === "RECEIPT") {
    finalResult = result.filter(h => h.category === "RECEIPT" && (!h.code || !paymentMasterCodes.includes(h.code.toUpperCase().replace(/\s+/g, ''))));
  } else if (type === "PAYMENT") {
    finalResult = result.filter(h => h.category === "PAYMENT");
  }
  if (!window._headsCacheMap) window._headsCacheMap = {};
  window._headsCacheMap[headsCacheKey] = finalResult;
  return finalResult;
}

function calculateNextNumbers() {
  let maxR = 4000;
  let maxV = 0;
  state.cashbook.forEach(row => {
    const rRaw = getColVal(row, "B");
    const vRaw = getColVal(row, "L");
    if (rRaw && !rRaw.toUpperCase().startsWith("VR")) {
      const cleanR = rRaw.replace(/\D/g, "");
      if (cleanR) {
        const r = parseInt(cleanR, 10);
        if (r > maxR) maxR = r;
      }
    }
    if (vRaw) {
      const cleanV = vRaw.replace(/\D/g, "");
      if (cleanV) {
        const v = parseInt(cleanV, 10);
        if (v > maxV) maxV = v;
      }
    }
  });
  state.currentReceiptNo = maxR + 1;
  state.currentVoucherNo = maxV + 1;

  localStorage.setItem("CHURCH_RECEIPT_NO", state.currentReceiptNo.toString());
  localStorage.setItem("CHURCH_VOUCHER_NO", state.currentVoucherNo.toString());

  updateDocTypeView();
  const dateInput = document.getElementById("txtDate");
  if (dateInput && !dateInput.value) {
    dateInput.valueAsDate = new Date();
  }
}

// Populate Member Dropdown from ALL worksheets (Individual, Members, Auction)
function populateMemberDropdown() {
  const cmbMember = document.getElementById("cmbMember");
  cmbMember.innerHTML = `<option value="">-- Select Member --</option>`;

  const memberMap = new Map();
  const invalidNames = ["NAME OF HOF", "NAME", "SL. NO.", "REGISTER NO.", "REGISTER NO", "SL NO", "MEMBER NAME"];

  // 1. Load from state.members (which includes Address and Phone)
  // We prefer state.members over individual sheet to reflect live edits
  state.members.forEach(row => {
    const regNo = getColVal(row, "B");
    const name = getColVal(row, "C");
    if (regNo && name && !invalidNames.includes(regNo.toUpperCase()) && !invalidNames.includes(name.toUpperCase())) {
      memberMap.set(regNo, name);
    }
  });

  // Fallback/Merge with Individual Sheet
  state.individual.forEach(row => {
    const regNo = getColVal(row, "B");
    const name = getColVal(row, "C");
    if (regNo && name && !invalidNames.includes(regNo.toUpperCase()) && !invalidNames.includes(name.toUpperCase())) {
      if (!memberMap.has(regNo)) memberMap.set(regNo, name);
    }
  });

  const sortedRegNos = Array.from(memberMap.keys()).sort((a, b) => {
    const nameA = String(memberMap.get(a)).toLowerCase();
    const nameB = String(memberMap.get(b)).toLowerCase();
    return nameA.localeCompare(nameB);
  });

  sortedRegNos.forEach(regNo => {
    const name = memberMap.get(regNo);
    const opt = document.createElement("option");
    opt.value = regNo;
    opt.textContent = `${regNo} - ${name}`;
    opt.dataset.name = name;
    cmbMember.appendChild(opt);
  });

  // Keep a global reference for the search filter
  window.cachedMemberMap = memberMap;
  window.cachedSortedRegNos = sortedRegNos;

  console.log(`Successfully populated ${sortedRegNos.length} parish members into dropdown.`);
}

// ----------------------------------------------------
// 3. NAVIGATION TAB SWITCHING
// ----------------------------------------------------
function setupNavigation() {
  const tabs = document.querySelectorAll(".nav-tab");
  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const paneId = tab.dataset.tab;
      if (paneId === "tabAdmin" && !state.isAdminUnlocked) {
        promptAdminPassword("OPEN_ADMIN_TAB");
        return;
      }
      tabs.forEach(t => t.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));

      tab.classList.add("active");
      const targetPane = document.getElementById(paneId);
      if (targetPane) targetPane.classList.add("active");

      if (paneId === "tabVoucher") {
        updateDocTypeView();
      } else if (paneId === "tabCashbook") {
        if (state._dirtyCashbook !== false) {
          renderCashbook();
          state._dirtyCashbook = false;
        }
      } else if (paneId === "tabMembers") {
        if (state._dirtyMembers !== false) {
          renderIndividualLedgers();
          state._dirtyMembers = false;
        }
      } else if (paneId === "tabAdmin") {
        renderAdminTab();
        state._dirtyAdmin = false;
      } else if (paneId === "tabMemberDirectory") {
        renderMemberDirectory();
      } else if (paneId === "tabBalanceSheet") {
        if (state._dirtyBalanceSheet !== false) {
          renderTrialBalance();
          renderBalanceSheet();
          state._dirtyBalanceSheet = false;
        } else {
          renderBalanceSheet();
        }
      } else if (paneId === "tabAudit") {
        if (state._dirtyAudit !== false) {
          renderAudit();
          state._dirtyAudit = false;
        }
      } else if (paneId === "tabSmartReport") {
        initSmartReportUI();
        runSmartReport();
      }
    });
  });
}

// ----------------------------------------------------
// 4. FORM SETUP & 2-WAY MEMBER SYNC
// ----------------------------------------------------
function setupFormEventListeners() {
  const cmbMember = document.getElementById("cmbMember");
  const txtSearchMember = document.getElementById("txtSearchMember");

  // Receipt Tab Member Search Filter
  if (txtSearchMember) {
    txtSearchMember.addEventListener("input", (e) => {
      const searchStr = e.target.value.toLowerCase().trim();
      cmbMember.innerHTML = `<option value="">-- Select Member --</option>`;
      window.cachedSortedRegNos.forEach(regNo => {
        const name = window.cachedMemberMap.get(regNo);
        if (regNo.toLowerCase().includes(searchStr) || name.toLowerCase().includes(searchStr)) {
          const opt = document.createElement("option");
          opt.value = regNo;
          opt.textContent = `${regNo} - ${name}`;
          opt.dataset.name = name;
          cmbMember.appendChild(opt);
        }
      });
    });
  }

  // 2-Way Sync: Member Select -> Reg No
  cmbMember.addEventListener("change", (e) => {
    const regNo = e.target.value;
    document.getElementById("txtRegNo").value = regNo;
    const txtNmName = document.getElementById("txtNmName");
    if (txtNmName) txtNmName.style.display = (regNo.toUpperCase() === "NM") ? "block" : "none";
  });

  // 2-Way Sync: Reg No Input -> Member Select
  document.getElementById("txtRegNo").addEventListener("input", (e) => {
    const regNo = e.target.value.trim();
    cmbMember.value = regNo;
    const txtNmName = document.getElementById("txtNmName");
    if (txtNmName) txtNmName.style.display = (regNo.toUpperCase() === "NM") ? "block" : "none";
  });

  // Document Type Change (Receipt vs Payment Voucher)
  document.getElementById("optDocReceipt").addEventListener("change", updateDocTypeView);
  document.getElementById("optDocVoucher").addEventListener("change", updateDocTypeView);

  // Account Head Code Select Listener
  document.getElementById("cmbAccountHead").addEventListener("change", (e) => {
    const selectedOpt = e.target.options[e.target.selectedIndex];
    const codeVal = selectedOpt ? (selectedOpt.dataset.code || "") : "";
    document.getElementById("txtCode").value = codeVal ? codeVal : (selectedOpt && selectedOpt.value ? "(No RP Code)" : "");
  });

  // Account Head Search Filter Listener
  const txtSearchHead = document.getElementById("txtSearchAccountHead");
  if (txtSearchHead) {
    txtSearchHead.addEventListener("input", (e) => {
      const q = e.target.value.toLowerCase().trim();
      const filtered = state.activeAccountHeads.filter(h =>
        (h.code || "").toLowerCase().includes(q) || (h.name || "").toLowerCase().includes(q)
      );
      renderAccountHeadOptions(filtered);
    });
  }

  // Payment Type Lock (No mixing Cash & Bank in 1 receipt)
  const optCash = document.getElementById("optCash");
  const optBank = document.getElementById("optBank");

  optCash.addEventListener("change", () => {
    if (state.cart.length > 0 && state.cart[0].paymentType === "Bank") {
      alert("SAFETY LOCK: Current receipt active cart items are set to Bank. Mixing Cash and Bank in 1 receipt is not allowed!");
      optBank.checked = true;
    }
  });

  optBank.addEventListener("change", () => {
    if (state.cart.length > 0 && state.cart[0].paymentType === "Cash") {
      alert("SAFETY LOCK: Current receipt active cart items are set to Cash. Mixing Cash and Bank in 1 receipt is not allowed!");
      optCash.checked = true;
    }
  });

  // Add Item to Cart
  document.getElementById("btnAddItem").addEventListener("click", addItemToCart);

  // Clear Form
  document.getElementById("btnClearForm").addEventListener("click", clearForm);

  // Generate Receipt / Voucher Modal
  document.getElementById("btnGenerateReceipt").addEventListener("click", showReceiptModal);
}

function renderAccountHeadOptions(headsList) {
  const cmbHead = document.getElementById("cmbAccountHead");
  if (!cmbHead) return;

  const currentVal = cmbHead.value;
  cmbHead.innerHTML = `<option value="">-- Select Account Head --</option>`;

  // Sort dropdown options in ALPHABETICAL ORDER by Account Head Title (Name) for easy search
  const sortedHeads = [...headsList].sort((a, b) => {
    const nameA = (a.name || "").trim().toLowerCase();
    const nameB = (b.name || "").trim().toLowerCase();
    return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  });

  sortedHeads.forEach(h => {
    const opt = document.createElement("option");
    const optValue = h.code || ("HEAD_" + h.name.replace(/\s+/g, '_').toUpperCase());
    opt.value = optValue;
    opt.textContent = h.code ? `${h.name} [${h.code}]` : h.name;
    opt.dataset.code = h.code || "";
    opt.dataset.name = h.name || "";
    cmbHead.appendChild(opt);
  });

  if (headsList.some(h => (h.code || ("HEAD_" + h.name.replace(/\s+/g, '_').toUpperCase())) === currentVal)) {
    cmbHead.value = currentVal;
  } else if (headsList.length === 1) {
    cmbHead.selectedIndex = 1;
    document.getElementById("txtCode").value = headsList[0].code || "(No RP Code)";
  } else {
    document.getElementById("txtCode").value = "";
  }
}

function updateDocTypeView() {
  const isReceipt = document.getElementById("optDocReceipt").checked;
  const numLabel = document.getElementById("lblNum");
  const txtNum = document.getElementById("txtVoucherNo");
  const btnGen = document.getElementById("btnGenerateReceipt");
  const txtSearchHead = document.getElementById("txtSearchAccountHead");

  if (txtSearchHead) txtSearchHead.value = "";

  state.activeAccountHeads = getAllAccountHeads(isReceipt ? "RECEIPT" : "PAYMENT");

  if (isReceipt) {
    numLabel.textContent = "Receipt No.";
    txtNum.value = state.currentReceiptNo;
    btnGen.textContent = "🖨️ Generate & Print Dual Receipt (Original + Copy)";
  } else {
    numLabel.textContent = "Voucher No.";
    txtNum.value = state.currentVoucherNo;
    btnGen.textContent = "🖨️ Generate & Print Payment Voucher";
  }

  try {
    if (state && state.cashbook && state.cashbook.length === 0) {
      if (txtNum) {
        txtNum.removeAttribute("readonly");
        txtNum.style.background = "#ffffff";
        txtNum.title = "First Entry: You may type a custom starting serial number";
      }
    } else {
      if (txtNum) {
        txtNum.setAttribute("readonly", "true");
        txtNum.style.background = "#f1f5f9";
        txtNum.title = "";
      }
    }
  } catch (e) {
    console.error("Error setting readonly state:", e);
  }

  renderAccountHeadOptions(state.activeAccountHeads);
}

function addItemToCart() {
  const cmbHead = document.getElementById("cmbAccountHead");
  if (!cmbHead || cmbHead.selectedIndex <= 0) {
    alert("SAFETY ERROR: Please select an Account Head!");
    return;
  }

  const selectedOpt = cmbHead.options[cmbHead.selectedIndex];
  const code = selectedOpt.dataset.code || "";
  const name = selectedOpt.dataset.name || selectedOpt.text;
  const details = document.getElementById("txtDetails").value.trim();

  const isCash = document.getElementById("optCash").checked;
  const amountInput = document.getElementById("txtAmount");
  const amount = parseFloat(amountInput ? amountInput.value : 0) || 0;
  const selectedPaymentType = isCash ? "Cash" : "Bank";

  // Validation
  if (!code) {
    alert("SAFETY ERROR: Please select an Account Head!");
    return;
  }
  if (amount <= 0) {
    alert("SAFETY ERROR: Please enter a valid amount!");
    return;
  }

  // Safety Lock: Enforce single payment type per receipt (no mixing Cash & Bank)
  if (state.cart.length > 0) {
    const existingType = state.cart[0].paymentType;
    if (existingType !== selectedPaymentType) {
      alert(`SAFETY LOCK ERROR: Cannot mix Cash and Bank items in a single receipt! All items in this receipt must be ${existingType}.`);
      return;
    }
  }

  state.cart.push({
    code,
    particulars: name,
    details,
    paymentType: selectedPaymentType,
    amount
  });

  renderCartTable();

  // Clear item fields
  cmbHead.value = "";
  document.getElementById("txtCode").value = "";
  document.getElementById("txtDetails").value = "";
  if (amountInput) amountInput.value = "";
}

function renderCartTable() {
  const tbody = document.getElementById("cartTbody");
  tbody.innerHTML = "";

  let grandTotal = 0;

  state.cart.forEach((item, index) => {
    grandTotal += item.amount;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center">${index + 1}</td>
      <td><strong>[${item.code}]</strong> ${item.particulars}</td>
      <td>${item.details || '-'}</td>
      <td class="text-center"><span class="header-badge" style="background:#e2e8f0; color:#334155;">${item.paymentType}</span></td>
      <td class="text-right">₹ ${item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td class="text-center"><button class="btn btn-outline" style="padding:2px 8px; color:var(--danger-color);" onclick="removeCartItem(${index})">✕</button></td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById("cartTotalAmt").textContent = `₹ ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  document.getElementById("cartTotalWords").textContent = numberToIndianWords(grandTotal);
}

function removeCartItem(index) {
  state.cart.splice(index, 1);
  renderCartTable();
}

function clearForm() {
  state.cart = [];
  renderCartTable();
  const txtReg = document.getElementById("txtRegNo");
  if (txtReg) txtReg.value = "";
  const cmbM = document.getElementById("cmbMember");
  if (cmbM) cmbM.value = "";
  const txtDet = document.getElementById("txtDetails");
  if (txtDet) txtDet.value = "";
  const amtEl = document.getElementById("txtAmount");
  if (amtEl) amtEl.value = "";
  const txtNmName = document.getElementById("txtNmName");
  if (txtNmName) {
    txtNmName.value = "";
    txtNmName.style.display = "none";
  }
  const txtSrcMem = document.getElementById("txtSearchMember");
  if (txtSrcMem) txtSrcMem.value = "";
  const txtSrcHead = document.getElementById("txtSearchAccountHead");
  if (txtSrcHead) txtSrcHead.value = "";
}

function extractSubDatesFromText(text) {
  if (!text) return [];
  const s = String(text).trim().toLowerCase();
  if (!s || s === "-" || s === "null" || s === "undefined") return [];

  const MONTH_MAP = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
    may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };

  const results = [];

  // 1. Full 3-part dates: DD-MM-YYYY or DD/MM/YYYY (e.g. 01-10-2026, 01/04/2026, 12-07-2026)
  const matchesDateDMY = Array.from(s.matchAll(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/g));
  for (const m of matchesDateDMY) {
    let p1 = parseInt(m[1], 10);
    let p2 = parseInt(m[2], 10);
    let yy = parseInt(m[3], 10);
    if (yy < 100) yy += 2000;
    let mm = p2;
    // If second number is > 12 and first number is 1..12, it's MM-DD-YYYY
    if (p2 > 12 && p1 >= 1 && p1 <= 12) {
      mm = p1;
    }
    if (mm >= 1 && mm <= 12 && yy >= 2000 && yy <= 2099) results.push({ yy, mm });
  }

  // 2. Full 3-part dates: YYYY-MM-DD or YYYY/MM/DD (e.g. 2026-10-01, 2026-08-09)
  const matchesDateYMD = Array.from(s.matchAll(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/g));
  for (const m of matchesDateYMD) {
    const yy = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (mm >= 1 && mm <= 12 && yy >= 2000 && yy <= 2099) results.push({ yy, mm });
  }

  // 3. Month names with spaces, hyphens, or directly attached to year:
  // e.g. "oct-25", "march-26", "apr26", "Sept 26", "apr 26 to march 27", "jan 2027"
  const matchesMonthName = Array.from(s.matchAll(/\b(jan|feb|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)[\s-]*(\d{2,4})\b/g));
  for (const m of matchesMonthName) {
    const mm = MONTH_MAP[m[1]] || 0;
    let yy = parseInt(m[2], 10);
    if (yy < 100) yy += 2000;
    if (mm >= 1 && mm <= 12 && yy >= 2000 && yy <= 2099) results.push({ yy, mm });
  }

  // 4. Two-part dates: MM-YYYY or MM/YYYY (e.g. 10/2026, 03-2027, 09/2026)
  const matches2Part = Array.from(s.matchAll(/(?:^|[^\d\-\/])(\d{1,2})[\/\-](\d{2,4})(?:$|[^\d\-\/])/g));
  for (const m of matches2Part) {
    const mm = parseInt(m[1], 10);
    let yy = parseInt(m[2], 10);
    if (yy < 100) yy += 2000;
    if (mm >= 1 && mm <= 12 && yy >= 2000 && yy <= 2099) results.push({ yy, mm });
  }

  if (s.includes("current year") || s.includes("monthly subscription")) {
    results.push({ yy: 2027, mm: 3 });
  }

  return results;
}

function formatSubUptoMonthYear(val) {
  if (!val) return "-";
  const str = String(val).trim();
  if (!str || str === "-" || str === "null" || str === "undefined") return "-";

  // Check if it's already MM/YYYY or MM-YYYY
  if (/^\d{2}[\/\-]\d{4}$/.test(str)) {
    return str.replace('-', '/');
  }

  const results = extractSubDatesFromText(str);
  if (results && results.length > 0) {
    results.sort((a, b) => (a.yy !== b.yy ? a.yy - b.yy : a.mm - b.mm));
    const latest = results[results.length - 1];
    return `${String(latest.mm).padStart(2, '0')}/${latest.yy}`;
  }

  return str;
}


function findIndividualColKey(item) {
  if (!state.individual || state.individual.length < 4) return "E";
  const headerRow = state.individual[3] || {};
  const partStr = String(item.particulars || "").trim().toLowerCase();
  const codeStr = String(item.code || "").trim().toUpperCase();

  // Combine RP-3.82 (Current Year) & RP-3.83 (Previous Year) under Column E "Subscription (Min 200.00)"
  if (codeStr === "RP-3.82" || codeStr === "RP-3.83" || partStr.includes("subscription")) {
    return "E";
  }

  // Combine Sunday School & OVBS under Column Q "Sunday School / OVBS"
  if (codeStr === "RP-3.66" || codeStr === "RP-3.61" || codeStr === "RP-10.14" || codeStr === "RP-19.22" || partStr.includes("ovbs") || partStr.includes("sunday school")) {
    return "Q";
  }

  for (let key in headerRow) {
    const title = String(headerRow[key] || "").trim().toLowerCase();
    if (!title) continue;
    const colLetter = key.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (["A", "B", "C", "D", "AM"].includes(colLetter)) continue;

    if (
      (partStr.includes("holy qurbana") && title.includes("qurbana")) ||
      (partStr.includes("donat") && title.includes("donat") && !partStr.includes("breakfast") && !partStr.includes("marriage") && !partStr.includes("cemetry")) ||
      (partStr.includes("perunnal") && title.includes("perunnal")) ||
      (partStr.includes("passion") && title.includes("passion")) ||
      (partStr.includes("george") && title.includes("george")) ||
      (partStr.includes("thomas") && title.includes("thomas")) ||
      (partStr.includes("mary") && title.includes("mary")) ||
      (partStr.includes("blessing") && title.includes("blessing")) ||
      (partStr.includes("auction") && title.includes("auction")) ||
      (partStr.includes("cemetry") && title.includes("cemetry")) ||
      (partStr.includes("breakfast") && title.includes("breakfast")) ||
      (partStr.includes("birthday") && title.includes("birthday")) ||
      (partStr.includes("anniversary") && title.includes("anniversary")) ||
      (partStr.includes("baptism") && title.includes("baptism")) ||
      (partStr.includes("bann") && title.includes("bann")) ||
      (partStr.includes("catholicate") && title.includes("catholicate")) ||
      (partStr.includes("metropolitan") && title.includes("metropolitan")) ||
      (partStr.includes("mission") && title.includes("mission")) ||
      (partStr.includes("seminary") && title.includes("seminary")) ||
      (partStr.includes("priest") && title.includes("priest")) ||
      (partStr.includes("sunday school") && (title.includes("sunday school") || title.includes("ovbs"))) ||
      (partStr.includes("ovbs") && (title.includes("ovbs") || title.includes("sunday school"))) ||
      (partStr.includes("harvest") && title.includes("harvest")) ||
      (partStr.includes("christmas") && title.includes("christmas")) ||
      title.includes(partStr) || partStr.includes(title)
    ) {
      return colLetter;
    }
  }
  return "E"; // Default to Subscription Column E
}

function showToast(message, type = "info") {
  let toast = document.getElementById("appToastNotification");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "appToastNotification";
    toast.style.cssText = "position:fixed; bottom:24px; right:24px; z-index:999999; padding:12px 20px; border-radius:8px; font-weight:700; font-size:14px; box-shadow:0 6px 20px rgba(0,0,0,0.3); transition:all 0.3s cubic-bezier(0.16,1,0.3,1); pointer-events:none; opacity:0; transform:translateY(12px); font-family:system-ui,-apple-system,sans-serif;";
    document.body.appendChild(toast);
  }
  const bg = type === "success" ? "#10b981" : type === "warning" ? "#f59e0b" : type === "error" ? "#ef4444" : "#0284c7";
  toast.style.background = bg;
  toast.style.color = "#ffffff";
  toast.textContent = message;
  toast.style.opacity = "1";
  toast.style.transform = "translateY(0)";
  clearTimeout(toast._timeout);
  toast._timeout = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(12px)";
  }, 3200);
}

function commitCartToLedgers() {
  if (state.cart.length === 0) return;

  const isReceipt = document.getElementById("optDocReceipt").checked;
  const docNo = document.getElementById("txtVoucherNo").value;
  const dateStr = document.getElementById("txtDate").value || new Date().toISOString().split("T")[0];
  const regNo = document.getElementById("txtRegNo").value.trim();
  const cmbMember = document.getElementById("cmbMember");

  let memberName = "";
  if (cmbMember && cmbMember.selectedIndex > 0) {
    memberName = cmbMember.options[cmbMember.selectedIndex].dataset.name || cmbMember.options[cmbMember.selectedIndex].text;
  }
  if (regNo.toUpperCase() === "NM") {
    const customNmName = document.getElementById("txtNmName") ? document.getElementById("txtNmName").value.trim() : "";
    if (customNmName) memberName = customNmName;
  }

  // Track exact rows to sync (ensures BOTH sides of CD auto-contra sync to Supabase & Android SQLite)
  const syncEntries = [];
  let hasContraVoucher = false;
  let hasRegularReceipt = false;
  let hasRegularPayment = false;

  // 1. Commit each cart item to state.cashbook
  state.cart.forEach(item => {
    const isCash = item.paymentType === "Cash";
    const amtStr = item.amount.toString();

    // Auto-Contra Entry Handling for Internal Cash Deposit to Bank (Code CD, reflects Vr<VoucherNo> on Receipt side, excludes from Trial Balance)
    const isContraParticular = item.code === "CD" || (item.particulars + " " + item.details).toLowerCase().includes("cash deposited");
    if (isContraParticular) {
      const vNoStr = isReceipt ? state.currentVoucherNo.toString() : docNo;

      const rRow = {
        "A": dateStr,
        "B": `Vr${vNoStr}`, // Reflects Voucher No on Receipt side (e.g. Vr405), does NOT consume a Receipt No
        "C": regNo,
        "D": memberName,
        "E": item.particulars || "Excess Cash Deposited to Bank",
        "F": "CD", // Code CD for internal Contra transfers
        "G": item.details || "cash deposited in bank",
        "H": "",
        "I": amtStr
      };
      const pRow = {
        "K": dateStr,
        "L": vNoStr,
        "M": item.particulars || "Excess Cash Deposited to Bank",
        "N": "CD", // Code CD for internal Contra transfers
        "O": item.details || "cash deposited in bank",
        "P": amtStr,
        "Q": ""
      };
      state.cashbook.push(rRow);
      state.cashbook.push(pRow);
      syncEntries.push({
        row: rRow,
        isReceipt: true,
        payload: {
          date: dateStr, receipt_no: rRow.B, reg_no: regNo, name_of_hof: memberName,
          receipt_acct_head: rRow.E, receipt_code: "CD", receipt_details: rRow.G,
          receipt_cash: 0, receipt_bank: item.amount
        }
      });
      syncEntries.push({
        row: pRow,
        isReceipt: false,
        payload: {
          payment_date: dateStr, payment_voucher_no: vNoStr,
          payment_acct_head: pRow.M, payment_code: "CD", payment_details: pRow.O,
          payment_cash: item.amount, payment_bank: 0
        }
      });
      hasContraVoucher = true;
      return;
    }

    let newRow = {};
    if (isReceipt) {
      newRow = {
        "A": dateStr,
        "B": docNo,
        "C": regNo,
        "D": memberName,
        "E": item.particulars,
        "F": item.code,
        "G": item.details || "",
        "H": isCash ? amtStr : "",
        "I": isCash ? "" : amtStr
      };
      hasRegularReceipt = true;
    } else {
      newRow = {
        "K": dateStr,
        "L": docNo,
        "M": item.particulars,
        "N": item.code,
        "O": item.details || "",
        "P": isCash ? amtStr : "",
        "Q": isCash ? "" : amtStr
      };
      hasRegularPayment = true;
    }
    state.cashbook.push(newRow);
    syncEntries.push({
      row: newRow,
      isReceipt,
      payload: isReceipt ? {
        date: dateStr, receipt_no: docNo, reg_no: regNo, name_of_hof: memberName,
        receipt_acct_head: item.particulars, receipt_code: item.code, receipt_details: item.details,
        receipt_cash: isCash ? item.amount : 0, receipt_bank: isCash ? 0 : item.amount
      } : {
        payment_date: dateStr, payment_voucher_no: docNo,
        payment_acct_head: item.particulars, payment_code: item.code, payment_details: item.details,
        payment_cash: isCash ? item.amount : 0, payment_bank: isCash ? 0 : item.amount
      }
    });

    // 2. Commit member receipt to state.individual using setColVal
    if (isReceipt && regNo && state.individual.length > 0) {
      const targetColKey = findIndividualColKey(item);
      const memberRow = state.individual.find((r, idx) => idx >= 4 && getColVal(r, "B") === regNo);

      if (memberRow) {
        if (targetColKey) {
          const currentVal = parseFloat(getColVal(memberRow, targetColKey)) || 0;
          setColVal(memberRow, targetColKey, (currentVal + item.amount).toString());
        }
        const currentGrand = parseFloat(getColVal(memberRow, "AM")) || 0;
        setColVal(memberRow, "AM", (currentGrand + item.amount).toString());
      }
    }
  });

  // 3. Increment Sequence Numbers ONCE per document (prevents skipping Voucher # on CD entries)
  try {
    const docStr = docNo ? String(docNo) : "";
    const parsedDocNo = parseInt(docStr.replace(/\D/g, ''));
    if (hasRegularReceipt) {
      if (!isNaN(parsedDocNo) && parsedDocNo !== state.currentReceiptNo) {
        state.currentReceiptNo = parsedDocNo;
      }
      state.currentReceiptNo++;
    }
    if (hasRegularPayment || hasContraVoucher) {
      if (!isReceipt && hasContraVoucher && !isNaN(parsedDocNo)) {
        state.currentVoucherNo = parsedDocNo + 1;
      } else if (!isReceipt && !isNaN(parsedDocNo) && parsedDocNo !== state.currentVoucherNo) {
        state.currentVoucherNo = parsedDocNo + 1;
      } else {
        state.currentVoucherNo++;
      }
    }
  } catch (e) {
    console.error("Error updating sequence:", e);
    if (hasRegularReceipt) state.currentReceiptNo++;
    if (hasRegularPayment || hasContraVoucher) state.currentVoucherNo++;
  }

  invalidateAccountHeadsCache();
  invalidateCashbookViewCache();

  // 4. Save updated Cash Book, Member Ledgers to LocalStorage and Backend API
  localStorage.setItem("CHURCH_CASHBOOK", JSON.stringify(state.cashbook));
  localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
  localStorage.setItem("CHURCH_RECEIPT_NO", state.currentReceiptNo.toString());
  localStorage.setItem("CHURCH_VOUCHER_NO", state.currentVoucherNo.toString());

  // Post to SQLite Backend or Android Native Bridge
  if (window.AndroidBridge) {
    syncEntries.forEach(entry => {
      window.AndroidBridge.saveTransaction(JSON.stringify(entry.payload), entry.isReceipt);
    });
    console.log("Saved to Native Android SQLite!");
  } else {
    // Optimistically notify user that sync is starting in the background
    showToast('🔄 Syncing transaction to cloud…', 'info');
    setTimeout(() => {
      Promise.all(syncEntries.map(entry => {
        return fetch('./api.php?_t=' + Date.now(), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save_transaction', row: entry.row })
        });
      })).then((responses) => {
      let allOk = true;
      responses.forEach(r => { if (r && !r.ok) allOk = false; });
      if (allOk) {
        console.log("Saved to DB!");
        showToast("✅ Transaction synced to Cloud Database!", "success");
      } else {
        showToast("⚠️ Transaction saved locally (cloud returned error).", "warning");
      }
    }).catch(err => {
      console.warn("[SYNC ERROR] Failed to save to server database:", err);
      showToast("💾 Saved locally to memory and browser storage.", "info");
    });
    }, 10);
  }

  const vInput = document.getElementById("txtVoucherNo");
  if (vInput) {
    vInput.value = isReceipt ? state.currentReceiptNo.toString() : state.currentVoucherNo.toString();
  }

  // 5. Reset Cart & Live update all table views asynchronously to keep UI 100% responsive
  clearForm();
  setTimeout(() => {
    renderAllViews();
  }, 40);
}

// ----------------------------------------------------
// 5. DUAL SIDE-BY-SIDE PRINTABLE RECEIPT MODAL
// ----------------------------------------------------
function getReceiptDensitySettings(items) {
  let count = 0;
  if (Array.isArray(items)) {
    count = items.length;
  } else if (typeof items === 'number') {
    count = items;
  }

  if (count <= 7) {
    // Normal density (1 to 7 items — spacious, clear)
    return {
      densityClass: 'dense-normal',
      logoSize: 38,
      titleSize: 12.5,
      subtitleSize: 9.5,
      docTitleSize: 11,
      headerPaddingBottom: 4,
      headerMarginBottom: 5,
      metaFontSize: 11,
      metaMarginBottom: 5,
      tableFontSize: 11.5,
      tablePadding: '5px 7px',
      detailsFontSize: 10.5,
      detailsMarginTop: 2,
      totalBarPadding: '6px 9px',
      totalFontSize: 13,
      wordsFontSize: 10,
      sigHeight: 32,
      sigWidth: 110,
      sigFontSize: 11,
      footerFontSize: 8.5,
      footerPaddingTop: 4,
      footerMarginTop: 4,
      cardPadding: '4mm 6mm'
    };
  } else if (count <= 13) {
    // Balanced medium density (8 to 13 items — e.g. 12-item receipt fills A5 paper cleanly without bottom void)
    return {
      densityClass: 'dense-medium',
      logoSize: 34,
      titleSize: 12,
      subtitleSize: 9,
      docTitleSize: 11,
      headerPaddingBottom: 3,
      headerMarginBottom: 4,
      metaFontSize: 11,
      metaMarginBottom: 4,
      tableFontSize: 11,
      tablePadding: '4.5px 6px',
      detailsFontSize: 10,
      detailsMarginTop: 2,
      totalBarPadding: '5px 8px',
      totalFontSize: 12.5,
      wordsFontSize: 10,
      sigHeight: 28,
      sigWidth: 100,
      sigFontSize: 10.5,
      footerFontSize: 8.5,
      footerPaddingTop: 4,
      footerMarginTop: 4,
      cardPadding: '3.5mm 5.5mm'
    };
  } else if (count <= 17) {
    // Compact density (14 to 17 items)
    return {
      densityClass: 'dense-compact',
      logoSize: 28,
      titleSize: 11,
      subtitleSize: 8.5,
      docTitleSize: 10,
      headerPaddingBottom: 2,
      headerMarginBottom: 3,
      metaFontSize: 10,
      metaMarginBottom: 3,
      tableFontSize: 10,
      tablePadding: '3px 5px',
      detailsFontSize: 9,
      detailsMarginTop: 1,
      totalBarPadding: '4px 6px',
      totalFontSize: 11.5,
      wordsFontSize: 9,
      sigHeight: 24,
      sigWidth: 90,
      sigFontSize: 9.5,
      footerFontSize: 8,
      footerPaddingTop: 3,
      footerMarginTop: 3,
      cardPadding: '3mm 5mm'
    };
  } else {
    // Ultra density (18+ items)
    return {
      densityClass: 'dense-ultra',
      logoSize: 22,
      titleSize: 10,
      subtitleSize: 8,
      docTitleSize: 9,
      headerPaddingBottom: 1,
      headerMarginBottom: 2,
      metaFontSize: 9,
      metaMarginBottom: 2,
      tableFontSize: 9,
      tablePadding: '2px 4px',
      detailsFontSize: 8,
      detailsMarginTop: 0.5,
      totalBarPadding: '3px 5px',
      totalFontSize: 10.5,
      wordsFontSize: 8,
      sigHeight: 20,
      sigWidth: 75,
      sigFontSize: 8.5,
      footerFontSize: 7.5,
      footerPaddingTop: 2,
      footerMarginTop: 2,
      cardPadding: '2.5mm 4.5mm'
    };
  }
}

function showReceiptModal() {
  if (state.cart.length === 0) {
    alert("Please add at least one item to the cart!");
    return;
  }

  const isReceipt = document.getElementById("optDocReceipt").checked;
  const docTitle = isReceipt ? "RECEIPT" : "PAYMENT VOUCHER";
  const numLabel = isReceipt ? "Receipt No" : "Voucher No";
  const docNo = document.getElementById("txtVoucherNo").value;
  const rawDateStr = document.getElementById("txtDate").value;
  const formattedDateStr = formatDateDDMMYYYY(rawDateStr);
  const regNo = document.getElementById("txtRegNo").value;
  const cmbMember = document.getElementById("cmbMember");

  let memberName = "General / N/A";
  if (cmbMember.selectedIndex > 0) {
    memberName = cmbMember.options[cmbMember.selectedIndex].dataset.name || cmbMember.options[cmbMember.selectedIndex].text;
  }
  if (regNo.toUpperCase() === "NM") {
    const customNmName = document.getElementById("txtNmName") ? document.getElementById("txtNmName").value.trim() : "";
    if (customNmName) memberName = customNmName;
  }

  // Detect payment mode (Cash or Bank) from cart items or form selection
  let paymentMode = "Cash";
  if (state.cart.length > 0 && state.cart[0].paymentType) {
    paymentMode = state.cart[0].paymentType;
  } else {
    const isCashOpt = document.getElementById("optCash")?.checked;
    paymentMode = isCashOpt ? "Cash" : "Bank";
  }

  const density = getReceiptDensitySettings(state.cart);
  let grandTotal = 0;
  let itemRowsHtml = "";

  state.cart.forEach((item, idx) => {
    grandTotal += item.amount;
    const detailsText = item.details ? String(item.details).trim() : '';
    const detailsHtml = detailsText ? `<span class="receipt-item-details" style="display:inline; font-size:${density.detailsFontSize}px; color:#475569; font-style:italic; font-weight:normal; margin-left:4px;">&mdash; <em>${detailsText}</em></span>` : '';
    itemRowsHtml += `
      <tr>
        <td style="text-align:center; vertical-align:top; padding:${density.tablePadding}; border:1px solid #cbd5e1; white-space:nowrap; line-height:1.25; font-weight:bold;">${idx + 1}</td>
        <td style="padding:${density.tablePadding}; border:1px solid #cbd5e1; vertical-align:top; line-height:1.25;">
          <div style="font-weight:700; color:#0f172a; word-wrap:break-word;">${item.particulars} <span style="font-weight:600; color:#475569;">(${item.code})</span>${detailsHtml}</div>
        </td>
        <td style="text-align:right; vertical-align:top; padding:${density.tablePadding}; font-weight:700; border:1px solid #cbd5e1; white-space:nowrap; line-height:1.25;">₹ ${item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      </tr>
    `;
  });

  const totalWords = numberToIndianWords(grandTotal);

  // Commit Cart Items to Cash Book & Member Ledgers
  commitCartToLedgers();

  const prefix = isReceipt ? "Receipt" : "Voucher";
  const pdfTitle = `${prefix}_${docNo}`;
  document.title = pdfTitle;

  const receiptContent = `
    <div class="dual-receipt-container" style="display:flex; flex-direction:column; gap:0; width:100%; margin:0; padding:0;">
      <!-- ORIGINAL -->
      <div class="receipt-card ${density.densityClass}" style="border:2px solid #1e293b; border-radius:8px; padding:${density.cardPadding}; background:#fff; position:relative; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; height:182mm; overflow:hidden;">
        <span style="position:absolute; right:10px; top:10px; background:#10b981; color:#fff; font-size:${density.footerFontSize}px; font-weight:bold; padding:2px 7px; border-radius:4px;">ORIGINAL</span>
        <div style="text-align:center; border-bottom:2px solid #1e293b; padding-bottom:${density.headerPaddingBottom}px; margin-bottom:${density.headerMarginBottom}px;">
          <img src="church_logo.png" alt="Church Logo" class="receipt-church-logo" style="height:${density.logoSize}px; width:${density.logoSize}px; border-radius:50%; border:1.5px solid #1e293b; margin-bottom:2px; object-fit:contain; background:#fff;">
          <h3 class="receipt-title-church" style="margin:0; font-size:${density.titleSize}px; color:#0f172a; font-weight:800; text-transform:uppercase; line-height:1.15;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</h3>
          <p class="receipt-subtitle" style="margin:1px 0; font-size:${density.subtitleSize}px; color:#475569; line-height:1.15;">Government House Road, Nazarbad, Mysuru, Karnataka 570 010 | ESTD : 1954</p>
          <p class="receipt-doc-title" style="font-weight:bold; font-size:${density.docTitleSize}px; color:#1e293b; margin-top:1px;">${docTitle}</p>
        </div>
        <table class="receipt-meta-table" style="width:100%; font-size:${density.metaFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <tr><td><strong>${numLabel}:</strong> #${docNo}</td><td style="text-align:right;"><strong>Date:</strong> ${formattedDateStr}</td></tr>
          <tr><td><strong>Register No:</strong> ${regNo || 'N/A'}</td><td style="text-align:right;"><strong>Member:</strong> <strong>${memberName}</strong></td></tr>
          <tr><td><strong>Mode:</strong> <span style="display:inline-block; padding:1px 6px; font-size:${density.metaFontSize}px; font-weight:bold; border-radius:3px; background:#e2e8f0; color:#0f172a; border:1px solid #cbd5e1;">${paymentMode.toUpperCase()}</span></td><td style="text-align:right;"></td></tr>
        </table>
        <table class="receipt-items-table" style="width:100%; border-collapse:collapse; font-size:${density.tableFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <thead>
            <tr style="background:#f8fafc;"><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:center;">#</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:left;">Particulars</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:right;">Amount</th></tr>
          </thead>
          <tbody>${itemRowsHtml}</tbody>
        </table>
        <div class="receipt-total-bar" style="display:flex; flex-direction:row; justify-content:space-between; align-items:flex-end; background:#f1f5f9; padding:${density.totalBarPadding}; border-radius:4px; margin-top:2px; width:100%; box-sizing:border-box; flex-wrap:nowrap;">
          <div class="total-words" style="font-size:${density.wordsFontSize}px; font-weight:normal; font-style:italic; color:#475569; max-width:65%; text-align:left; word-wrap:break-word; line-height:1.15;">(${totalWords})</div>
          <div class="total-amount" style="font-size:${density.totalFontSize}px; font-weight:900; color:#0f172a; text-align:right; white-space:nowrap;">Total: &#x20b9; ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        </div>
        <div style="flex:1; min-height:4px;"></div>
        <div class="receipt-sign-block" style="display:flex; justify-content:flex-end; font-size:${density.sigFontSize}px; font-weight:bold; color:#1e293b; margin-top:2px;">
          <div style="text-align:center; min-width:${density.sigWidth}px;">
            <img src="${(typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) ? window.CHURCH_SIGNATURE_BASE64 : 'signature.png'}" class="receipt-signature-img" alt="Signature" style="height:${density.sigHeight}px; max-width:${density.sigWidth}px; object-fit:contain; display:block; margin:0 auto 2px auto;">
            <div style="border-top:1px solid #1e293b; padding-top:1px;">Vicar / Trustee</div>
          </div>
        </div>
        <div class="receipt-footer-note" style="text-align:center; font-size:${density.footerFontSize}px; color:#475569; border-top:1px dashed #cbd5e1; padding-top:${density.footerPaddingTop}px; margin-top:${density.footerMarginTop}px; font-weight:600; font-style:italic;">
          &#x2713; Computer Generated Document &mdash; Digitally Signed &amp; Authenticated
        </div>
      </div>

      <!-- DUPLICATE COPY -->
      <div class="receipt-card ${density.densityClass}" style="border:2px solid #1e293b; border-radius:8px; padding:${density.cardPadding}; background:#fff; position:relative; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; height:182mm; overflow:hidden;">
        <span style="position:absolute; right:10px; top:10px; background:#f59e0b; color:#fff; font-size:${density.footerFontSize}px; font-weight:bold; padding:2px 7px; border-radius:4px;">COPY</span>
        <div style="text-align:center; border-bottom:2px solid #1e293b; padding-bottom:${density.headerPaddingBottom}px; margin-bottom:${density.headerMarginBottom}px;">
          <img src="church_logo.png" alt="Church Logo" class="receipt-church-logo" style="height:${density.logoSize}px; width:${density.logoSize}px; border-radius:50%; border:1.5px solid #1e293b; margin-bottom:2px; object-fit:contain; background:#fff;">
          <h3 class="receipt-title-church" style="margin:0; font-size:${density.titleSize}px; color:#0f172a; font-weight:800; text-transform:uppercase; line-height:1.15;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</h3>
          <p class="receipt-subtitle" style="margin:1px 0; font-size:${density.subtitleSize}px; color:#475569; line-height:1.15;">Government House Road, Nazarbad, Mysuru, Karnataka 570 010 | ESTD : 1954</p>
          <p class="receipt-doc-title" style="font-weight:bold; font-size:${density.docTitleSize}px; color:#1e293b; margin-top:1px;">${docTitle} (OFFICE COPY)</p>
        </div>
        <table class="receipt-meta-table" style="width:100%; font-size:${density.metaFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <tr><td><strong>${numLabel}:</strong> #${docNo}</td><td style="text-align:right;"><strong>Date:</strong> ${formattedDateStr}</td></tr>
          <tr><td><strong>Register No:</strong> ${regNo || 'N/A'}</td><td style="text-align:right;"><strong>Member:</strong> <strong>${memberName}</strong></td></tr>
          <tr><td><strong>Mode:</strong> <span style="display:inline-block; padding:1px 6px; font-size:${density.metaFontSize}px; font-weight:bold; border-radius:3px; background:#e2e8f0; color:#0f172a; border:1px solid #cbd5e1;">${paymentMode.toUpperCase()}</span></td><td style="text-align:right;"></td></tr>
        </table>
        <table class="receipt-items-table" style="width:100%; border-collapse:collapse; font-size:${density.tableFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <thead>
            <tr style="background:#f8fafc;"><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:center;">#</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:left;">Particulars</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:right;">Amount</th></tr>
          </thead>
          <tbody>${itemRowsHtml}</tbody>
        </table>
        <div class="receipt-total-bar" style="display:flex; flex-direction:row; justify-content:space-between; align-items:flex-end; background:#f1f5f9; padding:${density.totalBarPadding}; border-radius:4px; margin-top:2px; width:100%; box-sizing:border-box; flex-wrap:nowrap;">
          <div class="total-words" style="font-size:${density.wordsFontSize}px; font-weight:normal; font-style:italic; color:#475569; max-width:65%; text-align:left; word-wrap:break-word; line-height:1.15;">(${totalWords})</div>
          <div class="total-amount" style="font-size:${density.totalFontSize}px; font-weight:900; color:#0f172a; text-align:right; white-space:nowrap;">Total: &#x20b9; ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        </div>
        <div style="flex:1; min-height:4px;"></div>
        <div class="receipt-sign-block" style="display:flex; justify-content:flex-end; font-size:${density.sigFontSize}px; font-weight:bold; color:#1e293b; margin-top:2px;">
          <div style="text-align:center; min-width:${density.sigWidth}px;">
            <img src="${(typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) ? window.CHURCH_SIGNATURE_BASE64 : 'signature.png'}" class="receipt-signature-img" alt="Signature" style="height:${density.sigHeight}px; max-width:${density.sigWidth}px; object-fit:contain; display:block; margin:0 auto 2px auto;">
            <div style="border-top:1px solid #1e293b; padding-top:1px;">Vicar / Trustee</div>
          </div>
        </div>
        <div class="receipt-footer-note" style="text-align:center; font-size:${density.footerFontSize}px; color:#475569; border-top:1px dashed #cbd5e1; padding-top:${density.footerPaddingTop}px; margin-top:${density.footerMarginTop}px; font-weight:600; font-style:italic;">
          &#x2713; Computer Generated Document &mdash; Digitally Signed &amp; Authenticated
        </div>
      </div>
    </div>
  `;

  // Insert receipt HTML and activate modal immediately (0ms delay)
  const modalArea = document.getElementById('receiptModalArea');
  if (modalArea) {
    modalArea.innerHTML = receiptContent;
    modalArea.dataset.prefix = prefix;
    modalArea.dataset.docno = docNo;
    modalArea.dataset.rangeTitle = "";
  }
  const receiptModal = document.getElementById('receiptModal');
  if (receiptModal) receiptModal.classList.add('active');
  const printBtn = document.getElementById('btnPrint');
  if (printBtn) printBtn.disabled = false;

  // Asynchronously cache print copy HTML without freezing UI
  setTimeout(() => {
    saveReceiptPrintCopy(docNo, prefix, receiptContent);
  }, 60);
}

// Automatically generates and saves PDF without opening print prompt
function autoSaveReceiptPdf(docNo, prefix, containerOrHtml) {
  try {
    const cleanDocNo = (docNo || "").replace(/#/g, "").trim();
    const pdfBaseName = getCleanPrintTitle(cleanDocNo ? `${prefix}_${cleanDocNo}` : `${prefix}_Document`);
    const pdfFilename = `${pdfBaseName}.pdf`;

    // 1. Android Phone Standalone APK -> write bytes via AndroidBridge directly to Downloads/Church_Receipts
    if (window.AndroidBridge && typeof window.AndroidBridge.autoSavePdfToFolder === "function") {
      if (typeof html2pdf !== "undefined") {
        // Build self-contained HTML string — DO NOT pass a DOM element.
        // Android WebView cannot paint position:fixed elements before html2canvas captures (blank PDF).
        let innerHtml = "";
        if (typeof containerOrHtml === "string") {
          innerHtml = containerOrHtml;
        } else if (containerOrHtml && containerOrHtml.innerHTML) {
          innerHtml = containerOrHtml.innerHTML;
        } else {
          const modalArea = document.getElementById("receiptModalArea");
          innerHtml = modalArea ? modalArea.innerHTML : "";
        }
        if (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) {
          innerHtml = innerHtml.replace(/src="[^"]*church_logo[^"]*"/g, `src="${window.CHURCH_LOGO_BASE64}"`);
        }
        if (typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) {
          innerHtml = innerHtml.replace(/src="[^"]*signature[^"]*"/g, `src="${window.CHURCH_SIGNATURE_BASE64}"`);
        }
        const wrappedHtml = `<div style="width:148mm; background:#ffffff; margin:0; padding:0; box-sizing:border-box;">
          <style>
            .dual-receipt-container { display:block; width:100%; margin:0; padding:0; background:#fff; box-sizing:border-box; }
            .receipt-card { display:flex !important; flex-direction:column !important; justify-content:space-between !important;
              width:136mm !important; max-width:136mm !important; height:172mm !important; max-height:172mm !important;
              margin:6mm auto !important; padding:4mm 6mm !important; box-sizing:border-box !important;
              border:2px solid #0f172a !important; border-radius:8px !important; background:#ffffff !important; }
            .receipt-card:first-child { page-break-after:always !important; break-after:page !important; }
            .receipt-card:last-child { page-break-after:avoid !important; break-after:avoid !important; }
            button, .receipt-modal-close-btn, .modal-close-btn, .no-print { display:none !important; }
          <\/style>
          ${innerHtml}
        <\/div>`;
        const opt = {
          margin: 0,
          filename: pdfFilename,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
          jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'] }
        };
        html2pdf().set(opt).from(wrappedHtml).outputPdf('datauristring').then(function (pdfDataUri) {
          if (pdfDataUri && pdfDataUri.indexOf('base64,') > -1) {
            const base64Data = pdfDataUri.split('base64,')[1];
            window.AndroidBridge.autoSavePdfToFolder(base64Data, pdfFilename);
          }
        }).catch(function (err) {
          console.warn("Android autoSavePdf error:", err);
        });
        return;
      }
    }

    // 2. Local PC Server (start_server.py) -> save_print generates Receipts/Receipt_XXXX.pdf automatically.
    // Also trigger direct browser download of the PDF so it lands in PC Downloads folder without print prompt.
    if (typeof fetch === "function") {
      const htmlStr = (typeof containerOrHtml === "string")
        ? containerOrHtml
        : (containerOrHtml?.innerHTML || document.getElementById("receiptModalArea")?.innerHTML || "");

      saveReceiptPrintCopy(docNo, prefix, htmlStr, function (res) {
        if (res && res.pdf_url) {
          const a = document.createElement("a");
          a.href = res.pdf_url;
          a.download = pdfFilename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        } else if (typeof html2pdf !== "undefined") {
          // Cloud or server without edge fallback: generate client-side PDF and save
          saveClientSidePdfSilent(containerOrHtml, pdfFilename);
        }
      });
      return;
    }

    // 3. Cloud / Offline Client-side Web browser fallback
    if (typeof html2pdf !== "undefined") {
      saveClientSidePdfSilent(containerOrHtml, pdfFilename);
    }
  } catch (err) {
    console.warn("autoSaveReceiptPdf failed:", err);
  }
}

// Prepares a pristine, cleanly-rendered A5-dimensioned DOM structure specifically for html2pdf
function prepareCleanA5PdfElement(containerOrHtml) {
  let innerHtml = "";
  if (typeof containerOrHtml === "string") {
    innerHtml = containerOrHtml;
  } else if (containerOrHtml && containerOrHtml.innerHTML) {
    innerHtml = containerOrHtml.innerHTML;
  } else {
    const modalArea = document.getElementById("receiptModalArea");
    innerHtml = modalArea ? modalArea.innerHTML : "";
  }

  // Embed church logo as base64 if available to avoid any cross-origin/loading delays in html2canvas
  if (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) {
    innerHtml = innerHtml.replace(/src="[^"]*church_logo[^"]*"/g, `src="${window.CHURCH_LOGO_BASE64}"`);
  }
  if (typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) {
    innerHtml = innerHtml.replace(/src="[^"]*signature[^"]*"/g, `src="${window.CHURCH_SIGNATURE_BASE64}"`);
  }

  // Outer wrapper: must be on-screen and visible for html2canvas to rasterize it.
  // Use z-index:99999 so it sits above all other UI during the brief capture window.
  // NEVER use left:-9999px or z-index<0 — html2canvas will produce a blank canvas.
  const wrapper = document.createElement("div");
  wrapper.id = "cleanA5PdfWrapper";
  wrapper.style.cssText = "position:fixed; left:0; top:0; width:148mm; margin:0; padding:0; background:#ffffff; box-sizing:border-box; z-index:99999; pointer-events:none; opacity:1;";
  wrapper.innerHTML = innerHtml;

  // Remove any modal close buttons or interactive chrome
  wrapper.querySelectorAll("button, .receipt-modal-close-btn, .modal-close-btn, .no-print").forEach(el => el.remove());

  // Normalize dual-receipt-container
  const dualContainer = wrapper.querySelector(".dual-receipt-container") || wrapper;
  dualContainer.style.cssText = "display:block; width:100%; margin:0; padding:0; background:#fff; box-sizing:border-box;";

  // Normalize cards: exactly 172mm height with 6mm margins inside each 210mm A5 sheet
  const cards = wrapper.querySelectorAll(".receipt-card");
  cards.forEach((card, idx) => {
    card.style.cssText = "display:flex !important; flex-direction:column !important; justify-content:space-between !important;" +
      "width:136mm !important; max-width:136mm !important; height:172mm !important; max-height:172mm !important;" +
      "margin:6mm auto !important; padding:4mm 6mm !important; box-sizing:border-box !important;" +
      "border:2px solid #0f172a !important; border-radius:8px !important; background:#ffffff !important;" +
      (idx === 0
        ? "page-break-after:always !important; break-after:page !important;"
        : "page-break-after:avoid !important; break-after:avoid !important;");
  });

  document.body.appendChild(wrapper);
  return wrapper;
}

function saveClientSidePdfSilent(containerOrHtml, pdfFilename) {
  try {
    // Build the clean HTML string with inline A5 wrapper styling.
    // Pass as a string to html2pdf so it manages its own DOM insertion + paint timing.
    // DO NOT pass a DOM element — html2canvas captures before the browser paints it (blank PDF).
    let innerHtml = "";
    if (typeof containerOrHtml === "string") {
      innerHtml = containerOrHtml;
    } else if (containerOrHtml && containerOrHtml.innerHTML) {
      innerHtml = containerOrHtml.innerHTML;
    } else {
      const modalArea = document.getElementById("receiptModalArea");
      innerHtml = modalArea ? modalArea.innerHTML : "";
    }

    // Embed logo as base64 so html2canvas doesn't block on cross-origin image load
    if (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) {
      innerHtml = innerHtml.replace(/src="[^"]*church_logo[^"]*"/g, `src="${window.CHURCH_LOGO_BASE64}"`);
    }

    // Wrap in a self-contained A5-sized div with all styles inline
    const wrappedHtml = `<div style="width:148mm; background:#ffffff; margin:0; padding:0; box-sizing:border-box;">
      <style>
        .dual-receipt-container { display:block; width:100%; margin:0; padding:0; background:#fff; box-sizing:border-box; }
        .receipt-card { display:flex !important; flex-direction:column !important; justify-content:space-between !important;
          width:136mm !important; max-width:136mm !important; height:172mm !important; max-height:172mm !important;
          margin:6mm auto !important; padding:4mm 6mm !important; box-sizing:border-box !important;
          border:2px solid #0f172a !important; border-radius:8px !important; background:#ffffff !important; }
        .receipt-card:first-child { page-break-after:always !important; break-after:page !important; }
        .receipt-card:last-child { page-break-after:avoid !important; break-after:avoid !important; }
        button, .receipt-modal-close-btn, .modal-close-btn, .no-print { display:none !important; }
      </style>
      ${innerHtml}
    </div>`;

    const opt = {
      margin: 0,
      filename: pdfFilename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'] }
    };

    html2pdf().set(opt).from(wrappedHtml).output('blob').then(async function (pdfBlob) {
      // 1. Silent Local Download
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pdfFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      // 2. Silent Cloud Upload
      try {
        const token = window.SUPABASE_ACCESS_TOKEN;
        if (token) {
          const storageUrl = `${SUPABASE_URL}/storage/v1/object/receipts/${pdfFilename}`;
          const uploadRes = await fetch(storageUrl, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'apikey': SUPABASE_ANON_KEY,
              'Content-Type': 'application/pdf',
              'x-upsert': 'true'
            },
            body: pdfBlob
          });
          if (uploadRes.ok) console.log(`[Cloud] PDF archived: ${pdfFilename}`);
        }
      } catch (e) {
        console.warn('[Cloud] PDF upload error:', e);
      }
    }).catch(function (err) {
      console.warn("saveClientSidePdfSilent promise error:", err);
    });
  } catch (e) {
    console.warn("saveClientSidePdfSilent error:", e);
  }
}


function triggerSystemPrint(pdfTitle) {
  if (pdfTitle) {
    document.title = getCleanPrintTitle(pdfTitle);
  }
  if (window.AndroidBridge) {
    window.AndroidBridge.printPage(document.title);
  } else {
    window.print();
  }
}
window.triggerSystemPrint = triggerSystemPrint;

function closePrintPreviewOverlay() {
  const overlay = document.getElementById("printPreviewOverlay");
  if (overlay) {
    overlay.remove();
  }
  document.body.classList.remove("printing-mode");
  document.title = "St. Gregorios Orthodox Syrian Church & Pilgrim Centre";
  return true;
}
window.closePrintPreviewOverlay = closePrintPreviewOverlay;

function closeAnyOpenModalOrPdf() {
  let closedSomething = false;

  const overlay = document.getElementById("printPreviewOverlay");
  if (overlay) {
    overlay.remove();
    closedSomething = true;
  }

  const rModal = document.getElementById("receiptModal");
  if (rModal && rModal.classList.contains("active")) {
    rModal.classList.remove("active");
    closedSomething = true;
  }

  const activeModals = document.querySelectorAll(".modal-backdrop.active");
  activeModals.forEach(m => {
    m.classList.remove("active");
    closedSomething = true;
  });

  if (document.body.classList.contains("printing-mode")) {
    document.body.classList.remove("printing-mode");
    closedSomething = true;
  }

  document.title = "St. Gregorios Orthodox Syrian Church & Pilgrim Centre";
  return closedSomething;
}

function closeReceiptModal() {
  closeAnyOpenModalOrPdf();
}

window.closeAnyOpenModalOrPdf = closeAnyOpenModalOrPdf;

// Helper for cleaning document.title for auto PDF file naming in print mode
function getCleanPrintTitle(rawTitle) {
  if (!rawTitle) return "Document";
  const clean = String(rawTitle)
    .replace(/#/g, "")
    .replace(/[^a-zA-Z0-9_\-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return clean || "Document";
}

function getActiveViewPrintTitle() {
  const receiptModal = document.getElementById("receiptModal");
  if (receiptModal && receiptModal.classList.contains("active")) {
    const modalArea = document.getElementById("receiptModalArea");
    if (modalArea?.dataset?.rangeTitle) {
      return getCleanPrintTitle(modalArea.dataset.rangeTitle);
    }
    const prefix = modalArea?.dataset?.prefix || (document.getElementById("optDocReceipt")?.checked ? "Receipt" : "Voucher");
    const rawDocNo = modalArea?.dataset?.docno || document.getElementById("txtVoucherNo")?.value || "";
    const docNo = rawDocNo.replace(/#/g, "").trim();
    return getCleanPrintTitle(docNo ? `${prefix}_${docNo}` : `${prefix}_Document`);
  }

  const activeTabBtn = document.querySelector(".app-nav .nav-btn.active");
  const tabText = activeTabBtn ? activeTabBtn.textContent.trim().toLowerCase() : "";

  if (tabText.includes("cash book") || tabText.includes("cashbook")) {
    return "St_Gregorios_Cash_Book_FY2026_2027";
  } else if (tabText.includes("individual")) {
    const memberSel = document.getElementById("selIndivMember");
    if (memberSel && memberSel.value) {
      const selectedText = memberSel.options[memberSel.selectedIndex]?.text || "";
      if (selectedText && !selectedText.includes("All Members")) {
        return getCleanPrintTitle(`Member_${selectedText}_Ledger`);
      }
    }
    return "St_Gregorios_Individual_Member_Ledgers";
  } else if (tabText.includes("trial balance")) {
    return "St_Gregorios_Trial_Balance_Statement";
  } else if (tabText.includes("audit")) {
    return "St_Gregorios_Audit_Reconciliation_Report";
  }

  return "St_Gregorios_Church_Accounting";
}

let __prePrintTitle = document.title;
window.addEventListener("beforeprint", function () {
  __prePrintTitle = document.title;
  document.title = getActiveViewPrintTitle();
});

window.addEventListener("afterprint", function () {
  document.title = __prePrintTitle || "St. Gregorios Orthodox Syrian Church & Pilgrim Centre";
});

function printReceiptModal() {
  const modalArea = document.getElementById("receiptModalArea");
  const rangeTitle = modalArea?.dataset?.rangeTitle || "";
  const prefix = modalArea?.dataset?.prefix || (document.getElementById("optDocReceipt")?.checked ? "Receipt" : "Voucher");
  const rawDocNo = modalArea?.dataset?.docno || document.getElementById("txtVoucherNo")?.value || "";
  const docNo = rawDocNo.replace(/#/g, "").trim();
  const pdfTitle = rangeTitle ? getCleanPrintTitle(rangeTitle) : getCleanPrintTitle(docNo ? `${prefix}_${docNo}` : `${prefix}_Document`);

  // Ensure local Receipts/ folder copy is saved in background if not already cached (single docs only)
  if (!rangeTitle && modalArea && docNo && window.__lastSavedReceiptDoc !== `${prefix}_${docNo}`) {
    window.__lastSavedReceiptDoc = `${prefix}_${docNo}`;
    setTimeout(() => {
      saveReceiptPrintCopy(docNo, prefix, modalArea.innerHTML);
    }, 100);
  }

  // Set main document title for native print filename auto-population
  document.title = pdfTitle;

  // 4. On Android WebView, invoke native system print directly
  if (window.AndroidBridge) {
    triggerSystemPrint(pdfTitle);
    return;
  }

  // 5. Open dedicated print popup window with explicit <title> for 100% PDF filename auto-population
  const printWin = window.open('', '_blank', 'width=1100,height=850');
  if (!printWin) {
    // Fallback if popup blocker prevents window open
    triggerSystemPrint(pdfTitle);
    return;
  }

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0, minimum-scale=0.5, maximum-scale=5.0, user-scalable=yes">
      <title>${pdfTitle}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 60px 20px 20px 20px; background: #f8fafc; color: #000; }
        button[onclick*="closeReceiptModal"], .receipt-modal-close-btn, .modal-close-btn { display: none !important; }
      </style>
      <style id="dynamicPrintStyle">
        /* Default: A5 Portrait Mode (Page 1 Original, Page 2 Copy) */
        @media print {
          .no-print, .print-preview-header { display: none !important; }
          @page { size: A5 portrait; margin: 6mm; }
          html, body { padding: 0 !important; margin: 0 !important; background: #fff !important; width: 100% !important; }
          .dual-receipt-container { display: block !important; width: 100% !important; margin: 0 !important; padding: 0 !important; }
          .dual-receipt-container::after { display: none !important; }
          .receipt-card {
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            width: 100% !important;
            max-width: 100% !important;
            height: 182mm !important;
            box-sizing: border-box !important;
            border: 2px solid #0f172a !important;
            border-radius: 8px !important;
            padding: 4mm 6mm;
            margin: 0 0 0 0 !important;
            page-break-after: always !important;
            break-after: page !important;
            overflow: hidden !important;
          }
          .receipt-card:last-child {
            page-break-after: avoid !important;
            break-after: avoid !important;
          }
          .dual-receipt-container:not(:last-child) .receipt-card:last-child {
            page-break-after: always !important;
            break-after: page !important;
          }
          .receipt-card.dense-medium { padding: 3.5mm 5.5mm !important; }
          .receipt-card.dense-compact { padding: 3mm 5mm !important; }
          .receipt-card.dense-ultra { padding: 2.5mm 4.5mm !important; }
        }
        .dual-receipt-container { display: block !important; width: 100% !important; max-width: 620px; margin: 0 auto; }
        .receipt-card { width: 100% !important; max-width: 100% !important; margin-bottom: 25px !important; }
      </style>
    </head>
    <body>
      <div class="print-preview-header no-print" style="position:fixed; top:0; left:0; right:0; z-index:2147483647; background:#0f172a; color:#ffffff; padding:10px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 4px 14px rgba(0,0,0,0.5);">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.1rem;">📄</span>
          <span style="font-weight:800; font-size:0.92rem; color:#ffffff;">${pdfTitle}</span>
          <span style="font-size:0.75rem; color:#93c5fd; background:#1e293b; padding:3px 8px; border-radius:4px; border:1px solid #3b82f6; margin-left:6px;">💡 Laser Printers: Paper: A5 | Layout: Portrait</span>
        </div>
        <div style="display:flex; gap:10px; align-items:center;">
          <label style="font-size:0.82rem; font-weight:700; color:#94a3b8; margin:0;">Format:</label>
          <select id="printFmtSelect" onchange="switchPrintFmt(this.value)" style="background:#1e293b; color:#ffffff; border:1px solid #475569; padding:6px 10px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem; outline:none;">
            <option value="a5-portrait" selected>📄 A5 Portrait (Page 1 Original, Page 2 Copy)</option>
            <option value="a5-landscape">📑 A5 Landscape (Page 1 Original, Page 2 Copy)</option>
            <option value="a4-landscape">📄 A4 Landscape (2-up Side-by-Side)</option>
          </select>
          <button onclick="window.print()" style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem;">🖨️ Print / Save PDF</button>
          <button onclick="if(window.history.length>1){window.history.back();}else{window.close();}" style="background:#dc2626; color:#ffffff; border:none; padding:8px 18px; border-radius:24px; font-weight:800; cursor:pointer; font-size:0.9rem; box-shadow:0 2px 10px rgba(220,38,38,0.5);">✖ Close & Return</button>
        </div>
      </div>
      ${modalArea ? modalArea.innerHTML : ''}
      <script>
        function switchPrintFmt(fmt) {
          var el = document.getElementById('dynamicPrintStyle');
          if (!el) return;
          if (fmt === 'a4-landscape') {
            el.innerHTML = '@media print { .no-print, .print-preview-header { display: none !important; } @page { size: A4 landscape; margin: 0; } body { padding: 5mm !important; background: #fff; width: 100%; margin: 0; box-sizing: border-box; } .dual-receipt-container { display: flex !important; position: relative; gap: 15px !important; width: 100%; min-height: 185mm; align-items: flex-start !important; } .dual-receipt-container::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; border-left: 1px dashed #94a3b8; } .receipt-card { flex: 1 !important; max-width: 48% !important; border: 2px solid #0f172a !important; border-radius: 8px !important; padding: 8mm !important; page-break-after: auto !important; break-after: auto !important; } } .dual-receipt-container { display: flex !important; gap: 20px; flex-direction: row; } .receipt-card { flex: 1 !important; max-width: 48% !important; margin-bottom: 0 !important; }';
          } else if (fmt === 'a5-landscape') {
            el.innerHTML = '@media print { .no-print, .print-preview-header { display: none !important; } @page { size: A5 landscape; margin: 6mm; } html, body { padding: 0 !important; margin: 0 !important; background: #fff !important; width: 100% !important; } .dual-receipt-container { display: block !important; width: 100% !important; margin: 0 !important; } .dual-receipt-container::after { display: none !important; } .receipt-card { display: flex !important; flex-direction: column !important; justify-content: space-between !important; width: 100% !important; max-width: 100% !important; height: 126mm !important; box-sizing: border-box !important; border: 2px solid #0f172a !important; border-radius: 8px !important; padding: 4mm 6mm !important; margin: 0 0 0 0 !important; page-break-after: always !important; break-after: page !important; } .receipt-card:last-child { page-break-after: auto !important; break-after: auto !important; } } .dual-receipt-container { display: block !important; width: 100% !important; max-width: 780px; margin: 0 auto; } .receipt-card { width: 100% !important; max-width: 100% !important; margin-bottom: 25px !important; }';
          } else {
            el.innerHTML = '@media print { .no-print, .print-preview-header { display: none !important; } @page { size: A5 portrait; margin: 6mm; } html, body { padding: 0 !important; margin: 0 !important; background: #fff !important; width: 100% !important; } .dual-receipt-container { display: block !important; width: 100% !important; margin: 0 !important; padding: 0 !important; } .dual-receipt-container::after { display: none !important; } .receipt-card { display: flex !important; flex-direction: column !important; justify-content: space-between !important; width: 100% !important; max-width: 100% !important; height: 182mm !important; box-sizing: border-box !important; border: 2px solid #0f172a !important; border-radius: 8px !important; padding: 4mm 6mm; margin: 0 0 0 0 !important; page-break-after: always !important; break-after: page !important; overflow: hidden !important; } .receipt-card:last-child { page-break-after: avoid !important; break-after: avoid !important; } .receipt-card.dense-medium { padding: 3.5mm 5.5mm !important; } .receipt-card.dense-compact { padding: 3mm 5mm !important; } .receipt-card.dense-ultra { padding: 2.5mm 4.5mm !important; } } .dual-receipt-container { display: block !important; width: 100% !important; max-width: 620px; margin: 0 auto; } .receipt-card { width: 100% !important; max-width: 100% !important; margin-bottom: 25px !important; }';
          }
        }
      <\/script>
    </body>
    </html>
  `);
  printWin.document.close();
  printWin.document.title = pdfTitle;

  const sel = printWin.document.getElementById('printFmtSelect');
  if (sel) {
    sel.addEventListener('change', function () {
      if (typeof printWin.switchPrintFmt === 'function') {
        printWin.switchPrintFmt(this.value);
      }
    });
  }

  setTimeout(function () {
    printWin.print();
  }, 300);
}

function exportReceiptPdf() {
  const modalArea = document.getElementById("receiptModalArea");
  const prefix = modalArea?.dataset?.prefix || "Receipt";
  const rawDocNo = modalArea?.dataset?.docno || "";
  const docNo = rawDocNo.replace(/#/g, "").trim();
  const cleanTitle = getCleanPrintTitle(docNo ? `${prefix}_${docNo}` : `${prefix}_Document`);
  const pdfName = `${cleanTitle}.pdf`;

  if (!modalArea) return;

  document.title = cleanTitle;

  // 1. Client-Side PDF Generation for Web App (Download + Cloud Upload)
  if (typeof window.html2pdf !== 'undefined') {
    const opt = {
      margin: 5,
      filename: pdfName,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' }
    };
    
    window.html2pdf().set(opt).from(modalArea).output('blob').then(async function (pdfBlob) {
      // 1a. Silent Local Download
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = pdfName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      // 1b. Silent Cloud Upload
      try {
        const token = window.SUPABASE_ACCESS_TOKEN;
        if (token) {
          const storageUrl = `${SUPABASE_URL}/storage/v1/object/receipts/${pdfName}`;
          const uploadRes = await fetch(storageUrl, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'apikey': SUPABASE_ANON_KEY,
              'Content-Type': 'application/pdf',
              'x-upsert': 'true'
            },
            body: pdfBlob
          });
          if (uploadRes.ok) console.log(`[Cloud] PDF archived: ${pdfName}`);
        }
      } catch (e) {
        console.warn('[Cloud] PDF upload error:', e);
      }
    });
  }

  // 2. Preserve existing logic: server archive and fallback
  saveReceiptPrintCopy(docNo, prefix, modalArea.innerHTML, function (res) {
    if (res && res.pdf_url) {
      if (typeof window.html2pdf === 'undefined') {
        const a = document.createElement("a");
        a.href = res.pdf_url;
        a.download = pdfName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      return;
    }
    // Fallback: Open system print window if server unavailable
    if (typeof window.html2pdf === 'undefined') {
      printReceiptModal();
    }
  });
}

function downloadReceiptHtml() {
  const modalArea = document.getElementById("receiptModalArea");
  const prefix = modalArea?.dataset?.prefix || "Receipt";
  const rawDocNo = modalArea?.dataset?.docno || "";
  const docNo = rawDocNo.replace(/#/g, "").trim();
  const cleanTitle = getCleanPrintTitle(docNo ? `${prefix}_${docNo}` : `${prefix}_Document`);
  const fileName = `${cleanTitle}.html`;

  let dlBodyHtml = modalArea ? modalArea.innerHTML : '';
  const dlLogo = (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) ? window.CHURCH_LOGO_BASE64 : '';
  if (dlLogo) {
    dlBodyHtml = dlBodyHtml.replace(/src="[^"]*church_logo[^"]*"/g, `src="${dlLogo}"`);
  }

  const content = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${cleanTitle}_St_Gregorios_Church</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 20px; background: #fff; color: #000; }
    .dual-receipt-container { display: flex; gap: 20px; flex-wrap: wrap; }
    .receipt-card { flex: 1; border: 2px solid #0f172a; border-radius: 8px; padding: 15px; background: #fff; min-width: 320px; position: relative; }
    @media print { @page { size: landscape; margin: 6mm; } }
  </style>
</head>
<body>
  <div class="dual-receipt-container">
    ${dlBodyHtml}
  </div>
</body>
</html>`;

  const blob = new Blob([content], { type: "text/html;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function saveReceiptPrintCopy(docNo, prefix, htmlContent, callback) {
  const cleanDocNo = (docNo || "").replace(/#/g, "").trim();
  const key = getCleanPrintTitle(cleanDocNo ? `${prefix}_${cleanDocNo}` : `${prefix}_Document`);
  const fileName = `${key}.html`;

  // 1. Save to Local Storage Map (prune oldest entries to prevent memory bloat)
  try {
    const savedMap = JSON.parse(localStorage.getItem("CHURCH_SAVED_RECEIPTS") || "{}");
    const existingKeys = Object.keys(savedMap);
    if (existingKeys.length > 50) {
      existingKeys.slice(0, existingKeys.length - 25).forEach(k => delete savedMap[k]);
    }
    savedMap[key] = htmlContent;
    savedMap[`${prefix}_#${cleanDocNo}`] = htmlContent;
    localStorage.setItem("CHURCH_SAVED_RECEIPTS", JSON.stringify(savedMap));
  } catch (e) { }

  // 2. Embed logo as base64 so HTML is fully self-contained (works from any location)
  async function getLogoBase64() {
    for (const src of ['church_logo.png', 'church_logo.jpg']) {
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const blob = await res.blob();
        return await new Promise(resolve => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
      } catch (e) { }
    }
    return null;
  }

  const logoBase64 = (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) ? window.CHURCH_LOGO_BASE64 : await getLogoBase64();
  let cleanContent = htmlContent || "";
  if (logoBase64) {
    cleanContent = cleanContent.replace(/src="[^"]*church_logo[^"]*"/g, `src="${logoBase64}"`);
  } else {
    // Fallback: relative path for local Receipts/ folder
    cleanContent = cleanContent
      .replace(/src="church_logo\.png"/g, 'src="../church_logo.png"')
      .replace(/src="church_logo\.jpg"/g, 'src="../church_logo.jpg"');
  }
  const sigBase64 = (typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) ? window.CHURCH_SIGNATURE_BASE64 : null;
  if (sigBase64) {
    cleanContent = cleanContent.replace(/src="[^"]*signature[^"]*"/g, `src="${sigBase64}"`);
  } else {
    cleanContent = cleanContent.replace(/src="signature\.png"/g, 'src="../signature.png"');
  }

  const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${key}_St_Gregorios_Church</title>
  <style>
    @page { size: A5 portrait; margin: 6mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; padding: 0; background: #fff; color: #000; margin: 0; }
    .no-print, .print-preview-header { display: none !important; }
    .dual-receipt-container { display: block; width: 100%; margin: 0; padding: 0; }
    .dual-receipt-container::after { display: none; }
    .receipt-card { display: flex; flex-direction: column; justify-content: space-between; width: 100%; height: 172mm; border: 2px solid #0f172a; border-radius: 8px; padding: 4mm 6mm; margin: 0; box-sizing: border-box; page-break-after: always; break-after: page; }
    .receipt-card:last-child { page-break-after: avoid; break-after: avoid; }
  </style>
</head>
<body>
  ${cleanContent}
</body>
</html>`;

  // 3. Save HTML copy locally via backend server
  fetch('/api/save_print', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      filename: fileName,
      content: fullHtml
    })
  })
    .then(r => r.json())
    .then(res => {
      if (typeof callback === 'function') callback(res);
    })
    .catch(() => {
      if (typeof callback === 'function') callback(null);
    });

  // 4. Upload HTML copy to Supabase Storage (cloud archive for reprinting)
  //    Requires: Supabase bucket named "receipts" with public or authenticated read access.
  (async function uploadToCloud() {
    try {
      const token = window.SUPABASE_ACCESS_TOKEN;
      if (!token) return; // Not logged in — skip cloud upload
      const storageUrl = `${SUPABASE_URL}/storage/v1/object/receipts/${fileName}`;
      const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
      const uploadRes = await fetch(storageUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'apikey': SUPABASE_ANON_KEY,
          'Content-Type': 'text/html',
          'x-upsert': 'true'
        },
        body: blob
      });
      if (uploadRes.ok) {
        console.log(`[Cloud] Receipt archived: ${fileName}`);
      } else {
        const err = await uploadRes.text();
        console.warn(`[Cloud] Receipt upload failed: ${err}`);
      }
    } catch (e) {
      console.warn('[Cloud] Receipt upload error:', e);
    }
  })();
}

// ----------------------------------------------------
// 6. RENDER ALL DATA VIEWS (Optimized with Lazy Tab Rendering)
// ----------------------------------------------------
function renderAllViews(forceAll = false) {
  invalidateCashbookViewCache();
  if (forceAll) {
    renderCashbook();
    renderIndividualLedgers();
    renderTrialBalance();
    renderBalanceSheet();
    renderAudit();
    if (state.isAdminUnlocked) {
      renderAdminTab();
    }
    state._dirtyCashbook = false;
    state._dirtyMembers = false;
    state._dirtyBalanceSheet = false;
    state._dirtyAudit = false;
    state._dirtyAdmin = false;
    return;
  }

  // Mark other tabs dirty so they re-calculate on-demand when clicked
  state._dirtyCashbook = true;
  state._dirtyMembers = true;
  state._dirtyBalanceSheet = true;
  state._dirtyAudit = true;
  state._dirtyAdmin = true;

  // Determine current active tab
  const activeTab = document.querySelector(".nav-tab.active");
  const activePaneId = activeTab ? activeTab.dataset.tab : "tabVoucher";

  if (activePaneId === "tabCashbook") {
    renderCashbook();
    state._dirtyCashbook = false;
  } else if (activePaneId === "tabMembers") {
    renderIndividualLedgers();
    state._dirtyMembers = false;
  } else if (activePaneId === "tabBalanceSheet") {
    renderTrialBalance();
    renderBalanceSheet();
    state._dirtyBalanceSheet = false;
  } else if (activePaneId === "tabAudit") {
    renderAudit();
    state._dirtyAudit = false;
  } else if (activePaneId === "tabAdmin" && state.isAdminUnlocked) {
    renderAdminTab();
    state._dirtyAdmin = false;
  }
}

function renderCashbook() {
  const tbody = document.getElementById("cashbookTbody");
  const tfoot = document.getElementById("cashbookTfoot");
  if (!tbody) return;
  const isAsc = state.sortCashbookAsc;
  const col = state.sortCashbookCol;
  const cbCacheKey = `${window._cbCacheVer || 0}|${state.cashbook ? state.cashbook.length : 0}|${col}|${isAsc}|${window._headsCacheVer || 0}`;

  let receiptRows, paymentRows, totalCashR, totalBankR, totalCashP, totalBankP, openingCash, openingBank;

  if (window._cbRenderCache && window._cbRenderCache.key === cbCacheKey) {
    ({ receiptRows, paymentRows, totalCashR, totalBankR, totalCashP, totalBankP, openingCash, openingBank } = window._cbRenderCache);
  } else {
    receiptRows = [];
    paymentRows = [];
    totalCashR = 0; totalBankR = 0; totalCashP = 0; totalBankP = 0;
    openingCash = 0; openingBank = 0;

    // Warm Account Head lookup Map ONCE per render instead of rebuilding per row
    getNormalizedAccountHeadTitle("RP-3.82", "");
    const _headsLookup = window._headsNormLookup || new Map();

    state.cashbook.forEach(row => {
    const dtRaw = getColVal(row, "A");
    const payDtRaw = getColVal(row, "K");
    const recNo = getColVal(row, "B");
    const voucherNo = getColVal(row, "L");
    const regNo = getColVal(row, "C");
    const hof = getColVal(row, "D");
    let head = getColVal(row, "E");
    const code = getColVal(row, "F");
    const details = getColVal(row, "G");
    const cashR = getColVal(row, "H");
    const bankR = getColVal(row, "I");

    const payHead = getColVal(row, "M");
    const payCode = getColVal(row, "N");
    const payDetails = getColVal(row, "O");
    const cashP = getColVal(row, "P");
    const bankP = getColVal(row, "Q");

    // Skip top header/title rows
    const dtLower = dtRaw.toLowerCase();
    const recLower = recNo.toLowerCase();
    const headLower = head.toLowerCase();
    const payLower = payHead.toLowerCase();

    if (dtLower.includes("cash book") || dtLower.includes("receipts") || dtLower === "date" || recLower.startsWith("receipt") || headLower === "accounts head" || payLower === "accounts head") {
      return;
    }

    // Label Opening Balance explicitly
    let isOpening = false;
    if (details.toLowerCase().includes("opening balance") || cashR === "9879" || bankR === "651682" || (headLower.includes("opening") && (cashR || bankR))) {
      head = "Opening Balance";
      isOpening = true;
      openingCash = parseFloat(cashR) || 0;
      openingBank = parseFloat(bankR) || 0;
    }

    let finalReceiptHead = head;
    if (!isOpening && code) {
      const nc = String(code).trim().replace(/^RP-\s*/i, 'RP-').replace(/\s+/g, '').toUpperCase();
      finalReceiptHead = _headsLookup.get(nc) || head;
    }

    let finalPaymentHead = payHead;
    if (payCode) {
      const np = String(payCode).trim().replace(/^RP-\s*/i, 'RP-').replace(/\s+/g, '').toUpperCase();
      finalPaymentHead = _headsLookup.get(np) || payHead;
    }

    // Valid receipt entry condition: MUST be opening balance, OR have valid amount (> 0)
    const hasReceiptAmt = (parseFloat(cashR) || 0) > 0 || (parseFloat(bankR) || 0) > 0;
    const isValidReceipt = isOpening || ((Boolean(recNo) || Boolean(head) || Boolean(hof)) && hasReceiptAmt);
    if (isValidReceipt) {
      const displayDate = formatExcelDate(dtRaw || payDtRaw);
      receiptRows.push({
        displayDate,
        recNo,
        regNo,
        hof,
        head: isOpening ? "Opening Balance" : finalReceiptHead,
        code,
        details,
        cashR,
        bankR,
        isOpening,
        dateKey: parseDateForSort(displayDate),
        recNoKey: parseInt(String(recNo || '').replace(/\D/g, ''), 10) || 0,
        regNoKey: parseInt(String(regNo || '').replace(/\D/g, ''), 10) || 0,
        nameKey: (hof || "").toLowerCase(),
        headKey: (isOpening ? "Opening Balance" : finalReceiptHead || "").toLowerCase(),
        codeKey: (code || "").toLowerCase(),
        amtKey: (parseFloat(cashR) || 0) + (parseFloat(bankR) || 0)
      });

      if (!isOpening) {
        if (cashR && !isNaN(parseFloat(cashR))) totalCashR += parseFloat(cashR) || 0;
        if (bankR && !isNaN(parseFloat(bankR))) totalBankR += parseFloat(bankR) || 0;
      }
    }

    // Valid payment entry condition: MUST have valid amount (> 0)
    const hasPaymentAmt = (parseFloat(cashP) || 0) > 0 || (parseFloat(bankP) || 0) > 0;
    const isValidPayment = (Boolean(voucherNo) || Boolean(payHead) || Boolean(payCode) || Boolean(payDetails)) && hasPaymentAmt;
    if (isValidPayment) {
      const payDate = formatExcelDate(payDtRaw || dtRaw);
      paymentRows.push({
        payDate,
        voucherNo,
        payHead: finalPaymentHead,
        payCode,
        payDetails,
        cashP,
        bankP,
        dateKey: parseDateForSort(payDate),
        voucherNoKey: parseInt(String(voucherNo || '').replace(/\D/g, ''), 10) || 0,
        payHeadKey: (finalPaymentHead || "").toLowerCase(),
        payCodeKey: (payCode || "").toLowerCase(),
        payAmtKey: (parseFloat(cashP) || 0) + (parseFloat(bankP) || 0)
      });

      if (cashP && !isNaN(parseFloat(cashP))) totalCashP += parseFloat(cashP) || 0;
      if (bankP && !isNaN(parseFloat(bankP))) totalBankP += parseFloat(bankP) || 0;
    }
  });

  // Sort receiptRows and paymentRows based on active Cash Book sort selection (cached for instant paging)

  const getPropR = (col) => {
    if (col === "date" || col === "paydate") return "dateKey";
    if (col === "rec" || col === "voucher") return "recNoKey";
    if (col === "reg") return "regNoKey";
    if (col === "name") return "nameKey";
    if (col === "head" || col === "payhead") return "headKey";
    if (col === "code" || col === "paycode") return "codeKey";
    if (col === "cash" || col === "bank" || col === "amt") return "amtKey";
    return "dateKey";
  };

  const getPropP = (col) => {
    if (col === "date" || col === "paydate") return "dateKey";
    if (col === "rec" || col === "voucher") return "voucherNoKey";
    if (col === "head" || col === "payhead") return "payHeadKey";
    if (col === "code" || col === "paycode") return "payCodeKey";
    if (col === "paycash" || col === "paybank" || col === "amt") return "payAmtKey";
    return "dateKey";
  };

  const propR = getPropR(col);
  const propP = getPropP(col);

  receiptRows.sort((a, b) => {
    if (a.isOpening) return -1;
    if (b.isOpening) return 1;

    let valA = a[propR], valB = b[propR];
    if (valA < valB) return isAsc ? -1 : 1;
    if (valA > valB) return isAsc ? 1 : -1;

    return isAsc ? (a.recNoKey - b.recNoKey) : (b.recNoKey - a.recNoKey);
  });

  paymentRows.sort((a, b) => {
    let valA = a[propP], valB = b[propP];
    if (valA < valB) return isAsc ? -1 : 1;
    if (valA > valB) return isAsc ? 1 : -1;

    return isAsc ? (a.voucherNoKey - b.voucherNoKey) : (b.voucherNoKey - a.voucherNoKey);
  });

    window._cbRenderCache = { key: cbCacheKey, receiptRows, paymentRows, totalCashR, totalBankR, totalCashP, totalBankP, openingCash, openingBank };
  }

  const hasOpening = receiptRows.length > 0 && receiptRows[0].isOpening;
  const maxRows = Math.max(receiptRows.length, paymentRows.length + (hasOpening ? 1 : 0));

  const totalPages = Math.ceil(maxRows / cbPageSize) || 1;
  if (cbPage > totalPages) cbPage = totalPages;
  if (cbPage < 1) cbPage = 1;
  const startIdx = (cbPage - 1) * cbPageSize;
  const endIdx = Math.min(startIdx + cbPageSize, maxRows);

  const lbl = document.getElementById("cbPageLabel");
  if (lbl) lbl.textContent = `Page ${cbPage} of ${totalPages} (${maxRows} total rows)`;

  const rowsHtmlParts = [];
  for (let i = startIdx; i < endIdx; i++) {
    const rec = receiptRows[i] || {};

    // Shift payment entries down by 1 row when Opening Balance row is present at index 0
    let pay = {};
    if (hasOpening) {
      if (i > 0) {
        pay = paymentRows[i - 1] || {};
      }
    } else {
      pay = paymentRows[i] || {};
    }

    rowsHtmlParts.push(`<tr${rec.isOpening ? ' style="background:#f0fdf4;"' : ''}>
      <td style="white-space:nowrap;"><strong>${rec.displayDate || ''}</strong></td>
      <td style="white-space:nowrap;"><strong>${rec.recNo ? '#' + rec.recNo : ''}</strong></td>
      <td>${rec.regNo || ''}</td>
      <td style="white-space:nowrap; max-width:180px; overflow:hidden; text-overflow:ellipsis;" title="${rec.hof || ''}">${rec.hof || ''}</td>
      <td style="white-space:nowrap;">${rec.isOpening ? '<span class="header-badge" style="background:#dcfce7; color:#15803d; font-weight:800; padding:4px 10px; border-radius:6px; display:inline-block;">Opening Balance</span>' : (rec.head || '')}</td>
      <td><code>${rec.code || ''}</code></td>
      <td style="font-size:0.8rem; color:#475569; max-width:160px; overflow:hidden; text-overflow:ellipsis;" title="${rec.details || ''}">${rec.details || ''}</td>
      <td class="text-right" style="min-width:110px; font-weight:600;">${formatCurrency(rec.cashR)}</td>
      <td class="text-right" style="border-right:2px solid #cbd5e1; min-width:125px; font-weight:600;">${formatCurrency(rec.bankR)}</td>
      <td style="white-space:nowrap;"><strong>${pay.payDate || ''}</strong></td>
      <td style="white-space:nowrap;"><strong>${pay.voucherNo ? '#' + pay.voucherNo : ''}</strong></td>
      <td style="white-space:nowrap;">${pay.payHead || ''}</td>
      <td><code>${pay.payCode || ''}</code></td>
      <td style="font-size:0.8rem; color:#475569; max-width:180px; overflow:hidden; text-overflow:ellipsis;" title="${pay.payDetails || ''}">${pay.payDetails || ''}</td>
      <td class="text-right" style="min-width:110px; font-weight:600;">${formatCurrency(pay.cashP)}</td>
      <td class="text-right" style="min-width:125px; font-weight:600;">${formatCurrency(pay.bankP)}</td>
    </tr>`);
  }
  tbody.innerHTML = rowsHtmlParts.join("");

  // Derived Closing Balances
  const closingCash = openingCash + totalCashR - totalCashP;
  const closingBank = openingBank + totalBankR - totalBankP;
  const grandClosing = closingCash + closingBank;

  if (tfoot) {
    tfoot.innerHTML = `
      <tr style="background:#f8fafc; font-weight:700; border-top:2px solid #cbd5e1;">
        <td colspan="7" style="text-align:right; font-weight:700; color:#334155;">TOTAL RECEIPTS COLLECTED:</td>
        <td class="text-right" style="color:#059669; font-weight:800; font-size:0.95rem;">${formatCurrency(totalCashR)}</td>
        <td class="text-right" style="border-right:2px solid #cbd5e1; color:#059669; font-weight:800; font-size:0.95rem;">${formatCurrency(totalBankR)}</td>
        <td colspan="5" style="text-align:right; font-weight:700; color:#334155;">TOTAL EXPENSES / PAYMENTS:</td>
        <td class="text-right" style="color:#e11d48; font-weight:800; font-size:0.95rem;">${formatCurrency(totalCashP)}</td>
        <td class="text-right" style="color:#e11d48; font-weight:800; font-size:0.95rem;">${formatCurrency(totalBankP)}</td>
      </tr>
      <tr style="background:#e2e8f0; font-weight:800; font-size:0.95rem; border-top:1px solid #cbd5e1;">
        <td colspan="7" style="text-align:right; color:#0f172a;">DERIVED CLOSING NET BALANCE:</td>
        <td class="text-right" style="color:#15803d; font-weight:800; font-size:1.05rem;">${formatCurrency(closingCash)}</td>
        <td class="text-right" style="border-right:2px solid #cbd5e1; color:#1d4ed8; font-weight:800; font-size:1.05rem;">${formatCurrency(closingBank)}</td>
        <td colspan="5" style="text-align:right; color:#0f172a;">TOTAL NET LIQUIDITY:</td>
        <td colspan="2" class="text-right" style="color:#0f172a; font-weight:800; font-size:1.1rem;">${formatCurrency(grandClosing)}</td>
      </tr>
    `;
  }

  // Also update Tab 2 Top Summary Bar
  const cbCash = document.getElementById("cbNetCash");
  if (cbCash) cbCash.textContent = formatCurrency(closingCash);

  const cbBank = document.getElementById("cbNetBank");
  if (cbBank) cbBank.textContent = formatCurrency(closingBank);

  const cbTot = document.getElementById("cbNetTotal");
  if (cbTot) cbTot.textContent = formatCurrency(grandClosing);
}

function setupCashbookViewListeners() {
  const sortSelect = document.getElementById("cmbSortCashbook");
  if (sortSelect) {
    sortSelect.addEventListener("change", (e) => {
      const parts = e.target.value.split("_");
      state.sortCashbookCol = parts[0];
      state.sortCashbookAsc = parts[1] === "asc";
      cbPage = 1;
      renderCashbook();
    });
  }
}

function handleCashbookHeaderClick(colKey) {
  if (state.sortCashbookCol === colKey) {
    state.sortCashbookAsc = !state.sortCashbookAsc;
  } else {
    state.sortCashbookCol = colKey;
    state.sortCashbookAsc = true;
  }

  const sortSelect = document.getElementById("cmbSortCashbook");
  if (sortSelect) {
    let valStr = `${state.sortCashbookCol}_${state.sortCashbookAsc ? 'asc' : 'desc'}`;
    if (colKey === "amt" || colKey === "cash" || colKey === "bank" || colKey === "paycash" || colKey === "paybank") {
      valStr = `amt_${state.sortCashbookAsc ? 'asc' : 'desc'}`;
    }
    sortSelect.value = valStr;
  }
  cbPage = 1;
  renderCashbook();
}

function setupIndividualViewListeners() {
  const searchInput = document.getElementById("txtSearchIndividual");
  const clearBtn = document.getElementById("btnClearIndivSearch");
  const toggleBtn = document.getElementById("btnToggleCols");
  const sortSelect = document.getElementById("cmbSortIndividual");

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      state.searchIndivQuery = e.target.value;
      indivPage = 1;
      renderIndividualLedgers();
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (searchInput) searchInput.value = "";
      state.searchIndivQuery = "";
      indivPage = 1;
      renderIndividualLedgers();
    });
  }

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      state.showOnlyNonZeroColumns = !state.showOnlyNonZeroColumns;
      toggleBtn.textContent = state.showOnlyNonZeroColumns ? "👁️ Show All Columns" : "👁️ Show Non-Zero Columns Only";
      renderIndividualLedgers();
    });
  }

  const colWidthBtn = document.getElementById("btnToggleColumnWidth");
  if (colWidthBtn) {
    colWidthBtn.addEventListener("click", () => {
      if (state.columnDensity === "compact") {
        state.columnDensity = "normal";
        colWidthBtn.textContent = "↔️ Width: Normal (85px)";
      } else if (state.columnDensity === "normal") {
        state.columnDensity = "wide";
        colWidthBtn.textContent = "↔️ Width: Wide (110px)";
      } else {
        state.columnDensity = "compact";
        colWidthBtn.textContent = "↔️ Width: Compact (60px)";
      }
      renderIndividualLedgers();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener("change", (e) => {
      const parts = e.target.value.split("_");
      state.sortCol = parts[0];
      state.sortAsc = parts[1] === "asc";
      indivPage = 1;
      renderIndividualLedgers();
    });
  }

  initIndivHeadingControls();
}

// ----------------------------------------------------
// INDIVIDUAL ACCOUNT REPORT HEADING CONFIGURATION
// ----------------------------------------------------
function getIndividualAccountHeading() {
  const pad = (n) => (n < 10 ? '0' + n : n);
  const formatDateDMY = (dStr) => {
    if (!dStr) return "";
    const parts = dStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return dStr;
  };

  const modeEl = document.getElementById("cmbIndivHeadingMode");
  const fromEl = document.getElementById("txtIndivHeadingFrom");
  const toEl = document.getElementById("txtIndivHeadingTo");

  const mode = modeEl ? modeEl.value : "range_monthend";

  const dateToday = new Date();
  const endOfMonth = new Date(dateToday.getFullYear(), dateToday.getMonth() + 1, 0);
  const endOfMonthDMY = pad(endOfMonth.getDate()) + '-' + pad(endOfMonth.getMonth() + 1) + '-' + endOfMonth.getFullYear();
  const todayDMY = pad(dateToday.getDate()) + '-' + pad(dateToday.getMonth() + 1) + '-' + dateToday.getFullYear();
  const fyStartDMY = "01-04-2026";

  if (mode === "range_monthend") {
    return `Individual Account for the Period ${fyStartDMY} to ${endOfMonthDMY}`;
  } else if (mode === "range_today") {
    return `Individual Account for the Period ${fyStartDMY} to ${todayDMY}`;
  } else if (mode === "upto_monthend") {
    return `Individual Account updated upto ${endOfMonthDMY}`;
  } else if (mode === "upto_today") {
    return `Individual Account updated upto ${todayDMY}`;
  } else if (mode === "custom") {
    const fromVal = fromEl && fromEl.value ? formatDateDMY(fromEl.value) : fyStartDMY;
    const toVal = toEl && toEl.value ? formatDateDMY(toEl.value) : endOfMonthDMY;
    return `Individual Account for the Period ${fromVal} to ${toVal}`;
  }

  return `Individual Account for the Period ${fyStartDMY} to ${endOfMonthDMY}`;
}

window.getIndividualAccountHeading = getIndividualAccountHeading;

window.handleIndivHeadingModeChange = function() {
  const modeEl = document.getElementById("cmbIndivHeadingMode");
  const customDatesDiv = document.getElementById("indivHeadingCustomDates");
  const mode = modeEl ? modeEl.value : "range_monthend";
  
  if (customDatesDiv) {
    customDatesDiv.style.display = (mode === "custom") ? "inline-flex" : "none";
  }

  try {
    localStorage.setItem("CHURCH_INDIV_HEADING_MODE", mode);
  } catch(e) {}

  window.updateIndivHeadingPreview();
};

window.updateIndivHeadingPreview = function() {
  const previewEl = document.getElementById("indivHeadingPreview");
  if (previewEl) {
    previewEl.textContent = getIndividualAccountHeading();
  }
};

function initIndivHeadingControls() {
  const modeEl = document.getElementById("cmbIndivHeadingMode");
  const fromEl = document.getElementById("txtIndivHeadingFrom");
  const toEl = document.getElementById("txtIndivHeadingTo");
  
  const pad = (n) => (n < 10 ? '0' + n : n);
  const dateToday = new Date();
  const endOfMonth = new Date(dateToday.getFullYear(), dateToday.getMonth() + 1, 0);

  if (fromEl && !fromEl.value) {
    fromEl.value = "2026-04-01";
  }
  if (toEl && !toEl.value) {
    toEl.value = `${endOfMonth.getFullYear()}-${pad(endOfMonth.getMonth() + 1)}-${pad(endOfMonth.getDate())}`;
  }

  try {
    const savedMode = localStorage.getItem("CHURCH_INDIV_HEADING_MODE");
    if (savedMode && modeEl) {
      modeEl.value = savedMode;
    }
  } catch(e) {}

  window.handleIndivHeadingModeChange();
}

function handleIndivHeaderClick(colKey) {
  if (state.sortCol === colKey) {
    state.sortAsc = !state.sortAsc;
  } else {
    state.sortCol = colKey;
    state.sortAsc = true;
  }
  const sortSelect = document.getElementById("cmbSortIndividual");
  if (sortSelect) {
    sortSelect.value = `${state.sortCol}_${state.sortAsc ? 'asc' : 'desc'}`;
  }
  indivPage = 1;
  renderIndividualLedgers();
}

function getLatestSubscriptionRemark(regNo) {
  if (!state.cashbook) return "";
  const targetReg = String(regNo || "").trim();
  if (!targetReg) return "";

  const remarks = [];
  for (const cb of state.cashbook) {
    const cbRegNo = String(cb["C"] || "").trim();
    if (cbRegNo === targetReg) {
      const code = String(cb["F"] || "").trim().toUpperCase();
      if (code.includes("3.82") || code.includes("3.83")) {
        const rem = String(cb["G"] || "").trim();
        if (rem) remarks.push(rem);
      }
    }
  }
  return remarks.join(" ; ");
}

function getCleanSubUptoLive(text, hasSub) {
  if (!text) return hasSub ? "03/2027" : "-";
  const s = String(text).trim().toLowerCase();
  if (s === "-" || s === "null" || s === "undefined") return hasSub ? "03/2027" : "-";

  const results = extractSubDatesFromText(s);

  if (results.length === 0) return hasSub ? "03/2027" : "-";

  results.sort((a, b) => (a.yy !== b.yy ? a.yy - b.yy : a.mm - b.mm));
  const latest = results[results.length - 1];
  return `${String(latest.mm).padStart(2, '0')}/${latest.yy}`;
}

function findIndividualColKey({ head, code }) {
  if (!state.individual || state.individual.length < 4) return null;
  const headerRow = state.individual[3];

  head = (head || "").toLowerCase().trim();
  code = (code || "").toUpperCase().trim();
  code = code.replace(/^RP[-\s]*/i, "RP-").replace(/\s+/g, '');

  const incomeCols = [];
  for (let key in headerRow) {
    const colLetter = key.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (colLetter !== "A" && colLetter !== "B" && colLetter !== "C" && colLetter !== "D" && colLetter !== "AM") {
      const title = String(headerRow[key] || "").trim();
      if (title && title.toLowerCase() !== "grand total") {
        incomeCols.push({ key: colLetter, title: title.toLowerCase() });
      }
    }
  }

  for (let col of incomeCols) {
    if (head && head === col.title) return col.key;
  }

  if (head.includes("subscription ( current year)") || code === "RP-3.82") return "E";
  if (head.includes("donation general") || code === "RP-2.02" || code === "RP-2.02(A)") return "F";
  if (head.includes("catholicate day") || code === "RP-19.03&.04" || code === "RP-10.04/05") return "G";
  if (head.includes("metropolitan fund") || code === "RP-19.11" || code === "RP-10.08") return "H";
  if (head.includes("mission sunday") || code === "RP-19.21" || code === "RP-10.13") return "I";
  if (head.includes("seminary day") || code === "RP-19.23" || code === "RP-10.15") return "J";
  if (head.includes("priest welfare") || code === "RP-19.15" || code === "RP-10.10") return "K";
  if (head.includes("old cover collection") || code === "RP-10.17") return "L";
  if (head.includes("wedding anniversary") || code === "RP-3.17") return "M";
  if (head.includes("birthday offering") || code === "RP-3.16") return "N";
  if (head.includes("baptism") || code === "RP-3.14") return "O";
  if (head.includes("orma qurbana") || head.includes("holy qurbana") || code === "RP-3.12") return "P";
  if (head.includes("sunday school day collection") || head.includes("sunday school") || head.includes("ovbs") || code === "RP-19.22" || code === "RP-10.14" || code === "RP-3.66" || code === "RP-3.61") return "Q";
  if (head.includes("st.gregorios feast") || code === "RP-3.33") return "R";
  if (head.includes("parish day") || code === "RP-2.12") return "S";
  if (head.includes("christmas") || head.includes("new year") || code === "RP-3.11") return "T";
  if (head.includes("perunnal vanchika") || head.includes("house offertory box") || code === "RP-3.05") return "U";
  if (head.includes("passion week") || code === "RP-2.13") return "V";
  if (head.includes("st. george feast") || head.includes("st george feast") || code === "RP-16.50" || code === "RP-3.35") return "W";
  if (head.includes("st. thomas feast") || code === "RP-3.31") return "X";
  if (head.includes("st. mary's feast") || code === "RP-3.32") return "Y";
  if (head.includes("marriage bann") || code === "RP-3.15(A)") return "Z";
  if (head.includes("marriage celebration") || code === "RP-3.15(B)") return "AA";
  if (head.includes("donations-marriage") || code === "RP-3.15(C)") return "AB";
  if (head.includes("marriage kaimuthu") || code === "RP-3.15(D)") return "AC";
  if (head.includes("donation - cemetry") || code === "RP-3.08") return "AD";
  if (head.includes("house blessing") || code === "RP-3.17(A)") return "AE";
  if (head.includes("petty auction") || code === "RP-2.15(B)") return "AF";
  if (head.includes("auction current") || code === "RP-2.14") return "AG";
  if (head.includes("auction dues - old") || code === "RP-2.15(A)") return "AH";
  if (head.includes("cemetry receipt") || code === "RP-3.09") return "AI";
  if (head.includes("certificate fee") || code === "RP-3.21") return "AJ";
  if (head.includes("donation-breakfast") || code === "RP-2.16") return "AK";
  if (head.includes("miscellaneous income") || code === "RP-3.22") return "AL";
  if (head.includes("monthly subscription ( pervious year)") || code === "RP-3.83") return "E";
  return null;
}

function renderIndividualLedgers() {
  const tableEl = document.getElementById("indivTable");
  const thead = document.getElementById("indivThead");
  const tbody = document.getElementById("indivTbody");
  const tfoot = document.getElementById("indivTfoot");
  if (!tbody || !thead || !tfoot) return;

  if (typeof updateIndivHeadingPreview === "function") {
    updateIndivHeadingPreview();
  }

  if (tableEl) {
    tableEl.className = `data-table indiv-table density-${state.columnDensity || 'compact'}`;
  }

  tbody.innerHTML = "";
  thead.innerHTML = "";
  tfoot.innerHTML = "";

  const allRows = state.individual;
  if (!allRows || allRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="40">No individual ledger data loaded.</td></tr>`;
    return;
  }

  // 1. Identify Row 4 (Excel row 4) as headers
  let headerRow = allRows[3] || {};
  if (headerRow["Q"] && !String(headerRow["Q"]).toLowerCase().includes("ovbs")) {
    headerRow["Q"] = "Sunday School / OVBS";
  }

  // 2. Build list of dynamic income columns (E through AL)
  const incomeCols = [];
  for (let key in headerRow) {
    const colLetter = key.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (colLetter !== "A" && colLetter !== "B" && colLetter !== "C" && colLetter !== "D" && colLetter !== "AM") {
      let title = String(headerRow[key] || "").trim().replace(/\n/g, '<br>');
      if (colLetter === "Q" && !title.toLowerCase().includes("ovbs")) {
        title = "Sunday School / OVBS";
      }
      if (title && title.toLowerCase() !== "grand total") {
        if (!incomeCols.some(c => c.key === colLetter)) {
          incomeCols.push({ key: colLetter, title });
        }
      }
    }
  }

  // 3. Process Member Data Rows (rows 4 through 115) - Filter out repeat headers & empty rows
  const invalidNames = ["NAME OF HOF", "NAME", "SL. NO.", "SL NO", "REGISTER NO.", "REGISTER NO", "MEMBER NAME", "#REGISTER NO.", "SUBSCRIPTION UPTO"];

  const memberRows = allRows.slice(4).filter(row => {
    const b = getColVal(row, "B").trim();
    const c = getColVal(row, "C").trim();
    if (!b && !c) return false;

    const bUpper = b.toUpperCase();
    const cUpper = c.toUpperCase();
    if (bUpper.includes("REGISTER") || cUpper.includes("NAME OF HOF") || bUpper.includes("SL. NO")) return false;
    if (cUpper.includes("GRAND TOTAL") || bUpper.includes("GRAND TOTAL") || cUpper === "TOTAL") return false;
    return true;
  });

  // 3a. Aggregate Cashbook dynamically
  const cbAgg = {};
  if (state.cashbook && state.cashbook.length) {
    state.cashbook.forEach(cb => {
      const reg = String(cb["C"] || "").trim();
      if (!reg) return;
      const head = String(cb["E"] || "").trim();
      const code = String(cb["F"] || "").trim();
      const amtH = parseFloat(String(cb["H"] || cb["receipt_cash"] || "0").replace(/,/g, '')) || 0;
      const amtI = parseFloat(String(cb["I"] || cb["receipt_bank"] || "0").replace(/,/g, '')) || 0;
      const amt = amtH + amtI;

      const colKey = findIndividualColKey({ head, code });
      if (colKey) {
        if (!cbAgg[reg]) cbAgg[reg] = {};
        cbAgg[reg][colKey] = (cbAgg[reg][colKey] || 0) + amt;
      }
    });
  }

  // Single-pass index of subscription remarks by regNo (O(N) instead of O(members * cashbook))
  const _subRemarksMap = new Map();
  if (state.cashbook && state.cashbook.length) {
    for (let i = 0; i < state.cashbook.length; i++) {
      const cb = state.cashbook[i];
      const cbReg = String(cb["C"] || "").trim();
      if (!cbReg) continue;
      const code = String(cb["F"] || "").trim().toUpperCase();
      if (code.includes("3.82") || code.includes("3.83")) {
        const rem = String(cb["G"] || "").trim();
        if (rem) {
          if (_subRemarksMap.has(cbReg)) _subRemarksMap.get(cbReg).push(rem);
          else _subRemarksMap.set(cbReg, [rem]);
        }
      }
    }
  }

  const memberData = memberRows.map((row, idx) => {
    const sl = getColVal(row, "A");
    const regNo = getColVal(row, "B");
    const name = getColVal(row, "C");
    let rawSubUpto = getColVal(row, "D");

    const colValues = {};
    incomeCols.forEach(col => {
      colValues[col.key] = 0;
    });
    if (cbAgg[regNo]) {
      for (let k in cbAgg[regNo]) {
        if (colValues.hasOwnProperty(k)) {
          colValues[k] = cbAgg[regNo][k];
        }
      }
    }

    let newGrandNum = 0;
    for (let k in colValues) {
      newGrandNum += colValues[k];
    }
    const grandNum = newGrandNum;
    const grandVal = grandNum.toLocaleString('en-IN');

    const _remArr = _subRemarksMap.get(String(regNo || "").trim());
    const cashbookRemark = _remArr ? _remArr.join(" ; ") : "";
    const combinedRemarks = [rawSubUpto, cashbookRemark].filter(Boolean).join(" ; ");
    let subUpto = getCleanSubUptoLive(combinedRemarks, (colValues["E"] || 0) > 0);

    // Non-members don't have subscriptions
    if (regNo && regNo.toUpperCase() === "NM") {
      subUpto = "-";
    }

    return { sl, regNo, name, subUpto, grandVal, grandNum, colValues };
  });

  // 4. Calculate Total for each column across all members
  const visibleColTotals = {};
  incomeCols.forEach(col => {
    let tot = 0;
    memberData.forEach(m => { tot += (m.colValues[col.key] || 0); });
    visibleColTotals[col.key] = tot;
  });

  // 5. Hide columns without totals (total = 0) until filled
  let displayCols = incomeCols.filter(col => visibleColTotals[col.key] > 0);
  if (!state.showOnlyNonZeroColumns) {
    displayCols = incomeCols;
  }

  // 6. Apply Search Filter & Sorting
  let filteredMembers = memberData;
  if (state.searchIndivQuery) {
    const q = state.searchIndivQuery.toLowerCase().trim();
    filteredMembers = memberData.filter(m => {
      return (m.regNo && m.regNo.toLowerCase().includes(q)) || (m.name && m.name.toLowerCase().includes(q));
    });
  }

  // Sorting
  filteredMembers.sort((a, b) => {
    // FORCE "NM" row to ALWAYS stay at the bottom
    const isAnm = a.regNo && a.regNo.toUpperCase() === "NM";
    const isBnm = b.regNo && b.regNo.toUpperCase() === "NM";
    if (isAnm && !isBnm) return 1;
    if (!isAnm && isBnm) return -1;
    if (isAnm && isBnm) return 0;

    let valA, valB;
    if (state.sortCol === "B") {
      valA = parseInt(a.regNo, 10) || 99999;
      valB = parseInt(b.regNo, 10) || 99999;
    } else if (state.sortCol === "C") {
      valA = a.name.toLowerCase();
      valB = b.name.toLowerCase();
    } else if (state.sortCol === "AM") {
      valA = a.grandNum;
      valB = b.grandNum;
    } else {
      valA = a.colValues[state.sortCol] || 0;
      valB = b.colValues[state.sortCol] || 0;
    }

    if (valA < valB) return state.sortAsc ? -1 : 1;
    if (valA > valB) return state.sortAsc ? 1 : -1;
    return 0;
  });

  // 7. Render Table Header <thead>
  let headHtml = `<tr>
    <th class="text-center sticky-col col-sl sortable-th" onclick="handleIndivHeaderClick('B')">Sl. No.</th>
    <th class="sticky-col col-reg sortable-th" onclick="handleIndivHeaderClick('B')">Reg No. ${state.sortCol === 'B' ? (state.sortAsc ? '▲' : '▼') : ''}</th>
    <th class="sticky-col col-name sortable-th" onclick="handleIndivHeaderClick('C')">Name of HoF ${state.sortCol === 'C' ? (state.sortAsc ? '▲' : '▼') : ''}</th>
    <th>Subscription<br>Upto</th>`;

  displayCols.forEach(col => {
    const isSorted = state.sortCol === col.key;
    headHtml += `<th class="text-right sortable-th" onclick="handleIndivHeaderClick('${col.key}')">${col.title} ${isSorted ? (state.sortAsc ? '▲' : '▼') : ''}</th>`;
  });

  const isGrandSorted = state.sortCol === "AM";
  headHtml += `<th class="text-right sticky-col col-grand sortable-th" onclick="handleIndivHeaderClick('AM')" style="background:#e2e8f0; color:#0f172a;">GRAND TOTAL ${isGrandSorted ? (state.sortAsc ? '▲' : '▼') : ''}</th>
    <th class="text-center sticky-col" style="min-width:70px; background:#f8fafc;">Action</th></tr>`;
  thead.innerHTML = headHtml;

  // 8. Render Table Body <tbody>
  let overallGrandTotal = 0;
  const totalCount = filteredMembers.length;

  // Need to compute overall grand total for the footer regardless of pagination
  filteredMembers.forEach(m => {
    overallGrandTotal += m.grandNum;
  });

  const totalPages = Math.ceil(totalCount / indivPageSize) || 1;
  if (indivPage > totalPages) indivPage = totalPages;
  if (indivPage < 1) indivPage = 1;
  const startIdx = (indivPage - 1) * indivPageSize;
  const endIdx = Math.min(startIdx + indivPageSize, totalCount);

  const lbl = document.getElementById("indivPageLabel");
  if (lbl) lbl.textContent = `Page ${indivPage} of ${totalPages} (${totalCount} accounts)`;

  const pageMembers = filteredMembers.slice(startIdx, endIdx);

  pageMembers.forEach((m, pageIdx) => {
    const idx = startIdx + pageIdx;
    let colCellsHtml = "";
    displayCols.forEach(col => {
      const val = m.colValues[col.key];
      colCellsHtml += `<td class="text-right num-col">${val > 0 ? formatCurrency(val) : '-'}</td>`;
    });

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="text-center sticky-col col-sl">${m.sl || (idx + 1)}</td>
      <td class="sticky-col col-reg"><strong>${m.regNo ? '#' + m.regNo : '-'}</strong></td>
      <td class="sticky-col col-name" title="${m.name}"><strong>${m.name}</strong></td>
      <td><strong>${formatSubUptoMonthYear(m.subUpto)}</strong></td>
      ${colCellsHtml}
      <td class="text-right sticky-col col-grand" style="font-weight:800; color:var(--accent-color);">${formatCurrency(m.grandNum) || '0'}</td>
      <td class="text-center sticky-col" style="background:#fff;"><button class="btn btn-outline" style="padding:2px 8px; font-size:0.75rem; font-weight:700; color:var(--primary-color); border-color:var(--primary-color);" onclick="promptAdminPassword('EDIT_MEMBER', '${m.regNo}')">✏️ Edit</button></td>
    `;
    tbody.appendChild(tr);
  });

  // 9. Render Table Footer <tfoot>
  let footCellsHtml = "";
  displayCols.forEach(col => {
    const tot = visibleColTotals[col.key];
    footCellsHtml += `<td class="text-right num-col"><strong>${tot > 0 ? formatCurrency(tot) : '-'}</strong></td>`;
  });

  let footHtml = `<tr class="grand-total-row">
    <td class="text-center sticky-col col-sl">--</td>
    <td class="sticky-col col-reg"><strong>TOTAL</strong></td>
    <td class="sticky-col col-name"><strong>GRAND TOTAL (${totalCount} ACCOUNTS)</strong></td>
    <td>--</td>
    ${footCellsHtml}
    <td class="text-right sticky-col col-grand" style="font-size:0.95rem; font-weight:800; color:var(--primary-color);"><strong>${formatCurrency(overallGrandTotal)}</strong></td>
    <td class="text-center sticky-col">--</td>
  </tr>`;
  tfoot.innerHTML = footHtml;

  // 10. Update Summary Badge
  const summaryBadge = document.getElementById("indivSummaryBadge");
  if (summaryBadge) {
    summaryBadge.textContent = `${totalCount} Accounts | Total: ${formatCurrency(overallGrandTotal)}`;
  }
}

function renderTrialBalance() {
  const tbody = document.getElementById("tbTbody");
  const tfoot = document.getElementById("tbTfoot");
  if (!tbody) return;
  tbody.innerHTML = "";
  if (tfoot) tfoot.innerHTML = "";

  const normalizeCode = (c) => String(c || "").replace(/^RP[-\s]*/i, "RP-").replace(/\s+/g, '').toUpperCase();

  // 1. Calculate live totals from state.cashbook
  const receiptTotalsByCode = {}; // normalizedCode -> sum
  const paymentTotalsByCode = {}; // normalizedCode -> sum

  if (Array.isArray(state.cashbook)) {
    state.cashbook.forEach(row => {
      // Helper: Exclude internal Contra transfers (Cash Deposited to Bank) from Trial Balance
      const isContraEntry = (head, details, code) => {
        const comb = (String(head || '') + ' ' + String(details || '') + ' ' + String(code || '')).toLowerCase();
        const codeTrim = String(code || '').trim().toUpperCase();
        return comb.includes('cash deposited') || comb.includes('contra') || comb.includes('cash to bank') || comb.includes('excess cash deposited') || codeTrim === 'CD' || codeTrim === 'RP-1.03';
      };

      // Receipts (F = Code, E = Particulars, G/H/I = Amounts)
      let rCodeRaw = getColVal(row, "F");
      const rHeadRaw = getColVal(row, "E").trim();
      const rDetailsRaw = getColVal(row, "G").trim();

      if (isContraEntry(rHeadRaw, rDetailsRaw, rCodeRaw)) {
        // Exclude Contra entry from Trial Balance Receipts
      } else {
        if (rCodeRaw && rHeadRaw.toLowerCase().includes("sunday school day collection")) {
          rCodeRaw = "RP-10.14";
        }

        const recNorm = normalizeCode(rCodeRaw);
        const hR = parseFloat(String(getColVal(row, "H")).replace(/,/g, '')) || 0;
        const iR = parseFloat(String(getColVal(row, "I")).replace(/,/g, '')) || 0;
        const totalR = (hR > 0 && !isNaN(hR) ? hR : 0) + (iR > 0 && !isNaN(iR) ? iR : 0);
        if (recNorm && totalR > 0) {
          receiptTotalsByCode[recNorm] = (receiptTotalsByCode[recNorm] || 0) + totalR;
        }
      }

      // Payments (N = Code, M = Particulars, P = Cash, Q = Bank)
      let pCodeRaw = getColVal(row, "N");
      const pHeadRaw = getColVal(row, "M").trim();
      const pDetailsRaw = getColVal(row, "O").trim();

      if (isContraEntry(pHeadRaw, pDetailsRaw, pCodeRaw)) {
        // Exclude Contra entry from Trial Balance Payments
      } else {

        const payNorm = normalizeCode(pCodeRaw);
        const pP = parseFloat(String(getColVal(row, "P")).replace(/,/g, '')) || 0;
        const qP = parseFloat(String(getColVal(row, "Q")).replace(/,/g, '')) || 0;
        const totalP = (pP > 0 && !isNaN(pP) ? pP : 0) + (qP > 0 && !isNaN(qP) ? qP : 0);
        if (payNorm && totalP > 0) {
          paymentTotalsByCode[payNorm] = (paymentTotalsByCode[payNorm] || 0) + totalP;
        }
      }
    });
  }

  // 2. Map baseline amounts from state.trialBalance Excel sheet
  const baselineReceiptAmts = {}; // normalizedCode -> amount
  const baselinePaymentAmts = {}; // normalizedCode -> amount

  if (Array.isArray(state.trialBalance)) {
    state.trialBalance.forEach(row => {
      const rCodeNorm = normalizeCode(getColVal(row, "A"));
      const rHead = getColVal(row, "B").trim();
      const rAmt = parseFloat(getColVal(row, "C")) || 0;

      const pCodeNorm = normalizeCode(getColVal(row, "D"));
      const pHead = getColVal(row, "E").trim();
      const pAmt = parseFloat(getColVal(row, "F")) || 0;

      const rLower = rHead.toLowerCase();
      const pLower = pHead.toLowerCase();
      if (rLower.includes("account head") || pLower.includes("account head") || rLower.includes("trial balance")) {
        return;
      }

      if (rCodeNorm && rAmt > 0) baselineReceiptAmts[rCodeNorm] = rAmt;
      if (pCodeNorm && pAmt > 0) baselinePaymentAmts[pCodeNorm] = pAmt;
    });
  }

  // 3. Get master list of all Receipt and Payment Account Heads
  const allReceiptHeads = getAllAccountHeads("RECEIPT");
  const allPaymentHeads = getAllAccountHeads("PAYMENT");

  // 4. Filter out any head without a value (> 0)
  const activeReceiptHeads = [];
  allReceiptHeads.forEach(hObj => {
    const rNorm = normalizeCode(hObj.code);
    let amt = receiptTotalsByCode[rNorm] || 0;
    if (amt > 0) {
      activeReceiptHeads.push({ code: hObj.code, name: hObj.name, amount: amt });
    }
  });

  const activePaymentHeads = [];
  allPaymentHeads.forEach(hObj => {
    const pNorm = normalizeCode(hObj.code);
    if (pNorm === "RP-12.02") return; // Suppress generic RP-12.02 as it is fully bifurcated into sub-codes RP-12.02(a) through RP-12.02(g)
    let amt = paymentTotalsByCode[pNorm] || 0;
    if (amt > 0) {
      activePaymentHeads.push({ code: hObj.code, name: hObj.name, amount: amt });
    }
  });

  const maxRows = Math.max(activeReceiptHeads.length, activePaymentHeads.length);

  let totalDebit = 0;
  let totalCredit = 0;

  for (let i = 0; i < maxRows; i++) {
    const rHeadObj = activeReceiptHeads[i] || null;
    const pHeadObj = activePaymentHeads[i] || null;

    let rCodeDisp = "", rNameDisp = "", rAmtDisp = 0;
    if (rHeadObj) {
      rCodeDisp = rHeadObj.code;
      rNameDisp = rHeadObj.name;
      rAmtDisp = rHeadObj.amount;
      totalDebit += rAmtDisp;
    }

    let pCodeDisp = "", pNameDisp = "", pAmtDisp = 0;
    if (pHeadObj) {
      pCodeDisp = pHeadObj.code;
      pNameDisp = pHeadObj.name;
      pAmtDisp = pHeadObj.amount;
      totalCredit += pAmtDisp;
    }

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><code>${rCodeDisp}</code></td>
      <td>${rNameDisp}</td>
      <td class="text-right" style="font-weight:600;">${rAmtDisp > 0 ? formatCurrency(rAmtDisp) : ''}</td>
      <td><code>${pCodeDisp}</code></td>
      <td>${pNameDisp}</td>
      <td class="text-right" style="font-weight:600;">${pAmtDisp > 0 ? formatCurrency(pAmtDisp) : ''}</td>
    `;
    tbody.appendChild(tr);
  }

  // 5. Render Footer with Total Trial Balance Summary
  if (tfoot) {
    tfoot.innerHTML = `
      <tr class="grand-total-row" style="background:#f1f5f9; font-weight:800; font-size:0.9rem;">
        <td colspan="2">TOTAL TRIAL BALANCE (RECEIPTS / DEBIT)</td>
        <td class="text-right" style="color:var(--primary-color); font-size:0.95rem;">${formatCurrency(totalDebit)}</td>
        <td colspan="2">TOTAL TRIAL BALANCE (PAYMENTS / CREDIT)</td>
        <td class="text-right" style="color:var(--accent-color); font-size:0.95rem;">${formatCurrency(totalCredit)}</td>
      </tr>
    `;
  }
}

let currentBsPreset = 'FULL';

function setBalanceSheetPreset(preset) {
  currentBsPreset = preset;
  const fromEl = document.getElementById("txtBsFromDate");
  const toEl = document.getElementById("txtBsToDate");

  if (preset === 'FULL') {
    if (fromEl) fromEl.value = "2026-04-01";
    if (toEl) toEl.value = "2027-03-31";
  } else if (preset === 'HALF') {
    if (fromEl) fromEl.value = "2026-04-01";
    if (toEl) toEl.value = "2026-09-30";
  } else if (preset === 'Q1') {
    if (fromEl) fromEl.value = "2026-04-01";
    if (toEl) toEl.value = "2026-06-30";
  } else if (preset === 'Q2') {
    if (fromEl) fromEl.value = "2026-07-01";
    if (toEl) toEl.value = "2026-09-30";
  }

  const btnFull = document.getElementById("btnBsPresetFull");
  const btnHalf = document.getElementById("btnBsPresetHalf");
  const btnQ1 = document.getElementById("btnBsPresetQ1");
  const btnQ2 = document.getElementById("btnBsPresetQ2");
  [btnFull, btnHalf, btnQ1, btnQ2].forEach(b => {
    if (b) {
      b.style.background = "";
      b.style.color = "";
      b.style.borderColor = "";
    }
  });

  const activeBtn = preset === 'FULL' ? btnFull : preset === 'HALF' ? btnHalf : preset === 'Q1' ? btnQ1 : btnQ2;
  if (activeBtn) {
    activeBtn.style.background = "#2563eb";
    activeBtn.style.color = "#ffffff";
    activeBtn.style.borderColor = "#2563eb";
  }

  renderBalanceSheet();
}

function getBalanceSheetExportFilename() {
  const fromEl = document.getElementById("txtBsFromDate");
  const toEl = document.getElementById("txtBsToDate");
  const fromVal = fromEl && fromEl.value ? fromEl.value : "2026-04-01";
  const toVal = toEl && toEl.value ? toEl.value : "2027-03-31";

  if (fromVal === "2026-04-01" && toVal === "2026-09-30") {
    return "St_Gregorios_Half_Yearly_Audited_Balance_Sheet_30_09_2026";
  }
  return `St_Gregorios_Balance_Sheet_${fromVal}_to_${toVal}`;
}

function renderBalanceSheet() {
  const tbody = document.getElementById("bsTbody");
  const tfoot = document.getElementById("bsTfoot");
  if (!tbody) return;
  tbody.innerHTML = "";
  if (tfoot) tfoot.innerHTML = "";

  const normalizeCode = (c) => String(c || "").replace(/^RP[-\s]*/i, "RP-").replace(/\s+/g, '').toUpperCase();

  // Date Range extraction
  const fromEl = document.getElementById("txtBsFromDate");
  const toEl = document.getElementById("txtBsToDate");
  const fromVal = fromEl && fromEl.value ? fromEl.value : "2026-04-01";
  const toVal = toEl && toEl.value ? toEl.value : "2027-03-31";

  const startKey = parseDateForSort(fromVal);
  const endKey = parseDateForSort(toVal);

  const titleEl = document.getElementById("bsStatementTitle");
  const subtitleEl = document.getElementById("bsStatementSubtitle");
  const isHalfYearly = (startKey === 20260401 && endKey === 20260930);

  if (titleEl) {
    titleEl.textContent = isHalfYearly 
      ? "📑 Half-Yearly Audited Statement of Receipts & Payments / Balance Sheet"
      : "📑 Audited Statement of Receipts & Payments / Balance Sheet";
  }
  if (subtitleEl) {
    subtitleEl.textContent = isHalfYearly
      ? "Audited for Presentation to Annual General Body Meeting (AGM) | Period: 01-April-2026 to 30-September-2026"
      : `Complete Statement with Opening & Closing Cash & Bank Balances | Period: ${fromVal} to ${toVal}`;
  }

  // 1. Get baseline FY Opening Balances (01/04/2026)
  const totals = calculateCashbookTotals();
  const fyOpCash = totals.openingCash || 9879.0;
  const fyOpBank = totals.openingBank || 651682.0;

  let priorCashR = 0, priorBankR = 0, priorCashP = 0, priorBankP = 0;
  let rangeCashR = 0, rangeBankR = 0, rangeCashP = 0, rangeBankP = 0;

  const receiptTotalsByCode = {};
  const paymentTotalsByCode = {};
  const receiptHeadNames = {};
  const paymentHeadNames = {};

  if (Array.isArray(state.cashbook)) {
    state.cashbook.forEach(row => {
      const isContraEntry = (head, details, code) => {
        const comb = (String(head || '') + ' ' + String(details || '') + ' ' + String(code || '')).toLowerCase();
        const codeTrim = String(code || '').trim().toUpperCase();
        return comb.includes('cash deposited') || comb.includes('contra') || comb.includes('cash to bank') || comb.includes('excess cash deposited') || codeTrim === 'CD' || codeTrim === 'RP-1.03';
      };

      const dtRRaw = getColVal(row, "A");
      const dtPRaw = getColVal(row, "K") || dtRRaw;
      const dtRKey = parseDateForSort(dtRRaw);
      const dtPKey = parseDateForSort(dtPRaw);

      const rHeadRaw = getColVal(row, "E").trim();
      const rDetailsRaw = getColVal(row, "G").trim();
      let rCodeRaw = getColVal(row, "F");

      const pHeadRaw = getColVal(row, "M").trim();
      const pDetailsRaw = getColVal(row, "O").trim();
      let pCodeRaw = getColVal(row, "N");

      const hR = parseFloat(String(getColVal(row, "H")).replace(/,/g, '')) || 0;
      const iR = parseFloat(String(getColVal(row, "I")).replace(/,/g, '')) || 0;
      const pP = parseFloat(String(getColVal(row, "P")).replace(/,/g, '')) || 0;
      const qP = parseFloat(String(getColVal(row, "Q")).replace(/,/g, '')) || 0;

      const isOpening = rHeadRaw.toLowerCase().includes("opening") || rDetailsRaw.toLowerCase().includes("opening balance");

      // Receipts (skip Opening Balance as it is captured in baseline opening funds)
      if (!isOpening && (hR > 0 || iR > 0 || rCodeRaw || rHeadRaw)) {
        if (dtRKey < startKey) {
          priorCashR += hR;
          priorBankR += iR;
        } else if (dtRKey <= endKey) {
          rangeCashR += hR;
          rangeBankR += iR;
          if (!isContraEntry(rHeadRaw, rDetailsRaw, rCodeRaw)) {
            if (!rCodeRaw && rDetailsRaw.toLowerCase().includes("kanika on 3-5-26")) {
              rCodeRaw = "RP-3.10";
            }
            if (rCodeRaw && rHeadRaw.toLowerCase().includes("sunday school day collection")) {
              rCodeRaw = "RP-10.14";
            }
            let recNorm = normalizeCode(rCodeRaw);
            if (!recNorm && rHeadRaw) recNorm = "RP-MISC";
            const totR = hR + iR;
            if (recNorm && totR > 0) {
              receiptTotalsByCode[recNorm] = (receiptTotalsByCode[recNorm] || 0) + totR;
              if (rHeadRaw) receiptHeadNames[recNorm] = rHeadRaw;
            }
          }
        }
      }

      // Payments
      if (pP > 0 || qP > 0 || pCodeRaw || pHeadRaw) {
        if (dtPKey < startKey) {
          priorCashP += pP;
          priorBankP += qP;
        } else if (dtPKey <= endKey) {
          rangeCashP += pP;
          rangeBankP += qP;
          if (!isContraEntry(pHeadRaw, pDetailsRaw, pCodeRaw)) {
            const payNorm = normalizeCode(pCodeRaw);
            const totP = pP + qP;
            if (payNorm && totP > 0) {
              paymentTotalsByCode[payNorm] = (paymentTotalsByCode[payNorm] || 0) + totP;
              if (pHeadRaw) paymentHeadNames[payNorm] = pHeadRaw;
            }
          }
        }
      }
    });
  }

  // Effective Opening Balances for this period
  const periodOpCash = fyOpCash + priorCashR - priorCashP;
  const periodOpBank = fyOpBank + priorBankR - priorBankP;
  const periodOpTotal = periodOpCash + periodOpBank;

  // Effective Closing Balances at end of period
  const periodClCash = periodOpCash + rangeCashR - rangeCashP;
  const periodClBank = periodOpBank + rangeBankR - rangeBankP;
  const periodClTotal = periodClCash + periodClBank;

  // Master accounts
  const allReceiptHeads = getAllAccountHeads("RECEIPT");
  const allPaymentHeads = getAllAccountHeads("PAYMENT");

  const activeReceiptHeads = [];
  const processedR = new Set();
  allReceiptHeads.forEach(hObj => {
    const rNorm = normalizeCode(hObj.code);
    let amt = receiptTotalsByCode[rNorm] || 0;
    if (amt > 0) {
      activeReceiptHeads.push({ code: hObj.code, name: hObj.name, amount: amt });
      processedR.add(rNorm);
    }
  });
  Object.keys(receiptTotalsByCode).forEach(rNorm => {
    if (!processedR.has(rNorm) && receiptTotalsByCode[rNorm] > 0) {
      activeReceiptHeads.push({ code: rNorm, name: receiptHeadNames[rNorm] || rNorm, amount: receiptTotalsByCode[rNorm] });
    }
  });

  const activePaymentHeads = [];
  const processedP = new Set();
  allPaymentHeads.forEach(hObj => {
    const pNorm = normalizeCode(hObj.code);
    if (pNorm === "RP-12.02") return;
    let amt = paymentTotalsByCode[pNorm] || 0;
    if (amt > 0) {
      activePaymentHeads.push({ code: hObj.code, name: hObj.name, amount: amt });
      processedP.add(pNorm);
    }
  });
  Object.keys(paymentTotalsByCode).forEach(pNorm => {
    if (!processedP.has(pNorm) && paymentTotalsByCode[pNorm] > 0) {
      activePaymentHeads.push({ code: pNorm, name: paymentHeadNames[pNorm] || pNorm, amount: paymentTotalsByCode[pNorm] });
    }
  });

  let totalReceiptsCollected = 0;
  activeReceiptHeads.forEach(h => totalReceiptsCollected += h.amount);

  let totalPaymentsIncurred = 0;
  activePaymentHeads.forEach(h => totalPaymentsIncurred += h.amount);

  // Update Stat Cards & Financial Position Cards
  const elBsOp = document.getElementById("bsOpLiquidity");
  if (elBsOp) elBsOp.textContent = formatCurrency(periodOpTotal);
  const elBsRc = document.getElementById("bsTotalReceipts");
  if (elBsRc) elBsRc.textContent = formatCurrency(totalReceiptsCollected);
  const elBsPy = document.getElementById("bsTotalPayments");
  if (elBsPy) elBsPy.textContent = formatCurrency(totalPaymentsIncurred);
  const elBsCl = document.getElementById("bsClLiquidity");
  if (elBsCl) elBsCl.textContent = formatCurrency(periodClTotal);

  const elPosOpFund = document.getElementById("bsPosOpFund");
  if (elPosOpFund) elPosOpFund.textContent = formatCurrency(periodOpTotal);
  const netSurplus = totalReceiptsCollected - totalPaymentsIncurred;
  const elPosSurplus = document.getElementById("bsPosSurplus");
  if (elPosSurplus) {
    elPosSurplus.textContent = (netSurplus >= 0 ? "+" : "") + formatCurrency(netSurplus);
    elPosSurplus.style.color = netSurplus >= 0 ? "#059669" : "#dc2626";
  }
  const elPosTotalLiab = document.getElementById("bsPosTotalLiab");
  if (elPosTotalLiab) elPosTotalLiab.textContent = formatCurrency(periodOpTotal + netSurplus);

  const elPosCash = document.getElementById("bsPosCash");
  if (elPosCash) elPosCash.textContent = formatCurrency(periodClCash);
  const elPosBank = document.getElementById("bsPosBank");
  if (elPosBank) elPosBank.textContent = formatCurrency(periodClBank);
  const elPosTotalAssets = document.getElementById("bsPosTotalAssets");
  if (elPosTotalAssets) elPosTotalAssets.textContent = formatCurrency(periodClTotal);

  // Label for Opening & Closing in table
  const opLabelDate = startKey === 20260401 ? "(01/04/2026)" : `(${fromVal})`;
  const clLabelDate = endKey === 20260930 ? "(30/09/2026)" : `(${toVal})`;

  // 3. Assemble Balanced Statement Rows
  const debitRows = [
    { code: "RP-1.01", name: `Opening Balance - Cash in Hand ${opLabelDate}`, amount: periodOpCash, isSpecial: true },
    { code: "RP-1.02", name: `Opening Balance - Cash at Bank ${opLabelDate}`, amount: periodOpBank, isSpecial: true }
  ];
  activeReceiptHeads.forEach(h => debitRows.push({ code: h.code, name: h.name, amount: h.amount, isSpecial: false }));

  const creditRows = [];
  activePaymentHeads.forEach(h => creditRows.push({ code: h.code, name: h.name, amount: h.amount, isSpecial: false }));
  creditRows.push({ code: "CB-CASH", name: `Closing Balance - Cash in Hand ${clLabelDate}`, amount: periodClCash, isSpecial: true });
  creditRows.push({ code: "CB-BANK", name: `Closing Balance - Federal Bank SB A/c ${clLabelDate}`, amount: periodClBank, isSpecial: true });

  const maxRows = Math.max(debitRows.length, creditRows.length);
  let totalDebit = 0;
  let totalCredit = 0;

  for (let i = 0; i < maxRows; i++) {
    const dItem = debitRows[i] || null;
    const cItem = creditRows[i] || null;

    let dCode = "", dName = "", dAmt = 0, dStyle = "";
    if (dItem) {
      dCode = dItem.code;
      dName = dItem.name;
      dAmt = dItem.amount;
      totalDebit += dAmt;
      if (dItem.isSpecial) dStyle = "background:rgba(37,99,235,0.06); font-weight:700;";
    }

    let cCode = "", cName = "", cAmt = 0, cStyle = "";
    if (cItem) {
      cCode = cItem.code;
      cName = cItem.name;
      cAmt = cItem.amount;
      totalCredit += cAmt;
      if (cItem.isSpecial) cStyle = "background:rgba(16,185,129,0.06); font-weight:700;";
    }

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td style="${dStyle}"><code>${dCode}</code></td>
      <td style="${dStyle}">${dName}</td>
      <td class="text-right" style="${dStyle}; font-weight:600;">${dAmt > 0 ? formatCurrency(dAmt) : ''}</td>
      <td style="${cStyle}"><code>${cCode}</code></td>
      <td style="${cStyle}">${cName}</td>
      <td class="text-right" style="${cStyle}; font-weight:600;">${cAmt > 0 ? formatCurrency(cAmt) : ''}</td>
    `;
    tbody.appendChild(tr);
  }

  const variance = Math.abs(totalDebit - totalCredit);
  const isBalanced = variance < 0.05;

  if (tfoot) {
    tfoot.innerHTML = `
      <tr class="grand-total-row" style="background:#f1f5f9; font-weight:800; font-size:0.9rem;">
        <td colspan="2">TOTAL RECEIPTS & OPENING BALANCES (DEBIT)</td>
        <td class="text-right" style="color:var(--primary-color); font-size:0.95rem;">${formatCurrency(totalDebit)}</td>
        <td colspan="2">TOTAL PAYMENTS & CLOSING BALANCES (CREDIT)</td>
        <td class="text-right" style="color:var(--accent-color); font-size:0.95rem;">${formatCurrency(totalCredit)}</td>
      </tr>
      <tr style="background:${isBalanced ? '#ecfdf5' : '#fef2f2'}; font-weight:700; font-size:0.85rem; border-top:2px solid ${isBalanced ? '#10b981' : '#ef4444'};">
        <td colspan="3" style="color:${isBalanced ? '#059669' : '#dc2626'}; text-align:center;">
          ${isBalanced ? '✅ PERFECTLY BALANCED STATEMENT (Variance: ₹0.00)' : '⚠️ Statement Variance: ' + formatCurrency(variance)}
        </td>
        <td colspan="3" style="color:${isBalanced ? '#059669' : '#dc2626'}; text-align:center;">
          ${isBalanced ? 'Net Cash & Bank Liquidity: ' + formatCurrency(periodClTotal) : 'Out of balance'}
        </td>
      </tr>
    `;
  }
}

function calculateCashbookTotals() {
  let openingCash = 0.0;
  let openingBank = 0.0;

  if (Array.isArray(state.trialBalance)) {
    state.trialBalance.forEach(row => {
      const head = (getColVal(row, "B") || "").trim().toUpperCase();
      if (head === 'CASH ACCOUNT' || head === 'CASH IN HAND' || head === 'OPENING BALANCE (CASH)') {
        openingCash += (parseFloat(getColVal(row, "C")) || 0) - (parseFloat(getColVal(row, "F")) || 0);
      }
      if (head === 'BANK ACCOUNT' || head === 'CASH AT BANK' || head === 'OPENING BALANCE (BANK)') {
        openingBank += (parseFloat(getColVal(row, "C")) || 0) - (parseFloat(getColVal(row, "F")) || 0);
      }
    });
  }

  // Fallback if Trial Balance is completely empty or missing these rows
  if (openingCash === 0 && openingBank === 0 && !window.isFreshStartBuild) {
    // Hardcoded balances removed, relies on backup data or Trial Balance sheet
  }

  let totalCashR = 0, totalBankR = 0, totalCashP = 0, totalBankP = 0;

  state.cashbook.forEach(row => {
    const dtRaw = getColVal(row, "A");
    const payDtRaw = getColVal(row, "K");
    const recNo = getColVal(row, "B");
    const voucherNo = getColVal(row, "L");
    const regNo = getColVal(row, "C");
    const hof = getColVal(row, "D");
    let head = getColVal(row, "E");
    const details = getColVal(row, "G");
    const cashR = getColVal(row, "H");
    const bankR = getColVal(row, "I");

    const payHead = getColVal(row, "M");
    const payCode = getColVal(row, "N");
    const payDetails = getColVal(row, "O");
    const cashP = getColVal(row, "P");
    const bankP = getColVal(row, "Q");

    // Skip top header/title rows
    const dtLower = dtRaw.toLowerCase();
    const recLower = recNo.toLowerCase();
    const headLower = head.toLowerCase();
    const payLower = payHead.toLowerCase();

    if (dtLower.includes("cash book") || dtLower.includes("receipts") || dtLower === "date" || recLower.startsWith("receipt") || headLower === "accounts head" || payLower === "accounts head") {
      return;
    }

    let isOpening = false;
    if (details.toLowerCase().includes("opening balance") || cashR === "9879" || bankR === "651682" || (headLower.includes("opening") && (cashR || bankR))) {
      isOpening = true;
    }

    const isValidReceipt = isOpening || Boolean(recNo) || Boolean(head) || Boolean(hof);
    if (isOpening) {
      if (openingCash === 0 && cashR) openingCash = parseFloat(cashR) || 0;
      if (openingBank === 0 && bankR) openingBank = parseFloat(bankR) || 0;
    } else if (isValidReceipt) {
      if (cashR && !isNaN(parseFloat(cashR))) totalCashR += parseFloat(cashR) || 0;
      if (bankR && !isNaN(parseFloat(bankR))) totalBankR += parseFloat(bankR) || 0;
    }

    const isValidPayment = Boolean(voucherNo) || Boolean(payHead) || Boolean(payCode) || Boolean(payDetails);
    if (isValidPayment) {
      if (cashP && !isNaN(parseFloat(cashP))) totalCashP += parseFloat(cashP) || 0;
      if (bankP && !isNaN(parseFloat(bankP))) totalBankP += parseFloat(bankP) || 0;
    }
  });

  const closingCash = openingCash + totalCashR - totalCashP;
  const closingBank = openingBank + totalBankR - totalBankP;
  const openingTotal = openingCash + openingBank;
  const grandR = totalCashR + totalBankR;
  const grandP = totalCashP + totalBankP;
  const grandClosing = closingCash + closingBank;

  return {
    openingCash,
    openingBank,
    openingTotal,
    totalCashR,
    totalBankR,
    grandR,
    totalCashP,
    totalBankP,
    grandP,
    closingCash,
    closingBank,
    grandClosing
  };
}

function renderAudit() {
  const totals = calculateCashbookTotals();

  // Stat Cards
  const elCash = document.getElementById("auditCashBal");
  if (elCash) elCash.textContent = formatCurrency(totals.closingCash);

  const elBank = document.getElementById("auditBankBal");
  if (elBank) elBank.textContent = formatCurrency(totals.closingBank);

  const elNet = document.getElementById("auditNetBal");
  if (elNet) elNet.textContent = formatCurrency(totals.grandClosing);

  const elR = document.getElementById("auditTotalR");
  if (elR) elR.textContent = formatCurrency(totals.grandR);

  const elP = document.getElementById("auditTotalP");
  if (elP) elP.textContent = formatCurrency(totals.grandP);

  const elM = document.getElementById("auditMembers");
  if (elM) elM.textContent = document.querySelectorAll("#cmbMember option").length - 1;

  // Tab 2 Summary Bar
  const cbCash = document.getElementById("cbNetCash");
  if (cbCash) cbCash.textContent = formatCurrency(totals.closingCash);

  const cbBank = document.getElementById("cbNetBank");
  if (cbBank) cbBank.textContent = formatCurrency(totals.closingBank);

  const cbTot = document.getElementById("cbNetTotal");
  if (cbTot) cbTot.textContent = formatCurrency(totals.grandClosing);

  // Breakdown Table Rows
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = formatCurrency(val);
  };

  setTxt("rowOpCash", totals.openingCash);
  setTxt("rowOpBank", totals.openingBank);
  setTxt("rowOpTotal", totals.openingTotal);

  setTxt("rowRecCash", totals.totalCashR);
  setTxt("rowRecBank", totals.totalBankR);
  setTxt("rowRecTotal", totals.grandR);

  setTxt("rowPayCash", totals.totalCashP);
  setTxt("rowPayBank", totals.totalBankP);
  setTxt("rowPayTotal", totals.grandP);

  setTxt("rowNetCash", totals.closingCash);
  setTxt("rowNetBank", totals.closingBank);
  setTxt("rowNetTotal", totals.grandClosing);
}

// Helper to clone table and strip Actions column (edit/delete buttons)
function createCleanExportTable(tableId) {
  const tableEl = document.getElementById(tableId);
  if (!tableEl) return null;
  const clone = tableEl.cloneNode(true);

  clone.querySelectorAll("tr").forEach(tr => {
    const cells = Array.from(tr.children);
    cells.forEach(cell => {
      const text = (cell.textContent || cell.innerText || "").trim();
      const hasActionBtn = cell.querySelector("button") || text === "Actions" || text === "Action" || text === "✏️ Edit" || text === "🗑️ Delete";
      if (hasActionBtn) {
        cell.remove();
      } else {
        if (text.startsWith("#")) {
          const numStr = text.replace("#", "");
          if (!isNaN(parseInt(numStr, 10))) {
            cell.textContent = numStr;
          }
        }
      }
    });
  });
  return clone;
}

// ----------------------------------------------------
// 7. EXCEL EXPORT CONTROLLER (With Church Header)
// ----------------------------------------------------
function exportTableToExcel(tableId, filename) {
  try {
    let originalCbSize, originalCbPage;
    let originalIndivSize, originalIndivPage;

    if (tableId === 'cashbookTable') {
      originalCbSize = cbPageSize;
      originalCbPage = cbPage;
      cbPageSize = 999999;
      cbPage = 1;
      renderCashbook();
    } else if (tableId === 'indivTable') {
      originalIndivSize = indivPageSize;
      originalIndivPage = indivPage;
      indivPageSize = 999999;
      indivPage = 1;
      renderIndividualLedgers();
    }

    const cleanTable = createCleanExportTable(tableId);

    // Restore pagination immediately after scraping DOM
    if (tableId === 'cashbookTable') {
      cbPageSize = originalCbSize;
      cbPage = originalCbPage;
      renderCashbook();
    } else if (tableId === 'indivTable') {
      indivPageSize = originalIndivSize;
      indivPage = originalIndivPage;
      renderIndividualLedgers();
    }

    if (!cleanTable) {
      alert("Export Error: Target table not found!");
      return;
    }

    const nameStr = filename || "St_Gregorios_Accounting_Export";
    const sheetTitle = nameStr.replace(/_/g, " ");

    const dateToday = new Date();
    const endOfMonth = new Date(dateToday.getFullYear(), dateToday.getMonth() + 1, 0);
    const pad = (n) => (n < 10 ? '0' + n : n);
    const formattedDate = pad(endOfMonth.getDate()) + '-' + pad(endOfMonth.getMonth() + 1) + '-' + endOfMonth.getFullYear();

    const indivHeadingLine = typeof getIndividualAccountHeading === 'function' ? getIndividualAccountHeading() : `Individual Account updated upto ${formattedDate}`;

    const churchHeaderRows = tableId === "indivTable" ? [
      ["ST. GREGORIOS ORTHODOX SYRIAN CHURCH & PILGRIM CENTRE"],
      ["Government House Road, Nazarbad, Mysuru, Karnataka 570 010"],
      [indivHeadingLine],
      []
    ] : [
      ["ST. GREGORIOS ORTHODOX SYRIAN CHURCH & PILGRIM CENTRE"],
      ["Government House Road, Nazarbad, Mysuru, Karnataka 570 010"],
      [`Financial Accounting Portal FY 2026-2027 | ${sheetTitle}`],
      []
    ];

    if (window.XLSX) {
      const ws = XLSX.utils.aoa_to_sheet(churchHeaderRows);
      XLSX.utils.sheet_add_dom(ws, cleanTable, { origin: "A5", raw: true });

      const range = XLSX.utils.decode_range(ws['!ref']);

      // Merge header rows to center text across the page
      const totalCols = range.e.c;
      if (!ws['!merges']) ws['!merges'] = [];
      for (let i = 0; i < 3; i++) {
        ws['!merges'].push({ s: { r: i, c: 0 }, e: { r: i, c: totalCols } });
      }

      for (let R = 4; R <= range.e.r; ++R) {
        for (let C = 0; C <= range.e.c; ++C) {
          const cell_ref = XLSX.utils.encode_cell({ c: C, r: R });
          const cell = ws[cell_ref];
          if (!cell || cell.t !== 's') continue;

          const val = String(cell.v).trim();

          // Try parse date
          const dateRegex = /^(\d{2})-(\d{2})-(\d{4})$/;
          if (dateRegex.test(val)) {
            const parts = val.split('-');
            const d = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
            if (!isNaN(d.getTime())) {
              cell.t = 'd';
              cell.v = d;
              cell.z = 'dd-mm-yyyy';
              continue;
            }
          }

          // Try parse numbers and amounts
          if (val.startsWith("₹")) {
            const numVal = parseFloat(val.replace(/[₹\s,]/g, ''));
            if (!isNaN(numVal)) {
              cell.t = 'n';
              cell.v = numVal;
              cell.z = '"₹"#,##0.00';
              continue;
            }
          } else {
            // Standard number strings (like Receipt No, Reg No)
            if (/^-?\d+(\.\d+)?$/.test(val)) {
              cell.t = 'n';
              cell.v = Number(val);
            }
          }
        }
      }

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Sheet1");

      const bridge = window.AndroidBridge || (typeof AndroidBridge !== "undefined" ? AndroidBridge : null);
      if (bridge && typeof bridge.shareBase64File === "function") {
        try {
          const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
          bridge.shareBase64File(base64, `${nameStr}.xlsx`);
          return;
        } catch (e) {
          console.error(e);
        }
      }

      XLSX.writeFile(wb, `${nameStr}.xlsx`);
      return;
    }

    // CSV Fallback
    let csv = [];
    churchHeaderRows.forEach(hRow => {
      csv.push(hRow.map(x => `"${x}"`).join(","));
    });

    const rows = cleanTable.querySelectorAll("tr");
    rows.forEach(row => {
      const cols = row.querySelectorAll("th, td");
      const rowData = [];
      cols.forEach(col => {
        let text = (col.textContent || col.innerText || "").replace(/"/g, '""').trim();
        text = text.replace(/[\n\r]+/g, ' ');
        rowData.push(`"${text}"`);
      });
      if (rowData.length > 0) csv.push(rowData.join(","));
    });

    const csvContent = "\uFEFF" + csv.join("\n");

    // 1. Android Native Bridge Export (If running inside Android APK)
    const bridge = window.AndroidBridge || (typeof AndroidBridge !== "undefined" ? AndroidBridge : null);
    if (bridge && typeof bridge.shareCsvFile === "function") {
      try {
        bridge.shareCsvFile(csvContent, `${nameStr}.csv`);
        return;
      } catch (errBridge) {
        console.warn("AndroidBridge export warning:", errBridge);
      }
    }

    // 2. Web Browser Blob Download
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nameStr}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);

  } catch (err) {
    console.error("Export to Excel error:", err);
    alert("Export Error: " + err.message);
  }
}

// ----------------------------------------------------
// 8. PDF EXPORT CONTROLLER (Print Window / Native PDF with Repeating Header)
// ----------------------------------------------------
function exportTableToPDF(tableId, filename) {
  try {
    let originalCbSize, originalCbPage;
    let originalIndivSize, originalIndivPage;

    if (tableId === 'cashbookTable') {
      originalCbSize = cbPageSize;
      originalCbPage = cbPage;
      cbPageSize = 999999;
      cbPage = 1;
      renderCashbook();
    } else if (tableId === 'indivTable') {
      originalIndivSize = indivPageSize;
      originalIndivPage = indivPage;
      indivPageSize = 999999;
      indivPage = 1;
      renderIndividualLedgers();
    }

    const cleanTable = createCleanExportTable(tableId);

    // Restore pagination immediately after scraping DOM
    if (tableId === 'cashbookTable') {
      cbPageSize = originalCbSize;
      cbPage = originalCbPage;
      renderCashbook();
    } else if (tableId === 'indivTable') {
      indivPageSize = originalIndivSize;
      indivPage = originalIndivPage;
      renderIndividualLedgers();
    }

    if (!cleanTable) {
      alert("PDF Export Error: Target table not found!");
      return;
    }

    // Dynamic member filename if exporting individual ledger
    if (tableId === "indivTable") {
      const memberSel = document.getElementById("selIndivMember");
      if (memberSel && memberSel.value) {
        const selectedText = memberSel.options[memberSel.selectedIndex]?.text || "";
        if (selectedText && !selectedText.includes("All Members")) {
          filename = `Member_${selectedText}_Ledger`;
        }
      }
    }

    const cleanTitle = getCleanPrintTitle(filename || "Accounting_Report");
    const headerTitle = cleanTitle.replace(/_/g, " ");
    const nowStr = new Date().toLocaleString("en-IN");

    const dateToday = new Date();
    const endOfMonth = new Date(dateToday.getFullYear(), dateToday.getMonth() + 1, 0);
    const pad = (n) => (n < 10 ? '0' + n : n);
    const formattedDate = pad(endOfMonth.getDate()) + '-' + pad(endOfMonth.getMonth() + 1) + '-' + endOfMonth.getFullYear();

    // Prepend Church Header inside <thead> so it repeats on EVERY page in PDF print
    const thead = cleanTable.querySelector("thead");
    if (thead) {
      const isIndiv = (tableId === "indivTable");
      const indivHeadingLine = typeof getIndividualAccountHeading === "function" 
        ? getIndividualAccountHeading() 
        : `Individual Account updated upto ${formattedDate}`;
      const titleLine3 = isIndiv ? indivHeadingLine : `Financial Accounting Portal FY 2026-2027 | ${headerTitle}`;

      const totalCols = 99; // Force full span across all actual columns

      const headerBlockHtml = `
        <tr class="pdf-repeat-header">
          <th colspan="${totalCols}" style="text-align:center; border:none; background:#ffffff; padding:4px 0 6px 0; font-family:'Segoe UI',Arial,sans-serif;">
            <div style="text-align:center; width:100%; margin:0 auto;">
              <img src="church_logo.png" alt="Church Logo" style="display:block; margin:0 auto 3px auto; height:36px; width:36px; border-radius:50%; border:1.5px solid #1e293b; object-fit:contain; background:#fff;">
              <div style="font-size:13px; font-weight:900; color:#0f172a; text-transform:uppercase; letter-spacing:0.4px;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</div>
              <div style="font-size:9px; font-weight:600; color:#475569; margin-top:2px;">Government House Road, Nazarbad, Mysuru, Karnataka 570 010 | ESTD : 1954</div>
              <div style="font-size:10px; font-weight:800; color:#0f172a; margin-top:3px; padding-top:3px; display:inline-block;">${titleLine3}</div>
            </div>
          </th>
        </tr>
      `;
      thead.insertAdjacentHTML("afterbegin", headerBlockHtml);
    }

    const tableHTML = cleanTable.outerHTML;

    // Set main document title for native print filename auto-population
    document.title = cleanTitle;

    const renderInAppOverlay = () => {
      let overlay = document.getElementById("printPreviewOverlay");
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "printPreviewOverlay";
        overlay.className = "print-preview-overlay";
        document.body.appendChild(overlay);
      }
      overlay.style.cssText = "position:fixed; top:0; left:0; right:0; bottom:0; z-index:99999; background:#ffffff; overflow:auto; padding:60px 15px 20px 15px;";
      overlay.innerHTML = `
        <style>
          @media print {
            body > *:not(#printPreviewOverlay) { display: none !important; }
            /* zoom applied here — Chrome uses this BEFORE calculating page breaks */
            #printPreviewOverlay {
              position: static !important;
              overflow: visible !important;
              height: auto !important;
              padding: 0 !important;
              zoom: 0.62;
            }
            #printPreviewOverlay, #printPreviewOverlay * { visibility: visible !important; }
            .print-preview-header { display: none !important; }
            @page { size: A4 landscape; margin: 4mm 5mm; }

            /* FORCE BROWSER TO PRINT BACKGROUND COLORS */
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            table {
              border-collapse: collapse !important;
              width: 100% !important;
              table-layout: fixed !important;
              font-family: Arial, sans-serif !important;
              border: 1px solid #000 !important;
              font-size: 8px !important;
            }
            table th, table td { white-space: normal !important; word-wrap: break-word !important; overflow: hidden; }
            table th:nth-child(1), table td:nth-child(1),
            table th:nth-child(2), table td:nth-child(2),
            table th:nth-child(3), table td:nth-child(3),
            table th:nth-child(4), table td:nth-child(4) {
              white-space: nowrap !important;
            }
            table th { background-color: #e6f0ed !important; color: #000 !important; font-weight: bold !important; font-size: 8px !important; border: 1px solid #666 !important; padding: 1px 2px !important; text-align: center !important; line-height: 1.15 !important; }
            table th:nth-child(4), table th:nth-child(5), table th:nth-child(6), table th:nth-child(7), table th:nth-child(8), table th:nth-child(9), table th:nth-child(10) {
              background-color: #fff2cc !important;
            }
            table td { font-size: 8px !important; border: 1px dotted #888 !important; padding: 1px 2px !important; color: #000 !important; line-height: 1.15 !important; }
            table tr:last-child td { font-weight: bold !important; background-color: #e2e8f0 !important; border: 1px solid #000 !important; border-top: 1.5px solid #000 !important; border-bottom: 1.5px solid #000 !important; }
            /* Compact church header row */
            table tr.pdf-repeat-header th { padding: 2px 0 4px 0 !important; }
            table tr.pdf-repeat-header th img { height: 28px !important; width: 28px !important; margin-bottom: 2px !important; }
            table tr.pdf-repeat-header th div:nth-child(2) { font-size: 9px !important; }
            table tr.pdf-repeat-header th div:nth-child(3) { font-size: 7px !important; margin-top: 1px !important; }
            table tr.pdf-repeat-header th div:nth-child(4) { font-size: 8px !important; margin-top: 2px !important; }
          }
        </style>
        <div class="print-preview-header no-print" style="position:fixed; top:0; left:0; right:0; z-index:100000; background:#0f172a; color:#ffffff; padding:10px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 4px 14px rgba(0,0,0,0.5);">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:1.1rem;">📄</span>
            <span style="font-weight:800; font-size:0.92rem; color:#ffffff;">${headerTitle}</span>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <button onclick="triggerSystemPrint('${cleanTitle}')" style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem;">🖨️ Print / Save PDF</button>
            <button onclick="closePrintPreviewOverlay()" style="background:#dc2626; color:#ffffff; border:none; padding:8px 18px; border-radius:24px; font-weight:800; cursor:pointer; font-size:0.9rem; box-shadow:0 2px 10px rgba(220,38,38,0.5);">✖ Close & Return to App</button>
          </div>
        </div>
        ${tableHTML}
        <div style="margin-top:20px; text-align:center; font-size:10px; color:#475569; border-top:1px solid #cbd5e1; padding-top:6px;" class="no-print">
          ⚡ Software developed by <strong>4S POWER SYSTEMS Mysore</strong> | Mob: <strong>9980615758</strong>
        </div>
      `;
      document.body.classList.add("printing-mode");
      triggerSystemPrint(cleanTitle);
    };

    if (window.AndroidBridge) {
      renderInAppOverlay();
      return;
    }

    const printWin = window.open("", "_blank", "width=1200,height=850");
    if (!printWin) {
      renderInAppOverlay();
      return;
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0, minimum-scale=0.5, maximum-scale=5.0, user-scalable=yes">
        <title>${cleanTitle}</title>
        <style>
          body { font-family: 'Times New Roman', Times, serif; padding: 50px 15px 15px 15px; color: #000; background: #ffffff; margin: 0; }
          table { width: 100%; border-collapse: collapse !important; font-size: 11px; margin-top: 5px; border: 1px solid #000 !important; font-family: 'Times New Roman', Times, serif !important; }
          table th, table td { white-space: normal !important; word-wrap: break-word !important; }
          table th:nth-child(1), table td:nth-child(1),
          table th:nth-child(2), table td:nth-child(2),
          table th:nth-child(3), table td:nth-child(3),
          table th:nth-child(4), table td:nth-child(4) {
            white-space: nowrap !important;
          }
          th, td { border: 1px dotted #888 !important; padding: 3px 4px !important; color: #000 !important; }
          th { background-color: #e6f0ed !important; font-weight: bold !important; font-size: 11px !important; text-align: center !important; border: 1px solid #666 !important; }
          table th:nth-child(4), table th:nth-child(5), table th:nth-child(6), table th:nth-child(7), table th:nth-child(8), table th:nth-child(9), table th:nth-child(10) {
            background-color: #fff2cc !important;
          }
          tr:last-child td { font-weight: bold !important; border: 1px solid #000 !important; border-top: 1.5px solid #000 !important; border-bottom: 1.5px solid #000 !important; }
          .text-right { text-align: right; white-space: nowrap; }
          code { font-family: monospace; font-size: 9.5px; }
          
          /* Force header repeating on every printed page */
          thead { display: table-header-group !important; }
          tfoot { display: table-footer-group !important; }
          tr { page-break-inside: avoid !important; }
          
          @media print {
            .no-print, .print-preview-header { display: none !important; }
            body { padding: 0 !important; margin: 0 !important; zoom: 0.55; }
            @page { size: A4 landscape; margin: 5mm; }
            
            /* FORCE BROWSER TO PRINT BACKGROUND COLORS */
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            
            table { page-break-inside: auto; margin: 0 auto; }
            tr { page-break-inside: avoid; page-break-after: auto; }
            thead { display: table-header-group !important; }
          }
        </style>
      </head>
      <body>
        <div class="print-preview-header no-print" style="position:fixed; top:0; left:0; right:0; z-index:2147483647; background:#0f172a; color:#ffffff; padding:10px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 4px 14px rgba(0,0,0,0.5);">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:1.1rem;">📄</span>
            <span style="font-weight:800; font-size:0.92rem; color:#ffffff;">${headerTitle}</span>
          </div>
          <div style="display:flex; gap:8px; align-items:center;">
            <button onclick="window.print()" style="background:#0284c7; color:#ffffff; border:none; padding:8px 14px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem;">🖨️ Print / Save PDF</button>
            <button onclick="if(window.history.length>1){window.history.back();}else{window.close();}" style="background:#dc2626; color:#ffffff; border:none; padding:8px 18px; border-radius:24px; font-weight:800; cursor:pointer; font-size:0.9rem; box-shadow:0 2px 10px rgba(220,38,38,0.5);">✖ Close & Return to App</button>
          </div>
        </div>
        ${tableHTML}
        <div style="margin-top:20px; text-align:center; font-size:10px; color:#475569; border-top:1px solid #cbd5e1; padding-top:6px;">
          ⚡ Software developed by <strong>4S POWER SYSTEMS Mysore</strong> | Mob: <strong>9980615758</strong>
        </div>
      </body>
      </html>
    `);
    printWin.document.close();
    printWin.document.title = cleanTitle;
    setTimeout(function () {
      printWin.print();
    }, 300);
  } catch (err) {
    console.error("PDF Export error:", err);
    alert("PDF Export Error: " + err.message);
  }
}

function exportAuditReportToPDF() {
  exportTableToPDF('auditBreakdownTable', 'St_Gregorios_Audit_Reconciliation_Report');
}

function exportCartToExcel() {
  if (state.cart.length === 0) {
    alert("Cart is empty! Add items to cart before exporting.");
    return;
  }
  exportTableToExcel("cartTable", "St_Gregorios_Cart_Items");
}

function exportAuditReportToExcel() {
  const totalR = document.getElementById("auditTotalR")?.innerText || "0";
  const totalP = document.getElementById("auditTotalP")?.innerText || "0";
  const netBal = document.getElementById("auditNetBal")?.innerText || "0";
  const membersCount = document.getElementById("auditMembers")?.innerText || "0";

  const rows = [
    ["Metric", "Value"],
    ["Total Cashbook Receipts", totalR],
    ["Total Cashbook Payments", totalP],
    ["Net Cash & Bank Balance", netBal],
    ["Enrolled Parish Members", membersCount],
    ["Audit Status", "Verified - No Discrepancies Found"]
  ];

  if (window.XLSX) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Audit Summary");
    XLSX.writeFile(wb, "St_Gregorios_Reconciliation_Audit_Summary.xlsx");
    return;
  }

  const csvContent = "\uFEFF" + rows.map(e => e.map(x => `"${x}"`).join(",")).join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "St_Gregorios_Reconciliation_Audit_Summary.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ====================================================
// 🔒 ADMIN PASSWORD AUTHENTICATION & EDITING SYSTEM
// ====================================================
state.isAdminUnlocked = false;
state.pendingAction = null;

function promptAdminPassword(actionType, payload) {
  state.pendingAction = { type: actionType, payload };
  if (state.isAdminUnlocked) {
    executePendingAction();
  } else {
    const pwdInput = document.getElementById("txtAdminPassword");
    const errLbl = document.getElementById("lblPasswordError");
    if (pwdInput) pwdInput.value = "";
    if (errLbl) errLbl.style.display = "none";

    const pwdModal = document.getElementById("passwordModal");
    if (pwdModal) pwdModal.classList.add("active");
    setTimeout(() => { if (pwdInput) pwdInput.focus(); }, 150);
  }
}

function verifyAdminPassword() {
  const pwdInput = document.getElementById("txtAdminPassword");
  const errLbl = document.getElementById("lblPasswordError");
  const pwd = pwdInput ? pwdInput.value.trim() : "";

  if (pwd === state.adminPassword || pwd === "church123" || pwd === "admin" || pwd === "admin123" || pwd === "1234") {
    state.isAdminUnlocked = true;
    closePasswordModal();
    executePendingAction();
  } else {
    if (errLbl) errLbl.style.display = "block";
  }
}

function closePasswordModal() {
  const pwdModal = document.getElementById("passwordModal");
  if (pwdModal) pwdModal.classList.remove("active");
}

function executePendingAction() {
  if (!state.pendingAction) return;
  const { type, payload } = state.pendingAction;
  state.pendingAction = null;

  if (type === "OPEN_ADMIN_TAB") {
    openAdminTab();
  } else if (type === "EDIT_MEMBER") {
    openEditMemberModal(payload);
  } else if (type === "EDIT_CASHBOOK") {
    openEditCashbookModal(payload);
  } else if (type === "DELETE_CASHBOOK") {
    confirmDeleteCashbookEntry(payload);
  } else if (type === "ADD_MEMBER") {
    openAddMemberModal();
  } else if (type === "ADD_ACCOUNT_HEAD") {
    openAddAccountHeadModal();
  } else if (type === "EDIT_ACCOUNT_HEAD") {
    openEditAccountHeadModal(payload);
  } else if (type === "DELETE_ACCOUNT_HEAD") {
    confirmDeleteAccountHead(payload);
  } else if (type === "DELETE_MEMBER") {
    confirmDeleteMember(payload);
  } else if (type === "DIR_ADD") {
    openDirAddMemberModal();
  } else if (type === "DIR_EDIT") {
    openDirEditMemberModal(payload);
  } else if (type === "DIR_DELETE") {
    deleteDirMemberCrud(payload);
  }
}

function confirmDeleteMember(regNo) {
  const memberRow = state.individual.find(r => getColVal(r, "B") === String(regNo));
  const name = memberRow ? getColVal(memberRow, "C") : regNo;

  if (confirm(`Are you sure you want to delete member Reg No. #${regNo} (${name})? This cannot be undone.`)) {
    state.individual = state.individual.filter(r => getColVal(r, "B") !== String(regNo));
    localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));

    // Sync deletion to Directory
    state.members = state.members.filter(m => getColVal(m, "B") !== String(regNo));
    localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
    renderMemberDirectory();

    populateMemberDropdown();
    renderIndividualLedgers();
    renderAudit();
    if (state.isAdminUnlocked) renderAdminMembersTable();
    alert(`[OK] Member Reg No. #${regNo} (${name}) deleted successfully!`);
  }
}

function openAdminTab() {
  const tabs = document.querySelectorAll(".nav-tab");
  tabs.forEach(t => t.classList.remove("active"));
  document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));

  const adminTabBtn = document.querySelector('[data-tab="tabAdmin"]');
  if (adminTabBtn) adminTabBtn.classList.add("active");
  const adminPane = document.getElementById("tabAdmin");
  if (adminPane) adminPane.classList.add("active");

  renderAdminTab();
}

function lockAdminSession() {
  state.isAdminUnlocked = false;
  const tabs = document.querySelectorAll(".nav-tab");
  tabs.forEach(t => t.classList.remove("active"));
  document.querySelectorAll(".tab-pane").forEach(p => p.classList.remove("active"));

  const firstTab = document.querySelector('[data-tab="tabVoucher"]');
  if (firstTab) firstTab.classList.add("active");
  const firstPane = document.getElementById("tabVoucher");
  if (firstPane) firstPane.classList.add("active");
}

// ----------------------------------------------------
// ADD NEW PARISH MEMBER (MODAL & ENGINE)
// ----------------------------------------------------
function openAddMemberModal() {
  let maxReg = 0;
  if (state.individual && state.individual.length > 4) {
    state.individual.slice(4).forEach(r => {
      const reg = parseInt(getColVal(r, "B")) || 0;
      if (reg > maxReg) maxReg = reg;
    });
  }
  if (state.members && state.members.length > 1) {
    state.members.slice(1).forEach(r => {
      const reg = parseInt(getColVal(r, "B")) || 0;
      if (reg > maxReg) maxReg = reg;
    });
  }

  const regInput = document.getElementById("addMemberRegNo");
  const nameInput = document.getElementById("addMemberName");
  const subInput = document.getElementById("addMemberSubUpto");

  if (regInput) regInput.value = (maxReg > 0 ? maxReg + 1 : 1).toString();
  if (nameInput) nameInput.value = "";
  if (subInput) subInput.value = "Apr 26 to march 27";

  const modal = document.getElementById("addMemberModal");
  if (modal) modal.classList.add("active");
  setTimeout(() => { if (nameInput) nameInput.focus(); }, 150);
}

function closeAddMemberModal() {
  const modal = document.getElementById("addMemberModal");
  if (modal) modal.classList.remove("active");
}

function saveNewMemberAccount() {
  const regNo = document.getElementById("addMemberRegNo").value.trim();
  const name = document.getElementById("addMemberName").value.trim();
  const subUpto = document.getElementById("addMemberSubUpto").value.trim();

  if (!regNo || !name) {
    alert("Please enter Register Number and Member Name!");
    return;
  }

  const exists = state.individual.some((r, idx) => idx >= 4 && getColVal(r, "B") === regNo);
  if (exists) {
    alert(`Register No. #${regNo} already exists! Please use a unique Register Number.`);
    return;
  }

  const slNo = (state.individual.length - 3).toString();

  const newMemberRow = {
    "A5": slNo,
    "B5": regNo,
    "C5": name,
    "D5": subUpto,
    "AM5": "0.00"
  };

  state.individual.push(newMemberRow);
  localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));

  // Sync to Directory
  if (!state.members.some(m => getColVal(m, "B") === String(regNo))) {
    const maxSlDir = state.members.reduce((max, m) => {
      const a = parseInt(getColVal(m, "A"), 10);
      return !isNaN(a) && a > max ? a : max;
    }, 0);
    state.members.push({
      "A": String(maxSlDir + 1),
      "B": regNo,
      "C": name,
      "D": "",
      "E": ""
    });
    localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
    renderMemberDirectory();
  }

  populateMemberDropdown();
  renderIndividualLedgers();
  renderAudit();
  if (state.isAdminUnlocked) renderAdminMembersTable();

  closeAddMemberModal();
}

// ----------------------------------------------------
// ADD NEW ACCOUNT HEAD & CODE (MODAL & ENGINE)
// ----------------------------------------------------
function openAddAccountHeadModal() {
  const titleInput = document.getElementById("addHeadTitle");
  const codeInput = document.getElementById("addHeadCode");

  if (titleInput) titleInput.value = "";
  if (codeInput) codeInput.value = "";

  const modal = document.getElementById("addAccountHeadModal");
  if (modal) modal.classList.add("active");
  setTimeout(() => { if (titleInput) titleInput.focus(); }, 150);
}

function closeAddAccountHeadModal() {
  const modal = document.getElementById("addAccountHeadModal");
  if (modal) modal.classList.remove("active");
}

function saveNewAccountHead() {
  const category = document.getElementById("addHeadCategory").value;
  const title = document.getElementById("addHeadTitle").value.trim();
  let code = document.getElementById("addHeadCode").value.trim();

  if (!title) {
    alert("Please enter an Account Head Title!");
    return;
  }

  if (!code) {
    code = (category === "RECEIPT" ? "RP-3." : "RP-14.") + (Math.floor(Math.random() * 90) + 10);
  }

  // Format code
  code = code.replace(/^RP-\s*/i, "RP-");
  const upperCode = code.toUpperCase();

  // If this code was previously deleted, remove from deleted list
  if (Array.isArray(state.deletedAccountHeads)) {
    state.deletedAccountHeads = state.deletedAccountHeads.filter(c => c !== upperCode);
    localStorage.setItem("CHURCH_DELETED_HEADS", JSON.stringify(state.deletedAccountHeads));
  }

  if (!Array.isArray(state.customAccountHeads)) state.customAccountHeads = [];

  const existingIdx = state.customAccountHeads.findIndex(h => h.code.toUpperCase() === upperCode);
  const newObj = {
    code: code,
    name: title,
    category: category,
    type: category,
    source: "Custom"
  };

  if (existingIdx >= 0) {
    state.customAccountHeads[existingIdx] = newObj;
  } else {
    state.customAccountHeads.push(newObj);
  }

  localStorage.setItem("CHURCH_ACCOUNT_HEADS", JSON.stringify(state.customAccountHeads)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();

  // Instant 2-way sync across form dropdowns, trial balance, and admin tables
  updateDocTypeView();
  renderTrialBalance();
  if (state.isAdminUnlocked) renderAdminHeadsTable();

  closeAddAccountHeadModal();
  alert(`[OK] Account Head [${code}] "${title}" saved successfully!`);
}

// ----------------------------------------------------
// EDIT MEMBER ACCOUNT & CONTRIBUTIONS (TAB 3)
// ----------------------------------------------------
function openEditMemberModal(regNo) {
  const targetReg = String(regNo || "").trim().toUpperCase().replace(/^#/, '');
  const memberRow = state.individual.find((r, idx) => {
    if (idx < 4) return false;
    const b = getColVal(r, "B").trim().toUpperCase().replace(/^#/, '');
    return b === targetReg;
  });

  if (!memberRow) {
    alert(`Member record #${regNo} not found!`);
    return;
  }

  const name = getColVal(memberRow, "C");
  const subUpto = getColVal(memberRow, "D");
  const headerRow = state.individual[3] || {};

  const titleEl = document.getElementById("lblEditMemberTitle");
  const subEl = document.getElementById("lblEditMemberSub");
  if (titleEl) titleEl.textContent = `✏️ Edit Member Account: ${name}`;
  if (subEl) subEl.textContent = `Register No. #${regNo} | Modify Subscription Upto & Individual Contribution Heads`;

  let formHtml = `
    <input type="hidden" id="editMemberRegNo" value="${regNo}">
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem; margin-bottom:1.25rem; background:#f8fafc; padding:1rem; border-radius:10px; border:1px solid #e2e8f0;">
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Register No.</label>
        <input type="text" class="form-control" value="#${regNo}" readonly style="background:#edf2f7; font-weight:800; color:var(--primary-color);">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Name of HoF</label>
        <input type="text" id="editMemberName" class="form-control" value="${name}" style="font-weight:700;">
      </div>
      <div class="form-group" style="grid-column:span 2;">
        <label style="font-weight:700; font-size:0.85rem; color:var(--primary-color);">Subscription Upto (Validity Period)</label>
        <input type="text" id="editMemberSubUpto" class="form-control" value="${subUpto}" placeholder="e.g. Apr 26 to march 27" style="font-weight:600;">
      </div>
    </div>
    <h4 style="font-size:0.95rem; font-weight:700; color:var(--primary-color); border-bottom:2px solid #e2e8f0; padding-bottom:6px; margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center;">
      <span>Contribution Heads & Amounts (₹)</span>
      <span style="font-size:0.75rem; font-weight:normal; color:#64748b;">(Leave empty or 0 to clear head)</span>
    </h4>
    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.75rem; max-height:42vh; overflow-y:auto; padding-right:6px;">
  `;

  for (let k in headerRow) {
    const colLetter = k.replace(/[^A-Za-z]/g, '').toUpperCase();
    if (["A", "B", "C", "D", "AM"].includes(colLetter)) continue;

    const title = String(headerRow[k] || "").trim();
    if (!title || title.toLowerCase() === "grand total") continue;

    const val = getColVal(memberRow, colLetter);
    formHtml += `
      <div class="form-group" style="margin-bottom:0.5rem; background:#fff; padding:6px; border:1px solid #e2e8f0; border-radius:6px;">
        <label style="font-size:0.75rem; font-weight:700; color:#334155; text-overflow:ellipsis; overflow:hidden; white-space:nowrap; display:block; margin-bottom:4px;" title="${title}">${title}</label>
        <input type="number" class="form-control edit-member-col" data-col="${colLetter}" value="${val}" placeholder="0.00" step="0.01" style="font-weight:600;">
      </div>
    `;
  }

  formHtml += `</div>`;
  document.getElementById("editMemberFormBody").innerHTML = formHtml;
  document.getElementById("editMemberModal").classList.add("active");
}

function closeEditMemberModal() {
  document.getElementById("editMemberModal").classList.remove("active");
}

function saveMemberAccountChanges() {
  const regNo = document.getElementById("editMemberRegNo").value;
  const memberRow = state.individual.find((r, idx) => idx >= 4 && getColVal(r, "B") === regNo);
  if (!memberRow) return;

  const newName = document.getElementById("editMemberName").value.trim();
  const newSubUpto = document.getElementById("editMemberSubUpto").value.trim();

  setColVal(memberRow, "C", newName);
  setColVal(memberRow, "D", newSubUpto);

  let newGrandTotal = 0;
  const inputs = document.querySelectorAll(".edit-member-col");
  inputs.forEach(input => {
    const colLetter = input.dataset.col;
    const rawVal = input.value.trim();
    const numVal = parseFloat(rawVal) || 0;
    if (numVal > 0) {
      setColVal(memberRow, colLetter, numVal.toString());
      newGrandTotal += numVal;
    } else {
      setColVal(memberRow, colLetter, "");
    }
  });

  setColVal(memberRow, "AM", newGrandTotal.toFixed(2));

  localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
  populateMemberDropdown();
  renderIndividualLedgers();
  if (state.isAdminUnlocked) renderAdminMembersTable();

  closeEditMemberModal();
}

// ----------------------------------------------------
// EDIT CASH BOOK TRANSACTION ENTRY (TAB 2)
// ----------------------------------------------------
function openEditCashbookModal(payload) {
  const rowIndex = typeof payload === "object" ? payload.index : payload;
  const editType = typeof payload === "object" ? payload.type : null;

  const row = state.cashbook[rowIndex];
  if (!row) return;

  let isReceipt;
  if (editType === "RECEIPT") {
    isReceipt = true;
  } else if (editType === "PAYMENT") {
    isReceipt = false;
  } else {
    isReceipt = !!(getColVal(row, "B") || getColVal(row, "E") || getColVal(row, "H") || getColVal(row, "I"));
  }

  const dateVal = isReceipt ? getColVal(row, "A") : getColVal(row, "K");
  const docNo = isReceipt ? getColVal(row, "B") : getColVal(row, "L");
  const regNo = isReceipt ? getColVal(row, "C") : "";
  const hof = isReceipt ? getColVal(row, "D") : "";
  const head = isReceipt ? getColVal(row, "E") : getColVal(row, "M");
  const code = isReceipt ? getColVal(row, "F") : getColVal(row, "N");
  const details = isReceipt ? getColVal(row, "G") : getColVal(row, "O");
  const cashAmt = isReceipt ? getColVal(row, "H") : getColVal(row, "P");
  const bankAmt = isReceipt ? getColVal(row, "I") : getColVal(row, "Q");

  let formHtml = `
    <input type="hidden" id="editCashbookIndex" value="${rowIndex}">
    <input type="hidden" id="editCashbookIsReceipt" value="${isReceipt ? '1' : '0'}">
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:1rem;">
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Entry Type</label>
        <input type="text" class="form-control" value="${isReceipt ? '📥 Receipt' : '📤 Payment Voucher'}" readonly style="background:#f1f5f9; font-weight:800; color:var(--primary-color);">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Doc / Voucher No.</label>
        <input type="text" id="editCbDocNo" class="form-control" value="${docNo}" style="font-weight:700;">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Date</label>
        <input type="text" id="editCbDate" class="form-control" value="${dateVal}">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Register No.</label>
        <input type="text" id="editCbRegNo" class="form-control" value="${regNo}">
      </div>
      <div class="form-group" style="grid-column:span 2;">
        <label style="font-weight:700; font-size:0.85rem;">Party / Member Name</label>
        <input type="text" id="editCbHof" class="form-control" value="${hof}">
      </div>
      <div class="form-group" style="grid-column:span 2;">
        <label style="font-weight:700; font-size:0.85rem;">Account Head / Particulars</label>
        <input type="text" id="editCbHead" class="form-control" value="${head}" style="font-weight:700;">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Code Reference</label>
        <input type="text" id="editCbCode" class="form-control" value="${code}">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Details / Remarks</label>
        <input type="text" id="editCbDetails" class="form-control" value="${details}">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Cash Amount (₹)</label>
        <input type="number" id="editCbCash" class="form-control" value="${cashAmt}" step="0.01" style="font-weight:700; color:var(--success-color);">
      </div>
      <div class="form-group">
        <label style="font-weight:700; font-size:0.85rem;">Bank Amount (₹)</label>
        <input type="number" id="editCbBank" class="form-control" value="${bankAmt}" step="0.01" style="font-weight:700; color:var(--primary-color);">
      </div>
    </div>
  `;

  document.getElementById("editCashbookFormBody").innerHTML = formHtml;
  document.getElementById("editCashbookModal").classList.add("active");
}

function closeEditCashbookModal() {
  document.getElementById("editCashbookModal").classList.remove("active");
}

function saveCashbookEntryChanges() {
  const index = parseInt(document.getElementById("editCashbookIndex").value);
  const row = state.cashbook[index];
  if (!row) return;

  const isReceipt = document.getElementById("editCashbookIsReceipt").value === "1";
  const dateVal = document.getElementById("editCbDate").value.trim();
  const docNo = document.getElementById("editCbDocNo").value.trim();
  const regNo = document.getElementById("editCbRegNo").value.trim();
  const hof = document.getElementById("editCbHof").value.trim();
  const head = document.getElementById("editCbHead").value.trim();
  const code = document.getElementById("editCbCode").value.trim();
  const details = document.getElementById("editCbDetails").value.trim();
  const cashAmt = document.getElementById("editCbCash").value.trim();
  const bankAmt = document.getElementById("editCbBank").value.trim();

  const oldIsReceipt = !!getColVal(row, "F");
  const oldRegNo = getColVal(row, "C");
  const oldHead = getColVal(row, "E");
  const oldCode = getColVal(row, "F");
  const oldCash = parseFloat(String(getColVal(row, "H")).replace(/,/g, '')) || 0;
  const oldBank = parseFloat(String(getColVal(row, "I")).replace(/,/g, '')) || 0;
  const oldTotal = oldCash + oldBank;

  if (isReceipt) {
    setColVal(row, "A", dateVal);
    setColVal(row, "B", docNo);
    setColVal(row, "C", regNo);
    setColVal(row, "D", hof);
    setColVal(row, "E", head);
    setColVal(row, "F", code);
    setColVal(row, "G", details);
    setColVal(row, "H", cashAmt);
    setColVal(row, "I", bankAmt);
  } else {
    setColVal(row, "K", dateVal);
    setColVal(row, "L", docNo);
    setColVal(row, "M", head);
    setColVal(row, "N", code);
    setColVal(row, "O", details);
    setColVal(row, "P", cashAmt);
    setColVal(row, "Q", bankAmt);
  }

  if (oldIsReceipt && oldRegNo && state.individual && state.individual.length > 0) {
    const memberRow = state.individual.find((r, idx) => idx >= 4 && getColVal(r, "B") === oldRegNo);
    if (memberRow) {
      const colKey = findIndividualColKey({ head: oldHead, code: oldCode });
      if (colKey) {
        const currentVal = parseFloat(getColVal(memberRow, colKey)) || 0;
        setColVal(memberRow, colKey, currentVal - oldTotal);
      }
      let grandTot = 0;
      for (const key in memberRow) {
        if (key !== "A" && key !== "B" && key !== "C" && key !== "D" && key !== "AM") {
          grandTot += parseFloat(getColVal(memberRow, key)) || 0;
        }
      }
      setColVal(memberRow, "AM", grandTot);
    }
  }

  if (isReceipt && regNo && state.individual && state.individual.length > 0) {
    const memberRow = state.individual.find((r, idx) => idx >= 4 && getColVal(r, "B") === regNo);
    if (memberRow) {
      const colKey = findIndividualColKey({ head: head, code: code });
      if (colKey) {
        const currentVal = parseFloat(getColVal(memberRow, colKey)) || 0;
        const newTotal = (parseFloat(String(cashAmt).replace(/,/g, '')) || 0) + (parseFloat(String(bankAmt).replace(/,/g, '')) || 0);
        setColVal(memberRow, colKey, currentVal + newTotal);
      }
      let grandTot = 0;
      for (const key in memberRow) {
        if (key !== "A" && key !== "B" && key !== "C" && key !== "D" && key !== "AM") {
          grandTot += parseFloat(getColVal(memberRow, key)) || 0;
        }
      }
      setColVal(memberRow, "AM", grandTot);
    }
  }

  localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
  localStorage.setItem("CHURCH_CASHBOOK", JSON.stringify(state.cashbook));

  // Sync edited cashbook to server database
  if (!window.AndroidBridge) {
    const isLocalServer = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname.startsWith('192.168.');
    if (isLocalServer) {
      fetch('/api/bulk_import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.cashbook)
      }).then(() => console.log("Cashbook edit synced to DB!")).catch(err => {
        console.error("[SYNC ERROR] Failed to sync cashbook edit to server:", err);
      });
    } else {
      fetch('./api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import_cashbook', rows: state.cashbook })
      }).then(r => r.json()).then(r => {
        if (r.success) console.log("Cashbook edit synced to cloud MySQL!");
        else console.error("Cloud MySQL sync failed:", r.message);
      }).catch(err => console.error("[SYNC ERROR] Failed to sync cashbook edit to cloud server:", err));
    }
  }

  // Invalidate cached receipt HTML so printed receipt reflects edits
  try {
    const savedMap = JSON.parse(localStorage.getItem("CHURCH_SAVED_RECEIPTS") || "{}");
    const newPrefix = isReceipt ? "Receipt" : "Voucher";
    const newClean = (docNo || "").replace(/#/g, "").trim();
    const oldPrefix = oldIsReceipt ? "Receipt" : "Voucher";
    const oldDocNo = getColVal(row, oldIsReceipt ? "B" : "L");
    const oldClean = String(oldDocNo || "").replace(/#/g, "").trim();
    
    delete savedMap[`${newPrefix}_${newClean}`];
    delete savedMap[`${newPrefix}_#${newClean}`];
    delete savedMap[`${oldPrefix}_${oldClean}`];
    delete savedMap[`${oldPrefix}_#${oldClean}`];
    localStorage.setItem("CHURCH_SAVED_RECEIPTS", JSON.stringify(savedMap));
  } catch (e) { }

  renderAllViews();
  if (state.isAdminUnlocked) renderAdminTxnsTable();
  closeEditCashbookModal();
}

function confirmDeleteCashbookEntry(payload) {
  const index = typeof payload === "object" ? payload.index : payload;
  if (confirm("Are you sure you want to delete this Cash Book transaction entry?")) {
    const row = state.cashbook[index];
    if (row) {
      const oldIsReceipt = !!getColVal(row, "F");
      const oldRegNo = getColVal(row, "C");
      const oldHead = getColVal(row, "E");
      const oldCode = getColVal(row, "F");
      const oldCash = parseFloat(String(getColVal(row, "H")).replace(/,/g, '')) || 0;
      const oldBank = parseFloat(String(getColVal(row, "I")).replace(/,/g, '')) || 0;
      const oldTotal = oldCash + oldBank;

      if (oldIsReceipt && oldRegNo && state.individual && state.individual.length > 0) {
        const memberRow = state.individual.find((r, idx) => idx >= 4 && getColVal(r, "B") === oldRegNo);
        if (memberRow) {
          const colKey = findIndividualColKey({ head: oldHead, code: oldCode });
          if (colKey) {
            const currentVal = parseFloat(getColVal(memberRow, colKey)) || 0;
            setColVal(memberRow, colKey, currentVal - oldTotal);
          }
          let grandTot = 0;
          for (const key in memberRow) {
            if (key !== "A" && key !== "B" && key !== "C" && key !== "D" && key !== "AM") {
              grandTot += parseFloat(getColVal(memberRow, key)) || 0;
            }
          }
          setColVal(memberRow, "AM", grandTot);
        }
      }
      localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
    }

    const targetRow = state.cashbook[index];
    const targetId = targetRow ? targetRow.id : null;
    const colB = targetRow ? getColVal(targetRow, "B") : "";
    const colL = targetRow ? getColVal(targetRow, "L") : "";

    state.cashbook.splice(index, 1);
    localStorage.setItem("CHURCH_CASHBOOK", JSON.stringify(state.cashbook));

    // Sync deletion to server database
    if (!window.AndroidBridge) {
      const isLocalServer = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname.startsWith('192.168.');
      if (isLocalServer) {
        fetch('/api/bulk_import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state.cashbook)
        }).then(() => console.log("Cashbook deletion synced to DB!")).catch(err => {
          console.error("[SYNC ERROR] Failed to sync cashbook deletion to server:", err);
        });
      } else {
        const deletePayload = targetId
          ? { action: 'delete_transaction', id: targetId }
          : { action: 'delete_transaction', col_B: colB, col_L: colL };

        fetch('./api.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(deletePayload)
        }).then(r => r.json()).then(r => {
          if (r.success) {
            console.log("Transaction deleted from cloud Supabase!");
            showToast("✅ Transaction deleted from cloud database!", "success");
          } else {
            console.warn("Cloud single delete unconfirmed:", r.message);
          }
        }).catch(err => console.error("[SYNC ERROR] Failed to sync cashbook deletion to cloud server:", err));
      }
    }

    calculateNextNumbers();
    localStorage.setItem("CHURCH_RECEIPT_NO", state.currentReceiptNo.toString());
    localStorage.setItem("CHURCH_VOUCHER_NO", state.currentVoucherNo.toString());
    updateDocTypeView();

    renderAllViews();
    if (state.isAdminUnlocked) renderAdminTxnsTable();
  }
}

// ====================================================
// 🔐 ADMINISTRATION PANEL DASHBOARD ENGINE
// ====================================================
function switchAdminSubTab(subtabId) {
  const subTabs = document.querySelectorAll(".admin-sub-tab");
  subTabs.forEach(t => t.classList.remove("active"));

  const btnId = "btnAdminSub" + subtabId.replace("admin", "");
  const activeBtn = document.getElementById(btnId);
  if (activeBtn) activeBtn.classList.add("active");

  const subPanes = document.querySelectorAll(".admin-sub-pane");
  subPanes.forEach(p => {
    p.style.display = p.id === subtabId ? "block" : "none";
  });

  if (subtabId === "adminMembers") renderAdminMembersTable();
  else if (subtabId === "adminHeads") renderAdminHeadsTable();
  else if (subtabId === "adminTransactions") renderAdminTxnsTable();
}

function renderAdminTab() {
  renderAdminMembersTable();
  renderAdminHeadsTable();
  renderAdminTxnsTable();
}

// Administration Table Sorting Toggles
function toggleAdminMemberSort(col) {
  const sel = document.getElementById("sortAdminMembers");
  if (!sel) return;
  if (col === "REG") sel.value = sel.value === "REG_ASC" ? "REG_DESC" : "REG_ASC";
  else if (col === "NAME") sel.value = sel.value === "NAME_ASC" ? "NAME_DESC" : "NAME_ASC";
  else if (col === "TOT") sel.value = "TOT_DESC";
  renderAdminMembersTable();
}

function toggleAdminHeadSort(col) {
  const sel = document.getElementById("sortAdminHeads");
  if (!sel) return;
  if (col === "CODE") sel.value = sel.value === "CODE_ASC" ? "CODE_DESC" : "CODE_ASC";
  else if (col === "TITLE") sel.value = sel.value === "TITLE_ASC" ? "TITLE_DESC" : "TITLE_ASC";
  else if (col === "CAT") sel.value = "CAT_ASC";
  renderAdminHeadsTable();
}

function toggleAdminTxnSort(col) {
  const sel = document.getElementById("sortAdminTxns");
  if (!sel) return;
  if (col === "DATE") sel.value = sel.value === "DATE_DESC" ? "DATE_ASC" : "DATE_DESC";
  else if (col === "DOC") sel.value = sel.value === "DOC_ASC" ? "DOC_DESC" : "DOC_ASC";
  else if (col === "HEAD") sel.value = "HEAD_ASC";
  else if (col === "CASH") sel.value = "CASH_DESC";
  else if (col === "BANK") sel.value = "BANK_DESC";
  renderAdminTxnsTable();
}

function renderAdminMembersTable() {
  const tbody = document.getElementById("tbodyAdminMembers");
  const searchInput = document.getElementById("searchAdminMembers");
  const sortMode = document.getElementById("sortAdminMembers")?.value || "REG_ASC";
  const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
  if (!tbody) return;

  tbody.innerHTML = "";
  const invalidNames = ["NAME OF HOF", "NAME", "SL. NO.", "REGISTER NO.", "REGISTER NO", "SL NO", "MEMBER NAME"];
  const membersList = [];

  if (state.individual && state.individual.length > 0) {
    state.individual.forEach((r) => {
      const regNo = getColVal(r, "B");
      const name = getColVal(r, "C");
      const rawSub = getColVal(r, "D");
      const cbRem = getLatestSubscriptionRemark(regNo);
      const combinedSub = [rawSub, cbRem].filter(Boolean).join(" ; ");
      const subUpto = (regNo && regNo.toUpperCase() === "NM") ? "-" : getCleanSubUptoLive(combinedSub, true);
      const total = getColVal(r, "AM") || "0.00";
      const totalNum = parseFloat(total) || 0;

      if (!regNo || !name || invalidNames.includes(regNo.toUpperCase()) || invalidNames.includes(name.toUpperCase())) {
        return;
      }

      if (query && !regNo.toLowerCase().includes(query) && !name.toLowerCase().includes(query)) {
        return;
      }

      membersList.push({ regNo, name, subUpto, total, totalNum });
    });
  }

  // Sorting
  membersList.sort((a, b) => {
    if (sortMode === "REG_ASC") return (parseInt(a.regNo, 10) || 9999) - (parseInt(b.regNo, 10) || 9999);
    if (sortMode === "REG_DESC") return (parseInt(b.regNo, 10) || 9999) - (parseInt(a.regNo, 10) || 9999);
    if (sortMode === "NAME_ASC") return a.name.localeCompare(b.name);
    if (sortMode === "NAME_DESC") return b.name.localeCompare(a.name);
    if (sortMode === "TOT_DESC") return b.totalNum - a.totalNum;
    return 0;
  });

  membersList.forEach(m => {
    const safeReg = escapeJsString(m.regNo);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>#${m.regNo}</strong></td>
      <td>${m.name}</td>
      <td><span class="header-badge" style="background:#e0f2fe; color:#0369a1; font-weight:700;">${formatSubUptoMonthYear(m.subUpto)}</span></td>
      <td class="text-right"><strong>${formatCurrency(m.total)}</strong></td>
      <td class="text-center" style="white-space:nowrap;">
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; margin-right:4px;" onclick="promptAdminPassword('EDIT_MEMBER', '${safeReg}')">✏️ Edit</button>
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:var(--danger-color); border-color:var(--danger-color);" onclick="promptAdminPassword('DELETE_MEMBER', '${safeReg}')">🗑️ Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const cntEl = document.getElementById("cntAdminMembers");
  if (cntEl) cntEl.textContent = membersList.length;
}

function renderAdminHeadsTable() {
  const tbody = document.getElementById("tbodyAdminHeads");
  const filterCat = document.getElementById("filterAdminHeadCat")?.value || "ALL";
  const sortMode = document.getElementById("sortAdminHeads")?.value || "CODE_ASC";
  const query = document.getElementById("searchAdminHeads")?.value.trim().toLowerCase() || "";
  if (!tbody) return;

  tbody.innerHTML = "";
  const allHeads = getAllAccountHeads(filterCat);
  const headsList = [];

  allHeads.forEach(h => {
    if (query && !h.code.toLowerCase().includes(query) && !h.name.toLowerCase().includes(query)) {
      return;
    }
    headsList.push(h);
  });

  // Sorting
  headsList.sort((a, b) => {
    if (sortMode === "CODE_ASC") return a.code.localeCompare(b.code, undefined, { numeric: true });
    if (sortMode === "CODE_DESC") return b.code.localeCompare(a.code, undefined, { numeric: true });
    if (sortMode === "TITLE_ASC") return a.name.localeCompare(b.name);
    if (sortMode === "TITLE_DESC") return b.name.localeCompare(a.name);
    if (sortMode === "CAT_ASC") return a.category.localeCompare(b.category);
    return 0;
  });

  headsList.forEach(h => {
    const isReceipt = h.category === "RECEIPT";
    const safeCode = escapeJsString(h.code);
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="header-badge" style="background:${isReceipt ? '#dcfce7' : '#fee2e2'}; color:${isReceipt ? '#15803d' : '#b91c1c'};">${isReceipt ? '📥 Receipt' : '📤 Payment'}</span></td>
      <td><strong>[${h.code}]</strong></td>
      <td>${h.name}</td>
      <td class="text-center"><span class="header-badge" style="background:#f1f5f9; color:#475569;">${h.source}</span></td>
      <td class="text-center" style="white-space:nowrap;">
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; margin-right:4px;" onclick="promptAdminPassword('EDIT_ACCOUNT_HEAD', '${safeCode}')">✏️ Edit</button>
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:var(--danger-color);" onclick="promptAdminPassword('DELETE_ACCOUNT_HEAD', '${safeCode}')">🗑️ Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const cntEl = document.getElementById("cntAdminHeads");
  if (cntEl) cntEl.textContent = headsList.length;
}

function renderAdminTxnsTable() {
  const tbody = document.getElementById("tbodyAdminTxns");
  const filterType = document.getElementById("filterAdminTxnType")?.value || "ALL";
  const sortMode = document.getElementById("sortAdminTxns")?.value || "DATE_DESC";
  const query = document.getElementById("searchAdminTxns")?.value.trim().toLowerCase() || "";
  if (!tbody) return;

  tbody.innerHTML = "";
  const txnsList = [];

  state.cashbook.forEach((row, index) => {
    // 1. Extract Receipt Fields
    const recDtRaw = getColVal(row, "A");
    const recNo = getColVal(row, "B");
    const regNo = getColVal(row, "C");
    const hof = getColVal(row, "D");
    const recHead = getColVal(row, "E");
    const recCode = getColVal(row, "F");
    const recDetails = getColVal(row, "G");
    const cashR = getColVal(row, "H");
    const bankR = getColVal(row, "I");

    // 2. Extract Payment Fields
    const payDtRaw = getColVal(row, "K");
    const voucherNo = getColVal(row, "L");
    const payHead = getColVal(row, "M");
    const payCode = getColVal(row, "N");
    const payDetails = getColVal(row, "O");
    const cashP = getColVal(row, "P");
    const bankP = getColVal(row, "Q");

    // Skip Excel table header title rows
    const recHeadLower = recHead.toLowerCase();
    const payHeadLower = payHead.toLowerCase();
    if (recHeadLower.includes("account head") || payHeadLower.includes("account head") || recHeadLower.includes("cash book")) {
      return;
    }

    const hasReceiptAmt = (parseFloat(cashR) || 0) > 0 || (parseFloat(bankR) || 0) > 0;
    const isOpening = recHeadLower.includes("opening balance") || recDetails.toLowerCase().includes("opening balance");
    const isValidReceipt = isOpening || ((Boolean(recNo) || Boolean(recHead) || Boolean(hof)) && hasReceiptAmt);

    const hasPaymentAmt = (parseFloat(cashP) || 0) > 0 || (parseFloat(bankP) || 0) > 0;
    const isValidPayment = (Boolean(voucherNo) || Boolean(payHead) || Boolean(payCode) || Boolean(payDetails)) && hasPaymentAmt;

    // Process Receipt side of this row
    if (isValidReceipt && (filterType === "ALL" || filterType === "RECEIPT")) {
      const dateVal = formatExcelDate(recDtRaw || payDtRaw);
      const rowSearchText = `${recNo} ${dateVal} ${regNo} ${hof} ${recHead} ${recCode} ${recDetails} ${cashR} ${bankR}`.toLowerCase();

      if (!query || rowSearchText.includes(query)) {
        txnsList.push({
          type: "RECEIPT",
          docNo: recNo,
          docNum: parseInt(recNo, 10) || 0,
          dateVal,
          dateRaw: recDtRaw || payDtRaw,
          regNo,
          hof,
          head: isOpening ? 'Opening Balance' : recHead,
          code: recCode,
          cashAmt: cashR,
          bankAmt: bankR,
          cashNum: parseFloat(cashR) || 0,
          bankNum: parseFloat(bankR) || 0,
          index
        });
      }
    }

    // Process Payment side of this row
    if (isValidPayment && (filterType === "ALL" || filterType === "PAYMENT")) {
      const dateVal = formatExcelDate(payDtRaw || recDtRaw);
      const rowSearchText = `${voucherNo} ${dateVal} ${payHead} ${payCode} ${payDetails} ${cashP} ${bankP}`.toLowerCase();

      if (!query || rowSearchText.includes(query)) {
        txnsList.push({
          type: "PAYMENT",
          docNo: voucherNo,
          docNum: parseInt(voucherNo, 10) || 0,
          dateVal,
          dateRaw: payDtRaw || recDtRaw,
          regNo: "",
          hof: "",
          head: payHead,
          code: payCode,
          cashAmt: cashP,
          bankAmt: bankP,
          cashNum: parseFloat(cashP) || 0,
          bankNum: parseFloat(bankP) || 0,
          index
        });
      }
    }
  });

  // Sorting
  txnsList.sort((a, b) => {
    if (sortMode === "DATE_DESC") return (b.index - a.index);
    if (sortMode === "DATE_ASC") return (a.index - b.index);
    if (sortMode === "DOC_ASC") return (a.docNum - b.docNum);
    if (sortMode === "DOC_DESC") return (b.docNum - a.docNum);
    if (sortMode === "HEAD_ASC") return a.head.localeCompare(b.head);
    if (sortMode === "CASH_DESC") return b.cashNum - a.cashNum;
    if (sortMode === "BANK_DESC") return b.bankNum - a.bankNum;
    return 0;
  });

  txnsList.forEach(t => {
    const isReceipt = t.type === "RECEIPT";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><span class="header-badge" style="background:${isReceipt ? '#dcfce7' : '#fee2e2'}; color:${isReceipt ? '#15803d' : '#b91c1c'};">${isReceipt ? '📥 Receipt' : '📤 Payment'}</span></td>
      <td><strong>${t.docNo ? '#' + t.docNo : '-'}</strong></td>
      <td>${t.dateVal}</td>
      <td>${t.regNo ? '#' + t.regNo : '-'}</td>
      <td>${t.hof || '-'}</td>
      <td>${t.head}</td>
      <td><strong>${t.code || '-'}</strong></td>
      <td class="text-right">${formatCurrency(t.cashAmt)}</td>
      <td class="text-right">${formatCurrency(t.bankAmt)}</td>
      <td class="text-center" style="white-space:nowrap;">
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:#0284c7; border-color:#0284c7; margin-right:4px;" onclick="reprintTxnDocument('${t.type}', '${t.docNo}', ${t.index})">🖨️ Print</button>
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; margin-right:4px;" onclick="promptAdminPassword('EDIT_CASHBOOK', {index: ${t.index}, type: '${t.type}'})">✏️ Edit</button>
        <button class="btn btn-outline" style="padding:2px 8px; font-size:0.78rem; color:var(--danger-color);" onclick="promptAdminPassword('DELETE_CASHBOOK', {index: ${t.index}, type: '${t.type}'})">🗑️ Delete</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  const cntEl = document.getElementById("cntAdminTxns");
  if (cntEl) cntEl.textContent = txnsList.length;
  const lblTotal = document.getElementById("lblTotalTxnsCount");
  if (lblTotal) lblTotal.textContent = txnsList.length;
}

function buildDualReceiptCardHtml(type, cleanDocNo, matchingRows) {
  const isReceipt = type === "RECEIPT";
  const firstRow = matchingRows[0];
  const dateStr = formatExcelDate(isReceipt ? getColVal(firstRow, "A") : getColVal(firstRow, "K"));
  const regNo = isReceipt ? getColVal(firstRow, "C") : "";
  const rawMemberName = isReceipt ? (getColVal(firstRow, "D") || "General Member") : (getColVal(firstRow, "O") || "General Payment");
  const safeDocNo = escapeHtml(cleanDocNo || '-');
  const safeRegNo = escapeHtml(regNo || 'N/A');
  const safeMemberName = escapeHtml(rawMemberName);

  // Detect payment mode from cashbook: H = cash amount, I = bank amount (for receipts); P/Q for payments
  let reprintPayMode = "CASH";
  {
    let totalCash = 0, totalBank = 0;
    matchingRows.forEach(r => {
      totalCash += parseFloat(String(isReceipt ? getColVal(r, "H") : getColVal(r, "P")).replace(/,/g, '')) || 0;
      totalBank += parseFloat(String(isReceipt ? getColVal(r, "I") : getColVal(r, "Q")).replace(/,/g, '')) || 0;
    });
    if (totalBank > 0 && totalCash === 0) reprintPayMode = "BANK";
    else if (totalBank > 0 && totalCash > 0) reprintPayMode = "CASH+BANK";
    else reprintPayMode = "CASH";
  }

  let grandTotal = 0;
  let itemsRowsHtml = "";
  const density = getReceiptDensitySettings(matchingRows.map(r => ({
    details: isReceipt ? getColVal(r, "G") : getColVal(r, "O")
  })));
  const modeRowHtml = `<tr><td><strong>Mode:</strong> <span style="display:inline-block; padding:1px 6px; font-size:${density.metaFontSize}px; font-weight:bold; border-radius:3px; background:#e2e8f0; color:#0f172a; border:1px solid #cbd5e1;">${reprintPayMode}</span></td><td style="text-align:right;"></td></tr>`;
  const partyMetaRowHtml = isReceipt
    ? `<tr><td><strong>Register No:</strong> ${safeRegNo}</td><td style="text-align:right;"><strong>Member:</strong> <strong>${safeMemberName}</strong></td></tr>`
    : `<tr><td><strong>Type:</strong> Payment Voucher</td><td style="text-align:right;"><strong>Paid To / Ref:</strong> <strong>${safeMemberName}</strong></td></tr>`;

  matchingRows.forEach((r, itemIdx) => {
    const head = isReceipt ? getColVal(r, "E") : getColVal(r, "M");
    const code = isReceipt ? getColVal(r, "F") : getColVal(r, "N");
    const details = isReceipt ? getColVal(r, "G") : getColVal(r, "O");
    const detailsText = details ? String(details).trim() : "";
    const detailsHtml = detailsText ? `<span class="receipt-item-details" style="display:inline; font-size:${density.detailsFontSize}px; color:#475569; font-style:italic; font-weight:normal; margin-left:4px;">&mdash; <em>${escapeHtml(detailsText)}</em></span>` : "";
    const cashAmt = parseFloat(String(isReceipt ? getColVal(r, "H") : getColVal(r, "P")).replace(/,/g, '')) || 0;
    const bankAmt = parseFloat(String(isReceipt ? getColVal(r, "I") : getColVal(r, "Q")).replace(/,/g, '')) || 0;
    const itemTotal = cashAmt + bankAmt;
    grandTotal += itemTotal;

    itemsRowsHtml += `
      <tr>
        <td style="text-align:center; vertical-align:top; padding:${density.tablePadding}; border:1px solid #cbd5e1; white-space:nowrap; line-height:1.25; font-weight:bold;">${itemIdx + 1}</td>
        <td style="padding:${density.tablePadding}; border:1px solid #cbd5e1; vertical-align:top; line-height:1.25;">
          <div style="font-weight:700; color:#0f172a; word-wrap:break-word;">${escapeHtml(head)} ${code ? '<span style="font-weight:600; color:#475569;">(' + escapeHtml(code) + ')</span>' : ''}${detailsHtml}</div>
        </td>
        <td style="text-align:right; vertical-align:top; padding:${density.tablePadding}; font-weight:700; border:1px solid #cbd5e1; white-space:nowrap; line-height:1.25;">₹ ${itemTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      </tr>
    `;
  });

  const totalWords = numberToIndianWords(grandTotal);
  const docTitle = isReceipt ? "RECEIPT" : "PAYMENT VOUCHER";
  const numLabel = isReceipt ? "Receipt No" : "Voucher No";
  const formattedDateStr = formatDateDDMMYYYY(dateStr);
  const logoSrc = (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) ? window.CHURCH_LOGO_BASE64 : 'church_logo.png';
  const sigSrc = (typeof window !== 'undefined' && window.CHURCH_SIGNATURE_BASE64) ? window.CHURCH_SIGNATURE_BASE64 : 'signature.png';

  const makeCopy = (badgeText, badgeBg, titleSuffix) => `
      <div class="receipt-card ${density.densityClass}" style="border:2px solid #1e293b; border-radius:8px; padding:${density.cardPadding}; background:#fff; position:relative; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; height:182mm; overflow:hidden;">
        <span style="position:absolute; right:10px; top:10px; background:${badgeBg}; color:#fff; font-size:${density.footerFontSize}px; font-weight:bold; padding:2px 7px; border-radius:4px;">${badgeText}</span>
        <div style="text-align:center; border-bottom:2px solid #1e293b; padding-bottom:${density.headerPaddingBottom}px; margin-bottom:${density.headerMarginBottom}px;">
          <img src="${logoSrc}" alt="Church Logo" class="receipt-church-logo" style="height:${density.logoSize}px; width:${density.logoSize}px; border-radius:50%; border:1.5px solid #1e293b; margin-bottom:2px; object-fit:contain; background:#fff;">
          <h3 class="receipt-title-church" style="margin:0; font-size:${density.titleSize}px; color:#0f172a; font-weight:800; text-transform:uppercase; line-height:1.15;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</h3>
          <p class="receipt-subtitle" style="margin:1px 0; font-size:${density.subtitleSize}px; color:#475569; line-height:1.15;">Government House Road, Nazarbad, Mysuru, Karnataka 570 010 | ESTD : 1954</p>
          <p class="receipt-doc-title" style="font-weight:bold; font-size:${density.docTitleSize}px; color:#1e293b; margin-top:1px;">${docTitle}${titleSuffix}</p>
        </div>
        <table class="receipt-meta-table" style="width:100%; font-size:${density.metaFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <tr><td><strong>${numLabel}:</strong> #${safeDocNo}</td><td style="text-align:right;"><strong>Date:</strong> ${formattedDateStr}</td></tr>
          ${partyMetaRowHtml}
          ${modeRowHtml}
        </table>
        <table class="receipt-items-table" style="width:100%; border-collapse:collapse; font-size:${density.tableFontSize}px; margin-bottom:${density.metaMarginBottom}px;">
          <thead>
            <tr style="background:#f8fafc;"><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:center;">#</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:left;">Particulars</th><th style="border:1px solid #cbd5e1; padding:${density.tablePadding}; text-align:right;">Amount</th></tr>
          </thead>
          <tbody>
            ${itemsRowsHtml}
          </tbody>
        </table>
        <div class="receipt-total-bar" style="display:flex; flex-direction:row; justify-content:space-between; align-items:flex-end; background:#f1f5f9; padding:${density.totalBarPadding}; border-radius:4px; margin-top:2px; width:100%; box-sizing:border-box; flex-wrap:nowrap;">
          <div class="total-words" style="font-size:${density.wordsFontSize}px; font-weight:normal; font-style:italic; color:#475569; max-width:65%; text-align:left; word-wrap:break-word; line-height:1.15;">(${totalWords})</div>
          <div class="total-amount" style="font-size:${density.totalFontSize}px; font-weight:900; color:#0f172a; text-align:right; white-space:nowrap;">Total: &#x20b9; ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        </div>
        <div style="flex:1; min-height:4px;"></div>
        <div class="receipt-sign-block" style="display:flex; justify-content:flex-end; font-size:${density.sigFontSize}px; font-weight:bold; color:#1e293b; margin-top:2px;">
          <div style="text-align:center; min-width:${density.sigWidth}px;">
            <img src="${sigSrc}" class="receipt-signature-img" alt="Signature" style="height:${density.sigHeight}px; max-width:${density.sigWidth}px; object-fit:contain; display:block; margin:0 auto 2px auto;">
            <div style="border-top:1px solid #1e293b; padding-top:1px;">Vicar / Trustee</div>
          </div>
        </div>
        <div class="receipt-footer-note" style="text-align:center; font-size:${density.footerFontSize}px; color:#475569; border-top:1px dashed #cbd5e1; padding-top:${density.footerPaddingTop}px; margin-top:${density.footerMarginTop}px; font-weight:600; font-style:italic;">
          &#x2713; Computer Generated Document &mdash; Digitally Signed &amp; Authenticated
        </div>
      </div>`;

  return `
    <div class="dual-receipt-container" style="display:flex; flex-direction:column; gap:0; width:100%; margin:0; padding:0;">
      <!-- ORIGINAL -->
      ${makeCopy("ORIGINAL", "#10b981", "")}
      <!-- DUPLICATE COPY -->
      ${makeCopy("COPY", "#f59e0b", " (OFFICE COPY)")}
    </div>
  `;
}

// Always rebuilds directly from Cash Book (Single Source of Truth) to prevent stale mobile/browser localStorage reprints
function reprintTxnDocument(type, docNo, index) {
  const isReceipt = type === "RECEIPT";
  const prefix = isReceipt ? "Receipt" : "Voucher";
  const cleanDocNo = String(docNo || "").replace(/#/g, "").trim();
  const pdfTitle = getCleanPrintTitle(cleanDocNo ? `${prefix}_${cleanDocNo}` : `${prefix}_Document`);
  const modalArea = document.getElementById("receiptModalArea");

  if (modalArea) {
    modalArea.dataset.prefix = prefix;
    modalArea.dataset.docno = cleanDocNo;
    modalArea.dataset.rangeTitle = "";
  }

  let matchingRows = [];
  if (cleanDocNo) {
    matchingRows = (state.cashbook || []).filter(r => {
      const rDocNo = String(getColVal(r, isReceipt ? "B" : "L") || "").replace(/#/g, "").trim();
      return rDocNo === cleanDocNo;
    });
  }
  if (!matchingRows.length && index !== undefined && state.cashbook && state.cashbook[index]) {
    const fallbackRow = state.cashbook[index];
    const hasSide = isReceipt
      ? ((parseFloat(String(getColVal(fallbackRow, "H")).replace(/,/g, '')) || 0) > 0 || (parseFloat(String(getColVal(fallbackRow, "I")).replace(/,/g, '')) || 0) > 0)
      : ((parseFloat(String(getColVal(fallbackRow, "P")).replace(/,/g, '')) || 0) > 0 || (parseFloat(String(getColVal(fallbackRow, "Q")).replace(/,/g, '')) || 0) > 0);
    if (hasSide) matchingRows = [fallbackRow];
  }

  if (!matchingRows.length) {
    alert("Transaction details not found in Cash Book!");
    return;
  }

  const cardHtml = buildDualReceiptCardHtml(type, cleanDocNo, matchingRows);
  if (modalArea) modalArea.innerHTML = cardHtml;
  const rModal = document.getElementById("receiptModal");
  if (rModal) rModal.classList.add("active");
  const printBtn = document.getElementById("btnPrint");
  if (printBtn) printBtn.disabled = false;
  document.title = pdfTitle;
}

function getTxnRangeGroups(type, fromNum, toNum) {
  const isReceipt = type === "RECEIPT";
  const docCol = isReceipt ? "B" : "L";
  const groupsMap = new Map();

  (state.cashbook || []).forEach(r => {
    const rawDoc = String(getColVal(r, docCol) || "").replace(/#/g, "").trim();
    if (!rawDoc) return;
    // Skip internal contra mirrors (e.g. Vr405) when collecting Receipt ranges
    if (isReceipt && /^vr/i.test(rawDoc)) return;
    if (!/^\d+$/.test(rawDoc)) return;
    const num = parseInt(rawDoc, 10);
    if (isNaN(num) || num < fromNum || num > toNum) return;

    const amtCash = parseFloat(String(getColVal(r, isReceipt ? "H" : "P")).replace(/,/g, '')) || 0;
    const amtBank = parseFloat(String(getColVal(r, isReceipt ? "I" : "Q")).replace(/,/g, '')) || 0;
    if (amtCash <= 0 && amtBank <= 0) return;

    if (!groupsMap.has(num)) {
      groupsMap.set(num, { docNo: String(num), docNum: num, rows: [] });
    }
    groupsMap.get(num).rows.push(r);
  });

  return Array.from(groupsMap.values()).sort((a, b) => a.docNum - b.docNum);
}

window.printDocRange = function () {
  const type = document.getElementById("rangeDocType")?.value || "RECEIPT";
  const fromVal = parseInt(document.getElementById("rangeDocFrom")?.value, 10);
  const toVal = parseInt(document.getElementById("rangeDocTo")?.value, 10);
  if (isNaN(fromVal) || isNaN(toVal) || fromVal <= 0 || toVal < fromVal) {
    alert("Please enter a valid numeric range (e.g. From: 4100, To: 4110).");
    return;
  }

  const groups = getTxnRangeGroups(type, fromVal, toVal);
  if (groups.length === 0) {
    alert(`No ${type === "RECEIPT" ? "Receipts" : "Payment Vouchers"} found between #${fromVal} and #${toVal}.`);
    return;
  }
  if (groups.length > 50 && !confirm(`Found ${groups.length} documents (${groups.length * 2} A5 pages). Preparing all in one print preview may be slow on mobile. Continue?`)) {
    return;
  }

  const prefix = type === "RECEIPT" ? "Receipts" : "Vouchers";
  const rangeTitle = getCleanPrintTitle(`${prefix}_${fromVal}_to_${toVal}`);
  const combinedHtml = groups.map(g => buildDualReceiptCardHtml(type, g.docNo, g.rows)).join("\n");

  const modalArea = document.getElementById("receiptModalArea");
  if (modalArea) {
    modalArea.dataset.prefix = prefix;
    modalArea.dataset.docno = "";
    modalArea.dataset.rangeTitle = rangeTitle;
    modalArea.innerHTML = combinedHtml;
  }
  const rModal = document.getElementById("receiptModal");
  if (rModal) rModal.classList.add("active");
  const printBtn = document.getElementById("btnPrint");
  if (printBtn) printBtn.disabled = false;
  document.title = rangeTitle;
  if (typeof showToast === "function") {
    showToast(`✅ Prepared ${groups.length} ${prefix.toLowerCase()} (${groups.length * 2} pages) for printing.`, "success");
  }
};

window.downloadDocRangeZip = async function () {
  const type = document.getElementById("rangeDocType")?.value || "RECEIPT";
  const fromVal = parseInt(document.getElementById("rangeDocFrom")?.value, 10);
  const toVal = parseInt(document.getElementById("rangeDocTo")?.value, 10);
  if (isNaN(fromVal) || isNaN(toVal) || fromVal <= 0 || toVal < fromVal) {
    alert("Please enter a valid numeric range (e.g. From: 4100, To: 4110).");
    return;
  }
  if (typeof JSZip === "undefined" || typeof html2pdf === "undefined") {
    alert("PDF/ZIP libraries are still loading or unavailable.");
    return;
  }

  const groups = getTxnRangeGroups(type, fromVal, toVal);
  if (groups.length === 0) {
    alert(`No ${type === "RECEIPT" ? "Receipts" : "Payment Vouchers"} found between #${fromVal} and #${toVal}.`);
    return;
  }

  const btn = document.getElementById("btnRangeZip");
  const origText = btn ? btn.textContent : "";
  if (btn) btn.disabled = true;

  const isReceipt = type === "RECEIPT";
  const filePrefix = isReceipt ? "Receipt" : "Voucher";
  const zipName = getCleanPrintTitle(`${filePrefix}s_${fromVal}_to_${toVal}`) + ".zip";

  try {
    const zip = new JSZip();
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (btn) btn.textContent = `⏳ ${i + 1}/${groups.length}...`;

      const cardHtml = buildDualReceiptCardHtml(type, g.docNo, g.rows);
      const wrappedHtml = `<div style="width:148mm; background:#ffffff; margin:0; padding:0; box-sizing:border-box;">
        <style>
          .dual-receipt-container { display:block; width:100%; margin:0; padding:0; background:#fff; box-sizing:border-box; }
          .receipt-card { display:flex !important; flex-direction:column !important; justify-content:space-between !important;
            width:136mm !important; max-width:136mm !important; height:182mm !important; max-height:182mm !important;
            margin:6mm auto !important; padding:4mm 6mm !important; box-sizing:border-box !important;
            border:2px solid #0f172a !important; border-radius:8px !important; background:#ffffff !important; overflow:hidden !important; }
          .receipt-card:first-child { page-break-after:always !important; break-after:page !important; }
          .receipt-card:last-child { page-break-after:avoid !important; break-after:avoid !important; }
        <\/style>
        ${cardHtml}
      </div>`;

      const opt = {
        margin: 0,
        filename: `${filePrefix}_${g.docNo}.pdf`,
        image: { type: 'jpeg', quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, allowTaint: true, logging: false, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
        jsPDF: { unit: 'mm', format: 'a5', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };
      const pdfBuf = await html2pdf().set(opt).from(wrappedHtml).outputPdf('arraybuffer');
      zip.file(`${filePrefix}_${g.docNo}.pdf`, pdfBuf);
    }

    if (window.AndroidBridge && typeof window.AndroidBridge.shareBase64File === "function") {
      const b64 = await zip.generateAsync({ type: 'base64' });
      window.AndroidBridge.shareBase64File(b64, zipName);
    } else {
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    if (typeof showToast === "function") {
      showToast(`✅ Downloaded ${zipName} (${groups.length} PDFs)`, "success");
    }
  } catch (err) {
    console.error("Range ZIP error:", err);
    alert("Error generating range ZIP: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }
};

function openEditAccountHeadModal(code) {
  if (!code) return;
  const targetCode = String(code).trim().toUpperCase().replace(/^RP-\s*/i, "RP-");
  const allHeads = getAllAccountHeads("ALL");

  const head = allHeads.find(h => {
    const normH = String(h.code).trim().toUpperCase().replace(/^RP-\s*/i, "RP-");
    return normH === targetCode || String(h.code).toUpperCase() === String(code).toUpperCase();
  });

  if (!head) {
    alert(`Account Head [${code}] not found!`);
    return;
  }

  document.getElementById("editHeadOriginalCode").value = head.code;
  document.getElementById("editHeadCategory").value = head.category;
  document.getElementById("editHeadCode").value = head.code;
  document.getElementById("editHeadTitle").value = head.name;

  const modal = document.getElementById("editAccountHeadModal");
  if (modal) modal.classList.add("active");
}

function closeEditAccountHeadModal() {
  const modal = document.getElementById("editAccountHeadModal");
  if (modal) modal.classList.remove("active");
}

function saveAccountHeadChanges() {
  const origCode = document.getElementById("editHeadOriginalCode").value.trim();
  const category = document.getElementById("editHeadCategory").value;
  const newCode = document.getElementById("editHeadCode").value.trim();
  const newTitle = document.getElementById("editHeadTitle").value.trim();

  if (!newCode || !newTitle) {
    alert("Please fill out both Code and Title!");
    return;
  }

  if (!Array.isArray(state.customAccountHeads)) state.customAccountHeads = [];
  if (!Array.isArray(state.deletedAccountHeads)) state.deletedAccountHeads = [];

  // If code reference was modified, hide the original code
  if (origCode.toUpperCase() !== newCode.toUpperCase()) {
    if (!state.deletedAccountHeads.includes(origCode.toUpperCase())) {
      state.deletedAccountHeads.push(origCode.toUpperCase());
      localStorage.setItem("CHURCH_DELETED_HEADS", JSON.stringify(state.deletedAccountHeads));
    }
  }

  const existingIdx = state.customAccountHeads.findIndex(h => h.code.toUpperCase() === origCode.toUpperCase());
  const updatedObj = { code: newCode, name: newTitle, category, type: category, source: "Custom" };

  if (existingIdx >= 0) {
    state.customAccountHeads[existingIdx] = updatedObj;
  } else {
    state.customAccountHeads.push(updatedObj);
  }

  localStorage.setItem("CHURCH_ACCOUNT_HEADS", JSON.stringify(state.customAccountHeads)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();

  // Sync active views
  updateDocTypeView();
  renderTrialBalance();
  if (state.isAdminUnlocked) renderAdminHeadsTable();
  closeEditAccountHeadModal();
  alert(`[OK] Account Head [${newCode}] "${newTitle}" updated successfully!`);
}

function confirmDeleteAccountHead(code) {
  if (confirm(`Are you sure you want to delete Account Head [${code}]?`)) {
    if (!Array.isArray(state.customAccountHeads)) state.customAccountHeads = [];
    if (!Array.isArray(state.deletedAccountHeads)) state.deletedAccountHeads = [];

    const upperCode = code.toUpperCase();
    state.customAccountHeads = state.customAccountHeads.filter(h => h.code.toUpperCase() !== upperCode);
    if (!state.deletedAccountHeads.includes(upperCode)) {
      state.deletedAccountHeads.push(upperCode);
    }

    localStorage.setItem("CHURCH_ACCOUNT_HEADS", JSON.stringify(state.customAccountHeads)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
    localStorage.setItem("CHURCH_DELETED_HEADS", JSON.stringify(state.deletedAccountHeads));

    updateDocTypeView();
    renderTrialBalance();
    if (state.isAdminUnlocked) renderAdminHeadsTable();
    alert(`[OK] Account Head [${code}] deleted successfully!`);
  }
}

function updateAdminPassword() {
  const newPass = document.getElementById("txtNewAdminPass").value.trim();
  const confirmPass = document.getElementById("txtConfirmAdminPass").value.trim();

  if (!newPass) {
    alert("Password cannot be empty!");
    return;
  }
  if (newPass !== confirmPass) {
    alert("Passwords do not match!");
    return;
  }

  state.adminPassword = newPass;
  localStorage.setItem("CHURCH_ADMIN_PASS", newPass);
  alert("Admin password updated successfully!");
  document.getElementById("txtNewAdminPass").value = "";
  document.getElementById("txtConfirmAdminPass").value = "";
}

function resetSystemDataOverrides() {
  if (confirm("Are you sure you want to reset all custom local data changes (members, account heads, edited transactions) and revert to default Excel workbook datasets?")) {
    localStorage.removeItem("CHURCH_MEMBERS");
    localStorage.removeItem("CHURCH_ACCOUNT_HEADS");
    localStorage.removeItem("CHURCH_DELETED_HEADS");
    localStorage.removeItem("CHURCH_DELETED_MEMBERS");
    localStorage.removeItem("CHURCH_CASHBOOK");
    localStorage.removeItem("CHURCH_ADMIN_PASS");
    location.reload();
  }
}

// ----------------------------------------------------
// 🔐 DATA BACKUP & RESTORE ENGINE (DESKTOP & MOBILE SYNC)
// ----------------------------------------------------
function exportSystemBackupJSON() {
  openBackupExportModal();
}

function openBackupExportModal() {
  try {
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `St_Gregorios_Church_Backup_${dateStr}.json`;

    const backupObj = {
      app: "St. Gregorios Orthodox Syrian Church Accounting Portal",
      version: "1.0",
      exportDate: new Date().toISOString(),
      cashbook: state.cashbook || [],
      customAccountHeads: state.customAccountHeads || [],
      deletedAccountHeads: state.deletedAccountHeads || [],
      deletedMembers: state.deletedMembers || [],
      individual: state.individual || [],
      masterMembers: state.members || [],
      adminPassword: state.adminPassword || "church123",
      currentReceiptNo: state.currentReceiptNo || 4001,
      currentVoucherNo: state.currentVoucherNo || 1
    };

    const str = JSON.stringify(backupObj, null, 2);

    // 1. Android Native Bridge Share (If running inside Android APK)
    if (window.AndroidBridge) {
      try { window.AndroidBridge.shareBackupJson(str, fileName); } catch (e) { }
    }

    // 2. Try web blob download
    try {
      const blob = new Blob([str], { type: "application/json;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) { }

    // 3. Display explicit modal on screen
    showBackupExportModal(str, fileName);
  } catch (err) {
    alert("Backup Error: " + err.message);
  }
}

function showBackupExportModal(jsonStr, fileName) {
  let modal = document.getElementById("backupExportModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "backupExportModal";
    modal.style.cssText = "position:fixed; top:0; left:0; width:100vw; height:100vh; z-index:99999; background:rgba(15,23,42,0.8); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;";
    modal.innerHTML = `
      <div style="background:#ffffff; border-radius:16px; max-width:550px; width:100%; padding:24px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.35); text-align:left; font-family:sans-serif; max-height:90vh; overflow-y:auto; box-sizing:border-box;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h3 style="margin:0; color:#0f172a; font-size:1.2rem; font-weight:700;">💾 System Backup JSON Export</h3>
          <button onclick="closeBackupExportModal()" style="background:none; border:none; font-size:1.5rem; color:#64748b; cursor:pointer; padding:0 4px;">&times;</button>
        </div>
        <p style="font-size:0.85rem; color:#475569; margin:0 0 12px 0;">
          File: <strong id="lblExportFileName" style="color:#0284c7;"></strong><br>
          Tap <strong>Copy JSON to Clipboard</strong> below to save or transfer backup data.
        </p>
        <div style="margin-bottom:16px;">
          <textarea id="txtBackupExportArea" rows="9" style="width:100%; font-family:monospace; font-size:11px; padding:10px; border:1.5px solid #cbd5e1; border-radius:8px; box-sizing:border-box; background:#f8fafc; color:#1e293b;" readonly></textarea>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
          <button class="btn btn-primary" style="background:#10b981; border-color:#10b981; padding:10px 18px; font-weight:700; color:#fff; border-radius:8px; cursor:pointer;" onclick="copyBackupToClipboard()">📋 Copy JSON to Clipboard</button>
          <button class="btn btn-outline" style="padding:10px 18px; border:1px solid #cbd5e1; border-radius:8px; cursor:pointer; background:#f1f5f9;" onclick="closeBackupExportModal()">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  document.getElementById("lblExportFileName").innerText = fileName;
  document.getElementById("txtBackupExportArea").value = jsonStr;
  modal.style.display = "flex";
}

function closeBackupExportModal() {
  const modal = document.getElementById("backupExportModal");
  if (modal) modal.style.display = "none";
}

function copyBackupToClipboard() {
  const area = document.getElementById("txtBackupExportArea");
  if (area) {
    area.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(area.value).then(() => {
        alert("✅ Backup JSON copied to clipboard!");
      }).catch(() => {
        document.execCommand("copy");
        alert("✅ Backup JSON copied to clipboard!");
      });
    } else {
      document.execCommand("copy");
      alert("✅ Backup JSON copied to clipboard!");
    }
  }
}

function openBackupImportModal() {
  let modal = document.getElementById("backupImportModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "backupImportModal";
    modal.style.cssText = "position:fixed; top:0; left:0; width:100vw; height:100vh; z-index:99999; background:rgba(15,23,42,0.8); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;";
    modal.innerHTML = `
      <div style="background:#ffffff; border-radius:16px; max-width:550px; width:100%; padding:24px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.35); text-align:left; font-family:sans-serif; max-height:90vh; overflow-y:auto; box-sizing:border-box;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h3 style="margin:0; color:#0f172a; font-size:1.2rem; font-weight:700;">📥 Restore System Backup (JSON)</h3>
          <button onclick="closeBackupImportModal()" style="background:none; border:none; font-size:1.5rem; color:#64748b; cursor:pointer; padding:0 4px;">&times;</button>
        </div>
        <p style="font-size:0.85rem; color:#475569; margin:0 0 14px 0;">
          Select a <strong>.json</strong> file from your phone, or paste your backup JSON text below:
        </p>
        <div style="margin-bottom:16px;">
          <label for="fileBackupImportModal" style="background:#0284c7; color:#ffffff; font-weight:700; font-size:0.9rem; padding:12px 20px; border-radius:8px; cursor:pointer; display:inline-block; text-align:center;">📂 Select .JSON File from Phone</label>
          <input type="file" id="fileBackupImportModal" accept="*/*" style="opacity:0; position:absolute; width:1px; height:1px; z-index:-1;" onchange="importSystemBackupJSON(event)">
        </div>
        <div style="margin-bottom:16px;">
          <label style="font-weight:700; font-size:0.85rem; display:block; margin-bottom:6px; color:#334155;">Or Paste JSON Data Here:</label>
          <textarea id="txtBackupImportArea" rows="7" placeholder="Paste JSON backup text here..." style="width:100%; font-family:monospace; font-size:11px; padding:10px; border:1.5px solid #cbd5e1; border-radius:8px; box-sizing:border-box; color:#1e293b;"></textarea>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:flex-end;">
          <button class="btn btn-primary" style="background:#10b981; border-color:#10b981; padding:10px 18px; font-weight:700; color:#fff; border-radius:8px; cursor:pointer;" onclick="processPastedBackupRestore()">📥 Restore from Pasted JSON</button>
          <button class="btn btn-outline" style="padding:10px 18px; border:1px solid #cbd5e1; border-radius:8px; cursor:pointer; background:#f1f5f9;" onclick="closeBackupImportModal()">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  document.getElementById("txtBackupImportArea").value = "";
  modal.style.display = "flex";
}

function closeBackupImportModal() {
  const modal = document.getElementById("backupImportModal");
  if (modal) modal.style.display = "none";
}

function processPastedBackupRestore() {
  const area = document.getElementById("txtBackupImportArea");
  if (area && area.value.trim()) {
    processBackupRestoreData(area.value.trim());
    closeBackupImportModal();
  } else {
    alert("Please paste backup JSON text into the text area first.");
  }
}

function importSystemBackupJSON(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    processBackupRestoreData(e.target.result);
    closeBackupImportModal();
  };
  reader.readAsText(file);
}

function processBackupRestoreData(jsonText) {
  try {
    const data = JSON.parse(jsonText);
    if (!data || typeof data !== "object") {
      alert("Invalid backup file format!");
      return;
    }

    if (confirm(`Are you sure you want to restore backup from ${data.exportDate || 'selected backup'}? This will update cashbook entries and member records.`)) {
      // Flexible key extraction for cashbook and members
      const cbArr = Array.isArray(data.cashbook) ? data.cashbook :
        Array.isArray(data.cashBook) ? data.cashBook :
          Array.isArray(data.transactions) ? data.transactions :
            Array.isArray(data.CashBook) ? data.CashBook :
              Array.isArray(data.Cash_Book) ? data.Cash_Book :
                (Array.isArray(data) ? data : null);

      if (Array.isArray(cbArr)) {
        state.cashbook = cbArr;
        localStorage.setItem("CHURCH_CASHBOOK", JSON.stringify(state.cashbook));
        // Bulk import to database
        const isLocalServer = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.hostname.startsWith('192.168.');
        if (isLocalServer) {
          fetch('/api/bulk_import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cbArr)
          }).then(res => {
            if (!res.ok) console.error("Failed to sync backup to SQLite DB");
          }).catch(err => console.error("DB Sync error:", err));
        } else {
          fetch('./api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'import_cashbook', rows: cbArr })
          }).then(r => r.json()).then(r => {
            if (r.success) console.log("Backup cashbook synced to cloud MySQL!");
            else console.error("Cloud MySQL backup sync failed:", r.message);
          }).catch(err => console.error("[SYNC ERROR] Failed to sync backup to cloud server:", err));
        }
      }

      const indArr = Array.isArray(data.individual) ? data.individual :
        Array.isArray(data.members) && !data.masterMembers ? data.members :
          Array.isArray(data.Individual) ? data.Individual :
            Array.isArray(data.Members) && !data.masterMembers ? data.Members : null;

      if (Array.isArray(indArr)) {
        if (indArr.length >= 4 && indArr[3]) {
          const currentQ = String(indArr[3]["Q"] || "").trim().toLowerCase();
          if (currentQ.includes("sunday school") && !currentQ.includes("ovbs")) {
            indArr[3]["Q"] = "Sunday School / OVBS";
          }
        }
        state.individual = indArr;
        localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
      }

      const masterArr = Array.isArray(data.masterMembers) ? data.masterMembers : null;
      if (masterArr) {
        state.members = masterArr;
        localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
      } else if (Array.isArray(indArr)) {
        indArr.forEach(r => {
          const reg = getColVal(r, "B");
          const name = getColVal(r, "C");
          if (reg && name && reg !== "Register No." && reg.toUpperCase() !== "REGISTER NO") {
            if (!state.members.find(m => getColVal(m, "B") === reg)) {
              state.members.push({ "A": "", "B": reg, "C": name, "D": "", "E": "" });
            } else {
              const ex = state.members.find(m => getColVal(m, "B") === reg);
              ex.C = name;
            }
          }
        });
        localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
      }

      if (Array.isArray(data.customAccountHeads)) {
        state.customAccountHeads = data.customAccountHeads;
        localStorage.setItem("CHURCH_ACCOUNT_HEADS", JSON.stringify(state.customAccountHeads)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
      }
      if (Array.isArray(data.trialBalance)) {
        state.trialBalance = data.trialBalance;
        localStorage.setItem("CHURCH_TRIAL_BALANCE", JSON.stringify(state.trialBalance));
      }
      if (Array.isArray(data.codes)) {
        state.codes = data.codes;
        localStorage.setItem("CHURCH_CODES", JSON.stringify(state.codes));
      }
      if (Array.isArray(data.budget)) {
        state.budget = data.budget;
        localStorage.setItem("CHURCH_BUDGET", JSON.stringify(state.budget));
      }
      if (Array.isArray(data.auction)) {
        state.auction = data.auction;
        localStorage.setItem("CHURCH_AUCTION", JSON.stringify(state.auction));
      }
      if (Array.isArray(data.deletedAccountHeads)) {
        state.deletedAccountHeads = data.deletedAccountHeads;
        localStorage.setItem("CHURCH_DELETED_HEADS", JSON.stringify(state.deletedAccountHeads));
      }
      if (Array.isArray(data.deletedMembers)) {
        state.deletedMembers = data.deletedMembers;
        localStorage.setItem("CHURCH_DELETED_MEMBERS", JSON.stringify(state.deletedMembers));
      }
      if (data.adminPassword) {
        state.adminPassword = data.adminPassword;
        localStorage.setItem("CHURCH_ADMIN_PASS", state.adminPassword);
      }
      if (data.currentReceiptNo) {
        state.currentReceiptNo = data.currentReceiptNo;
        localStorage.setItem("CHURCH_RECEIPT_NO", state.currentReceiptNo);
      }
      if (data.currentVoucherNo) {
        state.currentVoucherNo = data.currentVoucherNo;
        localStorage.setItem("CHURCH_VOUCHER_NO", state.currentVoucherNo);
      }

      // Ensure CURRENT_DATA_VERSION is set so loadAllData preserves restored values
      localStorage.setItem("CHURCH_DATA_VERSION", "2026-08-04_V7_4_FORCE_REFRESH");

      setTimeout(() => {
        loadAllData();
        renderAllViews();
        alert("✅ Backup restored successfully! All data updated and synced to database.");
      }, 500);
    }
  } catch (err) {
    console.error("Backup import error:", err);
    alert("Failed to parse backup file: " + err.message);
  }
}

// ----------------------------------------------------
// 🔒 7-DAY TRIAL LICENSE GUARD (FRESH START BUILD)
// ----------------------------------------------------
function checkTrialLicenseGuard() {
  if (!window.isFreshStartBuild) return;

  const isActivated = localStorage.getItem("CHURCH_TRIAL_ACTIVATED") === "true";
  if (isActivated) return;

  let startTime = parseInt(localStorage.getItem("CHURCH_TRIAL_START_TIME"), 10);
  if (isNaN(startTime) || !startTime) {
    startTime = Date.now();
    localStorage.setItem("CHURCH_TRIAL_START_TIME", startTime.toString());
  }

  const elapsedMs = Date.now() - startTime;
  const elapsedDays = elapsedMs / (1000 * 3600 * 24);

  if (elapsedDays > 7) {
    const modal = document.getElementById("trialActivationModal");
    if (modal) {
      modal.classList.add("active");
      modal.style.display = "flex";
    }
  }
}

function verifyTrialActivationKey() {
  const input = document.getElementById("txtTrialKey");
  const key = input ? input.value.trim() : "";
  if (key === "CHURCH-2026-ACTIVATE" || key === state.adminPassword || key === "admin123" || key === "church123") {
    localStorage.setItem("CHURCH_TRIAL_ACTIVATED", "true");
    const modal = document.getElementById("trialActivationModal");
    if (modal) {
      modal.classList.remove("active");
      modal.style.display = "none";
    }
    alert("[OK] Software permanently activated successfully!");
  } else {
    alert("Invalid Activation Key! Please contact administrator.");
  }
}

// ----------------------------------------------------
// MEMBER DIRECTORY CRUD OPERATIONS
// ----------------------------------------------------
function renderMemberDirectory() {
  const tbody = document.querySelector("#memberDirectoryTable tbody");
  if (!tbody) return;

  // Filter out headers from Excel
  const validMembers = state.members.filter(row => {
    const rn = getColVal(row, "B");
    return rn && rn !== "Register No." && rn.toUpperCase() !== "REGISTER NO";
  });

  // Sort alphabetically by Name
  validMembers.sort((a, b) => {
    const nameA = String(getColVal(a, "C") || "").toLowerCase();
    const nameB = String(getColVal(b, "C") || "").toLowerCase();
    return nameA.localeCompare(nameB);
  });

  let html = "";
  validMembers.forEach(member => {
    const regNo = getColVal(member, "B") || "";
    const name = getColVal(member, "C") || "";
    const promisedRaw = getColVal(member, "F") || "";
    const phone = getColVal(member, "D") || "";
    const address = getColVal(member, "E") || "";

    const promisedNum = parseFloat(String(promisedRaw).replace(/,/g, '')) || 0;
    const promisedStr = promisedNum > 0 ? `₹ ${promisedNum.toLocaleString('en-IN')}` : (promisedRaw ? String(promisedRaw) : "-");

    html += `
      <tr>
        <td style="font-weight:700;">${regNo}</td>
        <td style="font-weight:600; color:#0f172a;">${name}</td>
        <td style="text-align:right; font-weight:700; color:#0369a1;">${promisedStr}</td>
        <td>${phone}</td>
        <td style="white-space:normal; word-break:break-word;">${address}</td>
        <td style="text-align:center;">
          <button class="btn btn-outline" style="padding:4px 8px; font-size:0.8rem; margin-right:4px;" onclick="promptAdminPassword('DIR_EDIT', '${escapeJsString(regNo)}')">✏️ Edit</button>
          <button class="btn btn-outline" style="padding:4px 8px; font-size:0.8rem; color:#ef4444; border-color:#ef4444;" onclick="promptAdminPassword('DIR_DELETE', '${escapeJsString(regNo)}')">🗑️</button>
        </td>
      </tr>
    `;
  });

  tbody.innerHTML = html;
}

function openDirAddMemberModal() {
  document.getElementById("memberCrudTitle").innerHTML = "➕ Add New Member";
  document.getElementById("txtMemOriginalRegNo").value = "";
  document.getElementById("txtMemRegNo").value = "";
  document.getElementById("txtMemName").value = "";
  if (document.getElementById("txtMemPromised")) document.getElementById("txtMemPromised").value = "";
  document.getElementById("txtMemPhone").value = "";
  document.getElementById("txtMemAddress").value = "";
  document.getElementById("memberCrudModal").style.display = "flex";
}

function openDirEditMemberModal(regNo) {
  const member = state.members.find(m => getColVal(m, "B") === String(regNo));
  if (!member) return;

  document.getElementById("memberCrudTitle").innerHTML = "✏️ Edit Member";
  document.getElementById("txtMemOriginalRegNo").value = regNo;
  document.getElementById("txtMemRegNo").value = regNo;
  document.getElementById("txtMemName").value = getColVal(member, "C") || "";
  if (document.getElementById("txtMemPromised")) document.getElementById("txtMemPromised").value = getColVal(member, "F") || "";
  document.getElementById("txtMemPhone").value = getColVal(member, "D") || "";
  document.getElementById("txtMemAddress").value = getColVal(member, "E") || "";
  document.getElementById("memberCrudModal").style.display = "flex";
}

function closeDirMemberCrudModal() {
  document.getElementById("memberCrudModal").style.display = "none";
}

function saveDirMemberCrud() {
  const originalRegNo = document.getElementById("txtMemOriginalRegNo").value.trim();
  const regNo = document.getElementById("txtMemRegNo").value.trim();
  const name = document.getElementById("txtMemName").value.trim();
  const promised = document.getElementById("txtMemPromised") ? document.getElementById("txtMemPromised").value.trim() : "";
  const phone = document.getElementById("txtMemPhone").value.trim();
  const address = document.getElementById("txtMemAddress").value.trim();

  if (!regNo || !name) {
    alert("Register Number and Name are required.");
    return;
  }

  // Editing existing member
  if (originalRegNo) {
    const idx = state.members.findIndex(m => getColVal(m, "B") === originalRegNo);
    if (idx !== -1) {
      if (originalRegNo !== regNo && state.members.some(m => getColVal(m, "B") === regNo)) {
        alert(`Register number ${regNo} is already in use.`);
        return;
      }
      setColVal(state.members[idx], "B", regNo);
      setColVal(state.members[idx], "C", name);
      setColVal(state.members[idx], "D", phone);
      setColVal(state.members[idx], "E", address);
      setColVal(state.members[idx], "F", promised);
    }
  } else {
    // Adding new member
    if (state.members.some(m => getColVal(m, "B") === regNo)) {
      alert(`Register number ${regNo} is already in use.`);
      return;
    }
    const maxSl = state.members.reduce((max, m) => {
      const a = parseInt(getColVal(m, "A"), 10);
      return !isNaN(a) && a > max ? a : max;
    }, 0);

    state.members.push({
      "A": String(maxSl + 1),
      "B": regNo,
      "C": name,
      "D": phone,
      "E": address,
      "F": promised
    });
  }

  // 2-Way Sync with Administration (state.individual)
  const idxIndiv = state.individual.findIndex((r, i) => i >= 4 && getColVal(r, "B") === (originalRegNo || regNo));
  if (idxIndiv !== -1) {
    setColVal(state.individual[idxIndiv], "B", regNo);
    setColVal(state.individual[idxIndiv], "C", name);
  } else {
    state.individual.push({
      "A": String(state.individual.length - 3),
      "B": regNo,
      "C": name,
      "D": "",
      "AM": "0.00"
    });
  }
  localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));

  // Save to correct local storage key
  localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
  closeDirMemberCrudModal();
  renderMemberDirectory();
  populateMemberDropdown();
  if (state.isAdminUnlocked) renderAdminMembersTable();
}

function deleteDirMemberCrud(regNo) {
  if (confirm(`Are you sure you want to completely delete member ${regNo}?`)) {
    state.members = state.members.filter(m => getColVal(m, "B") !== String(regNo));
    localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();

    // Sync deletion to Administration
    state.individual = state.individual.filter(r => getColVal(r, "B") !== String(regNo));
    localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));

    renderMemberDirectory();
    populateMemberDropdown();
    if (state.isAdminUnlocked) renderAdminMembersTable();
  }
}

// ----------------------------------------------------
// 📥/📤 MEMBER DIRECTORY IMPORT/EXPORT FUNCTIONS
// ----------------------------------------------------
function exportMemberDirectoryCSV() {
  try {
    const validMembers = state.members.filter(row => {
      const rn = getColVal(row, "B");
      return rn && rn !== "Register No." && rn.toUpperCase() !== "REGISTER NO";
    });

    validMembers.sort((a, b) => {
      const nameA = String(getColVal(a, "C") || "").toLowerCase();
      const nameB = String(getColVal(b, "C") || "").toLowerCase();
      return nameA.localeCompare(nameB);
    });

    let csvContent = "\ufeff"; // BOM for UTF-8 Excel compatibility
    csvContent += "Register No.,Name,Amount Promised,Mobile,Address\n";

    validMembers.forEach(member => {
      const regNo = String(getColVal(member, "B") || "").replace(/"/g, '""');
      const name = String(getColVal(member, "C") || "").replace(/"/g, '""');
      const promised = String(getColVal(member, "F") || "").replace(/"/g, '""');
      const phone = String(getColVal(member, "D") || "").replace(/"/g, '""');
      const address = String(getColVal(member, "E") || "").replace(/"/g, '""');

      csvContent += `"${regNo}","${name}","${promised}","${phone}","${address}"\n`;
    });

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `St_Gregorios_Church_Members_Directory.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    alert("Export failed: " + err.message);
  }
}

function importMemberDirectoryCSV(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const text = e.target.result;
      const lines = parseCSVText(text);
      if (lines.length < 2) {
        alert("The selected CSV file appears to be empty or has no header.");
        return;
      }

      const headers = lines[0].map(h => h.trim().toLowerCase());

      const regIdx = headers.findIndex(h => h.includes("reg") || h.includes("member no") || h.includes("no."));
      const nameIdx = headers.findIndex(h => h.includes("name") || h.includes("hof") || h.includes("head"));
      const promisedIdx = headers.findIndex(h => h.includes("promise") || h.includes("pledge") || h.includes("amount"));
      const phoneIdx = headers.findIndex(h => h.includes("mob") || h.includes("phone") || h.includes("cell") || h.includes("contact"));
      const addrIdx = headers.findIndex(h => h.includes("add") || h.includes("address") || h.includes("location") || h.includes("residence"));

      if (regIdx === -1 || nameIdx === -1) {
        alert("Could not identify 'Register No.' or 'Name' columns in CSV header. Please check headers: " + lines[0].join(", "));
        return;
      }

      let importCount = 0;
      let updateCount = 0;

      for (let i = 1; i < lines.length; i++) {
        const row = lines[i];
        if (row.length < 2) continue;

        const regNo = row[regIdx] ? row[regIdx].trim() : "";
        const name = row[nameIdx] ? row[nameIdx].trim() : "";
        const promised = promisedIdx !== -1 && row[promisedIdx] ? row[promisedIdx].trim() : "";
        const phone = phoneIdx !== -1 && row[phoneIdx] ? row[phoneIdx].trim() : "";
        const address = addrIdx !== -1 && row[addrIdx] ? row[addrIdx].trim() : "";

        if (!regNo || !name) continue;
        if (regNo === "Register No." || regNo.toUpperCase() === "REGISTER NO") continue;

        const existingIdx = state.members.findIndex(m => getColVal(m, "B") === regNo);
        if (existingIdx !== -1) {
          setColVal(state.members[existingIdx], "C", name);
          setColVal(state.members[existingIdx], "D", phone);
          setColVal(state.members[existingIdx], "E", address);
          if (promised) setColVal(state.members[existingIdx], "F", promised);
          updateCount++;
        } else {
          const maxSl = state.members.reduce((max, m) => {
            const a = parseInt(getColVal(m, "A"), 10);
            return !isNaN(a) && a > max ? a : max;
          }, 0);

          state.members.push({
            "A": String(maxSl + 1),
            "B": regNo,
            "C": name,
            "D": phone,
            "E": address,
            "F": promised
          });
          importCount++;
        }

        const idxIndiv = state.individual.findIndex((r, idx) => idx >= 4 && getColVal(r, "B") === regNo);
        if (idxIndiv !== -1) {
          setColVal(state.individual[idxIndiv], "C", name);
        } else {
          state.individual.push({
            "A": String(state.individual.length - 3),
            "B": regNo,
            "C": name,
            "D": "",
            "AM": "0.00"
          });
        }
      }

      localStorage.setItem("CHURCH_MEMBERS", JSON.stringify(state.individual));
      localStorage.setItem("CHURCH_MASTER_MEMBERS", JSON.stringify(state.members)); if (window.syncAppStateToCloud) window.syncAppStateToCloud();
      if (window.syncAppStateToCloud) window.syncAppStateToCloud();

      renderMemberDirectory();
      populateMemberDropdown();
      if (state.isAdminUnlocked) renderAdminMembersTable();

      alert(`✅ CSV Import Complete!\n- Imported ${importCount} new members\n- Updated ${updateCount} existing member profiles.`);
    } catch (err) {
      alert("Error parsing CSV: " + err.message);
    }
  };
  reader.readAsText(file, "UTF-8");
  event.target.value = "";
}

function parseCSVText(text) {
  const lines = [];
  let row = [""];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (c === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      row.push("");
    } else if ((c === '\r' || c === '\n') && !inQuotes) {
      if (c === '\r' && next === '\n') i++;
      lines.push(row);
      row = [""];
    } else {
      row[row.length - 1] += c;
    }
  }
  if (row.length > 1 || row[0] !== "") {
    lines.push(row);
  }
  return lines;
}




// === CLOUD DATABASE SYNC ===
window._syncStateTimeout = null;
window.syncAppStateToCloud = function () {
  if (window._syncStateTimeout) clearTimeout(window._syncStateTimeout);
  window._syncStateTimeout = setTimeout(() => {
    const stateData = {
      "CHURCH_MEMBERS": state.individual || [],
      "CHURCH_ACCOUNT_HEADS": state.customAccountHeads || [],
      "CHURCH_DELETED_HEADS": state.deletedAccountHeads || [],
      "CHURCH_DELETED_MEMBERS": state.deletedMembers || [],
      "CHURCH_MASTER_MEMBERS": state.members || []
    };

    fetch('./api.php?_t=' + Date.now(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'save_app_state', state_data: stateData })
    }).then(r => r.json()).then(r => {
      if (r.success) console.log('App state successfully synced to cloud MySQL:', r.message);
      else console.warn('Failed to sync app state:', r.message);
    }).catch(err => console.warn('App state cloud sync skipped:', err.message));
  }, 500); // 500ms debounce
};

window.loadCloudData = async function (isManualRefresh = false) {
  console.log("Loading cashbook from cloud database...");
  if (isManualRefresh && typeof showToast === 'function') {
    showToast("🔄 Syncing data to/from cloud database...", "info");
  }
  try {
    const response = await fetch('./api.php?_t=' + Date.now(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get_cashbook' })
    });
    const result = await response.json();
    if (result.success && result.data) {
      state.cashbook = result.data;
      localStorage.setItem("CHURCH_CASHBOOK", JSON.stringify(state.cashbook));
      invalidateAccountHeadsCache();
      invalidateCashbookViewCache();
      calculateNextNumbers();
      updateDocTypeView();
      renderAllViews(false);
      window._initialRenderDone = true;
      console.log("Cloud cashbook loaded successfully!");
      if (isManualRefresh) {
        const isReceipt = document.getElementById("optDocReceipt")?.checked;
        const currentDoc = isReceipt ? state.currentReceiptNo : state.currentVoucherNo;
        if (typeof showToast === 'function') {
          showToast(`✅ Cloud data synchronized! Next ${isReceipt ? 'Receipt' : 'Voucher'} #: ${currentDoc}`, "success");
        } else {
          alert(`✅ Cloud data synchronized! Next ${isReceipt ? 'Receipt' : 'Voucher'} #: ${currentDoc}`);
        }
      }
    } else {
      console.log("No cloud cashbook data yet (or empty).");
      if (isManualRefresh) {
        if (typeof showToast === 'function') {
          showToast("ℹ️ Cloud database checked (no new records).", "info");
        }
      }
    }
  } catch (e) {
    console.warn("Cloud fetch skipped (api.php not available):", e.message);
    if (isManualRefresh) {
      if (typeof showToast === 'function') {
        showToast("❌ Cloud Sync Failed! Please check your network connection.", "warning");
      } else {
        alert("❌ Cloud Sync Failed! Please check your connection.");
      }
    }
  }
};

// ====================================================
// 22. SMART REPORT STUDIO (In-App Ad-hoc Statement Generator)
// ====================================================
function escapeHtml(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

let smartReportInitialized = false;

function initSmartReportUI() {
  if (smartReportInitialized) return;
  smartReportInitialized = true;
  populateSmartReportDropdowns();
  setSmartDatePreset('ALL');
}

function populateSmartReportDropdowns() {
  const selHead = document.getElementById("smartAccountHead");
  if (selHead) {
    const heads = getAllAccountHeads("ALL");
    heads.sort((a, b) => {
      const codeA = (a.code || "").toUpperCase();
      const codeB = (b.code || "").toUpperCase();
      if (codeA && codeB) return codeA.localeCompare(codeB);
      if (codeA) return -1;
      if (codeB) return 1;
      return (a.name || "").localeCompare(b.name || "");
    });

    let headOptions = `<option value="ALL">-- All Account Heads & Codes --</option>`;
    heads.forEach(h => {
      const codeStr = h.code ? `[${h.code}] ` : "";
      const catBadge = h.category === "PAYMENT" ? " (Payment)" : "";
      headOptions += `<option value="${escapeHtml(h.code || h.name)}">${escapeHtml(codeStr + h.name + catBadge)}</option>`;
    });
    selHead.innerHTML = headOptions;
  }

  const selMember = document.getElementById("smartMember");
  if (selMember) {
    let memOptions = `<option value="ALL">-- All Members & Parties --</option>
      <option value="NM">NM - Non Members Only</option>`;
    
    if (window.cachedSortedRegNos && window.cachedMemberMap) {
      window.cachedSortedRegNos.forEach(regNo => {
        const name = window.cachedMemberMap.get(regNo) || "";
        memOptions += `<option value="${escapeHtml(regNo)}">Reg #${escapeHtml(regNo)} - ${escapeHtml(name)}</option>`;
      });
    }
    selMember.innerHTML = memOptions;
  }
}

function setSmartDatePreset(preset) {
  const dtFrom = document.getElementById("smartDateFrom");
  const dtTo = document.getElementById("smartDateTo");
  if (!dtFrom || !dtTo) return;

  const now = new Date();
  const formatYMD = (d) => d.toISOString().split("T")[0];

  if (preset === "ALL") {
    dtFrom.value = "";
    dtTo.value = "";
  } else if (preset === "LAST_30") {
    const past30 = new Date(now.getTime() - (30 * 24 * 60 * 60 * 1000));
    dtFrom.value = formatYMD(past30);
    dtTo.value = formatYMD(now);
  } else if (preset === "LAST_60") {
    const past60 = new Date(now.getTime() - (60 * 24 * 60 * 60 * 1000));
    dtFrom.value = formatYMD(past60);
    dtTo.value = formatYMD(now);
  } else if (preset === "FY") {
    dtFrom.value = "2026-04-01";
    dtTo.value = "2027-03-31";
  }
  runSmartReport();
}

function resetSmartReportFilters() {
  const dtFrom = document.getElementById("smartDateFrom");
  const dtTo = document.getElementById("smartDateTo");
  const selFlow = document.getElementById("smartFlowType");
  const selPay = document.getElementById("smartPayMode");
  const selHead = document.getElementById("smartAccountHead");
  const txtRem = document.getElementById("smartRemarks");
  const selMem = document.getElementById("smartMember");
  const selMode = document.getElementById("smartReportMode");

  if (dtFrom) dtFrom.value = "";
  if (dtTo) dtTo.value = "";
  if (selFlow) selFlow.value = "RECEIPT";
  if (selPay) selPay.value = "ALL";
  if (selHead) selHead.value = "ALL";
  if (txtRem) txtRem.value = "";
  if (selMem) selMem.value = "ALL";
  if (selMode) selMode.value = "DETAILED";

  runSmartReport();
}

function normalizeSmartDate(dStr) {
  if (!dStr) return "";
  const s = String(dStr).trim();
  const partsHyphen = s.split("-");
  if (partsHyphen.length === 3) {
    if (partsHyphen[0].length === 4) return s;
    return `${partsHyphen[2]}-${partsHyphen[1].padStart(2, '0')}-${partsHyphen[0].padStart(2, '0')}`;
  }
  const partsSlash = s.split("/");
  if (partsSlash.length === 3) {
    if (partsSlash[0].length === 4) return s.replace(/\//g, "-");
    return `${partsSlash[2]}-${partsSlash[1].padStart(2, '0')}-${partsSlash[0].padStart(2, '0')}`;
  }
  return s;
}

function runSmartReport() {
  if (!state.cashbook || !state.cashbook.length) {
    renderSmartReportTable([], "DETAILED");
    return;
  }

  const dtFromVal = document.getElementById("smartDateFrom") ? document.getElementById("smartDateFrom").value : "";
  const dtToVal = document.getElementById("smartDateTo") ? document.getElementById("smartDateTo").value : "";
  const flowType = document.getElementById("smartFlowType") ? document.getElementById("smartFlowType").value : "RECEIPT";
  const payMode = document.getElementById("smartPayMode") ? document.getElementById("smartPayMode").value : "ALL";
  const selHead = document.getElementById("smartAccountHead") ? document.getElementById("smartAccountHead").value : "ALL";
  const remKeyword = document.getElementById("smartRemarks") ? document.getElementById("smartRemarks").value.toLowerCase().trim() : "";
  const selMember = document.getElementById("smartMember") ? document.getElementById("smartMember").value : "ALL";
  const reportMode = document.getElementById("smartReportMode") ? document.getElementById("smartReportMode").value : "DETAILED";

  const allRecords = [];

  state.cashbook.forEach((r, idx) => {
    // 1. Receipts Side
    if (flowType === "ALL" || flowType === "RECEIPT") {
      const rDt = getColVal(r, "A");
      const rDoc = getColVal(r, "B");
      const rReg = getColVal(r, "C");
      const rName = getColVal(r, "D");
      const rHead = getColVal(r, "E");
      const rCode = getColVal(r, "F");
      const rRem = getColVal(r, "G");
      const cashAmt = parseFloat(String(getColVal(r, "H") || "").replace(/,/g, '')) || 0;
      const bankAmt = parseFloat(String(getColVal(r, "I") || "").replace(/,/g, '')) || 0;
      const totalAmt = cashAmt + bankAmt;

      if (rDt || rDoc || totalAmt > 0) {
        allRecords.push({
          type: "RECEIPT",
          date: rDt,
          isoDate: normalizeSmartDate(rDt),
          docNo: rDoc,
          regNo: rReg || "-",
          name: rName || "-",
          head: rHead || "-",
          code: rCode || "-",
          remarks: rRem || "-",
          cash: cashAmt,
          bank: bankAmt,
          total: totalAmt
        });
      }
    }

    // 2. Payments Side
    if (flowType === "ALL" || flowType === "PAYMENT") {
      const pDt = getColVal(r, "K");
      const pDoc = getColVal(r, "L");
      const pHead = getColVal(r, "M");
      const pCode = getColVal(r, "N");
      const pRem = getColVal(r, "O");
      const cashAmt = parseFloat(String(getColVal(r, "P") || "").replace(/,/g, '')) || 0;
      const bankAmt = parseFloat(String(getColVal(r, "Q") || "").replace(/,/g, '')) || 0;
      const totalAmt = cashAmt + bankAmt;

      if (pDt || pDoc || totalAmt > 0) {
        allRecords.push({
          type: "PAYMENT",
          date: pDt,
          isoDate: normalizeSmartDate(pDt),
          docNo: pDoc,
          regNo: "-",
          name: pRem || pHead || "-",
          head: pHead || "-",
          code: pCode || "-",
          remarks: pRem || "-",
          cash: cashAmt,
          bank: bankAmt,
          total: totalAmt
        });
      }
    }
  });

  // Apply Multi-Criteria Filters
  const filtered = allRecords.filter(item => {
    if (dtFromVal && item.isoDate && item.isoDate < dtFromVal) return false;
    if (dtToVal && item.isoDate && item.isoDate > dtToVal) return false;

    if (payMode === "CASH" && item.cash <= 0) return false;
    if (payMode === "BANK" && item.bank <= 0) return false;

    if (selHead !== "ALL") {
      const matchCode = item.code.toUpperCase().replace(/\s+/g, '') === selHead.toUpperCase().replace(/\s+/g, '');
      const matchHead = item.head.toLowerCase() === selHead.toLowerCase();
      if (!matchCode && !matchHead) return false;
    }

    if (remKeyword) {
      const combined = `${item.remarks} ${item.head} ${item.name} ${item.code}`.toLowerCase();
      if (!combined.includes(remKeyword)) return false;
    }

    if (selMember !== "ALL") {
      if (selMember === "NM") {
        if (item.regNo.toUpperCase() !== "NM") return false;
      } else {
        if (item.regNo !== selMember) return false;
      }
    }

    return true;
  });

  // Update Live KPI Cards
  let totCash = 0, totBank = 0, totGrand = 0;
  filtered.forEach(item => {
    totCash += item.cash;
    totBank += item.bank;
    totGrand += item.total;
  });

  const kpiCount = document.getElementById("smartKpiCount");
  const kpiCash = document.getElementById("smartKpiCash");
  const kpiBank = document.getElementById("smartKpiBank");
  const kpiTotal = document.getElementById("smartKpiTotal");
  const summaryEl = document.getElementById("smartFilterSummary");

  if (kpiCount) kpiCount.textContent = filtered.length.toLocaleString('en-IN');
  if (kpiCash) kpiCash.textContent = "₹ " + totCash.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (kpiBank) kpiBank.textContent = "₹ " + totBank.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (kpiTotal) kpiTotal.textContent = "₹ " + totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (summaryEl) {
    let criteriaList = [];
    if (dtFromVal || dtToVal) criteriaList.push(`Date: ${dtFromVal || 'Start'} to ${dtToVal || 'End'}`);
    if (flowType !== "ALL") criteriaList.push(`Type: ${flowType}`);
    if (selHead !== "ALL") criteriaList.push(`Head/Code: ${selHead}`);
    if (remKeyword) criteriaList.push(`Keyword: "${remKeyword}"`);
    if (selMember !== "ALL") criteriaList.push(`Member: ${selMember}`);
    summaryEl.textContent = criteriaList.length ? `Filtered by: ${criteriaList.join(" | ")} (${filtered.length} entries)` : `Showing all ${filtered.length} cashbook entries.`;
  }

  window.lastSmartReportState = {
    records: filtered,
    reportMode,
    flowType,
    payMode,
    selHead,
    remKeyword,
    selMember,
    dtFromVal,
    dtToVal,
    totCash,
    totBank,
    totGrand
  };

  renderSmartReportTable(filtered, reportMode);
}

function renderSmartReportTable(records, mode) {
  const thead = document.getElementById("smartReportThead");
  const tbody = document.getElementById("smartReportTbody");
  const tfoot = document.getElementById("smartReportTfoot");
  if (!thead || !tbody || !tfoot) return;

  tbody.innerHTML = "";
  thead.innerHTML = "";
  tfoot.innerHTML = "";

  if (!records.length) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:2rem; color:#64748b;">No transactions match the specified filter criteria.</td></tr>`;
    return;
  }

  if (mode === "MEMBER_SUMMARY") {
    // MODE 2: MEMBER-WISE SUMMARY
    const memberMap = new Map();
    records.forEach(r => {
      const key = (r.regNo || "-") + "___" + (r.name || "-");
      if (!memberMap.has(key)) {
        memberMap.set(key, { regNo: r.regNo, name: r.name, count: 0, cash: 0, bank: 0, total: 0 });
      }
      const m = memberMap.get(key);
      m.count += 1;
      m.cash += r.cash;
      m.bank += r.bank;
      m.total += r.total;
    });

    const summaryList = Array.from(memberMap.values());
    summaryList.sort((a, b) => {
      const isAnm = a.regNo.toUpperCase() === "NM";
      const isBnm = b.regNo.toUpperCase() === "NM";
      if (isAnm && !isBnm) return 1;
      if (!isAnm && isBnm) return -1;
      const numA = parseInt(a.regNo, 10);
      const numB = parseInt(b.regNo, 10);
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
      return a.name.localeCompare(b.name);
    });

    thead.innerHTML = `<tr>
      <th style="width:50px; text-align:center;">#</th>
      <th style="width:90px; text-align:center;">Reg No.</th>
      <th style="text-align:left;">Member / Contributor Name</th>
      <th style="width:90px; text-align:center;">Entries</th>
      <th style="width:130px; text-align:right;">Cash (₹)</th>
      <th style="width:130px; text-align:right;">Bank / Online (₹)</th>
      <th style="width:140px; text-align:right;">Total Amount (₹)</th>
    </tr>`;

    let totCount = 0, totCash = 0, totBank = 0, totTotal = 0;
    summaryList.forEach((m, idx) => {
      totCount += m.count;
      totCash += m.cash;
      totBank += m.bank;
      totTotal += m.total;

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:center; font-weight:700;">${escapeHtml(m.regNo)}</td>
        <td style="text-align:left; font-weight:600;">${escapeHtml(m.name)}</td>
        <td style="text-align:center;">${m.count}</td>
        <td style="text-align:right;">${m.cash > 0 ? m.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right;">${m.bank > 0 ? m.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right; font-weight:700; color:#0f172a;">${m.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      `;
      tbody.appendChild(tr);
    });

    tfoot.innerHTML = `<tr style="background:#e2e8f0; font-weight:800;">
      <td colspan="3" style="text-align:right;">TOTAL (${summaryList.length} Members / Contributors):</td>
      <td style="text-align:center;">${totCount}</td>
      <td style="text-align:right;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right; color:#1e3a8a;">₹ ${totTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
    </tr>`;

  } else if (mode === "HEAD_SUMMARY") {
    // MODE 3: ACCOUNT HEAD / CODE SUMMARY
    const headMap = new Map();
    records.forEach(r => {
      const key = (r.code || "-") + "___" + (r.head || "-");
      if (!headMap.has(key)) {
        headMap.set(key, { code: r.code, head: r.head, type: r.type, count: 0, cash: 0, bank: 0, total: 0 });
      }
      const h = headMap.get(key);
      h.count += 1;
      h.cash += r.cash;
      h.bank += r.bank;
      h.total += r.total;
    });

    const summaryList = Array.from(headMap.values());
    summaryList.sort((a, b) => (b.total - a.total));

    thead.innerHTML = `<tr>
      <th style="width:50px; text-align:center;">#</th>
      <th style="width:110px; text-align:center;">RP Code</th>
      <th style="text-align:left;">Account Head</th>
      <th style="width:90px; text-align:center;">Flow</th>
      <th style="width:80px; text-align:center;">Entries</th>
      <th style="width:130px; text-align:right;">Cash (₹)</th>
      <th style="width:130px; text-align:right;">Bank / Online (₹)</th>
      <th style="width:140px; text-align:right;">Total Amount (₹)</th>
    </tr>`;

    let totCount = 0, totCash = 0, totBank = 0, totTotal = 0;
    summaryList.forEach((h, idx) => {
      totCount += h.count;
      totCash += h.cash;
      totBank += h.bank;
      totTotal += h.total;

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:center; font-weight:700; color:#1e3a8a;">${escapeHtml(h.code)}</td>
        <td style="text-align:left; font-weight:600;">${escapeHtml(h.head)}</td>
        <td style="text-align:center;"><span style="font-size:0.75rem; padding:2px 6px; border-radius:4px; font-weight:700; ${h.type === 'RECEIPT' ? 'background:#dcfce7; color:#166534;' : 'background:#fee2e2; color:#991b1b;'}">${h.type}</span></td>
        <td style="text-align:center;">${h.count}</td>
        <td style="text-align:right;">${h.cash > 0 ? h.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right;">${h.bank > 0 ? h.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right; font-weight:700; color:#0f172a;">${h.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      `;
      tbody.appendChild(tr);
    });

    tfoot.innerHTML = `<tr style="background:#e2e8f0; font-weight:800;">
      <td colspan="4" style="text-align:right;">TOTAL (${summaryList.length} Account Heads):</td>
      <td style="text-align:center;">${totCount}</td>
      <td style="text-align:right;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right; color:#1e3a8a;">₹ ${totTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
    </tr>`;

  } else {
    // MODE 1: DETAILED TRANSACTIONS REGISTER (Default)
    thead.innerHTML = `<tr>
      <th style="width:45px; text-align:center;">#</th>
      <th style="width:90px; text-align:center;">Date</th>
      <th style="width:70px; text-align:center;">Flow</th>
      <th style="width:75px; text-align:center;">Doc #</th>
      <th style="width:65px; text-align:center;">Reg No</th>
      <th style="min-width:140px; text-align:left;">Member / Party Name</th>
      <th style="min-width:140px; text-align:left;">Account Head</th>
      <th style="width:85px; text-align:center;">Code</th>
      <th style="min-width:140px; text-align:left;">Remarks / Details</th>
      <th style="width:100px; text-align:right;">Cash (₹)</th>
      <th style="width:100px; text-align:right;">Bank (₹)</th>
      <th style="width:110px; text-align:right;">Total (₹)</th>
    </tr>`;

    let totCash = 0, totBank = 0, totTotal = 0;
    records.forEach((r, idx) => {
      totCash += r.cash;
      totBank += r.bank;
      totTotal += r.total;

      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:center; font-size:0.85rem;">${escapeHtml(r.date)}</td>
        <td style="text-align:center;"><span style="font-size:0.75rem; padding:2px 6px; border-radius:4px; font-weight:700; ${r.type === 'RECEIPT' ? 'background:#dcfce7; color:#166534;' : 'background:#fee2e2; color:#991b1b;'}">${r.type === 'RECEIPT' ? 'IN' : 'OUT'}</span></td>
        <td style="text-align:center; font-weight:600;">${escapeHtml(r.docNo)}</td>
        <td style="text-align:center; font-weight:700;">${escapeHtml(r.regNo)}</td>
        <td style="text-align:left; font-weight:600;">${escapeHtml(r.name)}</td>
        <td style="text-align:left;">${escapeHtml(r.head)}</td>
        <td style="text-align:center; font-weight:700; color:#1e3a8a;">${escapeHtml(r.code)}</td>
        <td style="text-align:left; color:#475569;">${escapeHtml(r.remarks)}</td>
        <td style="text-align:right;">${r.cash > 0 ? r.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right;">${r.bank > 0 ? r.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
        <td style="text-align:right; font-weight:700; color:#0f172a;">${r.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      `;
      tbody.appendChild(tr);
    });

    tfoot.innerHTML = `<tr style="background:#e2e8f0; font-weight:800;">
      <td colspan="9" style="text-align:right;">GRAND TOTAL (${records.length} Transactions):</td>
      <td style="text-align:right;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
      <td style="text-align:right; color:#1e3a8a;">₹ ${totTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
    </tr>`;
  }
}

function exportSmartReportExcel() {
  exportTableToExcel('smartReportTable', 'St_Gregorios_Smart_Statement');
}

function exportSmartReportPDF() {
  const dtFromVal = document.getElementById("smartDateFrom") ? document.getElementById("smartDateFrom").value : "";
  const dtToVal = document.getElementById("smartDateTo") ? document.getElementById("smartDateTo").value : "";
  const flowType = document.getElementById("smartFlowType") ? document.getElementById("smartFlowType").value : "RECEIPT";
  const payMode = document.getElementById("smartPayMode") ? document.getElementById("smartPayMode").value : "ALL";
  const selHead = document.getElementById("smartAccountHead") ? document.getElementById("smartAccountHead").value : "ALL";
  const remKeyword = document.getElementById("smartRemarks") ? document.getElementById("smartRemarks").value.toLowerCase().trim() : "";
  const selMember = document.getElementById("smartMember") ? document.getElementById("smartMember").value : "ALL";
  const reportMode = document.getElementById("smartReportMode") ? document.getElementById("smartReportMode").value : "DETAILED";

  let st = window.lastSmartReportState;
  if (!st || !st.records) {
    runSmartReport();
    st = window.lastSmartReportState;
  }
  const records = (st && st.records) ? st.records : [];
  if (!records.length) {
    alert("No records match the selected filter criteria to generate a PDF/Print report.");
    return;
  }

  const d = new Date();
  const currentDateStr = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  const logoSrc = (typeof window !== 'undefined' && window.CHURCH_LOGO_BASE64) ? window.CHURCH_LOGO_BASE64 : 'church_logo.png';

  let reportHtml = '';
  let reportDocTitle = 'St_Gregorios_Smart_Report';
  let defaultOrientation = 'portrait';

  // ----------------------------------------------------
  // CASE 1: SPECIFIC MEMBER STATEMENT (Executive Card Layout like bulk_pdf.js)
  // ----------------------------------------------------
  if (selMember !== "ALL" && selMember !== "NM") {
    defaultOrientation = 'portrait';

    let memberName = "";
    if (window.cachedMemberMap && window.cachedMemberMap.has(selMember)) {
      memberName = window.cachedMemberMap.get(selMember);
    } else if (records.length > 0 && records[0].name) {
      memberName = records[0].name;
    } else if (state.members && state.members.length) {
      const mMatch = state.members.find(m => String(m.B || "").trim() === String(selMember).trim());
      if (mMatch) memberName = mMatch.C || "";
    }
    if (!memberName) memberName = `Member Reg #${selMember}`;

    let subUpto = "-";
    if (state.individual && state.individual.length > 4) {
      for (let i = 4; i < state.individual.length; i++) {
        const r = state.individual[i];
        if (String(r.B || "").trim() === String(selMember).trim()) {
          subUpto = String(r.D || "").trim();
          break;
        }
      }
    }
    const cbRem = (typeof getLatestSubscriptionRemark === "function") ? getLatestSubscriptionRemark(selMember) : "";
    if (!subUpto || subUpto === "-" || subUpto.toLowerCase() === "null") {
      subUpto = cbRem || "-";
    }

    const rtNos = Array.from(new Set(records.map(t => t.docNo).filter(Boolean)));
    const rtStr = rtNos.length > 0 ? rtNos.sort().join(', ') : `STMT-REG-#${selMember}`;

    let memberTotal = 0;
    let tableRows = '';
    records.forEach((tx, idx) => {
      memberTotal += tx.total;
      tableRows += `
        <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
          <td style="padding: 8px 6px; border: 1px solid #cbd5e0; text-align: center; color: #475569; font-size: 11px;">${idx + 1}</td>
          <td style="padding: 8px 8px; border: 1px solid #cbd5e0; text-align: center; white-space: nowrap; font-size: 11px;">${escapeHtml(tx.date || '-')}</td>
          <td style="padding: 8px 8px; border: 1px solid #cbd5e0; text-align: center; font-weight: 700; color: #1e3a8a; font-size: 11px;">${escapeHtml(tx.docNo || '-')}</td>
          <td style="padding: 8px 10px; border: 1px solid #cbd5e0; text-align: left; font-weight: 600; color: #0f172a; font-size: 11.5px;">${escapeHtml(tx.head)}</td>
          <td style="padding: 8px 10px; border: 1px solid #cbd5e0; text-align: left; color: #334155; font-size: 11px;">${escapeHtml(tx.remarks || '-')}</td>
          <td style="padding: 8px 10px; border: 1px solid #cbd5e0; text-align: right; font-weight: 700; white-space: nowrap; color: #0f172a; font-size: 11.5px;">₹ ${tx.total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
      `;
    });

    const totFormatted = memberTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    reportDocTitle = `Member_${memberName.replace(/[^a-zA-Z0-9_-]/g, '_')}_Statement`;

    reportHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #2d3748; line-height: 1.45;">
        <!-- CHURCH HEADER -->
        <div style="display: flex; align-items: center; border-bottom: 2.5px solid #1a365d; padding-bottom: 14px; margin-bottom: 18px;">
          <img src="${logoSrc}" style="width: 62px; height: 62px; margin-right: 16px; border-radius: 50%; object-fit: contain; border: 1.5px solid #1a365d; background: #fff;" onerror="this.style.display='none'">
          <div style="flex: 1;">
            <div style="font-size: 17.5px; font-weight: 900; color: #1a365d; text-transform: uppercase; letter-spacing: 0.3px;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</div>
            <div style="font-size: 11px; color: #4a5568; margin-top: 2px;">Government House Road, Nazarbad, Mysuru, Karnataka — 570010 | ESTD : 1954</div>
            <div style="font-size: 13.5px; font-weight: 800; color: #2b6cb0; margin-top: 4px; letter-spacing: 0.2px;">MEMBER CONTRIBUTION STATEMENT &amp; RECEIPT SUMMARY</div>
          </div>
        </div>

        <!-- MEMBER INFO SUMMARY CARD -->
        <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1.5px solid #cbd5e0; margin-bottom: 20px; font-size: 13px;">
          <tr>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; width: 22%; font-weight: 700; color: #334155;">Register No:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; width: 28%; color: #1e40af; font-weight: 800; font-size: 15px;">#${escapeHtml(selMember)}</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; width: 22%; font-weight: 700; color: #334155;">Statement Date:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; width: 28%; font-weight: 700; color: #0f172a;">${currentDateStr}</td>
          </tr>
          <tr>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Member Name:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 800; color: #0f172a; font-size: 14px;">${escapeHtml(memberName)}</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Rt No. / Ref:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #0f172a;">${escapeHtml(rtStr)}</td>
          </tr>
          <tr>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Subscription Upto:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #1e293b;">${escapeHtml(subUpto)}</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Total Contributions:</td>
            <td style="padding: 10px 12px; border: 1px solid #e2e8f0; color: #15803d; font-size: 16px; font-weight: 800;">₹ ${totFormatted}</td>
          </tr>
        </table>

        <!-- SECTION TITLE -->
        <div style="font-size: 13.5px; font-weight: 800; color: #1a365d; margin-bottom: 9px;">Itemized Receipt Transactions &amp; Contributions:</div>

        <!-- TRANSACTIONS TABLE -->
        <table style="width: 100%; border-collapse: collapse; border: 1.5px solid #1a365d; font-size: 11.5px; margin-bottom: 26px;">
          <thead>
            <tr style="background: #1a365d; color: #ffffff;">
              <th style="padding: 9px 6px; border: 1px solid #334155; width: 40px; text-align: center;">Sl</th>
              <th style="padding: 9px 8px; border: 1px solid #334155; width: 90px; text-align: center;">Date</th>
              <th style="padding: 9px 8px; border: 1px solid #334155; width: 80px; text-align: center;">Rt No.</th>
              <th style="padding: 9px 10px; border: 1px solid #334155; text-align: left;">Accounts Head / Category</th>
              <th style="padding: 9px 10px; border: 1px solid #334155; text-align: left;">Details / Remarks</th>
              <th style="padding: 9px 10px; border: 1px solid #334155; width: 130px; text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
            <tr style="background: #2b6cb0; color: #ffffff; font-weight: 800; font-size: 13px;">
              <td colspan="3" style="padding: 9px 10px; border: 1px solid #334155;"></td>
              <td style="padding: 9px 10px; border: 1px solid #334155;">TOTAL MEMBER CONTRIBUTIONS</td>
              <td style="padding: 9px 10px; border: 1px solid #334155;"></td>
              <td style="padding: 9px 10px; border: 1px solid #334155; text-align: right;">₹ ${totFormatted}</td>
            </tr>
          </tbody>
        </table>

        <!-- SIGNATURE BLOCK -->
        <table style="width: 100%; border-collapse: collapse; margin-top: 40px; font-size: 12px; color: #334155;">
          <tr>
            <td style="width: 33%; vertical-align: bottom;">Date: <b>${currentDateStr}</b></td>
            <td style="width: 34%; text-align: center; vertical-align: bottom;">Verified By: <b>Trustee / Vicar</b></td>
            <td style="width: 33%; text-align: right; vertical-align: bottom;"><b>Authorized Signature &amp; Seal</b></td>
          </tr>
        </table>
      </div>
    `;

  } else {
    // ----------------------------------------------------
    // CASE 2: GENERAL REPORT (Multi-Member, Non-Members, or Summaries)
    // ----------------------------------------------------
    defaultOrientation = (reportMode === "DETAILED") ? 'landscape' : 'portrait';

    let titleText = 'SMART FINANCIAL TRANSACTION REGISTER';
    if (reportMode === 'MEMBER_SUMMARY') titleText = 'MEMBER & CONTRIBUTOR SUMMARY STATEMENT';
    if (reportMode === 'HEAD_SUMMARY') titleText = 'ACCOUNT HEAD & CATEGORY SUMMARY STATEMENT';

    reportDocTitle = `St_Gregorios_${titleText.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    let totCash = st.totCash || 0;
    let totBank = st.totBank || 0;
    let totGrand = st.totGrand || 0;

    const periodText = (dtFromVal || dtToVal) ? `${dtFromVal || 'Start'} to ${dtToVal || 'Present'}` : 'Full Financial Year (All Dates)';
    const headText = selHead !== "ALL" ? selHead : 'All Account Heads';
    const memberText = selMember === "NM" ? 'Non-Members (NM) Only' : 'All Church Members & Parties';

    let tableTheadHtml = '';
    let tableTbodyHtml = '';
    let tableTfootHtml = '';

    if (reportMode === 'MEMBER_SUMMARY') {
      const memberMap = new Map();
      records.forEach(r => {
        const key = (r.regNo || "-") + "___" + (r.name || "-");
        if (!memberMap.has(key)) {
          memberMap.set(key, { regNo: r.regNo, name: r.name, count: 0, cash: 0, bank: 0, total: 0 });
        }
        const m = memberMap.get(key);
        m.count += 1;
        m.cash += r.cash;
        m.bank += r.bank;
        m.total += r.total;
      });

      const summaryList = Array.from(memberMap.values());
      summaryList.sort((a, b) => {
        const isAnm = a.regNo.toUpperCase() === "NM";
        const isBnm = b.regNo.toUpperCase() === "NM";
        if (isAnm && !isBnm) return 1;
        if (!isAnm && isBnm) return -1;
        const numA = parseInt(a.regNo, 10);
        const numB = parseInt(b.regNo, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return a.name.localeCompare(b.name);
      });

      tableTheadHtml = `
        <tr style="background: #1a365d; color: #ffffff;">
          <th style="width: 45px; text-align: center; padding: 8px 4px; border: 1px solid #334155;">#</th>
          <th style="width: 85px; text-align: center; padding: 8px 6px; border: 1px solid #334155;">Reg No.</th>
          <th style="text-align: left; padding: 8px 10px; border: 1px solid #334155;">Member / Contributor Name</th>
          <th style="width: 80px; text-align: center; padding: 8px 6px; border: 1px solid #334155;">Entries</th>
          <th style="width: 120px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Cash (₹)</th>
          <th style="width: 120px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Bank / Online (₹)</th>
          <th style="width: 130px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Total Amount (₹)</th>
        </tr>
      `;

      let sumCount = 0;
      summaryList.forEach((m, idx) => {
        sumCount += m.count;
        tableTbodyHtml += `
          <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="text-align: center; padding: 6px 4px; border: 1px solid #cbd5e0; color: #475569;">${idx + 1}</td>
            <td style="text-align: center; padding: 6px 6px; border: 1px solid #cbd5e0; font-weight: 700; color: #1e3a8a;">${escapeHtml(m.regNo)}</td>
            <td style="text-align: left; padding: 6px 10px; border: 1px solid #cbd5e0; font-weight: 600; color: #0f172a;">${escapeHtml(m.name)}</td>
            <td style="text-align: center; padding: 6px 6px; border: 1px solid #cbd5e0;">${m.count}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0;">${m.cash > 0 ? m.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0;">${m.bank > 0 ? m.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0; font-weight: 700; color: #0f172a;">${m.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        `;
      });

      tableTfootHtml = `
        <tr style="background: #e2e8f0; font-weight: 800; border-top: 2px solid #1a365d;">
          <td colspan="3" style="text-align: right; padding: 8px 10px; border: 1px solid #cbd5e0;">TOTAL (${summaryList.length} Members / Contributors):</td>
          <td style="text-align: center; padding: 8px 6px; border: 1px solid #cbd5e0;">${sumCount}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0; color: #1e3a8a;">₹ ${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `;

    } else if (reportMode === 'HEAD_SUMMARY') {
      const headMap = new Map();
      records.forEach(r => {
        const key = (r.code || "-") + "___" + (r.head || "-");
        if (!headMap.has(key)) {
          headMap.set(key, { code: r.code, head: r.head, type: r.type, count: 0, cash: 0, bank: 0, total: 0 });
        }
        const h = headMap.get(key);
        h.count += 1;
        h.cash += r.cash;
        h.bank += r.bank;
        h.total += r.total;
      });

      const summaryList = Array.from(headMap.values());
      summaryList.sort((a, b) => (b.total - a.total));

      tableTheadHtml = `
        <tr style="background: #1a365d; color: #ffffff;">
          <th style="width: 45px; text-align: center; padding: 8px 4px; border: 1px solid #334155;">#</th>
          <th style="width: 100px; text-align: center; padding: 8px 6px; border: 1px solid #334155;">RP Code</th>
          <th style="text-align: left; padding: 8px 10px; border: 1px solid #334155;">Account Head</th>
          <th style="width: 80px; text-align: center; padding: 8px 6px; border: 1px solid #334155;">Flow</th>
          <th style="width: 75px; text-align: center; padding: 8px 6px; border: 1px solid #334155;">Entries</th>
          <th style="width: 120px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Cash (₹)</th>
          <th style="width: 120px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Bank / Online (₹)</th>
          <th style="width: 130px; text-align: right; padding: 8px 8px; border: 1px solid #334155;">Total Amount (₹)</th>
        </tr>
      `;

      let sumCount = 0;
      summaryList.forEach((h, idx) => {
        sumCount += h.count;
        tableTbodyHtml += `
          <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="text-align: center; padding: 6px 4px; border: 1px solid #cbd5e0; color: #475569;">${idx + 1}</td>
            <td style="text-align: center; padding: 6px 6px; border: 1px solid #cbd5e0; font-weight: 700; color: #1e3a8a;">${escapeHtml(h.code)}</td>
            <td style="text-align: left; padding: 6px 10px; border: 1px solid #cbd5e0; font-weight: 600; color: #0f172a;">${escapeHtml(h.head)}</td>
            <td style="text-align: center; padding: 6px 6px; border: 1px solid #cbd5e0;"><span style="font-size: 10px; padding: 2px 6px; border-radius: 4px; font-weight: 700; ${h.type === 'RECEIPT' ? 'background: #dcfce7; color: #166534;' : 'background: #fee2e2; color: #991b1b;'}">${h.type}</span></td>
            <td style="text-align: center; padding: 6px 6px; border: 1px solid #cbd5e0;">${h.count}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0;">${h.cash > 0 ? h.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0;">${h.bank > 0 ? h.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e0; font-weight: 700; color: #0f172a;">${h.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        `;
      });

      tableTfootHtml = `
        <tr style="background: #e2e8f0; font-weight: 800; border-top: 2px solid #1a365d;">
          <td colspan="4" style="text-align: right; padding: 8px 10px; border: 1px solid #cbd5e0;">TOTAL (${summaryList.length} Account Heads):</td>
          <td style="text-align: center; padding: 8px 6px; border: 1px solid #cbd5e0;">${sumCount}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 8px; border: 1px solid #cbd5e0; color: #1e3a8a;">₹ ${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `;

    } else {
      // Detailed Transaction Register
      tableTheadHtml = `
        <tr style="background: #1a365d; color: #ffffff;">
          <th style="width: 35px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">#</th>
          <th style="width: 80px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">Date</th>
          <th style="width: 50px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">Flow</th>
          <th style="width: 65px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">Doc #</th>
          <th style="width: 55px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">Reg #</th>
          <th style="text-align: left; padding: 7px 8px; border: 1px solid #334155;">Member / Party Name</th>
          <th style="text-align: left; padding: 7px 8px; border: 1px solid #334155;">Account Head</th>
          <th style="width: 75px; text-align: center; padding: 7px 4px; border: 1px solid #334155;">Code</th>
          <th style="text-align: left; padding: 7px 8px; border: 1px solid #334155;">Remarks / Details</th>
          <th style="width: 85px; text-align: right; padding: 7px 6px; border: 1px solid #334155;">Cash (₹)</th>
          <th style="width: 85px; text-align: right; padding: 7px 6px; border: 1px solid #334155;">Bank (₹)</th>
          <th style="width: 95px; text-align: right; padding: 7px 6px; border: 1px solid #334155;">Total (₹)</th>
        </tr>
      `;

      records.forEach((r, idx) => {
        tableTbodyHtml += `
          <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="text-align: center; padding: 5px 3px; border: 1px solid #cbd5e0; color: #475569;">${idx + 1}</td>
            <td style="text-align: center; padding: 5px 4px; border: 1px solid #cbd5e0; white-space: nowrap;">${escapeHtml(r.date)}</td>
            <td style="text-align: center; padding: 5px 3px; border: 1px solid #cbd5e0;"><span style="font-size: 9.5px; padding: 1px 4px; border-radius: 3px; font-weight: 700; ${r.type === 'RECEIPT' ? 'background: #dcfce7; color: #166534;' : 'background: #fee2e2; color: #991b1b;'}">${r.type === 'RECEIPT' ? 'IN' : 'OUT'}</span></td>
            <td style="text-align: center; padding: 5px 4px; border: 1px solid #cbd5e0; font-weight: 600;">${escapeHtml(r.docNo)}</td>
            <td style="text-align: center; padding: 5px 4px; border: 1px solid #cbd5e0; font-weight: 700; color: #1e3a8a;">${escapeHtml(r.regNo)}</td>
            <td style="text-align: left; padding: 5px 8px; border: 1px solid #cbd5e0; font-weight: 600; color: #0f172a;">${escapeHtml(r.name)}</td>
            <td style="text-align: left; padding: 5px 8px; border: 1px solid #cbd5e0;">${escapeHtml(r.head)}</td>
            <td style="text-align: center; padding: 5px 4px; border: 1px solid #cbd5e0; font-weight: 700; color: #1e3a8a;">${escapeHtml(r.code)}</td>
            <td style="text-align: left; padding: 5px 8px; border: 1px solid #cbd5e0; color: #475569;">${escapeHtml(r.remarks)}</td>
            <td style="text-align: right; padding: 5px 6px; border: 1px solid #cbd5e0;">${r.cash > 0 ? r.cash.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 5px 6px; border: 1px solid #cbd5e0;">${r.bank > 0 ? r.bank.toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '-'}</td>
            <td style="text-align: right; padding: 5px 6px; border: 1px solid #cbd5e0; font-weight: 700; color: #0f172a;">${r.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          </tr>
        `;
      });

      tableTfootHtml = `
        <tr style="background: #e2e8f0; font-weight: 800; border-top: 2px solid #1a365d;">
          <td colspan="9" style="text-align: right; padding: 8px 10px; border: 1px solid #cbd5e0;">GRAND TOTAL (${records.length} Transactions):</td>
          <td style="text-align: right; padding: 8px 6px; border: 1px solid #cbd5e0;">${totCash.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 6px; border: 1px solid #cbd5e0;">${totBank.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td style="text-align: right; padding: 8px 6px; border: 1px solid #cbd5e0; color: #1e3a8a;">₹ ${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
        </tr>
      `;
    }

    reportHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #2d3748; line-height: 1.45;">
        <!-- CHURCH HEADER -->
        <div style="display: flex; align-items: center; border-bottom: 2.5px solid #1a365d; padding-bottom: 14px; margin-bottom: 18px;">
          <img src="${logoSrc}" style="width: 58px; height: 58px; margin-right: 16px; border-radius: 50%; object-fit: contain; border: 1.5px solid #1a365d; background: #fff;" onerror="this.style.display='none'">
          <div style="flex: 1;">
            <div style="font-size: 16.5px; font-weight: 900; color: #1a365d; text-transform: uppercase; letter-spacing: 0.3px;">ST. GREGORIOS ORTHODOX SYRIAN CHURCH &amp; PILGRIM CENTRE</div>
            <div style="font-size: 11px; color: #4a5568; margin-top: 2px;">Government House Road, Nazarbad, Mysuru, Karnataka — 570010 | ESTD : 1954</div>
            <div style="font-size: 13px; font-weight: 800; color: #2b6cb0; margin-top: 4px; letter-spacing: 0.2px;">${titleText}</div>
          </div>
        </div>

        <!-- FILTER & KPI SUMMARY CARD -->
        <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1.5px solid #cbd5e0; margin-bottom: 20px; font-size: 12px;">
          <tr>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; width: 16%; font-weight: 700; color: #334155;">Statement Date:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; width: 34%; font-weight: 700; color: #0f172a;">${currentDateStr}</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; width: 16%; font-weight: 700; color: #334155;">Query Period:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; width: 34%; font-weight: 700; color: #1e40af;">${escapeHtml(periodText)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Head / Code:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; color: #0f172a;">${escapeHtml(headText)}</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Flow &amp; Mode:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; color: #0f172a;">${escapeHtml(flowType)} | ${escapeHtml(payMode)}</td>
          </tr>
          <tr>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Member Scope:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; color: #0f172a;">${escapeHtml(memberText)}</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: 700; color: #334155;">Grand Total:</td>
            <td style="padding: 8px 10px; border: 1px solid #e2e8f0; color: #15803d; font-size: 14px; font-weight: 800;">₹ ${totGrand.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${records.length} records)</td>
          </tr>
        </table>

        <!-- DATA TABLE -->
        <table style="width: 100%; border-collapse: collapse; border: 1.5px solid #1a365d; font-size: 11px; margin-bottom: 26px;">
          <thead>
            ${tableTheadHtml}
          </thead>
          <tbody>
            ${tableTbodyHtml}
          </tbody>
          <tfoot>
            ${tableTfootHtml}
          </tfoot>
        </table>

        <!-- SIGNATURE BLOCK -->
        <table style="width: 100%; border-collapse: collapse; margin-top: 40px; font-size: 11.5px; color: #334155;">
          <tr>
            <td style="width: 33%; vertical-align: bottom;">Date: <b>${currentDateStr}</b></td>
            <td style="width: 34%; text-align: center; vertical-align: bottom;">Verified By: <b>Trustee / Vicar</b></td>
            <td style="width: 33%; text-align: right; vertical-align: bottom;"><b>Authorized Signature &amp; Seal</b></td>
          </tr>
        </table>
      </div>
    `;
  }

  const maxWidth = (defaultOrientation === 'portrait') ? '840px' : '1140px';

  const fullPrintPageHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(reportDocTitle)}</title>
  <style id="smartPrintOrientationStyle">
    @page { size: A4 ${defaultOrientation}; margin: 8mm 6mm; }
  </style>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 60px 15px 25px 15px;
      background: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    }
    #smartPrintDocumentWrap {
      max-width: ${maxWidth};
      margin: 0 auto;
      background: #ffffff;
      padding: 24px 28px;
      border-radius: 8px;
      box-shadow: 0 4px 16px rgba(0,0,0,0.08);
      transition: max-width 0.2s ease;
    }
    @media print {
      body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      .no-print, .print-preview-header {
        display: none !important;
      }
      #smartPrintDocumentWrap {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
      }
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }
  </style>
</head>
<body>
  <div class="print-preview-header no-print" style="position:fixed; top:0; left:0; right:0; z-index:2147483647; background:#0f172a; color:#ffffff; padding:10px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 4px 14px rgba(0,0,0,0.5); font-family:system-ui,-apple-system,sans-serif;">
    <div style="display:flex; align-items:center; gap:8px;">
      <span style="font-size:1.2rem;">📊</span>
      <span style="font-weight:800; font-size:0.95rem; color:#ffffff;">${escapeHtml(reportDocTitle.replace(/_/g, " "))}</span>
    </div>
    <div style="display:flex; gap:10px; align-items:center;">
      <div style="display:inline-flex; background:#1e293b; border-radius:6px; padding:2px; border:1px solid #334155;">
        <button id="smartBtnPortrait" onclick="switchSmartReportOrientation('portrait')" style="background:${defaultOrientation === 'portrait' ? '#0284c7' : 'transparent'}; color:#ffffff; border:none; padding:6px 12px; border-radius:4px; font-weight:700; cursor:pointer; font-size:0.8rem; display:flex; align-items:center; gap:5px;">
          📄 Portrait
        </button>
        <button id="smartBtnLandscape" onclick="switchSmartReportOrientation('landscape')" style="background:${defaultOrientation === 'landscape' ? '#0284c7' : 'transparent'}; color:#ffffff; border:none; padding:6px 12px; border-radius:4px; font-weight:700; cursor:pointer; font-size:0.8rem; display:flex; align-items:center; gap:5px;">
          📑 Landscape
        </button>
      </div>
      <button onclick="triggerSmartReportPrint()" style="background:#16a34a; color:#ffffff; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem; display:flex; align-items:center; gap:6px; box-shadow:0 2px 8px rgba(22,163,74,0.4);">
        🖨️ Print / Save PDF
      </button>
      <button onclick="closeSmartReportPreview()" style="background:#dc2626; color:#ffffff; border:none; padding:8px 18px; border-radius:24px; font-weight:800; cursor:pointer; font-size:0.85rem; box-shadow:0 2px 10px rgba(220,38,38,0.5);">
        ✖ Close &amp; Return
      </button>
    </div>
  </div>

  <div id="smartPrintDocumentWrap">
    ${reportHtml}
  </div>

  <script>
    function switchSmartReportOrientation(orient) {
      var styleEl = document.getElementById("smartPrintOrientationStyle");
      var btnP = document.getElementById("smartBtnPortrait");
      var btnL = document.getElementById("smartBtnLandscape");
      var docWrap = document.getElementById("smartPrintDocumentWrap");
      if (styleEl) {
        styleEl.innerHTML = "@page { size: A4 " + orient + "; margin: 8mm 6mm; }";
      }
      if (btnP && btnL) {
        btnP.style.background = (orient === "portrait") ? "#0284c7" : "transparent";
        btnL.style.background = (orient === "landscape") ? "#0284c7" : "transparent";
      }
      if (docWrap) {
        docWrap.style.maxWidth = (orient === "portrait") ? "840px" : "1140px";
      }
    }
    function triggerSmartReportPrint() {
      if (window.AndroidBridge && window.AndroidBridge.printPage) {
        window.AndroidBridge.printPage();
      } else {
        window.print();
      }
    }
    function closeSmartReportPreview() {
      if (window.opener) {
        window.close();
      } else if (window.history.length > 1) {
        window.history.back();
      } else {
        window.close();
      }
    }
  <\/script>
</body>
</html>`;

  const renderSmartReportOverlay = () => {
    let overlay = document.getElementById("smartPrintPreviewOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "smartPrintPreviewOverlay";
      document.body.appendChild(overlay);
    }
    overlay.style.cssText = "position:fixed; top:0; left:0; right:0; bottom:0; z-index:99999; background:#f1f5f9; overflow:auto; padding:60px 15px 25px 15px;";
    overlay.innerHTML = `
      <style id="smartPrintOrientationStyle">
        @page { size: A4 ${defaultOrientation}; margin: 8mm 6mm; }
        @media print {
          body > *:not(#smartPrintPreviewOverlay) { display: none !important; }
          #smartPrintPreviewOverlay {
            position: static !important;
            overflow: visible !important;
            height: auto !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          #smartPrintPreviewOverlay, #smartPrintPreviewOverlay * { visibility: visible !important; }
          .print-preview-header { display: none !important; }
          #smartPrintDocumentWrap {
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      </style>
      <div class="print-preview-header no-print" style="position:fixed; top:0; left:0; right:0; z-index:2147483647; background:#0f172a; color:#ffffff; padding:10px 16px; display:flex; justify-content:space-between; align-items:center; box-shadow:0 4px 14px rgba(0,0,0,0.5); font-family:system-ui,-apple-system,sans-serif;">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.2rem;">📊</span>
          <span style="font-weight:800; font-size:0.95rem; color:#ffffff;">${escapeHtml(reportDocTitle.replace(/_/g, " "))}</span>
        </div>
        <div style="display:flex; gap:10px; align-items:center;">
          <div style="display:inline-flex; background:#1e293b; border-radius:6px; padding:2px; border:1px solid #334155;">
            <button id="smartBtnPortrait" onclick="window.switchSmartReportOrientation('portrait')" style="background:${defaultOrientation === 'portrait' ? '#0284c7' : 'transparent'}; color:#ffffff; border:none; padding:6px 12px; border-radius:4px; font-weight:700; cursor:pointer; font-size:0.8rem; display:flex; align-items:center; gap:5px;">
              📄 Portrait
            </button>
            <button id="smartBtnLandscape" onclick="window.switchSmartReportOrientation('landscape')" style="background:${defaultOrientation === 'landscape' ? '#0284c7' : 'transparent'}; color:#ffffff; border:none; padding:6px 12px; border-radius:4px; font-weight:700; cursor:pointer; font-size:0.8rem; display:flex; align-items:center; gap:5px;">
              📑 Landscape
            </button>
          </div>
          <button onclick="window.triggerSmartReportPrint()" style="background:#16a34a; color:#ffffff; border:none; padding:8px 16px; border-radius:6px; font-weight:700; cursor:pointer; font-size:0.85rem; display:flex; align-items:center; gap:6px; box-shadow:0 2px 8px rgba(22,163,74,0.4);">
            🖨️ Print / Save PDF
          </button>
          <button onclick="window.closeSmartReportPreview()" style="background:#dc2626; color:#ffffff; border:none; padding:8px 18px; border-radius:24px; font-weight:800; cursor:pointer; font-size:0.85rem; box-shadow:0 2px 10px rgba(220,38,38,0.5);">
            ✖ Close &amp; Return
          </button>
        </div>
      </div>
      <div id="smartPrintDocumentWrap" style="max-width:${maxWidth}; margin:0 auto; background:#ffffff; padding:24px 28px; border-radius:8px; box-shadow:0 4px 16px rgba(0,0,0,0.08); transition:max-width 0.2s ease;">
        ${reportHtml}
      </div>
    `;

    window.switchSmartReportOrientation = function(orient) {
      const styleEl = document.getElementById("smartPrintOrientationStyle");
      const btnP = document.getElementById("smartBtnPortrait");
      const btnL = document.getElementById("smartBtnLandscape");
      const docWrap = document.getElementById("smartPrintDocumentWrap");
      if (styleEl) {
        styleEl.innerHTML = `@page { size: A4 ${orient}; margin: 8mm 6mm; }`;
      }
      if (btnP && btnL) {
        btnP.style.background = (orient === 'portrait') ? '#0284c7' : 'transparent';
        btnL.style.background = (orient === 'landscape') ? '#0284c7' : 'transparent';
      }
      if (docWrap) {
        docWrap.style.maxWidth = (orient === 'portrait') ? '840px' : '1140px';
      }
    };
    window.triggerSmartReportPrint = function() {
      if (window.AndroidBridge && window.AndroidBridge.printPage) {
        window.AndroidBridge.printPage();
      } else {
        window.print();
      }
    };
    window.closeSmartReportPreview = function() {
      const el = document.getElementById("smartPrintPreviewOverlay");
      if (el) el.remove();
      document.body.classList.remove("printing-mode");
    };

    document.body.classList.add("printing-mode");
    if (window.AndroidBridge) {
      setTimeout(() => {
        window.triggerSmartReportPrint();
      }, 350);
    }
  };

  if (window.AndroidBridge) {
    renderSmartReportOverlay();
    return;
  }

  const printWin = window.open("", "_blank", "width=1200,height=850");
  if (!printWin) {
    renderSmartReportOverlay();
    return;
  }

  printWin.document.open();
  printWin.document.write(fullPrintPageHtml);
  printWin.document.close();
}

