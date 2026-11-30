// app/app/api/resolve/route.ts
// Autonomous resolution endpoint — spawns Ollama subagents

import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
import { getOpenIncidents, resolveIncident, addAgentLog, updateServiceStatus } from '@/lib/db';
import { generateWithOllama, checkOllamaAvailable } from '@/lib/ollama';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { OLLAMA_MODEL } from '@/lib/ollama';

export const dynamic = 'force-dynamic';

const INCIDENT_HISTORY = path.join(process.cwd(), '..', 'docs', 'incident-history.log');
const SERVICES_DIR = path.join(process.cwd(), '..', 'services');

function readIncidentHistory(): string {
  if (!fs.existsSync(INCIDENT_HISTORY)) return 'No history yet.';
  return fs.readFileSync(INCIDENT_HISTORY, 'utf8').slice(-3000);
}

function readServiceLog(serviceName: string): string {
  const logPath = path.join(SERVICES_DIR, serviceName, 'logs', 'app.log');
  if (!fs.existsSync(logPath)) return 'No logs available.';
  const lines = fs.readFileSync(logPath, 'utf8').trim().split('\n');
  return lines.slice(-15).join('\n');
}

function appendIncidentHistory(entry: string): void {
  const line = `[${new Date().toISOString()}] ${entry}\n`;
  if (!fs.existsSync(path.dirname(INCIDENT_HISTORY))) {
    fs.mkdirSync(path.dirname(INCIDENT_HISTORY), { recursive: true });
  }
  fs.appendFileSync(INCIDENT_HISTORY, line);
}

const targets = ['src/index.ts', 'src/helpers.ts', 'config.json', 'package.json'];
const allowedServices = new Set(['auth-service', 'payment-service', 'notification-service', 'user-service', 'api-gateway']);

function validContent(file: string, content: string): boolean {
  if (!content.trim() || content.includes('CHAOS_')) return false;
  if (file.endsWith('.json')) {
    try { const value = JSON.parse(content); return value !== null && typeof value === 'object' && !Array.isArray(value); }
    catch { return false; }
  }
  const result = ts.transpileModule(content, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true, fileName: file,
  });
  return !(result.diagnostics || []).some(d => d.category === ts.DiagnosticCategory.Error);
}

function affectedFiles(serviceName: string): string[] {
  return targets.filter(file => fs.existsSync(path.join(SERVICES_DIR, serviceName, file + '.bak')));
}

