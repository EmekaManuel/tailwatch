// Things the user does: refresh, attest, verify and manage the watchlist.
import { h, s, api, dateTime, day, shortHash, toast, setBusy, copyButton, copyText, extLink, skeleton } from './ui.js';
import { state, hooks, forgetDetails } from './core.js';
import { openDialog } from './overlay.js';
import { provenance, progressBar, refreshButton } from './shell.js';

/* ---------- refresh ---------- */

let polling = false;
export const isRefreshing = () => polling;

export async function startRefresh() {
  const { app, refresh } = state.data;
  if (refresh.running || polling) return;
  if (!app.canRefresh) return void toast(app.readOnly ? 'This instance is read-only.' : 'Add CG_API_KEY to .env and restart to refresh.', 'info');
  try {
    state.data.refresh = (await api('/api/refresh', { method: 'POST' })).refresh;
    paintProgress();
    follow();
  } catch (err) {
    if (err.status === 409) return follow();
    // 429 is the app's own cooldown: a note, not a failure.
    if (err.status === 429) toast(err.message, 'info');
    else toast(`Refresh did not start. ${err.message}`, 'error', { action: { label: 'Retry', run: startRefresh } });
  }
}

function paintProgress() {
  document.getElementById('progress')?.replaceWith(progressBar(state.data.refresh));
  document.getElementById('refresh-button')?.replaceWith(refreshButton(startRefresh));
  const badge = document.querySelector('.overview-card .attest');
  if (badge && /attest/i.test(state.data.refresh.stage ?? '')) badge.replaceWith(attestationBadge(state.data.snapshot.attestation, state.data.snapshot.id, { compact: true }));
}

const scores = () => new Map((state.data.snapshot ? [...state.data.snapshot.segments, state.data.snapshot.benchmark] : []).map((g) => [g.key, g.score]));

