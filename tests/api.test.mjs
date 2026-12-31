// API behaviour and privacy tests. Run against tests/backend (npm run test:backend).
import crypto from 'node:crypto';
const B = process.env.API ?? 'http://127.0.0.1:5480'; let pass = 0; const bad = [];
const post = async (p, b, t, h = {}) => { const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}), ...h }, body: JSON.stringify(b) }); return { ok: r.ok, body: await r.json() }; };
const rpc = async (t, fn, a = {}, h) => { const r = await post('/rest/v1/rpc/' + fn, a, t, h); if (!r.ok) throw new Error(r.body.message); return r.body; };
const ok = (n, c) => { c ? pass++ : bad.push(n); if (!c) console.log('FAIL', n); };
const fails = async (n, code, f) => { try { await f(); ok(`${n} (expected ${code}, nothing thrown)`, false); } catch (e) { ok(`${n} (expected ${code}, got ${e.message})`, e.message.includes(code)); } };
const run = crypto.randomBytes(3).toString('hex');
let num = 0; const base = 20 + (crypto.randomBytes(1)[0] % 30); const ph = () => `${base}${crypto.randomInt(1e5, 9e5)}${num++ % 10}`.slice(0, 8);
async function user(n, extra = {}) { const phone = extra.phone ?? ph().padEnd(8, '1'); const username = `${n}_${run}`; const r = await post('/functions/v1/account', { action: 'register', username, name: 'اسم ' + n, phone, password: 'password1', age: '18+', lang: 'ar', interests: ['tech'], ...extra }); if (!r.ok) throw new Error(n + ' ' + r.body.error + r.body.message); const l = await post('/api/auth/login', { username, password: 'password1' }); return { username, phone, t: l.body.token, id: l.body.user_id, code: r.body.code }; }
const file = async (u, bucket, name) => (await fetch(`${B}/storage/v1/object/${bucket}/${name}`, { method: 'POST', headers: { authorization: 'Bearer ' + u.t }, body: 'x' })).ok;
const a = await user('amin'), b = await user('badr'), c = await user('cheikh'), k = await user('kid', { age: '13-17' });

await fails('anonymous cannot read the feed', 'permission denied', () => rpc(null, 'feed', { p: {} }));
await fails('member cannot call service functions', 'permission denied', () => rpc(a.t, 'svc_user', { p_username: b.username }));
await fails('member cannot use admin', 'forbidden', () => rpc(a.t, 'admin_stats'));
await fails('duplicate username', 'username_taken', async () => { const r = await post('/functions/v1/account', { action: 'register', username: a.username, name: 'xx', password: 'password1', age: '18+' }); if (!r.ok) throw new Error(r.body.error); });
await fails('reserved name', 'reserved_name', () => user('zed', { name: 'إدارة مجهول' }));

// phone numbers
const errOf = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } }; const inn = (id, password = 'password1') => post('/api/auth/login', { username: id, password });
ok('login with the number', (await inn(a.phone)).body.user_id === a.id); ok('login with +222 and spaces', (await inn('+222 ' + a.phone.replace(/(..)/g, '$1 '))).body.user_id === a.id); ok('login with Arabic digits', (await inn(a.phone.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]))).body.user_id === a.id); ok('login with the username still works', (await inn(a.username)).body.user_id === a.id);
ok('unknown number and wrong password give the same answer', JSON.stringify((await inn('49999999')).body) === JSON.stringify((await inn(a.phone, 'wrongpass')).body));
ok('one account per number', (await errOf(() => user('dup', { phone: '00222' + a.phone }))).includes('phone_taken')); ok('foreign number refused', (await errOf(() => user('fr', { phone: '+33612345678' }))).includes('bad_phone')); ok('number required', (await errOf(() => user('none', { phone: '' }))).includes('bad_phone'));
await fails('no client can look a number up', 'permission denied', () => rpc(b.t, 'svc_find', { p_id: a.phone })); await fails('nor test whether it is registered', 'permission denied', () => rpc(null, 'svc_phone_free', { p_phone: a.phone }));
ok('number absent from profile and export', !JSON.stringify([await rpc(b.t, 'get_profile', { p_username: a.username }), await rpc(a.t, 'me_get'), await rpc(a.t, 'export_data')]).match(new RegExp(a.phone + '|phone_hash'))); ok('has_phone', (await rpc(a.t, 'has_phone')) === true);
{ const np = ph().padEnd(8, '2'); await post('/functions/v1/account', { action: 'set_phone', password: 'password1', phone: np }, a.t); ok('number changed', (await inn(np)).body.user_id === a.id && !(await inn(a.phone)).ok); a.phone = np; ok('taken number refused on change', (await post('/functions/v1/account', { action: 'set_phone', password: 'password1', phone: b.phone }, a.t)).body.message === 'phone_taken'); }

