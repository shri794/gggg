const DAYS = ['MON','TUE','WED','THU','FRI'], PER = [1,2,3,4,5,6], KEY = 'timetable-desk-v1';
let S = {faculty:[], rooms:[], courses:[], schedule:[], log:[], absent:[]}, plan = [], pend = null;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };
function toast(t, bad){
  const el = $('toast'); el.textContent = t; el.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.className = '', 2800);
}
const eff = e => e.sub || e.faculty;                       // teacher who actually takes the class
const load = n => S.schedule.filter(e => !e.cancelled && eff(e) === n).length;
const isAbsent = (n, d, p) => S.absent.some(a => a.name === n && a.day === d && p >= a.from && p <= a.to);
function inSlot(f, d, p){
  const t = f.avail.toUpperCase().split(/[,\s]+/).filter(Boolean);
  return !t.length || t.includes(d) || t.includes(d + '-' + p);
}
const avail = (f, d, p) => inSlot(f, d, p) && !isAbsent(f.name, d, p);
const okRoom = (r, c) => r.type === c.type && r.cap >= c.students;

function sample(){
  S = {
    faculty: [
      {name:'Ravi', dept:'CS', avail:''}, {name:'Meena', dept:'CS', avail:''}, {name:'Kiran', dept:'CS', avail:''},
      {name:'Arun', dept:'Maths', avail:'MON, TUE, WED'}, {name:'Divya', dept:'Maths', avail:''}, {name:'Sana', dept:'Physics', avail:''}
    ],
    rooms: [
      {name:'101', cap:60, type:'Lecture'}, {name:'102', cap:40, type:'Lecture'},
      {name:'LAB1', cap:30, type:'Lab'}, {name:'LAB2', cap:30, type:'Lab'}
    ],
    courses: [
      {code:'CS301', name:'Data Structures', faculty:'Ravi',  section:'CSE 3A', students:40, hours:4, type:'Lecture'},
      {code:'CS302', name:'Algorithms',      faculty:'Meena', section:'CSE 3A', students:40, hours:3, type:'Lecture'},
      {code:'CS303', name:'DS Lab',          faculty:'Kiran', section:'CSE 3A', students:30, hours:2, type:'Lab'},
      {code:'MA301', name:'Discrete Maths',  faculty:'Arun',  section:'CSE 3A', students:40, hours:3, type:'Lecture'},
      {code:'CS301', name:'Data Structures', faculty:'Ravi',  section:'CSE 3B', students:38, hours:4, type:'Lecture'},
      {code:'PH301', name:'Physics',         faculty:'Sana',  section:'CSE 3B', students:38, hours:3, type:'Lecture'},
      {code:'MA301', name:'Discrete Maths',  faculty:'Divya', section:'CSE 3B', students:38, hours:3, type:'Lecture'},
      {code:'CS304', name:'OS Lab',          faculty:'Meena', section:'CSE 3B', students:28, hours:2, type:'Lab'}
    ],
    schedule: [], log: [], absent: []
  };
}

// ---------- timetable generator ----------
function generate(init){
  const {faculty:F, rooms:R, courses:C} = S;
  if (!F.length || !R.length || !C.length) return toast('Add faculty, rooms and courses first.', 1);
  const busy = new Set(), out = [], miss = []; let id = 1;
  const slots = []; DAYS.forEach(d => PER.forEach(p => slots.push({d, p})));
  [...C].sort((a, b) => b.hours - a.hours).forEach(c => {
    const t = F.find(f => f.name === c.faculty), used = new Set(); let n = 0;
    for (let h = 0; h < c.hours; h++){
      const order = [...slots].sort((a, b) => used.has(a.d) - used.has(b.d) || a.p - b.p || DAYS.indexOf(a.d) - DAYS.indexOf(b.d));
      const s = order.find(s => { const k = s.d + s.p;
        return t && inSlot(t, s.d, s.p) && !busy.has('f' + c.faculty + k) && !busy.has('s' + c.section + k) &&
          R.some(r => okRoom(r, c) && !busy.has('r' + r.name + k)); });
      if (!s) break;
      const k = s.d + s.p, r = R.filter(r => okRoom(r, c) && !busy.has('r' + r.name + k)).sort((a, b) => a.cap - b.cap)[0];
      busy.add('f' + c.faculty + k); busy.add('s' + c.section + k); busy.add('r' + r.name + k);
      out.push({id:id++, day:s.d, period:s.p, code:c.code, name:c.name, section:c.section, faculty:c.faculty, room:r.name, type:c.type, sub:null, cancelled:false});
      used.add(s.d); n++;
    }
    if (n < c.hours) miss.push(c.code + ' ' + c.section + ' (' + n + '/' + c.hours + 'h)');
  });
  S.schedule = out; S.log = []; S.absent = []; plan = []; pend = null;
  renderPlan(); refresh();
  if (miss.length) toast('Could not fit: ' + miss.join(', ') + '. Check rooms and availability.', 1);
  else if (!init){ toast(out.length + ' classes scheduled.'); go('timetable'); }
}