export async function follow() {
  if (polling) return;
  polling = true;
  const before = scores();
  const previousId = state.data.snapshot?.id ?? null;
  try {
    for (;;) {
      state.data.refresh = (await api('/api/refresh')).refresh;
      paintProgress();
      if (!state.data.refresh.running) break;
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    const { error } = state.data.refresh;
    polling = false;
    await hooks.load({
      beforeRender() {
        const snapshot = state.data.snapshot;
        if (error || !snapshot || snapshot.id === previousId) return;
        state.fresh = snapshot.id;
        state.changed = new Set([...scores()].filter(([key, score]) => before.has(key) && before.get(key) !== score).map(([key]) => key));
      },
    });
    if (error) toast(`Refresh failed. ${error}`, 'error', { action: { label: 'Retry', run: startRefresh } });
    else {
      const { alerts, attestation } = state.data.snapshot;
      toast(`New snapshot: ${alerts.length} alert${alerts.length === 1 ? '' : 's'}${attestation.status === 'attested' ? ', attested on Solana' : ''}.`, 'ok');
    }
  } catch (err) {
    toast(err.message, 'error', { action: { label: 'Reload', run: () => hooks.load() } });
  } finally {
    polling = false;
  }
}

/* ---------- attestation ---------- */

function proofItem(label, value, what) {
  return value && h('span', { class: 'proof-item' }, h('span', { class: 'proof-label' }, label), h('span', { class: 'mono', title: value }, shortHash(value)), copyButton(value, what));
}

/** States: attesting, attested, pending, unattested. */
export function attestationBadge(attestation, snapshotId, { compact = false } = {}) {
  const { app, refresh } = state.data;
  const attesting = state.attesting || (refresh.running && /attest/i.test(refresh.stage ?? ''));
  const status = attesting ? 'attesting' : attestation.status === 'attested' ? 'attested' : attestation.pendingSignature ? 'pending' : 'unattested';
  const signature = attestation.signature ?? attestation.pendingSignature ?? null;
  const cluster = h('span', { class: 'tag' }, attestation.cluster ?? app.cluster);

  const title = {
    attesting: 'Writing to Solana',
    attested: 'Attested on Solana',
    pending: 'Confirmation pending',
    unattested: 'Not attested yet',
  }[status];
  const mark = { attesting: '', attested: '✓', pending: '…', unattested: '○' }[status];
  const verifiable = status === 'attested' || status === 'pending';
  const canAttest = status === 'unattested' && !app.readOnly && app.attestEnabled;

  return h(
    'div',
    { class: `attest ${status} ${compact ? 'compact' : ''}` },
    h('span', { class: 'attest-mark', 'aria-hidden': 'true' }, mark),
    h(
      'div',
      { class: 'attest-text' },
      h('div', { class: 'attest-title' }, status === 'attested' && attestation.explorerUrl ? extLink(attestation.explorerUrl, title, { title: 'Open the transaction in Solana Explorer' }) : h('span', null, title), cluster),
      h(
        'div',
        { class: 'attest-sub' },
        verifiable && [proofItem('tx', signature, 'transaction signature'), proofItem('sha-256', attestation.hash, 'snapshot hash')],
        status === 'unattested' && attestation.needsFunding && app.attester && h('span', { title: attestation.error }, 'The wallet needs devnet SOL. ', extLink('https://faucet.solana.com', 'Faucet'), copyButton(app.attester, 'wallet address')),
        status === 'unattested' && !attestation.needsFunding && h('span', { title: attestation.error ?? '' }, attestation.error ? attestation.error.slice(0, compact ? 80 : 240) : 'This snapshot has not been written to Solana.'),
        status === 'attesting' && h('span', null, 'Sending the memo transaction'),
      ),
    ),
    h(
      'div',
      { class: 'attest-actions' },
      verifiable && h('button', { type: 'button', class: 'verify-button', id: compact ? 'verify-button' : null, onclick: (e) => verify(snapshotId, e.currentTarget) }, h('span', { class: 'btn-label' }, 'Verify')),
      canAttest && h('button', { type: 'button', id: compact ? 'attest-button' : null, onclick: attestNow }, h('span', { class: 'btn-label' }, 'Attest now')),
    ),
  );
}

export async function attestNow(event) {
  if (state.attesting) return;
  setBusy(event.currentTarget, true, 'Sending');
  state.attesting = true;
  await hooks.render();
  try {
    const result = await api('/api/attest', { method: 'POST' });
    const first = result.results[0];
    if (first?.status === 'attested') toast('Snapshot fingerprint written to Solana.', 'ok');
    else toast(first?.error ?? 'Still not attested. Try again shortly.', 'error');
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    state.attesting = false;
    await hooks.load();
  }
}

/* ---------- verify ---------- */

const chunks = (text) => text?.match(/.{1,8}/g) ?? [];

function hashColumn(label, hash, other) {
  const theirs = chunks(other);
  return h(
    'div',
    { class: 'hash-col' },
    h('div', { class: 'hash-col-head' }, h('span', { class: 'label' }, label), hash && copyButton(hash, label.toLowerCase())),
    hash
      ? h('div', { class: 'hash-grid', 'aria-label': hash }, chunks(hash).map((part, i) => h('span', { class: other ? (part === theirs[i] ? 'same' : 'diff') : '', style: { '--i': String(i) }, 'aria-hidden': 'true' }, part)))
      : h('p', { class: 'muted' }, 'No memo was read from the chain.'),
  );
}

const VERDICT = {
  MATCH: { cls: 'match', path: 'M16 33l11 11 22-24' },
  MISMATCH: { cls: 'mismatch', path: 'M21 21l22 22M43 21L21 43' },
  UNATTESTED: { cls: 'unknown', path: 'M19 32h26' },
  ERROR: { cls: 'unknown', path: 'M32 19v16M32 44v1' },
};

function verdictPanel(report) {
  const verdict = VERDICT[report.result] ?? VERDICT.ERROR;
  return h(
    'div',
    { class: `verdict-panel ${verdict.cls}`, id: 'verify-result', role: 'status' },
    s('svg', { viewBox: '0 0 64 64', width: 64, height: 64, 'aria-hidden': 'true' }, s('circle', { cx: 32, cy: 32, r: 29 }), s('path', { d: verdict.path, pathLength: 1 })),
    h('div', null, h('strong', null, report.result), h('p', null, report.reason)),
  );
}

export async function verify(snapshotId, trigger = null) {
  if (trigger) setBusy(trigger, true, 'Verifying');
  const dialog = openDialog('Verifying against Solana', {
    cls: 'verify',
    foot: provenance(state.data.app),
    body: [h('p', { class: 'muted' }, 'Recomputing the fingerprint and reading the memo transaction.'), h('div', { class: 'hash-pair' }, skeleton('block'), skeleton('block'))],
  });
  try {
    const report = await api(`/api/verify/${encodeURIComponent(snapshotId)}`);
    const fact = (label, value) => value && [h('dt', null, label), h('dd', null, value)];
    const command = `npm run verify -- ${report.snapshotId}`;
    dialog.render(
      [
        h('div', { class: 'hash-pair' }, hashColumn('Recomputed now', report.computedHash, report.onchainHash), hashColumn('Memo on Solana', report.onchainHash, report.computedHash)),
        verdictPanel(report),
        h(
          'details',
          { class: 'fold' },
          h('summary', null, 'Transaction details'),
          h(
            'dl',
            { class: 'facts' },
            fact('Snapshot', h('span', { class: 'mono' }, report.snapshotId)),
            fact('Taken', dateTime(report.createdAt)),
            fact('Memo', report.memo && h('code', null, report.memo)),
            fact('Signed by', report.attester && h('code', null, report.attester)),
            fact('Block time', report.blockTime && `${dateTime(report.blockTime)}, ${report.secondsAfterSnapshot}s after the snapshot`),
            fact('Cluster', report.cluster),
          ),
        ),
        h('div', { class: 'row' }, report.explorerUrl && extLink(report.explorerUrl, 'Open in Solana Explorer', { class: 'button primary' }), h('button', { type: 'button', onclick: () => copyText(command) }, 'Copy terminal command')),
      ],
      'Verification',
    );
  } catch (err) {
    dialog.render([h('p', null, err.message), h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => (dialog.close(), verify(snapshotId)) }, 'Retry'))], 'Verification did not finish');
  } finally {
    if (trigger?.isConnected) setBusy(trigger, false, 'Verify');
  }
}

