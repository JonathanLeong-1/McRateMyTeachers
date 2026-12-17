import { COURSE_GROUPS } from './course-catalogue.js';
import { LABELS, DEPARTMENTS, compareTeachers, courseLevels, departmentGroup, teacherDepartment, DEMO_USER, schoolYear, makeSeed, teacherStats, courseStats, assignmentActive, saveReview } from './model.js';

const mode = document.documentElement.dataset.mode || 'demo';
const isPilot = mode !== 'demo';
let pilot;
let pilotUser;
let loadingPilot = isPilot;
let pilotMessage = '';
let pilotRequest = 0;
const STORE = 'mcratemyteachers-prototype-v1';
let db;
let storageOK = true;
if (!isPilot) try { const saved = JSON.parse(localStorage.getItem(STORE)); db = saved?.version === 1 && Array.isArray(saved.teachers) && Array.isArray(saved.reviews) ? normalizeDepartments(saved) : makeSeed(); } catch { db = makeSeed(); storageOK = false; }
let signedIn = false;
if (!isPilot) try { signedIn = sessionStorage.getItem('mcrt-demo-session') === 'yes'; } catch {}
let filters = freshFilters();
const teacherSubgroupSort = new Set();
let currentRoute = '';
let toastTimer;
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const e = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
const fmt = (v, digits = 1) => v === null ? '—' : v.toFixed(digits);
const pct = v => v === null ? '—' : `${Math.round(v)}%`;
const teacher = id => db.teachers.find(t => t.id === id);
const course = id => db.courses.find(c => c.id === id);
const againText = value => ({ yes:'Yes', maybe:'Maybe', no:'No' }[value]);
const icons = {
  teachers:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
  courses:'<path d="M12 6c-3-2-7-2-10-1v15c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v15"/>',
  reviews:'<path d="m16 3 5 5-12 12-6 1 1-6L16 3Zm-2 2 5 5M3 3h7"/>',
  archive:'<path d="M4 8v13h16V8M2 3h20v5H2zM9 12h6"/>',
  moderation:'<path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
  search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  help:'<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4m0 3h.01"/>',
  chevron:'<path d="m14 6-6 6 6 6"/>'
};
function icon(name) { return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.courses}</svg>`; }
function freshFilters() { return { query:'', level:'', department:'', rating:'', difficulty:'', again:'', sort:'name' }; }
function options(items, selected = '') { return items.map(([value, label]) => `<option value="${e(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${e(label)}</option>`).join(''); }
function persist() { try { localStorage.setItem(STORE, JSON.stringify(db)); storageOK = true; return true; } catch { storageOK = false; toast('Browser storage is unavailable. Changes will last only until this page closes.'); return false; } }
function toast(message) { clearTimeout(toastTimer); const el = document.querySelector('#toast'); el.textContent = message; el.classList.add('show'); toastTimer = setTimeout(() => el.classList.remove('show'), 4200); }
function navigate(hash) { if (location.hash === hash) render(); else location.hash = hash; }
function empty(title, text) { return `<div class="empty"><h3>${e(title)}</h3><p>${e(text)}</p></div>`; }
const brandMark = '<span class="brand-mark" aria-hidden="true">M</span>';
function brand() { return `<a class="brand" href="#teachers" aria-label="McRateMyTeachers home">${brandMark}<span class="brand-name">McRateMyTeachers</span></a>`; }

function canModerate() { return !isPilot || db?.role === 'moderator'; }
function ownReviews() { return isPilot ? db.ownReviews : db.reviews.filter(review => review.author === DEMO_USER); }
function isOwnReview(review) {
  return isPilot ? ownReviews().some(own => own.publicId === (review.publicId || review.id)) : review.author === DEMO_USER;
}
function normalizeDepartments(data) {
  for (const record of [...data.teachers, ...data.courses]) record.department = departmentGroup(record.department);
  return data;
}
function updatePilotState(data) {
  db = normalizeDepartments(data);
  signedIn = true;
}
async function pilotSession(user) {
  const request = ++pilotRequest;
  pilotUser = user;
  signedIn = false;
  db = undefined;
  loadingPilot = !!user;
  pilotMessage = '';
  modal.close();
  render();
  try {
    if (user) {
      const data = await pilot.load(user);
      if (request === pilotRequest) updatePilotState(data);
      if (request === pilotRequest && data.firstLogin) toast(`Welcome, ${studentName(data.account.authorId)}`);
    }
  } catch (error) {
    if (request === pilotRequest) pilotMessage = error.message;
  } finally {
    if (request === pilotRequest) {
      loadingPilot = false;
      render();
    }
  }
}
async function pilotMutation(action, details, message) {
  const user = pilotUser;
  const request = pilotRequest;
  await pilot.write({ action, ...details });
  if (request !== pilotRequest) return;
  modal.close();
  try {
    const data = await pilot.load(user);
    if (request !== pilotRequest) return;
    updatePilotState(data);
    render();
    toast(message);
  } catch {
    if (request !== pilotRequest) return;
    await pilotSession(user);
    if (pilotUser === user) toast('Saved. Refresh the page if the updated data does not appear.');
  }
}

const schoolCatalogueUrl = 'https://mcleanhs.fcps.edu/sites/default/files/media/inline-files/10th-12th%20Course%20Selection%20Sheet%202025-2026_0.pdf';
const additionalCourses = 'Additional Courses';