// ---------- emergency substitution ----------
function cands(e, absentName, self){
  const base = S.faculty.find(f => f.name === e.faculty);
  return S.faculty
    .filter(f => f.name !== e.faculty && f.name !== absentName && avail(f, e.day, e.period) &&
      !S.schedule.some(x => x !== e && !x.cancelled && x.day === e.day && x.period === e.period && eff(x) === f.name) &&
      !plan.some(p => p !== self && p.e.day === e.day && p.e.period === e.period && p.pick === f.name))
    .map(f => ({name:f.name, dept:f.dept, same:!!base && f.dept === base.dept, load:load(f.name)}))
    .sort((a, b) => b.same - a.same || a.load - b.load);   // same department first, then lightest workload
}
$('findSub').onclick = () => {
  const name = $('aFac').value, day = $('aDay').value, from = +$('aFrom').value, to = +$('aTo').value;
  if (!name) return toast('Add faculty in Setup first.', 1);
  if (from > to) return toast('"From" period must not be after "To" period.', 1);
  pend = {name, day, from, to, why:$('aWhy').value.trim()}; plan = [];
  S.schedule.filter(e => !e.cancelled && eff(e) === name && e.day === day && e.period >= from && e.period <= to)
    .sort((a, b) => a.period - b.period)
    .forEach(e => { const c = cands(e, name, null); plan.push({e, pick:c[0] ? c[0].name : '__cancel'}); });
  renderPlan();
};
function renderPlan(){
  $('plan').hidden = !pend; if (!pend) return;
  $('planBody').innerHTML = `<p>${esc(pend.name)} is absent on <b>${pend.day}</b>, periods ${pend.from} to ${pend.to}.</p>` +
    (plan.length ? plan.map((p, i) => {
      const c = cands(p.e, pend.name, p);
      return `<div class="item"><span><b>P${p.e.period}</b> ${esc(p.e.code)} · ${esc(p.e.section)} · Room ${esc(p.e.room)}</span>
        <select data-plan="${i}">${c.map(x => `<option value="${esc(x.name)}"${x.name === p.pick ? ' selected' : ''}>${esc(x.name)} – ${x.same ? 'same dept' : esc(x.dept)}, ${x.load}h/wk</option>`).join('')}
        <option value="__cancel"${p.pick === '__cancel' ? ' selected' : ''}>Cancel this class</option></select></div>`;
    }).join('') : '<p class="empty">No classes affected. The absence will still be recorded.</p>');
}
$('planBody').addEventListener('change', e => {
  const i = e.target.dataset.plan; if (i === undefined) return;
  const p = plan[i]; p.pick = e.target.value;
  plan.forEach(o => { if (o !== p && o.e.day === p.e.day && o.e.period === p.e.period && p.pick !== '__cancel' && o.pick === p.pick){
    const c = cands(o.e, pend.name, o); o.pick = c[0] ? c[0].name : '__cancel'; } });
  renderPlan();
});
$('applyAll').onclick = () => {
  if (!pend) return;
  plan.forEach(p => { const e = p.e;
    if (p.pick === '__cancel') e.cancelled = true; else e.sub = p.pick;
    S.log.unshift({id:Date.now() + Math.random(), eid:e.id, absent:pend.name, to:p.pick, day:e.day, period:e.period, code:e.code, section:e.section, why:pend.why, at:new Date().toLocaleString()});
  });
  S.absent.push(pend);
  toast(plan.length ? plan.length + ' class(es) updated.' : 'Absence recorded.');
  pend = null; plan = []; renderPlan(); refresh();
};
$('cancelPlan').onclick = () => { pend = null; plan = []; renderPlan(); };
const logText = l => `${esc(l.absent)} absent · ${l.day} P${l.period} ${esc(l.code)} (${esc(l.section)}) → ${l.to === '__cancel' ? 'cancelled' : 'covered by ' + esc(l.to)}`;
function undo(id){
  const l = S.log.find(x => x.id === id); if (!l) return;
  const e = S.schedule.find(x => x.id === l.eid);
  if (e){ if (l.to === '__cancel') e.cancelled = false; else e.sub = null; }
  S.log = S.log.filter(x => x !== l); refresh(); toast('Substitution undone.');
}
$('copyNotice').onclick = () => {
  if (!S.log.length) return toast('Nothing to copy yet.', 1);
  const txt = 'Substitution notice\n' + S.log.map(l => `${l.day} P${l.period}: ${l.code} (${l.section}) – ` +
    (l.to === '__cancel' ? 'class cancelled' : 'covered by ' + l.to) + ` (${l.absent} absent${l.why ? ': ' + l.why : ''})`).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Notice copied.'), () => toast('Copy failed. Your browser blocked clipboard access.', 1));
};
$('clearWeek').onclick = () => {
  S.schedule.forEach(e => { e.sub = null; e.cancelled = false; });
  S.log = []; S.absent = []; pend = null; plan = []; renderPlan(); refresh(); toast('Week reset to the original timetable.');
};

