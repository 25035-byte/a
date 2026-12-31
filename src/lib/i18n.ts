import { useStore } from './store';

/** Both languages are written side by side, so a string can never ship untranslated. */
export type T = (ar: string, fr: string) => string;
export function useT() {
  const lang = useStore((s) => s.lang);
  const t: T = (ar, fr) => (lang === 'ar' ? ar : fr);
  return { t, lang, ar: lang === 'ar' };
}
export const tr: T = (ar, fr) => (useStore.getState().lang === 'ar' ? ar : fr);

const errors: Record<string, [string, string]> = {
  network: ['تعذر الاتصال. تحقق من الإنترنت ثم أعد المحاولة.', 'Connexion impossible. Vérifiez Internet puis réessayez.'],
  rate_limited: ['محاولات كثيرة في وقت قصير. انتظر قليلًا ثم أعد المحاولة.', 'Trop de tentatives. Attendez un peu puis réessayez.'],
  bad_login: ['الرقم أو كلمة المرور غير صحيحة.', 'Numéro ou mot de passe incorrect.'],
  bad_phone: ['اكتب رقمًا موريتانيًا من 8 أرقام يبدأ بـ 2 أو 3 أو 4.', 'Saisissez un numéro mauritanien à 8 chiffres commençant par 2, 3 ou 4.'],
  phone_taken: ['يوجد حساب بهذا الرقم. سجّل الدخول، أو استخدم رمز الاسترداد.', 'Un compte existe avec ce numéro. Connectez-vous ou utilisez votre code de récupération.'],
  bad_password: ['كلمة المرور الحالية غير صحيحة.', 'Mot de passe actuel incorrect.'],
  bad_recovery: ['الرقم أو رمز الاسترداد غير صحيح.', 'Numéro ou code de récupération incorrect.'],
  weak_password: ['اختر كلمة مرور من 8 أحرف على الأقل.', 'Choisissez un mot de passe d’au moins 8 caractères.'],
  username_taken: ['هذا المعرف مستخدم أو محجوز. جرّب غيره.', 'Cet identifiant est pris ou réservé. Essayez-en un autre.'],
  reserved_name: ['لا يمكن استخدام اسم يوحي بأنه من إدارة المنصة.', 'Ce nom laisse penser à l’équipe de la plateforme.'],
  bad_name: ['الاسم قصير جدًا أو طويل جدًا.', 'Le nom est trop court ou trop long.'],
  too_young: ['مجهول متاح لمن بلغ 13 سنة فأكثر.', 'Majhoul est réservé aux 13 ans et plus.'],
  captcha: ['لم يكتمل التحقق. أعد المحاولة.', 'Vérification incomplète. Réessayez.'],
  banned_word: ['النص يحتوي كلمة ممنوعة. عدّله ثم أعد الإرسال.', 'Le texte contient un mot interdit. Modifiez-le.'],
  phone_number: ['لحماية الجميع لا تُنشر أرقام الهاتف علنًا. احذف الرقم وأرسله في رسالة خاصة.', 'Pour protéger tout le monde, pas de numéro de téléphone en public. Retirez-le et envoyez-le en privé.'],
  too_many_links: ['روابط كثيرة. اترك ثلاثة على الأكثر.', 'Trop de liens. Trois au maximum.'],
  duplicate: ['نشرت النص نفسه قبل قليل.', 'Vous venez de publier le même texte.'],
  empty: ['اكتب شيئًا أولًا.', 'Écrivez d’abord quelque chose.'],
  too_long: ['النص أطول من المسموح.', 'Le texte est trop long.'],
  not_found: ['هذا المحتوى غير متاح.', 'Ce contenu n’est pas disponible.'],
  not_member: ['انضم إلى المجموعة أولًا.', 'Rejoignez d’abord le groupe.'],
  comments_closed: ['التعليقات مغلقة على هذا المنشور.', 'Les commentaires sont fermés.'],
  poll_closed: ['انتهى التصويت.', 'Le vote est terminé.'],
  cannot_message: ['لا يمكنك مراسلة هذا الحساب.', 'Vous ne pouvez pas écrire à ce compte.'],
  request_pending: ['أرسلت ثلاث رسائل. انتظر حتى يقبل طلب المراسلة.', 'Trois messages envoyés. Attendez que votre demande soit acceptée.'],
  request_text_only: ['قبل قبول الطلب يمكنك إرسال نص فقط.', 'Avant acceptation, texte uniquement.'],
  too_late: ['يمكن تعديل الرسالة خلال 24 ساعة من إرسالها فقط.', 'Un message est modifiable pendant 24 heures seulement.'],
  owner_must_transfer: ['انقل الملكية إلى عضو آخر قبل المغادرة.', 'Transférez la propriété avant de quitter.'],
  too_many_pins: ['ثلاثة منشورات مثبتة على الأكثر.', 'Trois publications épinglées au maximum.'],
  group_banned: ['لا يمكنك الانضمام إلى هذه المجموعة.', 'Vous ne pouvez pas rejoindre ce groupe.'],
  inbox_closed: ['صندوق الصراحة مغلق حاليًا.', 'La boîte à questions est fermée.'],
  minor_restricted: ['لحماية من هم دون 18 سنة، تصلهم الرسائل ممن يتابعونهم فقط.', 'Pour protéger les moins de 18 ans, seuls les comptes suivis peuvent leur écrire.'],
  premium_only: ['هذا الإطار لمشتركي بريميوم.', 'Ce cadre est réservé aux abonnés Premium.'],
  reason_required: ['اكتب سببًا واضحًا من 10 أحرف على الأقل.', 'Indiquez un motif d’au moins 10 caractères.'],
  not_allowed: ['هذا الإجراء غير متاح هنا.', 'Action impossible ici.'],
  forbidden: ['لا تملك صلاحية هذا الإجراء.', 'Vous n’avez pas l’autorisation.'],
  full: ['المحادثة ممتلئة.', 'La conversation est complète.'],
  image: ['تعذر فتح هذه الصورة. جرّب صورة أخرى.', 'Image illisible. Essayez-en une autre.'],
  microphone: ['اسمح للمتصفح باستخدام الميكروفون لتسجيل رسالة صوتية.', 'Autorisez le micro pour enregistrer un message vocal.'],
};
export const errorText = (e: unknown) => {
  const c = e instanceof Error ? e.message : '';
  const [a, f] = errors[c] ?? ['لم تكتمل العملية. أعد المحاولة.', 'L’opération n’a pas abouti. Réessayez.'];
  return tr(a, f);
};

