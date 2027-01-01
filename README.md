# مجهول | Majhoul

منصة تواصل اجتماعي بأسماء مستعارة، موجّهة لموريتانيا، بالعربية والفرنسية.

React 19، TypeScript (strict)، Vite، Tailwind CSS، Framer Motion، Zustand، TanStack Query، React Router. الخادم: Supabase (Postgres وRealtime وStorage وEdge Functions) وVercel.

## البنية

| المسار | المحتوى |
|---|---|
| `src/ui` | نظام التصميم: الألوان، الشخصيات، النقوش، المكونات |
| `src/features` | المنشور، المحرر، التعليقات، الصوت، الملف الشخصي |
| `src/pages` | الصفحات، وتُحمّل كل واحدة عند الحاجة |
| `src/lib` | الاتصال بالخادم، الترجمة، الصور، Realtime |
| `api/auth` | دالة Vercel تحفظ رمز التجديد في HttpOnly Cookie |
| `supabase/migrations` | قاعدة البيانات كاملة |
| `supabase/functions` | `account` للتسجيل والاسترداد والحذف، و`worker` لإشعارات Web Push وتنظيف الملفات |
| `tests` | خادم اختبار محلي واختبارات API والواجهة |

## كيف تُحمى الهوية

- كل الجداول في مخطط `app` الذي لا تعرضه واجهة Supabase. لا يصل المتصفح إلا إلى دوال `public` التي تتحقق من الصلاحيات.
- المنشور المجهول لا يحمل معرّف صاحبه في أي رد. ولا يغيّر عدد منشوراته ولا سمعته، ولا يختفي عند حظره، لأن كل واحد من هذه الآثار يكشفه.
- التسجيل برقم موريتاني دون SMS. تُحفظ بصمة HMAC للرقم فقط، ولا توجد أي دالة متاحة للمتصفح تربط رقمًا بحساب.
- أسماء الصور عشوائية، ويعيد المتصفح ترميزها فتسقط بيانات EXIF.
- المدير وحده يكشف صاحب محتوى مجهول، من بلاغ فقط، بسبب مكتوب، وتُسجَّل العملية.
- رمز الدخول القصير في الذاكرة فقط، ورمز التجديد في HttpOnly Cookie.
- الرسائل ليست مشفّرة من طرف إلى طرف، والواجهة تقول ذلك.

## التشغيل

```sh
npm install
cp .env.example .env.local   # ضع رابط Supabase والمفتاح العام
npx vercel dev               # الواجهة ودوال /api معًا
```

## النشر على مشروع جديد

1. نفّذ ملفات `supabase/migrations` بالترتيب (`npx supabase db push`).
2. انشر الدالتين:
   `npx supabase functions deploy account --no-verify-jwt` و`npx supabase functions deploy worker --no-verify-jwt`
3. أخبر قاعدة البيانات بعنوان العامل:
   ```sql
   insert into app.secrets values ('worker_url','https://PROJECT.supabase.co/functions/v1/worker')
   on conflict (key) do update set value = excluded.value;
   ```
4. ولّد مفاتيح الإشعارات مرة واحدة:
   ```sql
   select net.http_post(url := (select value from app.secrets where key='worker_url'), body := '{"task":"init"}'::jsonb,
     headers := jsonb_build_object('content-type','application/json','x-worker-key',(select value from app.secrets where key='worker_key')));
   ```
5. اربط المستودع بـ Vercel. لمشروع Supabase آخر أضف `VITE_SUPABASE_URL` و`VITE_SUPABASE_KEY`.
6. أنشئ حسابك من الموقع ثم اجعله مديرًا:
   ```sql
   update app.profiles set role = 'admin' where username = 'اسم_المعرف';
   ```

Turnstile اختياري: ضع `VITE_TURNSTILE_SITE_KEY` في Vercel و`TURNSTILE_SECRET_KEY` في أسرار Supabase.

## الاختبارات

تحتاج إلى Postgres محلي على المنفذ 5499 وإلى Chrome.

```sh
tests/backend/reset.sh && npm run test:backend &
npm run test:api
tests/build-local.sh && TEST_BACKEND=http://127.0.0.1:5480 npx vite preview --outDir /tmp/mj-dist --port 4173 --host 127.0.0.1 &
node tests/e2e/1-visitor.mjs && node tests/e2e/2-members.mjs && node tests/e2e/3-sizes.mjs
```

