import express from "express";
import axios from "axios";
import * as cheerio from "cheerio";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 4173;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

const BASE_URL = "https://balonaem.com";
const SESSION_TTL_MS = 30 * 60 * 1000;
const CLIENT_COOKIE_NAME = "CLONE_SID";
const client = axios.create({
  baseURL: BASE_URL,
  timeout: 12000,
  headers: {
    "User-Agent": "Mozilla/5.0 Codex Clone"
  }
});

const sessionStore = new Map();
const changeOrderStore = new Map();
let nextChangeOrderId = 1;
const changeOrderStatuses = new Set(["requested", "quoted", "approved", "rejected", "applied"]);
const LOCAL_USERS = [
  {
    id: process.env.LOCAL_LOGIN_ID || "interior_admin_2026",
    password: process.env.LOCAL_LOGIN_PASSWORD || "InQ!2026#BuildSafe",
    name: "인테리어 관리자"
  }
];

setInterval(() => {
  const now = Date.now();
  for (const [sid, session] of sessionStore.entries()) {
    if (now - Number(session?.lastUsedAt || 0) > SESSION_TTL_MS) {
      sessionStore.delete(sid);
    }
  }
}, 60 * 1000).unref();

function parseCookies(req) {
  const raw = req.headers.cookie || "";
  return raw
    .split(";")
    .map((v) => v.trim())
    .filter(Boolean)
    .reduce((acc, chunk) => {
      const idx = chunk.indexOf("=");
      if (idx <= 0) return acc;
      const key = chunk.slice(0, idx).trim();
      const val = chunk.slice(idx + 1).trim();
      acc[key] = decodeURIComponent(val);
      return acc;
    }, {});
}

function makeClientSid() {
  return crypto.randomBytes(18).toString("hex");
}

function getClientSession(req) {
  const now = Date.now();
  const entry = sessionStore.get(req.clientSid);
  if (!entry) return null;
  if (now - entry.lastUsedAt > SESSION_TTL_MS) {
    sessionStore.delete(req.clientSid);
    return null;
  }
  entry.lastUsedAt = now;
  return entry;
}

function setClientSession(req, patch) {
  const current = getClientSession(req) || {};
  sessionStore.set(req.clientSid, {
    ...current,
    ...patch,
    lastUsedAt: Date.now()
  });
}

function isLocalSession(req) {
  const session = getClientSession(req);
  return Boolean(session?.authMode === "local" && session?.localLoggedIn === true);
}

function findLocalUser(id, password) {
  return LOCAL_USERS.find((user) => user.id === String(id || "") && user.password === String(password || ""));
}

function authHeaders(req) {
  const session = getClientSession(req);
  if (!session?.phpSess) return {};
  return { Cookie: session.phpSess };
}

function mockQuery(req, keys = []) {
  const out = {};
  keys.forEach((key) => {
    if (req.query[key] !== undefined && req.query[key] !== null) {
      out[key] = String(req.query[key]);
    }
  });
  return out;
}

function parseQueryString(html) {
  const result = {};
  const rx = /queryString\.(\w+)\s*=\s*'([^']*)';/g;
  let match = rx.exec(html);
  while (match) {
    result[match[1]] = match[2];
    match = rx.exec(html);
  }
  return result;
}

function parseTotalItems(html) {
  const match = html.match(/totalItems:\s*(\d+)/);
  return match ? Number(match[1]) : 0;
}

function normalizeEstimateRowHtml(rowHtml) {
  return normalizeInlineValueExpr(
    rowHtml.replace(
      /onchange="update_info\('(\d+)'\s*,\s*'([^']+)'\s*,\s*\$\('option:selected', this\)\.val\(\)\);"/g,
      'onchange="update_info(\'$1\', \'$2\', this.value);"'
    )
  );
}

function normalizeInlineValueExpr(rowHtml) {
  return rowHtml
    .replace(/\$\('option:selected',\s*this\)\.val\(\)/g, "this.value")
    .replace(/\$\(this\)\.val\(\)/g, "this.value");
}