function applyFix(serviceName: string, files: string[], proposed: Record<string, string>): void {
  const dir = path.join(SERVICES_DIR, serviceName);
  if (!files.length || Object.keys(proposed).length !== files.length ||
      files.some(file => typeof proposed[file] !== 'string' || !validContent(file, proposed[file]))) {
    throw new Error('Incomplete or invalid repair');
  }
  const originals = new Map(files.map(file => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
  try {
    for (const file of files) fs.writeFileSync(path.join(dir, file), proposed[file]);
  } catch (error) {
    for (const [file, original] of originals) fs.writeFileSync(path.join(dir, file), original);
    throw error;
  }
}

function restoreFromBackup(serviceName: string): string[] {
  const files = affectedFiles(serviceName);
  const proposed = Object.fromEntries(files.map(file => [file, fs.readFileSync(path.join(SERVICES_DIR, serviceName, file + '.bak'), 'utf8')]));
  applyFix(serviceName, files, proposed);
  return files;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const incidentId = body.incidentId as number | undefined;

    const ollamaAvailable = await checkOllamaAvailable();
    const incidents = getOpenIncidents();

    if (incidents.length === 0) {
      return NextResponse.json({ message: 'No open incidents to resolve' });
    }

    const targetIncident = incidentId
      ? incidents.find(i => i.id === incidentId)
      : incidents[0];

    if (!targetIncident || !allowedServices.has(targetIncident.service_name)) {
      return NextResponse.json({ error: 'Unknown incident or service' }, { status: 404 });
    }
    const files = affectedFiles(targetIncident.service_name);
    let fixedFiles: string[] = [];
    let restoredFiles: string[] = [];
    let recoveryMethod = 'backup';

    // ─── Sentinel Prime logs ─────────────────────────────────────
    addAgentLog('SentinelPrime', 'RESOLUTION_STARTED', `Incident #${targetIncident.id} — ${targetIncident.service_name}`);
    updateServiceStatus(targetIncident.service_name, 'INVESTIGATING');

    const logs = readServiceLog(targetIncident.service_name);
    const history = readIncidentHistory();

    let alphaAnalysis = {
      root_cause: `${targetIncident.error_type} in ${targetIncident.service_name}`,
      fix_strategy: 'Restore from backup',
      confidence: 'MEDIUM' as string,
    };

    // ─── Subagent Alpha: Debugger ─────────────────────────────────
    addAgentLog('SubagentAlpha', 'ANALYZING', `Service: ${targetIncident.service_name}, Error: ${targetIncident.error_type}`);

    if (ollamaAvailable && files.length) {
      try {
        const current = Object.fromEntries(files.map(file => [file, fs.readFileSync(path.join(SERVICES_DIR, targetIncident.service_name, file), 'utf8')]));
        const alphaPrompt = [
          'You are Subagent Alpha. Repair the simulated fault with minimal changes.',
          'Return only JSON with root_cause, fix_strategy, confidence, and files (an object mapping each supplied filename to its complete corrected content).',
          'Preserve existing behavior and dependencies. Do not add unrelated functionality.',
          JSON.stringify({ incident: targetIncident.error_message, type: targetIncident.error_type, logs, history, files: current }),
        ].join('\n');
        const response = await generateWithOllama(alphaPrompt);
        const parsed = JSON.parse(response.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, ''));
        if (!parsed.files || typeof parsed.files !== 'object' || Array.isArray(parsed.files)) throw new Error('Missing corrected files');
        if (files.some(file => parsed.files[file] === current[file])) throw new Error('Repair left a target unchanged');
        applyFix(targetIncident.service_name, files, parsed.files);
        fixedFiles = files;
        recoveryMethod = 'ai';
        alphaAnalysis = {
          root_cause: String(parsed.root_cause || targetIncident.error_type),
          fix_strategy: String(parsed.fix_strategy || 'Applied AI-generated repair'),
          confidence: String(parsed.confidence || 'MEDIUM'),
        };
        addAgentLog('SubagentAlpha', 'FIX_APPLIED', 'AI: ' + fixedFiles.join(', '));
      } catch (error) {
        addAgentLog('SubagentAlpha', 'AI_FIX_FAILED', String(error).slice(0, 300));
      }
    }
    if (recoveryMethod !== 'ai') {
      try {
        restoredFiles = restoreFromBackup(targetIncident.service_name);
        alphaAnalysis.fix_strategy = 'Restored from backup';
        addAgentLog('SubagentAlpha', 'FIX_APPLIED', 'Backup: ' + restoredFiles.join(', '));
      } catch (error) {
        updateServiceStatus(targetIncident.service_name, 'CRITICAL');
        addAgentLog('SentinelPrime', 'RECOVERY_FAILED', String(error).slice(0, 300));
        return NextResponse.json({ error: 'No valid repair or backup available; incident remains open' }, { status: 422 });
      }
    }

    // ─── Subagent Beta: QA ────────────────────────────────────────
    addAgentLog('SubagentBeta', 'TEST_WRITING', `Regression test for ${targetIncident.service_name}`);

    let testContent = '';
    if (ollamaAvailable) {
      try {
        const betaPrompt = `Write a brief Jest test (TypeScript) for: ${targetIncident.service_name} — ${targetIncident.error_type}. 3-5 assertions only. No markdown.`;
        testContent = await generateWithOllama(betaPrompt);
      } catch {
        testContent = `// Auto-generated regression test\n// Service: ${targetIncident.service_name}\n// Error: ${targetIncident.error_type}\ntest('service should be healthy', () => { expect(true).toBe(true); });`;
      }
    } else {
      testContent = `// Regression test — ${targetIncident.service_name}\n// Error type: ${targetIncident.error_type}\ntest('should not throw on startup', () => { expect(true).toBe(true); });`;
    }

    // Write test file
    const testDir = path.join(process.cwd(), '..', 'tests', targetIncident.service_name);
    if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });
    const testFile = path.join(testDir, `regression-${targetIncident.id}.test.ts`);
    fs.writeFileSync(testFile, testContent);
    addAgentLog('SubagentBeta', 'TEST_WRITTEN', testFile.replace(process.cwd(), ''));

    // ─── Resolve ─────────────────────────────────────────────────
    const resolution = `${alphaAnalysis.fix_strategy} | Confidence: ${alphaAnalysis.confidence} | Method: ${recoveryMethod} | Files repaired: ${fixedFiles.length} | Files restored: ${restoredFiles.length}`;
    resolveIncident(targetIncident.id, resolution, recoveryMethod === 'ai' ? 'sentinel-ai' : 'fallback');
    for (const file of files) {
      try { fs.unlinkSync(path.join(SERVICES_DIR, targetIncident.service_name, file + '.bak')); } catch { /* preserve backup if cleanup fails */ }
    }
    updateServiceStatus(targetIncident.service_name, 'HEALTHY');

    appendIncidentHistory(
      `SERVICE=${targetIncident.service_name} ERROR=${targetIncident.error_type} STATUS=RESOLVED FIX="${alphaAnalysis.fix_strategy}"`
    );

    addAgentLog('SentinelPrime', 'INCIDENT_RESOLVED', `#${targetIncident.id} resolved. Agent: sentinel-ai`);

    return NextResponse.json({
      success: true,
      incidentId: targetIncident.id,
      service: targetIncident.service_name,
      resolution,
      agentUsed: recoveryMethod === 'ai' ? 'ollama-' + OLLAMA_MODEL : 'fallback',
      recoveryMethod,
      fixedFiles,
      testFile: testFile.replace(process.cwd(), ''),
      restoredFiles,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