يحتاج الاختبار الثاني إلى صورة JPEG في `/tmp/dune.jpg`.

## حدود الخطة المجانية

راجع الأرقام الحالية في [Supabase](https://supabase.com/pricing) و[Vercel](https://vercel.com/pricing) قبل الإطلاق. مشروع Supabase المجاني يتوقف عند قلة النشاط، وخطة Vercel Hobby للاستخدام غير التجاري، فتشغيل الإعلانات يحتاج إلى خطة أخرى. لم تُجرَ اختبارات تحمّل على المنصة.

## خارج هذه النسخة

- التحقق من الرقم برسالة SMS: خدمة مدفوعة. دونها يستطيع شخص أن يسجّل برقم ليس له.

- الاسترداد بالبريد: يحتاج إلى خدمة إرسال. الاسترداد يعمل برمز سري.
- الدفع الإلكتروني لبريميوم: يُمنح يدويًا من لوحة الإدارة.

## الخيام والألعاب
- لودو المحلية (2–4 لاعبين أو خصم آلي) تعمل من دون أي migration جديد. حالة المباراة المحلية في sessionStorage لكل حساب.
- الخيام المباشرة ولودو عبر الإنترنت تستخدمان قاعدة منفصلة مؤقتة (مجانية)، ولا تغيّران قاعدة الحسابات والمنشورات والرسائل الأصلية. حساب المستخدم الحالي يُتحقق منه عبر `me_get` و`list_blocks` في المشروع الأصلي عند كل طلب. تُنسخ البيانات العامة الضرورية فقط.
- في مشروع الخيام المؤقت وحده: طبّق `supabase/temp-tents/001_identity.sql` ثم `supabase/migrations/0010_tents.sql` ثم `supabase/temp-tents/002_bridge.sql` ثم `supabase/temp-tents/003_voice_stage.sql`، ثم انشر `tent-bridge` مع التحقق المخصص من JWT الأصلي (لا تستخدم التحقق من سر JWT القديم لمشروع الخيام). دالة dispatch متاحة فقط لدور service_role داخل Edge Function. لا تضع مفتاح الخدمة في الواجهة.
- عند استعادة صلاحيات المشروع الأصلي، خذ نسخة احتياطية من المشروعين وانقل جداول الخيام بترحيل مدروس، مع الحفاظ على UUID الأصلية وتبديل عنوان الجسر بعد اختبار النقل. لا تغيّر اتصال الحسابات.
- الخيمة نشطة لمدة تصل إلى ست ساعات، وتُحفظ بياناتها حتى تنظيفها بعد 24 ساعة؛ ثم تُحذف الرسائل وبيانات المباراة ضمن تنظيف دوري عند إنشاء الخيام. لا يوجد أرشيف دائم للصوت أو الغرف. توقّف الخدمة عند بلوغ حدود الخطة المجانية بدل شراء موارد.
- الخيمة الصوتية للبالغين فقط: 9 مقاعد (المضيف وثمانية متحدثين) و36 عضوًا إجمالًا (27 مستمعًا عند اكتمال المقاعد)؛ البقية مستمعون لا يمكنهم تشغيل الميكروفون حتى يوافق المضيف على طلب المقعد. لا تُنشأ اتصالات بين المستمعين. لودو الجماعية تبقى بأربعة لاعبين. الصوت WebRTC مباشر مع STUN، يجمع ICE في SDP لتقليل الطلبات ويستخدم Opus أحادي القناة وFEC/DTX عند دعم المتصفح، وحد إرسال متكيف وICE restart عند الانقطاع. دون TURN مدفوع: ليس مضمون الاتصال على كل شبكات الجوال، ولا يوجد تسجيل صوت. لا توجد مراهنات أو عملات مدفوعة. لا تَعِد الواجهة باتصال عند فشل الشبكة.
- الاختبارات المعزولة: `node tests/ludo.test.mjs`، و`PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/tents-db.test.mjs`، و`APP_URL=http://127.0.0.1:4173 CHROME=/path/to/chromium PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/e2e/tents-games.mjs`. PGlite يحاكي وظائف الحساب في قاعدة مؤقتة؛ ليس بديلًا عن اختبار Supabase الإنتاجي.

- اختبارات الجسر: `node tests/tent-bridge-edge.test.mjs` و `PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/tent-bridge-db.test.mjs`، و`PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/tent-stage-db.test.mjs`.