function listedCourses() {
  return db.courses.filter(entry => !entry.archived)
    .map(entry => ({ ...entry, group: isPilot ? entry.group || additionalCourses : entry.department }));
}
function courseForPage(id) {
  return listedCourses().find(entry => entry.id === id || entry.catalogueId === id);
}
function render() {
  const route = location.hash.slice(1) || 'teachers';
  if (route !== currentRoute) { filters = freshFilters(); currentRoute = route; }
  if (!signedIn && isPilot) {
    app.innerHTML = `<main id="main" class="login"><div class="login-card">${brand()}<h1>McLean teacher reviews</h1><p class="muted">Use your school account.</p><p class="error" role="status">${e(pilotMessage)}</p><button class="primary" data-action="enter" ${loadingPilot || !pilot ? 'disabled' : ''}>${loadingPilot ? 'Checking access…' : 'Sign in with Google'}</button>${pilotUser ? '<button data-action="signout">Sign out</button>' : ''}</div></main>`;
    return;
  }
  if (!signedIn) {
    app.innerHTML = `<div class="login"><div class="login-card">${brand()}<div class="eyebrow">A student perspective</div><h1>Know your teachers.<br>Find your fit.</h1><p class="muted">Honest experiences from the students who have been there. Explore teachers, compare courses, and share what helped you.</p><button class="primary" data-action="enter">Enter student demo</button><div class="notice">Demo · All sample teachers and reviews are fictional. Demo changes stay in this browser.</div><p class="small muted">Independent student project. Not affiliated with or endorsed by the school.</p></div></div>`;
    return;
  }
  const section = route.split('/')[0];
  const active = ({
    teacher: 'teachers', course: 'courses', 'manage-courses': 'moderation', 'manage-course': 'moderation',
  })[section] ?? section;
  const links = [['teachers', 'Teachers'], ['courses', 'Courses'], ['reviews', 'My reviews'], ['archive', 'Archive']];
  if (canModerate()) links.push(['moderation', 'Moderation']);
  app.innerHTML = `<header class="site-header"><div class="site-header-inner">${brand()}
    <nav aria-label="Main navigation">${links.map(([id, name]) =>
      `<a class="nav-link ${active === id ? 'active' : ''}" ${active === id ? 'aria-current="page"' : ''} href="#${id}">${icon(id)}${name}</a>`).join('')}</nav>
    <button class="account-button" data-action="account" aria-label="Your Account" aria-haspopup="dialog"><span class="avatar">${canModerate() ? 'M' : 'S'}</span></button>
  </div></header><main id="main" tabindex="-1">
    ${!storageOK ? '<div class="notice">Browser storage is unavailable. Changes may not survive a reload.</div>' : ''}
    ${pageContent(section, route.split('/')[1])}
  </main><footer class="footer"><span>Independent student project</span>
    <button class="footer-about" data-action="about">How it works</button>
    <div class="footer-actions">${isPilot && section !== 'courses' ? '<button data-action="report-missing-course">Report a missing course</button>' : ''}
      <button class="footer-correction" data-action="correction">Suggest a correction</button>
    </div></footer>`;
  if (section === 'teachers' || section === 'courses') updateResults(section);
}
function pageContent(section, id) {
  if (section === 'teachers' || section === 'courses') return directory(section);
  if (section === 'teacher') return teacherPage(id);
  if (section === 'course') return coursePage(id);
  if (section === 'reviews') return myReviews();
  if (section === 'archive') return archivePage();
  if (section === 'moderation' && canModerate()) return moderationPage();
  if (isPilot && canModerate() && section === 'manage-courses') return manageCoursesPage();
  if (isPilot && canModerate() && section === 'manage-course') return manageCoursePage(id);
  return empty('Page not found', 'Use the navigation to return to the directory.');
}
function directory(kind) {
  const isTeachers = kind === 'teachers';
  const categories = isTeachers || !isPilot ? DEPARTMENTS : [...COURSE_GROUPS.map(group => group.title),
    ...(listedCourses().some(entry => entry.group === additionalCourses) ? [additionalCourses] : [])];
  const categoryLabel = isTeachers || !isPilot ? 'department' : 'subject';
  return `<section class="directory-intro">
    <div>${isTeachers ? `<h1 class="directory-brand">${brandMark}<span>McRateMyTeachers</span></h1>` : '<h1>Course directory</h1>'}
    <p>${isTeachers ? 'Find your teachers and share your experience anonymously.' : 'Find courses and see how students rated them.'}</p></div>
    <div class="inline wrap directory-actions">
      ${isPilot && !isTeachers ? '<button class="quiet" data-action="report-missing-course">Report a missing course</button>' : ''}
      ${isPilot ? '<button class="secondary" data-action="suggest-course">Share course info</button>' : ''}
      <button class="primary inline" data-action="choose-teacher">${icon('plus')}Review anonymously</button>
    </div>
  </section>
  <div class="directory-tools">
    <div class="search-row"><label class="search">${icon('search')}<input id="search" type="search" value="${e(filters.query)}"
      placeholder="${isTeachers ? 'Search teachers or courses' : 'Search courses or teachers'}" aria-label="Search directory" autocomplete="off"></label>
      ${!isTeachers ? `<select id="course-level" aria-label="Course Level">${options([['', 'Course Level'], ['AP', 'AP'], ['HN', 'HN'], ['DE', 'DE'], ['Regular', 'Regular']], filters.level)}</select>` : ''}
      <select id="department" aria-label="Filter by ${categoryLabel}">${options([['', `All ${categoryLabel}s`], ...categories.map(category => [category, category])], filters.department)}</select>
    </div>
    <div class="filters" role="group" aria-label="Directory filters">
      ${isTeachers ? `<select id="rating" aria-label="Minimum overall rating">${options([['','Any rating'],['4','Great & above (4+)'],['3','Good & above (3+)']], filters.rating)}</select>` : ''}
      <select id="difficulty" aria-label="Filter by course difficulty">${options([['','Any difficulty'],['easy','Lighter (1–2)'],['medium','Moderate (>2–3.5)'],['hard','Challenging (>3.5)']], filters.difficulty)}</select>
      <select id="again" aria-label="Minimum would take again percentage">${options([['','Any recommendation'],['75','75%+ would take again'],['50','50%+ would take again']], filters.again)}</select>
      <select id="sort" aria-label="Sort results">${options([['name',isTeachers ? 'Sort by last name' : 'Sort by name'], ...(isTeachers ? [['recommended','Highest rated']] : []), ['reviews','Most reviewed'],['easy','Easiest first'],['hard','Hardest first'],['again','Would take again']], filters.sort)}</select>
      <button class="quiet clear" data-action="clear-filters">Reset filters</button>
    </div>
  </div>
  <p id="results-count" class="results-top" role="status" aria-live="polite"></p>
  <div id="results" class="department-groups"></div>
  ${!isTeachers && isPilot ? `<p class="school-catalogue-link"><a href="${schoolCatalogueUrl}" target="_blank" rel="noopener">McLean High School course selection sheet, 2025–26 (PDF)</a></p>` : ''}`;
}
function updateResults(kind, animatedGroup) {
  const isTeachers = kind === 'teachers';
  let items = (isTeachers ? db.teachers.filter(t => !t.archived) : listedCourses()).map(item => ({ item, stats:isTeachers ? teacherStats(db,item.id) : courseStats(db,item.id) }));
  items = items.filter(({item,stats}) => {
    const linked = isTeachers ? db.assignments.filter(a => a.teacherId === item.id && assignmentActive(db,item.id,a.courseId)).map(a => course(a.courseId)?.name) : db.assignments.filter(a => a.courseId === item.id && assignmentActive(db,a.teacherId,item.id)).map(a => teacher(a.teacherId)?.name);
    const text = searchKey([item.name,item.department,item.departmentDetail,item.group,...linked].join(' '));
    const d = stats.difficulty;
    return text.includes(searchKey(filters.query).trim()) && (!filters.level || isTeachers || courseLevels(item.name).includes(filters.level)) && (!filters.department || (isTeachers ? item.department : item.group) === filters.department) && (!filters.rating || stats.overall !== null && stats.overall >= +filters.rating) && (!filters.again || stats.again !== null && stats.again >= +filters.again) && (!filters.difficulty || d !== null && (filters.difficulty === 'easy' ? d <= 2 : filters.difficulty === 'medium' ? d > 2 && d <= 3.5 : d > 3.5));
  });
  const byName = (a, b) => isTeachers ? compareTeachers(a.item, b.item) : a.item.name.localeCompare(b.item.name, 'en', { numeric: true });
  const sortFields = { easy: 'difficulty', hard: 'difficulty', again: 'again', reviews: isTeachers ? 'count' : 'responses', recommended: 'overall' };
  items.sort((a, b) => {
    const key = sortFields[filters.sort];
    if (!key) return byName(a, b);
    const direction = filters.sort === 'easy' ? 1 : -1;
    const missing = Infinity * direction;
    return direction * ((a.stats[key] ?? missing) - (b.stats[key] ?? missing)) || byName(a, b);
  });
  document.querySelector('#results-count').textContent = `${items.length} ${isTeachers ? (items.length === 1 ? 'teacher' : 'teachers') : (items.length === 1 ? 'course' : 'courses')}`;
  const results = document.querySelector('#results');
  if (!items.length) {
    results.innerHTML = empty('No matches', 'Try another search or filter.');
    return;
  }
  if (isTeachers && animatedGroup) {
    const section = [...results.querySelectorAll('[data-teacher-group]')].find(entry => entry.dataset.teacherGroup === animatedGroup);
    if (section) {
      const members = items.filter(({ item }) => item.department === animatedGroup);
      updateTeacherRoster(section, members, teacherSubgroupSort.has(animatedGroup));
      return;
    }
  }
  const groups = isTeachers || !isPilot ? DEPARTMENTS : [...COURSE_GROUPS.map(group => group.title), additionalCourses];
  results.innerHTML = groups.map(group => {
    const members = items.filter(({ item }) => (isTeachers ? item.department : item.group) === group);
    if (!members.length) return '';
    const department = DEPARTMENTS.indexOf(group === additionalCourses ? 'Other' : members[0].item.department);
    if (isTeachers) {
      const available = db.teachers.some(entry => !entry.archived && entry.department === group && entry.departmentDetail?.trim());
      const grouped = teacherSubgroupSort.has(group);
      return `<section class="department-group" data-department="${department}" data-teacher-group="${e(group)}">
        <div class="teacher-group-heading"><h2>${e(group)}</h2>
          ${available ? `<button class="subgroup-toggle" type="button" data-action="toggle-subgroup" data-id="${e(group)}" aria-pressed="${grouped}">
            <span class="subgroup-switch" aria-hidden="true"></span>Sort by sub-group
          </button>` : ''}
        </div>
        <div data-teacher-roster>${teacherRoster(members, grouped)}</div>
      </section>`;
    }
    return `<section class="department-group" data-department="${department}" data-course-category="${groups.indexOf(group)}">
      <h2>${e(group)} <span class="group-count">${members.length}</span></h2>
      <div class="course-grid">${members.map(({ item, stats }) => courseCard(item, stats)).join('')}</div>
    </section>`;
  }).join('');
}
function teacherRoster(members, grouped) {
  const cards = entries => `<div class="cards">${entries.map(({ item, stats }) => teacherCard(item, stats)).join('')}</div>`;
  if (!grouped) return cards(members);
  const subgroups = new Map();
  for (const entry of members) {
    const title = entry.item.departmentDetail?.trim() || '';
    if (!subgroups.has(title)) subgroups.set(title, []);
    subgroups.get(title).push(entry);
  }
  return [...subgroups].sort(([a], [b]) => {
    if (!a || !b) return Number(!!b) - Number(!!a);
    return a.localeCompare(b, 'en', { sensitivity: 'base' });
  }).map(([title, entries]) => `<section class="teacher-subgroup">
    <h3 class="teacher-subgroup-title">${e(title || 'General')}</h3>
    ${cards(entries)}
  </section>`).join('');
}
function updateTeacherRoster(section, members, grouped) {
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const roster = section.querySelector('[data-teacher-roster]');
  const previous = animate ? new Map([...roster.querySelectorAll('[data-teacher-id]')].map(card => [card.dataset.teacherId, card.getBoundingClientRect()])) : null;
  section.querySelector('.subgroup-toggle').setAttribute('aria-pressed', String(grouped));
  roster.innerHTML = teacherRoster(members, grouped);
  if (!previous) return;
  const moves = [...roster.querySelectorAll('[data-teacher-id]')].map(card => {
    const before = previous.get(card.dataset.teacherId);
    const after = card.getBoundingClientRect();
    return { card, x: before ? before.left - after.left : 0, y: before ? before.top - after.top : 0 };
  });
  for (const { card, x, y } of moves) {
    if (x || y) card.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }], {
      duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)',
    });
  }
  for (const heading of roster.querySelectorAll('.teacher-subgroup-title')) {
    heading.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  }
}
function teacherCard(teacher, stats) {
  const names = db.assignments.filter(a => a.teacherId === teacher.id && assignmentActive(db, teacher.id, a.courseId))
    .map(a => course(a.courseId)?.name).filter(Boolean);
  const initials = teacher.name.split(/\s+/).filter(Boolean).map(part => part[0]);
  return `<article class="teacher-card teacher-listing" data-teacher-id="${e(teacher.id)}"><a class="card-main" href="#teacher/${e(teacher.id)}" aria-label="View ${e(teacher.name)}">
    <span class="teacher-avatar" aria-hidden="true">${e(initials.length > 1 ? initials[0] + initials.at(-1) : initials[0])}</span>
    <div class="teacher-card-text"><h3>${e(teacher.name)}</h3><p class="department">${e(teacherDepartment(teacher))}</p>
    ${names.length ? `<p class="teacher-courses">${names.map(e).join(' · ')}</p>` : ''}</div>
    ${stats.count ? `<span class="teacher-rating" aria-label="${fmt(stats.overall)} out of 5 from ${stats.count} reviews"><span aria-hidden="true">★</span> ${fmt(stats.overall)} <small>(${stats.count})</small></span>` : ''}
  </a></article>`;
}
function courseCard(c, stats) {
  const count = db.assignments.filter(a => a.courseId === c.id && assignmentActive(db, a.teacherId, c.id)).length;
  const description = count ? `${count} ${count === 1 ? 'teacher' : 'teachers'}${stats.responses ? ` · ${stats.responses} ${stats.responses === 1 ? 'rating' : 'ratings'}` : ''}` : 'No teachers listed';
  return `<a class="course-listing" href="#course/${e(c.catalogueId ?? c.id)}">
    <span class="course-listing-text"><strong>${e(c.name)}</strong><small>${description}</small>
      ${stats.responses ? `<small>Difficulty ${fmt(stats.difficulty)}/5 · ${pct(stats.again)} would take again</small>` : ''}</span>
    ${icon('chevron')}
  </a>`;
}
function teacherPage(id) {
  const t = teacher(id);
  if (!t) return empty('Teacher not found', 'This teacher is not in the catalogue.');
  const reviews = db.reviews.filter(r => r.teacherId === id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const stats = teacherStats(db, id);
  const own = ownReviews().find(r => r.teacherId === id);
  const assignments = db.assignments.filter(a => a.teacherId === id && assignmentActive(db, id, a.courseId));
  const subjects = assignments.map(a => course(a.courseId)).filter(Boolean);
  const years = [...new Set(reviews.map(r => r.submittedYear))].sort().reverse();
  return `<a class="back" href="#${t.archived ? 'archive' : 'teachers'}">${icon('chevron')}Back to ${t.archived ? 'archive' : 'teachers'}</a>
    <div class="detail-head">
      <div><div class="eyebrow">${e(teacherDepartment(t))} ${t.archived ? '· ARCHIVED' : ''}</div>
      <h1>${e(t.name)}</h1><p>${t.archived ? 'Historical student ratings' : subjects.map(c => e(c.name)).join(' · ')}</p></div>
      ${!t.archived ? `<div class="inline wrap">
        ${isPilot ? `<button class="secondary" data-action="suggest-course" data-id="${e(id)}">Share course info</button>` : ''}
        <button class="primary" data-action="review" data-id="${e(id)}">${own ? 'Edit your review' : 'Write an anonymous review'}</button>
      </div>` : ''}
    </div>
    ${t.archived ? '<div class="notice">This teacher is archived. Reviews are preserved as history and new submissions are closed.</div>' : ''}
    <div class="detail-columns"><aside>
      <div class="panel overall-panel">
        <h2>Overall rating</h2>
        <p class="overall-score" aria-label="${stats.count ? `${fmt(stats.overall)} out of 5` : 'No ratings yet'}"><strong>${fmt(stats.overall)}</strong><span>/ 5</span></p>
        <p class="overall-count">${stats.count ? `${stats.count} ${stats.count === 1 ? 'rating' : 'ratings'} · All years` : 'No ratings yet'}</p>
        ${[5, 4, 3, 2, 1].map(n => {
          const count = reviews.filter(r => r.overall === n).length;
          return `<div class="distribution"><span>${LABELS[n - 1]}</span><progress value="${count}" max="${reviews.length || 1}" aria-label="${LABELS[n - 1]} ratings"></progress><span>${count}</span></div>`;
        }).join('')}
      </div>
      <div class="panel snapshot-panel">
        <h3>Course snapshot</h3>
        ${subjects.length ? subjects.map(c => {
          const stats = courseStats(db, c.id, id);
          return `<p class="small spread"><a href="#course/${e(c.id)}">${e(c.name)}</a><span class="snapshot-score">${fmt(stats.difficulty)} / 5</span></p>`;
        }).join('') : '<p class="small muted">No courses listed yet.</p>'}
        ${subjects.length ? '<p class="small muted">Higher difficulty scores mean a more challenging course.</p>' : ''}
      </div>
      <div class="notice">Reviews are anonymous to other readers. A student ID appears in place of your name and email.</div>
    </aside><section>
      <div class="spread section-heading"><h2>Student Ratings</h2>
      <select id="review-year" aria-label="Filter reviews by submission school year">${options([['', 'All school years'], ...years.map(year => [year, year])])}</select></div>
      <div id="review-list">${reviews.length ? reviews.map(r => reviewCard(r)).join('') : empty('No student ratings yet', 'Share your experience with this teacher.')}</div>
    </section></div>`;
}
function studentName(authorId) { return authorId ? `Student-${authorId}` : 'Student'; }
function reviewAuthor(review, own) {
  if (!isPilot) return { name: own ? 'Demo student' : 'Sample student' };
  const authorId = review.authorId || (own ? db.account?.authorId : undefined);
  const profile = db.authors.get(authorId) ?? (own ? db.account : undefined);
  return { name: studentName(authorId), ...profile };
}
function reviewCard(review, onlyCourse = '', showTeacher = false, showActions = true) {
  const t = teacher(review.teacherId);
  const own = showActions && isOwnReview(review);
  const ownEntry = own && isPilot ? ownReviews().find(entry => entry.publicId === (review.publicId || review.id)) : review;
  const author = reviewAuthor(review, own);
  const status = own && isPilot ? { pending: 'Unpublished', rejected: 'Removed by moderation' }[ownEntry.status] : '';
  const courses = review.courses.filter(course => !onlyCourse || course.courseId === onlyCourse);

  return `<article class="review">
    <div class="review-header">
      <div class="review-byline">
        <strong>${e(author.name)}</strong>
        <strong class="review-rating" aria-label="${review.overall} out of 5">${review.overall}/5</strong>
        ${author.graduationYear != null ? `<span class="review-detail">Class of ${author.graduationYear}</span>` : ''}
        ${author.weightedGpa != null ? `<span class="review-detail">Weighted GPA ${author.weightedGpa.toFixed(2)}</span>` : ''}
        <span class="review-detail">Grade ${review.grade} at submission</span>
      </div>
      ${own ? '<span class="pill review-own">Your review</span>' : ''}
    </div>
    ${showTeacher && t ? `<a class="review-teacher" data-department="${DEPARTMENTS.indexOf(t.department)}" href="#teacher/${e(t.id)}">${e(t.name)}</a>` : ''}
    ${status ? `<p class="review-status muted small">${status}</p>` : ''}
    ${courses.map(entry => `<div class="review-course">
      <div class="review-course-line">
        <h3><a href="#course/${e(entry.courseId)}">${e(course(entry.courseId)?.name || 'Archived course')}</a></h3>
        <div class="review-meta">
          <span>Difficulty <strong>${entry.difficulty}/5</strong></span>
          <span>Take again: <strong>${againText(entry.again)}</strong></span>
          <span>Taken <strong>${e(entry.takenYear)}</strong></span>
          ${!assignmentActive(db, review.teacherId, entry.courseId) ? '<span>Archived assignment</span>' : ''}
        </div>
      </div>
      ${entry.feedback ? `<p>${e(entry.feedback)}</p>` : ''}
    </div>`).join('')}
    ${showActions ? `<div class="review-actions">${own
      ? `${t && !t.archived ? `<button data-action="review" data-id="${e(t.id)}">Edit</button>` : ''}<button class="danger" data-action="delete-review" data-id="${e(isPilot ? review.teacherId : review.id)}">Delete</button>`
      : `<button class="quiet" data-action="report" data-id="${e(review.id)}">Report review</button>`}</div>` : ''}
  </article>`;
}
function coursePage(routeId) {
  const c = courseForPage(routeId);
  if (!c) return empty('Course not found', 'This course is not in the catalogue.');
  const id = c.id;
  const assignments = db.assignments.filter(a => a.courseId === id && assignmentActive(db, a.teacherId, id));
  const title = `<div><div class="eyebrow">${e(c.group)}</div><h1>${e(c.name)}</h1>
    <p>See what students have said about this course.</p></div>`;
  const manageButton = isPilot && canModerate() ? `<a class="button-link secondary" href="#manage-course/${e(id)}">Manage course</a>` : '';
  const back = `<a class="back" href="#courses">${icon('chevron')}Back to courses</a>`;
  const detail = DEPARTMENTS.indexOf(c.department);
  if (!assignments.length) {
    return `<div class="course-detail" data-department="${detail}">${back}
      <div class="detail-head">${title}${manageButton}</div>
      <div class="panel unassigned-course"><h2>No teachers listed yet</h2>
      ${isPilot ? `<p class="muted">Know a teacher who teaches this course? Our data is incomplete - let us know.</p>
        <button class="secondary" data-action="suggest-course" data-course="${e(id)}">Share course info</button>` : ''}</div>
    </div>`;
  }
  const stats = courseStats(db, id);
  const reviews = db.reviews.filter(r => assignmentActive(db, r.teacherId, id) && r.courses.some(entry => entry.courseId === id));
  return `<div class="course-detail" data-department="${detail}">${back}
    <div class="detail-head">${title}<div class="inline wrap">
      <button data-action="correction" data-id="${e(id)}">Suggest a change</button>${manageButton}
    </div></div>
    <div class="stats-strip course-stats">
      <div class="stat"><strong>${fmt(stats.difficulty)}<span> / 5</span></strong><span>average difficulty</span></div>
      <div class="stat"><strong>${pct(stats.again)}</strong><span>would take again</span></div>
      <div class="stat"><strong>${stats.responses}</strong><span>${stats.responses === 1 ? 'course response' : 'course responses'}</span></div>
    </div>
    <h2>Compare teachers</h2>
    <p class="muted small">The course average weights each student response equally. “Would take again” is the percentage answering Yes, including Maybe and No in the total.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Teacher</th><th>Course difficulty</th><th>Would take again</th><th>Responses</th><th></th></tr></thead>
      <tbody>${assignments.map(a => {
        const t = teacher(a.teacherId);
        if (!t) return '';
        const teacherStats = courseStats(db, id, t.id);
        return `<tr><td>
          <a class="course-teacher" data-department="${DEPARTMENTS.indexOf(t.department)}" href="#teacher/${e(t.id)}">${e(t.name)}</a>
          <span class="table-subtitle">${e(teacherDepartment(t))}</span>
        </td><td>${fmt(teacherStats.difficulty)} / 5</td><td>${pct(teacherStats.again)}</td><td>${teacherStats.responses}</td>
        <td><button data-action="review" data-id="${e(t.id)}" data-course="${e(id)}">Review anonymously</button></td></tr>`;
      }).join('')}</tbody>
    </table></div>
    <div class="section-space">
      <h2 class="course-experiences-title">Experiences in this course</h2>
      ${reviews.length ? reviews.map(r => reviewCard(r, id, true)).join('') : empty('No current course reviews', 'Reviews will appear here when students share their experiences.')}
    </div>
  </div>`;
}
function myReviews() { const reviews = ownReviews(); return `<div class="detail-head"><div><div class="eyebrow">YOUR PERSPECTIVE</div><h1>My reviews</h1><p>One review per teacher. Room for every course you took.</p></div><button class="primary" data-action="choose-teacher">Write an anonymous review</button></div><div class="notice">Other readers see your student ID, grade at submission, and any optional profile details you share. Your name and email stay off your reviews. ${isPilot ? 'Your reviews and edits appear immediately in the directory.' : 'These demo reviews are saved only in this browser.'}</div>${reviews.map(r => reviewCard(r,'',true)).join('') || empty('Your story starts here','Choose a teacher and share what the next student should know.')}`; }
function archivePage() {
  const archived = db.teachers.filter(t => t.archived).sort(compareTeachers);
  const assignments = db.assignments.filter(a => a.archived || teacher(a.teacherId)?.archived || course(a.courseId)?.archived);
  return `<div class="eyebrow">THE SCHOOL ARCHIVE</div><h1 class="section-space">A record of past classrooms.</h1><p class="muted">Past teachers and course assignments live here. Their reviews are preserved, but do not contribute to current course averages.</p><h2 class="section-space">Archived teachers</h2><div class="cards">${archived.map(t => `<article class="teacher-card"><a class="card-main" href="#teacher/${t.id}"><span class="pill">Archived</span><h3 class="section-space">${e(t.name)}</h3><p class="muted small">${e(teacherDepartment(t))} · ${teacherStats(db,t.id).count} historical reviews</p></a></article>`).join('') || empty('No archived teachers','Teachers moved out of the current catalogue will appear here.')}</div><h2 class="section-space">Historical course assignments</h2><div class="table-wrap"><table><thead><tr><th>Teacher</th><th>Course</th><th>Difficulty</th><th>Responses</th><th></th></tr></thead><tbody>${assignments.map(a => {const s=courseStats(db,a.courseId,a.teacherId,true);return `<tr><td>${e(teacher(a.teacherId)?.name)}</td><td>${e(course(a.courseId)?.name)}</td><td>${fmt(s.difficulty)} / 5</td><td>${s.responses}</td><td><button data-action="history" data-id="${a.teacherId}" data-course="${a.courseId}">View reviews</button></td></tr>`}).join('') || '<tr><td colspan="5">No archived assignments.</td></tr>'}</tbody></table></div>`;
}
function moderationPage() {
  const reports = db.reports.filter(r => r.status === 'open');
  const requests = db.requests.filter(r => r.status === 'open');
  return `<div class="detail-head"><div><div class="eyebrow">COMMUNITY CARE</div><h1>Moderator workspace</h1><p>Keep the catalogue useful and the conversation respectful.</p></div><span class="pill">${isPilot ? 'Moderator access' : 'Demo moderator access'}</span></div><div class="notice">${isPilot ? 'Review course suggestions and reports here.' : 'Everyone using this demo can open moderation.'}</div><h2>Reported reviews <span class="muted">(${reports.length})</span></h2>${reports.map(report => {const published = db.reviews.find(r => r.id === report.reviewId); const r = !isPilot || published?.revision === report.revision ? published : undefined;return `<div class="panel"><div class="spread"><h3>${e(teacher(r?.teacherId)?.name || 'Removed review')}</h3><span class="pill">${e(report.reason)}</span></div><p class="small muted">${e(report.details || 'No additional details.')}</p>${r ? reviewCard(r,'',false,false) : '<p>This version of the review is no longer published.</p>'}<div class="inline wrap"><button data-action="dismiss-report" data-id="${report.id}">Dismiss report</button>${r ? `<button class="danger" data-action="remove-review" data-id="${e(report.reviewId)}">Remove review</button>` : ''}</div></div>`}).join('') || empty('All clear for now','Reported reviews appear here for moderator review.')}<h2 class="section-space">Course suggestions and corrections <span class="muted">(${requests.length})</span></h2>${requests.map(request => `<div class="panel"><span class="pill">${e(request.kind)}</span>
    ${request.courseName ? `<h3 class="suggestion-title">${e(request.courseName)}${request.teacherId ? ` · ${e(teacher(request.teacherId)?.name || 'Teacher unavailable')}` : ''}</h3>` : ''}
    ${request.details ? `<p class="suggestion-details">${e(request.details)}</p>` : ''}
    <div class="inline wrap">${request.courseName && teacher(request.teacherId) && !teacher(request.teacherId).archived
      ? `<button class="primary" data-action="add-assignment" data-id="${e(request.id)}">Add assignment</button>` : ''}
    <button data-action="resolve-request" data-id="${e(request.id)}">Mark resolved</button></div></div>`).join('') || empty('No pending changes','Student suggestions will appear here.')}<div class="spread section-space"><h2>Manage teachers</h2><button data-action="add-teacher">Add teacher</button></div><div class="table-wrap"><table><thead><tr><th>Teacher</th><th>Department</th><th>Status</th><th>Actions</th></tr></thead><tbody>${[...db.teachers].sort(compareTeachers).map(t => `<tr><td>${e(t.name)}</td><td>${e(teacherDepartment(t))}</td><td>${t.archived ? 'Archived' : 'Current'}</td><td><div class="table-actions"><button data-action="edit-teacher" data-id="${t.id}">Edit</button><button data-action="toggle-teacher" data-id="${t.id}">${t.archived ? 'Restore' : 'Archive'}</button></div></td></tr>`).join('')}</tbody></table></div><div class="spread section-space"><h2>Manage courses & assignments</h2><div class="inline">
    ${isPilot ? '<a class="button-link secondary" href="#manage-courses">Manage all courses</a>' : '<button data-action="add-course">Add course</button><button data-action="add-assignment">Assign teacher</button>'}</div></div><div class="table-wrap"><table><thead><tr><th>Course</th><th>Teacher</th><th>Status</th><th>Actions</th></tr></thead><tbody>${db.assignments.filter(a => !course(a.courseId)?.archived).map(a => `<tr><td>${e(course(a.courseId)?.name)}</td><td>${e(teacher(a.teacherId)?.name)}</td><td>${assignmentActive(db,a.teacherId,a.courseId) ? 'Current' : 'Archived'}</td><td><button data-action="toggle-assignment" data-id="${a.teacherId}" data-course="${a.courseId}" ${teacher(a.teacherId)?.archived ? 'disabled title="Restore the teacher first"' : ''}>${a.archived ? 'Restore' : 'Archive'}</button></td></tr>`).join('')}</tbody></table></div><p class="small muted section-space">Archiving preserves reviews. Restoring a teacher preserves the individual course assignment settings.</p>`;
}

function manageCoursesPage() {
  const entries = [...db.courses].sort((a, b) => Number(!!a.archived) - Number(!!b.archived) ||
    a.name.localeCompare(b.name, 'en', { numeric: true }));
  return `<a class="back" href="#moderation">${icon('chevron')}Back to moderation</a>
    <div class="detail-head"><div><h1>Manage courses</h1></div><button class="primary" data-action="add-course">Add course</button></div>
    <label class="search manage-course-search">${icon('search')}<input id="manage-course-search" type="search"
      placeholder="Search courses by name or subject" aria-label="Search managed courses" autocomplete="off"></label>
    <div class="table-wrap"><table><thead><tr><th>Course</th><th>Subject</th><th>Status</th><th></th></tr></thead><tbody>
      ${entries.map(c => `<tr data-managed-course="${e(searchKey([c.name, c.group || c.department].join(' ')))}">
        <td>${e(c.name)}</td><td>${e(c.group || c.department)}</td><td>${c.archived ? 'Removed' : 'Listed'}</td>
        <td><a class="button-link" aria-label="Manage ${e(c.name)}" href="#manage-course/${e(c.id)}">Manage</a></td></tr>`).join('')}
    </tbody></table></div>
    <p id="manage-course-empty" class="muted" hidden>No matching courses.</p>`;
}
function manageCoursePage(id) {
  const c = course(id);
  if (!c) return empty('Course not found', 'Use Manage courses to choose another course.');
  const teachers = db.assignments.filter(a => a.courseId === id && teacher(a.teacherId))
    .sort((a, b) => compareTeachers(teacher(a.teacherId), teacher(b.teacherId)));
  return `<a class="back" href="#manage-courses">${icon('chevron')}Back to all courses</a>
    <div class="detail-head"><div><div class="eyebrow">${e(c.group || c.department)}${c.archived ? ' · Removed' : ''}</div><h1>${e(c.name)}</h1></div>
      <div class="inline wrap">${c.archived
        ? `<button class="primary" data-action="archive-course" data-id="${e(id)}">Restore course</button>`
        : `<button data-action="rename-course" data-id="${e(id)}">Edit name</button>
           <button class="danger" data-action="archive-course" data-id="${e(id)}">Delete course</button>`}</div>
    </div>
    <div class="spread"><h2>Teacher assignments</h2>
      ${!c.archived ? `<button class="primary" data-action="assign-course-teacher" data-id="${e(id)}">Assign teacher</button>` : ''}</div>
    ${teachers.length ? `<div class="table-wrap"><table><thead><tr><th>Teacher</th><th>Status</th><th></th></tr></thead>
      <tbody>${teachers.map(assignment => {
        const t = teacher(assignment.teacherId);
        return `<tr><td><a href="#teacher/${e(t.id)}">${e(t.name)}</a></td>
          <td>${t.archived ? 'Teacher archived' : assignment.archived ? 'Assignment archived' : c.archived ? 'Course removed' : 'Assigned'}</td>
          <td>${c.archived || (assignment.archived && t.archived) ? '' : `<button class="${assignment.archived ? '' : 'danger'}"
            data-action="toggle-assignment" data-id="${e(t.id)}" data-course="${e(id)}">${assignment.archived ? 'Restore assignment' : 'Remove assignment'}</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="muted section-space">No teachers assigned yet.</p>'}`;
}
function openModal(title, body, footer = '', eyebrow = '') {
  modal.innerHTML = `<div class="modal-head"><div>${eyebrow ? `<div class="eyebrow">${e(eyebrow)}</div>` : ''}<h2 id="modal-title">${e(title)}</h2></div><button data-action="close-modal" aria-label="Close dialog">×</button></div>${body}${footer}`;
  if (!modal.open) modal.showModal();
}
function simpleForm(title, fields, onSubmit, button = 'Save', note = '') {
  openModal(title, `<form id="simple-form"><div class="modal-body">${note ? `<p class="small muted">${e(note)}</p>` : ''}${fields}<p class="error" id="form-error" role="alert"></p></div><div class="modal-footer"><button type="button" data-action="close-modal">Cancel</button><button class="primary" type="submit">${e(button)}</button></div></form>`);
  const form = document.querySelector('#simple-form');
  form.addEventListener('submit', event => submitForm(event, onSubmit));
}
async function submitForm(event, submit) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  try {
    await submit(new FormData(form));
  } catch (error) {
    form.querySelector('.error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
function field(label, content) { return `<div class="field"><label><span class="control-label">${e(label)}</span>${content}</label></div>`; }
function showAccount() {
  const account = db?.account;
  if (!account) return;
  const year = new Date().getFullYear();
  const years = Array.from({ length: 13 }, (_, index) => year + 6 - index);
  if (account.graduationYear && !years.includes(account.graduationYear)) years.push(account.graduationYear);
  const joined = new Date(account.joinedAt).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'America/New_York' });
  simpleForm('Your Account',
    `<p class="student-account-name">${e(studentName(account.authorId))}</p>
    <dl class="account-stats"><div><dt>Date joined</dt><dd>${e(joined)}</dd></div>
      <div><dt>Reviews written</dt><dd>${ownReviews().length}</dd></div></dl>
    <p class="account-sharing"><strong>Public on your reviews.</strong> Anyone signed in to the site can see the details you choose to share below. Leave either field blank to hide it.</p>
    <div class="form-grid">
      ${field('Graduation year (optional)', `<select name="graduationYear">${options([['','Choose a class year'], ...years.map(value => [value, `Class of ${value}`])], account.graduationYear ?? '')}</select>`)}
      ${field('Weighted GPA (optional)', `<input name="weightedGpa" type="number" min="0" max="10" step="0.01" placeholder="e.g. 4.18" value="${e(account.weightedGpa ?? '')}">`)}
    </div><button type="button" class="account-signout" data-action="signout">Sign out</button>`,
    data => pilotMutation('update-account', {
      graduationYear: data.get('graduationYear') === '' ? null : Number(data.get('graduationYear')),
      weightedGpa: data.get('weightedGpa') === '' ? null : Number(data.get('weightedGpa')),
    }, 'Profile saved.'), 'Save public details');
}
function confirmAction(title, message, callback, label = 'Confirm') {
  simpleForm(title, `<p>${e(message)}</p>`, () => { callback(); modal.close(); persist(); render(); }, label);
}
function currentTeachers() {
  return db.teachers.filter(teacher => !teacher.archived).sort(compareTeachers);
}
let nextPickerId = 0;

function searchPicker(label, name, choices, selected = '', allowCustom = false) {
  const id = `picker-${++nextPickerId}`;
  const displayed = choices.find(([value]) => value === selected)?.[1] ?? selected;
  const subject = label.toLowerCase();
  return `<div class="field searchable-picker" data-picker data-picker-label="${e(subject)}">
    <label class="control-label" for="${id}">${e(label)}</label>
    <div class="picker-control">
      <input id="${id}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false"
        aria-controls="${id}-choices"${allowCustom ? ` aria-describedby="${id}-hint"` : ''}
        required autocomplete="off" spellcheck="false" placeholder="Search or choose a ${e(subject)}"
        value="${e(displayed)}" data-picker-input>
      <span class="picker-chevron" aria-hidden="true"></span>
    </div>
    <input type="hidden" name="${e(name)}" value="${e(selected)}" data-picker-value>
    <div class="picker-popup" data-picker-popup hidden>
      <ul id="${id}-choices" class="picker-choices" role="listbox" aria-label="${e(label)} options">
        ${choices.map(([value, text], i) => `<li id="${id}-choice-${i}" role="option" aria-selected="${selected === value}" data-value="${e(value)}">${e(text)}</li>`).join('')}
        ${allowCustom ? `<li id="${id}-custom" role="option" aria-selected="false" data-picker-custom hidden></li>` : ''}
      </ul>
      <p class="picker-empty muted" role="status" data-picker-empty hidden>No matches.</p>
    </div>
    ${allowCustom ? `<p id="${id}-hint" class="picker-hint muted">If your course is missing, type its name and choose the custom course option.</p>` : ''}
  </div>`;
}
function teacherSelect(selected = '') {
  return searchPicker('Teacher', 'teacher',
    currentTeachers().map(t => [t.id, `${t.name} · ${teacherDepartment(t)}`]), selected);
}
function coursePicker(selected = '') {
  const names = new Map();
  for (const { name } of listedCourses()) {
    const key = normalizeCourseName(name).toLowerCase();
    if (!names.has(key)) names.set(key, name);
  }
  const canonical = names.get(normalizeCourseName(selected).toLowerCase());
  const choices = [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return searchPicker('Course', 'course-name', choices.map(name => [name, name]), canonical ?? selected, true);
}

function searchKey(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
function highlightPicker(input, option) {
  const picker = input.closest('[data-picker]');
  picker.querySelector('[data-highlighted]')?.removeAttribute('data-highlighted');
  if (option) {
    option.dataset.highlighted = '';
    input.setAttribute('aria-activedescendant', option.id);
  } else {
    input.removeAttribute('aria-activedescendant');
  }
}
function openPicker(input, query = '') {
  const picker = input.closest('[data-picker]');
  const words = searchKey(query).trim().split(/\s+/).filter(Boolean);
  const choices = [...picker.querySelectorAll('[role="option"]:not([data-picker-custom])')];
  const matches = choices.filter(option => {
    option.hidden = !words.every(word => searchKey(option.textContent).includes(word));
    return !option.hidden;
  });
  const custom = picker.querySelector('[data-picker-custom]');
  if (custom) {
    const name = normalizeCourseName(query);
    custom.hidden = !name || choices.some(option => searchKey(option.dataset.value) === searchKey(name));
    custom.dataset.value = name;
    custom.textContent = `Use “${name}” as a custom course`;
  }
  picker.querySelector('[data-picker-empty]').hidden = !!matches.length;
  const popup = picker.querySelector('[data-picker-popup]');
  popup.hidden = false;
  popup.querySelector('ul').scrollTop = 0;
  input.setAttribute('aria-expanded', 'true');
  highlightPicker(input, words.length ? matches[0] ?? (custom && !custom.hidden ? custom : null) : null);
}
function closePicker(input) {
  input.closest('[data-picker]').querySelector('[data-picker-popup]').hidden = true;
  input.setAttribute('aria-expanded', 'false');
  highlightPicker(input, null);
}
function selectPickerOption(input, option) {
  const picker = input.closest('[data-picker]');
  const chosen = option.dataset.value;
  picker.querySelector('[data-picker-value]').value = chosen;
  picker.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected', 'false');
  option.setAttribute('aria-selected', 'true');
  input.value = option.hasAttribute('data-picker-custom') ? chosen : option.textContent;
  input.setCustomValidity('');
  input.focus();
  closePicker(input);
}
modal.addEventListener('focusin', event => {
  const input = event.target;
  if (input.matches('[data-picker-input]')) {
    openPicker(input, input.closest('[data-picker]').querySelector('[data-picker-value]').value ? '' : input.value);
  }
});
modal.addEventListener('focusout', event => {
  if (event.target.matches('[data-picker-input]')) closePicker(event.target);
});
modal.addEventListener('input', event => {
  const input = event.target;
  if (!input.matches('[data-picker-input]')) return;
  const picker = input.closest('[data-picker]');
  picker.querySelector('[data-picker-value]').value = '';
  picker.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected', 'false');
  input.setCustomValidity(input.value.trim() ? `Choose a ${picker.dataset.pickerLabel} from the list.` : '');
  openPicker(input, input.value);
});
modal.addEventListener('mousedown', event => {
  if (event.target.closest('[data-picker] [role="option"]')) event.preventDefault();
});
modal.addEventListener('click', event => {
  const target = event.target;
  if (target.matches('[data-picker-input]') && target.getAttribute('aria-expanded') === 'false') {
    openPicker(target, target.closest('[data-picker]').querySelector('[data-picker-value]').value ? '' : target.value);
  }
  const option = target.closest('[data-picker] [role="option"]');
  if (option) selectPickerOption(option.closest('[data-picker]').querySelector('[data-picker-input]'), option);
});
modal.addEventListener('keydown', event => {
  const input = event.target;
  if (!input.matches('[data-picker-input]')) return;
  const open = input.getAttribute('aria-expanded') === 'true';
  if (open && event.key === 'Escape') {
    event.preventDefault();
    closePicker(input);
    return;
  }
  const picker = input.closest('[data-picker]');
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!open) openPicker(input, picker.querySelector('[data-picker-value]').value ? '' : input.value);
    const choices = [...picker.querySelectorAll('[role="option"]:not([hidden])')];
    if (!choices.length) return;
    const index = choices.findIndex(option => option.hasAttribute('data-highlighted'));
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = index === -1 ? (step === 1 ? 0 : choices.length - 1) : Math.max(0, Math.min(index + step, choices.length - 1));
    highlightPicker(input, choices[next]);
    choices[next].scrollIntoView({ block: 'nearest' });
  }
  if (open && event.key === 'Enter') {
    event.preventDefault();
    const active = picker.querySelector('[data-highlighted]');
    if (active) selectPickerOption(input, active);
  }
});

function pickedCourse(picker) {
  return normalizeCourseName(picker.querySelector('[data-picker-value]').value);
}
function normalizeCourseName(name) {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ');
}
function courseSelection(name) {
  const normalized = normalizeCourseName(String(name ?? ''));
  if (!normalized) throw new Error('Enter a course name.');
  const match = db.courses.find(course => normalizeCourseName(course.name).toLowerCase() === normalized.toLowerCase());
  if (match?.archived) throw new Error('This course was removed from the catalogue.');
  return match ? { courseId: match.id } : { courseName: normalized };
}
function suggestCourse(teacherId, courseId) {
  simpleForm('Share course info',
    '<p class="small muted"><strong>We don’t have a complete list of which courses each teacher teaches.</strong> You can help by adding the courses you know for one teacher. Send the form again for each additional teacher.</p>' +
    teacherSelect(teacherId) +
    `<div data-suggestion-courses>${coursePicker(courseId ? courseForPage(courseId)?.name : undefined)}</div>` +
    '<button type="button" class="secondary" data-more-suggestions>Add another course</button>' +
    '<div class="suggestion-notes">' + field('Notes (optional)', '<textarea name="details" maxlength="500"></textarea>') + '</div>',
    data => pilotMutation('suggest-course', {
      teacherId: data.get('teacher'),
      courseNames: [...courses.querySelectorAll('[data-picker]')].map(pickedCourse),
      details: String(data.get('details')).trim(),
    }, 'Course information sent. Open the form again to share courses for another teacher.'), 'Send course info');
  const form = modal.querySelector('form');
  const courses = form.querySelector('[data-suggestion-courses]');
  const add = form.querySelector('[data-more-suggestions]');
  form.addEventListener('click', event => {
    if (event.target.closest('[data-more-suggestions]')) {
      if (courses.children.length >= 20) return toast('You can send up to 20 courses at a time.');
      courses.insertAdjacentHTML('beforeend', `<div class="suggestion-course-row">${coursePicker()}
        <button class="quiet" type="button" data-remove-suggestion aria-label="Remove this course">Remove</button></div>`);
      courses.lastElementChild.querySelector('input').focus();
    }
    const remove = event.target.closest('[data-remove-suggestion]');
    if (remove) {
      remove.closest('.suggestion-course-row').remove();
      add.focus();
    }
  });
}
function assignCourse(requestId) {
  const suggestion = db.requests.find(request => request.id === requestId);
  return simpleForm('Add course assignment',
    teacherSelect(suggestion?.teacherId) + coursePicker(suggestion?.courseName),
    data => pilotMutation('archive-assignment', {
      teacherId: data.get('teacher'), ...courseSelection(pickedCourse(modal.querySelector('[name="course-name"]').closest('[data-picker]'))), archived: false,
    }, 'Course assignment saved.'), 'Save assignment');
}
function courseReviewFields(years, entry) {
  const validYears = [...new Set([...years, ...(entry ? [entry.takenYear] : [])])];
  return `<div class="form-grid">
    ${field('Difficulty', `<select name="difficulty" required>${options([['','Choose difficulty'],[1,'1 · Very easy'],[2,'2 · Manageable'],[3,'3 · Moderate'],[4,'4 · Challenging'],[5,'5 · Very challenging']], entry?.difficulty || '')}</select>`)}
    ${field('Would you take it again with this teacher?', `<select name="again" required>${options([['','Choose an answer'],['yes','Yes'],['maybe','Maybe'],['no','No']], entry?.again || '')}</select>`)}
  </div>
  ${field('School year you took the course', `<select name="year" required>${options(validYears.map(year => [year, year]), entry?.takenYear || years[0])}</select>`)}
  ${field('Course feedback (optional)', `<textarea name="feedback" maxlength="1500" placeholder="What should another student know?">${e(entry?.feedback || '')}</textarea>`)}`;
}
function showReview(teacherId, preselect = '') {
  const t = teacher(teacherId);
  if (!t || t.archived) return toast('This teacher is unavailable for reviews.');
  const old = ownReviews().find(review => review.teacherId === teacherId);
  const assignments = db.assignments.filter(a => a.teacherId === teacherId && assignmentActive(db, teacherId, a.courseId) && course(a.courseId));
  const currentYear = Number(schoolYear().slice(0, 4));
  const years = Array.from({ length: 5 }, (_, i) => `${currentYear - i}–${String(currentYear - i + 1).slice(-2)}`);
  const existing = assignments.map(({ courseId }) => {
    const entry = old?.courses.find(course => course.courseId === courseId);
    const checked = !!entry || preselect === courseId;
    return `<div class="course-select" data-course-entry="${e(courseId)}">
      <label class="course-toggle"><input type="checkbox" name="include-course" ${checked ? 'checked' : ''}>${e(course(courseId).name)}</label>
      <fieldset class="course-fields" ${checked ? '' : 'hidden disabled'}>${courseReviewFields(years, entry)}</fieldset>
    </div>`;
  });
  const hasArchived = old?.courses.some(course => !assignmentActive(db, teacherId, course.courseId));
  openModal(old ? `Edit your anonymous review of ${t.name}` : `Anonymously Review ${t.name}`, `<form id="review-form"><div class="modal-body">
    <p class="small muted review-privacy"><strong>Review anonymously.</strong> Your name and email stay private. Readers see your student ID, grade, and any profile details you choose to share.</p>
    <fieldset class="field"><legend class="field-label">Overall teacher experience</legend><div class="rating-choices">
      ${LABELS.map((label, i) => `<label class="choice"><input type="radio" name="overall" value="${i + 1}" required ${old?.overall === i + 1 ? 'checked' : ''}><span><b>${i + 1}</b>${label}</span></label>`).join('')}
    </div></fieldset>
    ${field('Grade at submission', `<select name="grade" required ${isPilot && old ? 'disabled' : ''}>${options([[9,'Grade 9'],[10,'Grade 10'],[11,'Grade 11'],[12,'Grade 12']], old?.grade || 11)}</select>`)}
    <h3>Courses you took <span class="muted">(optional)</span></h3>
    <div class="review-course-entries">${existing.join('')}</div>
    ${isPilot ? `<button type="button" class="secondary" data-add-course>${icon('plus')} Add a course</button>` : ''}
    ${hasArchived ? '<p class="small muted section-space">Your feedback on archived courses will be kept.</p>' : ''}
    <p class="error" id="review-error" role="alert"></p></div>
    <div class="modal-footer"><small>Keep names and identifying details out of your written feedback.</small>
    <button class="primary" type="submit">${old ? 'Save changes' : 'Publish review'}</button></div></form>`);

  const form = document.querySelector('#review-form');
  const entries = form.querySelector('.review-course-entries');
  form.addEventListener('change', event => {
    if (event.target.name !== 'include-course') return;
    const fields = event.target.closest('[data-course-entry]').querySelector('fieldset');
    fields.hidden = fields.disabled = !event.target.checked;
  });
  form.addEventListener('click', event => {
    if (event.target.closest('[data-add-course]')) {
      if (entries.querySelectorAll('[data-course-entry] fieldset:not(:disabled)').length >= 20) {
        return toast('You can include up to 20 courses per review.');
      }
      entries.insertAdjacentHTML('beforeend', `<div class="course-select" data-course-entry="">
        <fieldset class="course-fields">${coursePicker()}${courseReviewFields(years)}
        <button type="button" class="quiet" data-remove-course>Remove course</button></fieldset>
      </div>`);
      entries.lastElementChild.querySelector('[data-picker-input]').focus();
    }
    const remove = event.target.closest('[data-remove-course]');
    if (remove) {
      remove.closest('[data-course-entry]').remove();
      form.querySelector('[data-add-course]').focus();
    }
  });
  form.addEventListener('submit', event => submitForm(event, data => {
    const courses = [];
    for (const entry of entries.querySelectorAll('[data-course-entry]')) {
      const fields = entry.querySelector('fieldset');
      if (fields.disabled) continue;
      const value = name => fields.querySelector(`[name="${name}"]`).value;
      courses.push({
        ...(entry.dataset.courseEntry ? { courseId: entry.dataset.courseEntry } : courseSelection(pickedCourse(fields.querySelector('[data-picker]')))),
        difficulty: Number(value('difficulty')), again: value('again'), feedback: value('feedback').trim(), takenYear: value('year'),
      });
    }
    const input = { teacherId, overall: Number(data.get('overall')), grade: isPilot && old ? old.grade : Number(data.get('grade')), courses };
    if (isPilot) return pilotMutation('save-review', { ...input, revision: old?.revision ?? null }, old ? 'Review updated.' : 'Review published.');
    saveReview(db, input);
    const saved = persist();
    modal.close();
    render();
    if (saved) toast(old ? 'Review updated.' : 'Review published.');
  }));
}

document.addEventListener('input', event => {
  if (event.target.id === 'manage-course-search') {
    const query = searchKey(event.target.value).trim();
    let found = 0;
    for (const row of document.querySelectorAll('[data-managed-course]')) {
      row.hidden = !row.dataset.managedCourse.includes(query);
      if (!row.hidden) found++;
    }
    document.querySelector('#manage-course-empty').hidden = found > 0;
  }
  if (event.target.id === 'search') {
    filters.query = event.target.value;
    updateResults(currentRoute);
  }
});
document.addEventListener('change', event => {
  if (['course-level', 'department', 'rating', 'difficulty', 'again', 'sort'].includes(event.target.id)) {
    filters[event.target.id === 'course-level' ? 'level' : event.target.id] = event.target.value;
    updateResults(currentRoute);
  }
  if (event.target.id === 'review-year') { const id = currentRoute.split('/')[1]; const reviews = db.reviews.filter(r => r.teacherId === id && (!event.target.value || r.submittedYear === event.target.value)).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)); document.querySelector('#review-list').innerHTML = reviews.map(r => reviewCard(r)).join('') || empty('No reviews in this school year','Choose another year.'); }
});
document.addEventListener('click', event => {
  if (event.target.closest('.skip-link')) {
    event.preventDefault();
    const main = document.querySelector('#main');
    if (main) { main.focus(); main.scrollIntoView(); }
    else document.querySelector('[data-action="enter"]')?.focus();
    return;
  }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const { action, id, course:courseId } = button.dataset;
  if (isPilot && ['enter', 'signout', 'account', 'about'].includes(action)) {
    if (action === 'account') return showAccount();
    if (action === 'about') return openModal('How the pilot works', '<div class="modal-body"><p>Submit one overall rating per teacher and separate feedback for each course. Reviews and edits are published immediately.</p><p>Reviews are anonymous to other readers. Your name and email stay private, and your reviews appear under your student ID. Leave identifying details out of written feedback.</p></div>');
    if (action === 'signout') return void pilot.signOut().catch(error => toast(error.message));
    loadingPilot = true;
    pilotMessage = '';
    render();
    const request = pilotRequest;
    return void pilot.signIn().then(({ user }) => {
      if (request === pilotRequest) return pilotSession(user);
    }).catch(error => {
      pilotMessage = error.code === 'auth/popup-closed-by-user' ? 'Sign-in was canceled.' : error.message;
      loadingPilot = false;
      render();
    });
  }
  if (action === 'enter') { signedIn = true; try { sessionStorage.setItem('mcrt-demo-session','yes'); } catch {} render(); return; }
  if (action === 'close-modal') return modal.close();
  if (isPilot && !signedIn) return;
  if (action === 'toggle-subgroup') {
    if (teacherSubgroupSort.has(id)) teacherSubgroupSort.delete(id);
    else teacherSubgroupSort.add(id);
    updateResults('teachers', id);
    return;
  }
  if (action === 'clear-filters') { filters = freshFilters(); render(); return; }
  if (action === 'account') return openModal('Demo student', '<div class="modal-body"><p>You are exploring as a fictional student. School Google authentication is not connected.</p><p class="muted">Reviews are stored in this browser. Closing the demo session does not delete them.</p><button data-action="signout">Leave demo session</button></div>');
  if (action === 'signout') { signedIn = false; try { sessionStorage.removeItem('mcrt-demo-session'); } catch {} modal.close(); render(); return; }
  if (action === 'about') return openModal('A little context goes a long way.', `<div class="modal-body"><p>Find teachers, compare course difficulty, and read student perspectives. Each student gets one overall rating per teacher, with separate difficulty, recommendations, and feedback for each course.</p><p>Teacher ratings: 1 Awful · 2 OK · 3 Good · 4 Great · 5 Awesome. Difficulty: 1 Very easy through 5 Very challenging.</p><p>Your name stays off reviews; your grade and original submission school year are shown. Student moderators can review reports without seeing reviewer names or emails.</p><p class="muted">This demo uses fictional sample content and stores changes in your browser. Login and moderator access are simulated. Course enrollment is self-reported.</p></div>`);
  if (action === 'choose-teacher') return simpleForm('Who would you like to review?', teacherSelect(), data => showReview(data.get('teacher')), 'Continue');
  if (action === 'review') return showReview(id,courseId);
  if (isPilot && action === 'delete-review') {
    const review = ownReviews().find(entry => entry.teacherId === id);
    if (!review) return;
    return simpleForm('Delete your review?', '<p>This permanently deletes your review and removes it from the directory.</p>', () =>
      pilotMutation('delete-review', { teacherId: id, revision: review.revision }, 'Review deleted.'), 'Delete review');
  }
  if (isPilot && action === 'remove-review') {
    if (!canModerate()) return;
    const review = db.reviews.find(entry => entry.id === id);
    if (!review) return;
    return simpleForm('Remove this review?', '<p>The review will be removed from the directory.</p>', () =>
      pilotMutation(action, { reviewId: id, revision: review.revision }, 'Review removed.'), 'Remove review');
  }
  if (action === 'delete-review') return confirmAction('Delete your review?', 'This removes your teacher rating and all course feedback from the local demo.', () => {db.reviews=db.reviews.filter(r => r.id !== id || r.author !== DEMO_USER);db.reports.forEach(r => {if(r.reviewId === id) r.status='resolved'});toast('Review deleted.');},'Delete review');
  if (action === 'report') {
    if (!isPilot && db.reports.some(r => r.reviewId === id && r.status === 'open')) return toast('This review is already in the moderation queue.');
    return simpleForm('Report this review', field('Reason', `<select name="reason">${options(['Personal attack','Personal information','Discriminatory content','Spam or unrelated content','Other concern'].map(r => [r,r]))}</select>`) + field('Additional details (optional)', '<textarea name="details" maxlength="1000" placeholder="Help moderators understand the concern."></textarea>'), data => {
      if (isPilot) {
        const review = db.reviews.find(entry => entry.id === id);
        return pilotMutation('report', { reviewId: id, revision: review?.revision, reason: data.get('reason'), details: String(data.get('details')).trim() }, 'Report sent to moderation.');
      }
      db.reports.push({id:crypto.randomUUID(),reviewId:id,reason:data.get('reason'),details:String(data.get('details')).trim(),status:'open'});persist();modal.close();toast('Report sent to the local moderation queue.');},'Submit report','Reports do not automatically hide a review. A moderator will review it.');
  }
  if (isPilot && action === 'suggest-course') return suggestCourse(id, courseId);
  if (isPilot && action === 'report-missing-course') return simpleForm('Report a missing course',
    field('Course name', '<input name="courseName" maxlength="100" required>') +
    field('Notes (optional)', '<textarea name="details" maxlength="500" placeholder="Include the official course title or code if you know it."></textarea>'),
    data => pilotMutation('report-missing-course', {
      courseName: normalizeCourseName(data.get('courseName')), details: String(data.get('details')).trim(),
    }, 'Missing course reported.'), 'Send report',
    'Tell us about a course you took that is missing from the dropdown. You can still use “Enter a custom course” when writing a review.');
  if (action === 'correction') return simpleForm('Suggest a catalogue change',field('Type of change', `<select name="kind">${options(['Missing teacher','Missing course','Wrong course assignment','Teacher no longer at school','Other correction'].map(r => [r,r]))}</select>`) + field('What needs updating?', `<textarea name="details" maxlength="1500" required placeholder="Include the teacher, course, and what needs to change.">${id ? e(course(id)?.name || '') + ': ' : ''}</textarea>`), data => { const details=String(data.get('details')).trim(); if(!details) throw new Error('Describe the change.');if(isPilot) return pilotMutation('suggest-change', {kind:data.get('kind'), details}, 'Suggestion sent to moderation.');db.requests.push({id:crypto.randomUUID(),kind:data.get('kind'),details,status:'open'});persist();modal.close();toast('Suggestion added to the moderator queue.'); }, 'Send suggestion');
  if (isPilot && ['dismiss-report', 'resolve-request'].includes(action)) {
    if (!canModerate()) return;
    button.disabled = true;
    return void pilotMutation(action, { id }, 'Queue updated.').catch(error => toast(error.message)).finally(() => { button.disabled = false; });
  }
  if (isPilot && action === 'toggle-teacher') {
    if (!canModerate()) return;
    const archived = !teacher(id)?.archived;
    return simpleForm(archived ? 'Archive this teacher?' : 'Restore this teacher?',
      '<p>Review history will be preserved.</p>', () =>
      pilotMutation('archive-teacher', { teacherId: id, archived }, archived ? 'Teacher archived.' : 'Teacher restored.'), 'Confirm');
  }
  if (isPilot && action === 'toggle-assignment') {
    if (!canModerate()) return;
    const archived = !db.assignments.find(a => a.teacherId === id && a.courseId === courseId)?.archived;
    return simpleForm(archived ? 'Archive this assignment?' : 'Restore this assignment?',
      '<p>Review history will be preserved.</p>', () =>
      pilotMutation('archive-assignment', { teacherId: id, courseId, archived }, archived ? 'Assignment archived.' : 'Assignment restored.'), 'Confirm');
  }
  if (isPilot && ['add-teacher', 'edit-teacher', 'add-course', 'add-assignment', 'archive-course', 'rename-course', 'assign-course-teacher'].includes(action) && !canModerate()) return;
  if (isPilot && action === 'rename-course') {
    const c = course(id);
    return simpleForm('Edit course name',
      field('Course name', `<input name="name" maxlength="100" required value="${e(c.name)}">`),
      data => pilotMutation('rename-course', { id, name: data.get('name') }, 'Course name updated.'), 'Save name');
  }
  if (isPilot && action === 'archive-course') {
    const archived = !course(id).archived;
    return simpleForm(archived ? 'Delete this course?' : 'Restore this course?',
      archived ? '<p>This removes the course and its teacher assignments from the active directory. Existing reviews stay in the archive.</p>'
        : '<p>This returns the course and its active assignments to the directory.</p>',
      () => pilotMutation('archive-course', { id, archived }, archived ? 'Course removed.' : 'Course restored.'),
      archived ? 'Delete course' : 'Restore course');
  }
  if (isPilot && action === 'assign-course-teacher') return simpleForm('Assign a teacher', teacherSelect(),
    data => pilotMutation('archive-assignment', { teacherId: data.get('teacher'), courseId: id, archived: false },
      'Course assignment saved.'), 'Save assignment');
  if (action === 'dismiss-report') {db.reports.find(r => r.id === id).status='dismissed';persist();render();return toast('Report dismissed.');}
  if (action === 'resolve-request') {db.requests.find(r => r.id === id).status='resolved';persist();render();return toast('Request marked resolved.');}
  if (action === 'remove-review') return confirmAction('Remove this review?', 'The teacher rating and all associated course feedback will be removed from this demo.', () => {db.reviews=db.reviews.filter(r => r.id !== id);db.reports.forEach(r => {if(r.reviewId===id) r.status='resolved'});toast('Review removed.');},'Remove review');
  if (action === 'toggle-teacher') {const t=teacher(id);return confirmAction(`${t.archived ? 'Restore' : 'Archive'} ${t.name}?`,t.archived ? 'Return this teacher to the current catalogue. Individually archived assignments stay archived.' : 'Move this teacher and their course history to the archive. New reviews will be closed.',() => {t.archived=!t.archived;toast(t.archived ? 'Teacher archived.' : 'Teacher restored.');},t.archived ? 'Restore' : 'Archive');}
  if (action === 'toggle-assignment') {const a=db.assignments.find(a => a.teacherId===id && a.courseId===courseId);return confirmAction(a.archived ? 'Restore this assignment?' : 'Archive this assignment?',a.archived ? 'This teacher will appear as currently teaching this course again. Historical ratings will be included in its current average.' : 'Preserve past reviews in the archive and exclude this assignment from current course averages.',() => {a.archived=!a.archived;toast(a.archived ? 'Assignment archived.' : 'Assignment restored.');},a.archived ? 'Restore' : 'Archive');}
  if (action === 'add-teacher' || action === 'edit-teacher') {
    const t = teacher(id);
    return simpleForm(t ? 'Edit teacher' : 'Add a teacher',
      field('Teacher name', `<input name="name" required maxlength="80" value="${e(t?.name || '')}">`) +
      field('Last name for sorting (optional)', `<input name="lastName" maxlength="80" value="${e(t?.lastName || '')}">`) +
      field('Department', `<select name="department">${options(DEPARTMENTS.map(d => [d, d]), t?.department)}</select>`) +
      field('Department detail (optional)', `<input name="departmentDetail" maxlength="100" value="${e(t?.departmentDetail || '')}" placeholder="e.g. Physics">`),
      data => {
        const values = Object.fromEntries([...data.entries()].map(([key, value]) => [key, value.trim()]));
        if (!values.name) throw new Error('Enter a teacher name.');
        if (isPilot) return pilotMutation('save-teacher', { ...(t ? { id: t.id } : {}), ...values }, 'Teacher saved.');
        if (t) Object.assign(t, values);
        else db.teachers.push({ id: crypto.randomUUID(), ...values, archived: false });
        persist();
        modal.close();
        render();
        toast(t ? 'Teacher updated.' : 'Teacher added.');
      });
  }
  if (isPilot && action === 'add-course') return simpleForm('Add a course',
    field('Course name', '<input name="name" required maxlength="100">') +
    field('Department', `<select name="department">${options(DEPARTMENTS.map(d => [d,d]))}</select>`),
    data => pilotMutation('add-course', { name: data.get('name'), department: data.get('department') }, 'Course added.'), 'Add course');
  if (action === 'add-course') return simpleForm('Add a course',coursePicker() + field('Department',`<select name="department">${options(DEPARTMENTS.map(d => [d,d]))}</select>`),data=>{const name=pickedCourse(modal.querySelector('[data-picker]'));if(!name)throw new Error('Enter a course name.');db.courses.push({id:crypto.randomUUID(),name,department:data.get('department')});persist();modal.close();render();toast('Course added. Assign a teacher to show it in the directory.');});
  if (isPilot && action === 'add-assignment') return assignCourse(id);
  if (action === 'add-assignment') return simpleForm('Assign a teacher to a course',teacherSelect() + searchPicker('Course', 'course', db.courses.map(c => [c.id, c.name])),data=>{const teacherId=data.get('teacher'),courseId=data.get('course');const existing=db.assignments.find(a=>a.teacherId===teacherId&&a.courseId===courseId);if(existing&&!existing.archived)throw new Error('This teacher already teaches this course.');if(existing)existing.archived=false;else db.assignments.push({teacherId,courseId,archived:false});persist();modal.close();render();toast('Course assignment saved.');});
  if (action === 'history') {const reviews=db.reviews.filter(r=>r.teacherId===id&&r.courses.some(c=>c.courseId===courseId));return openModal(`${teacher(id)?.name} · ${course(courseId)?.name}`,`<div class="modal-body"><p class="small muted">Archived assignment · Historical reviews</p>${reviews.map(r=>reviewCard(r,courseId)).join('') || empty('No historical reviews','No reviews were submitted for this assignment.')}</div>`);}
});
window.addEventListener('hashchange', () => { modal.close(); render(); window.scrollTo(0,0); });
if (!isPilot) window.addEventListener('storage', event => { if(event.key === STORE && event.newValue) {try{const next=JSON.parse(event.newValue);if(next.version===1){db=normalizeDepartments(next);if(!modal.open)render();}}catch{}} });
render();

if (isPilot) {
  import('./pilot.js').then(async ({ connectPilot }) => {
    pilot = await connectPilot(mode);
    pilot.subscribe(pilotSession);
  }).catch(error => {
    pilotMessage = error.message;
    loadingPilot = false;
    render();
  });
}
