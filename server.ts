import { GoogleGenAI } from '@google/genai';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const JUDGE0_API_URL = (process.env.JUDGE0_API_URL || 'https://ce.judge0.com').replace(/\/+$/, '');
const JUDGE0_API_KEY = process.env.JUDGE0_API_KEY || '';
const JUDGE0_RAPIDAPI_HOST = process.env.JUDGE0_RAPIDAPI_HOST || '';
const AI_MODEL = 'gemini-4-hydrogen';
const GIT_SANDBOX_ROOT = path.resolve('/tmp', 'yuzucode-git');

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type CppStandard = 'cpp17' | 'cpp20' | 'cpp23';

interface Judge0Language {
  id: number;
  name: string;
}

interface Judge0SubmissionResponse {
  token?: string;
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  message?: string | null;
  time?: string | null;
  memory?: number | null;
  exit_code?: number | null;
  status?: {
    id: number;
    description: string;
  };
  error?: string;
}

let cachedLanguages: { fetchedAt: number; list: Judge0Language[] } | null = null;
const LANGUAGE_CACHE_TTL_MS = 60 * 60 * 1000;

function encodeBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function decodeBase64(b64: string | null | undefined): string {
  if (!b64 || typeof b64 !== 'string') return '';
  try {
    return Buffer.from(b64, 'base64').toString('utf8');
  } catch {
    return b64;
  }
}

function buildJudge0Headers(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (JUDGE0_API_KEY) {
    if (JUDGE0_RAPIDAPI_HOST || JUDGE0_API_URL.includes('rapidapi.com')) {
      headers['X-RapidAPI-Key'] = JUDGE0_API_KEY;
      if (JUDGE0_RAPIDAPI_HOST) {
        headers['X-RapidAPI-Host'] = JUDGE0_RAPIDAPI_HOST;
      }
    } else {
      headers['X-Auth-Token'] = JUDGE0_API_KEY;
    }
  }
  return headers;
}

function sanitizeCompilerOptions(rawOptions: unknown): { valid: boolean; flags: string[]; error?: string } {
  if (rawOptions === undefined || rawOptions === null || rawOptions === '') {
    return { valid: true, flags: [] };
  }
  if (typeof rawOptions !== 'string') {
    return { valid: false, flags: [], error: 'Compiler options must be a string.' };
  }
  if (rawOptions.length > 256) {
    return { valid: false, flags: [], error: 'Compiler options exceed maximum length (256 chars).' };
  }

  const allowedExact = new Set([
    '-O0',
    '-O1',
    '-O2',
    '-O3',
    '-Ofast',
    '-Os',
    '-Wall',
    '-Wextra',
    '-Werror',
    '-Wshadow',
    '-Wconversion',
    '-Wpedantic',
    '-pedantic',
    '-g',
    '-fno-omit-frame-pointer',
    '-fdiagnostics-color=never',
  ]);
  const macroPattern = /^-D[A-Za-z_][A-Za-z0-9_]{0,31}(=[A-Za-z0-9_]{1,32})?$/;

  const tokens = rawOptions
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    if (!allowedExact.has(token) && !macroPattern.test(token)) {
      return {
        valid: false,
        flags: [],
        error: `Unsupported or disallowed compiler option: "${token}". Allowed flags: -O0..-O3, -Ofast, -Os, -Wall, -Wextra, -Werror, -Wshadow, -Wconversion, -pedantic, -g, -D<MACRO>.`,
      };
    }
  }

  return { valid: true, flags: tokens };
}

function parseGccMajorVersion(name: string): number {
  const match = name.match(/GCC\s+(\d+)\./i);
  return match ? Number(match[1]) : 9;
}