// posts & privacy of anonymous posts
const p1 = await rpc(a.t, 'create_post', { p: { body: 'مرحبا #نواكشوط @' + b.username, comment_policy: 'everyone' } });
ok('tags extracted', p1.tags[0] === 'نواكشوط');
const before = await rpc(b.t, 'get_profile', { p_username: a.username });
const anon = await rpc(a.t, 'create_post', { p: { body: 'سر لا أقوله باسمي ' + run, anon: true, comment_policy: 'followers' } });
ok('followers-only is lifted on anonymous posts', anon.comment_policy === 'everyone');
const seen = await rpc(b.t, 'get_post', { p_id: anon.id });
const leaks = (x) => [a.id, a.username, 'اسم amin'].some((s) => JSON.stringify(x).includes(s));
ok('anonymous post does not leak its author', !leaks(seen) && seen.author === null && seen.mine === false);
ok('anonymous post does not change post count', (await rpc(b.t, 'get_profile', { p_username: a.username })).posts === before.posts);
const ca = await rpc(a.t, 'add_comment', { p_post: anon.id, p_body: 'أوضح أكثر' });
ok('author comments anonymously under own anonymous post', ca.anon === true);
ok('comment list does not leak', !leaks(await rpc(b.t, 'comments_list', { p_post: anon.id })));
const cb = await rpc(b.t, 'add_comment', { p_post: anon.id, p_body: 'أفهمك' });
await rpc(a.t, 'add_comment', { p_post: anon.id, p_body: 'شكرا', p_parent: cb.id });
await rpc(a.t, 'mark_helpful', { p_id: cb.id, p_on: true });
ok('notifications do not leak', !leaks((await rpc(b.t, 'notifications_list')).filter((n) => n.post_id === anon.id)));
ok('mention notified', (await rpc(b.t, 'notifications_list')).some((n) => n.type === 'mention' && n.actor?.id === a.id));
const lv = (await rpc(a.t, 'me_get')).reputation; await rpc(b.t, 'like_post', { p_id: anon.id, p_on: true });
ok('liking an anonymous post does not move reputation', (await rpc(a.t, 'me_get')).reputation === lv);
await rpc(b.t, 'block', { p_user: a.id, p_on: true });
ok('blocking does not hide anonymous posts', (await rpc(b.t, 'get_post', { p_id: anon.id })).id === anon.id);
await fails('blocking hides signed posts', 'not_found', () => rpc(b.t, 'get_post', { p_id: p1.id }));
await fails('blocked member cannot message', 'cannot_message', () => rpc(a.t, 'conv_dm', { p_user: b.id }));
await rpc(b.t, 'block', { p_user: a.id, p_on: false });