function parseEstimateRows(html) {
  const $ = cheerio.load(html);
  const rows = [];
  $(".sett_table.basic_table .item_box").each((_, el) => {
    const cls = ($(el).attr("class") || "").trim();
    if (cls.includes("item_tit")) return;
    const raw = $.html(el);
    const ciMatch = raw.match(/(?:copy_row|delete_row|contract_row|update_info)\('?([0-9]+)'?/);
    rows.push({
      cIndex: ciMatch ? Number(ciMatch[1]) : null,
      html: normalizeEstimateRowHtml(raw)
    });
  });
  return rows;
}

function parseContractRows(html) {
  const $ = cheerio.load(html);
  let headerHtml = "";
  const rows = [];
  $(".sett_table.basic_table .item_box").each((_, el) => {
    const cls = ($(el).attr("class") || "").trim();
    const raw = $.html(el);
    if (cls.includes("item_tit")) {
      headerHtml = raw;
      return;
    }
    const ciMatch = raw.match(/(?:copy_row|delete_row|contract_row|update_info|update_row|estimate_row|restore_row)\('?([0-9]+)'?/);
    rows.push({
      cIndex: ciMatch ? Number(ciMatch[1]) : null,
      html: normalizeEstimateRowHtml(raw)
    });
  });
  return { headerHtml, rows };
}

function parseMaterialsRows(html) {
  const $ = cheerio.load(html);
  const rows = [];
  let headerHtml = "";
  $(".sett_table.basic_table .item_box").each((_, el) => {
    const cls = ($(el).attr("class") || "").trim();
    const raw = $.html(el);
    if (cls.includes("item_tit")) {
      headerHtml = raw;
      return;
    }
    rows.push({
      mIndex: Number($(el).attr("data-mi") || 0),
      html: normalizeInlineValueExpr(raw)
    });
  });
  return { headerHtml, rows };
}

function parseTableRows(html, rowSelector = ".sett_table.basic_table .item_box", dataAttr = "") {
  const $ = cheerio.load(html);
  let headerHtml = "";
  const rows = [];
  $(rowSelector).each((_, el) => {
    const cls = ($(el).attr("class") || "").trim();
    const raw = $.html(el);
    if (cls.includes("item_tit")) {
      headerHtml = raw;
      return;
    }
    rows.push({
      key: dataAttr ? String($(el).attr(dataAttr) || "") : "",
      html: normalizeInlineValueExpr(raw)
    });
  });
  return { headerHtml, rows };
}

function isLoginRequiredPage(html) {
  return html.includes("로그인정보가 없습니다") || (html.includes('id="U_ID"') && html.includes("function login()"));
}

function parseAxiosError(err) {
  if (err?.code === "ECONNABORTED") return { status: 504, reason: "원본 서버 응답시간이 초과되었습니다." };
  if (err?.response) {
    const status = err.response.status || 500;
    if (status === 401 || status === 403) {
      return { status: 401, reason: "세션이 만료되었습니다. 다시 로그인해주세요." };
    }
    if (status >= 500) {
      return { status: 502, reason: "원본 서버 오류로 요청에 실패했습니다." };
    }
    return { status, reason: "원본 서버 요청이 거부되었습니다." };
  }
  return { status: 500, reason: String(err?.message || err || "요청 실패") };
}

function normalizeText(val) {
  return String(val || "").trim();
}

function normalizeNumber(val, fallback = 0) {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

async function ensureLogin(req) {
  if (isLocalSession(req)) return true;
  const home = await client.get("/page/home.php", {
    headers: authHeaders(req),
    validateStatus: () => true
  });
  const text = String(home.data || "");
  return !isLoginRequiredPage(text);
}

app.use((req, res, next) => {
  const cookies = parseCookies(req);
  let sid = cookies[CLIENT_COOKIE_NAME];
  if (!sid || !/^[0-9a-f]{36}$/i.test(sid)) {
    sid = makeClientSid();
  }
  req.clientSid = sid;
  res.cookie(CLIENT_COOKIE_NAME, sid, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_TTL_MS
  });
  next();
});

app.get("/api/health", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      const session = getClientSession(req);
      return res.json({
        ok: true,
        loggedIn: true,
        hasSession: true,
        userId: session?.userId || "",
        authMode: "local"
      });
    }
    const loggedIn = await ensureLogin(req);
    const session = getClientSession(req);
    res.json({ ok: true, loggedIn, hasSession: Boolean(session?.phpSess), userId: session?.userId || "", authMode: "remote" });
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { id, password } = req.body;
    const localUser = findLocalUser(id, password);
    if (localUser) {
      setClientSession(req, {
        authMode: "local",
        localLoggedIn: true,
        phpSess: "",
        userId: localUser.id,
        userName: localUser.name
      });
      return res.json({
        check: true,
        local: true,
        userId: localUser.id,
        userName: localUser.name,
        reason: "로컬 계정 로그인 성공"
      });
    }

    const response = await client.post(
      "/function/member_func.php?divide=login",
      new URLSearchParams({ U_ID: id || "", U_PASSWORD: password || "" }).toString(),
      {
        headers: {
          ...authHeaders(req),
          "Content-Type": "application/x-www-form-urlencoded"
        },
        validateStatus: () => true
      }
    );

    const setCookies = response.headers["set-cookie"] || [];
    const phpSess = setCookies.find((v) => String(v).startsWith("PHPSESSID="));
    if (phpSess) {
      setClientSession(req, {
        authMode: "remote",
        localLoggedIn: false,
        phpSess: String(phpSess).split(";")[0],
        userId: String(id || "")
      });
    }

    const data = response.data || {};
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ check: false, reason: mapped.reason });
  }
});

