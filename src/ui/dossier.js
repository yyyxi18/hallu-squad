import { openDoc } from './panel.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function action(label, activate, className = 'btn ghost') {
  const button = element('button', className, label);
  button.type = 'button';
  button.addEventListener('click', activate);
  return button;
}

export function renderDossier(ctx, active, selectTab) {
  const { caseData, state } = ctx;
  const markCount = Object.keys(state.marks).length;
  const dossier = element('aside', 'dossier');
  dossier.setAttribute('aria-label', '案件卷宗');
  const heading = element('header', 'dossier-heading');
  heading.append(
    element('p', 'dossier-kicker', '調查檔案 / ' + caseData.id.replace(/^case/, '')),
    element('h1', '', caseData.title),
    element('p', 'dossier-question', caseData.client.question),
  );

  const tabs = element('nav', 'dossier-tabs');
  tabs.setAttribute('aria-label', '案件卷宗導覽');
  for (const [id, label, count] of [
    ['investigation', '調查'],
    ['evidence', '證物', state.collectedDocs.length],
    ['closing', '結案', markCount],
  ]) {
    const button = action(label, () => selectTab(id), 'dossier-tab');
    button.dataset.tab = id;
    button.setAttribute('aria-pressed', String(active === id));
    if (count !== undefined) button.append(element('span', 'tab-count', String(count)));
    tabs.append(button);
  }

  const body = element('div', 'dossier-body');
  if (active === 'evidence') {
    body.append(element('h2', 'dossier-section-title', '已取得的文件'));
    if (!state.collectedDocs.length) {
      body.append(element('p', 'dossier-muted', '調查場景並與角色對話，取得的文件會收錄在這裡。'));
    }
    for (const doc of caseData.documents.filter(({ id }) => state.collectedDocs.includes(id))) {
      const entry = action('', () => openDoc(ctx, doc), 'dossier-document');
      entry.append(element('span', 'document-id', doc.id.toUpperCase()), element('span', '', doc.title), element('span', 'entry-arrow', '↗'));
      body.append(entry);
    }
    body.append(action('開啟證據板 →', ctx.gotoBoard, 'btn primary dossier-action'));
  } else if (active === 'closing') {
    const card = element('section', 'dossier-card');
    card.append(
      element('h2', '', '階段報告'),
      element('p', 'dossier-muted', '已標記 ' + markCount + ' / ' + caseData.claims.length + ' 條主張'),
      element('p', 'dossier-muted', '至少標記 3 條主張，再到證據板送出階段報告，接受教官追問。'),
      action('前往證據板 →', ctx.gotoBoard, 'btn primary dossier-action'),
    );
    body.append(card);
  } else {
    const card = element('section', 'dossier-card report-preview');
    card.append(
      element('p', 'dossier-kicker', '待查文件'),
      element('h2', '', 'AI 評估報告'),
      element('p', '', '閱讀廠商的 AI 評估報告，把需要查證的主張加入證據板。'),
      action('開啟報告 →', ctx.openReport, 'btn primary dossier-action'),
    );

    const listTitle = element('div', 'dossier-list-title');
    listTitle.append(
      element('h2', 'dossier-section-title', '報告主張'),
      element('span', 'dossier-muted', state.boardClaims.length + ' / ' + caseData.claims.length + ' 已加入'),
    );
    body.append(card, listTitle);
    for (const claim of caseData.claims) {
      const preview = element('article', 'dossier-claim');
      preview.append(
        element('span', 'document-id', claim.id.toUpperCase()),
        element('p', '', claim.text.replace(/^報告主張：「(.*)」$/, '$1')),
      );
      body.append(preview);
    }
  }

  const foot = element('footer', 'dossier-foot');
  if (state.view === 'board') {
    foot.append(action('← 回到調查場景', () => ctx.gotoScene(state.scene)));
  } else {
    foot.append(action('開啟證據板', ctx.gotoBoard));
  }
  dossier.append(heading, tabs, body, foot);
  return dossier;
}