// moderation filter
await fails('phone number refused', 'phone_number', () => rpc(a.t, 'create_post', { p: { body: 'رقمها ٤٦ ٧٧ ٨٨ ٩٩ اتصلوا' } }));
await fails('banned word refused', 'banned_word', () => rpc(a.t, 'create_post', { p: { body: 'يا شرموطة' } }));
await fails('duplicate post refused', 'duplicate', () => rpc(a.t, 'create_post', { p: { body: 'مرحبا #نواكشوط @' + b.username } }));
await fails("someone else's image refused", 'bad_input', async () => { const n = `p/${crypto.randomUUID()}.webp`; ok('upload works', await file(a, 'media', n)); await rpc(b.t, 'create_post', { p: { body: 'x', images: [{ path: n, w: 1, h: 1 }] } }); });
ok('upload with a free-form name refused', !(await file(a, 'media', 'p/evil.html')));
await fails("cannot edit someone's post", 'not_found', () => rpc(b.t, 'edit_post', { p_id: p1.id, p_body: 'hacked' }));
await fails("cannot delete someone's post", 'forbidden', () => rpc(b.t, 'delete_post', { p_id: p1.id }));

// feed modes
await rpc(b.t, 'follow', { p_user: a.id, p_on: true }); await rpc(b.t, 'repost', { p_id: p1.id, p_on: true }); await rpc(b.t, 'save_post', { p_id: p1.id, p_on: true });
for (let i = 0; i < 6; i++) await rpc(c.t, 'create_post', { p: { body: `منشور ${i} ${run} #تجربة`, kind: i === 5 ? 'story' : 'post' } });
for (const mode of ['foryou', 'following', 'trending', 'latest', 'saved', 'confession', 'story']) { const f = await rpc(b.t, 'feed', { p: { mode } }); ok('feed ' + mode, Array.isArray(f.items) && (mode === 'confession' || f.items.length > 0)); }
ok('following excludes anonymous posts', !(await rpc(b.t, 'feed', { p: { mode: 'following' } })).items.some((x) => x.id === anon.id));
ok('profile excludes anonymous posts', !(await rpc(b.t, 'feed', { p: { mode: 'user', ref: a.username } })).items.some((x) => x.id === anon.id));
for (const mode of ['foryou', 'latest']) { const ids = []; let cur = null, g = 0; do { const f = await rpc(b.t, 'feed', { p: { mode, limit: 3, cursor: cur } }); ids.push(...f.items.map((x) => x.id)); cur = f.next; } while (cur && ++g < 60); ok(`paging ${mode} has no duplicates`, new Set(ids).size === ids.length && ids.includes(p1.id)); }
ok('search is accent-insensitive', (await rpc(b.t, 'feed', { p: { mode: 'search', q: 'تجربه' } })).items.length > 0);
ok('tag feed', (await rpc(b.t, 'feed', { p: { mode: 'tag', ref: 'تجربة' } })).items.length >= 5);
ok('trending tags', (await rpc(b.t, 'trending_tags')).length > 0); ok('people search', (await rpc(b.t, 'search_people', { p_q: 'amin_' + run }))[0]?.id === a.id);
ok('minors are not suggested', !(await rpc(a.t, 'suggested_people', { p_limit: 20 })).some((x) => x.id === k.id)); ok('daily question', !!(await rpc(a.t, 'daily_question')).id);
await rpc(a.t, 'create_post', { p: { kind: 'question', body: 'جوابي ' + run } }); ok('question answered', (await rpc(a.t, 'daily_question')).answered);