// ---------- rendering ----------
function fillSel(id, vals){
  const el = $(id), p = el.value;
  el.innerHTML = vals.map(v => `<option>${esc(v)}</option>`).join('');
  if (vals.includes(p)) el.value = p;
}
const chip = (t, type, i) => `<span class="chip">${esc(t)}<button data-type="${type}" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`;
function renderSetup(){
  $('facultyList').innerHTML = S.faculty.map((f, i) => chip(f.name + ' (' + f.dept + ')' + (f.avail ? ' ' + f.avail : ''), 'faculty', i)).join('');
  $('roomList').innerHTML = S.rooms.map((r, i) => chip(r.name + ' · ' + r.cap + ' · ' + r.type, 'room', i)).join('');
  $('courseList').innerHTML = S.courses.map((c, i) => chip(c.code + ' · ' + c.section + ' · ' + c.hours + 'h', 'course', i)).join('');
  const names = S.faculty.map(f => f.name);
  fillSel('cFaculty', names); fillSel('aFac', names);
}
function renderOverview(){
  const cls = S.schedule.length, subs = S.schedule.filter(e => e.sub).length, cx = S.schedule.filter(e => e.cancelled).length;
  const use = S.rooms.length ? Math.min(100, Math.round(cls / (S.rooms.length * DAYS.length * PER.length) * 100)) : 0;
  $('stats').innerHTML = [[S.faculty.length,'Faculty'],[S.rooms.length,'Rooms'],[cls,'Classes per week'],[use + '%','Room utilisation'],[subs,'Substituted classes'],[cx,'Cancelled classes',cx]]
    .map(([v, l, w]) => `<div class="stat${w ? ' warn' : ''}"><b>${v}</b><span>${l}</span></div>`).join('');
  $('load').innerHTML = S.faculty.map(f => { const n = load(f.name);
    return `<div class="bar"><span>${esc(f.name)}</span><div><i style="width:${Math.min(100, n * 5)}%"></i></div><span>${n}h</span></div>`; }).join('') || '<p class="empty">No faculty yet.</p>';
  $('recent').innerHTML = S.log.slice(0, 5).map(l => `<div class="item"><span>${logText(l)}</span></div>`).join('') || '<p class="empty">No substitutions this week.</p>';
}
function renderLog(){
  $('log').innerHTML = S.log.map(l => `<div class="item"><span>${logText(l)}<br><small class="empty">${esc(l.at)}${l.why ? ' · ' + esc(l.why) : ''}</small></span><button data-undo="${l.id}">Undo</button></div>`).join('') || '<p class="empty">No substitutions yet.</p>';
}
function fillItems(){
  const k = $('viewBy').value;
  fillSel('viewItem', k === 'room' ? S.rooms.map(r => r.name) : k === 'faculty' ? S.faculty.map(f => f.name) : [...new Set(S.courses.map(c => c.section))]);
}
function cell(e, kind, item){
  const h = [...e.code].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
  let cls = 'cell', note = '';
  if (e.cancelled){ cls += ' cx'; note = '<em>Cancelled</em>'; }
  else if (e.sub){
    if (kind === 'faculty' && item === e.faculty){ cls += ' away'; note = `<em>Covered by ${esc(e.sub)}</em>`; }
    else { cls += ' sub'; note = `<em>Substitute for ${esc(e.faculty)}</em>`; }
  }
  const t = eff(e);
  const meta = kind === 'room' ? `${e.section} · ${t}` : kind === 'faculty' ? `${e.section} · Room ${e.room}` : `${t} · Room ${e.room}`;
  return `<div class="${cls}" style="--h:${h}"><b>${esc(e.code)}</b> ${esc(e.name)}<small>${esc(meta)}</small>${note}</div>`;
}
function renderTT(){
  fillItems();
  const kind = $('viewBy').value, item = $('viewItem').value;
  $('ttTitle').textContent = item ? item + ' – weekly timetable' : '';
  if (!item){ $('tt').innerHTML = '<p class="empty">Nothing to show yet. Add data in Setup and generate a timetable.</p>'; return; }
  const match = e => kind === 'room' ? e.room === item : kind === 'faculty' ? (eff(e) === item || e.faculty === item) : e.section === item;
  let h = '<table><thead><tr><th></th>' + DAYS.map(d => `<th>${d}</th>`).join('') + '</tr></thead><tbody>';
  PER.forEach(p => {
    h += `<tr><td>P${p}</td>`;
    DAYS.forEach(d => {
      const abs = kind === 'faculty' && isAbsent(item, d, p);
      h += `<td class="${abs ? 'abs' : ''}">` + S.schedule.filter(e => e.day === d && e.period === p && match(e)).map(e => cell(e, kind, item)).join('') + '</td>';
    });
    h += '</tr>';
  });
  $('tt').innerHTML = h + '</tbody></table>';
}
function refresh(){ renderSetup(); renderOverview(); renderTT(); renderLog(); save(); }

