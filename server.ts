import dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const JUDGE0_API_URL = (process.env.JUDGE0_API_URL || 'https://ce.judge0.com').replace(/\/+$/, '');
const JUDGE0_API_KEY = process.env.JUDGE0_API_KEY || '';
const JUDGE0_RAPIDAPI_HOST = process.env.JUDGE0_RAPIDAPI_HOST || '';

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

  // cpp23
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

    // If Judge0 queued the submission without immediate wait result, poll token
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

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers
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
    });
  });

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
