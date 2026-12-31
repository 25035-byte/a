import { useEffect, useState } from 'react';
import { rpc } from '@/lib/api';
import { useAct } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Area, Button, Choice, Sheet } from '@/ui/kit';
export const REASONS: [string, string, string][] = [['harassment', 'تحرش أو تنمر', 'Harcèlement'], ['blackmail', 'ابتزاز أو تهديد', 'Chantage ou menace'], ['personal_info', 'نشر معلومات شخصية', 'Informations personnelles'], ['minor', 'خطر على قاصر', 'Danger pour un mineur'], ['sexual', 'محتوى جنسي', 'Contenu sexuel'], ['hate', 'كراهية أو تحريض', 'Haine'], ['violence', 'عنف', 'Violence'], ['self_harm', 'شخص في خطر على نفسه', 'Personne en danger'], ['impersonation', 'انتحال شخصية', 'Usurpation d’identité'], ['spam', 'محتوى مزعج أو احتيال', 'Spam ou arnaque'], ['other', 'سبب آخر', 'Autre']];
export function ReportSheet() {
  const { t, ar } = useT(); const r = useStore((s) => s.report); const [why, setWhy] = useState(''); const [more, setMore] = useState(''); const { busy, run } = useAct(); const close = () => useStore.setState({ report: null });
  useEffect(() => { setWhy(''); setMore(''); }, [r]);
  return <Sheet open={!!r} onClose={close} title={t('ما المشكلة؟', 'Quel est le problème ?')} footer={<Button className="w-full" busy={busy} disabled={!why} onClick={async () => { if (await run(() => rpc('report', { p_type: r!.type, p_id: r!.id, p_reason: why, p_details: more }), t('وصل بلاغك إلى فريق الإشراف', 'Signalement transmis à la modération'))) close(); }}>{t('إرسال البلاغ', 'Envoyer le signalement')}</Button>}>
    <p className="mb-2 text-sm text-muted">{r?.type === 'message' ? t('يطّلع المشرفون على هذه الرسالة وحدها، لا على محادثتك.', 'La modération ne verra que ce message, pas votre conversation.') : t('لن يعرف صاحب المحتوى من أبلغ عنه.', 'L’auteur ne saura pas qui a signalé.')}</p>
    <Choice value={why} onChange={setWhy} options={REASONS.map(([k, a, f]) => [k, ar ? a : f])} />{why && <Area label={t('تفاصيل تساعدنا (اختياري)', 'Précisions (facultatif)')} rows={3} max={500} value={more} onChange={(e) => setMore(e.target.value)} />}
  </Sheet>;
}
