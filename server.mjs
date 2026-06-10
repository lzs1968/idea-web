import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "public");

const PORT = Number(process.env.PORT || 5173);
const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(
  /\/$/,
  ""
);
const LOCAL_LLM_MODEL = process.env.LOCAL_LLM_MODEL || process.env.OLLAMA_MODEL || "qwen3:14b";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  return JSON.parse(raw);
}

function extractText(response) {
  if (typeof response?.message?.content === "string") return response.message.content;
  if (typeof response?.response === "string") return response.response;
  if (typeof response?.output_text === "string") return response.output_text;

  const pieces = [];
  for (const item of response?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === "string") pieces.push(content.text);
      if (typeof content?.content === "string") pieces.push(content.content);
    }
  }

  const firstChoice = response?.choices?.[0]?.message?.content;
  if (typeof firstChoice === "string") pieces.push(firstChoice);
  return pieces.join("\n").trim();
}

function stripThinking(text) {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
}

function parseModelJson(text) {
  const trimmed = stripThinking(text);
  if (!trimmed) throw new Error("本地模型返回为空。");

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced || trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("无法解析本地模型返回的 JSON。");
  }
}

function clampText(value, max = 30) {
  return String(value || "").trim().slice(0, max);
}

function normalizeTerms(payload, existing = []) {
  const blocked = new Set(existing.map((term) => String(term).trim()));
  const rawTerms = Array.isArray(payload?.terms) ? payload.terms : [];
  const seen = new Set();

  return rawTerms
    .map((item) => ({
      zh: clampText(item?.zh || item?.word || item?.term, 12),
      en: clampText(item?.en || item?.english || item?.translation, 34),
      note: clampText(item?.note || item?.reason || item?.hint, 40),
      style: clampText(item?.style || "concept", 18)
    }))
    .filter((item) => item.zh && !blocked.has(item.zh))
    .filter((item) => item.zh.length >= 2 && !/[!?！？]{2,}/.test(item.zh))
    .filter((item) => {
      const key = `${item.zh}|${item.en}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

function normalizeIdeas(payload) {
  const rawIdeas = Array.isArray(payload?.ideas) ? payload.ideas : [];
  return rawIdeas
    .map((item) => ({
      title: clampText(item?.title || item?.name, 24),
      summary: clampText(item?.summary || item?.description || item?.idea, 140),
      tags: Array.isArray(item?.tags)
        ? item.tags.map((tag) => clampText(tag, 12)).filter(Boolean).slice(0, 4)
        : []
    }))
    .filter((item) => item.title && item.summary)
    .slice(0, 6);
}

function normalizeSeedEnglish(payload) {
  return clampText(payload?.seed_en || payload?.seedEn || payload?.english || payload?.en, 34);
}

async function callLocalLLM(messages, maxOutputTokens = 1800) {
  const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: LOCAL_LLM_MODEL,
      messages,
      stream: false,
      format: "json",
      think: false,
      options: {
        temperature: 0.35,
        top_p: 0.78,
        num_predict: maxOutputTokens
      }
    })
  });

  const text = await response.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = { raw: text };
  }

  if (!response.ok) {
    const detail = payload?.error?.message || payload?.message || text;
    const error = new Error(detail || "本地 LLM 请求失败。");
    error.status = response.status;
    throw error;
  }

  const outputText = extractText(payload);
  return parseModelJson(outputText);
}

function systemMessage() {
  return {
    role: "system",
    content:
      "/no_think\n你是一个中文创意发散助手。只输出严格 JSON，不要 Markdown。优先保证相关、自然、好理解，再适度有画面感。不要生造怪词，不要强行玩梗，不要把多个词硬拼成尴尬短语。英文翻译简短自然。"
  };
}

async function handleExpand(req, res) {
  try {
    const body = await readJson(req);
    const seed = clampText(body.seed, 40);
    const anchor = clampText(body.anchor, 30);
    const selected = Array.isArray(body.selected)
      ? body.selected.map((item) => clampText(item, 24)).filter(Boolean)
      : [];
    const existing = Array.isArray(body.existing)
      ? body.existing.map((item) => clampText(item, 24)).filter(Boolean)
      : [];

    if (!seed) {
      sendJson(res, 400, { error: "请输入词语。" });
      return;
    }

    const userPrompt = [
      `围绕「${seed}」扩散 8 个高相关词。`,
      anchor ? `当前点击/连接的词语是「${anchor}」。` : "",
      selected.length
        ? `当前用户已选择的词语：${selected.join("、")}。这些只是语境参考，不要强行拼接成怪词。`
        : "",
      existing.length ? `不要重复这些已有词：${existing.join("、")}。` : "",
      "每个词必须能让普通中文用户一眼理解它和种子词的关系。",
      "词语长度以 2 到 6 个汉字为主，最多 8 个汉字；不要输出夸张标题、无意义热梗、错位搭配、英文音译梗。",
      "8 个词尽量覆盖：具体物件、典型场景、人物/用户、动作、情绪、视觉风格、痛点、可延展方向。",
      "note 用一句短话说明为什么相关。",
      '返回格式：{"seed_en":"Seed English","terms":[{"zh":"中文词","en":"English","note":"短理由","style":"类型"}]}'
    ]
      .filter(Boolean)
      .join("\n");

    const payload = await callLocalLLM([systemMessage(), { role: "user", content: `/no_think\n${userPrompt}` }]);
    const terms = normalizeTerms(payload, existing);
    sendJson(res, 200, { seedEn: normalizeSeedEnglish(payload), terms, model: LOCAL_LLM_MODEL });
  } catch (error) {
    sendJson(res, error.status || 500, { error: error.message || "生成失败。" });
  }
}

async function handleIdeas(req, res) {
  try {
    const body = await readJson(req);
    const selected = Array.isArray(body.selected)
      ? body.selected.map((item) => clampText(item, 24)).filter(Boolean)
      : [];
    const ideaType = clampText(body.ideaType, 32);

    if (selected.length < 2) {
      sendJson(res, 400, { error: "请至少选择 2 个词。" });
      return;
    }

    const userPrompt = [
      `用这些词组合生成 6 个创意方案：${selected.join("、")}。`,
      ideaType ? `方案类型优先靠近：${ideaType}。` : "",
      "创意可以是产品、活动、短视频栏目、空间装置、品牌玩法或互动工具。保持中文表达，具体、顺口、可执行；不要为了网感生造怪名字。",
      '返回格式：{"ideas":[{"title":"方案名","summary":"一句话方案说明","tags":["标签1","标签2"]}]}'
    ]
      .filter(Boolean)
      .join("\n");

    const payload = await callLocalLLM(
      [systemMessage(), { role: "user", content: `/no_think\n${userPrompt}` }],
      1200
    );
    const ideas = normalizeIdeas(payload);
    sendJson(res, 200, { ideas, model: LOCAL_LLM_MODEL });
  } catch (error) {
    sendJson(res, error.status || 500, { error: error.message || "生成失败。" });
  }
}

async function serveStatic(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);
  const safePath = normalize(pathname === "/" ? "/index.html" : pathname).replace(
    /^(\.\.[/\\])+/,
    ""
  );
  const filePath = join(publicDir, safePath);

  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const content = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(content);
  } catch {
    const index = await readFile(join(publicDir, "index.html"));
    res.writeHead(200, {
      "Content-Type": mimeTypes[".html"],
      "Cache-Control": "no-cache"
    });
    res.end(index);
  }
}

const server = createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/api/expand") {
    await handleExpand(req, res);
    return;
  }

  if (req.method === "POST" && req.url === "/api/ideas") {
    await handleIdeas(req, res);
    return;
  }

  if (req.method === "GET") {
    await serveStatic(req, res);
    return;
  }

  sendJson(res, 405, { error: "Method Not Allowed" });
});

server.listen(PORT, () => {
  console.log(`Idea web app listening on http://localhost:${PORT}`);
});