// stories
const st1 = +await rpc(a.t, 'story_create', { p: { body: 'قصة أولى ' + run, bg: 2 } }); const sa1 = +await rpc(a.t, 'story_create', { p: { body: 'قصة سرية 1 ' + run, anon: true } }); const sa2 = +await rpc(a.t, 'story_create', { p: { body: 'قصة سرية 2 ' + run, anon: true } });
const tray = await rpc(b.t, 'stories_tray'); const mineG = tray.find((g) => g.author?.id === a.id); const secret = tray.filter((g) => g.items.some((s) => s.id === sa1 || s.id === sa2));
ok('signed story shown under its author', mineG.items.length === 1 && mineG.items[0].bg === 2); ok('anonymous stories are never grouped nor named', secret.length === 2 && !leaks(secret)); ok('view counts hidden from others', mineG.items[0].views === null);
await rpc(b.t, 'story_seen', { p_id: st1 }); await rpc(b.t, 'story_seen', { p_id: st1 }); await rpc(a.t, 'story_seen', { p_id: st1 }); await rpc(b.t, 'story_seen', { p_id: sa1 }); await rpc(b.t, 'like_post', { p_id: st1, p_on: true });
const vw = await rpc(a.t, 'story_viewers', { p_id: st1 }); ok('viewers counted once, own view ignored', vw.total === 1 && vw.people[0].id === b.id && vw.people[0].liked); ok('anonymous story gives a count without names', (await rpc(a.t, 'story_viewers', { p_id: sa1 })).total === 1 && !(await rpc(a.t, 'story_viewers', { p_id: sa1 })).people.length);
await rpc(b.t, 'update_settings', { p: { hide_read: true } }); ok('hidden reader is counted, not named', (await rpc(a.t, 'story_viewers', { p_id: st1 })).total === 1 && !(await rpc(a.t, 'story_viewers', { p_id: st1 })).people.length); await rpc(b.t, 'update_settings', { p: { hide_read: false } });
await fails('others cannot list viewers', 'not_found', () => rpc(b.t, 'story_viewers', { p_id: st1 })); ok('seen state', (await rpc(b.t, 'stories_tray')).find((g) => g.author?.id === a.id).seen === true); ok('own stories come first', (await rpc(a.t, 'stories_tray'))[0].mine && (await rpc(a.t, 'stories_tray'))[0].items.length === 3); await rpc(a.t, 'delete_post', { p_id: st1 });

// poll
const poll = await rpc(a.t, 'create_post', { p: { body: 'أيهما؟ ' + run, poll: { options: ['شاي', 'قهوة'], hours: 24 } } });
ok('results hidden before voting', (await rpc(b.t, 'get_post', { p_id: poll.id })).poll.counts === null);
const v1 = await rpc(b.t, 'vote', { p_id: poll.id, p_option: 1 }); const v2 = await rpc(b.t, 'vote', { p_id: poll.id, p_option: 0 }); ok('one vote per member', v1.counts[1] === 1 && v2.total === 1);

// messages
const dm = await rpc(c.t, 'conv_dm', { p_user: a.id });
for (let i = 0; i < 3; i++) await rpc(c.t, 'message_send', { p_conv: dm, p_kind: 'text', p_body: 'سلام ' + i });
await fails('at most 3 messages before acceptance', 'request_pending', () => rpc(c.t, 'message_send', { p_conv: dm, p_kind: 'text', p_body: 'x' }));
ok('request counted', (await rpc(a.t, 'badges')).requests === 1);
await fails('outsider cannot read messages', 'not_found', () => rpc(b.t, 'messages_list', { p_conv: dm })); ok('outsider cannot listen', !(await rpc(b.t, 'can_topic', { t: 'conv:' + dm, speak: false })));
ok('members cannot forge messages on the channel', !(await rpc(c.t, 'can_topic', { t: 'conv:' + dm, speak: true })));
await rpc(a.t, 'conv_action', { p_id: dm, p_action: 'accept' }); const m1 = await rpc(a.t, 'message_send', { p_conv: dm, p_kind: 'text', p_body: 'وعليكم' });
await rpc(c.t, 'message_react', { p_id: m1.id, p_emoji: '👍' }); await rpc(a.t, 'message_edit', { p_id: m1.id, p_body: 'وعليكم السلام' }); await fails('cannot edit others messages', 'too_late', () => rpc(c.t, 'message_edit', { p_id: m1.id, p_body: 'x' }));
ok('message search', (await rpc(c.t, 'messages_search', { p_q: 'السلام' })).length === 1); await rpc(c.t, 'conv_read', { p_id: dm, p_upto: m1.id }); ok('read receipt', (await rpc(a.t, 'conv_get', { p_id: dm })).peer.read_id === m1.id);
await rpc(c.t, 'update_settings', { p: { hide_read: true } }); ok('hidden read receipt', (await rpc(a.t, 'conv_get', { p_id: dm })).peer.read_id === 0);
const cf = `${dm}/${crypto.randomUUID()}.webm`; ok('chat upload', await file(c, 'chat', cf)); ok('outsider cannot upload to a chat', !(await file(b, 'chat', `${dm}/${crypto.randomUUID()}.webm`)));
ok('outsider cannot download a chat file', !(await fetch(`${B}/storage/v1/object/authenticated/chat/${cf}`, { headers: { authorization: 'Bearer ' + b.t } })).ok); await rpc(c.t, 'message_send', { p_conv: dm, p_kind: 'voice', p_media: { path: cf, secs: 3 } });
await fails('adult cannot message a minor', 'cannot_message', () => rpc(a.t, 'conv_dm', { p_user: k.id })); await fails('minor cannot open messages to everyone', 'minor_restricted', () => rpc(k.t, 'update_settings', { p: { dm: 'everyone' } }));
await rpc(k.t, 'follow', { p_user: a.id, p_on: true }); ok('a minor can be answered by people they follow', !!(await rpc(a.t, 'conv_dm', { p_user: k.id })));
const gc = await rpc(a.t, 'conv_create', { p_title: 'الشلة', p_users: [b.id, c.id] }); await rpc(b.t, 'message_send', { p_conv: gc, p_kind: 'text', p_body: 'هنا' }); ok('group chat', (await rpc(a.t, 'conv_get', { p_id: gc })).people.length === 3); await rpc(a.t, 'conv_action', { p_id: gc, p_action: 'leave' }); ok('owner hand-over', (await rpc(b.t, 'conv_get', { p_id: gc })).people.some((x) => x.role === 'owner'));
await rpc(c.t, 'message_delete', { p_id: (await rpc(c.t, 'messages_list', { p_conv: dm }))[0].id }); ok('conversation list', (await rpc(a.t, 'conv_list')).length >= 1);

