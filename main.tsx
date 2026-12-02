import React, { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import logoUrl from './assets/naks-logo.png';
import { createRoot } from 'react-dom/client';
import { createClient, Session } from '@supabase/supabase-js';
import { BrowserMultiFormatReader } from '@zxing/browser';
import {
  LayoutDashboard, Smartphone, ReceiptText, ArrowLeftRight, Users, Settings, Link2, LogOut,
  Search, Bell, Menu, X, PackagePlus, ChartNoAxesCombined, CircleHelp, Wifi, WifiOff,
  RefreshCw, Plus, ShieldCheck, Clock, AlertTriangle, Package,
  ClipboardList, ExternalLink, Trash2, Save, ArrowUpRight, LockKeyhole,
  Mail, Eye, EyeOff, UserRound, Download, Upload, Camera, Sun, Moon, Volume2,
  VolumeX, House, Timer, Minimize2, SlidersHorizontal, Printer,
} from 'lucide-react';
import {
  cacheGet, cacheSet, cacheDelete, queueOperation, getPendingOperations, markOperationBlocked,
  markOperationAttempt, removePendingOperation, PendingOperation, saveOfflineVault, unlockOfflineVault, OfflineVaultPayload,
} from './offline';
import './styles.css';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const configured = Boolean(SUPABASE_URL && SUPABASE_KEY);
const APP_BASE_URL = import.meta.env.BASE_URL || './';
const supabase = createClient(SUPABASE_URL || 'https://placeholder.supabase.co', SUPABASE_KEY || 'placeholder', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

type Profile = { id: string; role: 'admin' | 'manager' | 'team_leader' | 'sales_agent'; display_name: string; contact_email: string; phone?: string | null; account_status: string };
type AnyRow = Record<string, any>;
type DashboardStats = { stock_on_hand: number; available_stock: number; allocated_stock: number; sold_this_month: number; revenue_this_month: number; fresh_stock: number; warning_stock: number; aged_stock: number; critical_stock: number; unread_notifications: number; stock_by_status: Record<string, number> };
type AppControls = { requireCustomerPhone: boolean; requireCustomerId: boolean; confirmSales: boolean; allowOfflineTransactions: boolean; showServedBy: boolean; allowTeamLeaderReceiptApproval: boolean; receiptFooter: string };
type UserPreferences = { theme: 'dark' | 'light'; compactMode: boolean; soundAlerts: boolean; showUnreadCount: boolean; homePage: string; idleLockMinutes: number; scannerMode: 'manual' | 'camera' };
const defaultAppControls: AppControls = { requireCustomerPhone: false, requireCustomerId: false, confirmSales: true, allowOfflineTransactions: true, showServedBy: true, allowTeamLeaderReceiptApproval: false, receiptFooter: 'Thank You' };
const preferenceKey = 'naks.userPreferences.v1';
const defaultPreferences: UserPreferences = { theme: 'dark', compactMode: false, soundAlerts: true, showUnreadCount: true, homePage: 'Overview', idleLockMinutes: 0, scannerMode: 'manual' };
function readPreferences(): UserPreferences { try { const saved = JSON.parse(localStorage.getItem(preferenceKey) || '{}'); const allowedHome = ['Overview', 'Inventory', 'Receipts & sales', 'Notifications', 'Sync queue']; const lock = Number(saved.idleLockMinutes); return { theme: saved.theme === 'light' ? 'light' : 'dark', compactMode: saved.compactMode === true, soundAlerts: saved.soundAlerts !== false, showUnreadCount: saved.showUnreadCount !== false, homePage: allowedHome.includes(saved.homePage) ? saved.homePage : 'Overview', idleLockMinutes: [0, 5, 15, 30].includes(lock) ? lock : 0, scannerMode: saved.scannerMode === 'camera' ? 'camera' : 'manual' }; } catch { return defaultPreferences; } }
type Workspace = { inventory: AnyRow[]; sales: AnyRow[]; receipts: AnyRow[]; receiptRequests: AnyRow[]; branches: AnyRow[]; clusters: AnyRow[]; links: AnyRow[]; models: AnyRow[]; team: AnyRow[]; assignments: AnyRow[]; transfers: AnyRow[]; targets: AnyRow[]; targetProgress: AnyRow[]; commissionRules: AnyRow[]; commissions: AnyRow[]; stockCounts: AnyRow[]; stockCountItems: AnyRow[]; notifications: AnyRow[]; auditLogs: AnyRow[]; agingRows: AnyRow[]; stats: DashboardStats; retentionDays: number; agingThresholds: { freshDays: number; warningDays: number; agedDays: number }; appControls: AppControls };
type Notice = { kind: 'success' | 'error' | 'info'; message: string };
const emptyWorkspace: Workspace = { inventory: [], sales: [], receipts: [], receiptRequests: [], branches: [], clusters: [], links: [], models: [], team: [], assignments: [], transfers: [], targets: [], targetProgress: [], commissionRules: [], commissions: [], stockCounts: [], stockCountItems: [], notifications: [], auditLogs: [], agingRows: [], stats: { stock_on_hand: 0, available_stock: 0, allocated_stock: 0, sold_this_month: 0, revenue_this_month: 0, fresh_stock: 0, warning_stock: 0, aged_stock: 0, critical_stock: 0, unread_notifications: 0, stock_by_status: {} }, retentionDays: 90, agingThresholds: { freshDays: 30, warningDays: 60, agedDays: 90 }, appControls: defaultAppControls };

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Inventory', icon: Smartphone },
  { label: 'Stock aging', icon: Clock },
  { label: 'Receive stock', icon: PackagePlus },
  { label: 'Allocation', icon: Package },
  { label: 'Receipts & sales', icon: ReceiptText },
  { label: 'Sold IMEIs', icon: ShieldCheck },
  { label: 'Transfers', icon: ArrowLeftRight },
  { label: 'Stock audit', icon: ClipboardList },
  { label: 'Targets & commissions', icon: ChartNoAxesCombined },
  { label: 'Notifications', icon: Bell },
  { label: 'Messaging centre', icon: Mail },
  { label: 'Audit trail', icon: ClipboardList },
  { label: 'Team', icon: Users },
  { label: 'Device catalogue', icon: Smartphone },
  { label: 'Application links', icon: Link2 },
  { label: 'Reports', icon: ChartNoAxesCombined },
  { label: 'Settings', icon: Settings },
  { label: 'Sync queue', icon: RefreshCw },
];

function Login({ onLogin, onOfflineUnlock }: { onLogin: (session: Session, profile: Profile, password: string) => void; onOfflineUnlock: (vault: OfflineVaultPayload) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem('naks.rememberedEmail');
      if (savedEmail) { setEmail(savedEmail); setRemember(true); }
    } catch { /* Storage may be disabled; login still works. */ }
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    try {
      if (!navigator.onLine) {
        const vault = await unlockOfflineVault(email, password);
        onOfflineUnlock(vault);
        return;
      }
      if (!configured) throw new Error('NAKS is not connected to Supabase. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local, then rebuild.');
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError || !data.session) throw new Error(signInError?.message || 'Sign in failed. Check your email and password.');
      const { data: userProfile, error: profileError } = await supabase.from('profiles')
        .select('id,role,display_name,contact_email,phone,account_status').eq('id', data.user.id).single();
      if (profileError || !userProfile || userProfile.account_status !== 'active') {
        await supabase.auth.signOut();
        throw new Error('Your NAKS account is inactive or has no active staff profile. Contact your administrator.');
      }
      try {
        if (remember) localStorage.setItem('naks.rememberedEmail', email.trim());
        else localStorage.removeItem('naks.rememberedEmail');
      } catch { /* Remember-me is optional. */ }
      onLogin(data.session, userProfile as Profile, password);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function offlineUnlock() {
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    try {
      if (!email.trim() || !password) throw new Error('Enter your staff email and password to unlock this device.');
      const vault = await unlockOfflineVault(email, password);
      onOfflineUnlock(vault);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Offline unlock failed. Check your credentials and try again.');
    } finally { setBusy(false); }
  }

  async function forgotPassword() {
    setError(''); setInfo('');
    if (!configured) { setError('Supabase configuration is missing.'); return; }
    if (!email.trim()) { setError('Enter your email address first, then select Forgot Password.'); return; }
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (resetError) throw resetError;
      setInfo('Password reset instructions have been sent if this email belongs to an account.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Password reset could not be requested.');
    }
  }

  return <main className="login-scene">
    <section className="login-panel" aria-labelledby="login-title">
      <img className="login-logo" src={logoUrl} alt="NAKS Technologies" />
      <div className="login-brand-name">NAKS TECHNOLOGIES</div>
      <div className="login-brand-caption">SALES &amp; INVENTORY MANAGEMENT</div>
      <p className="login-subtitle">Secure access to your NAKS workspace</p>
      <form className="login-form" onSubmit={submit}>
        <label className="login-field">
          <Mail size={22} aria-hidden="true"/>
          <input type="email" autoComplete="username" placeholder="Email ID" value={email} onChange={e => setEmail(e.target.value)} required aria-label="Email address"/>
        </label>
        <label className="login-field">
          <LockKeyhole size={22} aria-hidden="true"/>
          <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required aria-label="Password"/>
          <button className="password-toggle" type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
        </label>
        <div className="login-options">
          <label className="remember-option"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)}/> <span>Remember me</span></label>
          <button type="button" className="forgot-link" onClick={forgotPassword}>Forgot Password?</button>
        </div>
        <button className="login-submit" type="submit" disabled={busy}>{busy ? 'SIGNING IN…' : 'LOGIN'}</button>
        <button className="forgot-link" type="button" onClick={() => void offlineUnlock()} disabled={busy}>OFFLINE UNLOCK</button>
        <p className="login-note">Offline access is available only after a successful online sign-in on this device.</p>
        {error && <div className="login-feedback error" role="alert">{error}</div>}
        {info && <div className="login-feedback success" role="status">{info}</div>}
        {!navigator.onLine && <div className="login-feedback" role="status">Offline unlock: use the same NAKS email and password you previously used on this device. Offline access is available for up to 7 days after a successful online refresh.</div>}
        {!configured && <div className="login-feedback error" role="status">Supabase configuration is not set. The login screen is ready, but authentication is unavailable until the public project URL and key are configured.</div>}
      </form>
    </section>
  </main>;
}

