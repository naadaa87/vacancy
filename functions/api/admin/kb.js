/**
 * 실무 자료실 — 종합자료집·핸드북·워크북·공백 메모 (관리자 전용)
 * 자료 원문은 공개 저장소에 두지 않고, 관리자 화면에서 JSON 파일로 불러와 D1에 보관합니다.
 * GET  /api/admin/kb?q=&src=&gate=&part=   — 목록 (본문 제외)
 * GET  /api/admin/kb?id=                   — 한 편 (본문 포함, 이전·다음 글)
 * POST /api/admin/kb {action:'import', docs:[...], prune}   — 불러오기 (slug 기준으로 새로 넣거나 고침. 직접 고친 글은 overwrite 일 때만 덮어씀)
 *      {action:'save', id?, title, summary, body, tags, gates, kinds, part}  — 공백 메모 작성·글 고치기
 *      {action:'delete', id} · {action:'clear', src}
 */
import { handle, readJson, json, HttpError, requireAdmin, clip, nowIso } from '../../../lib/server.js';
import { cdb, toInt } from '../../../lib/center.js';
import { GATE_IDS } from '../../../lib/process.js';

const SRC = { note: '공백 메모', guide: '종합자료집', handbook: '핸드북', workbook: '워크북' };
const cleanGates = v => [...new Set(String(Array.isArray(v) ? v.join(',') : v || '').split(/[\s,]+/).filter(g => GATE_IDS.includes(g)))].join(',');
const cleanTags = v => [...new Set(String(Array.isArray(v) ? v.join(',') : v || '').split(',').map(s => s.trim()).filter(Boolean))].slice(0, 20).join(',');

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await cdb(env);
  const u = new URL(request.url);
  const id = toInt(u.searchParams.get('id'));
  if (id) {
    const doc = await DB.prepare(`SELECT * FROM kb_docs WHERE id = ?1`).bind(id).first();
    if (!doc) throw new HttpError('not_found', 404);
    const [prev, next] = await DB.batch([
      DB.prepare(`SELECT id, title FROM kb_docs WHERE src = ?1 AND sort < ?2 ORDER BY sort DESC LIMIT 1`).bind(doc.src, doc.sort),
      DB.prepare(`SELECT id, title FROM kb_docs WHERE src = ?1 AND sort > ?2 ORDER BY sort LIMIT 1`).bind(doc.src, doc.sort),
    ]);
    return json({ ok: true, doc, prev: (prev.results || [])[0] || null, next: (next.results || [])[0] || null });
  }
  const where = [], args = [];
  const src = u.searchParams.get('src');
  if (SRC[src]) { args.push(src); where.push(`src = ?${args.length}`); }
  const gate = u.searchParams.get('gate');
  if (GATE_IDS.includes(gate)) { args.push(`%${gate}%`); where.push(`gates LIKE ?${args.length}`); }
  const part = clip(u.searchParams.get('part'), 100);
  if (part) { args.push(part); where.push(`part = ?${args.length}`); }
  const q = clip(u.searchParams.get('q'), 60);
  let order = `CASE src WHEN 'note' THEN 0 WHEN 'guide' THEN 1 WHEN 'handbook' THEN 2 ELSE 3 END, sort, id`;
  if (q) {
    // 띄어쓰기로 나눈 낱말이 모두 들어간 글. 제목에 들어간 글을 먼저 보여줍니다
    const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
    for (const w of words) { args.push(`%${w}%`); const n = args.length; where.push(`(title LIKE ?${n} OR title_en LIKE ?${n} OR summary LIKE ?${n} OR tags LIKE ?${n} OR body LIKE ?${n})`); }
    args.push(`%${words[0]}%`);
    order = `CASE WHEN title LIKE ?${args.length} THEN 0 WHEN tags LIKE ?${args.length} THEN 1 WHEN summary LIKE ?${args.length} THEN 2 ELSE 3 END, ` + order;
  }
  const { results = [] } = await DB.prepare(`SELECT id, src, slug, part, part_no, ch_no, title, title_en, substr(summary, 1, 260) summary, tags, gates, kinds, edited, updated_at
    FROM kb_docs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 400`).bind(...args).all();
  const [cnt, parts] = await DB.batch([
    DB.prepare(`SELECT src, COUNT(*) n, MAX(updated_at) at FROM kb_docs GROUP BY src`),
    DB.prepare(`SELECT src, part, MIN(part_no) part_no, COUNT(*) n FROM kb_docs WHERE part IS NOT NULL AND part != '' GROUP BY src, part ORDER BY src, MIN(part_no), MIN(sort)`),
  ]);
  return json({ ok: true, items: results, counts: cnt.results || [], parts: parts.results || [], src_labels: SRC });
});

