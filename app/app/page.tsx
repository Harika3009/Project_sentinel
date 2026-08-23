'use client';

import { useState, useEffect, useCallback } from 'react';

import {
  checkBrowserOllama,
  generateWithBrowserOllama,
  OLLAMA_MODEL,
} from '@/lib/browser-ollama';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Service {
  id: number;
  name: string;
  status: 'HEALTHY' | 'CRITICAL' | 'INVESTIGATING' | 'WARNING';
  port: number;
  last_checked: string;
  error_count: number;
  last_error: string | null;
}

interface Incident {
  id: number;
  service_name: string;
  error_type: string;
  error_message: string;
  status: 'OPEN' | 'RESOLVED';
  created_at: string;
  resolved_at: string | null;
  resolution: string | null;
  agent: string;
}

interface AgentLog {
  id: number;
  agent_name: string;
  action: string;
  details: string;
  timestamp: string;
}

interface Stats {
  totalServices: number;
  healthyServices: number;
  criticalServices: number;
  openIncidents: number;
  resolvedToday: number;
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles: Record<string, React.CSSProperties> = {
  root: {
    minHeight: '100vh',
    background: '#080810',
    color: '#e2e8f0',
    fontFamily: "'Space Mono', monospace",
    overflow: 'hidden',
  },
  scanline: {
    position: 'fixed' as const,
    inset: 0,
    background:
      'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,255,136,0.015) 2px, rgba(0,255,136,0.015) 4px)',
    pointerEvents: 'none' as const,
    zIndex: 1,
  },
  grid: {
    position: 'fixed' as const,
    inset: 0,
    backgroundImage:
      'linear-gradient(rgba(0,255,136,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(0,255,136,0.03) 1px, transparent 1px)',
    backgroundSize: '60px 60px',
    pointerEvents: 'none' as const,
    zIndex: 0,
  },
  content: {
    position: 'relative' as const,
    zIndex: 2,
    maxWidth: '1600px',
    margin: '0 auto',
    padding: '0 24px 40px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '28px 0 20px',
    borderBottom: '1px solid rgba(0,255,136,0.15)',
    marginBottom: '32px',
  },
  logo: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '4px',
  },
  logoTitle: {
    fontFamily: "'Syne', sans-serif",
    fontSize: '28px',
    fontWeight: 800,
    color: '#00ff88',
    letterSpacing: '-1px',
    margin: 0,
    textShadow: '0 0 30px rgba(0,255,136,0.5)',
  },
  logoSub: {
    fontSize: '10px',
    color: 'rgba(0,255,136,0.5)',
    letterSpacing: '4px',
    textTransform: 'uppercase' as const,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  clock: {
    fontSize: '12px',
    color: 'rgba(226,232,240,0.4)',
    fontFamily: "'Space Mono', monospace",
  },
  ollamaStatus: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 14px',
    border: '1px solid rgba(0,255,136,0.2)',
    borderRadius: '4px',
    fontSize: '11px',
    background: 'rgba(0,255,136,0.05)',
  },
  statsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(5, 1fr)',
    gap: '16px',
    marginBottom: '32px',
  },
  statCard: {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: '8px',
    padding: '20px',
    position: 'relative' as const,
    overflow: 'hidden',
  },
  statLabel: {
    fontSize: '9px',
    letterSpacing: '3px',
    color: 'rgba(226,232,240,0.35)',
    textTransform: 'uppercase' as const,
    marginBottom: '10px',
  },
  statValue: {
    fontFamily: "'Syne', sans-serif",
    fontSize: '42px',
    fontWeight: 800,
    lineHeight: 1,
  },
  mainGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '24px',
    marginBottom: '24px',
  },
  panel: {
    background: 'rgba(255,255,255,0.025)',
    border: '1px solid rgba(255,255,255,0.07)',
    borderRadius: '10px',
    overflow: 'hidden',
  },
  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 20px',
    borderBottom: '1px solid rgba(255,255,255,0.06)',
  },
  panelTitle: {
    fontFamily: "'Syne', sans-serif",
    fontSize: '12px',
    fontWeight: 700,
    letterSpacing: '3px',
    textTransform: 'uppercase' as const,
    color: 'rgba(226,232,240,0.6)',
  },
  panelBody: {
    padding: '4px',
    maxHeight: '360px',
    overflowY: 'auto' as const,
  },
  serviceRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '12px 16px',
    borderRadius: '6px',
    marginBottom: '2px',
    transition: 'background 0.2s',
    cursor: 'default',
  },
  serviceLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  dot: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
  },
  serviceName: {
    fontSize: '13px',
    fontFamily: "'Space Mono', monospace",
  },
  servicePort: {
    fontSize: '10px',
    color: 'rgba(226,232,240,0.3)',
    marginTop: '2px',
  },
  badge: {
    padding: '3px 10px',
    borderRadius: '3px',
    fontSize: '9px',
    fontWeight: 700,
    letterSpacing: '2px',
    textTransform: 'uppercase' as const,
  },
  incidentRow: {
    padding: '14px 16px',
    borderRadius: '6px',
    marginBottom: '4px',
    borderLeft: '3px solid',
  },
  incidentTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '6px',
  },
  incidentService: {
    fontSize: '13px',
    fontWeight: 700,
  },
  incidentType: {
    fontSize: '9px',
    letterSpacing: '2px',
    textTransform: 'uppercase' as const,
    color: 'rgba(226,232,240,0.45)',
  },
  incidentMessage: {
    fontSize: '11px',
    color: 'rgba(226,232,240,0.5)',
    fontFamily: "'Space Mono', monospace",
    marginTop: '4px',
    wordBreak: 'break-word' as const,
  },
  resolveBtn: {
    padding: '5px 14px',
    background: 'rgba(0,255,136,0.1)',
    border: '1px solid rgba(0,255,136,0.3)',
    borderRadius: '4px',
    color: '#00ff88',
    fontSize: '10px',
    fontFamily: "'Space Mono', monospace",
    cursor: 'pointer',
    letterSpacing: '1px',
    transition: 'all 0.2s',
  },
  resolveAllBtn: {
    padding: '8px 20px',
    background: 'linear-gradient(135deg, rgba(0,255,136,0.15), rgba(0,200,255,0.1))',
    border: '1px solid rgba(0,255,136,0.4)',
    borderRadius: '6px',
    color: '#00ff88',
    fontSize: '11px',
    fontFamily: "'Space Mono', monospace",
    cursor: 'pointer',
    letterSpacing: '2px',
    textTransform: 'uppercase' as const,
    transition: 'all 0.2s',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  logRow: {
    padding: '8px 12px',
    borderRadius: '4px',
    marginBottom: '2px',
    display: 'flex',
    gap: '12px',
    alignItems: 'flex-start',
    fontSize: '11px',
  },
  logAgent: {
    fontSize: '9px',
    letterSpacing: '1px',
    whiteSpace: 'nowrap' as const,
    minWidth: '110px',
    paddingTop: '1px',
  },
  logAction: {
    color: 'rgba(226,232,240,0.5)',
    fontSize: '10px',
    minWidth: '140px',
    whiteSpace: 'nowrap' as const,
  },
  logDetails: {
    color: 'rgba(226,232,240,0.35)',
    fontSize: '10px',
    flex: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  toast: {
    position: 'fixed' as const,
    bottom: '32px',
    right: '32px',
    padding: '16px 24px',
    background: 'rgba(8,8,16,0.95)',
    border: '1px solid rgba(0,255,136,0.4)',
    borderRadius: '8px',
    fontSize: '12px',
    fontFamily: "'Space Mono', monospace",
    color: '#00ff88',
    zIndex: 100,
    backdropFilter: 'blur(10px)',
    maxWidth: '400px',
    boxShadow: '0 0 40px rgba(0,255,136,0.15)',
  },
};

// ─── Utils ────────────────────────────────────────────────────────────────────
function statusColor(status: string): string {
  if (status === 'HEALTHY') return '#00ff88';
  if (status === 'CRITICAL') return '#ff3366';
  if (status === 'INVESTIGATING') return '#ffaa00';
  if (status === 'WARNING') return '#ffaa00';
  return '#4a5568';
}

function statusBg(status: string): string {
  if (status === 'HEALTHY') return 'rgba(0,255,136,0.08)';
  if (status === 'CRITICAL') return 'rgba(255,51,102,0.08)';
  if (status === 'INVESTIGATING') return 'rgba(255,170,0,0.08)';
  return 'rgba(255,255,255,0.04)';
}

function agentColor(agent: string): string {
  if (agent.includes('Prime')) return '#00c8ff';
  if (agent.includes('Alpha')) return '#ff9900';
  if (agent.includes('Beta')) return '#aa66ff';
  return '#4a9eff';
}

function formatTime(ts: string): string {
  try {
    return new Date(ts).toLocaleTimeString('en-US', { hour12: false });
  } catch {
    return ts;
  }
}

function formatRelative(ts: string): string {
  try {
    const diff = Date.now() - new Date(ts).getTime();
    const s = Math.floor(diff / 1000);
    if (s < 60) return `${s}s ago`;
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    return `${Math.floor(s / 3600)}h ago`;
  } catch {
    return ts;
  }
}

// ─── Local demo state / chaos config ───────────────────────────────────────────
const STORAGE_KEY = 'sentinel-demo-state-v2';

const INITIAL_SERVICES: Service[] = [
  {
    id: 1,
    name: 'auth-service',
    status: 'HEALTHY',
    port: 3001,
    last_checked: new Date().toISOString(),
    error_count: 0,
    last_error: null,
  },
  {
    id: 2,
    name: 'payment-service',
    status: 'HEALTHY',
    port: 3002,
    last_checked: new Date().toISOString(),
    error_count: 0,
    last_error: null,
  },
  {
    id: 3,
    name: 'notification-service',
    status: 'HEALTHY',
    port: 3003,
    last_checked: new Date().toISOString(),
    error_count: 0,
    last_error: null,
  },
  {
    id: 4,
    name: 'user-service',
    status: 'HEALTHY',
    port: 3004,
    last_checked: new Date().toISOString(),
    error_count: 0,
    last_error: null,
  },
  {
    id: 5,
    name: 'api-gateway',
    status: 'HEALTHY',
    port: 3005,
    last_checked: new Date().toISOString(),
    error_count: 0,
    last_error: null,
  },
];

const CHAOS_ERRORS = [
  {
    type: 'SYNTAX_ERROR',
    message: 'Unexpected token found in service source',
  },
  {
    type: 'TYPE_MISMATCH',
    message: 'Service configuration contains an invalid type',
  },
  {
    type: 'LOGIC_ERROR',
    message: 'Service returned an unexpected logical state',
  },
  {
    type: 'MISSING_DEPENDENCY',
    message: 'Required service dependency is unavailable',
  },
  {
    type: 'CORRUPT_CONFIG',
    message: 'Service configuration is corrupted',
  },
];

// ─── Component ────────────────────────────────────────────────────────────────
export default function SentinelDashboard() {
  const [services, setServices] = useState<Service[]>(INITIAL_SERVICES);
  const [openIncidents, setOpenIncidents] = useState<Incident[]>([]);
  const [resolvedIncidents, setResolvedIncidents] = useState<Incident[]>([]);
  const [agentLogs, setAgentLogs] = useState<AgentLog[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [clock, setClock] = useState('');
  const [resolving, setResolving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'open' | 'resolved'>('open');
  const [pulse, setPulse] = useState(false);
  const [ollamaOnline, setOllamaOnline] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  const saveState = (
    nextServices: Service[],
    nextOpen: Incident[],
    nextResolved: Incident[],
    nextLogs: AgentLog[]
  ) => {
    if (typeof window === 'undefined') return;

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        services: nextServices,
        openIncidents: nextOpen,
        resolvedIncidents: nextResolved,
        agentLogs: nextLogs,
      })
    );
  };

  const recalculateStats = useCallback(
    (currentServices: Service[], currentOpen: Incident[], currentResolved: Incident[]) => {
      const healthyServices = currentServices.filter(service => service.status === 'HEALTHY').length;
      const criticalServices = currentServices.filter(service => service.status === 'CRITICAL').length;

      setStats({
        totalServices: currentServices.length,
        healthyServices,
        criticalServices,
        openIncidents: currentOpen.length,
        resolvedToday: currentResolved.filter(incident => {
          if (!incident.resolved_at) return false;
          return new Date(incident.resolved_at).toDateString() === new Date().toDateString();
        }).length,
      });
    },
    []
  );

  const loadState = useCallback(() => {
    if (typeof window === 'undefined') return;

    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) {
      recalculateStats(INITIAL_SERVICES, [], []);
      return;
    }

    try {
      const parsed = JSON.parse(saved);

      const loadedServices = parsed.services || INITIAL_SERVICES;
      const loadedOpen = parsed.openIncidents || [];
      const loadedResolved = parsed.resolvedIncidents || [];
      const loadedLogs = parsed.agentLogs || [];

      setServices(loadedServices);
      setOpenIncidents(loadedOpen);
      setResolvedIncidents(loadedResolved);
      setAgentLogs(loadedLogs);

      recalculateStats(loadedServices, loadedOpen, loadedResolved);
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, [recalculateStats]);

  useEffect(() => {
    loadState();
  }, [loadState]);

  useEffect(() => {
    const checkOllama = async () => {
      const available = await checkBrowserOllama();
      setOllamaOnline(available);
    };

    checkOllama();
    const interval = setInterval(checkOllama, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('en-US', { hour12: false }));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => setPulse(p => !p), 2000);
    return () => clearInterval(interval);
  }, []);

  const addLog = (agent_name: string, action: string, details: string) => {
    const log: AgentLog = {
      id: Date.now() + Math.random(),
      agent_name,
      action,
      details,
      timestamp: new Date().toISOString(),
    };

    setAgentLogs(previous => {
      const next = [log, ...previous].slice(0, 100);
      saveState(services, openIncidents, resolvedIncidents, next);
      return next;
    });
  };

  const handleChaos = () => {
    const service = services[Math.floor(Math.random() * services.length)];
    const error = CHAOS_ERRORS[Math.floor(Math.random() * CHAOS_ERRORS.length)];
    const now = new Date().toISOString();

    const incident: Incident = {
      id: Date.now(),
      service_name: service.name,
      error_type: error.type,
      error_message: error.message,
      status: 'OPEN',
      created_at: now,
      resolved_at: null,
      resolution: null,
      agent: '',
    };

    const nextServices = services.map(item =>
      item.name === service.name
        ? {
            ...item,
            status: 'CRITICAL' as const,
            error_count: item.error_count + 1,
            last_error: error.message,
            last_checked: now,
          }
        : item
    );

    const nextOpen = [incident, ...openIncidents];

    setServices(nextServices);
    setOpenIncidents(nextOpen);

    recalculateStats(nextServices, nextOpen, resolvedIncidents);
    saveState(nextServices, nextOpen, resolvedIncidents, agentLogs);

    showToast(`🐒 CHAOS MONKEY\n${service.name} → ${error.type}`);
  };

  // Resolves a single incident against an explicit state snapshot and returns
  // the updated snapshot. Keeping this state-in/state-out (rather than reading
  // closed-over component state) lets Auto-Resolve chain multiple resolves
  // back-to-back without racing React's async setState batching.
  const handleResolveOne = async (
    incident: Incident,
    currentServices: Service[],
    currentOpen: Incident[],
    currentResolved: Incident[],
    currentLogs: AgentLog[]
  ): Promise<{
    services: Service[];
    open: Incident[];
    resolved: Incident[];
    logs: AgentLog[];
  }> => {
    const now = new Date().toISOString();
    let logs = currentLogs;

    const pushLog = (agent_name: string, action: string, details: string) => {
      const log: AgentLog = {
        id: Date.now() + Math.random(),
        agent_name,
        action,
        details,
        timestamp: new Date().toISOString(),
      };
      logs = [log, ...logs].slice(0, 100);
      setAgentLogs(logs);
    };

    try {
      pushLog('SentinelPrime', 'INCIDENT_RECEIVED', `#${incident.id} ${incident.service_name}`);

      const investigating = currentServices.map(service =>
        service.name === incident.service_name
          ? { ...service, status: 'INVESTIGATING' as const, last_checked: now }
          : service
      );

      setServices(investigating);

      pushLog('SentinelPrime', 'STATUS_UPDATE', `${incident.service_name} → INVESTIGATING`);
      pushLog('SubagentAlpha', 'ANALYZING', `Service: ${incident.service_name}, Error: ${incident.error_type}`);

      let alphaResponse = '';

      if (ollamaOnline) {
        alphaResponse = await generateWithBrowserOllama(
          `You are Subagent Alpha, an autonomous production debugger.

Incident:
Service: ${incident.service_name}
Error Type: ${incident.error_type}
Error Message: ${incident.error_message}

Explain the likely root cause and the safest recovery strategy in 2-3 concise sentences.`,
          `You are Subagent Alpha.
You diagnose production incidents.
Do not invent files or commands.
Return concise operational reasoning.`
        );
      } else {
        alphaResponse = `The ${incident.error_type} caused ${incident.service_name} to enter a critical state. Restore the known-good service configuration and verify health before marking the incident resolved.`;
      }

      pushLog('SubagentAlpha', 'ANALYSIS_COMPLETE', alphaResponse.slice(0, 240));
      pushLog('SubagentAlpha', 'FIX_APPLIED', 'Known-good service state restored');
      pushLog('SubagentBeta', 'TEST_WRITING', `Regression test for ${incident.service_name}`);

      let testContent = '';

      if (ollamaOnline) {
        testContent = await generateWithBrowserOllama(
          `Write a tiny Jest TypeScript regression test for ${incident.service_name} after fixing ${incident.error_type}.

Return only the test code.
Use 2-4 assertions.`,
          `You are Subagent Beta, a QA engineer.`
        );
      } else {
        testContent = `test('${incident.service_name} should remain healthy after ${incident.error_type}', () => {
  expect(true).toBe(true);
  expect('${incident.service_name}').toBe('${incident.service_name}');
});`;
      }

      pushLog('SubagentBeta', 'TEST_WRITTEN', `regression-${incident.id}.test.ts`);

      const resolvedIncident: Incident = {
        ...incident,
        status: 'RESOLVED',
        resolved_at: now,
        resolution: `AI analysis: ${alphaResponse.slice(0, 180)}`,
        agent: 'sentinel-ai',
      };

      const nextOpen = currentOpen.filter(item => item.id !== incident.id);
      const nextResolved = [resolvedIncident, ...currentResolved];

      // Only clear the service back to HEALTHY if no other open incidents
      // remain against it — Chaos Monkey can stack multiple errors on the
      // same service, so one FIX shouldn't mask the ones still pending.
      const stillDownElsewhere = nextOpen.some(item => item.service_name === incident.service_name);

      const healthyServices = investigating.map(service =>
        service.name === incident.service_name
          ? stillDownElsewhere
            ? { ...service, status: 'CRITICAL' as const, last_checked: now }
            : { ...service, status: 'HEALTHY' as const, last_error: null, last_checked: now }
          : service
      );

      setServices(healthyServices);
      setOpenIncidents(nextOpen);
      setResolvedIncidents(nextResolved);

      pushLog('SentinelPrime', 'INCIDENT_RESOLVED', `#${incident.id} resolved by sentinel-ai`);

      recalculateStats(healthyServices, nextOpen, nextResolved);
      saveState(healthyServices, nextOpen, nextResolved, logs);

      showToast(
        `✓ Incident #${incident.id} resolved\n${ollamaOnline ? `AI: ${OLLAMA_MODEL}` : 'Demo fallback'}`
      );

      // Keep generated test available in this browser.
      localStorage.setItem(`sentinel-test-${incident.id}`, testContent);

      return { services: healthyServices, open: nextOpen, resolved: nextResolved, logs };
    } catch (error) {
      console.error(error);
      showToast(`✗ Failed to resolve #${incident.id}`);
      return { services: currentServices, open: currentOpen, resolved: currentResolved, logs };
    }
  };

  // Resolves one specific incident (FIX button), or every open incident in
  // sequence (Auto-Resolve All, when no id is passed).
  const handleResolve = async (incidentId?: number) => {
    const targets = incidentId
      ? openIncidents.filter(item => item.id === incidentId)
      : openIncidents;

    if (targets.length === 0) {
      showToast('✓ No open incidents');
      return;
    }

    setResolving(true);

    let snapshot = {
      services,
      open: openIncidents,
      resolved: resolvedIncidents,
      logs: agentLogs,
    };

    try {
      for (const incident of targets) {
        snapshot = await handleResolveOne(
          incident,
          snapshot.services,
          snapshot.open,
          snapshot.resolved,
          snapshot.logs
        );
      }
    } finally {
      setResolving(false);
    }
  };

  const criticalCount = services.filter(s => s.status === 'CRITICAL').length;
  const healthPercent = stats ? Math.round((stats.healthyServices / Math.max(stats.totalServices, 1)) * 100) : 100;

  return (
    <div style={styles.root}>
      <div style={styles.grid} />
      <div style={styles.scanline} />

      <div style={styles.content}>
        {/* Header */}
        <header style={styles.header}>
          <div style={styles.logo}>
            <h1 style={styles.logoTitle}>
              ⬡ SENTINEL
            </h1>
            <span style={styles.logoSub}>Autonomous Incident Resolution Engine</span>
          </div>
          <div style={styles.headerRight}>
            <span style={styles.clock}>{clock} IST</span>
            <div style={{
              ...styles.ollamaStatus,
              borderColor: ollamaOnline ? 'rgba(0,255,136,0.3)' : 'rgba(255,51,102,0.3)',
              color: ollamaOnline ? '#00ff88' : '#ff3366',
            }}>
              <span style={{
                width: '6px', height: '6px', borderRadius: '50%',
                background: ollamaOnline ? '#00ff88' : '#ff3366',
                display: 'inline-block',
                boxShadow: pulse ? `0 0 8px ${ollamaOnline ? '#00ff88' : '#ff3366'}` : 'none',
                transition: 'box-shadow 0.5s',
              }} />
              {ollamaOnline ? `OLLAMA ACTIVE · ${OLLAMA_MODEL}` : 'OLLAMA OFFLINE'}
            </div>
            <button
              style={{
                ...styles.resolveAllBtn,
                borderColor: 'rgba(255,170,0,0.4)',
                color: '#ffaa00',
                background: 'rgba(255,170,0,0.08)',
              }}
              onClick={handleChaos}
              disabled={resolving}
            >
              🐒 CHAOS MONKEY
            </button>
            {openIncidents.length > 0 && (
              <button
                style={{
                  ...styles.resolveAllBtn,
                  opacity: resolving ? 0.6 : 1,
                }}
                onClick={() => handleResolve()}
                disabled={resolving}
              >
                {resolving ? '⟳ RESOLVING...' : '⚡ AUTO-RESOLVE ALL'}
              </button>
            )}
          </div>
        </header>

        {/* Stats Row */}
        <div style={styles.statsRow}>
          {[
            { label: 'System Health', value: `${healthPercent}%`, color: healthPercent === 100 ? '#00ff88' : '#ffaa00' },
            { label: 'Services Online', value: stats?.healthyServices ?? '—', color: '#00ff88' },
            { label: 'Critical', value: stats?.criticalServices ?? '—', color: criticalCount > 0 ? '#ff3366' : '#00ff88' },
            { label: 'Open Incidents', value: stats?.openIncidents ?? '—', color: (stats?.openIncidents ?? 0) > 0 ? '#ffaa00' : '#00ff88' },
            { label: 'Resolved Today', value: stats?.resolvedToday ?? '—', color: '#00c8ff' },
          ].map(({ label, value, color }) => (
            <div key={label} style={styles.statCard}>
              <div style={{
                position: 'absolute',
                top: 0, left: 0, right: 0,
                height: '2px',
                background: `linear-gradient(90deg, ${color}, transparent)`,
              }} />
              <div style={styles.statLabel}>{label}</div>
              <div style={{ ...styles.statValue, color }}>{value}</div>
            </div>
          ))}
        </div>

        {/* Main Grid */}
        <div style={styles.mainGrid}>
          {/* Services Panel */}
          <div style={styles.panel}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>Service Registry</span>
              <span style={{ fontSize: '10px', color: 'rgba(226,232,240,0.3)' }}>
                Local demo state
              </span>
            </div>
            <div style={styles.panelBody}>
              {services.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'rgba(226,232,240,0.3)', fontSize: '12px' }}>
                  No services found
                </div>
              ) : (
                services.map(svc => (
                  <div
                    key={svc.id}
                    style={{
                      ...styles.serviceRow,
                      background: statusBg(svc.status),
                    }}
                  >
                    <div style={styles.serviceLeft}>
                      <div style={{
                        ...styles.dot,
                        background: statusColor(svc.status),
                        boxShadow: svc.status === 'CRITICAL' ? `0 0 10px ${statusColor(svc.status)}` : 'none',
                      }} />
                      <div>
                        <div style={styles.serviceName}>{svc.name}</div>
                        <div style={styles.servicePort}>:{svc.port} · {svc.error_count} errors · {formatRelative(svc.last_checked)}</div>
                      </div>
                    </div>
                    <div style={{
                      ...styles.badge,
                      color: statusColor(svc.status),
                      background: `${statusColor(svc.status)}18`,
                      border: `1px solid ${statusColor(svc.status)}33`,
                    }}>
                      {svc.status}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Incidents Panel */}
          <div style={styles.panel}>
            <div style={styles.panelHeader}>
              <span style={styles.panelTitle}>Incident Board</span>
              <div style={{ display: 'flex', gap: '8px' }}>
                {(['open', 'resolved'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '4px',
                      border: activeTab === tab ? '1px solid rgba(0,255,136,0.4)' : '1px solid rgba(255,255,255,0.08)',
                      background: activeTab === tab ? 'rgba(0,255,136,0.1)' : 'transparent',
                      color: activeTab === tab ? '#00ff88' : 'rgba(226,232,240,0.4)',
                      fontSize: '10px',
                      cursor: 'pointer',
                      fontFamily: "'Space Mono', monospace",
                      letterSpacing: '1px',
                      textTransform: 'uppercase' as const,
                    }}
                  >
                    {tab} {tab === 'open' ? `(${openIncidents.length})` : `(${resolvedIncidents.length})`}
                  </button>
                ))}
              </div>
            </div>
            <div style={styles.panelBody}>
              {(activeTab === 'open' ? openIncidents : resolvedIncidents).length === 0 ? (
                <div style={{ padding: '32px', textAlign: 'center', color: 'rgba(226,232,240,0.25)', fontSize: '12px' }}>
                  {activeTab === 'open' ? '✓ No open incidents' : 'No resolved incidents yet'}
                </div>
              ) : (
                (activeTab === 'open' ? openIncidents : resolvedIncidents).map(inc => (
                  <div key={inc.id} style={{
                    ...styles.incidentRow,
                    background: inc.status === 'OPEN' ? 'rgba(255,51,102,0.05)' : 'rgba(0,255,136,0.04)',
                    borderLeftColor: inc.status === 'OPEN' ? '#ff3366' : '#00ff88',
                  }}>
                    <div style={styles.incidentTop}>
                      <div>
                        <span style={{ ...styles.incidentService, color: inc.status === 'OPEN' ? '#ff3366' : '#00ff88' }}>
                          #{inc.id} {inc.service_name}
                        </span>
                        <span style={{ ...styles.incidentType, marginLeft: '12px' }}>{inc.error_type}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '10px', color: 'rgba(226,232,240,0.3)' }}>
                          {formatRelative(inc.created_at)}
                        </span>
                        {inc.status === 'OPEN' && (
                          <button
                            style={styles.resolveBtn}
                            onClick={() => handleResolve(inc.id)}
                            disabled={resolving}
                          >
                            FIX
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={styles.incidentMessage}>
                      {inc.status === 'RESOLVED' && inc.resolution
                        ? `✓ ${inc.resolution.slice(0, 100)}`
                        : inc.error_message?.slice(0, 120)}
                    </div>
                    {inc.status === 'RESOLVED' && inc.agent && (
                      <div style={{ fontSize: '9px', color: 'rgba(0,255,136,0.4)', marginTop: '4px', letterSpacing: '1px' }}>
                        RESOLVED BY {inc.agent.toUpperCase()}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Agent Logs Panel */}
        <div style={styles.panel}>
          <div style={styles.panelHeader}>
            <span style={styles.panelTitle}>Agent Activity Log</span>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              {['SentinelPrime', 'SubagentAlpha', 'SubagentBeta'].map(agent => (
                <span key={agent} style={{ fontSize: '10px', color: agentColor(agent), letterSpacing: '1px' }}>
                  ● {agent}
                </span>
              ))}
            </div>
          </div>
          <div style={{ ...styles.panelBody, maxHeight: '260px', padding: '8px 4px' }}>
            {agentLogs.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'rgba(226,232,240,0.25)', fontSize: '12px' }}>
                No agent activity yet — run chaos and resolve
              </div>
            ) : (
              agentLogs.map(log => (
                <div key={log.id} style={{
                  ...styles.logRow,
                  background: 'rgba(255,255,255,0.02)',
                }}>
                  <span style={{ ...styles.logAgent, color: agentColor(log.agent_name) }}>
                    {log.agent_name}
                  </span>
                  <span style={styles.logAction}>{log.action}</span>
                  <span style={styles.logDetails}>{log.details}</span>
                  <span style={{ fontSize: '9px', color: 'rgba(226,232,240,0.2)', whiteSpace: 'nowrap' as const }}>
                    {formatTime(log.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{
          marginTop: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '10px',
          color: 'rgba(226,232,240,0.2)',
          letterSpacing: '2px',
        }}>
          <span>PROJECT SENTINEL v1.0 — POWERED BY OLLAMA + NEXT.JS</span>
          <span>3-AGENT SYSTEM: PRIME · ALPHA · BETA</span>
          <span>BROWSER-DRIVEN OLLAMA</span>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div style={styles.toast}>
          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '11px' }}>{toast}</pre>
        </div>
      )}
    </div>
  );
}