function App() {
  useEffect(() => { const root = document.getElementById('root'); if (root) root.dataset.reactMounted = 'true'; }, []);
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [offlineAccess, setOfflineAccess] = useState(false);
  const vaultCredentialRef = useRef<string | null>(null);
  const vaultSavingRef = useRef(false);
  const [vaultRevision, setVaultRevision] = useState(0);
  const offlineAccessRef = useRef(false);
  const requireOnlineLoginRef = useRef(false);
  const [booting, setBooting] = useState(true);
  const [page, setPage] = useState('Overview');
  const backNavigationRef = useRef(false);
  useEffect(() => {
    if (!window.history.state?.naksPage) window.history.replaceState({ naksPage: 'Overview' }, '', window.location.pathname + window.location.search);
    const onBack = (event: PopStateEvent) => { backNavigationRef.current = true; setPage(typeof event.state?.naksPage === 'string' ? event.state.naksPage : 'Overview'); };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);
  useEffect(() => { if (backNavigationRef.current) { backNavigationRef.current = false; return; } window.history.pushState({ naksPage: page }, '', window.location.pathname + window.location.search); }, [page]);
  const [preferences, setPreferences] = useState<UserPreferences>(readPreferences);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [workspace, setWorkspace] = useState<Workspace>(emptyWorkspace);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(false);
  const [queue, setQueue] = useState<PendingOperation[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [syncing, setSyncing] = useState(false);
  const syncBusy = useRef(false);
  useEffect(() => { offlineAccessRef.current = offlineAccess; }, [offlineAccess]);

  const notify = useCallback((message: string, kind: Notice['kind'] = 'info') => setNotice({ message, kind }), []);
  const refreshQueue = useCallback(async () => { try { setQueue(await getPendingOperations()); } catch { setQueue([]); } }, []);

  const loadWorkspace = useCallback(async (uid: string) => {
    setLoading(true);
    if (!navigator.onLine) {
      // Keep the in-memory workspace available for an already authenticated session.
      // A cold-start offline session must use the encrypted offline-unlock screen.
      setCached(true);
      setLoading(false);
      return;
    }
    try {
      const [p, d, s, r, receiptRequests, b, c, l, m, t, tr, setting, assignments, agingSetting, targets, commissionRules, commissions, stockCounts, stockCountItems, notifications, auditLogs, agingRows, targetProgress, dashboardSummary, salesControlsSetting] = await Promise.all([
        supabase.from('profiles').select('id,role,display_name,contact_email,phone,account_status').eq('id', uid).single(),
        supabase.from('devices').select('id,imei1,imei2,color,status,received_date,purchase_price,expected_sale_price,branch_id,cluster_id,assigned_to,device_models(model_name,variant,brands(name))').order('received_date', { ascending: false }).limit(500),
        supabase.from('sales').select('id,receipt_id,device_id,device_imei_snapshot,device_model_snapshot,sold_by,branch_id,cluster_id,sold_price,sold_at').order('sold_at', { ascending: false }).limit(500),
        supabase.from('receipts').select('id,receipt_number,generated_at,customer_name,customer_phone,customer_id_reference,payment_method,payment_reference,subtotal,total,notes,branch_id,cluster_id,generated_by,receipt_items(id,imei1_snapshot,imei2_snapshot,brand_snapshot,model_snapshot,variant_snapshot,color_snapshot,unit_price)').order('generated_at', { ascending: false }).limit(300),
        supabase.from('receipt_requests').select('id,requested_by,device_id,branch_id,cluster_id,customer_name,customer_phone,customer_id_reference,payment_method,payment_reference,selling_price,notes,status,approved_by,approved_at,generated_receipt_number,rejection_reason,created_at,devices(imei1,device_models(model_name,variant,brands(name))),requester:profiles!receipt_requests_requested_by_fkey(display_name,role)').order('created_at', { ascending: false }).limit(300),
        supabase.from('branches').select('id,name,location,manager_id,is_active').eq('is_active', true).order('name'),
        supabase.from('clusters').select('id,name,branch_id,team_leader_id,is_active').eq('is_active', true).order('name'),
        supabase.from('app_links').select('id,label,url,button_color,display_order,is_active').eq('is_active', true).order('display_order'),
        supabase.from('device_models').select('id,model_name,variant,brand_id,brands(name)').eq('is_active', true).order('model_name'),
        supabase.from('profiles').select('id,role,display_name,contact_email,phone,account_status').order('display_name').limit(500),
        supabase.from('stock_transfers').select('id,device_id,imei_snapshot,from_agent_id,to_agent_id,requested_by,accepted_by,status,reason,created_at,accepted_at').order('created_at', { ascending: false }).limit(300),
        supabase.from('app_settings').select('value').eq('key', 'sold_device_retention_days').maybeSingle(),
        supabase.from('agent_assignments').select('agent_id,cluster_id,is_active').eq('is_active', true),
        supabase.from('app_settings').select('value').eq('key', 'stock_aging_thresholds').maybeSingle(),
        supabase.from('sales_targets').select('id,profile_id,period_start,period_end,target_units,target_revenue,created_by,created_at').order('period_start', { ascending: false }).limit(500),
        supabase.from('commission_rules').select('id,profile_id,role,fixed_per_unit,percentage,effective_from,effective_to,created_by,created_at').order('effective_from', { ascending: false }).limit(300),
        supabase.from('commissions').select('id,sale_id,profile_id,branch_id,sale_amount,commission_amount,status,paid_at,created_at').order('created_at', { ascending: false }).limit(500),
        supabase.from('stock_counts').select('id,branch_id,cluster_id,started_by,status,notes,started_at,closed_at,branches(name),clusters(name)').order('started_at', { ascending: false }).limit(100),
        supabase.from('stock_count_items').select('id,count_id,device_id,expected_status,counted_status,counted_by,counted_at,note,imei_snapshot').order('counted_at', { ascending: false }).limit(1500),
        supabase.from('notifications').select('id,recipient_id,branch_id,event_type,title,message,payload,read_at,expires_at,created_at').eq('recipient_id', uid).or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`).order('created_at', { ascending: false }).limit(200),
        supabase.from('audit_logs').select('id,actor_id,action,entity_type,entity_id,branch_id,details,created_at').order('created_at', { ascending: false }).limit(300),
        supabase.from('v_stock_aging').select('device_id,imei1,received_date,age_days,aging_bucket,status,branch_id,branch_name,cluster_id,cluster_name,assigned_to,agent_name,brand_name,model_name,variant,color,supplier').order('age_days', { ascending: false }).limit(500),
        supabase.from('v_sales_target_progress').select('target_id,profile_id,display_name,period_start,period_end,target_units,target_revenue,actual_units,actual_revenue,units_progress_percent,revenue_progress_percent').order('period_start', { ascending: false }).limit(500),
        supabase.rpc('get_dashboard_summary'),
        supabase.from('app_settings').select('value').eq('key', 'sales_receipt_controls').maybeSingle(),
      ]);
      if (p.error || !p.data || p.data.account_status !== 'active') {
        await supabase.auth.signOut(); setSession(null); setProfile(null); notify('Account is inactive or no longer authorized.', 'error'); setLoading(false); return;
      }
      const failedQueries = [
        ['inventory', d], ['sales', s], ['receipts', r], ['receipt requests', receiptRequests],
        ['branches', b], ['clusters', c], ['application links', l], ['device models', m],
        ['team', t], ['transfers', tr], ['retention settings', setting], ['agent assignments', assignments],
        ['ageing settings', agingSetting], ['sales targets', targets], ['commission rules', commissionRules],
        ['commissions', commissions], ['stock counts', stockCounts], ['stock count items', stockCountItems],
        ['notifications', notifications], ['audit log', auditLogs], ['stock ageing', agingRows],
        ['target progress', targetProgress], ['dashboard summary', dashboardSummary], ['receipt controls', salesControlsSetting],
      ].filter(([, result]) => Boolean((result as AnyRow).error)).map(([name]) => name);
      if (failedQueries.length) {
        throw new Error(`Workspace refresh was incomplete. Could not load: ${failedQueries.join(', ')}. Your previous workspace snapshot has been kept; reconnect and retry.`);
      }
      const next: Workspace = {
        inventory: d.data ?? [], sales: s.data ?? [], receipts: r.data ?? [], receiptRequests: receiptRequests.data ?? [], branches: b.data ?? [],
        clusters: c.data ?? [], links: l.data ?? [], models: m.data ?? [], team: t.data ?? [], assignments: assignments.data ?? [], transfers: tr.data ?? [],
        retentionDays: Number(setting.data?.value?.days ?? 90),
        appControls: { ...defaultAppControls, ...(salesControlsSetting.data?.value ?? {}) },
        agingThresholds: { freshDays: Number(agingSetting.data?.value?.fresh_days ?? 30), warningDays: Number(agingSetting.data?.value?.warning_days ?? 60), agedDays: Number(agingSetting.data?.value?.aged_days ?? 90) },
        targets: targets.data ?? [], targetProgress: targetProgress.data ?? [], commissionRules: commissionRules.data ?? [], commissions: commissions.data ?? [],
        stockCounts: stockCounts.data ?? [], stockCountItems: stockCountItems.data ?? [], notifications: notifications.data ?? [], auditLogs: auditLogs.data ?? [], agingRows: agingRows.data ?? [],
        stats: { stock_on_hand: Number(dashboardSummary.data?.stock_on_hand ?? (d.data ?? []).filter((x: AnyRow) => !['sold','lost','stolen','damaged'].includes(x.status)).length), available_stock: Number(dashboardSummary.data?.available_stock ?? (d.data ?? []).filter((x: AnyRow) => x.status === 'available').length), allocated_stock: Number(dashboardSummary.data?.allocated_stock ?? (d.data ?? []).filter((x: AnyRow) => x.status === 'allocated').length), sold_this_month: Number(dashboardSummary.data?.sold_this_month ?? (s.data ?? []).length), revenue_this_month: Number(dashboardSummary.data?.revenue_this_month ?? (s.data ?? []).reduce((sum: number, x: AnyRow) => sum + Number(x.sold_price || 0), 0)), fresh_stock: Number(dashboardSummary.data?.fresh_stock ?? 0), warning_stock: Number(dashboardSummary.data?.warning_stock ?? 0), aged_stock: Number(dashboardSummary.data?.aged_stock ?? 0), critical_stock: Number(dashboardSummary.data?.critical_stock ?? 0), unread_notifications: (notifications.data ?? []).filter((x: AnyRow) => !x.read_at).length, stock_by_status: dashboardSummary.data?.stock_by_status ?? (d.data ?? []).reduce((acc: Record<string, number>, row: AnyRow) => { acc[row.status] = (acc[row.status] || 0) + 1; return acc; }, {}) },
      };
      setProfile(p.data as Profile);
      setWorkspace(next); setCached(false);
      if (vaultCredentialRef.current && !vaultSavingRef.current) {
        vaultSavingRef.current = true;
        try { await saveOfflineVault(p.data.contact_email, vaultCredentialRef.current, p.data as Profile, next); vaultCredentialRef.current = null; await cacheDelete(`profile:${uid}`); await cacheDelete(`workspace:${uid}`); }
        catch (vaultError) { notify(vaultError instanceof Error ? `Workspace loaded, but offline vault could not be prepared: ${vaultError.message}` : 'Workspace loaded, but offline vault could not be prepared.', 'error'); }
        finally { vaultSavingRef.current = false; }
      }
    } catch (error) {
      notify(error instanceof Error ? `Could not refresh workspace: ${error.message}. Your current screen remains available; reconnect and retry.` : 'Could not refresh workspace. Your current screen remains available; reconnect and retry.', 'error');
      console.warn('NAKS workspace refresh failed:', error);
    } finally { setLoading(false); }
  }, [notify]);

  const syncQueue = useCallback(async () => {
    if (!session || !navigator.onLine || syncBusy.current || !configured) return;
    syncBusy.current = true; setSyncing(true);
    let completed = 0; let rejected = 0;
    try {
      const operations = await getPendingOperations();
      for (const operation of operations) {
        if (!navigator.onLine) break;
        if (operation.status === 'blocked') continue;
        if (operation.actorId !== session.user.id) {
          await markOperationBlocked(operation.id, 'This action was created under another signed-in account. Sign in as its creator to synchronize it.');
          rejected++; continue;
        }
        await markOperationAttempt(operation.id);
        const { data, error } = await supabase.rpc('sync_offline_operation', {
          p_operation_id: operation.id, p_operation_type: operation.type, p_payload: operation.payload,
        });
        if (error) {
          const errorCode = String((error as AnyRow).code || '');
          const httpStatus = Number((error as AnyRow).status || 0);
          const permanentDatabaseCodes = ['23505', '23503', '23514', '42501', 'P0001', '22023'];
          const permanentHttpStatus = [400, 403, 409, 422].includes(httpStatus);
          if (permanentDatabaseCodes.includes(errorCode) || permanentHttpStatus) {
            await markOperationBlocked(operation.id, error.message || `Server rejected this action (${errorCode || httpStatus}).`);
            rejected++;
            continue;
          }
          notify(`Synchronization paused: ${error.message}. The original operation ID is retained for a safe retry.`, 'error');
          break; // Network, expired-session, rate-limit or server error: retain the same idempotency key.
        }
        const result = data as AnyRow;
        if (result?.status === 'completed') {
          await removePendingOperation(operation.id); completed++;
          const history = (await cacheGet<AnyRow[]>('sync_history')) ?? [];
          await cacheSet('sync_history', [{ id: operation.id, type: operation.type, createdAt: operation.createdAt, result }, ...history].slice(0, 100));
        } else {
          await markOperationBlocked(operation.id, result?.message ?? result?.code ?? 'Server rejected this operation.'); rejected++;
        }
      }
      if (completed) {
        notify(`${completed} pending operation${completed === 1 ? '' : 's'} synchronized successfully${rejected ? `; ${rejected} need review` : ''}.`, rejected ? 'info' : 'success');
        await loadWorkspace(session.user.id);
      } else if (rejected) {
        notify(`${rejected} pending operation${rejected === 1 ? '' : 's'} need review. Open the Sync queue for server feedback.`, 'error');
      }
    } catch (error) {
      console.error('NAKS sync error', error);
    } finally {
      await refreshQueue(); syncBusy.current = false; setSyncing(false);
    }
  }, [session, loadWorkspace, notify, refreshQueue]);

  const submitOperation = useCallback(async (type: PendingOperation['type'], payload: Record<string, unknown>) => {
    if (!profile) throw new Error('Sign in before creating a transaction.');
    if (!navigator.onLine && !workspace.appControls.allowOfflineTransactions) throw new Error('Offline transactions are disabled by your administrator. Reconnect before submitting this action.');
    if (type === 'finalize_sale' && payload.device_id) {
      const existing = await getPendingOperations();
      if (existing.some(item => item.type === 'finalize_sale' && item.payload.device_id === payload.device_id && item.status !== 'blocked')) {
        throw new Error('A sale for this device is already awaiting synchronization. Check the Sync queue before creating another receipt.');
      }
    }
    const op = await queueOperation(profile.id, type, payload);
    await refreshQueue();
    if (navigator.onLine) await syncQueue();
    else notify('Saved on this device. It will synchronize when the connection returns.', 'info');
    return op;
  }, [profile, refreshQueue, syncQueue, notify, workspace.appControls.allowOfflineTransactions]);

  useEffect(() => {
    let alive = true;
    let subscription: { unsubscribe: () => void } | null = null;
    const onOnline = () => {
      setOnline(true);
      if (offlineAccessRef.current) {
        setProfile(null); setSession(null); setWorkspace(emptyWorkspace); setOfflineAccess(false);
        notify('Connection restored. Sign in online to revalidate your account and synchronize pending actions.', 'info');
      }
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator && window.isSecureContext) {
      const swUrl = new URL(`${APP_BASE_URL}sw.js`, document.baseURI).toString();
      navigator.serviceWorker.register(swUrl).catch(error => console.warn('NAKS service worker registration skipped:', error));
    }

    if (!configured) {
      setBooting(false);
      return () => {
        alive = false;
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      };
    }

    const timeout = window.setTimeout(() => { if (alive) setBooting(false); }, 10000);
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!alive) return;
        setSession(navigator.onLine ? data.session : null);
        if (data.session && navigator.onLine) {
          await refreshQueue();
        } else {
          await refreshQueue();
        }
      } catch (error) {
        console.warn('NAKS session bootstrap failed:', error);
      } finally {
        window.clearTimeout(timeout);
        if (alive) setBooting(false);
      }
    })();

    const authListener = supabase.auth.onAuthStateChange((event, next) => {
      if (!alive || !navigator.onLine) return;
      if (requireOnlineLoginRef.current && event !== 'SIGNED_IN') return;
      if (event === 'SIGNED_IN') requireOnlineLoginRef.current = false;
      setSession(next);
      if (!next && !offlineAccessRef.current) { setProfile(null); setWorkspace(emptyWorkspace); }
    });
    subscription = authListener.data.subscription;
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      subscription?.unsubscribe();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshQueue]);

  useEffect(() => { if (session) void loadWorkspace(session.user.id); }, [session, online, loadWorkspace, vaultRevision]);
  useEffect(() => { const handler = () => { if (session) void loadWorkspace(session.user.id); }; window.addEventListener('naks-refresh', handler); return () => window.removeEventListener('naks-refresh', handler); }, [session, loadWorkspace]);
  useEffect(() => { try { localStorage.setItem(preferenceKey, JSON.stringify(preferences)); } catch { /* Preferences are optional on storage-restricted devices. */ } document.body.dataset.theme = preferences.theme; }, [preferences]);
  useEffect(() => {
    if (!profile || preferences.idleLockMinutes <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const lock = () => {
      if (session) void supabase.auth.signOut();
      setSession(null); setProfile(null); setWorkspace(emptyWorkspace); setOfflineAccess(false); setPage('Overview');
    };
    const reset = () => { clearTimeout(timer); timer = setTimeout(lock, preferences.idleLockMinutes * 60 * 1000); };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'click'];
    events.forEach(event => window.addEventListener(event, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach(event => window.removeEventListener(event, reset)); };
  }, [profile?.id, session, preferences.idleLockMinutes]);
  const patchPreferences = (patch: Partial<UserPreferences>) => setPreferences(current => ({ ...current, ...patch }));
  const lastUnreadCount = useRef<number | null>(null);
  useEffect(() => {
    const unread = workspace.stats.unread_notifications;
    if (lastUnreadCount.current !== null && unread > lastUnreadCount.current && preferences.soundAlerts && typeof window !== 'undefined') {
      try { const audio = new AudioContext(); const oscillator = audio.createOscillator(); const gain = audio.createGain(); oscillator.frequency.value = 880; gain.gain.value = 0.045; oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + 0.13); oscillator.onended = () => void audio.close(); } catch { /* Sound is best-effort; visual alerts remain available. */ }
    }
    lastUnreadCount.current = unread;
  }, [workspace.stats.unread_notifications, preferences.soundAlerts]);
  useEffect(() => { if (online && session) void syncQueue(); }, [online, session, syncQueue]);
  useEffect(() => {
    if (!session || !online) return;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => { if (refreshTimer) clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { void loadWorkspace(session.user.id); }, 350); };
    const channel = supabase.channel(`naks-workspace-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${session.user.id}` }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'devices' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_transfers' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'receipt_requests' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, refreshSoon)
      .subscribe();
    return () => { if (refreshTimer) clearTimeout(refreshTimer); void supabase.removeChannel(channel); };
  }, [session?.user.id, online, loadWorkspace]);
  useEffect(() => {
    if (!session || !workspace.notifications.length) return;
    const upcoming = workspace.notifications.map(item => item.expires_at ? new Date(item.expires_at).getTime() : Infinity).filter(time => Number.isFinite(time) && time > Date.now());
    if (!upcoming.length) return;
    const timer = window.setTimeout(() => { if (session) void loadWorkspace(session.user.id); }, Math.min(2147480000, Math.max(500, Math.min(...upcoming) - Date.now() + 500)));
    return () => window.clearTimeout(timer);
  }, [workspace.notifications, session?.user.id, loadWorkspace]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && session && navigator.onLine) void loadWorkspace(session.user.id); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [session?.user.id, loadWorkspace]);

  async function logout() {
    const currentProfile = profile;
    if (!currentProfile) return;
    if (queue.length && !window.confirm(`There are ${queue.length} pending actions. They will remain on this device for the same staff account. Lock this workspace?`)) return;
    if (session) await supabase.auth.signOut();
    setSession(null); setProfile(null); setWorkspace(emptyWorkspace); setOfflineAccess(false); setPage('Overview');
    // Remove legacy plaintext caches from older releases; keep the encrypted vault and queued operations.
    await cacheDelete(`profile:${currentProfile.id}`); await cacheDelete(`workspace:${currentProfile.id}`); await refreshQueue();
  }

  const allowedPages = useMemo(() => {
    if (!profile) return [];
    const allow: Record<Profile['role'], string[]> = {
      admin: navigation.map(x => x.label),
      manager: ['Overview', 'Settings', 'Inventory', 'Stock aging', 'Receive stock', 'Allocation', 'Receipts & sales', 'Sold IMEIs', 'Transfers', 'Stock audit', 'Targets & commissions', 'Notifications', 'Messaging centre', 'Audit trail', 'Team', 'Reports', 'Sync queue'],
      team_leader: ['Overview', 'Settings', 'Inventory', 'Stock aging', 'Allocation', 'Receipts & sales', 'Sold IMEIs', 'Transfers', 'Stock audit', 'Targets & commissions', 'Notifications', 'Messaging centre', 'Team', 'Reports', 'Sync queue'],
      sales_agent: ['Overview', 'Settings', 'Inventory', 'Stock aging', 'Receipts & sales', 'Sold IMEIs', 'Transfers', 'Targets & commissions', 'Notifications', 'Sync queue'],
    };
    return allow[profile.role];
  }, [profile]);

  if (booting) return <main className="login-wrap"><div className="login-glass"><img className="login-logo" src={logoUrl} alt="NAKS Technologies"/><h1>NAKS SALES APP</h1><p className="muted">Loading secure workspace…</p></div></main>;
  if (!profile) return <Login onLogin={(s, p, password) => { requireOnlineLoginRef.current = false; vaultCredentialRef.current = password; setVaultRevision(value => value + 1); setSession(s); setProfile(p); setPage(preferences.homePage); setOfflineAccess(false); }} onOfflineUnlock={vault => { requireOnlineLoginRef.current = true; setSession(null); setProfile(vault.profile as Profile); const unlockedWorkspace = vault.workspace as Workspace; setWorkspace({ ...emptyWorkspace, ...unlockedWorkspace, appControls: { ...defaultAppControls, ...(unlockedWorkspace.appControls ?? {}) } }); setPage(preferences.homePage); setCached(true); setOfflineAccess(true); void refreshQueue(); }} />;

  const pendingDeviceIds = new Set(queue.filter(q => ['allocate_device','finalize_sale','request_transfer','return_device','set_device_condition'].includes(q.type) && q.payload.device_id).map(q => String(q.payload.device_id)));

  return <div className={`shell ${preferences.compactMode ? 'compact' : ''}`} data-theme={preferences.theme}>
    <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
      <div className="brand"><img className="brand-logo" src={logoUrl} alt="NAKS Technologies"/><div><b>NAKS SALES</b><small>MANAGEMENT SYSTEM</small></div><button className="close-nav" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={18}/></button></div>
      <div className="nav-caption">WORKSPACE</div>
      {navigation.filter(n => n.label !== 'Settings' && allowedPages.includes(n.label)).map(item => <button key={item.label} className={`nav-item ${page === item.label ? 'active' : ''}`} onClick={() => { setPage(item.label); setMobileOpen(false); }}><item.icon size={18}/>{item.label}{item.label === 'Sync queue' && queue.length > 0 && <span className="nav-count">{queue.length}</span>}{item.label === 'Notifications' && workspace.stats.unread_notifications > 0 && <span className="nav-count">{workspace.stats.unread_notifications}</span>}</button>)}
      {allowedPages.includes('Settings') && <><div className="nav-caption settings-caption">APP CONTROL</div><button className={`nav-item settings-nav ${page === 'Settings' ? 'active' : ''}`} onClick={() => { setPage('Settings'); setMobileOpen(false); }}><Settings size={18}/>Settings<span className="settings-dot"/></button></>}
      <div className="sidebar-bottom"><div className="profile-card"><div className="avatar">{profile.display_name.slice(0, 1).toUpperCase()}</div><div className="profile-info"><strong>{profile.display_name}</strong><span>{profile.role.replace('_', ' ')}</span></div><button onClick={logout} className="logout" title="Sign out" aria-label="Sign out"><LogOut size={17}/></button></div><p className="version">NAKS SALES APP · v1.5</p></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={20}/></button><div className="crumb"><span>Workspace</span><b>/</b><strong>{page}</strong></div><div className="top-actions"><button className="icon-btn" onClick={() => void loadWorkspace(profile.id)} title="Refresh" aria-label="Refresh workspace"><RefreshCw size={17}/></button><button className="icon-btn top-bell" onClick={() => setPage('Notifications')} title="Notifications" aria-label={`Notifications, ${workspace.stats.unread_notifications} unread`}><Bell size={18}/>{preferences.showUnreadCount && workspace.stats.unread_notifications > 0 && <span className="top-bell-count">{workspace.stats.unread_notifications > 99 ? '99+' : workspace.stats.unread_notifications}</span>}</button><div className="top-avatar">{profile.display_name.slice(0, 1).toUpperCase()}</div></div></header>
      <div className="content">
        <div className="workspace-search-row"><div className="workspace-search"><Search size={18}/><input value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && globalSearch.trim()) { const q = globalSearch.trim().toLowerCase(); const device = workspace.inventory.some(d => [d.imei1,d.imei2,d.device_models?.model_name,d.device_models?.brands?.name].filter(Boolean).join(' ').toLowerCase().includes(q)); const person = workspace.team.some(t => [t.display_name,t.contact_email,t.phone].filter(Boolean).join(' ').toLowerCase().includes(q)); const receipt = workspace.receipts.some(r => [r.receipt_number,r.customer_name,r.customer_phone].filter(Boolean).join(' ').toLowerCase().includes(q)); setPage(device ? 'Inventory' : person ? 'Team' : receipt ? 'Receipts & sales' : 'Overview'); if (!device && !person && !receipt) notify('No matching record found in the currently loaded workspace.', 'info'); } }} placeholder="Search IMEI, device, staff or receipt…" aria-label="Search workspace"/><button type="button" className="workspace-search-clear" onClick={() => setGlobalSearch('')} aria-label="Clear search"><X size={15}/></button></div><div className="search-status">{syncing ? 'Syncing…' : queue.length ? `${queue.length} pending` : !online ? 'Offline' : ''}{offlineAccess && <button className="mini" onClick={() => { requireOnlineLoginRef.current = true; setProfile(null); setSession(null); setWorkspace(emptyWorkspace); setOfflineAccess(false); notify('Sign in online to revalidate your account and synchronize pending actions.', 'info'); }}>Sign in online</button>}</div></div>
        {notice && <div className={`notice notice-${notice.kind}`}><span>{notice.message}</span><button onClick={() => setNotice(null)} aria-label="Dismiss"><X size={16}/></button></div>}
        <div className="welcome"><div><div className="eyebrow">NAKS TECHNOLOGIES · STOCK & SALES</div><h2>{page === 'Overview' ? `Welcome back, ${profile.display_name.split(' ')[0]}` : page}</h2>{page === 'Overview' && <div className={`role-label role-${profile.role}`}>{profile.role === 'team_leader' ? 'TEAM LEADER' : profile.role.replace('_',' ').toUpperCase()}</div>}<p className="muted">{page === 'Overview' ? 'Your stock, team activity and sales at a glance.' : 'Manage your NAKS workspace and transactions.'}</p></div><div className={`date-chip ${online ? 'online-chip' : 'offline-chip'}`}>{online ? <><Wifi size={15}/> Online</> : <><WifiOff size={15}/> Offline</>}</div></div>
        {page === 'Overview' && <>
          <div className="metrics"><Metric label="Stock on hand" value={workspace.stats.stock_on_hand.toLocaleString()} note="Active, accessible inventory" icon={<Smartphone/>}/><Metric label="Available stock" value={workspace.stats.available_stock.toLocaleString()} note="Ready for allocation" icon={<Package/>}/><Metric label="Allocated devices" value={workspace.stats.allocated_stock.toLocaleString()} note="Assigned to staff" icon={<Users/>}/><Metric label="Sold this month" value={workspace.stats.sold_this_month.toLocaleString()} note="Server-confirmed sales" icon={<ReceiptText/>}/><Metric label="Revenue this month" value={`UGX ${workspace.stats.revenue_this_month.toLocaleString()}`} note="Server-confirmed sales value" icon={<ChartNoAxesCombined/>}/><Metric label="Aged stock" value={(workspace.stats.aged_stock + workspace.stats.critical_stock).toLocaleString()} note="Above warning threshold" icon={<AlertTriangle/>}/></div>
          <div className="grid-two"><section className="panel"><div className="panel-head"><div><h3>Recent inventory</h3><p>IMEI-identified devices</p></div><button className="text-action" onClick={() => setPage('Inventory')}>View inventory ↗</button></div><DeviceTable devices={workspace.inventory.slice(0, 6)} /></section>
            <section className="panel"><div className="panel-head"><div><h3>Quick launch</h3><p>Admin-managed applications</p></div><Link2/></div><div className="launch-grid">{workspace.links.map(link => <a className="launch" key={link.id} href={link.url} target="_blank" rel="noreferrer" style={{ background: link.button_color || '#244a99' }}>{link.label}<span><ExternalLink size={14}/></span></a>)}{!workspace.links.length && <div className="empty">No application links configured.</div>}</div><div className="tip"><CircleHelp size={17}/><span>Links are maintained by the administrator.</span></div></section></div>
          <section className="panel"><PanelHeading title="Recent confirmed sales" detail="Server-confirmed receipts and sales" action={<button className="text-action" onClick={() => setPage('Receipts & sales')}>Open receipts ↗</button>}/><SalesTable sales={workspace.sales.slice(0, 6)} /></section>
        </>}
        {page === 'Inventory' && <InventoryBrowser initialDevices={workspace.inventory} staff={workspace.team} profile={profile} initialQuery={globalSearch} onReturn={async d => { try { await submitOperation('return_device', { device_id: d.id, reason: 'Returned to original allocator' }); notify('Return action queued for server validation.', 'success'); } catch (error) { notify(error instanceof Error ? error.message : 'Return failed.', 'error'); } }} onCondition={async (d, condition) => { try { await submitOperation('set_device_condition', { device_id: d.id, condition, reason: `Marked ${condition} from inventory` }); notify(`Device condition update queued: ${condition}.`, 'success'); } catch (error) { notify(error instanceof Error ? error.message : 'Condition update failed.', 'error'); } }} onDeleteRequest={async d => { const reason = window.prompt(`Why should IMEI ${d.imei1} be deleted?`); if (!reason || reason.trim().length < 5) { notify('Enter a deletion reason of at least five characters.', 'error'); return; } const { error } = await supabase.rpc('request_imei_deletion', { p_device_id: d.id, p_reason: reason.trim() }); if (error) notify(error.message, 'error'); else { notify(`Deletion approval request sent to Admin for IMEI ${d.imei1}.`, 'success'); await loadWorkspace(profile.id); } }}/>}
        {page === 'Inventory' && <ImeiDeletionPanel profile={profile} inventory={workspace.inventory} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Stock aging' && <StockAging workspace={workspace} online={online}/>}
        {page === 'Receive stock' && <ReceiveStock profile={profile} workspace={workspace} submit={submitOperation} online={online} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Allocation' && <Allocation workspace={workspace} profile={profile} submit={submitOperation} pendingDeviceIds={pendingDeviceIds} notify={notify}/>}
        {page === 'Receipts & sales' && <Receipts workspace={workspace} profile={profile} submit={submitOperation} pendingDeviceIds={pendingDeviceIds} queue={queue} notify={notify} online={online} appControls={workspace.appControls}/>}
        {page === 'Sold IMEIs' && <SoldImeiRegister workspace={workspace}/>}
        {page === 'Transfers' && <Transfers workspace={workspace} profile={profile} submit={submitOperation} pendingDeviceIds={pendingDeviceIds} notify={notify}/>}
        {page === 'Stock audit' && <StockAudit workspace={workspace} profile={profile} online={online} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Targets & commissions' && <TargetsCommissions workspace={workspace} profile={profile} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Notifications' && <NotificationsPage workspace={workspace} profile={profile} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/> }
        {page === 'Messaging centre' && <MessagingCentre workspace={workspace} profile={profile} notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Audit trail' && <AuditTrail workspace={workspace} profile={profile}/>}
        {page === 'Team' && <Team profile={profile} workspace={workspace} notify={notify} onRefresh={() => loadWorkspace(profile.id)}/>}
        {page === 'Device catalogue' && profile.role === 'admin' && <CatalogAdmin notify={notify} onRefresh={() => void loadWorkspace(profile.id)}/>}
        {page === 'Application links' && <ApplicationLinks workspace={workspace} profile={profile} notify={notify} onRefresh={() => loadWorkspace(profile.id)}/>}
        {page === 'Reports' && <Reports workspace={workspace}/>}
        {page === 'Settings' && <SettingsPage workspace={workspace} profile={profile} notify={notify} onRefresh={() => loadWorkspace(profile.id)} preferences={preferences} onPreferencesChange={patchPreferences} online={online}/>}
        {page === 'Sync queue' && <SyncQueue queue={queue} profileId={profile.id} syncing={syncing} online={online} onSync={syncQueue} onRetry={async id => { const old = queue.find(item => item.id === id); if (!old || !profile) return; await queueOperation(old.actorId, old.type, old.payload); await removePendingOperation(old.id); await refreshQueue(); if (online) await syncQueue(); }} />}
        <footer>NAKS SALES APP <span>•</span> Inventory, receipts and sales workspace</footer>
      </div>
    </main>
    {mobileOpen && <div className="scrim" onClick={() => setMobileOpen(false)}/>}
  </div>;
}

function Metric({ label, value, note, icon }: { label: string; value: React.ReactNode; note: string; icon: React.ReactNode }) {
  return <div className="metric"><div className="metric-top"><span>{label}</span><div className="metric-icon">{icon}</div></div><strong>{value}</strong><small>{note}</small></div>;
}
function PanelHeading({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return <div className="panel-head"><div><h3>{title}</h3>{detail && <p>{detail}</p>}</div>{action}</div>;
}
function Status({ status }: { status: string }) {
  const styles: Record<string, string> = { available: 'green', allocated: 'blue', sold: 'purple', returned: 'amber', transfer_pending: 'cyan', damaged: 'red', lost: 'red', stolen: 'red', pending: 'amber', accepted: 'green', declined: 'red' };
  return <span className={`status ${styles[status] || 'gray'}`}><i/>{String(status || 'unknown').replaceAll('_', ' ')}</span>;
}
function DeviceTable({ devices, profile, onReturn, onCondition, onDeleteRequest }: { devices: AnyRow[]; profile?: Profile; onReturn?: (device: AnyRow) => void; onCondition?: (device: AnyRow, condition: 'damaged' | 'lost' | 'stolen' | 'available') => void; onDeleteRequest?: (device: AnyRow) => void }) {
  const canSetCondition = profile?.role === 'admin' || profile?.role === 'manager';
  const canRequestDelete = profile?.role === 'manager';
  return <div className="table-scroll"><table><thead><tr><th>Device</th><th>IMEI 1</th><th>Received</th><th>Assigned</th><th>Status / actions</th></tr></thead><tbody>
    {devices.map(device => <tr key={device.id}><td>{device.device_models?.brands?.name ?? '—'} {device.device_models?.model_name ?? 'Unknown'}<small>{device.device_models?.variant ?? ''} {device.color ?? ''}</small></td><td className="imei">{device.imei1}</td><td>{device.received_date || '—'}</td><td>{device.assigned_name || (device.assigned_to ? String(device.assigned_to).slice(0, 8) : 'Unassigned')}</td><td><div className="row-actions"><Status status={device.status}/>{onReturn && ['allocated','transfer_pending'].includes(device.status) && device.assigned_to === profile?.id && <button className="mini" onClick={() => onReturn(device)}>Return to allocator</button>}{canSetCondition && onCondition && !['sold'].includes(device.status) && <select className="inline-action" value="" onChange={e => { if (e.target.value) onCondition(device, e.target.value as 'damaged'|'lost'|'stolen'|'available'); }}><option value="">Condition…</option><option value="damaged">Damaged</option><option value="lost">Lost</option><option value="stolen">Stolen</option>{['lost','stolen','damaged'].includes(device.status) && <option value="available">Recover</option>}</select>}{canRequestDelete && onDeleteRequest && device.status !== 'sold' && <button className="mini danger" onClick={() => onDeleteRequest(device)}>Request delete</button>}</div></td></tr>)}
    {!devices.length && <tr><td colSpan={5} className="empty">No inventory records are available.</td></tr>}
  </tbody></table></div>;
}
function InventoryBrowser({ initialDevices, staff, profile, onReturn, onCondition, onDeleteRequest, initialQuery = '' }: { initialDevices: AnyRow[]; staff: AnyRow[]; profile: Profile; initialQuery?: string; onReturn: (device: AnyRow) => void; onCondition: (device: AnyRow, condition: 'damaged'|'lost'|'stolen'|'available') => void; onDeleteRequest: (device: AnyRow) => void }) {
  const [rows, setRows] = useState<AnyRow[]>(initialDevices);
  const [offset, setOffset] = useState(initialDevices.length);
  const [hasMore, setHasMore] = useState(initialDevices.length >= 500);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const staffName = (id: string | null) => staff.find(person => person.id === id)?.display_name ?? '';
  const decorate = (items: AnyRow[]): AnyRow[] => items.map((item: AnyRow): AnyRow => ({ ...item, assigned_name: staffName(item.assigned_to) }));
  useEffect(() => { setRows(decorate(initialDevices)); setOffset(initialDevices.length); setHasMore(initialDevices.length >= 500); }, [initialDevices, staff]);
  const visibleRows = rows.filter(device => `${device.imei1} ${device.imei2 || ''} ${device.device_models?.model_name ?? ''} ${device.device_models?.brands?.name ?? ''} ${device.assigned_name || ''}`.toLowerCase().includes(query.toLowerCase()));

  async function loadMore() {
    if (busy || !hasMore) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('devices').select('id,imei1,imei2,color,status,received_date,purchase_price,expected_sale_price,branch_id,cluster_id,assigned_to,device_models(model_name,variant,brands(name))').order('received_date', { ascending: false }).range(offset, offset + 499);
      if (error) throw error;
      const page = decorate(data ?? []);
      setRows(current => [...current, ...page.filter(row => !current.some(existing => existing.id === row.id))]);
      setOffset(offset + (data?.length ?? 0));
      setHasMore((data?.length ?? 0) === 500);
    } catch (error) { window.alert(error instanceof Error ? error.message : 'Could not load more inventory.'); }
    finally { setBusy(false); }
  }

  useEffect(() => { if (initialQuery.trim()) { setQuery(initialQuery); void searchAll(initialQuery); } }, [initialQuery]);

  async function searchAll(termOverride = query) {
    if (!termOverride.trim()) return;
    setBusy(true);
    try {
      const term = termOverride.trim();
      const [primary, secondary] = await Promise.all([
        supabase.from('devices').select('id,imei1,imei2,color,status,received_date,purchase_price,expected_sale_price,branch_id,cluster_id,assigned_to,device_models(model_name,variant,brands(name))').ilike('imei1', `%${term}%`).limit(100),
        supabase.from('devices').select('id,imei1,imei2,color,status,received_date,purchase_price,expected_sale_price,branch_id,cluster_id,assigned_to,device_models(model_name,variant,brands(name))').ilike('imei2', `%${term}%`).limit(100),
      ]);
      if (primary.error) throw primary.error; if (secondary.error) throw secondary.error;
      const results = [...(primary.data ?? []), ...(secondary.data ?? [])];
      setRows(current => [...current, ...decorate(results).filter(row => !current.some(existing => existing.id === row.id))]);
      if (!results.length) window.alert('No matching IMEI was found within your authorized inventory scope.');
    } catch (error) { window.alert(error instanceof Error ? error.message : 'IMEI search failed.'); }
    finally { setBusy(false); }
  }

  return <section className="panel">
    <PanelHeading title="Device inventory" detail={`Loaded ${rows.length.toLocaleString()} device records. Use Load more for large inventories; IMEI search queries the server within your RLS scope.`} action={<div className="search-box"><Search size={16}/><input placeholder="Search loaded devices or IMEI" value={query} onChange={e => setQuery(e.target.value)}/><button className="mini" disabled={!query.trim() || busy} onClick={() => void searchAll()}>Search IMEI</button></div>}/>
    <DeviceTable devices={visibleRows} profile={profile} onReturn={onReturn} onCondition={onCondition} onDeleteRequest={onDeleteRequest}/>
    <div className="load-more-row"><span className="small-note">{visibleRows.length.toLocaleString()} visible · {rows.length.toLocaleString()} loaded</span><button className="secondary" disabled={busy || !hasMore} onClick={() => void loadMore()}>{busy ? 'Loading…' : hasMore ? 'Load 500 more devices' : 'All accessible inventory loaded'}</button></div>
  </section>;
}

function ImeiDeletionPanel({ profile, inventory, notify, onRefresh }: { profile: Profile; inventory: AnyRow[]; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [deviceId, setDeviceId] = useState(''); const [reason, setReason] = useState(''); const [requests, setRequests] = useState<AnyRow[]>([]); const [busy, setBusy] = useState(false);
  const canRequest = profile.role === 'manager'; const canReview = profile.role === 'admin';
  async function load() { const { data, error } = await supabase.from('imei_deletion_requests').select('id,device_id,imei1_snapshot,requested_by,branch_id,reason,status,review_note,created_at,requester:profiles!imei_deletion_requests_requested_by_fkey(display_name)').order('created_at',{ascending:false}).limit(100); if (error) notify(error.message,'error'); else setRequests(data || []); }
  useEffect(() => { if (canRequest || canReview) void load(); }, [profile.id]);
  async function submit(e: FormEvent) { e.preventDefault(); if (!deviceId) return; setBusy(true); try { const { error } = await supabase.rpc('request_imei_deletion',{p_device_id:deviceId,p_reason:reason}); if (error) throw error; notify('IMEI deletion request sent to Admin for approval.','success'); setDeviceId(''); setReason(''); await load(); } catch(err) { notify(err instanceof Error ? err.message : 'Could not request deletion.','error'); } finally { setBusy(false); } }
  async function review(req: AnyRow, decision: 'approve'|'reject') { const note = window.prompt(decision==='approve'?'Optional approval note:':'Reason for rejecting this request:') || ''; if (decision==='approve' && !window.confirm(`Approve deletion of IMEI ${req.imei1_snapshot}? Sales and movement history is retained.`)) return; const { error } = await supabase.rpc('review_imei_deletion',{p_request_id:req.id,p_decision:decision,p_note:note}); if (error) notify(error.message,'error'); else { notify(decision==='approve'?'IMEI deletion approved.':'IMEI deletion request rejected.','success'); await load(); onRefresh(); } }
  if (!canRequest && !canReview) return null;
  return <section className="panel form-panel imei-deletion-panel"><PanelHeading title={canReview ? 'IMEI deletion approvals' : 'Request IMEI deletion'} detail={canReview ? 'Review deletion requests submitted by branch Managers.' : 'Managers submit requests; an Admin must approve before the IMEI record is removed.'}/>
    {canRequest && <form className="form-grid one-col" onSubmit={submit}><FormField label="IMEI to remove"><select value={deviceId} onChange={e=>setDeviceId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose device IMEI"/>{inventory.filter(d=>d.status!=='sold').map(d=><option key={d.id} value={d.id}>{d.imei1} · {d.device_models?.brands?.name} {d.device_models?.model_name}</option>)}</select></FormField><FormField label="Reason for deletion"><input value={reason} onChange={e=>setReason(e.target.value)} minLength={5} required placeholder="Duplicate IMEI, incorrect entry…"/></FormField><button className="secondary" disabled={busy || !deviceId}>{busy?'Submitting…':'Send to Admin for approval'}</button></form>}
    <div className="receipt-list">{requests.map(req=><div className="receipt-row" key={req.id}><div><strong>{req.imei1_snapshot}</strong><small>{req.requester?.display_name || 'Manager'} · {req.reason} · {new Date(req.created_at).toLocaleString()}</small>{req.review_note && <small>{req.review_note}</small>}</div><div className="row-actions"><Status status={req.status}/>{canReview && req.status==='pending' && <><button className="mini danger" onClick={()=>void review(req,'reject')}>Reject</button><button className="mini success" onClick={()=>void review(req,'approve')}>Approve delete</button></>}</div></div>)}{!requests.length && <div className="empty">No IMEI deletion requests.</div>}</div>
  </section>;
}

function SalesTable({ sales }: { sales: AnyRow[] }) {
  return <div className="table-scroll"><table><thead><tr><th>IMEI</th><th>Receipt ref.</th><th>Sold date</th><th>Amount (UGX)</th></tr></thead><tbody>
    {sales.map(sale => <tr key={sale.id}><td className="imei">{sale.device_imei_snapshot || '—'}</td><td>{sale.receipt_id ? String(sale.receipt_id).slice(0, 8) : '—'}</td><td>{sale.sold_at ? new Date(sale.sold_at).toLocaleString() : '—'}</td><td>{Number(sale.sold_price).toLocaleString()}</td></tr>)}
    {!sales.length && <tr><td colSpan={4} className="empty">No confirmed sales yet.</td></tr>}
  </tbody></table></div>;
}
function FormField({ label, children }: { label: string; children: React.ReactNode }) { return <label className="field"><span>{label}</span>{children}</label>; }

function ImeiInput({ label, value, onChange, required = false, placeholder }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; placeholder?: string }) {
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const callbackRef = useRef(onChange);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  callbackRef.current = onChange;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(preferenceKey) || '{}');
      if (saved.scannerMode === 'camera') setScanning(true);
    } catch { /* Manual IMEI entry remains available if preferences cannot be read. */ }
  }, []);

  useEffect(() => {
    if (!scanning) return;
    let stopped = false;
    async function startScanner() {
      setScanError('');
      const video = videoRef.current;
      if (!video) { setScanError('Camera preview could not be opened.'); return; }
      if (!navigator.mediaDevices?.getUserMedia) {
        setScanError('Camera access is unavailable. Allow camera permission in Android settings or enter the IMEI manually.');
        return;
      }
      try {
        // ZXing supports common 1D and 2D device labels, including Code 128, EAN and QR.
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(undefined, video, result => {
          if (!result || stopped) return;
          const candidate = result.getText().replace(/\D/g, '');
          if (/^\d{14,16}$/.test(candidate)) {
            callbackRef.current(candidate);
            setScanning(false);
          }
        });
        if (stopped) controls.stop();
        else controlsRef.current = controls;
      } catch (error) {
        setScanError(error instanceof Error ? error.message : 'Could not start the camera. Allow camera permission, then enter the IMEI manually.');
      }
    }
    void startScanner();
    return () => {
      stopped = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [scanning]);

  return <FormField label={label}>
    <div className="imei-entry"><input type="text" inputMode="numeric" autoComplete="off" maxLength={16} pattern="[0-9]{14,16}" value={value} onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 16))} placeholder={placeholder || 'Enter 14–16 digit IMEI 1'} required={required}/><button type="button" className={`secondary scan-button ${scanning ? 'scan-active' : ''}`} onClick={() => { setScanError(''); setScanning(active => !active); }}><Camera size={16}/>{scanning ? 'Stop scanner' : 'Scan'}</button></div>
    {scanning && <div className="scanner-panel"><video ref={videoRef} playsInline muted autoPlay/><div className="scanner-hint">Point the rear camera at the device IMEI barcode. Keep the barcode inside the frame.</div>{scanError && <p className="scanner-error">{scanError}</p>}<button type="button" className="mini" onClick={() => setScanning(false)}>Close scanner</button></div>}
    <small className="small-note">Scan the barcode with your phone camera or type the IMEI manually. A paired Bluetooth/USB barcode scanner that types into the field is also supported.</small>
  </FormField>;
}
function SelectOptions({ options, placeholder = 'Select…' }: { options: { value: string; label: string }[]; placeholder?: string }) {
  return <option value="">{placeholder}</option>;
}

type BulkReceiveRow = { imei1: string; imei2: string; color: string; received_date: string; supplier: string; purchase_price: string; expected_sale_price: string; delivery_reference: string; notes: string };

function parseCsv(text: string): BulkReceiveRow[] {
  const rows: string[][] = [];
  let row: string[] = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (char === ',' && !quoted) { row.push(field.trim()); field = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim()); field = '';
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field.trim()); if (row.some(value => value !== '')) rows.push(row);
  if (rows.length < 2) throw new Error('The CSV must contain a header row and at least one device row.');
  const headers = rows.shift()!.map(value => value.toLowerCase().replace(/\s+/g, '_'));
  if (!headers.includes('imei1')) throw new Error('CSV must contain an `imei1` column.');
  return rows.map(values => {
    const record = Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
    return {
      imei1: String(record.imei1 || '').replace(/\s+/g, ''),
      imei2: String(record.imei2 || '').replace(/\s+/g, ''),
      color: String(record.color || ''),
      received_date: String(record.received_date || ''),
      supplier: String(record.supplier || ''),
      purchase_price: String(record.purchase_price || ''),
      expected_sale_price: String(record.expected_sale_price || ''),
      delivery_reference: String(record.delivery_reference || ''),
      notes: String(record.notes || ''),
    };
  });
}

function downloadBulkCsvTemplate() {
  const csv = 'imei1,imei2,color,received_date,supplier,purchase_price,expected_sale_price,delivery_reference,notes\n356789104567821,,Black,2026-12-02,Main Supplier,350000,420000,INV-001,Example row\n';
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'naks-bulk-stock-template.csv'; link.click(); URL.revokeObjectURL(url);
}

function ReceiveStock({ profile, workspace, submit, online, notify, onRefresh }: { profile: Profile; workspace: Workspace; submit: (t: PendingOperation['type'], p: Record<string, unknown>) => Promise<unknown>; online: boolean; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [modelId, setModelId] = useState(''); const [imei1, setImei1] = useState(''); const [imei2, setImei2] = useState(''); const [color, setColor] = useState('');
  const [receivedDate, setReceivedDate] = useState(new Date().toISOString().slice(0, 10)); const [supplier, setSupplier] = useState(''); const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState(''); const [branchId, setBranchId] = useState(''); const [deliveryReference, setDeliveryReference] = useState(''); const [notes, setNotes] = useState(''); const [busy, setBusy] = useState(false);
  const [bulkRows, setBulkRows] = useState<BulkReceiveRow[]>([]); const [bulkFile, setBulkFile] = useState(''); const [bulkBusy, setBulkBusy] = useState(false);
  async function readBulkCsv(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    try {
      const rows = parseCsv(await file.text());
      if (rows.length > 500) throw new Error('A batch can contain at most 500 devices. Split larger deliveries into smaller CSV files.');
      const seen = new Set<string>();
      for (const row of rows) {
        if (!/^\d{14,16}$/.test(row.imei1)) throw new Error(`Invalid IMEI 1: ${row.imei1 || '(blank)'}`);
        if (row.imei2 && (!/^\d{14,16}$/.test(row.imei2) || row.imei2 === row.imei1)) throw new Error(`Invalid or repeated IMEI 2 for ${row.imei1}`);
        for (const imei of [row.imei1, row.imei2].filter(Boolean)) {
          if (seen.has(imei)) throw new Error(`Duplicate IMEI inside this CSV: ${imei}`);
          if (workspace.inventory.some(device => device.imei1 === imei || device.imei2 === imei)) throw new Error(`IMEI already exists in the loaded inventory: ${imei}`);
          seen.add(imei);
        }
        if (row.purchase_price && (!Number.isFinite(Number(row.purchase_price)) || Number(row.purchase_price) < 0)) throw new Error(`Invalid purchase price for ${row.imei1}`);
        if (row.expected_sale_price && (!Number.isFinite(Number(row.expected_sale_price)) || Number(row.expected_sale_price) < 0)) throw new Error(`Invalid expected sale price for ${row.imei1}`);
      }
      setBulkRows(rows); setBulkFile(file.name); notify(`${rows.length} device row(s) read from CSV. Choose model and branch, then import.`, 'success');
    } catch (error) { setBulkRows([]); setBulkFile(''); notify(error instanceof Error ? error.message : 'Could not read the CSV file.', 'error'); }
    finally { event.target.value = ''; }
  }
  async function importBulk() {
    if (!modelId || !branchId || !bulkRows.length) { notify('Choose a model and branch, then load a valid CSV file.', 'error'); return; }
    setBulkBusy(true);
    const rows = bulkRows.map(row => ({
      model_id: modelId, imei1: row.imei1, imei2: row.imei2 || null, color: row.color || null,
      received_date: row.received_date || receivedDate, supplier: row.supplier || supplier || null,
      purchase_price: row.purchase_price === '' ? null : Number(row.purchase_price),
      expected_sale_price: row.expected_sale_price === '' ? null : Number(row.expected_sale_price),
      branch_id: branchId, delivery_reference: row.delivery_reference || deliveryReference || null,
      notes: row.notes || notes || null,
    }));
    try {
      if (online) {
        const { data, error } = await supabase.rpc('bulk_receive_devices', { p_rows: rows });
        if (error) throw error;
        notify(`${Number(data)} device(s) received successfully in one server transaction.`, 'success');
        onRefresh();
      } else {
        for (const row of rows) await submit('receive_device', row);
        notify(`${rows.length} device(s) saved to the offline synchronization queue.`, 'info');
      }
      setBulkRows([]); setBulkFile('');
    } catch (error) { notify(error instanceof Error ? error.message : 'Bulk receiving failed. No partial batch was committed by the server.', 'error'); }
    finally { setBulkBusy(false); }
  }
  async function save(e: FormEvent) {
    e.preventDefault(); if (!modelId || !branchId || !/^\d{14,16}$/.test(imei1.trim()) || (imei2.trim() && (!/^\d{14,16}$/.test(imei2.trim()) || imei2.trim() === imei1.trim()))) { notify('Select model and branch. IMEI 1 and optional IMEI 2 must be distinct 14–16 digit numbers.', 'error'); return; }
    setBusy(true);
    try { await submit('receive_device', { model_id: modelId, imei1: imei1.trim(), imei2: imei2.trim() || null, color: color || null, received_date: receivedDate, supplier: supplier || null, purchase_price: purchasePrice.trim() === '' ? null : Number(purchasePrice), expected_sale_price: salePrice ? Number(salePrice) : null, branch_id: branchId, delivery_reference: deliveryReference || null, notes: notes || null }); notify('Stock receiving saved to the synchronization queue. It enters inventory only after server confirmation.', 'success'); setImei1(''); setImei2(''); setPurchasePrice(''); setSalePrice(''); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not save stock receipt.', 'error'); }
    finally { setBusy(false); }
  }
  return <><section className="panel form-panel"><PanelHeading title="Receive new stock" detail="Register each device against its IMEI. Server validation prevents duplicate IMEIs."/><form className="form-grid" onSubmit={save}>
    <FormField label="Brand / model"><select value={modelId} onChange={e => setModelId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose model"/>{workspace.models.map(m => <option key={m.id} value={m.id}>{m.brands?.name} {m.model_name} {m.variant || ''}</option>)}</select></FormField>
    <FormField label="Receiving branch"><select value={branchId} onChange={e => setBranchId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose branch"/>{workspace.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></FormField>
    <ImeiInput label="IMEI 1" value={imei1} onChange={setImei1} required placeholder="Primary IMEI 1"/>
    <FormField label="IMEI 2 (optional)"><input inputMode="numeric" maxLength={16} value={imei2} onChange={e => setImei2(e.target.value.replace(/\D/g, ''))} placeholder="Secondary IMEI"/></FormField>
    <FormField label="Color"><input value={color} onChange={e => setColor(e.target.value)} placeholder="Device color"/></FormField>
    <FormField label="Date received"><input type="date" value={receivedDate} onChange={e => setReceivedDate(e.target.value)} required/></FormField>
    <FormField label="Supplier"><input value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="Supplier name"/></FormField>
    <FormField label="Purchase price (UGX) · optional"><input type="number" min="0" step="1" value={purchasePrice} onChange={e => setPurchasePrice(e.target.value)} placeholder="Leave blank if unknown"/></FormField>
    <FormField label="Expected sale price (UGX)"><input type="number" min="0" step="1" value={salePrice} onChange={e => setSalePrice(e.target.value)}/></FormField>
    <FormField label="Delivery reference"><input value={deliveryReference} onChange={e => setDeliveryReference(e.target.value)} placeholder="Invoice / delivery ref."/></FormField>
    <FormField label="Notes"><input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional notes"/></FormField>
    <div className="form-actions"><button className="primary" disabled={busy}>{busy ? 'Saving…' : online ? 'Receive stock' : 'Save offline'}</button><span className="muted">{online ? 'Queued first, then server-validated.' : 'Will sync when internet returns.'}</span></div>
  </form></section>
  <section className="panel form-panel bulk-panel"><PanelHeading title="Bulk receive from CSV" detail="Use one model and branch for the batch. Up to 500 devices per CSV. IMEIs are validated again by PostgreSQL."/><div className="bulk-actions"><button type="button" className="secondary" onClick={downloadBulkCsvTemplate}><Download size={16}/> Download CSV template</button><label className="file-picker"> <Upload size={16}/> Choose CSV<input type="file" accept=".csv,text/csv" onChange={readBulkCsv}/></label></div>{bulkFile && <p className="small-note">File: {bulkFile} · {bulkRows.length} valid device row(s)</p>}{bulkRows.length > 0 && <><div className="table-scroll"><table><thead><tr><th>IMEI 1</th><th>IMEI 2</th><th>Color</th><th>Purchase price</th><th>Supplier</th></tr></thead><tbody>{bulkRows.slice(0,5).map(row => <tr key={row.imei1}><td className="imei">{row.imei1}</td><td>{row.imei2 || '—'}</td><td>{row.color || '—'}</td><td>{row.purchase_price || '0'}</td><td>{row.supplier || '—'}</td></tr>)}</tbody></table></div><div className="form-actions"><button type="button" className="primary" disabled={bulkBusy || !modelId || !branchId} onClick={() => void importBulk()}>{bulkBusy ? 'Importing…' : online ? `Import ${bulkRows.length} devices` : `Queue ${bulkRows.length} devices offline`}</button><button type="button" className="secondary" onClick={() => { setBulkRows([]); setBulkFile(''); }}>Clear batch</button></div></>}</section>
  </>;
}

function CatalogAdmin({ notify, onRefresh }: { notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [brands, setBrands] = useState<AnyRow[]>([]);
  const [models, setModels] = useState<AnyRow[]>([]);
  const [brandName, setBrandName] = useState(''); const [modelName, setModelName] = useState('');
  const [variant, setVariant] = useState(''); const [brandId, setBrandId] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [brandResult, modelResult] = await Promise.all([
      supabase.from('brands').select('id,name').eq('is_active', true).order('name'),
      supabase.from('device_models').select('id,model_name,variant,brand_id,brands(name)').eq('is_active', true).order('model_name'),
    ]);
    if (brandResult.error) notify(brandResult.error.message, 'error');
    if (modelResult.error) notify(modelResult.error.message, 'error');
    setBrands(brandResult.data ?? []); setModels(modelResult.data ?? []);
  };
  useEffect(() => { void load(); }, []);
  async function addBrand(e: FormEvent) {
    e.preventDefault(); const name = brandName.trim(); if (!name) return;
    setBusy(true);
    try { const { error } = await supabase.from('brands').insert({ name, is_active: true }); if (error) throw error; notify('Brand added to the device catalogue.', 'success'); setBrandName(''); await load(); onRefresh(); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not add brand.', 'error'); }
    finally { setBusy(false); }
  }
  async function addModel(e: FormEvent) {
    e.preventDefault(); const name = modelName.trim(); if (!brandId || !name) return;
    setBusy(true);
    try { const { error } = await supabase.from('device_models').insert({ brand_id: brandId, model_name: name, variant: variant.trim() || null, is_active: true }); if (error) throw error; notify('Device model added to the catalogue.', 'success'); setModelName(''); setVariant(''); await load(); onRefresh(); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not add device model.', 'error'); }
    finally { setBusy(false); }
  }
  return <div className="catalog-page">
    <section className="panel"><PanelHeading title="Device catalogue" detail="Admin-managed constants. Register each brand and model once; individual devices are distinguished by their IMEI numbers."/><div className="tip"><ShieldCheck size={16}/><span>Staff select an existing brand and model when receiving stock. Only the device IMEI 1 / IMEI 2 varies from unit to unit.</span></div></section>
    <div className="grid-two">
      <section className="panel form-panel"><PanelHeading title="Add device brand" detail="Create a brand before adding its models."/><form className="form-grid one-col" onSubmit={addBrand}><FormField label="Brand name"><input value={brandName} onChange={e => setBrandName(e.target.value)} required placeholder="e.g. Samsung"/></FormField><button className="secondary" disabled={busy}><Plus size={16}/> Add brand</button></form><div className="divider-line"/><PanelHeading title={`Existing brands (${brands.length})`}/><div className="catalog-chip-list">{brands.map(brand => <span className="catalog-chip" key={brand.id}>{brand.name}</span>)}{!brands.length && <div className="empty">No brands created yet.</div>}</div></section>
      <section className="panel form-panel"><PanelHeading title="Add device model" detail="Every model belongs to one brand."/><form className="form-grid one-col" onSubmit={addModel}><FormField label="Brand"><select value={brandId} onChange={e => setBrandId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose brand"/>{brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></FormField><FormField label="Model name"><input value={modelName} onChange={e => setModelName(e.target.value)} required placeholder="e.g. Galaxy A07"/></FormField><FormField label="Variant / storage"><input value={variant} onChange={e => setVariant(e.target.value)} placeholder="e.g. 4+64GB"/></FormField><button className="secondary" disabled={busy}><Plus size={16}/> Add model</button></form><div className="divider-line"/><PanelHeading title={`Existing models (${models.length})`}/><div className="catalog-model-list">{models.map(model => <div className="receipt-row" key={model.id}><div><strong>{model.brands?.name || 'Brand'} {model.model_name}</strong><small>{model.variant || 'Standard variant'}</small></div><Status status="available"/></div>)}{!models.length && <div className="empty">No models created yet.</div>}</div></section>
    </div>
  </div>;
}

function Allocation({ workspace, profile, submit, pendingDeviceIds, notify }: { workspace: Workspace; profile: Profile; submit: (t: PendingOperation['type'], p: Record<string, unknown>) => Promise<unknown>; pendingDeviceIds: Set<string>; notify: (m: string, k?: Notice['kind']) => void }) {
  const [deviceId, setDeviceId] = useState(''); const [imeiLookup, setImeiLookup] = useState(''); const [recipientId, setRecipientId] = useState(''); const [clusterId, setClusterId] = useState(''); const [busy, setBusy] = useState(false);
  const clusters = workspace.clusters.filter(c => profile.role === 'admin' || (profile.role === 'manager' ? workspace.branches.some(b => b.id === c.branch_id && b.manager_id === profile.id) : c.team_leader_id === profile.id));
  const recipients = profile.role === 'team_leader'
    ? workspace.team.filter(p => p.role === 'sales_agent' && p.account_status === 'active' && (workspace.assignments ?? []).some(a => a.agent_id === p.id && a.cluster_id === clusterId && a.is_active))
    : workspace.team.filter(p => p.role === 'team_leader' && p.account_status === 'active' && clusters.some(c => c.id === clusterId && c.team_leader_id === p.id));
  const eligible = workspace.inventory.filter(d => !pendingDeviceIds.has(d.id) && (['available', 'returned'].includes(d.status) || (d.status === 'allocated' && d.assigned_to === profile.id)) && (profile.role === 'admin' || clusters.some(c => c.id === d.cluster_id || c.branch_id === d.branch_id)));
  const myAllocated = workspace.inventory.filter(d => d.status === 'allocated' && d.assigned_to === profile.id);
  function locateEligibleImei(value: string) { setImeiLookup(value); if (/^\d{14,16}$/.test(value)) { const found = eligible.find(d => d.imei1 === value || d.imei2 === value); if (found) { setDeviceId(found.id); notify(`Matched ${found.imei1} to the selected device.`, 'success'); } else notify('This IMEI was not found in your allocation scope.', 'error'); } }
  async function allocate(e: FormEvent) { e.preventDefault(); setBusy(true); try { await submit('allocate_device', { device_id: deviceId, agent_id: recipientId, cluster_id: clusterId }); notify('Allocation submitted. The server validates your role, branch and cluster before confirming it.', 'success'); setDeviceId(''); setRecipientId(''); setImeiLookup(''); } catch (error) { notify(error instanceof Error ? error.message : 'Allocation failed.', 'error'); } finally { setBusy(false); } }
  const recipientLabel = profile.role === 'team_leader' ? 'Sales Agent' : 'Team Leader';
  return <div className="grid-two"><section className="panel form-panel"><PanelHeading title="Allocate device" detail="Allocation recipients are restricted by your role and assigned organizational scope."/><form className="form-grid one-col" onSubmit={allocate}>
    <ImeiInput label="Scan or enter IMEI 1 to find device" value={imeiLookup} onChange={locateEligibleImei}/><FormField label="Device / IMEI"><select value={deviceId} onChange={e => { setDeviceId(e.target.value); setImeiLookup(eligible.find(d => d.id === e.target.value)?.imei1 || ''); }} required><SelectOptions options={[]} placeholder="Select device"/>{eligible.map(d => <option key={d.id} value={d.id}>{d.imei1} · {d.device_models?.brands?.name} {d.device_models?.model_name}</option>)}</select></FormField>
    <FormField label="Cluster"><select value={clusterId} onChange={e => { setClusterId(e.target.value); setRecipientId(''); }} required><SelectOptions options={[]} placeholder="Select cluster"/>{clusters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></FormField>
    <FormField label={recipientLabel}><select value={recipientId} onChange={e => setRecipientId(e.target.value)} required><SelectOptions options={[]} placeholder={`Select ${recipientLabel.toLowerCase()}`}/>{recipients.map(a => <option key={a.id} value={a.id}>{a.display_name} · {a.contact_email}</option>)}</select></FormField>
    <button className="primary" disabled={busy || !deviceId || !clusterId || !recipientId}>{busy ? 'Submitting…' : 'Allocate stock'}</button>
  </form><div className="divider-line"/><PanelHeading title={`Stock currently allocated to you (${myAllocated.length})`} detail="Devices allocated to your account are available here for onward allocation or return to the person who allocated them."/><div className="receipt-list">{myAllocated.map(d=><div className="receipt-row" key={d.id}><div><strong className="imei">{d.imei1}</strong><small>{d.device_models?.brands?.name || ''} {d.device_models?.model_name || ''} · {d.device_models?.variant || ''}</small></div><Status status={d.status}/></div>)}{!myAllocated.length && <div className="empty">No devices are currently allocated to your account.</div>}</div>
  </section><section className="panel"><PanelHeading title="Allocation rules" detail="Enforced by the Supabase allocation function."/><ul className="check-list"><li>Managers allocate to Team Leaders in their own branch clusters.</li><li>Team Leaders allocate to active Sales Agents assigned to their own cluster.</li><li>Sales Agents cannot allocate stock.</li><li>Device and cluster must belong to the same branch.</li><li>Every allocation creates an audit record and recipient notification.</li></ul></section></div>;
}

function printReceipt(receipt: AnyRow, servedBy: string, footerText = 'Thank You', showServedBy = true) {
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
  const money = (value: unknown) => Number(value || 0).toLocaleString('en-US');
  const dateText = new Date(receipt.generated_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const receiptItems = Array.isArray(receipt.receipt_items) ? receipt.receipt_items : [];
  const rows = receiptItems.map((item: AnyRow) => {
    const model = [item.brand_snapshot, item.model_snapshot, item.variant_snapshot].filter(Boolean).join(' ');
    return `<tr><td class="item-name">${escape(model || 'Device')}<small><b>IMEI:</b> ${escape(item.imei1_snapshot || '—')}${item.imei2_snapshot ? `<br><b>IMEI 2:</b> ${escape(item.imei2_snapshot)}` : ''}</small></td><td class="qty">1</td><td class="price">${money(item.unit_price)}</td></tr>`;
  }).join('');
  const popup = window.open('', '_blank', 'width=760,height=1000');
  if (!popup) return;
  popup.document.write(`<!doctype html><html><head><title>Receipt ${escape(receipt.receipt_number)}</title><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#202b3d;font-family:Arial,Helvetica,sans-serif}.receipt{width:min(100%,760px);margin:0 auto;padding:54px 54px 60px;background:#fff}.brand{text-align:center;padding-bottom:42px;border-bottom:2px solid #e1e7ef}.brand h1{margin:0;color:#0b2746;font-size:clamp(28px,5.5vw,48px);letter-spacing:1px;font-weight:800}.brand p{margin:8px 0 0;color:#647690;font-size:clamp(16px,3.2vw,28px);letter-spacing:5px}.meta{text-align:center;padding:34px 0 37px;border-bottom:2px solid #e1e7ef;font-size:clamp(18px,3.7vw,30px);line-height:1.75}.meta strong{font-weight:700}.section-title{text-align:center;font-size:clamp(22px,4vw,34px);font-weight:700;color:#0b2746;margin:37px 0 25px}.customer{display:grid;grid-template-columns:1fr 1.25fr;gap:17px 20px;font-size:clamp(17px,3.6vw,29px);padding-bottom:38px;border-bottom:2px solid #e1e7ef}.customer .label{color:#647690}.customer .value{overflow-wrap:anywhere}.items{margin-top:45px;width:100%;border-collapse:collapse;table-layout:fixed}.items th{font-size:clamp(16px,3vw,25px);color:#647690;text-align:left;padding:12px 0 15px;border-bottom:2px solid #e1e7ef}.items th:nth-child(2),.items td.qty{text-align:center;width:12%}.items th:nth-child(3),.items td.price{text-align:right;width:28%;white-space:nowrap}.items td{font-size:clamp(17px,3.5vw,29px);padding:23px 0 12px;vertical-align:top}.items td.item-name{font-weight:700;overflow-wrap:anywhere}.items td.item-name small{display:block;margin-top:38px;font-size:clamp(15px,3vw,23px);font-weight:400;color:#47576e}.items td.item-name small b{font-weight:700}.items tbody tr{border-bottom:2px solid #e1e7ef}.gross{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:66px;font-size:clamp(19px,3.8vw,31px);font-weight:700}.gross strong{color:#0b2746;white-space:nowrap}.thanks{text-align:center;margin-top:57px}.stars{font-size:25px;letter-spacing:6px;color:#9aa9bd;margin-bottom:32px}.served{font-size:clamp(18px,3.4vw,27px);color:#647690;font-style:italic;margin-bottom:18px}.thank-you{font-size:clamp(24px,4.2vw,34px);font-weight:700;color:#0b2746}.no-items{padding:26px 0;color:#647690;font-size:17px;text-align:center}@media(max-width:520px){.receipt{padding:28px 22px 38px}.brand{padding-bottom:28px}.meta{padding:25px 0 27px}.customer{gap:13px 12px;padding-bottom:28px}.items{margin-top:30px}.items td.item-name small{margin-top:22px}.gross{margin-top:42px}.thanks{margin-top:42px}}@media print{.receipt{width:100%;max-width:none;padding:34px 38px}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body><main class="receipt"><header class="brand"><h1>NAKS TECHNOLOGIES</h1><p>TECHNOLOGIES</p></header>
    <section class="meta"><div><strong>Receipt No:</strong> ${escape(receipt.receipt_number)}</div><div><strong>Date:</strong> ${escape(dateText)}</div></section>
    <h2 class="section-title">Customer Details</h2>
    <section class="customer"><div class="label">Name:</div><div class="value">${escape(receipt.customer_name)}</div><div class="label">Phone No:</div><div class="value">${escape(receipt.customer_phone || '—')}</div><div class="label">ID No:</div><div class="value">${escape(receipt.customer_id_reference || '—')}</div></section>
    <table class="items"><thead><tr><th>Item</th><th>Qty</th><th>Price</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="no-items">No item details found on this receipt.</td></tr>'}</tbody></table>
    <div class="gross"><span>Gross Total:</span><strong>UGX ${money(receipt.total)}</strong></div>
    <footer class="thanks"><div class="stars">* * *</div>${showServedBy ? `<div class="served">Served by ${escape(servedBy || 'NAKS Technologies')}</div>` : ''}<div class="thank-you">${escape(footerText || 'Thank You')}</div></footer></main><script>window.onload=()=>window.print();</script></body></html>`);
  popup.document.close();
}


function printPendingSaleDraft(operation: PendingOperation, device?: AnyRow) {
  const logoHref = new URL(logoUrl, document.baseURI).href;
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
  const popup = window.open('', '_blank', 'width=760,height=850');
  if (!popup) return;
  const payload = operation.payload;
  const model = device ? `${device.device_models?.brands?.name ?? ''} ${device.device_models?.model_name ?? ''} ${device.device_models?.variant ?? ''}` : 'Device details pending server validation';
  popup.document.write(`<!doctype html><html><head><title>Pending sale draft</title><meta charset="utf-8"><style>
    body{font:14px Arial,sans-serif;color:#152039;margin:32px}header{display:flex;align-items:center;gap:16px;border-bottom:2px solid #183e8b;padding-bottom:16px}header img{width:90px;height:90px;object-fit:contain}h1{font-size:23px;margin:0}.flag{margin:24px 0;padding:16px;background:#fff4d6;border:2px solid #e5a32c;color:#754800;font-weight:bold;text-align:center}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:20px 0}.total{text-align:right;font-size:19px;font-weight:bold;margin-top:24px}.foot{margin-top:32px;color:#66718a;font-size:12px}@media print{button{display:none}}
    </style></head><body><header><img src="${escape(logoHref)}"><div><h1>NAKS TECHNOLOGIES</h1><p>Offline sale draft</p></div></header>
    <div class="flag">PENDING — NOT A FINAL RECEIPT. Payment/sale is not confirmed.</div>
    <div class="meta"><div><b>Local draft:</b> ${escape(operation.id.slice(0, 12))}</div><div><b>Created:</b> ${escape(new Date(operation.createdAt).toLocaleString())}</div><div><b>Customer:</b> ${escape(payload.customer_name)}</div><div><b>Phone:</b> ${escape(payload.customer_phone || '—')}</div><div><b>Payment method:</b> ${escape(payload.payment_method)}</div><div><b>Device:</b> ${escape(model)}</div><div><b>IMEI:</b> ${escape(device?.imei1 || 'Awaiting server validation')}</div></div>
    <div class="total">DRAFT TOTAL: UGX ${Number(payload.selling_price ?? 0).toLocaleString()}</div>
    <div class="foot">This is a local draft only. It is not an official receipt or proof of sale. A final receipt number is issued only after the NAKS server validates and confirms the sale.</div><script>window.onload=()=>window.print();</script></body></html>`);
  popup.document.close();
}

function Receipts({ workspace, profile, submit, pendingDeviceIds, queue, notify, online, appControls }: { workspace: Workspace; profile: Profile; submit: (t: PendingOperation['type'], p: Record<string, unknown>) => Promise<unknown>; pendingDeviceIds: Set<string>; queue: PendingOperation[]; notify: (m: string, k?: Notice['kind']) => void; online: boolean; appControls: AppControls }) {
  const [deviceId, setDeviceId] = useState(''); const [imeiLookup, setImeiLookup] = useState(''); const [customer, setCustomer] = useState(''); const [phone, setPhone] = useState(''); const [reference, setReference] = useState('');
  const [method, setMethod] = useState('cash'); const [paymentReference, setPaymentReference] = useState(''); const [price, setPrice] = useState(''); const [notes, setNotes] = useState(''); const [busy, setBusy] = useState(false);
  const canSellBranchStock = ['admin', 'manager'].includes(profile.role);
  const sellable = workspace.inventory.filter(d => !pendingDeviceIds.has(d.id) && ((canSellBranchStock && ['available', 'allocated'].includes(d.status)) || (d.status === 'allocated' && d.assigned_to === profile.id)));
  function locateSellableImei(value: string) { setImeiLookup(value); if (/^\d{14,16}$/.test(value)) { const found = sellable.find(d => d.imei1 === value || d.imei2 === value); if (found) { setDeviceId(found.id); if (found.expected_sale_price) setPrice(String(found.expected_sale_price)); notify('Matched IMEI to an eligible device.', 'success'); } else notify('This IMEI is not available for sale in your authorized stock.', 'error'); } }
  async function createReceipt(e: FormEvent) { e.preventDefault(); if (appControls.requireCustomerPhone && !phone.trim()) { notify('Customer phone is required by the administrator.', 'error'); return; } if (appControls.requireCustomerId && !reference.trim()) { notify('Customer ID is required by the administrator.', 'error'); return; } if (Number(price) < 0 || !Number.isFinite(Number(price))) { notify('Enter a valid sale price.', 'error'); return; } if (appControls.confirmSales && !window.confirm(`Confirm sale of IMEI ${imeiLookup || 'selected device'} for UGX ${Number(price).toLocaleString()}? The device will be marked sold only after server confirmation.`)) return; setBusy(true); try { if (['sales_agent','team_leader'].includes(profile.role)) { if (!online) throw new Error('Receipt requests must be submitted online so the manager can review them.'); const { error } = await supabase.rpc('submit_receipt_request', { p_device_id: deviceId, p_customer_name: customer.trim(), p_customer_phone: phone || null, p_customer_reference: reference || null, p_payment_method: method, p_payment_reference: paymentReference || null, p_selling_price: Number(price), p_notes: notes || null }); if (error) throw error; notify('Receipt request sent for manager approval. The IMEI is not marked sold yet.', 'success'); } else { await submit('finalize_sale', { device_id: deviceId, customer_name: customer.trim(), customer_phone: phone || null, customer_reference: reference || null, payment_method: method, payment_reference: paymentReference || null, selling_price: Number(price), notes: notes || null }); notify(online ? 'Receipt generated and sale submitted for server confirmation.' : 'Sale saved as pending. It is not marked sold until the server accepts it.', 'success'); } setDeviceId(''); setCustomer(''); setPhone(''); setReference(''); setPrice(''); } catch (error) { notify(error instanceof Error ? error.message : 'Could not submit sale.', 'error'); } finally { setBusy(false); } }
  const receiptDate = new Date().toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const selectedDevice = sellable.find(d => d.id === deviceId);
  return <div className="receipt-generator-layout"><section className="panel form-panel receipt-generator-card"><PanelHeading title="Generate a professional receipt" detail="Fill in the customer and device details below."/><form className="receipt-entry-form" onSubmit={createReceipt}>
    <div className="receipt-field-grid"><FormField label="Receipt No"><input value="Generated after approval" readOnly/></FormField><FormField label="Date & Time"><input value={receiptDate} readOnly/></FormField></div>
    <FormField label="Customer Name *"><input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="e.g. Kintu Noah" required minLength={2}/></FormField>
    <div className="receipt-field-grid"><FormField label="Phone Number *"><input value={phone} onChange={e => setPhone(e.target.value)} placeholder="e.g. 0758…" required/></FormField><FormField label="ID Number"><input value={reference} onChange={e => setReference(e.target.value)} placeholder="e.g. CM84013" required={appControls.requireCustomerId}/></FormField></div>
    <FormField label="Item Description *"><select value={deviceId} onChange={e => { setDeviceId(e.target.value); const d = sellable.find(x => x.id === e.target.value); setImeiLookup(d?.imei1 || ''); if (d?.expected_sale_price) setPrice(String(d.expected_sale_price)); }} required><SelectOptions options={[]} placeholder="Select item…"/>{sellable.map(d => <option key={d.id} value={d.id}>{d.device_models?.brands?.name} {d.device_models?.model_name} {d.device_models?.variant || ''} · {d.imei1}</option>)}</select></FormField>
    <div className="receipt-field-grid"><FormField label="Quantity *"><input value="1" readOnly/></FormField><FormField label="Unit Price (UGX) *"><input type="number" min="0" step="1" value={price} onChange={e => setPrice(e.target.value)} placeholder="e.g. 651000" required/></FormField></div>
    <FormField label="IMEI (optional)"><div className="imei-entry"><input value={imeiLookup} onChange={e => locateSellableImei(e.target.value)} placeholder="e.g. 351929930417675" inputMode="numeric"/><span className="receipt-imei-status">{selectedDevice ? 'Device selected' : 'Select device above'}</span></div></FormField>
    <FormField label="Served by *"><input value={profile.display_name} readOnly/></FormField>
    <button className="primary receipt-generate-button" disabled={busy || !deviceId}>{busy ? 'Submitting…' : (profile.role === 'manager' || profile.role === 'admin') ? 'Generate Receipt' : 'Submit Receipt for Approval'}</button>
    <p className="small-note"><ShieldCheck size={15}/> Official receipts are issued only after authorized approval. The IMEI is marked sold only after server confirmation.</p>
  </form></section>
  {workspace.receiptRequests.some(req => req.requested_by === profile.id) && <section className="panel"><PanelHeading title="My receipt requests" detail="Track the manager approval and official receipt number for forms you submitted."/><div className="receipt-list">{workspace.receiptRequests.filter(req => req.requested_by === profile.id).slice(0,20).map(req => <div className="receipt-row" key={req.id}><div><strong>{req.customer_name} · {req.devices?.imei1 || 'IMEI'}</strong><small>{new Date(req.created_at).toLocaleString()} · UGX {Number(req.selling_price).toLocaleString()}</small>{req.generated_receipt_number && <small>Receipt: {req.generated_receipt_number}</small>}{req.rejection_reason && <small>Reason: {req.rejection_reason}</small>}</div><Status status={req.status === 'approved' ? 'accepted' : req.status === 'rejected' ? 'declined' : 'pending'}/></div>)}</div></section>}
  {(profile.role === 'admin' || profile.role === 'manager' || (profile.role === 'team_leader' && appControls.allowTeamLeaderReceiptApproval)) && <section className="panel approval-panel"><PanelHeading title="Receipt approval inbox" detail="Review staff-submitted receipt forms. Approval generates the official receipt and marks the IMEI sold."/><div className="receipt-list">{workspace.receiptRequests.filter(req => req.status === 'pending' && req.requested_by !== profile.id && (profile.role !== 'team_leader' || req.requester?.role === 'sales_agent')).map(req => <div className="receipt-row" key={req.id}><div><strong>{req.customer_name} · {req.devices?.imei1 || 'IMEI'}</strong><small>{req.requester?.display_name || 'Staff'} · {req.devices?.device_models?.brands?.name || ''} {req.devices?.device_models?.model_name || ''} · UGX {Number(req.selling_price).toLocaleString()} · {new Date(req.created_at).toLocaleString()}</small><small>Phone: {req.customer_phone || '—'} · ID: {req.customer_id_reference || '—'}</small></div><div className="row-actions"><button className="mini danger" disabled={!online} onClick={async () => { const reason = window.prompt('Reason for rejecting this receipt (optional):') || ''; const { error } = await supabase.rpc('review_receipt_request', { p_request_id: req.id, p_decision: 'reject', p_rejection_reason: reason }); if (error) notify(error.message, 'error'); else { notify('Receipt request rejected.', 'success'); window.location.reload(); } }}>Reject</button><button className="mini success" disabled={!online} onClick={async () => { if (!window.confirm(`Approve receipt for ${req.customer_name} and mark IMEI ${req.devices?.imei1 || ''} as sold?`)) return; const { data, error } = await supabase.rpc('review_receipt_request', { p_request_id: req.id, p_decision: 'approve', p_rejection_reason: null }); if (error) notify(error.message, 'error'); else { notify(`Receipt approved: ${data?.receipt_number || data?.[0]?.receipt_number || 'generated'}`, 'success'); window.location.reload(); } }}>Approve & generate</button></div></div>)}{!workspace.receiptRequests.some(req => req.status === 'pending' && req.requested_by !== profile.id && (profile.role !== 'team_leader' || req.requester?.role === 'sales_agent')) && <div className="empty">No receipt requests awaiting your approval.</div>}</div></section>}
  <section className="panel"><PanelHeading title="Confirmed receipts" detail={`${workspace.receipts.length} server receipt records`}/><div className="receipt-list">{workspace.receipts.slice(0, 25).map(receipt => <div className="receipt-row" key={receipt.id}><div><strong>{receipt.receipt_number}</strong><small>{receipt.customer_name} · {new Date(receipt.generated_at).toLocaleString()}</small></div><div className="row-actions"><b>UGX {Number(receipt.total).toLocaleString()}</b><button className="mini" onClick={() => printReceipt(receipt, workspace.team.find(person => person.id === receipt.generated_by)?.display_name || (receipt.generated_by === profile.id ? profile.display_name : 'NAKS Technologies'), workspace.appControls.receiptFooter, workspace.appControls.showServedBy)}>Print</button></div></div>)}{!workspace.receipts.length && <div className="empty">No receipts generated yet.</div>}</div><div className="tip"><Clock size={16}/><span>{queue.filter(x => x.type === 'finalize_sale').length} pending sale/receipt operation(s) await server confirmation.</span></div>
    {queue.some(x => x.type === 'finalize_sale') && <><div className="divider-line"/><PanelHeading title="Offline receipt drafts" detail="These are provisional drafts, not confirmed receipts."/><div className="receipt-list">{queue.filter(x => x.type === 'finalize_sale').map(op => { const device = workspace.inventory.find(d => d.id === op.payload.device_id); return <div className="receipt-row" key={op.id}><div><strong>Draft {op.id.slice(0, 8)}</strong><small>{String(op.payload.customer_name || 'Customer')} · {device?.imei1 || 'IMEI awaiting validation'} · UGX {Number(op.payload.selling_price || 0).toLocaleString()}</small></div><div className="row-actions"><Status status={op.status === 'blocked' ? 'declined' : 'pending'}/><button className="mini" onClick={() => printPendingSaleDraft(op, device)}>Print draft</button></div></div>; })}</div></>}</section></div>;
}

function Transfers({ workspace, profile, submit, pendingDeviceIds, notify }: { workspace: Workspace; profile: Profile; submit: (t: PendingOperation['type'], p: Record<string, unknown>) => Promise<unknown>; pendingDeviceIds: Set<string>; notify: (m: string, k?: Notice['kind']) => void }) {
  const [deviceId, setDeviceId] = useState(''); const [imeiLookup, setImeiLookup] = useState(''); const [toAgentId, setToAgentId] = useState(''); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  const selectedDevice = workspace.inventory.find(d => d.id === deviceId);
  const targetAgentIds = new Set((workspace.assignments ?? []).filter(a => a.cluster_id === selectedDevice?.cluster_id && a.is_active).map(a => a.agent_id));
  const agents = workspace.team.filter(p => p.role === 'sales_agent' && p.account_status === 'active' && p.id !== profile.id && targetAgentIds.has(p.id));
  const transferable = workspace.inventory.filter(d => d.status === 'allocated' && d.assigned_to === profile.id && !pendingDeviceIds.has(d.id));
  function locateTransferImei(value: string) { setImeiLookup(value); if (/^\d{14,16}$/.test(value)) { const found = transferable.find(d => d.imei1 === value || d.imei2 === value); if (found) { setDeviceId(found.id); notify('Matched IMEI to your allocated device.', 'success'); } else notify('This IMEI is not among your transferable allocated devices.', 'error'); } }
  const pending = workspace.transfers.filter(t => t.status === 'pending' && (t.to_agent_id === profile.id || t.from_agent_id === profile.id || ['admin','manager'].includes(profile.role)));
  async function request(e: FormEvent) { e.preventDefault(); setBusy(true); try { await submit('request_transfer', { device_id: deviceId, to_agent_id: toAgentId, reason: reason || null }); notify('Transfer request queued. Recipient acceptance is required.', 'success'); setDeviceId(''); } catch (error) { notify(error instanceof Error ? error.message : 'Transfer request failed.', 'error'); } finally { setBusy(false); } }
  async function respond(id: string, accept: boolean) { try { await submit('respond_transfer', { transfer_id: id, accept }); notify(accept ? 'Transfer acceptance submitted.' : 'Transfer decline submitted.', 'success'); } catch (error) { notify(error instanceof Error ? error.message : 'Could not update transfer.', 'error'); } }
  return <div className="grid-two"><section className="panel form-panel"><PanelHeading title="Request stock transfer" detail="Recipient must accept before the device changes owner."/><form className="form-grid one-col" onSubmit={request}>
    <ImeiInput label="Scan or enter IMEI 1 to find your device" value={imeiLookup} onChange={locateTransferImei}/><FormField label="Your allocated device"><select value={deviceId} onChange={e => { setDeviceId(e.target.value); setImeiLookup(transferable.find(d => d.id === e.target.value)?.imei1 || ''); }} required><SelectOptions options={[]} placeholder="Choose device"/>{transferable.map(d => <option key={d.id} value={d.id}>{d.imei1}</option>)}</select></FormField>
    <FormField label="Receiving agent"><select value={toAgentId} onChange={e => setToAgentId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose agent"/>{agents.map(a => <option key={a.id} value={a.id}>{a.display_name}</option>)}</select></FormField>
    <FormField label="Reason"><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Optional transfer reason"/></FormField>
    <button className="primary" disabled={busy}>{busy ? 'Submitting…' : 'Request transfer'}</button>
  </form></section><section className="panel"><PanelHeading title="Pending transfers" detail="Pending transfers visible to your role"/><div className="receipt-list">{pending.map(t => <div className="receipt-row" key={t.id}><div><strong>{t.imei_snapshot || String(t.device_id).slice(0,8)}</strong><small>{t.reason || 'No reason'} · {new Date(t.created_at).toLocaleString()}</small></div><div className="row-actions">{t.to_agent_id === profile.id && <><button className="mini success" onClick={() => void respond(t.id, true)}>Accept</button><button className="mini danger" onClick={() => void respond(t.id, false)}>Decline</button></>}<Status status={t.status}/></div></div>)}{!pending.length && <div className="empty">No pending transfers.</div>}</div></section></div>;
}


function SoldImeiRegister({ workspace }: { workspace: Workspace }) {
  const [query, setQuery] = useState('');
  const soldRows = workspace.sales.map(sale => {
    const receipt = workspace.receipts.find(item => item.id === sale.receipt_id);
    const item = receipt?.receipt_items?.find((entry: AnyRow) => entry.imei1_snapshot === sale.device_imei_snapshot);
    return { ...sale, receipt_number: receipt?.receipt_number || (sale.receipt_id ? String(sale.receipt_id).slice(0, 8) : '—'), customer_name: receipt?.customer_name || '—', model_name: item ? [item.brand_snapshot, item.model_snapshot, item.variant_snapshot].filter(Boolean).join(' ') : sale.device_model_snapshot || '—' };
  }).filter(row => `${row.device_imei_snapshot || ''} ${row.receipt_number} ${row.customer_name} ${row.model_name}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="panel"><PanelHeading title="Sold IMEI register" detail="Only server-confirmed receipts appear here. An IMEI receives the SOLD tag when its receipt and sale transaction are committed." action={<div className="search-box"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search IMEI, receipt or customer"/></div>}/><div className="table-scroll"><table><thead><tr><th>IMEI 1</th><th>Device</th><th>Receipt No.</th><th>Customer</th><th>Sold date</th><th>Sold price (UGX)</th><th>Tag</th></tr></thead><tbody>{soldRows.map(row => <tr key={row.id}><td className="imei">{row.device_imei_snapshot || '—'}</td><td>{row.model_name}</td><td>{row.receipt_number}</td><td>{row.customer_name}</td><td>{row.sold_at ? new Date(row.sold_at).toLocaleString() : '—'}</td><td>{Number(row.sold_price || 0).toLocaleString()}</td><td><Status status="sold"/></td></tr>)}{!soldRows.length && <tr><td colSpan={7} className="empty">No matching server-confirmed sold IMEIs. Pending sale drafts are intentionally not tagged as sold.</td></tr>}</tbody></table></div><div className="tip"><ShieldCheck size={16}/><span>Offline receipts remain drafts and are excluded until the server confirms the sale and marks the device sold.</span></div></section>;
}

function Team({ profile, workspace, notify, onRefresh }: { profile: Profile; workspace: Workspace; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [phone, setPhone] = useState(''); const [password, setPassword] = useState('');
  const [branchId, setBranchId] = useState(''); const [clusterId, setClusterId] = useState(''); const [busy, setBusy] = useState(false);
  type CreatableRole = 'manager' | 'team_leader' | 'sales_agent';
  const availableRoles: CreatableRole[] = profile.role === 'admin' ? ['manager','team_leader','sales_agent'] : profile.role === 'manager' ? ['team_leader'] : profile.role === 'team_leader' ? ['sales_agent'] : [];
  const [selectedRole, setSelectedRole] = useState<CreatableRole>(profile.role === 'admin' ? 'manager' : profile.role === 'manager' ? 'team_leader' : 'sales_agent');
  const roleToCreate: CreatableRole | null = availableRoles.includes(selectedRole) ? selectedRole : null;
  const clusters = workspace.clusters.filter(c => profile.role === 'admin' || (profile.role === 'manager' && workspace.branches.some(b => b.id === c.branch_id && b.manager_id === profile.id)) || (profile.role === 'team_leader' && c.team_leader_id === profile.id));
  const activeLeaderIds = new Set(workspace.team.filter(member => member.role === 'team_leader' && member.account_status === 'active').map(member => member.id));
  const selectableClusters = clusters.filter(c => roleToCreate === 'sales_agent' ? (profile.role === 'team_leader' ? c.team_leader_id === profile.id : Boolean(c.team_leader_id && activeLeaderIds.has(c.team_leader_id))) : (!c.team_leader_id || !activeLeaderIds.has(c.team_leader_id)));
  async function createStaff(e: FormEvent) { e.preventDefault(); if (!roleToCreate) return; setBusy(true); try { const { data, error } = await supabase.functions.invoke('create-staff-account', { body: { role: roleToCreate, display_name: name, email, phone, password, branch_id: roleToCreate === 'manager' ? branchId : null, cluster_id: ['team_leader','sales_agent'].includes(roleToCreate) ? clusterId : null } }); if (error) throw new Error(error.message); if (data?.error) throw new Error(data.error); notify(`${roleToCreate.replace('_',' ')} account created successfully.`, 'success'); setName(''); setEmail(''); setPhone(''); setPassword(''); setBranchId(''); setClusterId(''); onRefresh(); } catch (error) { notify(error instanceof Error ? error.message : 'Account creation failed.', 'error'); } finally { setBusy(false); } }
  const [newBranch, setNewBranch] = useState(''); const [newBranchLocation, setNewBranchLocation] = useState(''); const [newCluster, setNewCluster] = useState(''); const [newClusterBranch, setNewClusterBranch] = useState('');
  async function addBranch(e: FormEvent) { e.preventDefault(); const { error } = await supabase.from('branches').insert({ name: newBranch.trim(), location: newBranchLocation || null }); if (error) notify(error.message, 'error'); else { notify('Branch created.', 'success'); setNewBranch(''); setNewBranchLocation(''); onRefresh(); } }
  async function addCluster(e: FormEvent) { e.preventDefault(); const { error } = await supabase.from('clusters').insert({ name: newCluster.trim(), branch_id: newClusterBranch }); if (error) notify(error.message, 'error'); else { notify('Cluster created.', 'success'); setNewCluster(''); setNewClusterBranch(''); onRefresh(); } }
  const scopedTeam = workspace.team.filter(p => p.role !== 'admin');
  return <div className="grid-two"><section className="panel form-panel"><PanelHeading title={roleToCreate ? `Create ${roleToCreate.replace('_',' ')} account` : 'Team directory'} detail={roleToCreate ? (profile.role === 'admin' ? 'Administrators can create Managers, Team Leaders and Sales Agents.' : 'Created accounts receive an email/password login within your assigned management scope.') : 'Your current role cannot create accounts.'}/>
    {roleToCreate ? <form className="form-grid one-col" onSubmit={createStaff}>
      {profile.role === 'admin' && <FormField label="Account role"><select value={selectedRole} onChange={e => { setSelectedRole(e.target.value as CreatableRole); setBranchId(''); setClusterId(''); }}><option value="manager">Manager</option><option value="team_leader">Team Leader</option><option value="sales_agent">Sales Agent</option></select></FormField>}
      <FormField label="Full name"><input value={name} onChange={e => setName(e.target.value)} required minLength={2}/></FormField>
      <FormField label="Login email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} required/></FormField>
      <FormField label="Phone"><input value={phone} onChange={e => setPhone(e.target.value)}/></FormField>
      <FormField label="Initial password"><input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={12} required placeholder="12+ characters, uppercase, lowercase and number"/></FormField>
      {roleToCreate === 'manager' && <FormField label="Assigned branch"><select value={branchId} onChange={e => setBranchId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose branch"/>{workspace.branches.filter(b => !b.manager_id || !workspace.team.some(member => member.id === b.manager_id && member.account_status === 'active')).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></FormField>}
      {['team_leader','sales_agent'].includes(roleToCreate) && <FormField label="Assigned cluster"><select value={clusterId} onChange={e => setClusterId(e.target.value)} required><SelectOptions options={[]} placeholder="Choose cluster"/>{selectableClusters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></FormField>}
      <button className="primary" disabled={busy}>{busy ? 'Creating account…' : `Create ${roleToCreate.replace('_',' ')}`}</button>
      <div className="tip"><LockKeyhole size={16}/><span>Account creation runs on a protected server function. Role, branch and cluster permissions are checked again in Postgres.</span></div>
    </form> : <p className="muted">Your current role cannot create additional staff accounts.</p>}
  </section>
  <section className="panel"><PanelHeading title="Staff directory" detail={`${scopedTeam.length} visible staff profile(s)`}/><div className="receipt-list">{scopedTeam.map(member => <div className="receipt-row" key={member.id}><div><strong>{member.display_name}</strong><small>{member.contact_email} · {member.role.replace('_',' ')}</small></div><div className="row-actions"><Status status={member.account_status}/>{((profile.role === 'admin' && member.role !== 'admin') || (profile.role === 'manager' && ['team_leader','sales_agent'].includes(member.role))) && <button className="mini" onClick={async () => { const action = member.account_status === 'active' ? 'disable' : 'enable'; const { data, error } = await supabase.functions.invoke('staff-account-action', { body: { action, user_id: member.id } }); if (error || data?.error) notify(error?.message || data?.error || 'Account update failed.', 'error'); else { notify(data?.message || 'Account updated.', 'success'); onRefresh(); } }}>{member.account_status === 'active' ? 'Disable' : 'Enable'}</button>}{((profile.role === 'admin' && member.role !== 'admin') || (profile.role === 'manager' && ['team_leader','sales_agent'].includes(member.role))) && <button className="mini" onClick={async () => { const nextPassword = window.prompt('Enter a new password (12+ chars, uppercase, lowercase and number):'); if (!nextPassword) return; const { data, error } = await supabase.functions.invoke('staff-account-action', { body: { action: 'reset_password', user_id: member.id, password: nextPassword } }); if (error || data?.error) notify(error?.message || data?.error || 'Password reset failed.', 'error'); else notify(data?.message || 'Password updated.', 'success'); }}>Reset password</button>}{((profile.role === 'admin' && member.role !== 'admin') || (profile.role === 'manager' && ['team_leader','sales_agent'].includes(member.role))) && <button className="mini danger" onClick={async () => { if (!window.confirm(`Permanently delete ${member.display_name}'s login account? This cannot be undone.`)) return; const { data, error } = await supabase.functions.invoke('delete-staff-account', { body: { user_id: member.id } }); if (error || data?.error) notify(error?.message || data?.error || 'Account deletion failed.', 'error'); else { notify('Staff account deleted.', 'success'); onRefresh(); } }}>Delete account</button>}</div></div>)}{!scopedTeam.length && <div className="empty">No staff profiles visible in your scope.</div>}</div></section>
  {profile.role === 'admin' && <section className="panel form-panel"><PanelHeading title="Add branch" detail="Create branch locations before assigning managers."/><form className="form-grid one-col" onSubmit={addBranch}><FormField label="Branch name"><input value={newBranch} onChange={e => setNewBranch(e.target.value)} required/></FormField><FormField label="Location"><input value={newBranchLocation} onChange={e => setNewBranchLocation(e.target.value)}/></FormField><button className="secondary"><Plus size={16}/> Create branch</button></form></section>}
  {['admin','manager'].includes(profile.role) && <section className="panel form-panel"><PanelHeading title="Add cluster" detail="Create a team cluster within an accessible branch."/><form className="form-grid one-col" onSubmit={addCluster}><FormField label="Cluster name"><input value={newCluster} onChange={e => setNewCluster(e.target.value)} required/></FormField><FormField label="Branch"><select value={newClusterBranch} onChange={e => setNewClusterBranch(e.target.value)} required><SelectOptions options={[]} placeholder="Choose branch"/>{workspace.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></FormField><button className="secondary"><Plus size={16}/> Create cluster</button></form></section>}
  </div>;
}

function ApplicationLinks({ workspace, profile, notify, onRefresh }: { workspace: Workspace; profile: Profile; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [label, setLabel] = useState(''); const [url, setUrl] = useState(''); const [color, setColor] = useState('#2459cf');
  async function add(e: FormEvent) { e.preventDefault(); try { const parsed = new URL(url); if (!['https:','http:'].includes(parsed.protocol)) throw new Error('Only HTTP or HTTPS links are allowed.'); const { error } = await supabase.from('app_links').insert({ label: label.trim(), url: parsed.toString(), button_color: color, display_order: workspace.links.length + 1, is_active: true }); if (error) throw error; notify('Application link added.', 'success'); setLabel(''); setUrl(''); onRefresh(); } catch (error) { notify(error instanceof Error ? error.message : 'Could not add link.', 'error'); } }
  async function remove(id: string) { const { error } = await supabase.from('app_links').update({ is_active: false }).eq('id', id); if (error) notify(error.message, 'error'); else { notify('Link deactivated.', 'success'); onRefresh(); } }
  return <div className="grid-two"><section className="panel"><PanelHeading title="Available application links" detail="These links appear on the dashboard."/><div className="launch-grid">{workspace.links.map(link => <div className="link-manage" key={link.id}><a className="launch" href={link.url} target="_blank" rel="noreferrer" style={{ background: link.button_color || '#2459cf' }}>{link.label}<span><ArrowUpRight size={14}/></span></a>{profile.role === 'admin' && <button className="icon-btn danger-icon" onClick={() => void remove(link.id)} title="Deactivate link"><Trash2 size={15}/></button>}</div>)}{!workspace.links.length && <div className="empty">No active links.</div>}</div></section>
    {profile.role === 'admin' && <section className="panel form-panel"><PanelHeading title="Add external application" detail="Example: MOGO or WATU portal."/><form className="form-grid one-col" onSubmit={add}><FormField label="Button label"><input value={label} onChange={e => { const v=e.target.value; setLabel(v); if(v.trim().toUpperCase()==='MOGO') setColor('#c9f247'); else if(v.trim().toUpperCase()==='WATU') setColor('#2463eb'); }} required placeholder="MOGO / WATU"/></FormField><FormField label="Destination URL"><input type="url" value={url} onChange={e => setUrl(e.target.value)} required placeholder="https://…"/></FormField><FormField label="Button color"><input type="color" value={color} onChange={e => setColor(e.target.value)}/></FormField><button className="primary"><Plus size={16}/> Add application link</button></form></section>}
  </div>;
}

function StockAging({ workspace, online }: { workspace: Workspace; online: boolean }) {
  const [query, setQuery] = useState('');
  const [sourceRows, setSourceRows] = useState<AnyRow[]>(workspace.agingRows);
  const [offset, setOffset] = useState(workspace.agingRows.length);
  const [hasMore, setHasMore] = useState(workspace.agingRows.length >= 500);
  const [busy, setBusy] = useState(false);
  const rules = workspace.agingThresholds;
  useEffect(() => { setSourceRows(workspace.agingRows); setOffset(workspace.agingRows.length); setHasMore(workspace.agingRows.length >= 500); }, [workspace.agingRows]);
  const excluded = ['lost', 'stolen', 'damaged'];
  const rows = sourceRows
    .filter((row: AnyRow) => !excluded.includes(row.status))
    .filter((row: AnyRow) => `${row.imei1} ${row.brand_name} ${row.model_name} ${row.branch_name} ${row.agent_name || ''}`.toLowerCase().includes(query.toLowerCase()));
  const bands: { key: 'fresh_stock' | 'warning_stock' | 'aged_stock' | 'critical_stock'; label: string; note: string; color: string; icon: React.ReactNode }[] = [
    { key: 'fresh_stock', label: 'Fresh', note: `0–${rules.freshDays} days`, color: 'green', icon: <Clock/> },
    { key: 'warning_stock', label: 'Watch list', note: `${rules.freshDays + 1}–${rules.warningDays} days`, color: 'amber', icon: <AlertTriangle/> },
    { key: 'aged_stock', label: 'Aged', note: `${rules.warningDays + 1}–${rules.agedDays} days`, color: 'red', icon: <Clock/> },
    { key: 'critical_stock', label: 'Critical', note: `${rules.agedDays + 1}+ days`, color: 'purple', icon: <AlertTriangle/> },
  ];
  async function loadMore() {
    if (!online) { window.alert('Connect to the internet to load more ageing records.'); return; }
    if (busy || !hasMore) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.from('v_stock_aging').select('device_id,imei1,received_date,age_days,aging_bucket,status,branch_id,branch_name,cluster_id,cluster_name,assigned_to,agent_name,brand_name,model_name,variant,color,supplier').order('age_days', { ascending: false }).range(offset, offset + 499);
      if (error) throw error;
      const page = data ?? [];
      setSourceRows(current => [...current, ...page.filter((item: AnyRow) => !current.some(existing => existing.device_id === item.device_id))]);
      setOffset(offset + page.length); setHasMore(page.length === 500);
    } catch (error) { window.alert(error instanceof Error ? error.message : 'Could not load more stock-ageing records.'); }
    finally { setBusy(false); }
  }
  return <>
    <div className="metrics">{bands.map(band => <Metric key={band.key} label={band.label} value={workspace.stats[band.key]} note={band.note} icon={band.icon}/>)}</div>
    <section className="panel">
      <PanelHeading title="Stock ageing register" detail="Age is calculated by the database from the original received date; allocation and transfer never reset it." action={<div className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search IMEI, model or holder"/></div>}/>
      <div className="table-scroll"><table><thead><tr><th>Device</th><th>IMEI</th><th>Branch / holder</th><th>Received</th><th>Age (days)</th><th>Age band</th></tr></thead><tbody>
        {rows.map((row: AnyRow) => <tr key={row.device_id}><td>{row.brand_name} {row.model_name}<small>{row.variant || ''} {row.color || ''}</small></td><td className="imei">{row.imei1}</td><td>{row.branch_name}<small>{row.agent_name || row.cluster_name || 'Branch stock'}</small></td><td>{row.received_date}</td><td><strong>{row.age_days}</strong></td><td><span className={`status ${row.aging_bucket === 'fresh' ? 'green' : row.aging_bucket === 'warning' ? 'amber' : row.aging_bucket === 'aged' ? 'red' : 'purple'}`}><i/>{row.aging_bucket}</span></td></tr>)}
        {!rows.length && <tr><td colSpan={6} className="empty">No active devices match this ageing filter.</td></tr>}
      </tbody></table></div>
      <div className="load-more-row"><span className="small-note">Showing {sourceRows.length.toLocaleString()} of the accessible ageing records; summary counts are exact.</span><button className="secondary" disabled={!online || busy || !hasMore} onClick={() => void loadMore()}>{busy ? 'Loading…' : hasMore ? 'Load 500 more ageing records' : 'All ageing records loaded'}</button></div>
      <div className="tip"><Clock size={16}/><span>Admin thresholds: fresh {rules.freshDays}, warning {rules.warningDays}, aged {rules.agedDays} days.</span></div>
    </section>
  </>;
}

function StockAudit({ workspace, profile, online, notify, onRefresh }: { workspace: Workspace; profile: Profile; online: boolean; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [branchId, setBranchId] = useState('');
  const [clusterId, setClusterId] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedCountId, setSelectedCountId] = useState('');
  const [starting, setStarting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const allowedClusters = workspace.clusters.filter(cluster => {
    if (profile.role === 'admin') return true;
    if (profile.role === 'team_leader') return cluster.team_leader_id === profile.id;
    return workspace.branches.some(branch => branch.id === cluster.branch_id && branch.manager_id === profile.id);
  });
  const selectedCluster = allowedClusters.find(cluster => cluster.id === clusterId);
  const effectiveBranchId = profile.role === 'team_leader' ? selectedCluster?.branch_id ?? '' : branchId;
  const visibleCounts = workspace.stockCounts.filter(count => profile.role === 'team_leader'
    ? allowedClusters.some(cluster => cluster.id === count.cluster_id)
    : workspace.branches.some(branch => branch.id === count.branch_id));
  const selectedCount = visibleCounts.find(count => count.id === selectedCountId) ?? visibleCounts.find(count => count.status === 'open') ?? null;
  const countItems = selectedCount ? workspace.stockCountItems.filter(item => item.count_id === selectedCount.id) : [];
  const pendingItems = countItems.filter(item => !item.counted_status);
  const differences = countItems.filter(item => !item.counted_status || item.counted_status !== item.expected_status).length;

  async function startCount(event: FormEvent) {
    event.preventDefault();
    if (!online) { notify('Stock counts require an online connection to validate the branch inventory.', 'error'); return; }
    if (!effectiveBranchId || (profile.role === 'team_leader' && !clusterId)) { notify('Choose an authorized branch or cluster.', 'error'); return; }
    setStarting(true);
    try {
      const { data, error } = await supabase.rpc('start_stock_count', { p_branch_id: effectiveBranchId, p_cluster_id: clusterId || null, p_notes: notes || null });
      if (error) throw error;
      setSelectedCountId(String(data)); setNotes('');
      notify('Stock count opened and its expected device list was generated.', 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not start stock count.', 'error'); }
    finally { setStarting(false); }
  }

  async function recordItem(item: AnyRow) {
    if (!online || !selectedCount || !item.device_id) { notify('This count item cannot be recorded while offline or after the device was archived.', 'error'); return; }
    const countedStatus = statusDrafts[item.id] || item.expected_status;
    try {
      const { error } = await supabase.rpc('record_stock_count_item', {
        p_count_id: selectedCount.id, p_device_id: item.device_id,
        p_counted_status: countedStatus, p_note: noteDrafts[item.id] || null,
      });
      if (error) throw error;
      notify('Physical count recorded.', 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not record count item.', 'error'); }
  }

  async function closeCount() {
    if (!selectedCount || !online) return;
    const message = pendingItems.length
      ? `${pendingItems.length} device(s) have not been counted. Closing will record them as discrepancies. Continue?`
      : differences ? `${differences} discrepancy record(s) will be included in the audit. Close this count?` : 'All counted devices match. Close this stock count?';
    if (!window.confirm(message)) return;
    setClosing(true);
    try {
      const { error } = await supabase.rpc('close_stock_count', { p_count_id: selectedCount.id });
      if (error) throw error;
      notify('Stock count closed and discrepancy summary recorded in the audit trail.', 'success');
      onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not close stock count.', 'error'); }
    finally { setClosing(false); }
  }

  return <div className="grid-two">
    <section className="panel form-panel">
      <PanelHeading title="Start physical stock count" detail="The server snapshots every device in the selected branch or cluster when the count starts."/>
      <form className="form-grid one-col" onSubmit={startCount}>
        {profile.role !== 'team_leader' && <FormField label="Branch"><select value={branchId} onChange={event => { setBranchId(event.target.value); setClusterId(''); }} required><SelectOptions options={[]} placeholder="Choose branch"/>{workspace.branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></FormField>}
        <FormField label={profile.role === 'team_leader' ? 'Your assigned cluster' : 'Optional cluster filter'}><select value={clusterId} onChange={event => setClusterId(event.target.value)} required={profile.role === 'team_leader'}><SelectOptions options={[]} placeholder={profile.role === 'team_leader' ? 'Choose your cluster' : 'Whole branch'}/>{allowedClusters.filter(cluster => profile.role === 'team_leader' || !branchId || cluster.branch_id === branchId).map(cluster => <option key={cluster.id} value={cluster.id}>{cluster.name}</option>)}</select></FormField>
        <FormField label="Count notes"><textarea value={notes} onChange={event => setNotes(event.target.value)} rows={3} placeholder="Optional stocktake notes"/></FormField>
        <button className="primary" disabled={!online || starting || (profile.role !== 'team_leader' && !branchId) || (profile.role === 'team_leader' && !clusterId)}>{starting ? 'Opening count…' : online ? 'Start stock count' : 'Connect to start a count'}</button>
      </form>
      <div className="tip"><ClipboardList size={16}/><span>Stock counts are online-only and server-authorized. Team Leaders can count only their own cluster; Managers and Admins can count authorized branches.</span></div>
    </section>
    <section className="panel">
      <PanelHeading title="Existing stock counts" detail={`${visibleCounts.length} count session(s) visible to your account`}/>
      <div className="receipt-list">{visibleCounts.map(count => <button className={`receipt-row count-select ${selectedCount?.id === count.id ? 'selected' : ''}`} key={count.id} onClick={() => setSelectedCountId(count.id)}><div><strong>{count.branches?.name || 'Branch'}{count.clusters?.name ? ` · ${count.clusters.name}` : ''}</strong><small>{new Date(count.started_at).toLocaleString()} · {count.notes || 'No notes'}</small></div><Status status={count.status}/></button>)}{!visibleCounts.length && <div className="empty">No stock counts have been started in your scope.</div>}</div>
    </section>
    {selectedCount && <section className="panel count-detail">
      <PanelHeading title="Count verification" detail={`${countItems.length} devices · ${pendingItems.length} not yet counted · ${differences} discrepancies`} action={selectedCount.status === 'open' ? <button className="primary" disabled={!online || closing} onClick={closeCount}>{closing ? 'Closing…' : 'Close stock count'}</button> : <Status status="accepted"/>}/>
      <div className="table-scroll"><table><thead><tr><th>Device / IMEI</th><th>Expected</th><th>Physical result</th><th>Note</th><th>Action</th></tr></thead><tbody>
        {countItems.map(item => {
          const device = workspace.inventory.find(row => row.id === item.device_id);
          return <tr key={item.id}><td>{item.imei_snapshot || device?.imei1 || 'Archived device'}<small>{device?.device_models?.brands?.name || ''} {device?.device_models?.model_name || ''}</small></td><td><Status status={item.expected_status}/></td><td>{selectedCount.status === 'open' ? <select className="inline-action" value={statusDrafts[item.id] ?? item.counted_status ?? item.expected_status} onChange={event => setStatusDrafts(current => ({ ...current, [item.id]: event.target.value }))}><option value="available">Available</option><option value="allocated">Allocated</option><option value="transfer_pending">Transfer pending</option><option value="sold">Sold</option><option value="returned">Returned</option><option value="damaged">Damaged</option><option value="lost">Lost</option><option value="stolen">Stolen</option><option value="not_found">Not found</option><option value="wrong_cluster">Wrong cluster</option></select> : <Status status={item.counted_status || 'pending'}/>}</td><td>{selectedCount.status === 'open' ? <input className="inline-note" value={noteDrafts[item.id] ?? item.note ?? ''} onChange={event => setNoteDrafts(current => ({ ...current, [item.id]: event.target.value }))} placeholder="Optional note"/> : item.note || '—'}</td><td>{selectedCount.status === 'open' ? <button className="mini" disabled={!online || !item.device_id} onClick={() => void recordItem(item)}>Record</button> : <small>{item.counted_at ? new Date(item.counted_at).toLocaleString() : 'Not counted'}</small>}</td></tr>;
        })}
        {!countItems.length && <tr><td colSpan={5} className="empty">No devices were included in this count.</td></tr>}
      </tbody></table></div>
    </section>}
  </div>;
}

function TargetsCommissions({ workspace, profile, notify, onRefresh }: { workspace: Workspace; profile: Profile; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [targetProfile, setTargetProfile] = useState(profile.id);
  const [periodStart, setPeriodStart] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [periodEnd, setPeriodEnd] = useState(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10));
  const [targetUnits, setTargetUnits] = useState('');
  const [targetRevenue, setTargetRevenue] = useState('');
  const [targetBusy, setTargetBusy] = useState(false);
  const [scope, setScope] = useState<'role'|'person'>('role');
  const [ruleRole, setRuleRole] = useState<Profile['role']>('sales_agent');
  const [ruleProfile, setRuleProfile] = useState('');
  const [fixedPerUnit, setFixedPerUnit] = useState('0');
  const [percentage, setPercentage] = useState('0');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [effectiveTo, setEffectiveTo] = useState('');
  const [ruleBusy, setRuleBusy] = useState(false);
  const canManageTarget = profile.role !== 'sales_agent';
  const teamOptions = [...new Map([profile, ...workspace.team].map(person => [person.id, person])).values()];

  async function createTarget(event: FormEvent) {
    event.preventDefault();
    const units = Number(targetUnits || 0), revenue = Number(targetRevenue || 0);
    if (!targetProfile || !periodStart || !periodEnd || periodEnd < periodStart || !Number.isInteger(units) || units < 0 || !Number.isFinite(revenue) || revenue < 0) {
      notify('Enter a valid staff member, date range, unit target and revenue target.', 'error'); return;
    }
    setTargetBusy(true);
    try {
      const { error } = await supabase.from('sales_targets').insert({ profile_id: targetProfile, period_start: periodStart, period_end: periodEnd, target_units: units, target_revenue: revenue, created_by: profile.id });
      if (error) throw error;
      notify('Sales target created.', 'success'); setTargetUnits(''); setTargetRevenue(''); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not create sales target. Check your management scope.', 'error'); }
    finally { setTargetBusy(false); }
  }

  async function createRule(event: FormEvent) {
    event.preventDefault();
    const fixed = Number(fixedPerUnit), pct = Number(percentage);
    if (!Number.isFinite(fixed) || fixed < 0 || !Number.isFinite(pct) || pct < 0 || pct > 100 || !effectiveFrom || (effectiveTo && effectiveTo < effectiveFrom) || (scope === 'person' && !ruleProfile)) {
      notify('Check commission values, scope and effective dates.', 'error'); return;
    }
    setRuleBusy(true);
    try {
      const { error } = await supabase.from('commission_rules').insert({ profile_id: scope === 'person' ? ruleProfile : null, role: scope === 'role' ? ruleRole : null, fixed_per_unit: fixed, percentage: pct, effective_from: effectiveFrom, effective_to: effectiveTo || null, created_by: profile.id });
      if (error) throw error;
      notify('Commission rule saved. It applies to sales on or after the effective date.', 'success'); setFixedPerUnit('0'); setPercentage('0'); setEffectiveTo(''); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save commission rule. Admin permission may be required.', 'error'); }
    finally { setRuleBusy(false); }
  }

  async function markCommissionPaid(commission: AnyRow) {
    if (!window.confirm(`Mark commission of UGX ${Number(commission.commission_amount).toLocaleString()} as paid?`)) return;
    try {
      const { error } = await supabase.from('commissions').update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: profile.id }).eq('id', commission.id).in('status', ['pending','approved']);
      if (error) throw error;
      notify('Commission marked as paid.', 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not update commission. Check branch permissions.', 'error'); }
  }

  const progressFor = (target: AnyRow) => workspace.targetProgress.find(row => row.target_id === target.id) ?? { actual_units: 0, actual_revenue: 0, units_progress_percent: 0, revenue_progress_percent: 0 };
  const personName = (id: string) => teamOptions.find(person => person.id === id)?.display_name || 'Staff member';

  return <div className="grid-two">
    <section className="panel form-panel">
      <PanelHeading title="Sales targets" detail="Assign monthly or custom-period targets to staff within your management scope."/>
      {canManageTarget ? <form className="form-grid one-col" onSubmit={createTarget}>
        <FormField label="Staff member"><select value={targetProfile} onChange={event => setTargetProfile(event.target.value)} required><SelectOptions options={[]} placeholder="Choose staff member"/>{teamOptions.filter(person => person.role !== 'admin').map(person => <option key={person.id} value={person.id}>{person.display_name} · {person.role.replace('_',' ')}</option>)}</select></FormField>
        <FormField label="Period start"><input type="date" value={periodStart} onChange={event => setPeriodStart(event.target.value)} required/></FormField>
        <FormField label="Period end"><input type="date" value={periodEnd} onChange={event => setPeriodEnd(event.target.value)} required/></FormField>
        <FormField label="Target units"><input type="number" min="0" step="1" value={targetUnits} onChange={event => setTargetUnits(event.target.value)} required/></FormField>
        <FormField label="Target revenue (UGX)"><input type="number" min="0" step="1" value={targetRevenue} onChange={event => setTargetRevenue(event.target.value)} required/></FormField>
        <button className="primary" disabled={targetBusy}>{targetBusy ? 'Saving target…' : 'Create sales target'}</button>
      </form> : <p className="muted">You can view your own targets and performance. Your Team Leader or Manager assigns targets.</p>}
    </section>
    <section className="panel">
      <PanelHeading title="Target progress" detail={`${workspace.targets.length} target record(s) visible to your role`}/>
      <div className="receipt-list">{workspace.targets.map(target => {
        const actual = progressFor(target);
        const unitsPct = Math.max(0, Math.min(100, Number(actual.units_progress_percent || 0)));
        const revenuePct = Math.max(0, Math.min(100, Number(actual.revenue_progress_percent || 0)));
        return <div className="target-row" key={target.id}><div className="target-header"><strong>{personName(target.profile_id)}</strong><small>{target.period_start} — {target.period_end}</small></div><div className="target-numbers"><span>{Number(actual.actual_units || 0)} / {target.target_units} units</span><b>{Math.round(unitsPct)}%</b></div><div className="progress-track"><span style={{width:`${unitsPct}%`}}/></div><div className="target-numbers"><span>UGX {Number(actual.actual_revenue || 0).toLocaleString()} / {Number(target.target_revenue).toLocaleString()}</span><b>{Math.round(revenuePct)}%</b></div><div className="progress-track revenue"><span style={{width:`${revenuePct}%`}}/></div></div>;
      })}{!workspace.targets.length && <div className="empty">No sales targets have been assigned yet.</div>}</div>
    </section>
    <section className="panel">
      <PanelHeading title="Commissions" detail="Commission entries are generated by the database when a sale matches an effective commission rule."/>
      <div className="receipt-list">{workspace.commissions.map(commission => <div className="receipt-row" key={commission.id}><div><strong>{personName(commission.profile_id)}</strong><small>Sale UGX {Number(commission.sale_amount).toLocaleString()} · Commission UGX {Number(commission.commission_amount).toLocaleString()}</small><small>{new Date(commission.created_at).toLocaleString()}</small></div><div className="row-actions"><Status status={commission.status}/>{['admin','manager'].includes(profile.role) && ['pending','approved'].includes(commission.status) && <button className="mini success" onClick={() => void markCommissionPaid(commission)}>Mark paid</button>}</div></div>)}{!workspace.commissions.length && <div className="empty">No commission records yet. Admin must configure a commission rule before sales are eligible.</div>}</div>
    </section>
    {profile.role === 'admin' && <section className="panel form-panel">
      <PanelHeading title="Commission rules" detail="Rules are applied automatically to finalized sales. A person-specific rule takes precedence over a role rule."/>
      <form className="form-grid one-col" onSubmit={createRule}>
        <FormField label="Rule scope"><select value={scope} onChange={event => setScope(event.target.value as 'role'|'person')}><option value="role">By staff role</option><option value="person">Specific staff member</option></select></FormField>
        {scope === 'role' ? <FormField label="Staff role"><select value={ruleRole} onChange={event => setRuleRole(event.target.value as Profile['role'])}><option value="sales_agent">Sales Agent</option><option value="team_leader">Team Leader</option><option value="manager">Manager</option></select></FormField> : <FormField label="Staff member"><select value={ruleProfile} onChange={event => setRuleProfile(event.target.value)} required><SelectOptions options={[]} placeholder="Choose staff member"/>{teamOptions.filter(person => person.role !== 'admin').map(person => <option key={person.id} value={person.id}>{person.display_name} · {person.role.replace('_',' ')}</option>)}</select></FormField>}
        <FormField label="Fixed commission per phone (UGX)"><input type="number" min="0" step="1" value={fixedPerUnit} onChange={event => setFixedPerUnit(event.target.value)} required/></FormField>
        <FormField label="Commission percentage"><input type="number" min="0" max="100" step="0.01" value={percentage} onChange={event => setPercentage(event.target.value)} required/></FormField>
        <FormField label="Effective from"><input type="date" value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} required/></FormField>
        <FormField label="Effective to (optional)"><input type="date" value={effectiveTo} onChange={event => setEffectiveTo(event.target.value)}/></FormField>
        <button className="primary" disabled={ruleBusy}>{ruleBusy ? 'Saving rule…' : 'Save commission rule'}</button>
      </form>
      <div className="divider-line"/><div className="receipt-list">{workspace.commissionRules.map(rule => <div className="receipt-row" key={rule.id}><div><strong>{rule.profile_id ? personName(rule.profile_id) : `${String(rule.role || 'Role').replace('_',' ')} rule`}</strong><small>UGX {Number(rule.fixed_per_unit).toLocaleString()} per unit + {Number(rule.percentage)}% · From {rule.effective_from}{rule.effective_to ? ` to ${rule.effective_to}` : ''}</small></div><Status status={rule.effective_to && rule.effective_to < new Date().toISOString().slice(0,10) ? 'declined' : 'accepted'}/></div>)}{!workspace.commissionRules.length && <div className="empty">No commission rules configured.</div>}</div>
    </section>}
  </div>;
}

function NotificationsPage({ workspace, profile, notify, onRefresh }: { workspace: Workspace; profile: Profile; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const visibleNotifications = workspace.notifications.filter(item => !item.expires_at || new Date(item.expires_at).getTime() > Date.now());
  const unread = visibleNotifications.filter(item => !item.read_at);
  async function markRead(id: string) {
    try { const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('recipient_id', profile.id); if (error) throw error; onRefresh(); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not mark notification as read.', 'error'); }
  }
  async function markAllRead() {
    if (!unread.length) return;
    try { const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('recipient_id', profile.id).is('read_at', null); if (error) throw error; notify('All notifications marked as read.', 'success'); onRefresh(); }
    catch (error) { notify(error instanceof Error ? error.message : 'Could not update notifications.', 'error'); }
  }
  return <section className="panel"><PanelHeading title="Notifications" detail={`${unread.length} unread notification(s)`} action={<button className="secondary" disabled={!unread.length} onClick={markAllRead}>Mark all read</button>}/>
    <div className="notification-center">{visibleNotifications.map(item => <article className={`notification-card ${item.read_at ? 'read' : 'unread'}`} key={item.id}><div className="notification-icon"><Bell size={18}/></div><div className="notification-content"><div className="notification-heading"><strong>{item.title}</strong><span className={`notification-type type-${String(item.event_type).replaceAll('_','-')}`}>{String(item.event_type).replaceAll('_',' ')}</span></div><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString()}{item.read_at ? ' · Seen, expires 24 hours after reading' : ' · New message'}</small></div><div className="notification-actions">{!item.read_at && <button className="mini" onClick={() => void markRead(item.id)}>Mark as read</button>}</div></article>)}{!visibleNotifications.length && <div className="empty">You have no notifications.</div>}</div>
  </section>;
}

function MessagingCentre({ workspace, profile, notify, onRefresh }: { workspace: Workspace; profile: Profile; notify: (m: string, k?: Notice['kind']) => void; onRefresh: () => void }) {
  const [title,setTitle]=useState(''); const [message,setMessage]=useState(''); const [roles,setRoles]=useState<string[]>(profile.role==='team_leader'?['sales_agent']:['sales_agent']);
  const [branchIds,setBranchIds]=useState<string[]>(profile.role==='manager'?workspace.branches.filter(b=>b.manager_id===profile.id).map(b=>b.id):[]);
  const [clusterIds,setClusterIds]=useState<string[]>(profile.role==='team_leader'?workspace.clusters.filter(c=>c.team_leader_id===profile.id).map(c=>c.id):[]); const [busy,setBusy]=useState(false);
  const canSend=['admin','manager','team_leader'].includes(profile.role);
  const branches=profile.role==='manager'?workspace.branches.filter(b=>b.manager_id===profile.id):workspace.branches;
  const clusters=profile.role==='team_leader'?workspace.clusters.filter(c=>c.team_leader_id===profile.id):workspace.clusters;
  const allowedRoles=profile.role==='team_leader'?['sales_agent']:profile.role==='manager'?['team_leader','sales_agent']:['admin','manager','team_leader','sales_agent'];
  function toggle(list:string[],value:string,setter:(v:string[])=>void){setter(list.includes(value)?list.filter(x=>x!==value):[...list,value]);}
  async function send(e:FormEvent){e.preventDefault();setBusy(true);try{const {data,error}=await supabase.rpc('send_workspace_message',{p_title:title,p_message:message,p_audience_roles:roles,p_branch_ids:profile.role==='manager'?branchIds:(profile.role==='admin'?branchIds:null),p_cluster_ids:profile.role==='team_leader'?clusterIds:null});if(error)throw error;notify(`Announcement delivered to ${data} account(s).`, 'success');setTitle('');setMessage('');onRefresh();}catch(err){notify(err instanceof Error?err.message:'Could not send announcement.','error');}finally{setBusy(false);}}
  return <div className="grid-two"><section className="panel form-panel"><PanelHeading title="Message centre" detail="Send an announcement to selected staff audiences. Messages appear in their notification bell."/>{canSend?<form className="form-grid one-col" onSubmit={send}><FormField label="Message title"><input value={title} onChange={e=>setTitle(e.target.value)} maxLength={100} required placeholder="e.g. Stock count reminder"/></FormField><FormField label="Message"><textarea value={message} onChange={e=>setMessage(e.target.value)} rows={4} maxLength={1500} required placeholder="Write your announcement…"/></FormField><div className="audience-box"><b>Audience roles</b>{allowedRoles.map(role=><label className="audience-option" key={role}><input type="checkbox" checked={roles.includes(role)} onChange={()=>toggle(roles,role,setRoles)}/>{role.replace('_',' ')}</label>)}</div>{profile.role!=='team_leader'&&<div className="audience-box"><b>Branches</b><p className="small-note">Choose one or more branches. Admin can leave this empty to send across all branches.</p>{branches.map(b=><label className="audience-option" key={b.id}><input type="checkbox" checked={branchIds.includes(b.id)} onChange={()=>toggle(branchIds,b.id,setBranchIds)}/>{b.name}</label>)}</div>}{profile.role==='team_leader'&&<div className="audience-box"><b>Your clusters</b>{clusters.map(c=><label className="audience-option" key={c.id}><input type="checkbox" checked={clusterIds.includes(c.id)} onChange={()=>toggle(clusterIds,c.id,setClusterIds)}/>{c.name}</label>)}</div>}<button className="primary" disabled={busy||!roles.length|| (profile.role==='manager'&&!branchIds.length)||(profile.role==='team_leader'&&!clusterIds.length)}>{busy?'Sending…':'Send announcement'}</button></form>:<div className="empty">Your role can receive announcements but cannot send them.</div>}</section><section className="panel"><PanelHeading title="Recent announcements" detail="Announcements sent to your account appear in Notifications."/><div className="receipt-list">{workspace.notifications.filter(n=>n.event_type==='announcement').slice(0,20).map(n=><div className="receipt-row" key={n.id}><div><strong>{n.title}</strong><small>{n.message}</small><small>{new Date(n.created_at).toLocaleString()} · {n.read_at?'Seen':'Unread'}</small></div></div>)}{!workspace.notifications.some(n=>n.event_type==='announcement')&&<div className="empty">No announcements yet.</div>}</div></section></div>;
}

function AuditTrail({ workspace, profile }: { workspace: Workspace; profile: Profile }) {
  const actorName = (id: string | null) => id === profile.id ? profile.display_name : workspace.team.find(person => person.id === id)?.display_name || 'System / unavailable';
  return <section className="panel"><PanelHeading title="Audit trail" detail="Recorded system actions visible within your Admin or Manager scope."/>
    <div className="table-scroll"><table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Record</th><th>Details</th></tr></thead><tbody>
      {workspace.auditLogs.map(log => <tr key={log.id}><td>{new Date(log.created_at).toLocaleString()}</td><td>{actorName(log.actor_id)}</td><td>{String(log.action).replaceAll('_',' ')}</td><td>{log.entity_type} · {log.entity_id || '—'}</td><td><code className="audit-json">{JSON.stringify(log.details || {})}</code></td></tr>)}
      {!workspace.auditLogs.length && <tr><td colSpan={5} className="empty">No audit activity is available in your management scope yet.</td></tr>}
    </tbody></table></div>
  </section>;
}

function Reports({ workspace }: { workspace: Workspace }) {
  const totalUnits = workspace.stats.sold_this_month; const revenue = workspace.stats.revenue_this_month;
  const byStatus = workspace.stats.stock_by_status;
  return <><div className="metrics"><Metric label="Confirmed transactions" value={totalUnits} note="Server-confirmed this month" icon={<ReceiptText/>}/><Metric label="Total revenue" value={`UGX ${revenue.toLocaleString()}`} note="Confirmed sales only" icon={<ChartNoAxesCombined/>}/><Metric label="Active inventory" value={workspace.stats.stock_on_hand} note="Current stock" icon={<Smartphone/>}/><Metric label="Active staff" value={workspace.team.filter(t => t.account_status === 'active').length} note="Visible scope" icon={<Users/>}/></div>
    <section className="panel"><PanelHeading title="Stock status summary" detail="Exact role-scoped counts returned by PostgreSQL"/><div className="status-summary">{Object.entries(byStatus).map(([status, count]) => <div key={status} className="summary-row"><span><Status status={status}/></span><b>{count}</b></div>)}</div></section>
    <section className="panel"><PanelHeading title="Sales history" detail="Server-confirmed sales"/><SalesTable sales={workspace.sales}/></section></>;
}

function SettingsPage({ workspace, profile, notify, onRefresh, preferences, onPreferencesChange, online }: {
  workspace: Workspace;
  profile: Profile;
  notify: (m: string, k?: Notice['kind']) => void;
  onRefresh: () => void;
  preferences: UserPreferences;
  onPreferencesChange: (patch: Partial<UserPreferences>) => void;
  online: boolean;
}) {
  const [days, setDays] = useState(String(workspace.retentionDays));
  const [busy, setBusy] = useState(false);
  const [freshDays, setFreshDays] = useState(String(workspace.agingThresholds.freshDays));
  const [warningDays, setWarningDays] = useState(String(workspace.agingThresholds.warningDays));
  const [agedDays, setAgedDays] = useState(String(workspace.agingThresholds.agedDays));
  const [agingBusy, setAgingBusy] = useState(false);
  const [controls, setControls] = useState<AppControls>(workspace.appControls);
  const [controlsBusy, setControlsBusy] = useState(false);

  useEffect(() => { setDays(String(workspace.retentionDays)); }, [workspace.retentionDays]);
  useEffect(() => {
    setFreshDays(String(workspace.agingThresholds.freshDays));
    setWarningDays(String(workspace.agingThresholds.warningDays));
    setAgedDays(String(workspace.agingThresholds.agedDays));
  }, [workspace.agingThresholds]);
  useEffect(() => { setControls(workspace.appControls); }, [workspace.appControls]);

  async function saveAging(e: FormEvent) {
    e.preventDefault();
    const fresh = Number(freshDays), warning = Number(warningDays), aged = Number(agedDays);
    if (![fresh, warning, aged].every(Number.isInteger) || fresh < 1 || warning <= fresh || aged <= warning || aged > 3650) {
      notify('Use whole-day thresholds in increasing order: fresh < warning < aged (maximum 3650).', 'error'); return;
    }
    setAgingBusy(true);
    try {
      const { error } = await supabase.from('app_settings').upsert({ key: 'stock_aging_thresholds', value: { fresh_days: fresh, warning_days: warning, aged_days: aged }, updated_by: profile.id, updated_at: new Date().toISOString() });
      if (error) throw error;
      notify('Stock ageing thresholds saved.', 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save ageing thresholds.', 'error'); }
    finally { setAgingBusy(false); }
  }

  async function saveRetention(e: FormEvent) {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 3650) { notify('Choose a whole number from 1 to 3650 days.', 'error'); return; }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('set_sold_device_retention_days', { p_days: n });
      if (error) throw error;
      notify(`Sold-device retention set to ${n} days.`, 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not update sold-device retention.', 'error'); }
    finally { setBusy(false); }
  }

  async function saveControls(e: FormEvent) {
    e.preventDefault();
    if (!online) { notify('Connect to the internet before changing organization-wide settings.', 'error'); return; }
    setControlsBusy(true);
    try {
      const { error } = await supabase.from('app_settings').upsert({ key: 'sales_receipt_controls', value: { ...controls, receiptFooter: controls.receiptFooter.trim() || 'Thank You' }, updated_by: profile.id, updated_at: new Date().toISOString() });
      if (error) throw error;
      notify('Organization-wide app controls saved.', 'success'); onRefresh();
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not save app controls.', 'error'); }
    finally { setControlsBusy(false); }
  }

  const changeControl = <K extends keyof AppControls>(key: K, value: AppControls[K]) => setControls(current => ({ ...current, [key]: value }));
  const roleLabel = profile.role.replaceAll('_', ' ');

  return <div className="settings-page">
    <section className="settings-intro panel">
      <div className="settings-intro-icon"><SlidersHorizontal size={24}/></div>
      <div><h3>NAKS application settings</h3><p>Control how the app looks and behaves on this device, and manage organization-wide operating rules where your role permits.</p><div className="settings-meta"><span><ShieldCheck size={13}/> Signed in as {roleLabel}</span><span className={online ? 'settings-online' : 'settings-offline'}>{online ? 'Connected · changes can sync' : 'Offline · organization settings are read-only'}</span></div><button type="button" className="text-action settings-reset" onClick={() => onPreferencesChange({ ...defaultPreferences })}>Restore my default preferences</button></div>
    </section>

    <div className="settings-section-heading"><div><h3>My app preferences</h3><p>Saved locally on this phone and applied immediately.</p></div></div>
    <div className="grid-two">
      <section className="panel form-panel settings-card">
        <PanelHeading title="Appearance and layout" detail="Choose a comfortable display for your phone."/>
        <div className="settings-choice-row"><div className="settings-choice-icon">{preferences.theme === 'dark' ? <Moon size={18}/> : <Sun size={18}/>}</div><div className="settings-choice-copy"><b>App theme</b><small>Dark or light appearance</small></div><select aria-label="App theme" value={preferences.theme} onChange={e => onPreferencesChange({ theme: e.target.value as UserPreferences['theme'] })}><option value="dark">Dark</option><option value="light">Light</option></select></div>
        <div className="settings-choice-row"><div className="settings-choice-icon"><Minimize2 size={18}/></div><div className="settings-choice-copy"><b>Compact layout</b><small>Reduce spacing and show more rows</small></div><label className="switch-control"><input type="checkbox" checked={preferences.compactMode} onChange={e => onPreferencesChange({ compactMode: e.target.checked })}/><span/></label></div>
        <div className="settings-choice-row"><div className="settings-choice-icon"><House size={18}/></div><div className="settings-choice-copy"><b>Start page</b><small>Page to open after signing in</small></div><select value={preferences.homePage} onChange={e => onPreferencesChange({ homePage: e.target.value })}><option>Overview</option><option>Inventory</option><option>Receipts &amp; sales</option><option>Notifications</option><option>Sync queue</option></select></div>
        <div className="settings-choice-row"><div className="settings-choice-icon"><Camera size={18}/></div><div className="settings-choice-copy"><b>IMEI scanner preference</b><small>Camera first opens the camera when an IMEI field loads; manual entry remains available</small></div><select value={preferences.scannerMode} onChange={e => onPreferencesChange({ scannerMode: e.target.value as UserPreferences['scannerMode'] })}><option value="manual">Manual first</option><option value="camera">Camera first</option></select></div>
      </section>
      <section className="panel form-panel settings-card">
        <PanelHeading title="Notifications and security" detail="Personal settings for this phone only."/>
        <div className="settings-choice-row"><div className="settings-choice-icon">{preferences.soundAlerts ? <Volume2 size={18}/> : <VolumeX size={18}/>}</div><div className="settings-choice-copy"><b>Notification sound</b><small>Play a short tone when new alerts arrive</small></div><label className="switch-control"><input type="checkbox" checked={preferences.soundAlerts} onChange={e => onPreferencesChange({ soundAlerts: e.target.checked })}/><span/></label></div>
        <div className="settings-choice-row"><div className="settings-choice-icon"><Bell size={18}/></div><div className="settings-choice-copy"><b>Unread badge count</b><small>Show the unread number on the top bell</small></div><label className="switch-control"><input type="checkbox" checked={preferences.showUnreadCount} onChange={e => onPreferencesChange({ showUnreadCount: e.target.checked })}/><span/></label></div>
        <div className="settings-choice-row"><div className="settings-choice-icon"><Timer size={18}/></div><div className="settings-choice-copy"><b>Automatic screen lock</b><small>Lock the workspace after inactivity</small></div><select value={preferences.idleLockMinutes} onChange={e => onPreferencesChange({ idleLockMinutes: Number(e.target.value) })}><option value={0}>Never</option><option value={5}>5 minutes</option><option value={15}>15 minutes</option><option value={30}>30 minutes</option></select></div>
        <p className="small-note"><LockKeyhole size={14}/> When the automatic lock activates, your encrypted offline vault and pending synchronization queue are kept on this phone.</p>
      </section>
    </div>

    {profile.role === 'admin' && <>
      <div className="settings-section-heading"><div><h3>Organization-wide controls</h3><p>These controls affect all users after their workspaces refresh. Admin access required.</p></div><span className="settings-admin-chip">ADMIN</span></div>
      <section className="panel form-panel settings-card">
        <PanelHeading title="Sales and receipt rules" detail="Set the minimum information and confirmations required when a staff member generates a receipt."/>
        <form className="settings-admin-form" onSubmit={saveControls}>
          <div className="settings-choice-row"><div className="settings-choice-icon"><UserRound size={18}/></div><div className="settings-choice-copy"><b>Require customer phone</b><small>Block receipt submission when no phone number is entered</small></div><label className="switch-control"><input type="checkbox" checked={controls.requireCustomerPhone} onChange={e => changeControl('requireCustomerPhone', e.target.checked)}/><span/></label></div>
          <div className="settings-choice-row"><div className="settings-choice-icon"><ShieldCheck size={18}/></div><div className="settings-choice-copy"><b>Require customer ID</b><small>Block receipt submission unless an ID/reference is supplied</small></div><label className="switch-control"><input type="checkbox" checked={controls.requireCustomerId} onChange={e => changeControl('requireCustomerId', e.target.checked)}/><span/></label></div>
          <div className="settings-choice-row"><div className="settings-choice-icon"><ReceiptText size={18}/></div><div className="settings-choice-copy"><b>Confirm every sale</b><small>Ask for confirmation before adding a sale to the sync queue</small></div><label className="switch-control"><input type="checkbox" checked={controls.confirmSales} onChange={e => changeControl('confirmSales', e.target.checked)}/><span/></label></div>
          <div className="settings-choice-row"><div className="settings-choice-icon"><Wifi size={18}/></div><div className="settings-choice-copy"><b>Allow offline transactions</b><small>Permit queued receiving, allocations, transfers and sales while disconnected</small></div><label className="switch-control"><input type="checkbox" checked={controls.allowOfflineTransactions} onChange={e => changeControl('allowOfflineTransactions', e.target.checked)}/><span/></label></div>
          <div className="settings-choice-row"><div className="settings-choice-icon"><Printer size={18}/></div><div className="settings-choice-copy"><b>Show “Served by” on receipts</b><small>Print the staff member's name below the receipt total</small></div><label className="switch-control"><input type="checkbox" checked={controls.showServedBy} onChange={e => changeControl('showServedBy', e.target.checked)}/><span/></label></div>
          <div className="settings-choice-row"><div className="settings-choice-icon"><ShieldCheck size={18}/></div><div className="settings-choice-copy"><b>Allow Team Leaders to approve Sales Agent receipts</b><small>When enabled, Team Leaders may approve requests submitted by Sales Agents in their own cluster. Managers retain approval authority.</small></div><label className="switch-control"><input type="checkbox" checked={controls.allowTeamLeaderReceiptApproval} onChange={e => changeControl('allowTeamLeaderReceiptApproval', e.target.checked)}/><span/></label></div>
          <FormField label="Receipt footer message"><input maxLength={80} value={controls.receiptFooter} onChange={e => changeControl('receiptFooter', e.target.value)} placeholder="Thank You"/></FormField>
          <div className="form-actions"><button className="primary" disabled={controlsBusy || !online}><Save size={16}/>{controlsBusy ? 'Saving…' : 'Save organization controls'}</button><span className="small-note">{!online ? 'Reconnect to save organization-wide controls.' : 'Changes are saved to Supabase.'}</span></div>
        </form>
      </section>
      <div className="grid-two">
        <section className="panel form-panel settings-card"><PanelHeading title="Stock ageing policy" detail="Age is calculated from the original received date; allocation and transfer do not reset it."/><form className="form-grid one-col" onSubmit={saveAging}><FormField label="Fresh stock through (days)"><input type="number" min="1" max="3648" value={freshDays} onChange={e => setFreshDays(e.target.value)} required/></FormField><FormField label="Warning stock through (days)"><input type="number" min="2" max="3649" value={warningDays} onChange={e => setWarningDays(e.target.value)} required/></FormField><FormField label="Aged stock through (days)"><input type="number" min="3" max="3650" value={agedDays} onChange={e => setAgedDays(e.target.value)} required/></FormField><button className="secondary" disabled={agingBusy || !online}><Save size={16}/>{agingBusy ? 'Saving…' : 'Save ageing thresholds'}</button><p className="small-note"><Clock size={14}/> Current thresholds: {workspace.agingThresholds.freshDays}, {workspace.agingThresholds.warningDays}, {workspace.agingThresholds.agedDays} days.</p></form></section>
        <section className="panel form-panel settings-card"><PanelHeading title="Sold-device retention" detail="Controls how long sold devices remain in active inventory before archival."/><form className="form-grid one-col" onSubmit={saveRetention}><FormField label="Keep sold-device records for (days)"><input type="number" min="1" max="3650" value={days} onChange={e => setDays(e.target.value)} required/></FormField><button className="secondary" disabled={busy || !online}><Save size={16}/>{busy ? 'Saving…' : 'Save retention period'}</button><p className="small-note"><ShieldCheck size={14}/> Receipt, movement and audit history are kept according to the archive policy.</p></form></section>
      </div>
    </>}

    <div className="settings-section-heading"><div><h3>System status and maintenance</h3><p>Check your connection, reload current workspace information and review offline rules.</p></div></div>
    <div className="grid-two">
      <section className="panel settings-card"><PanelHeading title="Connection and data" detail="Live device status"/><div className="settings-status-list"><div><span>Internet connection</span><b className={online ? 'settings-online' : 'settings-offline'}>{online ? 'Online' : 'Offline'}</b></div><div><span>Current device time</span><b>{new Date().toLocaleString()}</b></div><div><span>Offline transactions</span><b>{workspace.appControls.allowOfflineTransactions ? 'Allowed' : 'Disabled by Admin'}</b></div></div><button className="secondary" onClick={onRefresh}><RefreshCw size={15}/> Refresh workspace data</button></section>
      <section className="panel settings-card"><PanelHeading title="Offline protection" detail="Transactions are not considered complete until the server confirms them."/><ul className="check-list"><li>Cached workspace data is encrypted on this device after a complete successful online refresh.</li><li>Offline unlock is available for up to seven days after the last successful refresh.</li><li>Queued operations remain attached to the account that created them.</li><li>Duplicate IMEI sales are blocked and server conflicts require review.</li><li>Turning off offline transactions prevents staff from queuing new work while disconnected.</li></ul></section>
    </div>
  </div>;
}

function SyncQueue({ queue, profileId, syncing, online, onSync, onRetry }: { queue: PendingOperation[]; profileId: string; syncing: boolean; online: boolean; onSync: () => void; onRetry: (id: string) => void }) {
  return <section className="panel"><PanelHeading title="Offline synchronization queue" detail="Network retries keep the same ID; corrected rejected actions are resubmitted with a new ID." action={<button className="primary" disabled={!online || syncing || !queue.some(q => q.status === 'pending')} onClick={onSync}><RefreshCw size={16}/>{syncing ? 'Synchronizing…' : 'Sync now'}</button>}/>
    <div className="tip"><ShieldCheck size={16}/><span>Only server-confirmed operations are considered complete. A rejected IMEI sale is blocked for review and cannot silently overwrite server stock.</span></div>
    <div className="receipt-list">{queue.map(op => <div className="receipt-row" key={op.id}><div><strong>{op.type.replaceAll('_',' ')}</strong><small>{new Date(op.createdAt).toLocaleString()} · {op.attempts} attempt(s){op.lastError ? ` · ${op.lastError}` : ''}{op.actorId !== profileId ? ' · Sign in as the account that created this action to retry it.' : ''}</small></div><div className="row-actions"><Status status={op.status === 'blocked' ? 'declined' : 'pending'}/>{op.status === 'blocked' && <button className="mini" disabled={op.actorId !== profileId} onClick={() => onRetry(op.id)}>Retry</button>}</div></div>)}{!queue.length && <div className="empty">No pending offline actions. Your queue is clear.</div>}</div>
  </section>;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(error: Error) { console.error('NAKS application render error:', error); }
  render() {
    if (this.state.hasError) return <main className="login-scene"><section className="login-panel"><img className="login-logo" src={logoUrl} alt="NAKS Technologies"/><h1>NAKS SALES APP</h1><p className="login-subtitle">The workspace encountered an unexpected error.</p><button className="login-submit" onClick={() => window.location.reload()}>RELOAD APPLICATION</button></section></main>;
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('NAKS application root element is missing.');
createRoot(rootElement).render(<AppErrorBoundary><App/></AppErrorBoundary>);