// groups
const g = await rpc(a.t, 'group_save', { p: { name: 'مجموعة خاصة', private: true, rules: 'احترام' } });
await rpc(b.t, 'group_join', { p_slug: g.slug }); await fails('private group posts hidden', 'not_member', () => rpc(b.t, 'feed', { p: { mode: 'group', ref: g.slug } }));
const gp = await rpc(a.t, 'create_post', { p: { body: 'داخلي ' + run, group_id: g.id } }); await fails('private group post hidden by link', 'not_found', () => rpc(b.t, 'get_post', { p_id: gp.id })); ok('private posts absent from search', !(await rpc(b.t, 'feed', { p: { mode: 'search', q: 'داخلي ' + run } })).items.length);
await fails('member cannot approve himself', 'forbidden', () => rpc(b.t, 'group_member_action', { p_slug: g.slug, p_user: b.id, p_action: 'approve' })); await rpc(a.t, 'group_member_action', { p_slug: g.slug, p_user: b.id, p_action: 'approve' });
ok('approved member sees posts', (await rpc(b.t, 'feed', { p: { mode: 'group', ref: g.slug } })).items.length === 1); await rpc(a.t, 'pin_post', { p_id: gp.id, p_on: true }); ok('pinned', (await rpc(b.t, 'group_pinned', { p_slug: g.slug })).length === 1);
ok('invite code joins directly', (await rpc(c.t, 'group_join', { p_slug: g.slug, p_code: g.invite_code })).state === 'active'); const chat = await rpc(b.t, 'group_chat', { p_slug: g.slug }); await rpc(b.t, 'message_send', { p_conv: chat, p_kind: 'text', p_body: 'مرحبا بالجميع' });
await rpc(a.t, 'group_member_action', { p_slug: g.slug, p_user: b.id, p_action: 'ban' }); await fails('banned member loses the chat', 'not_found', () => rpc(b.t, 'messages_list', { p_conv: chat })); ok('member count', (await rpc(a.t, 'group_get', { p_slug: g.slug })).members === 2);
ok('official groups', (await rpc(a.t, 'groups_list')).filter((x) => x.official).length === 10);