app.get("/api/estimate2", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      return res.json({
        ok: true,
        queryString: mockQuery(req, ["sd", "ed", "keyword", "listup", "page", "cstep"]),
        totalItems: 0,
        rows: []
      });
    }
    const params = new URLSearchParams();
    ["sd", "ed", "keyword", "listup", "page", "cstep"].forEach((k) => {
      if (req.query[k] !== undefined && req.query[k] !== null) {
        params.set(k, String(req.query[k]));
      }
    });

    const response = await client.get(`/page/contract/estimate2.php?${params.toString()}`, {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");

    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }

    const queryString = parseQueryString(html);
    const rows = parseEstimateRows(html);
    const totalItems = parseTotalItems(html);

    return res.json({ ok: true, queryString, totalItems, rows });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/contract/list", async (req, res) => {
  try {
    const pageType = String(req.query.pageType || "estimate2");
    if (isLocalSession(req)) {
      return res.json({
        ok: true,
        queryString: mockQuery(req, ["sd", "ed", "keyword", "listup", "page", "cstep"]),
        totalItems: 0,
        headerHtml: "",
        rows: [],
        pageType
      });
    }
    const pageMap = {
      estimate2: "/page/contract/estimate2.php",
      sample: "/page/contract/sample.php",
      manage: "/page/contract/manage.php",
      complete: "/page/contract/complete.php",
      trash: "/page/contract/trash.php"
    };
    const targetPath = pageMap[pageType] || pageMap.estimate2;

    const params = new URLSearchParams();
    ["sd", "ed", "keyword", "listup", "page", "cstep"].forEach((k) => {
      if (req.query[k] !== undefined && req.query[k] !== null) {
        params.set(k, String(req.query[k]));
      }
    });

    const response = await client.get(`${targetPath}?${params.toString()}`, {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");

    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }

    const queryString = parseQueryString(html);
    const totalItems = parseTotalItems(html);
    const { headerHtml, rows } = parseContractRows(html);
    return res.json({ ok: true, queryString, totalItems, headerHtml, rows, pageType });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/materials", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      return res.json({
        ok: true,
        queryString: mockQuery(req, ["keyword", "listup", "page", "mip"]),
        totalItems: 0,
        headerHtml: "",
        rows: []
      });
    }
    const params = new URLSearchParams();
    ["keyword", "listup", "page", "mip"].forEach((k) => {
      if (req.query[k] !== undefined && req.query[k] !== null) {
        params.set(k, String(req.query[k]));
      }
    });

    const response = await client.get(`/page/construct/materials.php?${params.toString()}`, {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");

    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }

    const queryString = parseQueryString(html);
    const totalItems = parseTotalItems(html);
    const { headerHtml, rows } = parseMaterialsRows(html);

    return res.json({ ok: true, queryString, totalItems, headerHtml, rows });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/calculate", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      return res.json({
        ok: true,
        queryString: mockQuery(req, ["keyword", "listup", "page"]),
        totalItems: 0,
        headerHtml: "",
        rows: []
      });
    }
    const params = new URLSearchParams();
    ["keyword", "listup", "page"].forEach((k) => {
      if (req.query[k] !== undefined && req.query[k] !== null) {
        params.set(k, String(req.query[k]));
      }
    });
    const response = await client.get(`/page/calculate/list2.php?${params.toString()}`, {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");
    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }
    const queryString = parseQueryString(html);
    const totalItems = parseTotalItems(html);
    const { headerHtml, rows } = parseTableRows(html, ".sett_table.basic_table .item_box");
    return res.json({ ok: true, queryString, totalItems, headerHtml, rows });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/vendor", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      return res.json({
        ok: true,
        queryString: mockQuery(req, ["keyword", "listup", "page"]),
        totalItems: 0,
        headerHtml: "",
        rows: []
      });
    }
    const params = new URLSearchParams();
    ["keyword", "listup", "page"].forEach((k) => {
      if (req.query[k] !== undefined && req.query[k] !== null) {
        params.set(k, String(req.query[k]));
      }
    });
    const response = await client.get(`/page/vendor/list.php?${params.toString()}`, {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");
    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }
    const queryString = parseQueryString(html);
    const totalItems = parseTotalItems(html);
    const { headerHtml, rows } = parseTableRows(html, ".sett_table.basic_table .item_box", "data-vi");
    return res.json({ ok: true, queryString, totalItems, headerHtml, rows });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/groups", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "get_group", {});
    return res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/schedule/events", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      return res.json({ check: true, row: [] });
    }
    const d = String(req.body.d || req.query.d || "");
    const response = await client.post(
      "/function/contract_vendor_func.php?divide=get_event_all",
      new URLSearchParams({ d }).toString(),
      {
        headers: {
          ...authHeaders(req),
          "Content-Type": "application/x-www-form-urlencoded"
        },
        validateStatus: () => true
      }
    );
    if (response.status >= 400) {
      const err = new Error(`Request failed: ${response.status}`);
      err.response = response;
      throw err;
    }
    return res.json(response.data || {});
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/mypage/summary", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      const session = getClientSession(req);
      return res.json({
        ok: true,
        summary: {
          id: session?.userId || "",
          name: session?.userName || "로컬 사용자",
          phone: "",
          email: "",
          company: "Local Demo"
        }
      });
    }
    const response = await client.get("/page/mypage/myinfo.php", {
      headers: authHeaders(req),
      validateStatus: () => true
    });
    const html = String(response.data || "");
    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "로그인이 필요합니다." });
    }
    const $ = cheerio.load(html);
    const summary = {
      id: String($("#U_ID").val() || ""),
      name: String($("#U_NAME").val() || ""),
      phone: String($("#U_PHONE").val() || ""),
      email: String($("#U_EMAIL").val() || ""),
      company: String($("#U_COMPANY").val() || "")
    };
    return res.json({ ok: true, summary });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

