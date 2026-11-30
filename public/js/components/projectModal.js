import { api } from '../api.js';
import { state, loadProjects, notifyChange, projectById, me } from '../store.js';
import { esc, icon, avatar, COLORS } from '../util.js';
import { openOverlay, toast, confirmDialog, registerActions } from '../ui.js';

const EMOJI = ['📁', '🚀', '📚', '🏡', '💼', '🎯', '🛒', '✈️', '💡', '🎨', '🧪', '❤️'];

function form(p) {
  return `<div class="modal" role="dialog" aria-modal="true" aria-label="${p ? 'Edit project' : 'New project'}">
    <div class="modal-head"><h3>${p ? 'Edit project' : 'New project'}</h3><button class="icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
    <form><div class="modal-body">
      <div class="field"><label for="pn">Name</label><input class="input" id="pn" name="name" value="${esc(p ? p.name : '')}" maxlength="60" required placeholder="e.g. Website launch"></div>
      <div class="field"><label for="pd">Description <span class="muted">(optional)</span></label><input class="input" id="pd" name="description" value="${esc(p ? p.description : '')}" maxlength="500"></div>
      <div class="field"><span class="lbl">Icon</span><div class="swatches" data-emoji>${EMOJI.map((e) => `<button type="button" class="btn sm ${((p && p.icon) || '📁') === e ? 'primary' : ''}" data-e="${e}" style="width:36px;padding:0">${e}</button>`).join('')}</div></div>
      <div class="field"><span class="lbl">Colour</span><div class="swatches" data-colors>${COLORS.map((c) => `<button type="button" class="swatch ${((p && p.color) || COLORS[0]) === c ? 'on' : ''}" data-c="${c}" style="--c:${c}" aria-label="Colour ${c}"></button>`).join('')}</div></div>
    </div><div class="modal-foot">${p ? '<button type="button" class="btn danger" data-del style="margin-right:auto">Delete</button>' : ''}<button type="button" class="btn" data-x>Cancel</button><button class="btn primary" type="submit">${p ? 'Save' : 'Create project'}</button></div></form></div>`;
}

export function openProjectForm(id) {
  const p = id ? projectById(id) : null;
  let icon_ = (p && p.icon) || '📁', color = (p && p.color) || COLORS[0];
  const o = openOverlay(form(p));
  const el = o.el;
  el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => o.close(); });
  el.querySelector('[data-emoji]').onclick = (e) => { const b = e.target.closest('[data-e]'); if (!b) return; icon_ = b.dataset.e; el.querySelectorAll('[data-e]').forEach((x) => x.classList.toggle('primary', x === b)); };
  el.querySelector('[data-colors]').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; el.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b)); };
  el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const body = { name: fd.name.trim(), description: fd.description, icon: icon_, color };
    try {
      if (p) await api.put(`/projects/${p._id}`, body); else { const r = await api.post('/projects', body); state.scope = { type: 'project', id: r.project._id }; }
      await loadProjects(); notifyChange(); o.close(); toast(p ? 'Project saved' : 'Project created');
    } catch (err) { toast(err.message, 'error'); }
  };
  const del = el.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!await confirmDialog({ title: `Delete “${p.name}”?`, text: 'Its tasks are kept and moved out of the project.', ok: 'Delete project', danger: true })) return;
    try { await api.del(`/projects/${p._id}`); state.scope = { type: 'all' }; await loadProjects(); notifyChange(); o.close(); toast('Project deleted'); } catch (err) { toast(err.message, 'error'); }
  };
  el.querySelector('input').focus();
}

export function openMembers(id) {
  const o = openOverlay('');
  const draw = () => {
    const p = projectById(id); if (!p) { o.close(); return; }
    const owner = p.owner._id === me();
    const people = [{ ...p.owner, role: 'Owner' }, ...p.members.map((m) => ({ ...m, role: 'Member' }))];
    o.el.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="Project members">
      <div class="modal-head"><h3>${esc(p.icon)} ${esc(p.name)} · People</h3><button class="icon-btn" data-x aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body">${people.map((u) => `<div class="member-row">${avatar(u, 'lg')}<div><b>${esc(u.username)}${u._id === me() ? ' (you)' : ''}</b><small>${esc(u.email)} · ${u.role}</small></div>${u.role === 'Member' && (owner || u._id === me()) ? `<button class="btn sm danger" data-rm="${u._id}">${u._id === me() ? 'Leave' : 'Remove'}</button>` : ''}</div>`).join('')}
        ${owner ? `<form data-invite style="margin-top:14px"><div class="field"><label for="inv">Add by email</label><div class="inline-add" style="margin:0"><input class="input" id="inv" type="email" placeholder="teammate@example.com" required><button class="btn primary" type="submit">Add</button></div><small class="muted">They need a TaskFlow account first.</small></div></form>` : ''}</div>
      <div class="modal-foot"><button class="btn" data-x>Done</button></div></div>`;
    o.el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = () => o.close(); });
    const inv = o.el.querySelector('[data-invite]');
    if (inv) inv.onsubmit = async (e) => {
      e.preventDefault();
      try { await api.post(`/projects/${id}/members`, { email: o.el.querySelector('#inv').value.trim() }); await loadProjects(); notifyChange(); toast('Member added'); draw(); } catch (err) { toast(err.message, 'error'); }
    };
    o.el.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => {
      try {
        await api.del(`/projects/${id}/members/${b.dataset.rm}`);
        if (b.dataset.rm === me()) { state.scope = { type: 'all' }; o.close(); }
        await loadProjects(); notifyChange(); if (projectById(id)) draw();
      } catch (err) { toast(err.message, 'error'); }
    }; });
  };
  draw();
}

registerActions({
  'new-project': () => openProjectForm(),
  'edit-project': (el) => openProjectForm(el.dataset.id),
  'project-members': (el) => openMembers(el.dataset.id),
});