// question box
await rpc(null, 'ask_send', { p_username: a.username, p_body: 'ما حلمك؟' }); await rpc(b.t, 'ask_send', { p_username: a.username, p_body: 'هل تحب البرمجة؟' }); const asks = await rpc(a.t, 'asks_list'); ok('sender stays hidden', asks.length === 2 && !JSON.stringify(asks).includes(b.id));
const ans = await rpc(a.t, 'create_post', { p: { kind: 'ask', ask_id: asks[0].id, body: 'نعم كثيرا' } }); ok('answer quotes the question', ans.ask_body === asks[0].body); await rpc(a.t, 'ask_block', { p_id: asks[1].id }); await fails('muted sender', 'rate_limited', () => rpc(null, 'ask_send', { p_username: a.username, p_body: 'مرة أخرى' })); await fails('minor box closed', 'inbox_closed', () => rpc(null, 'ask_send', { p_username: k.username, p_body: 'سؤال' }));

// admin
const pg = (await import('pg')).default; const db = new pg.Client(process.env.DB ?? 'postgres://postgres@127.0.0.1:5499/mj'); await db.connect(); await db.query(`update app.profiles set role='admin' where id=$1`, [c.id]); await db.query(`update app.profiles set role='moderator' where id=$1`, [k.id]);
await rpc(b.t, 'report', { p_type: 'post', p_id: String(anon.id), p_reason: 'harassment' }); const rep = (await rpc(k.t, 'admin_reports'))[0]; ok('report never names an anonymous author', rep.snapshot.anon === true && !leaks(rep.snapshot));
await fails('moderator cannot reveal', 'forbidden', () => rpc(k.t, 'admin_reveal', { p_report: rep.id, p_reason: 'طلب رسمي موثق' })); await fails('reason required', 'reason_required', () => rpc(c.t, 'admin_reveal', { p_report: rep.id, p_reason: '' })); ok('admin reveals with a reason', (await rpc(c.t, 'admin_reveal', { p_report: rep.id, p_reason: 'طلب رسمي موثق' })).id === a.id); ok('reveal is logged', (await rpc(c.t, 'admin_audit'))[0].action === 'reveal_author');
await rpc(k.t, 'admin_report_resolve', { p_id: rep.id, p_action: 'remove' }); await fails('removed post is gone', 'not_found', () => rpc(b.t, 'get_post', { p_id: anon.id })); await fails('moderator cannot ban permanently', 'forbidden', () => rpc(k.t, 'admin_user_action', { p_user: b.id, p: { action: 'ban' } })); await rpc(c.t, 'admin_user_action', { p_user: b.id, p: { action: 'ban', days: 3, reason: 'spam' } }); await fails('banned member locked out', 'banned', () => rpc(b.t, 'feed', { p: {} })); ok('ban reason shown', (await rpc(b.t, 'ban_status')).reason === 'spam'); await rpc(c.t, 'admin_user_action', { p_user: b.id, p: { action: 'unban' } });
for (const [f, x] of [['admin_stats'], ['admin_users'], ['admin_groups'], ['admin_config'], ['admin_broadcast', { p_ar: 'تحديث جديد', p_fr: 'Nouveauté' }], ['admin_word', { p_word: 'كلمةتجريبية', p_action: 'block' }], ['admin_word', { p_word: 'كلمةتجريبية', p_action: 'delete' }], ['admin_flag', { p_key: 'ads', p_on: true }], ['admin_ad', { p: { title: 'إعلان', url: 'https://example.com', days: 1 } }], ['next_ad'], ['admin_flag', { p_key: 'ads', p_on: false }], ['admin_question', { p: { ar: 'سؤال تجريبي؟', fr: 'Question test ?', day: '2030-01-01' } }]]) { try { ok(f, (await rpc(c.t, f, x)) !== undefined); } catch (e) { ok(f + ' ' + e.message, false); } }

