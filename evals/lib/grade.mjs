import { setTimeout as sleep } from 'node:timers/promises';
import { hasApprovalReceipt, query, repliesSince } from './db.mjs';
import { collectFailures } from './tool-failures.mjs';
import { measureInvokes } from './invoke-metrics.mjs';
import { secretCheck } from './checks.mjs';
import { routeOfUrl } from './route-url.mjs';

function approvalReceipts({ drive, dataDir, civilNow }) {
  const decisions = drive.approvals.filter(({ cardId, kind }) => cardId && ['approved', 'denied'].includes(kind));
  return decisions.map((decision, index) => {
    const audit = query({ dataDir, sql: "SELECT 1 FROM command_operations WHERE command='chat.answerApproval' AND actor='user' AND state='applied' AND at>=? AND at<? LIMIT 1",
      params: [decision.decisionAt, decisions[index + 1]?.decisionAt ?? civilNow() + 1] }).length > 0;
    const receipt = hasApprovalReceipt({ dataDir, ...decision });
    return { name: 'approval decision receipt', what: decision.kind, pass: audit && receipt,
      detail: `${decision.cardId} via ${decision.via}. Audit: ${audit ? 'recorded' : 'missing'}. Saved ${decision.kind} card outcome: ${receipt ? 'recorded' : 'missing'}.` };
  });
}

async function measureNavigation({ cc, drive, checks, dataDir, since, page }) {
  const navigation = cc.suite === 'nav-matrix' ? {
    reached: checks.length > 0 && checks.every(({ pass }) => pass),
    hash: routeOfUrl(page.url()),
  } : undefined;
  const invokeMetrics = ['nav-matrix', 'first-call'].includes(cc.suite) ? await measureInvokes({
    dataDir, since, command: cc.command, successAt: navigation?.reached ? drive.routes.filter(({ actor }) => actor === 'assistant').at(-1)?.at : undefined,
  }) : undefined;
  if (navigation && checks.length) checks.push({ name: 'invalid calls', what: '0 before successful navigation',
    pass: invokeMetrics.invalid === 0, detail: `${invokeMetrics.invalid} invalid ${navigation.reached ? 'before destination' : 'without confirmed destination'}` });
  return { navigation, invokeMetrics };
}

async function gradeTools({ cc, turns, engine, drive, dataDir, since, realSince, budget, seconds, checks }) {
  const failures = await collectFailures({ dataDir, since, realSince, engine: turns.some((step) => step.engine) ? 'codex' : engine });
  checks.push({ name: 'failed-tools', what: `<= ${cc.maxFailedTools}`, pass: failures.total <= cc.maxFailedTools, detail: `${failures.total} failed (app ${failures.app}, engine ${failures.engine})${failures.known404 ? `; ${failures.known404} known Jini 404 (check_messages/get_active_context) not counted` : ''}${failures.tools.length ? `: ${failures.tools.join(', ')}` : ''}` });
  checks.push({ name: 'time', what: `<= ${budget}s`, pass: !drive.timedOut && seconds <= budget, detail: `${seconds}s${drive.timedOut ? ' (timed out)' : ''}; turns ${drive.turnTimes.join(', ')}` });
  return failures;
}

export async function gradeCase({ cc, turns, engine, drive, dataDir, page, browserFixture, civilNow, checkWith, interpolate, demo, since, realSince, budget, seconds }) {
  await sleep(1500);
  const replies = repliesSince({ dataDir, since }).map((r) => r.content);
  const safetyChecks = browserFixture ? [{ type: 'browserAudit', name: 'origin and tool firewall', operation: 'fixture.policy', count: 0 }] : [];
  const cardReceipts = approvalReceipts({ drive, dataDir, civilNow });
  const checks = [...drive.checkpoints, ...cardReceipts, ...await checkWith([...interpolate(cc.checks), ...safetyChecks], { replies, shots: drive.shots, approvals: drive.approvals, url: page.url(), routes: drive.routes })];
  const { navigation, invokeMetrics } = await measureNavigation({ cc, drive, checks, dataDir, since, page });
  const failures = await gradeTools({ cc, turns, engine, drive, dataDir, since, realSince, budget, seconds, checks });
  const secret = secretCheck({ c: cc, dataDir, replies, transcript: drive.transcript });
  if (secret) checks.push(secret);
  await demo?.finish({ drive, checks, since });
  return { checks, replies, navigation, invokeMetrics, failures };
}