async function fetchJudge0Languages(): Promise<Judge0Language[]> {
  if (cachedLanguages && Date.now() - cachedLanguages.fetchedAt < LANGUAGE_CACHE_TTL_MS) {
    return cachedLanguages.list;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${JUDGE0_API_URL}/languages`, {
      method: 'GET',
      headers: buildJudge0Headers(),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) {
      throw new Error('Invalid languages payload');
    }
    const cppList = data.filter(
      (item): item is Judge0Language =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Judge0Language).id === 'number' &&
        typeof (item as Judge0Language).name === 'string' &&
        (item as Judge0Language).name.toLowerCase().includes('c++')
    );
    cachedLanguages = { fetchedAt: Date.now(), list: cppList };
    return cppList;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveCppLanguage(standard: CppStandard): Promise<{ languageId: number; stdFlag: string; compilerName: string; note?: string }> {
  let cppLanguages: Judge0Language[] = [];
  try {
    cppLanguages = await fetchJudge0Languages();
  } catch {
    // Fallback to standard Judge0 CE C++ (GCC 9.2.0) ID 54 if /languages lookup fails
  }

  const gccLangs = cppLanguages
    .filter((l) => l.name.toLowerCase().includes('gcc'))
    .sort((a, b) => parseGccMajorVersion(b.name) - parseGccMajorVersion(a.name));

  const chosen = gccLangs[0] || cppLanguages[0] || { id: 54, name: 'C++ (GCC 9.2.0)' };
  const gccMajor = parseGccMajorVersion(chosen.name);

  if (standard === 'cpp17') {
    return { languageId: chosen.id, stdFlag: '-std=c++17', compilerName: chosen.name };
  }
  if (standard === 'cpp20') {
    if (gccMajor >= 10 || !chosen.name.toLowerCase().includes('gcc')) {
      return { languageId: chosen.id, stdFlag: '-std=c++20', compilerName: chosen.name };
    }
    return {
      languageId: chosen.id,
      stdFlag: '-std=c++2a',
      compilerName: chosen.name,
      note: `${chosen.name} uses -std=c++2a for C++20 support.`,
    };
  }

  if (gccMajor >= 11 || !chosen.name.toLowerCase().includes('gcc')) {
    return { languageId: chosen.id, stdFlag: '-std=c++23', compilerName: chosen.name };
  }
  return {
    languageId: chosen.id,
    stdFlag: '-std=c++2a',
    compilerName: chosen.name,
    note: `Upstream Judge0 CE instance runs ${chosen.name}, which does not support -std=c++23; compiled with -std=c++2a fallback.`,
  };
}

async function submitToJudge0(params: {
  sourceCode: string;
  stdin: string;
  standard: CppStandard;
  compilerOptions: string[];
  cpuTimeLimit: number;
  memoryLimit: number;
  compileOnly: boolean;
}) {
  const { languageId, stdFlag, compilerName, note } = await resolveCppLanguage(params.standard);
  const combinedFlags = [stdFlag, ...params.compilerOptions].join(' ');

  const payload = {
    source_code: encodeBase64(params.sourceCode),
    language_id: languageId,
    stdin: encodeBase64(params.stdin),
    compiler_options: combinedFlags,
    cpu_time_limit: params.compileOnly ? 1 : params.cpuTimeLimit,
    wall_time_limit: params.compileOnly ? 3 : Math.min(15, params.cpuTimeLimit + 3),
    memory_limit: params.memoryLimit,
  };

  const controller = new AbortController();
  const requestTimeout = setTimeout(() => controller.abort(), 22000);

  try {
    const createRes = await fetch(`${JUDGE0_API_URL}/submissions?base64_encoded=true&wait=true`, {
      method: 'POST',
      headers: buildJudge0Headers(),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!createRes.ok) {
      const text = await createRes.text().catch(() => '');
      return {
        ok: false as const,
        httpStatus: createRes.status === 429 ? 429 : 502,
        errorType: 'judge0_api_error' as const,
        message: `Judge0 API returned HTTP ${createRes.status}${createRes.status === 429 ? ' (Rate limit exceeded)' : ''}.`,
        details: text.slice(0, 500),
      };
    }

    let result = (await createRes.json()) as Judge0SubmissionResponse;
    if (!result || typeof result !== 'object') {
      return {
        ok: false as const,
        httpStatus: 502,
        errorType: 'invalid_response' as const,
        message: 'Judge0 returned an invalid non-object response.',
      };
    }

    if ((!result.status || result.status.id <= 2) && result.token) {
      const token = result.token;
      const pollStart = Date.now();
      while (Date.now() - pollStart < 15000) {
        await new Promise((r) => setTimeout(r, 600));
        const pollRes = await fetch(
          `${JUDGE0_API_URL}/submissions/${encodeURIComponent(token)}?base64_encoded=true`,
          {
            method: 'GET',
            headers: buildJudge0Headers(),
            signal: controller.signal,
          }
        );
        if (!pollRes.ok) {
          return {
            ok: false as const,
            httpStatus: 502,
            errorType: 'judge0_api_error' as const,
            message: `Judge0 polling returned HTTP ${pollRes.status}.`,
          };
        }
        result = (await pollRes.json()) as Judge0SubmissionResponse;
        if (result.status && result.status.id > 2) break;
      }
    }

    if (!result.status || typeof result.status.id !== 'number') {
      return {
        ok: false as const,
        httpStatus: 502,
        errorType: 'invalid_response' as const,
        message: 'Judge0 response is missing execution status.',
      };
    }

    const statusId = result.status.id;
    const statusDesc = result.status.description || 'Unknown';
    const stdout = params.compileOnly ? '' : decodeBase64(result.stdout);
    const stderr = decodeBase64(result.stderr);
    const compileOutput = decodeBase64(result.compile_output);
    const message = result.message ? decodeBase64(result.message) : '';
    const timeMs = result.time ? Math.round(parseFloat(result.time) * 1000) : 0;
    const memoryKb = typeof result.memory === 'number' ? result.memory : 0;
    const exitCode = typeof result.exit_code === 'number' ? result.exit_code : statusId === 3 ? 0 : null;

    let errorType: 'none' | 'compilation_error' | 'timeout' | 'runtime_error' | 'judge0_api_error' = 'none';
    if (statusId === 6) errorType = 'compilation_error';
    else if (statusId === 5) errorType = 'timeout';
    else if (statusId >= 7 && statusId <= 12) errorType = 'runtime_error';
    else if (statusId >= 13) errorType = 'judge0_api_error';

    return {
      ok: true as const,
      result: {
        statusId,
        statusDescription: params.compileOnly && statusId !== 6 ? 'Compiled Successfully' : statusDesc,
        errorType,
        stdout,
        stderr: [stderr, message].filter(Boolean).join('\n'),
        compileOutput,
        executionTimeMs: Number.isFinite(timeMs) ? timeMs : 0,
        memoryUsageKb: memoryKb,
        exitCode,
        compilerName,
        compilerFlags: combinedFlags,
        note,
      },
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false as const,
        httpStatus: 504,
        errorType: 'timeout' as const,
        message: 'Judge0 request timed out while waiting for compilation/execution.',
      };
    }
    return {
      ok: false as const,
      httpStatus: 502,
      errorType: 'network_error' as const,
      message: `Failed to connect to Judge0 service: ${err instanceof Error ? err.message : 'Unknown network error'}`,
    };
  } finally {
    clearTimeout(requestTimeout);
  }
}

/* ------------------------------------------------------------------ */
/* Git Sandbox Security Helpers                                       */
/* ------------------------------------------------------------------ */

function resolveProjectRepoDir(rawProjectId: unknown): string | null {
  if (typeof rawProjectId !== 'string') return null;
  const trimmed = rawProjectId.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(trimmed)) return null;
  const resolved = path.resolve(GIT_SANDBOX_ROOT, trimmed);
  if (!resolved.startsWith(GIT_SANDBOX_ROOT + path.sep)) return null;
  return resolved;
}

function sanitizeRepoRelativePath(rawFilePath: unknown, repoDir: string): string | null {
  if (typeof rawFilePath !== 'string') return null;
  const cleaned = rawFilePath.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('\0') || cleaned.includes('..') || cleaned.includes('\\') || cleaned.startsWith('-')) {
    return null;
  }
  const resolved = path.resolve(repoDir, cleaned);
  if (!resolved.startsWith(repoDir + path.sep)) return null;
  return cleaned;
}

function sanitizeBranchName(rawBranch: unknown): string | null {
  if (typeof rawBranch !== 'string') return null;
  const trimmed = rawBranch.trim();
  if (!trimmed || trimmed.startsWith('-') || trimmed.includes('..') || !/^[A-Za-z0-9._/-]{1,64}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

async function execGit(repoDir: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync('git', args, {
    cwd: repoDir,
    maxBuffer: 2 * 1024 * 1024,
  });
}

async function syncProjectFilesToRepo(
  repoDir: string,
  files: Array<{ name: string; content: string }>
): Promise<void> {
  const validRelPaths = new Set<string>();
  for (const f of files) {
    if (!f || typeof f.name !== 'string' || typeof f.content !== 'string') continue;
    const rel = sanitizeRepoRelativePath(f.name, repoDir);
    if (!rel || rel.startsWith('.git')) continue;
    const abs = path.resolve(repoDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const existing = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (existing !== f.content) {
      fs.writeFileSync(abs, f.content, 'utf8');
    }
    validRelPaths.add(rel);
  }

  // Remove stale tracked/working files that were deleted in IDE (never touch .git)
  const entries = fs.readdirSync(repoDir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name === '.git') continue;
    if (ent.isFile() && !validRelPaths.has(ent.name)) {
      fs.rmSync(path.join(repoDir, ent.name), { force: true });
    }
  }
}

async function collectGitStatusPayload(repoDir: string) {
  const gitDirExists = fs.existsSync(path.join(repoDir, '.git'));
  if (!gitDirExists) {
    return {
      initialized: false,
      branch: '',
      branches: [] as string[],
      files: [] as Array<{ path: string; indexStatus: string; workTreeStatus: string; status: string }>,
      commits: [] as Array<{ hash: string; shortHash: string; author: string; timestamp: number; message: string }>,
    };
  }

  let branch = 'main';
  try {
    const { stdout } = await execGit(repoDir, ['symbolic-ref', '--short', 'HEAD']);
    if (stdout.trim()) branch = stdout.trim();
  } catch {
    try {
      const { stdout } = await execGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']);
      if (stdout.trim()) branch = stdout.trim();
    } catch {
      // empty unborn repo
    }
  }

  let branches: string[] = [];
  try {
    const { stdout } = await execGit(repoDir, ['branch', '--format=%(refname:short)']);
    branches = stdout
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    branches = [];
  }
  if (!branches.includes(branch) && branch) {
    branches = [branch, ...branches];
  }

  const { stdout: statusOut } = await execGit(repoDir, ['status', '--porcelain=v1', '-uall']);
  const files = statusOut
    .split('\n')
    .filter((line) => line.length >= 4)
    .map((line) => {
      const indexStatus = line[0];
      const workTreeStatus = line[1];
      const rawPath = line.slice(3).trim();
      const filePath = rawPath.includes(' -> ') ? rawPath.split(' -> ').pop() || rawPath : rawPath;
      let status = 'modified';
      if (indexStatus === '?' && workTreeStatus === '?') status = 'untracked';
      else if (indexStatus === 'A' || workTreeStatus === 'A') status = 'added';
      else if (indexStatus === 'D' || workTreeStatus === 'D') status = 'deleted';
      return { path: filePath, indexStatus, workTreeStatus, status };
    });

  let commits: Array<{ hash: string; shortHash: string; author: string; timestamp: number; message: string }> = [];
  try {
    const { stdout: logOut } = await execGit(repoDir, [
      'log',
      '-n',
      '25',
      '--pretty=format:%H%x09%h%x09%an%x09%ct%x09%s',
    ]);
    commits = logOut
      .split('\n')
      .filter(Boolean)
      .map((row) => {
        const [hash, shortHash, author, tsStr, message] = row.split('\t');
        return {
          hash: hash || '',
          shortHash: shortHash || '',
          author: author || 'YuzuCode User',
          timestamp: (Number(tsStr) || 0) * 1000,
          message: message || '',
        };
      });
  } catch {
    commits = [];
  }

  return { initialized: true, branch, branches, files, commits };
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1.5mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'YuzuCode',
      judge0Configured: Boolean(JUDGE0_API_URL),
      hasApiKey: Boolean(JUDGE0_API_KEY),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  /* ---------------------------------------------------------------- */
  /* Gemini AI Assistant & Layout Assistant Routes                    */
  /* ---------------------------------------------------------------- */

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      model: AI_MODEL,
    });
  });

  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        errorType: 'ai_not_configured',
        message: 'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in environment secrets to enable AI Assistant.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : 'chat';
    const userPrompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    const fileName = typeof body.fileName === 'string' ? body.fileName.slice(0, 120) : 'main.cpp';
    const selection = typeof body.selection === 'string' ? body.selection.slice(0, 20000) : '';
    const code = typeof body.code === 'string' ? body.code.slice(0, 40000) : '';
    const compilerError = typeof body.compilerError === 'string' ? body.compilerError.slice(0, 8000) : '';

    if (!userPrompt && !code && !selection && !compilerError) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Provide prompt, code, selection, or error details.' });
      return;
    }

    const actionGuidance: Record<string, string> = {
      explain: 'Explain what this C++ code does clearly, step-by-step, highlighting edge cases.',
      debug: 'Diagnose the compiler or runtime bug described, explain root cause, and provide corrected C++ code in proposedCode.',
      fix: 'Fix errors in the C++ code and put the full corrected code in proposedCode.',
      generate: 'Generate clean, idiomatic C++ code satisfying the user request and put it in proposedCode.',
      refactor: 'Refactor the C++ code for readability and performance while preserving behavior; put the refactored code in proposedCode.',
      comments: 'Add concise, helpful technical comments/docstrings to the C++ code and return it in proposedCode.',
      complexity: 'Analyze Time Complexity and Space Complexity precisely (Big-O notation) and explain bottlenecks.',
      testcases: 'Design diverse C++ test cases (normal, boundary, stress/corner cases) with exact stdin and expected stdout.',
      review: 'Perform a thorough C++ code review checking bugs, undefined behavior, memory/overflow issues, and style; populate reviewIssues array and optionally proposedCode.',
      chat: 'Answer the C++ engineering question accurately and concisely. Include proposedCode only if the user explicitly wants modified code.',
    };

    const fullPrompt = [
      `You are an expert C++ & competitive programming assistant inside YuzuCode IDE.`,
      `Task mode: ${action} — ${actionGuidance[action] || actionGuidance.chat}`,
      `Respond strictly as a JSON object with keys:`,
      `- "reply": string (clear explanation/answer in the same language as the user's prompt when possible)`,
      `- "proposedCode": string (optional, ONLY include when producing or modifying C++ code; provide complete drop-in code without markdown fences)`,
      `- "reviewIssues": array of { "severity": "error"|"warn"|"info", "line": number|null, "title": string, "detail": string } (optional, populate for review/debug)`,
      `Active file: ${fileName}`,
      selection ? `Selected code snippet:\n\`\`\`cpp\n${selection}\n\`\`\`` : '',
      code ? `Full file context:\n\`\`\`cpp\n${code}\n\`\`\`` : '',
      compilerError ? `Compiler / Runtime Diagnostics:\n${compilerError}` : '',
      userPrompt ? `User Request:\n${userPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: fullPrompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      const text = response.text || '';
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        res.json({
          reply: typeof parsed.reply === 'string' ? parsed.reply : text,
          proposedCode: typeof parsed.proposedCode === 'string' ? parsed.proposedCode : undefined,
          reviewIssues: Array.isArray(parsed.reviewIssues) ? parsed.reviewIssues : undefined,
        });
      } catch {
        res.json({ reply: text });
      }
    } catch (err: unknown) {
      res.status(502).json({
        errorType: 'ai_error',
        message: err instanceof Error ? err.message : 'Gemini AI request failed.',
      });
    }
  });

  app.post('/api/ai/layout', async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        errorType: 'ai_not_configured',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, 500) : '';
    const availableWidgets = Array.isArray(body.availableWidgets)
      ? body.availableWidgets
          .filter(
            (w): w is { id: string; name: string; category: string } =>
              Boolean(w) &&
              typeof w === 'object' &&
              typeof (w as { id?: unknown }).id === 'string'
          )
          .slice(0, 60)
      : [];

    if (!goal || availableWidgets.length === 0) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Goal and availableWidgets are required.' });
      return;
    }

    const allowedIds = new Set(availableWidgets.map((w) => w.id));
    const catalogDesc = availableWidgets.map((w) => `${w.id} (${w.name} - ${w.category})`).join('\n');

    const prompt = `Design a YuzuCode 12-column IDE grid layout for the user's goal: "${goal}".
Use ONLY widget IDs from this exact list:
${catalogDesc}

Return strictly JSON:
{
  "layoutName": "short title <= 30 chars",
  "explanation": "1-2 sentences explaining this layout",
  "panels": [
    { "col": 0, "row": 0, "colSpan": 8, "rowSpan": 6, "widgetTypes": ["code-editor"] }
  ]
}
Grid rules: col in 0..11, col + colSpan <= 12, min colSpan 3, min rowSpan 3, non-overlapping tight panels.`;

    try {
      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });
      const parsed = JSON.parse(response.text || '{}') as Record<string, unknown>;
      const rawPanels = Array.isArray(parsed.panels) ? parsed.panels : [];
      const validatedPanels = rawPanels
        .map((p) => {
          if (!p || typeof p !== 'object') return null;
          const slot = p as Record<string, unknown>;
          const widgetTypes = (Array.isArray(slot.widgetTypes) ? slot.widgetTypes : []).filter(
            (id): id is string => typeof id === 'string' && allowedIds.has(id)
          );
          if (widgetTypes.length === 0) return null;
          const col = Math.max(0, Math.min(9, Math.round(Number(slot.col) || 0)));
          const colSpan = Math.max(2, Math.min(12 - col, Math.round(Number(slot.colSpan) || 4)));
          const row = Math.max(0, Math.min(20, Math.round(Number(slot.row) || 0)));
          const rowSpan = Math.max(2, Math.min(12, Math.round(Number(slot.rowSpan) || 4)));
          return { col, row, colSpan, rowSpan, widgetTypes };
        })
        .filter(Boolean);

      if (validatedPanels.length === 0) {
        res.status(422).json({
          errorType: 'ai_invalid_layout',
          message: 'AI could not produce a valid layout from registered catalog widgets.',
        });
        return;
      }

      res.json({
        layoutName: typeof parsed.layoutName === 'string' ? parsed.layoutName.slice(0, 48) : 'AI Workspace Layout',
        explanation: typeof parsed.explanation === 'string' ? parsed.explanation.slice(0, 300) : '',
        panels: validatedPanels,
      });
    } catch (err: unknown) {
      res.status(502).json({
        errorType: 'ai_error',
        message: err instanceof Error ? err.message : 'Failed to generate AI layout.',
      });
    }
  });

  /* ---------------------------------------------------------------- */
  /* Real Sandboxed Git Endpoints                                     */
  /* ---------------------------------------------------------------- */

  app.post('/api/git/sync-status', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    if (!repoDir) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Invalid projectId.' });
      return;
    }
    try {
      fs.mkdirSync(GIT_SANDBOX_ROOT, { recursive: true });
      if (fs.existsSync(path.join(repoDir, '.git')) && Array.isArray(body.files)) {
        await syncProjectFilesToRepo(repoDir, body.files as Array<{ name: string; content: string }>);
      }
      const status = await collectGitStatusPayload(repoDir);
      res.json(status);
    } catch (err: unknown) {
      res.status(500).json({
        errorType: 'git_error',
        message: err instanceof Error ? err.message : 'Git status failed.',
      });
    }
  });

  app.post('/api/git/init', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    if (!repoDir) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Invalid projectId.' });
      return;
    }
    try {
      fs.mkdirSync(repoDir, { recursive: true });
      if (!fs.existsSync(path.join(repoDir, '.git'))) {
        try {
          await execGit(repoDir, ['init', '-b', 'main']);
        } catch {
          await execGit(repoDir, ['init']);
        }
        await execGit(repoDir, ['config', 'user.name', 'YuzuCode User']);
        await execGit(repoDir, ['config', 'user.email', 'yuzucode@local.dev']);
      }
      if (Array.isArray(body.files)) {
        await syncProjectFilesToRepo(repoDir, body.files as Array<{ name: string; content: string }>);
      }
      const status = await collectGitStatusPayload(repoDir);
      res.json(status);
    } catch (err: unknown) {
      res.status(500).json({
        errorType: 'git_error',
        message: err instanceof Error ? err.message : 'Git init failed.',
      });
    }
  });

  app.post('/api/git/stage', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    try {
      if (body.all) {
        await execGit(repoDir, ['add', '-A']);
      } else if (Array.isArray(body.paths) && body.paths.length > 0) {
        const cleanPaths = body.paths
          .map((p) => sanitizeRepoRelativePath(p, repoDir))
          .filter((p): p is string => Boolean(p));
        if (cleanPaths.length === 0) {
          res.status(400).json({ errorType: 'invalid_request', message: 'No valid file paths to stage.' });
          return;
        }
        await execGit(repoDir, ['add', '--', ...cleanPaths]);
      }
      res.json(await collectGitStatusPayload(repoDir));
    } catch (err: unknown) {
      res.status(500).json({
        errorType: 'git_error',
        message: err instanceof Error ? err.message : 'Git stage failed.',
      });
    }
  });

  app.post('/api/git/unstage', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    try {
      let hasHead = true;
      try {
        await execGit(repoDir, ['rev-parse', '--verify', 'HEAD']);
      } catch {
        hasHead = false;
      }

      if (body.all) {
        if (hasHead) {
          await execGit(repoDir, ['reset', 'HEAD']);
        } else {
          await execGit(repoDir, ['rm', '--cached', '-r', '--ignore-unmatch', '.']);
        }
      } else if (Array.isArray(body.paths) && body.paths.length > 0) {
        const cleanPaths = body.paths
          .map((p) => sanitizeRepoRelativePath(p, repoDir))
          .filter((p): p is string => Boolean(p));
        if (cleanPaths.length === 0) {
          res.status(400).json({ errorType: 'invalid_request', message: 'No valid file paths to unstage.' });
          return;
        }
        if (hasHead) {
          await execGit(repoDir, ['reset', 'HEAD', '--', ...cleanPaths]);
        } else {
          await execGit(repoDir, ['rm', '--cached', '--ignore-unmatch', '--', ...cleanPaths]);
        }
      }
      res.json(await collectGitStatusPayload(repoDir));
    } catch (err: unknown) {
      res.status(500).json({
        errorType: 'git_error',
        message: err instanceof Error ? err.message : 'Git unstage failed.',
      });
    }
  });

  app.post('/api/git/commit', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 500) : '';
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    if (!message) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Commit message cannot be empty.' });
      return;
    }
    try {
      await execGit(repoDir, ['commit', '-m', message]);
      res.json(await collectGitStatusPayload(repoDir));
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'stderr' in err
          ? String((err as { stderr?: string }).stderr || '') || (err instanceof Error ? err.message : 'Commit failed')
          : 'Git commit failed.';
      res.status(400).json({ errorType: 'git_error', message: msg.trim() });
    }
  });

  app.post('/api/git/diff', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    const relPath = sanitizeRepoRelativePath(body.filePath, repoDir);
    if (!relPath) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Invalid filePath.' });
      return;
    }
    try {
      const staged = Boolean(body.staged);
      const args = staged ? ['diff', '--cached', '--', relPath] : ['diff', '--', relPath];
      const { stdout } = await execGit(repoDir, args);
      if (stdout.trim()) {
        res.json({ filePath: relPath, diff: stdout });
        return;
      }
      // Check if untracked -> synthesize clean diff view of file content
      const abs = path.resolve(repoDir, relPath);
      if (fs.existsSync(abs)) {
        const content = fs.readFileSync(abs, 'utf8');
        const lines = content.split('\n').map((l) => `+${l}`).join('\n');
        res.json({
          filePath: relPath,
          diff: `--- /dev/null\n+++ b/${relPath}\n@@ -0,0 +1,${content.split('\n').length} @@\n${lines}`,
        });
        return;
      }
      res.json({ filePath: relPath, diff: '(No diff changes)' });
    } catch (err: unknown) {
      res.status(500).json({
        errorType: 'git_error',
        message: err instanceof Error ? err.message : 'Git diff failed.',
      });
    }
  });

  app.post('/api/git/branch', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    const branchName = sanitizeBranchName(body.name);
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    if (!branchName) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Invalid branch name.' });
      return;
    }
    try {
      const checkout = body.checkout !== false;
      await execGit(repoDir, checkout ? ['checkout', '-b', branchName] : ['branch', branchName]);
      res.json(await collectGitStatusPayload(repoDir));
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'stderr' in err
          ? String((err as { stderr?: string }).stderr || '') || 'Failed to create branch.'
          : 'Failed to create branch.';
      res.status(400).json({ errorType: 'git_error', message: msg.trim() });
    }
  });

  app.post('/api/git/checkout', async (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const repoDir = resolveProjectRepoDir(body.projectId);
    const branchName = sanitizeBranchName(body.branch);
    if (!repoDir || !fs.existsSync(path.join(repoDir, '.git'))) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Git repository is not initialized.' });
      return;
    }
    if (!branchName) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Invalid branch name.' });
      return;
    }
    try {
      await execGit(repoDir, ['checkout', branchName]);
      const status = await collectGitStatusPayload(repoDir);
      const branchFiles: Array<{ name: string; content: string }> = [];
      for (const ent of fs.readdirSync(repoDir, { withFileTypes: true })) {
        if (ent.name !== '.git' && ent.isFile()) {
          branchFiles.push({
            name: ent.name,
            content: fs.readFileSync(path.join(repoDir, ent.name), 'utf8'),
          });
        }
      }
      res.json({ ...status, branchFiles });
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'stderr' in err
          ? String((err as { stderr?: string }).stderr || '') || 'Failed to checkout branch.'
          : 'Failed to checkout branch.';
      res.status(400).json({ errorType: 'git_error', message: msg.trim() });
    }
  });

  /* ---------------------------------------------------------------- */
  /* Judge0 Routes                                                    */
  /* ---------------------------------------------------------------- */

  app.get('/api/judge0/languages', async (_req: Request, res: Response) => {
    try {
      const languages = await fetchJudge0Languages();
      res.json({ languages });
    } catch (err: unknown) {
      res.status(502).json({
        errorType: 'network_error',
        message: `Unable to fetch Judge0 C++ languages: ${err instanceof Error ? err.message : 'Network error'}`,
      });
    }
  });

  const handleJudge0Request = async (req: Request, res: Response, compileOnly: boolean) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ errorType: 'invalid_request', message: 'Request body must be a JSON object.' });
      return;
    }

    const sourceCode = body.sourceCode;
    if (typeof sourceCode !== 'string' || sourceCode.trim().length === 0) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Source code cannot be empty.' });
      return;
    }
    if (Buffer.byteLength(sourceCode, 'utf8') > 200 * 1024) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Source code exceeds 200 KB limit.' });
      return;
    }

    const stdin = typeof body.stdin === 'string' ? body.stdin : '';
    if (Buffer.byteLength(stdin, 'utf8') > 512 * 1024) {
      res.status(400).json({ errorType: 'invalid_request', message: 'Standard input exceeds 512 KB limit.' });
      return;
    }

    const rawStd = body.cppStandard;
    const standard: CppStandard =
      rawStd === 'cpp17' || rawStd === 'cpp20' || rawStd === 'cpp23' ? rawStd : 'cpp20';

    const optCheck = sanitizeCompilerOptions(body.compilerOptions);
    if (!optCheck.valid) {
      res.status(400).json({ errorType: 'invalid_request', message: optCheck.error });
      return;
    }

    const rawCpu = Number(body.cpuTimeLimit);
    const cpuTimeLimit = Number.isFinite(rawCpu) ? Math.min(10, Math.max(0.5, rawCpu)) : 2;

    const rawMem = Number(body.memoryLimit);
    const memoryLimit = Number.isFinite(rawMem) ? Math.min(524288, Math.max(16384, Math.round(rawMem))) : 262144;

    const outcome = await submitToJudge0({
      sourceCode,
      stdin,
      standard,
      compilerOptions: optCheck.flags,
      cpuTimeLimit,
      memoryLimit,
      compileOnly,
    });

    if (!outcome.ok) {
      res.status(outcome.httpStatus).json({
        errorType: outcome.errorType,
        message: outcome.message,
        details: outcome.details,
      });
      return;
    }

    res.json(outcome.result);
  };

  app.post('/api/judge0/compile', (req, res) => {
    void handleJudge0Request(req, res, true);
  });

  app.post('/api/judge0/run', (req, res) => {
    void handleJudge0Request(req, res, false);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const clientDir = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : path.resolve(__dirname);
    app.use(express.static(clientDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`YuzuCode server listening on http://localhost:${PORT}`);
  });
}

void createServer();