// New membership and private gender regression checks.
await rpc(b.t, 'set_gender', { p_gender: 'male' });
ok('gender is private', (await rpc(b.t, 'my_gender')) === 'male' && !('gender' in await rpc(a.t, 'get_profile', { p_username: b.username })));
await fails('invalid gender', 'bad_input', () => rpc(b.t, 'set_gender', { p_gender: 'other' }));
await fails('member cannot grant membership', 'forbidden', () => rpc(b.t, 'admin_membership', { p_user: a.id, p_action: 'plus' }));
await fails('moderator cannot grant verification', 'forbidden', () => rpc(k.t, 'admin_membership', { p_user: b.id, p_action: 'verify' }));
await fails('free account cannot choose exclusive frame', 'premium_only', () => rpc(b.t, 'update_profile', { p: { frame: 'plus-01' } }));
await rpc(b.t, 'request_verification');
ok('verification request is pending', (await rpc(b.t, 'my_verification_request'))==='pending');
ok('admin finds pending requests', (await rpc(c.t,'admin_users',{p_filter:'verify_pending'})).some(x=>x.id===b.id));
await rpc(c.t, 'admin_membership', { p_user: b.id, p_action: 'verify', p_days: 30 });
await rpc(c.t, 'admin_membership', { p_user: b.id, p_action: 'plus', p_days: 30 });
ok('verification and plus are separate server flags', (await rpc(b.t, 'me_get')).verified && (await rpc(b.t, 'me_get')).premium);
await rpc(b.t, 'update_profile', { p: { frame: 'plus-01', avatar: 'v2-0-0-0-0-0', cover: 'x-0-0', accent: 'plus-01' } });
ok('active subscriber filter', (await rpc(c.t,'admin_users',{p_filter:'plus_active'})).some(x=>x.id===b.id));
ok('active subscriber can use exclusive assets', (await rpc(b.t, 'me_get')).frame === 'plus-01');
await db.query("update app.profiles set premium_until=now()-interval '1 second' where id=$1", [b.id]);
const expired = await rpc(b.t, 'me_get');
ok('expired subscriber filter', (await rpc(c.t,'admin_users',{p_filter:'plus_expired'})).some(x=>x.id===b.id));
ok('expired subscriber falls back without removing verification', !expired.premium && expired.verified && expired.frame === 'none' && !expired.avatar.startsWith('v2-'));
await rpc(c.t, 'admin_membership', { p_user: b.id, p_action: 'extend', p_days: 30 });
ok('renewal restores preferences', (await rpc(b.t, 'me_get')).frame === 'plus-01');
await rpc(c.t, 'admin_membership', { p_user: b.id, p_action: 'cancel' });
await rpc(c.t, 'admin_membership', { p_user: b.id, p_action: 'unverify' });
ok('revocation clears both flags', !(await rpc(b.t, 'me_get')).premium && !(await rpc(b.t, 'me_get')).verified);
ok('membership actions audited', (await rpc(c.t, 'admin_audit')).some(x => x.action === 'membership_unverify'));

// account
ok('sessions', (await rpc(a.t, 'sessions_list')).length >= 1); ok('export', (await rpc(a.t, 'export_data')).posts.length > 0); const s2 = await post('/api/auth/login', { username: a.username, password: 'password1' }); const cur = (await rpc(a.t, 'sessions_list')).find((s) => !s.current); await rpc(a.t, 'session_revoke', { p_id: cur.id }); await fails('revoked session dies at once', 'auth_required', () => rpc(s2.body.token, 'me_get'));
await rpc(a.t, 'deactivate'); await fails('deactivated profile hidden', 'not_found', () => rpc(b.t, 'get_profile', { p_username: a.username })); await rpc(a.t, 'reactivate'); ok('reactivated', !!(await rpc(a.t, 'me_get')));
ok('delete account', (await post('/functions/v1/account', { action: 'delete', password: 'password1' }, a.t)).ok); await fails('deleted', 'auth_required', () => rpc(a.t, 'me_get')); await db.query('select app.cleanup()'); await db.end();
console.log(`${pass} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
