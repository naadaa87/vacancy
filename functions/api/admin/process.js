/**
 * GET /api/admin/process — 진행 기준 전체 (G0~G8, K0~K6, 필수조건·점수, 결정 권한, 공개 수준, 운영 주기, 양식 8종)
 * 관리자 '진행 기준' 화면과 자료실에서 씁니다.
 */
import { handle, json, requireAdmin } from '../../../lib/server.js';
import { fullDefs } from '../../../lib/process.js';
import { TEMPLATES, KINDS } from '../../../lib/center.js';

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  return json({ ok: true, ...fullDefs(), templates: TEMPLATES, kinds: KINDS });
});