/* ---------- watchlist ---------- */

export async function saveWatch(key, note) {
  await api('/api/watch', { method: 'POST', body: { key, note } });
  forgetDetails();
  await hooks.load();
}

export async function unwatch(key) {
  try {
    await api(`/api/watch?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
    toast('Removed from the watchlist.', 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
  forgetDetails();
  await hooks.load();
}

export function noteDialog(segment, watch) {
  const input = h('textarea', { id: 'watch-note', rows: 4, maxlength: 500, placeholder: 'What are you checking, and why? (optional)', 'aria-label': 'Investigation note' });
  input.value = watch?.note ?? '';
  const problem = h('p', { class: 'form-error', role: 'alert' });
  const save = async () => {
    setBusy(submit, true, 'Saving');
    problem.textContent = '';
    try {
      await saveWatch(segment.key, input.value);
      dialog.close();
      toast(watch ? 'Note saved.' : `${segment.name} marked as investigating.`, 'ok');
    } catch (err) {
      setBusy(submit, false, 'Save');
      problem.textContent = `Not saved. ${err.message}`;
    }
  };
  const submit = h('button', { type: 'button', class: 'primary', id: 'watch-save', onclick: save }, h('span', { class: 'btn-label' }, 'Save'));
  input.addEventListener('keydown', (e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && save());
  const dialog = openDialog(watch ? `Note on ${segment.name}` : `Mark ${segment.name} as investigating`, {
    cls: 'note',
    foot: provenance(state.data.app),
    body: [
      !watch && h('p', { class: 'muted' }, `Today’s score of ${segment.score} becomes the baseline, so later snapshots show whether the segment recovers.`),
      input,
      problem,
      h('div', { class: 'row end' }, h('button', { type: 'button', class: 'ghost', onclick: () => dialog.close() }, 'Cancel'), submit),
    ],
  });
  input.focus();
}

/** Stopping throws the baseline away, so it asks first. */
export function confirmUnwatch(watch) {
  const dialog = openDialog(`Stop watching ${watch.name}?`, {
    cls: 'note',
    body: [
      h('p', { class: 'muted' }, `The baseline of ${watch.baselineScore} from ${day(watch.flaggedAt)} and your note are discarded.`),
      h(
        'div',
        { class: 'row end' },
        h('button', { type: 'button', class: 'ghost', onclick: () => dialog.close() }, 'Keep watching'),
        h('button', { type: 'button', class: 'danger', id: 'unwatch-confirm', onclick: () => (dialog.close(), unwatch(watch.key)) }, 'Stop watching'),
      ),
    ],
    foot: provenance(state.data.app),
  });
}