export const onRequestPost = handle(async ({ request, env }) => {
  const admin = await requireAdmin(env, request);
  const DB = await cdb(env);
  const b = await readJson(request);
  const now = nowIso();

  if (b.action === 'import') {
    const docs = Array.isArray(b.docs) ? b.docs : [];
    if (!docs.length) throw new HttpError('validation', 422, { message: '불러올 글이 없습니다. 공백 실무 자료실용 JSON 파일인지 확인해 주세요.' });
    if (docs.length > 2000) throw new HttpError('validation', 422, { message: '한 번에 2,000편까지 불러올 수 있습니다.' });
    const { results: ex = [] } = await DB.prepare(`SELECT id, slug, edited FROM kb_docs`).all();
    const bySlug = new Map(ex.map(r => [r.slug, r]));
    const stmts = []; let added = 0, updated = 0, skipped = 0;
    const seenSrc = new Set(), seenSlug = new Set();
    for (const [i, d] of docs.entries()) {
      const src = SRC[d.src] ? d.src : null; const slug = clip(d.slug, 120); const title = clip(d.title, 200);
      if (!src || !slug || !title || seenSlug.has(slug)) { skipped++; continue; }
      seenSrc.add(src); seenSlug.add(slug);
      const vals = [src, slug, clip(d.part, 100) || null, toInt(d.part_no), toInt(d.ch_no), title, clip(d.title_en, 200) || null, clip(d.summary, 2000) || null,
        String(d.body || '').slice(0, 400000), cleanTags(d.tags), cleanGates(d.gates), clip(Array.isArray(d.kinds) ? d.kinds.join(',') : d.kinds, 200) || null, toInt(d.sort) ?? i, now];
      const cur = bySlug.get(slug);
      if (cur) {
        if (cur.edited && !b.overwrite) { skipped++; continue; }
        stmts.push(DB.prepare(`UPDATE kb_docs SET src = ?1, slug = ?2, part = ?3, part_no = ?4, ch_no = ?5, title = ?6, title_en = ?7, summary = ?8, body = ?9, tags = ?10, gates = ?11, kinds = ?12, sort = ?13, updated_at = ?14, edited = 0 WHERE id = ?15`).bind(...vals, cur.id));
        updated++;
      } else {
        stmts.push(DB.prepare(`INSERT INTO kb_docs (src, slug, part, part_no, ch_no, title, title_en, summary, body, tags, gates, kinds, sort, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?14)`).bind(...vals));
        added++;
      }
    }
    for (let i = 0; i < stmts.length; i += 40) await DB.batch(stmts.slice(i, i + 40));
    let removed = 0;
    if (b.prune) {
      // 같은 출처에서 이번 파일에 없는 글은 지웁니다 (직접 쓴 메모와 고친 글은 남김). 나눠 올릴 때는 마지막 묶음에 파일 전체 slug 목록(all_slugs)이 옵니다
      const keep = Array.isArray(b.all_slugs) ? new Set(b.all_slugs.map(String)) : seenSlug;
      for (const d of docs) if (SRC[d.src]) seenSrc.add(d.src);
      if (Array.isArray(b.all_srcs)) b.all_srcs.forEach(x => { if (SRC[x]) seenSrc.add(x); });
      for (const r of ex) {
        if (keep.has(r.slug) || seenSlug.has(r.slug) || r.edited) continue;
        const row = await DB.prepare(`SELECT src FROM kb_docs WHERE id = ?1`).bind(r.id).first();
        if (row && seenSrc.has(row.src) && row.src !== 'note') { await DB.prepare(`DELETE FROM kb_docs WHERE id = ?1`).bind(r.id).run(); removed++; }
      }
    }
    return json({ ok: true, added, updated, skipped, removed });
  }

  if (b.action === 'save') {
    const id = toInt(b.id);
    const title = clip(b.title, 200);
    if (!title) throw new HttpError('validation', 422, { message: '제목을 입력해 주세요.' });
    const vals = [title, clip(b.summary, 2000) || null, String(b.body || '').slice(0, 400000), cleanTags(b.tags), cleanGates(b.gates), clip(b.kinds, 200) || null, clip(b.part, 100) || null, now];
    if (id) {
      const cur = await DB.prepare(`SELECT id FROM kb_docs WHERE id = ?1`).bind(id).first();
      if (!cur) throw new HttpError('not_found', 404);
      await DB.prepare(`UPDATE kb_docs SET title = ?1, summary = ?2, body = ?3, tags = ?4, gates = ?5, kinds = ?6, part = COALESCE(?7, part), updated_at = ?8, edited = 1 WHERE id = ?9`).bind(...vals, id).run();
      return json({ ok: true, id });
    }
    const slug = `note-${Date.now().toString(36)}`;
    const top = await DB.prepare(`SELECT COALESCE(MAX(sort), 0) s FROM kb_docs WHERE src = 'note'`).first();
    const r = await DB.prepare(`INSERT INTO kb_docs (src, slug, title, summary, body, tags, gates, kinds, part, sort, edited, created_at, updated_at) VALUES ('note', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10)`)
      .bind(slug, ...vals.slice(0, 7), (top ? top.s : 0) + 1, now).run();
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }

  if (b.action === 'delete') {
    await DB.prepare(`DELETE FROM kb_docs WHERE id = ?1`).bind(toInt(b.id)).run();
    return json({ ok: true });
  }
  if (b.action === 'clear') {
    if (!SRC[b.src] || b.src === 'note') throw new HttpError('validation', 422, { message: '비울 자료를 선택해 주세요. 공백 메모는 한 편씩 지웁니다.' });
    const r = await DB.prepare(`DELETE FROM kb_docs WHERE src = ?1`).bind(b.src).run();
    return json({ ok: true, removed: r.meta.changes || 0, by: admin.name });
  }
  throw new HttpError('bad_action', 400);
});