export function ago(iso: string, long = false) {
  const s = Math.max(0, (Date.now() - +new Date(iso)) / 1000);
  const fr = useStore.getState().lang === 'fr';
  if (s < 60) return fr ? 'à l’instant' : 'الآن';
  if (s < 3600) return `${Math.floor(s / 60)} ${fr ? 'min' : 'د'}`;
  if (s < 86400) return `${Math.floor(s / 3600)} ${fr ? 'h' : 'س'}`;
  if (s < 604800 && !long) return `${Math.floor(s / 86400)} ${fr ? 'j' : 'ي'}`;
  return date(iso, s > 3e7);
}
const loc = () => (useStore.getState().lang === 'fr' ? 'fr-FR' : 'ar-MR-u-nu-latn');
export const date = (iso: string, year = true) => new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
export const month = (iso: string) => new Date(iso).toLocaleDateString(loc(), { month: 'long', year: 'numeric' });
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', hour12: false });
export const full = (iso: string) => new Date(iso).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' });
export const num = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace('.0', '')}${tr(' ألف', ' k')}` : `${(n / 1e6).toFixed(1)}${tr(' مليون', ' M')}`);

/** Arabic counts agree with their noun: 1, 2, 3–10, 11+. */
export function count(n: number, one: string, two: string, few: string, many: string, fr1: string, frN: string) {
  if (useStore.getState().lang === 'fr') return `${num(n)} ${n > 1 ? frN : fr1}`;
  if (n === 1) return one; if (n === 2) return two;
  const m = n % 100;
  return `${num(n)} ${n === 0 ? one.split(' ')[0] : m >= 3 && m <= 10 ? few : many}`;
}
