import { Gamepad2, Tent, Bell, Compass, House, Inbox, MessageCircle, Plus, Search, Settings, ShieldCheck, Users } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { rpc } from '@/lib/api';
import { qc, useBadges } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useTopic } from '@/lib/realtime';
import { useStore } from '@/lib/store';
import { Avatar, Mark } from '@/ui/Art';
import { Button, Dot, Tabs } from '@/ui/kit';
import { FollowBtn, Person, usePeople, useTags } from './People';

export const compose = () => useStore.setState({ composer: {} });
export const Wordmark = () => <Link to="/" className="flex items-center gap-2" aria-label="مجهول"><Mark size={28} /><span className="text-[22px] font-bold leading-none">مجهول</span></Link>;

function Live() {
  const me = useStore((s) => s.me)!;
  const bump = () => { void qc.invalidateQueries({ queryKey: ['badges'] }); };
  useTopic(`user:${me.id}`, {
    notification: () => { bump(); void qc.invalidateQueries({ queryKey: ['notifications'] }); },
    conversation: () => { bump(); void qc.invalidateQueries({ queryKey: ['convs'] }); },
  }, bump);
  useEffect(() => {
    const beat = () => { if (document.visibilityState === 'visible') rpc('heartbeat').catch(() => undefined); };
    beat(); const i = setInterval(beat, 60_000); document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', beat); };
  }, []);
  return null;
}
const useNavItems = () => {
  const { t } = useT(); const b = useBadges(); const me = useStore((s) => s.me);
  return { b, me, main: [['/', t('الرئيسية', 'Accueil'), House, 0], ['/explore', t('اكتشف', 'Explorer'), Compass, 0], ['/groups', t('المجموعات', 'Groupes'), Users, 0], ['/messages', t('الرسائل', 'Messages'), MessageCircle, (b?.messages ?? 0) + (b?.requests ?? 0)]] as const,
    more: [['/tents', t('الخيام', 'Salons'), Tent, 0], ['/games', t('الألعاب', 'Jeux'), Gamepad2, 0], ['/notifications', t('الإشعارات', 'Notifications'), Bell, b?.notifications ?? 0], ['/inbox', t('صندوق الصراحة', 'Boîte à questions'), Inbox, b?.asks ?? 0], ['/settings', t('الإعدادات', 'Paramètres'), Settings, 0], ...(me && me.role !== 'user' ? [['/admin', t('الإدارة', 'Administration'), ShieldCheck, b?.reports ?? 0] as const] : [])] as const };
};
export function Shell() {
  const { t } = useT(); const { main, more, me } = useNavItems(); const loc = useLocation(); const online = useStore((s) => s.online);
  const chat = /^\/messages\/.+/.test(loc.pathname); const wide = loc.pathname.startsWith('/messages') || loc.pathname.startsWith('/admin'); const tentRoom = /^\/tents\/.+/.test(loc.pathname); const bottom = !chat && !tentRoom && loc.pathname !== '/games' && !/^\/(post|settings|admin)\b/.test(loc.pathname);
  const [keyboard,setKeyboard]=useState(false);
  useEffect(()=>{const vv=window.visualViewport;if(!vv)return;let full=vv.height;const update=()=>{const target=document.activeElement;const editing=target instanceof HTMLElement&&(/^(INPUT|TEXTAREA)$/.test(target.tagName)||target.isContentEditable);if(!editing)full=vv.height;else full=Math.max(full,vv.height);setKeyboard(editing&&full-vv.height>130)};vv.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);window.addEventListener('orientationchange',update);return()=>{vv.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update);window.removeEventListener('orientationchange',update)}},[]);
  const row = ({ isActive }: { isActive: boolean }) => `tap relative flex h-12 items-center gap-4 rounded-lg px-3 text-base xl:pe-6 ${isActive ? 'bg-brand font-semibold text-on-brand' : 'text-muted hover:bg-surface hover:text-ink'}`;
  return (
    <div className="app-shell mx-auto flex min-h-dvh max-w-[1240px] justify-center" data-keyboard={keyboard}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-bg focus:p-3">{t('تخطَّ إلى المحتوى', 'Aller au contenu')}</a>
      {me && <Live />}
      <nav aria-label={t('التنقل', 'Navigation')} className="sticky top-0 hidden h-dvh shrink-0 flex-col gap-1 overflow-y-auto border-s border-line bg-side px-3 py-3 md:flex md:w-[76px] xl:w-[250px]">
        <Link to="/" aria-label="مجهول" className="mb-3 flex h-12 items-center gap-3 px-2.5"><Mark size={32} /><span className="hidden text-2xl font-bold xl:block">مجهول</span></Link>
        {[...main, ...more].map(([to, l, I, n]) => <NavLink key={to} to={to} end={to === '/'} className={row} aria-label={l}>{({ isActive }) => <><span className="relative"><I size={25} strokeWidth={isActive ? 2.5 : 1.8} className={to === '/messages' ? 'flip' : ''} /><Dot n={n} className="absolute -end-2 -top-1.5 outline-2 outline-side" /></span><span className="hidden xl:block">{l}</span></>}</NavLink>)}
        <Button onClick={compose} aria-label={t('منشور جديد', 'Publier')} className="mt-3 h-12! w-full px-0!"><Plus size={22} /><span className="hidden text-base xl:block">{t('منشور جديد', 'Publier')}</span></Button>
        <span className="flex-1" />
        {me && <Link to={`/u/${me.username}`} className="tap flex items-center gap-3 rounded-lg p-1.5 hover:bg-surface"><Avatar u={me} size={42} /><span className="hidden min-w-0 xl:block"><span className="block truncate font-semibold leading-5">{me.name}</span><bdi className="block truncate text-[13px] text-muted">@{me.username}</bdi></span></Link>}
      </nav>
      <main id="main" data-page={loc.pathname.split('/')[1] || 'home'} className={`min-w-0 flex-1 border-line md:border-x ${wide ? 'max-w-[990px]' : 'max-w-[620px]'} ${bottom ? 'app-main-tabs'  : tentRoom ? 'pb-safe' : ''}`}>
        {!online && <p role="status" className="border-b border-line bg-card px-4 py-1.5 text-center text-[13px] text-ink">{t('لا يوجد اتصال. ترى آخر ما تم تحميله.', 'Hors connexion. Contenu déjà chargé.')}</p>}
        <Outlet />
      </main>
      {!wide && <Aside />}
      {bottom && (
        <nav aria-label={t('التنقل الرئيسي', 'Navigation principale')} className="app-tabbar fixed inset-x-0 bottom-0 z-40 border-t border-line bg-side pb-safe md:hidden">
          <div className="app-tabbar-inner mx-auto grid h-[64px] max-w-lg grid-cols-5">
            {main.slice(0, 2).map((x) => <TabLink key={x[0]} x={x} />)}
            <button type="button" onClick={compose} aria-label={t('إنشاء منشور', 'Publier')} className="tap flex items-center justify-center"><span className="app-compose-icon btn btn-solid h-11 w-13"><Plus size={23} strokeWidth={2.3} /></span></button>
            {main.slice(2).map((x) => <TabLink key={x[0]} x={x} />)}
          </div>
        </nav>)}
    </div>
  );
}
function TabLink({ x: [to, l, I, n] }: { x: readonly [string, string, typeof House, number] }) {
  return <NavLink to={to} end={to === '/'} onClick={() => { if (location.pathname === to) scrollTo({ top: 0, behavior: 'smooth' }); }} className={({ isActive }) => `tap flex flex-col items-center justify-center gap-0.5 text-xs leading-4 ${isActive ? 'font-semibold text-ink' : 'text-muted'}`}>{({ isActive }) => <><span className={`app-tab-icon relative flex h-8 w-12 items-center justify-center rounded-xl ${isActive ? 'bg-soft text-brand-ink' : ''}`}><I size={22} strokeWidth={isActive ? 2.4 : 1.8} className={to === '/messages' ? 'flip' : ''} /><Dot n={n} className="absolute end-0 -top-1.5 outline-2 outline-side" /></span>{l}</>}</NavLink>;
}
function Aside() {
  const { t } = useT(); const tags = useTags().data; const people = usePeople().data;
  return (
    <aside className="sticky top-0 hidden h-dvh w-[330px] shrink-0 space-y-6 overflow-y-auto py-3 ps-6 pe-2 lg:block">
      <Link to="/explore?focus=1" className="flex h-11 items-center gap-3 rounded-lg border border-line bg-card px-4 text-muted"><Search size={18} />{t('ابحث في مجهول', 'Rechercher')}</Link>
      {!!tags?.length && <section><h2 className="mb-1 px-1 font-semibold">{t('الرائج هذا الأسبوع', 'Tendances de la semaine')}</h2>{tags.slice(0, 6).map((x) => <Link key={x.tag} to={`/tag/${encodeURIComponent(x.tag)}`} className="flex items-center justify-between rounded-lg px-1 py-1.5 hover:bg-surface"><bdi className="truncate font-medium">#{x.tag}</bdi><span className="text-[13px] tabular-nums text-muted">{x.count}</span></Link>)}</section>}
      {!!people?.length && <section className="-mx-3"><h2 className="mb-1 px-4 font-semibold">{t('حسابات قد تهمك', 'Comptes suggérés')}</h2>{people.slice(0, 4).map((u) => <Person key={u.id} u={u}><FollowBtn id={u.id} followed={false} /></Person>)}</section>}
      <p className="flex flex-wrap gap-x-4 px-1 text-[13px] text-muted"><Link to="/legal/privacy" className="hover:underline">{t('الخصوصية', 'Confidentialité')}</Link><Link to="/legal/terms" className="hover:underline">{t('الشروط', 'Conditions')}</Link><Link to="/legal/help" className="hover:underline">{t('المساعدة', 'Aide')}</Link></p>
    </aside>
  );
}
export function TopBar({ children }: { children?: ReactNode }) {
  const { t } = useT(); const b = useBadges(); const me = useStore((s) => s.me);
  return <header className="native-head home-head sticky top-0 z-30 bg-bg pt-safe"><div className="flex h-[56px] items-center gap-0.5 ps-3 pe-1 md:hidden"><Wordmark /><span className="flex-1" /><Link to="/tents" aria-label={t('الخيام والألعاب', 'Salons et jeux')} className="tap flex size-11 items-center justify-center rounded-full"><Tent size={23}/></Link><Link to="/explore?focus=1" aria-label={t('بحث', 'Rechercher')} className="tap flex size-11 items-center justify-center rounded-full"><Search size={22} /></Link><Link to="/notifications" aria-label={t('الإشعارات', 'Notifications')} className="tap relative flex size-11 items-center justify-center rounded-full"><Bell size={22} /><Dot n={b?.notifications} className="absolute end-0.5 top-0.5" /></Link>{me && <Link to={`/u/${me.username}`} aria-label={t('ملفي', 'Mon profil')} className="ms-1 me-1 grid size-11 place-items-center rounded-full"><Avatar u={me} size={32} /></Link>}</div>{children}</header>;
}
export { Tabs };