function go(tab){
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + tab));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
}

// ---------- setup handlers ----------
$('addFaculty').onclick = () => {
  const name = $('fName').value.trim(), dept = $('fDept').value.trim();
  if (!name || !dept) return toast('Enter faculty name and department.', 1);
  if (S.faculty.some(f => f.name.toLowerCase() === name.toLowerCase())) return toast('That faculty already exists.', 1);
  S.faculty.push({name, dept, avail:$('fAvail').value.trim()});
  ['fName','fDept','fAvail'].forEach(i => $(i).value = ''); refresh(); toast('Faculty added.');
};
$('addRoom').onclick = () => {
  const name = $('rName').value.trim(), cap = parseInt($('rCap').value, 10);
  if (!name || !(cap > 0)) return toast('Enter a room name and capacity above 0.', 1);
  if (S.rooms.some(r => r.name.toLowerCase() === name.toLowerCase())) return toast('That room already exists.', 1);
  S.rooms.push({name, cap, type:$('rType').value});
  ['rName','rCap'].forEach(i => $(i).value = ''); refresh(); toast('Room added.');
};
$('addCourse').onclick = () => {
  const code = $('cCode').value.trim(), name = $('cName').value.trim(), section = $('cSection').value.trim(), fac = $('cFaculty').value;
  const students = parseInt($('cStudents').value, 10), hours = parseInt($('cHours').value, 10);
  if (!code || !name || !section) return toast('Enter course code, name and section.', 1);
  if (!(students > 0) || !(hours > 0)) return toast('Students and hours must be above 0.', 1);
  if (!fac) return toast('Add a faculty member first.', 1);
  S.courses.push({code, name, faculty:fac, section, students, hours, type:$('cType').value});
  ['cCode','cName','cSection','cStudents','cHours'].forEach(i => $(i).value = ''); refresh(); toast('Course added.');
};
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) return go(t.dataset.tab);
  if (t.dataset.undo) return undo(+t.dataset.undo);
  if (t.dataset.type){
    const i = +t.dataset.i;
    if (t.dataset.type === 'faculty'){ const n = S.faculty[i].name; S.faculty.splice(i, 1); S.courses = S.courses.filter(c => c.faculty !== n); }
    else if (t.dataset.type === 'room') S.rooms.splice(i, 1);
    else S.courses.splice(i, 1);
    S.schedule = []; S.log = []; S.absent = []; refresh(); toast('Removed. Generate the timetable again.');
  }
});
$('generate').onclick = () => generate();
$('reset').onclick = () => { sample(); generate(); };
$('viewBy').onchange = renderTT;
$('viewItem').onchange = renderTT;
$('print').onclick = () => window.print();

// ---------- start ----------
$('aDay').innerHTML = DAYS.map(d => `<option>${d}</option>`).join('');
$('aFrom').innerHTML = PER.map(p => `<option value="${p}">From P${p}</option>`).join('');
$('aTo').innerHTML = PER.map(p => `<option value="${p}">To P${p}</option>`).join('');
$('aTo').value = PER[PER.length - 1];
try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.faculty) S = Object.assign(S, j); } catch (e) {}
if (!S.faculty.length){ sample(); generate(true); } else refresh();