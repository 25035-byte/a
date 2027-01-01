import { useEffect, useRef, useState } from 'react';
import { ArrowUpFromLine, Check, ChevronDown, Download, ExternalLink, Globe, MoreVertical, PlayCircle, Plus, Smartphone, X } from 'lucide-react';
import { Character, Mark } from '@/ui/Art';
import { applyPrefs } from '@/lib/store';
import { useT } from '@/lib/i18n';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
declare global { interface Window { mjInstallPrompt?: InstallPrompt | null } }
const cast = ['v1-1-6-1-3-0','v1-0-0-0-1-4','v1-3-4-2-0-1','v1-11-4-1-1-0','v1-2-3-4-2-5'];
type Platform = 'android' | 'ios';
export function standalone() {
  return matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
// Only public, shareable routes may be carried across installation; never store credentials or arbitrary queries.
export function rememberSharedRoute() {
  if (/^\/(post|u|ask|g|join|tag)\/[^/]+$/.test(location.pathname)) {
    try { localStorage.setItem('mj_install_destination', JSON.stringify({ path: location.pathname, at: Date.now() })); } catch { /* unavailable */ }
  }
}
export function restoreSharedRoute() {
  try {
    const raw = localStorage.getItem('mj_install_destination');
    localStorage.removeItem('mj_install_destination');
    if (!raw || location.pathname !== '/' || location.search) return;
    const item = JSON.parse(raw);
    if (Date.now() - item.at < 86400000 && /^\/(post|u|ask|g|join|tag)\/[^/]+$/.test(item.path)) history.replaceState(null, '', item.path);
  } catch { /* unavailable */ }
}

export default function Install() {
  const { t, lang } = useT();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [showVideo, setShowVideo] = useState(false);
  const [pending, setPending] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Messenger|Line\//i.test(ua);
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  useEffect(() => {
    rememberSharedRoute();
    const onInstalled = () => { setInstalled(true); setPlatform(null); };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);
  useEffect(() => {
    const el = dialog.current;
    if (platform && el && !el.open) el.showModal();
    if (!platform && el?.open) el.close();
  }, [platform]);
  async function installAndroid() {
    setDismissed(false);
    const prompt = window.mjInstallPrompt;
    if (!prompt) { setPlatform('android'); return; }
    setPending(true);
    window.mjInstallPrompt = null;
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      if (result.outcome === 'dismissed') { setDismissed(true); setPlatform('android'); }
      // Acceptance does not prove the installation completed. Wait for appinstalled.
      else setPlatform('android');
    } catch { setPlatform('android'); }
    finally { setPending(false); }
  }
  const close = () => { setShowVideo(false); setPlatform(null); };
  return <main className="install-page">
    <header className="install-header"><span className="flex items-center gap-2"><Mark size={34}/><span className="font-bold text-xl">{t('مجهول','Majhoul')}</span></span><button className="install-language" onClick={() => applyPrefs({lang:lang==='ar'?'fr':'ar'})}><Globe size={18}/>{t('Français','العربية')}</button></header>
    <section className="install-main">
      <div className="install-cast" aria-hidden="true">{cast.map((c,i) => <div className={'install-character char-'+i} key={c}><Character code={c} size={100}/></div>)}</div>
      <h1>{t('مساحة لك، باسم تختاره أنت.','Un espace à vous, sous le nom de votre choix.')}</h1>
      <p className="install-copy">{t('ثبّت مجهول وابدأ التواصل مع مجتمعك الموريتاني.','Installez Majhoul et retrouvez votre communauté mauritanienne.')}</p>
      <div className="install-actions">
        <button type="button" disabled={pending} className="install-primary" onClick={() => void installAndroid()}><Download size={21}/>{t('تثبيت على Android','Installer sur Android')}</button>
        <button type="button" className="install-secondary" onClick={() => { setShowVideo(false); setPlatform('ios'); }}><Smartphone size={21}/>{t('تثبيت على iOS','Installer sur iOS')}</button>
      </div>
      {installed && <p role="status" className="install-notice"><Check size={18}/>{t('تم التثبيت. افتح مجهول من أيقونته على الشاشة الرئيسية.','Installation terminée. Ouvrez Majhoul depuis son icône.')}</p>}
      {!navigator.onLine && <p role="status" className="install-notice">{t('الاتصال غير متاح حاليًا.','Vous êtes hors connexion.')}</p>}
    </section>
    <footer className="install-footer"><Mark size={19}/>{t('مجتمع موريتاني • تواصل باسم مستعار','Communauté mauritanienne • Sous pseudonyme')}</footer>
    <dialog ref={dialog} className="install-dialog" onCancel={close} onClick={(e) => {if(e.target===e.currentTarget) close();}}>
      <div className="install-sheet">
        <div className="install-handle" aria-hidden="true"/>
        <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-bold">{platform==='ios'?t('التثبيت على iPhone','Installer sur iPhone'):t('التثبيت على Android','Installer sur Android')}</h2><button type="button" aria-label={t('إغلاق','Fermer')} className="install-close" onClick={close}><X size={21}/></button></div>
        {dismissed && <p className="text-muted text-sm">{t('ألغيت طلب التثبيت. يمكنك المحاولة من قائمة المتصفح.','Installation annulée. Réessayez depuis le menu du navigateur.')}</p>}
        {platform === 'ios' && <section className="install-tutorial">
          <button type="button" className="install-tutorial-toggle" aria-expanded={showVideo} aria-controls="ios-install-video" onClick={() => setShowVideo(v => !v)}>
            <PlayCircle size={24}/><span>{showVideo ? t('إخفاء الفيديو','Masquer la vidéo') : t('شاهد طريقة التثبيت • 15 ثانية','Voir le tutoriel en arabe • 15 s')}</span><ChevronDown size={18} className={showVideo ? 'rotate-180' : ''}/>
          </button>
          <div id="ios-install-video">{showVideo && <div className="install-tutorial-media">
            <video controls playsInline preload="none" poster="/install-iphone-poster.jpg" aria-label={t('فيديو تثبيت مجهول على الآيفون','Vidéo : installer Majhoul sur iPhone')}>
              <source src="/install-iphone.mp4" type="video/mp4"/>
              {t('لا يدعم متصفحك تشغيل الفيديو. يمكنك اتباع الخطوات أدناه.','Votre navigateur ne peut pas lire la vidéo. Suivez les étapes ci-dessous.')}
            </video>
          </div>}</div>
        </section>}
        <ol className="install-steps">
          {(inApp || (platform==='ios' && ios && !safari)) && <li><ExternalLink/><span>{platform==='ios'?t('افتح الرابط في Safari.','Ouvrez le lien dans Safari.'):t('افتح الرابط في Chrome أو Samsung Internet.','Ouvrez le lien dans Chrome ou Samsung Internet.')}</span></li>}
          {platform==='ios' ? <><li><ArrowUpFromLine/><span>{t('اضغط على زر المشاركة في Safari.','Touchez le bouton Partager dans Safari.')}</span></li><li><Plus/><span>{t('اختر إضافة إلى الشاشة الرئيسية.','Choisissez Sur l’écran d’accueil.')}</span></li><li><Check/><span>{t('فعّل «فتح كتطبيق ويب» إن ظهر، ثم اضغط إضافة.','Activez « Ouvrir comme app web » si proposé, puis ajoutez.')}</span></li></> : <><li><MoreVertical/><span>{t('افتح قائمة المتصفح (النقاط الثلاث).','Ouvrez le menu du navigateur (trois points).')}</span></li><li><Download/><span>{t('اختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.','Choisissez Installer ou Ajouter à l’écran d’accueil.')}</span></li></>}
          <li><Smartphone/><span>{t('افتح مجهول من أيقونته على الشاشة الرئيسية.','Ouvrez Majhoul depuis son icône sur l’écran d’accueil.')}</span></li>
        </ol>
        <p className="text-sm text-muted">{t('إذا كان التطبيق مثبتًا بالفعل، افتحه من أيقونته. لا يستطيع كل متصفح فتحه تلقائيًا.','Si l’application est déjà installée, ouvrez-la depuis son icône. Tous les navigateurs ne peuvent pas la lancer automatiquement.')}</p>
        <button className="install-primary mt-5" onClick={close}>{t('فهمت','Compris')}<ChevronDown size={18}/></button>
      </div>
    </dialog>
  </main>;
}
