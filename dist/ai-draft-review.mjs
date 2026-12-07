import { calculate, depText, iso } from './schedule.mjs';

const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

export function showDraftBanner() {
  document.querySelector('#ai-draft-banner').hidden = false;
}

export async function reviewAiDraft(id, apply) {
  const dialog = document.querySelector('#ai-draft-review');
  const status = dialog.querySelector('[role=status]');
  const applyButton = dialog.querySelector('[data-draft-apply]');
  const signIn = dialog.querySelector('[data-draft-login]');
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    location.assign('./');
  });
  dialog.showModal();
  try {
    const response = await fetch('/api/ai-drafts/' + encodeURIComponent(id), { cache: 'no-store' });
    if (response.status === 401) {
      signIn.href = '/api/access?draft=' + encodeURIComponent(id);
      signIn.hidden = false;
      status.textContent = 'เข้าสู่ระบบ Grantt เพื่อเปิดร่างแผน';
      return;
    }
    if (response.status === 404) throw new Error('ไม่พบร่างแผนนี้');
    if (!response.ok) throw new Error('เปิดร่างแผนไม่ได้ กรุณาลองใหม่');
    const { model, finish, targetFinish, assumptions } = await response.json();
    const plan = calculate(model);
    dialog.querySelector('#ai-draft-title').textContent = model.title;
    status.textContent = 'Grantt จะเปิดร่างนี้เป็นแผนแยกในเบราว์เซอร์';

    const metrics = dialog.querySelector('[data-draft-metrics]');
    const values = [['เริ่มโครงการ', iso(model.start)], ['วันจบตามแผน', iso(finish)]];
    if (targetFinish !== null) values.push(['เป้าหมายส่งมอบ', iso(targetFinish)]);
    for (const [label, value] of values) {
      const card = document.createElement('div');
      card.append(make('dt', label), make('dd', value));
      metrics.append(card);
    }
    if (targetFinish !== null && finish > targetFinish)
      status.textContent += ' • แผนจบช้ากว่าเป้าหมาย ' + (finish - targetFinish) + ' วัน';

    if (assumptions.length) {
      const details = dialog.querySelector('[data-draft-assumptions]');
      details.hidden = false;
      details.querySelector('ul').replaceChildren(...assumptions.map(note => make('li', note)));
    }
    const table = dialog.querySelector('[data-draft-table]');
    table.hidden = false;
    for (const row of plan.rows) {
      const tr = document.createElement('tr');
      if (row.summary) tr.classList.add('draft-summary');
      tr.append(...[row.wbs, row.task.name, row.summary ? '–' : row.task.duration,
        depText(row.task.deps, plan.index) || '–', iso(row.start), iso(row.end)].map(value => make('td', value)));
      table.querySelector('tbody').append(tr);
    }

    applyButton.disabled = false;
    applyButton.addEventListener('click', async () => {
      applyButton.disabled = true;
      try {
        await apply(model);
        dialog.close();
        showDraftBanner();
      } catch {
        status.textContent = 'บันทึกร่างในเบราว์เซอร์ไม่ได้ กรุณาตรวจสิทธิ์จัดเก็บข้อมูลแล้วลองใหม่';
        applyButton.disabled = false;
      }
    });
  } catch (error) {
    status.textContent = error.message;
  }
}