async function postContractAction(req, divide, body) {
  if (isLocalSession(req)) {
    const stamp = Date.now();
    if (divide === "insert_row" || divide === "copy_row") {
      return { check: true, info: { C_INDEX: stamp } };
    }
    return { check: true, info: {} };
  }
  const response = await client.post(
    `/function/contract_func.php?divide=${divide}`,
    new URLSearchParams(body).toString(),
    {
      headers: {
        ...authHeaders(req),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      validateStatus: () => true
    }
  );
  if (response.status >= 400) {
    const err = new Error(`Request failed: ${response.status}`);
    err.response = response;
    throw err;
  }
  return response.data;
}

async function postMaterialsAction(req, divide, body) {
  if (isLocalSession(req)) {
    const stamp = Date.now();
    if (divide === "insert_row") {
      return { check: true, info: { M_INDEX: stamp } };
    }
    if (divide === "use_check") {
      return { check: true, reason: "" };
    }
    return { check: true, info: {} };
  }
  const response = await client.post(
    `/function/materials_func.php?divide=${divide}`,
    new URLSearchParams(body).toString(),
    {
      headers: {
        ...authHeaders(req),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      validateStatus: () => true
    }
  );
  if (response.status >= 400) {
    const err = new Error(`Request failed: ${response.status}`);
    err.response = response;
    throw err;
  }
  return response.data;
}

async function postVendorAction(req, divide, body) {
  if (isLocalSession(req)) {
    const stamp = Date.now();
    if (divide === "insert_row") {
      return { check: true, info: { V_INDEX: stamp } };
    }
    if (divide === "search_subcontractor") {
      return {
        check: true,
        info: { S_INDEX: stamp, S_NAME: "로컬 협력업체", S_PHONE: String(body.S_PHONE || "") }
      };
    }
    return { check: true, info: {} };
  }
  const response = await client.post(
    `/function/vendor_func.php?divide=${divide}`,
    new URLSearchParams(body).toString(),
    {
      headers: {
        ...authHeaders(req),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      validateStatus: () => true
    }
  );
  if (response.status >= 400) {
    const err = new Error(`Request failed: ${response.status}`);
    err.response = response;
    throw err;
  }
  return response.data;
}

async function postVendorGroupAction(req, divide, body) {
  if (isLocalSession(req)) {
    if (divide === "get_group") {
      return { check: true, row: [] };
    }
    return { check: true, row: [] };
  }
  const response = await client.post(
    `/function/vendor_group_func.php?divide=${divide}`,
    new URLSearchParams(body).toString(),
    {
      headers: {
        ...authHeaders(req),
        "Content-Type": "application/x-www-form-urlencoded"
      },
      validateStatus: () => true
    }
  );
  if (response.status >= 400) {
    const err = new Error(`Request failed: ${response.status}`);
    err.response = response;
    throw err;
  }
  return response.data;
}

app.post("/api/estimate/insert", async (req, res) => {
  try {
    const data = await postContractAction(req, "insert_row", {});
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/estimate/copy", async (req, res) => {
  try {
    const cIndex = String(req.body.cIndex || "");
    const data = await postContractAction(req, "copy_row", {
      C_INDEX: cIndex,
      option: JSON.stringify({ newEstimate: false })
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/estimate/delete", async (req, res) => {
  try {
    const data = await postContractAction(req, "delete_row", {
      C_INDEX: String(req.body.cIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/estimate/contract", async (req, res) => {
  try {
    const data = await postContractAction(req, "contract_row", {
      C_INDEX: String(req.body.cIndex || ""),
      includeAmount: String(req.body.includeAmount || "N")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/estimate/update", async (req, res) => {
  try {
    const data = await postContractAction(req, "update_row", {
      C_INDEX: String(req.body.cIndex || ""),
      TARGET: String(req.body.target || ""),
      VALUE: String(req.body.value || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/contract/estimate", async (req, res) => {
  try {
    const data = await postContractAction(req, "estimate_row", {
      C_INDEX: String(req.body.cIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/contract/restore", async (req, res) => {
  try {
    const data = await postContractAction(req, "restore_row", {
      C_INDEX: String(req.body.cIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/materials/insert", async (req, res) => {
  try {
    const data = await postMaterialsAction(req, "insert_row", {
      M_IS_PUBLIC: String(req.body.mip || "Y")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/materials/update", async (req, res) => {
  try {
    const data = await postMaterialsAction(req, "update_row", {
      M_INDEX: String(req.body.mIndex || ""),
      TARGET: String(req.body.target || ""),
      VALUE: String(req.body.value ?? "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/materials/use-check", async (req, res) => {
  try {
    const data = await postMaterialsAction(req, "use_check", {
      M_INDEX: String(req.body.mIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/materials/delete", async (req, res) => {
  try {
    const data = await postMaterialsAction(req, "delete_row", {
      M_INDEX: String(req.body.mIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/insert", async (req, res) => {
  try {
    const data = await postVendorAction(req, "insert_row", {});
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/update", async (req, res) => {
  try {
    const data = await postVendorAction(req, "update_row", {
      V_INDEX: String(req.body.vIndex || ""),
      TARGET: String(req.body.target || ""),
      VALUE: String(req.body.value ?? "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/delete", async (req, res) => {
  try {
    const data = await postVendorAction(req, "delete_row", {
      V_INDEX: String(req.body.vIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/search-subcontractor", async (req, res) => {
  try {
    const data = await postVendorAction(req, "search_subcontractor", {
      S_PHONE: String(req.body.phone || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor/add-subcontractor", async (req, res) => {
  try {
    const data = await postVendorAction(req, "add_subcontractor", {
      SUBCONTRACTOR_INDEX: String(req.body.sIndex || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor-group/add", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "add_group", {});
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor-group/remove", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "remove_group", {
      gi: String(req.body.gi || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor-group/update", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "update_group", {
      gi: String(req.body.gi || ""),
      target: String(req.body.target || ""),
      value: String(req.body.value ?? "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor-group/add-vendor", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "add_vendor", {
      gi: String(req.body.gi || ""),
      vi: String(req.body.vi || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.post("/api/vendor-group/delete-vendor", async (req, res) => {
  try {
    const data = await postVendorGroupAction(req, "delete_vendor", {
      gi: String(req.body.gi || ""),
      vi: String(req.body.vi || "")
    });
    res.json(data);
  } catch (err) {
    const mapped = parseAxiosError(err);
    res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.get("/api/change-orders", (req, res) => {
  try {
    const keyword = normalizeText(req.query.keyword).toLowerCase();
    const status = normalizeText(req.query.status);

    let rows = [...changeOrderStore.values()].sort((a, b) => b.id - a.id);
    if (status && status !== "all") {
      rows = rows.filter((row) => row.status === status);
    }
    if (keyword) {
      rows = rows.filter((row) =>
        [row.contractTitle, row.reason, row.customerName].some((v) => String(v || "").toLowerCase().includes(keyword))
      );
    }

    const summary = rows.reduce(
      (acc, row) => {
        if (row.status === "approved" || row.status === "applied") {
          acc.approvedDeltaCost += Number(row.deltaCost || 0);
          acc.approvedDeltaDays += Number(row.deltaDays || 0);
        } else if (row.status === "requested" || row.status === "quoted") {
          acc.pendingCount += 1;
        }
        return acc;
      },
      { approvedDeltaCost: 0, approvedDeltaDays: 0, pendingCount: 0 }
    );

    return res.json({ ok: true, rows, totalItems: rows.length, summary });
  } catch (err) {
    return res.status(500).json({ ok: false, reason: String(err?.message || err || "변경주문 조회 실패") });
  }
});

app.post("/api/change-orders", (req, res) => {
  try {
    const contractTitle = normalizeText(req.body.contractTitle);
    const customerName = normalizeText(req.body.customerName);
    const reason = normalizeText(req.body.reason);
    const deltaCost = normalizeNumber(req.body.deltaCost, 0);
    const deltaDays = Math.max(0, normalizeNumber(req.body.deltaDays, 0));
    const createdBy = normalizeText(req.body.createdBy) || "담당자";

    if (!contractTitle) {
      return res.status(400).json({ ok: false, reason: "계약명을 입력해주세요." });
    }
    if (!reason) {
      return res.status(400).json({ ok: false, reason: "변경 사유를 입력해주세요." });
    }

    const now = new Date().toISOString();
    const row = {
      id: nextChangeOrderId++,
      contractTitle,
      customerName,
      reason,
      deltaCost,
      deltaDays,
      status: "requested",
      createdBy,
      createdAt: now,
      updatedAt: now,
      history: [{ status: "requested", at: now, by: createdBy, memo: "등록" }]
    };
    changeOrderStore.set(row.id, row);
    return res.json({ ok: true, row });
  } catch (err) {
    return res.status(500).json({ ok: false, reason: String(err?.message || err || "변경주문 등록 실패") });
  }
});

app.put("/api/change-orders/:id/status", (req, res) => {
  try {
    const id = Number(req.params.id);
    const status = normalizeText(req.body.status);
    const actor = normalizeText(req.body.actor) || "담당자";
    const memo = normalizeText(req.body.memo);

    if (!changeOrderStatuses.has(status)) {
      return res.status(400).json({ ok: false, reason: "유효하지 않은 상태입니다." });
    }

    const row = changeOrderStore.get(id);
    if (!row) {
      return res.status(404).json({ ok: false, reason: "변경주문을 찾을 수 없습니다." });
    }

    const now = new Date().toISOString();
    row.status = status;
    row.updatedAt = now;
    row.history.push({ status, at: now, by: actor, memo: memo || "" });
    changeOrderStore.set(id, row);
    return res.json({ ok: true, row });
  } catch (err) {
    return res.status(500).json({ ok: false, reason: String(err?.message || err || "상태 변경 실패") });
  }
});

app.delete("/api/change-orders/:id", (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!changeOrderStore.has(id)) {
      return res.status(404).json({ ok: false, reason: "변경주문을 찾을 수 없습니다." });
    }
    changeOrderStore.delete(id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, reason: String(err?.message || err || "삭제 실패") });
  }
});

function toLocalSubpageLink(href) {
  return `/subpage.html?target=${encodeURIComponent(href)}`;
}

function sanitizeSubpageHtml(html) {
  const $ = cheerio.load(html);
  $("script").remove();

  $('a[href^="/page/"]').each((_, el) => {
    const href = $(el).attr("href");
    if (href) {
      $(el).attr("href", toLocalSubpageLink(href));
    }
  });

  $("img[src], link[href]").each((_, el) => {
    const tag = el.tagName?.toLowerCase();
    const attr = tag === "link" ? "href" : "src";
    const val = $(el).attr(attr);
    if (!val) return;
    if (val.startsWith("//")) {
      $(el).attr(attr, `https:${val}`);
      return;
    }
    if (val.startsWith("/")) {
      $(el).attr(attr, `${BASE_URL}${val}`);
    }
  });

  const title = $("title").first().text().trim();
  const content = $("#container").length ? $("#container").first().html() : $("body").html();
  const styleHrefs = $("link[rel='stylesheet']")
    .map((_, el) => $(el).attr("href"))
    .get();

  return {
    title: title || "서브페이지",
    styleHrefs: styleHrefs
      .filter(Boolean)
      .map((href) => (href.startsWith("/") ? `${BASE_URL}${href}` : href))
      .filter((v) => /^https?:\/\//.test(v)),
    content: content || "<div>콘텐츠를 불러오지 못했습니다.</div>"
  };
}

app.get("/api/subpage", async (req, res) => {
  try {
    if (isLocalSession(req)) {
      const target = String(req.query.target || "");
      return res.json({
        ok: true,
        title: "로컬 데모 페이지",
        styleHrefs: [],
        content: `<div style="padding:16px">로컬 로그인 모드입니다.<br>요청한 원본 경로: ${target || "-"}</div>`,
        target
      });
    }
    const target = String(req.query.target || "");
    if (!target.startsWith("/page/")) {
      return res.status(400).json({ ok: false, reason: "잘못된 서브페이지 경로입니다." });
    }

    const response = await client.get(target, {
      headers: authHeaders(req),
      validateStatus: () => true
    });

    const html = String(response.data || "");
    if (isLoginRequiredPage(html)) {
      return res.status(401).json({ ok: false, reason: "세션이 만료되었습니다. 다시 로그인해주세요." });
    }
    if (response.status >= 400) {
      return res.status(502).json({ ok: false, reason: "서브페이지를 불러오지 못했습니다." });
    }

    const payload = sanitizeSubpageHtml(html);
    return res.json({ ok: true, ...payload, target });
  } catch (err) {
    const mapped = parseAxiosError(err);
    return res.status(mapped.status).json({ ok: false, reason: mapped.reason });
  }
});

app.listen(port, () => {
  console.log(`Clone server running at http://127.0.0.1:${port}`);
});
