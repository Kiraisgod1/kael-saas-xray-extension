function scanPageDOM() {
  const html = document.documentElement.outerHTML.slice(0, 150000);
  const text = (document.body.innerText || "").slice(0, 40000);
  const sigs = {
    "Next.js": /__next|_next\/static/i, "React": /react|__react/i, "Vue/Nuxt": /__nuxt|_nuxt/i,
    "Tailwind": /tailwindcss|tw-/i, "Cloudflare": /cloudflare|cf-ray/i, "Supabase": /supabase/i,
    "Stripe": /js\.stripe\.com|stripe/i, "Paddle": /paddle\.com|paddle\.js/i,
    "GA4": /googletagmanager|gtag\(/i, "HubSpot": /hs-scripts|hubspot/i,
    "Intercom": /intercom/i, "Shopify": /cdn\.shopify\.com/i, "WordPress": /wp-content/i,
    "PostHog": /posthog/i, "Sentry": /sentry/i
  };
  const stack = Object.keys(sigs).filter(k => sigs[k].test(html));
  const priceMatches = [...new Set((text.match(/(?:US)?\$\s?\d{1,5}(?:[,\.]\d{2,3})?(?:\s*\/\s*(?:mo|month|yr|year))?/gi) || []).map(x => x.trim()))].slice(0, 12);
  const emails = [...new Set((text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g) || []))].slice(0, 5);
  const socials = [...new Set(Array.from(document.querySelectorAll("a[href]")).map(a => a.href).filter(h => /github\.com|x\.com|twitter\.com|linkedin\.com|t\.me\//i.test(h)))].slice(0, 6);
  const metaDesc = document.querySelector('meta[name="description"]')?.content || "";
  const hasJsonLd = !!document.querySelector('script[type="application/ld+json"]');
  return { url: location.href, title: document.title, stack, prices: priceMatches, emails, socials, h1Count: document.querySelectorAll("h1").length, hasJsonLd, metaDescLen: metaDesc.length };
}

let lastData = null;

async function getQuotaState() {
  const today = new Date().toISOString().slice(0, 10);
  const res = await chrome.storage.local.get(["kaelProKey", "kaelQuotaDay", "kaelQuotaUsed"]);
  const isPro = !!(res.kaelProKey && res.kaelProKey.startsWith("kael_pro_"));
  const used = res.kaelQuotaDay === today ? (res.kaelQuotaUsed || 0) : 0;
  return { isPro, used, today };
}

async function refreshBadge() {
  const q = await getQuotaState();
  document.getElementById("quotaBadge").textContent = q.isPro ? "PRO Unlimited" : `${Math.max(0, 10 - q.used)}/10 free today`;
}

document.getElementById("savePro").addEventListener("click", async () => {
  const k = document.getElementById("proKey").value.trim();
  if (k.startsWith("kael_pro_")) {
    await chrome.storage.local.set({ kaelProKey: k });
    refreshBadge();
  }
});

document.getElementById("scanBtn").addEventListener("click", async () => {
  const q = await getQuotaState();
  if (!q.isPro && q.used >= 10) {
    alert("Daily free limit (10 scans) reached! Unlock PRO ($9/mo) via PayPal or USDT TRC20.");
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: scanPageDOM });
  lastData = result;
  if (!q.isPro) {
    await chrome.storage.local.set({ kaelQuotaDay: q.today, kaelQuotaUsed: q.used + 1 });
    refreshBadge();
  }
  document.getElementById("results").classList.remove("hidden");
  document.getElementById("stackList").innerHTML = (result.stack.length ? result.stack : ["No signatures"]).map(s => `<span class="chip">${s}</span>`).join("");
  document.getElementById("priceList").innerHTML = (result.prices.length ? result.prices : ["None detected"]).map(p => `<span class="chip">${p}</span>`).join("");
  document.getElementById("seoInfo").textContent = `H1: ${result.h1Count} | Meta Desc: ${result.metaDescLen} chars | JSON-LD: ${result.hasJsonLd ? "Yes" : "No"}`;
  document.getElementById("socialInfo").textContent = `Emails: ${result.emails.join(", ") || "none"} | Socials: ${result.socials.length}`;
});

document.getElementById("copyJson").addEventListener("click", () => {
  if (lastData) navigator.clipboard.writeText(JSON.stringify(lastData, null, 2));
});

document.getElementById("dlCsv").addEventListener("click", () => {
  if (!lastData) return;
  const csv = "url,title,stack,prices,emails\n" + `"${lastData.url}","${lastData.title}","${lastData.stack.join("|")}","${lastData.prices.join("|")}","${lastData.emails.join("|")}"\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "saas-xray-scan.csv";
  a.click();
});

refreshBadge();
