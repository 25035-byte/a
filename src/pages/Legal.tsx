import { useParams } from 'react-router-dom';
import { useT } from '@/lib/i18n';
import { Head } from '@/ui/kit';
type Doc = { ar: [string, [string, string][]]; fr: [string, [string, string][]] };
const DOCS: Record<string, Doc> = {
  privacy: {
    ar: ['سياسة الخصوصية', [
      ['الجنس','تُحفظ المعلومة للحساب نفسه ولا تظهر في الملف العام أو محتوى مجهول.'],
      ['ما نحفظه', 'الاسم المستعار والمعرف والشخصية والاهتمامات والفئة العمرية، وما تنشره وتراسل به، ووقت آخر نشاط، ونوع متصفحك لإظهار أجهزتك المتصلة. لا نطلب اسمك الحقيقي ولا بريدك.'],
      ['رقم الهاتف', 'تسجّل به الدخول، ولا يظهر لأي عضو. لا نحفظ الرقم نفسه بل بصمة مشفّرة منه، فلا يستطيع المشرفون قراءته. لا نتحقق منه برسالة، لذلك لا يثبت الرقم هوية صاحب الحساب.'],
      ['ماذا يعني «مجهول»', 'أمام الآخرين لا يظهر حسابك في المنشور المجهول ولا في بيانات الموقع العامة. لكنه يبقى مرتبطًا بحسابك داخليًا. يستطيع مدير المنصة معرفة صاحبه انطلاقًا من بلاغ فقط، بسبب مكتوب، وتُسجَّل كل عملية من هذا النوع. هذه ليست مجهولية تقنية مطلقة.'],
      ['الخيام والألعاب','الخيام المباشرة للبالغين فقط، وتظهر للمشاركين أسماء الحسابات. تدعم الخيمة تسعة مقاعد صوتية وحتى 36 مشاركًا. تدخل الخيمة الصوتية كمستمع، ولا يُسمح لك بفتح الميكروفون قبل الحصول على مقعد بموافقة المضيف. الميكروفون مغلق حتى تفتحه. الاتصال الصوتي مباشر بين الأجهزة ولا يُسجَّل في المنصة، وقد تظهر معلومات الشبكة للمشاركين وخدمة اكتشاف الاتصال. تُحفظ رسائل الخيمة وبيانات اللعبة مؤقتًا (الخيمة نشطة حتى ست ساعات، وتُنظَّف بياناتها بعد 24 ساعة). تُعالج بيانات الخيام في مشروع Supabase منفصل مؤقتًا، ويُنقل إليه فقط معرّف الحساب وبياناته العامة ومعرّفات الحظر اللازمة للحماية، دون الرسائل الخاصة أو أرقام الهواتف. يحق لك الإبلاغ ومغادرة الخيمة.'],
      ['الرسائل الخاصة', 'لا يراها إلا المشاركون فيها. تُحفظ على الخادم دون تشفير من طرف إلى طرف. لا يطّلع المشرفون على محادثاتك، ويرون الرسالة التي يُبلَّغ عنها وحدها.'],
      ['عنوان الإنترنت', 'لا تخزّن المنصة عنوانك كما هو. نحفظ بصمة مشفّرة تتغير كل يوم لمنع الإزعاج، وتُحذف خلال أيام. قد يحتفظ مزودا الاستضافة Vercel وSupabase بسجلات تقنية وفق سياساتهما.'],
      ['الصور', 'يعيد متصفحك ترميز الصورة قبل رفعها، فتُحذف منها بيانات الموقع والجهاز. صور المنشورات متاحة لمن يملك رابطها المباشر، وصور المحادثات للمشاركين فقط.'],
      ['مدة الاحتفاظ', 'القصص والمنشورات المؤقتة تختفي بعد 24 ساعة وتُحذف بعدها بيوم. الإشعارات تُحذف بعد 90 يومًا، والبلاغات المعالجة بعد 180 يومًا. وما عدا ذلك يبقى حتى تحذفه أو تحذف حسابك.'],
      ['حقوقك', 'من الإعدادات تستطيع تحميل بياناتك، وتعطيل حسابك، وحذفه نهائيًا مع منشوراتك.']]],
    fr: ['Politique de confidentialité', [
      ['Genre','Cette information reste privée et ne figure ni sur le profil public ni dans les contenus anonymes.'],
      ['Ce que nous conservons', 'Pseudo, identifiant, personnage, centres d’intérêt, tranche d’âge, vos publications et messages, votre dernière activité et le type de navigateur pour la liste de vos appareils. Ni vrai nom, ni e-mail.'],
      ['Numéro de téléphone', 'Il sert à vous connecter et n’est visible d’aucun membre. Nous ne gardons pas le numéro mais une empreinte chiffrée, illisible même pour la modération. Il n’est pas vérifié par SMS et ne prouve donc pas l’identité du titulaire.'],
      ['Ce que veut dire « anonyme »', 'Pour les autres, votre compte n’apparaît ni dans la publication ni dans les données publiques du site. En interne, le lien existe. Un administrateur ne peut identifier l’auteur qu’à partir d’un signalement, avec un motif écrit, et chaque consultation est journalisée. Ce n’est pas un anonymat technique absolu.'],
      ['Salons et jeux','Les salons en direct sont réservés aux adultes. Les pseudonymes sont visibles des participants. Vous entrez comme auditeur et ne pouvez ouvrir le micro qu’après avoir obtenu une place avec l’accord de l’hôte. Le micro reste coupé par défaut. L’audio circule directement entre appareils, sans enregistrement sur la plateforme ; les informations réseau peuvent être visibles des participants et du service de découverte de connexion. Les messages et données de jeu sont conservés temporairement (salons actifs jusqu’à six heures, données nettoyées après 24 heures). Un projet Supabase distinct traite temporairement les salons : seuls l’identifiant, le profil public et les identifiants bloqués nécessaires à la protection y sont synchronisés, sans messages privés ni numéros de téléphone. Vous pouvez signaler et quitter un salon.'],
      ['Messages privés', 'Visibles des seuls participants, conservés sur le serveur sans chiffrement de bout en bout. La modération ne lit pas vos conversations ; elle ne voit que le message signalé.'],
      ['Adresse IP', 'La plateforme ne la stocke pas en clair. Une empreinte chiffrée, renouvelée chaque jour, sert contre les abus puis est effacée en quelques jours. Nos hébergeurs Vercel et Supabase peuvent tenir leurs propres journaux techniques.'],
      ['Images', 'Votre navigateur réencode l’image avant l’envoi, ce qui retire la position et le modèle d’appareil. Les images publiées sont accessibles par lien direct, celles des conversations aux participants seulement.'],
      ['Durées', 'Les stories et publications temporaires disparaissent après 24 h et sont supprimées le lendemain. Notifications : 90 jours. Signalements traités : 180 jours. Le reste demeure jusqu’à suppression par vous.'],
      ['Vos droits', 'Dans les paramètres : télécharger vos données, désactiver ou supprimer définitivement le compte et ses publications.']]],
  },
  terms: {
    ar: ['شروط الاستخدام', [
      ['التثبيت والتوثيق والاشتراك','التطبيق يعمل في وضع التطبيق المثبت. العلامة الزرقاء مستقلة عن مجهول بلس وتخضع لمراجعة الفريق. الاشتراك لا يكشف هوية المحتوى المجهول.'],
      ['من يستخدم مجهول', 'من بلغ 13 سنة. من هم دون 18 سنة لهم حماية إضافية: لا يراسلهم إلا من يتابعونهم.'],
      ['ما يُمنع', 'التشهير والابتزاز والتحرش والتهديد، ونشر أسماء الناس الحقيقية أو صورهم أو أرقامهم دون إذنهم، والمحتوى الجنسي، وخطاب الكراهية والتحريض، وانتحال الشخصيات، والتسجيل برقم شخص آخر، والاحتيال، والحسابات الآلية.'],
      ['الاسم المستعار ليس حصانة', 'أنت مسؤول عما تكتبه، ولو نشرته مجهولًا.'],
      ['ماذا نفعل عند المخالفة', 'نراجع البلاغات، وقد نحذف المحتوى أو نوقف الحساب مؤقتًا أو نهائيًا. إن هددك أحد أو ابتزك فلا تدفع ولا ترسل شيئًا، واحتفظ بالدليل، وأبلغ من داخل التطبيق، وتوجّه إلى الجهات المختصة.'],
      ['محتواك', 'يبقى ملكك. تأذن لنا بعرضه داخل المنصة ما دام منشورًا.'],
      ['الخدمة', 'تُقدَّم كما هي، وقد تتوقف للصيانة. لا تعتمد عليها لحفظ شيء لا نسخة لديك منه.']]],
    fr: ['Conditions d’utilisation', [
      ['Installation, badge et abonnement','Majhoul fonctionne comme application web installée. Le badge est distinct de Majhoul Plus et soumis à un examen. L’abonnement ne révèle pas l’identité des contenus anonymes.'],
      ['Qui peut utiliser Majhoul', 'Toute personne de 13 ans ou plus. Les moins de 18 ans sont mieux protégés : seuls les comptes qu’ils suivent peuvent leur écrire.'],
      ['Interdit', 'Diffamation, chantage, harcèlement, menaces ; vrais noms, photos ou numéros d’autrui sans accord ; contenu sexuel ; haine ; usurpation d’identité ; inscription avec le numéro d’autrui ; arnaques ; comptes automatisés.'],
      ['Un pseudo n’est pas une immunité', 'Vous répondez de ce que vous écrivez, même anonymement.'],
      ['En cas d’infraction', 'Nous examinons les signalements et pouvons retirer un contenu, suspendre ou bannir un compte. Face à un chantage : ne payez pas, n’envoyez rien, gardez les preuves, signalez dans l’application et adressez-vous aux autorités.'],
      ['Vos contenus', 'Ils restent à vous. Vous nous autorisez à les afficher tant qu’ils sont publiés.'],
      ['Le service', 'Fourni en l’état, parfois interrompu pour maintenance. Gardez une copie de ce qui compte pour vous.']]],
  },
  help: {
    ar: ['مركز المساعدة', [
      ['نسيت كلمة المرور', 'افتح «نسيت كلمة المرور؟» وتواصل مع الدعم عبر واتساب. لا ترسل كلمة مرورك أو رمزك للدعم. إذا كان لديك رمز سابق، يمكنك استعماله داخل التطبيق. رقم الهاتف غير المتحقق منه لا يثبت الملكية.'],
      ['كيف أنشر دون اسم؟', 'في محرر المنشور اضغط على اسمك واختر «مجهول»، أو استخدم زر «فضفض». تجد منشوراتك المخفية في تبويب خاص بك داخل ملفك.'],
      ['شخص يضايقني', 'افتح قائمة الخيارات في منشوره أو رسالته أو ملفه، واختر «إبلاغ» أو «حظر». لن يعرف أنك أبلغت.'],
      ['لماذا لا أستطيع مراسلة شخص؟', 'ربما أغلق الرسائل، أو قصرها على من يتابعهم، أو كان دون 18 سنة. وقبل قبول طلبك تستطيع إرسال ثلاث رسائل نصية فقط.'],
      ['القصص', 'من الرئيسية اضغط «قصتك» وأضف صورة أو نصًا. ترى من شاهدها، إلا من أخفى علامة القراءة في إعداداته فيُحسب دون اسم. في القصة المجهولة لا يظهر اسمك ولا أسماء المشاهدين.'],
      ['تثبيت التطبيق', 'على Android افتح قائمة المتصفح واختر «تثبيت التطبيق». على iPhone افتح الموقع في Safari ثم «مشاركة» ثم «إضافة إلى الشاشة الرئيسية». الإشعارات على iPhone تعمل بعد هذه الخطوة.'],
      ['تمرّ بوقت صعب؟', 'الفضفضة هنا تخفف، لكنها لا تغني عن شخص قريب تثق به أو عن طبيب. إن كنت في خطر الآن فاتصل بالطوارئ أو توجّه إلى أقرب مستشفى.']]],
    fr: ['Centre d’aide', [
      ['Mot de passe oublié', 'Ouvrez « Mot de passe oublié ? » pour contacter le support sur WhatsApp. Ne communiquez jamais votre mot de passe ni votre code. La récupération existante par code reste disponible pendant la transition.'],
      ['Publier sans nom', 'Dans l’éditeur, touchez votre nom puis « Anonyme », ou utilisez « Se confier ». Vos publications masquées ont leur onglet privé dans votre profil.'],
      ['Quelqu’un me harcèle', 'Dans les options de la publication, du message ou du profil, choisissez « Signaler » ou « Bloquer ». La personne ne saura pas que vous avez signalé.'],
      ['Impossible d’écrire à quelqu’un', 'Il a pu fermer ses messages, les limiter à ses abonnements, ou avoir moins de 18 ans. Avant acceptation, trois messages texte au maximum.'],
      ['Stories', 'Sur l’accueil, touchez « Votre story » et ajoutez une image ou un texte. Vous voyez qui l’a vue, sauf ceux qui masquent leurs confirmations de lecture, comptés sans nom. Une story anonyme ne montre ni votre nom ni ceux des spectateurs.'],
      ['Installer l’application', 'Android : menu du navigateur, « Installer l’application ». iPhone : ouvrez le site dans Safari, « Partager », « Sur l’écran d’accueil ». Les notifications iPhone fonctionnent après cette étape.'],
      ['Vous traversez un moment difficile ?', 'Écrire ici soulage, sans remplacer un proche de confiance ou un médecin. En danger immédiat, appelez les urgences ou allez à l’hôpital le plus proche.']]],
  },
};
export default function Legal() { const { doc = 'help' } = useParams(); const { lang } = useT(); const [title, parts] = (DOCS[doc] ?? DOCS.help)[lang]; return <div className="mx-auto min-h-dvh max-w-2xl"><Head title={title} /><div className="space-y-6 px-5 py-6">{parts.map(([h, p]) => <section key={h}><h2 className="mb-1 text-[17px] font-semibold">{h}</h2><p className="leading-7">{p}</p></section>)}</div></div>; }
