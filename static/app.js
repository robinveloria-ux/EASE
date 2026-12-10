
// Exact EASE SVG Logo
function renderEaseLogo(variant = 'light', isSidebar = false) {
  const width = isSidebar ? 185 : 220;
  const isDark = variant === 'dark';
  const e1 = isDark ? '#f5f5f5' : '#303030', a1 = isDark ? '#f5f5f5' : '#171717', s1 = isDark ? '#f5f5f5' : '#171717', e2 = isDark ? '#f5f5f5' : '#303030';
  return `<svg width="${width}" height="${isSidebar ? 64 : 78}" viewBox="0 0 260 88" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="cursorMetal-${variant}" x1="150" y1="6" x2="230" y2="74" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#e5e9f0" />
            <stop offset="45%" stop-color="#9aa2b1" />
            <stop offset="100%" stop-color="#4c5361" />
          </linearGradient>
          <filter id="cursorShadow-${variant}" x="135" y="0" width="120" height="88" filterUnits="userSpaceOnUse">
            <feDropShadow dx="3" dy="6" stdDeviation="3.5" flood-color="#000000" flood-opacity="0.32" />
          </filter>
        </defs>
        <path d="M12 26H46V34H22V44H42V52H22V64H46V72H12V26Z" fill="${e1}" />
        <path d="M64 26H82V32H88V72H78V56H62V72H52V32H58V26H64ZM62 36V48H78V36H62Z" fill="${a1}" />
        <path d="M102 26H130V34H106V44H126V50H132V66H126V72H98V64H122V52H102V46H96V32H102V26Z" fill="${s1}" />
        <path d="M142 26H176V34H152V44H172V52H152V64H176V72H142V26Z" fill="${e2}" />
        <g filter="url(#cursorShadow-${variant})">
          <path d="M164 12L232 42L204 51L221 71L209 80L192 59L175 76L164 12Z" fill="url(#cursorMetal-${variant})" stroke="#f8fafc" stroke-width="1.5" stroke-linejoin="round" />
        </g>
      </svg>`;
}

function renderPasswordToggle(inputId) {
  return `<button class="password-toggle" type="button" aria-label="Show password" aria-controls="${inputId}" aria-pressed="false" onclick="togglePasswordVisibility('${inputId}', this)">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"></path>
      <circle cx="12" cy="12" r="2.5"></circle>
      <path class="password-toggle-slash" d="m3 3 18 18"></path>
    </svg>
  </button>`;
}

function togglePasswordVisibility(inputId, button) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const showPassword = input.type === 'password';
  input.type = showPassword ? 'text' : 'password';
  button.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
  button.setAttribute('aria-pressed', String(showPassword));
  button.querySelector('.password-toggle-slash').style.display = showPassword ? 'none' : '';
}

const state = {
  user: JSON.parse(localStorage.getItem('ease_user') || 'null'),
  authMode: 'home',
  adminRefreshTimer: null,
  bookingRefreshTimer: null,
  isRefreshing: false,
  regRole: 'student',
  page: 'dashboard',
  db: { users: [], appointments: [], availability: [], periods: [], notifications: [], valid_emails: [], roster: [], dsa_meta: {} },
  booking: { adviserId: null, date: '', dateLabel: '', time: '', recs: [], calendarMonth: '' },
  availabilityDraft: null,
  adminTab: 'students',
  adminSearch: '',
  studentYearFilter: 'All Years',
  studentSectionFilter: 'All Sections',
  rosterImportReport: null,
  adviserYearFilter: 'All Years',
  adviserTypeFilter: 'All Types',
  adviserProgressDate: '',
  selectedAdviserId: 'adv-3',
  scanResult: null,
  scanRequestId: 0,
  scannerStream: null,
  scannerTimer: null
};

const VIEW_STATE_STORAGE_KEY = 'ease_view_state';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function restoreViewState() {
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem(VIEW_STATE_STORAGE_KEY) || '{}');
  } catch (error) {
    console.warn('Could not restore the saved EASE view state.', error);
    return;
  }
  if (!saved || typeof saved !== 'object') return;
  if (typeof saved.page === 'string') state.page = saved.page;
  if (['students', 'advisers', 'unregistered'].includes(saved.adminTab)) state.adminTab = saved.adminTab;
  if (typeof saved.adminSearch === 'string') state.adminSearch = saved.adminSearch.slice(0, 2000);
  if (typeof saved.studentYearFilter === 'string') state.studentYearFilter = saved.studentYearFilter;
  if (typeof saved.studentSectionFilter === 'string') state.studentSectionFilter = saved.studentSectionFilter;
  if (typeof saved.adviserYearFilter === 'string') state.adviserYearFilter = saved.adviserYearFilter;
  if (typeof saved.adviserTypeFilter === 'string') state.adviserTypeFilter = saved.adviserTypeFilter;
  if (/^\d{4}-\d{2}-\d{2}$/.test(saved.adviserProgressDate || '')) state.adviserProgressDate = saved.adviserProgressDate;
  if (saved.booking && typeof saved.booking === 'object') {
    state.booking = {
      ...state.booking,
      adviserId: typeof saved.booking.adviserId === 'string' ? saved.booking.adviserId : null,
      date: /^\d{4}-\d{2}-\d{2}$/.test(saved.booking.date || '') ? saved.booking.date : '',
      dateLabel: typeof saved.booking.dateLabel === 'string' ? saved.booking.dateLabel : '',
      time: typeof saved.booking.time === 'string' ? saved.booking.time : ''
    };
  }
}

function saveViewState() {
  if (!state.user) return;
  const saved = {
    page: state.page,
    adminTab: state.adminTab,
    adminSearch: state.adminSearch,
    studentYearFilter: state.studentYearFilter,
    studentSectionFilter: state.studentSectionFilter,
    adviserYearFilter: state.adviserYearFilter,
    adviserTypeFilter: state.adviserTypeFilter,
    adviserProgressDate: state.adviserProgressDate,
    booking: {
      adviserId: state.booking.adviserId,
      date: state.booking.date,
      dateLabel: state.booking.dateLabel,
      time: state.booking.time
    }
  };
  try {
    sessionStorage.setItem(VIEW_STATE_STORAGE_KEY, JSON.stringify(saved));
  } catch (error) {
    console.warn('Could not save the EASE view state.', error);
  }
}

function setRouteHash(page, replace = false) {
  const destination = `${window.location.pathname}${window.location.search}#${encodeURIComponent(page)}`;
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` === destination) return;
  const method = replace ? 'replaceState' : 'pushState';
  window.history[method]({ easePage: page }, '', destination);
}

function clearRouteHash() {
  if (!window.location.hash) return;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
}

function pageFromRoute() {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return '';
  }
}

function clearLocalSession() {
  state.user = null;
  state.authMode = 'home';
  state.page = 'dashboard';
  localStorage.removeItem('ease_user');
  try {
    sessionStorage.removeItem(VIEW_STATE_STORAGE_KEY);
  } catch (error) {
    console.warn('Could not clear the saved EASE view state.', error);
  }
  clearRouteHash();
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3000);
}

function applyTheme(theme) {
  const t = theme || localStorage.getItem('ease_theme') || 'light';
  document.body.classList.toggle('dark', t === 'dark');
  localStorage.setItem('ease_theme', t);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Server returned a non-JSON response (${res.status})`);
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function loadState() {
  state.db = await api('/api/state');
  if (state.user) {
    const fresh = state.db.users.find(u => u.id === state.user.id);
    if (fresh) {
      state.user = fresh;
      localStorage.setItem('ease_user', JSON.stringify(fresh));
      applyTheme(fresh.theme);
    }
  }
}

function getAppointmentPeriodId(appointment) {
  if (appointment.period_id) return appointment.period_id;
  const period = state.db.periods.find(p => p.start_date <= appointment.date && appointment.date <= p.end_date);
  return period ? period.id : null;
}

function renderEvaluationResult(appointment) {
  if (!appointment.evaluation_result) return '';
  const isComplete = appointment.evaluation_result === 'Complete';
  return `<span class="badge badge-${isComplete ? 'completed' : 'incomplete'}" aria-label="Evaluation ${isComplete ? 'complete' : 'incomplete'}">${isComplete ? '✓ Complete' : '! Incomplete'}</span>`;
}

function isStudentEvaluated(student) {
  const latestSession = state.db.appointments
    .filter(a => a.student_id === student.id && a.status !== 'Cancelled')
    .slice()
    .reverse()[0];
  return latestSession ? latestSession.evaluation_result === 'Complete' : Boolean(student.evaluated);
}

function getAppointmentStudentType(appointment) {
  const student = state.db.users.find(s => s.id === appointment.student_id);
  return student ? student.student_type : appointment.student_type;
}

function clockToMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const meridiem = (match[3] || '').toUpperCase();
  if (minute > 59 || hour > 24 || (hour === 24 && minute)) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === 'PM' ? 12 : 0);
  } else if (hour === 24) {
    hour = 0;
  }
  return hour * 60 + minute;
}

function formatClock(minutes) {
  const hour24 = Math.floor(minutes / 60) % 24;
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${String(minutes % 60).padStart(2, '0')} ${suffix}`;
}

function localDateLabel(value, short = false) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat('en', short
    ? { weekday: 'short', day: 'numeric' }
    : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function bookingPeriod() {
  return state.db.periods.find(period => period.status === 'Open');
}

function studentClassConflict(date, start, end) {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = (new Date(year, month - 1, day).getDay() + 6) % 7;
  return (state.user.class_schedule || []).some(meeting =>
    Number(meeting.day) === weekday
    && start < Number(meeting.end_min)
    && end > Number(meeting.start_min)
  );
}

function getAdviserSlots(adviserId) {
  const period = bookingPeriod();
  if (!period) return [];
  const slotLength = Math.max(1, Number(period.slot_length) || 30);
  const now = new Date();
  const today = localDateKey(now);
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const slots = [];
  const seenSlots = new Set();
  state.db.availability
    .filter(item => item.adviser_id === adviserId && item.status === 'Open'
      && item.date >= period.start_date && item.date <= period.end_date && item.date >= today)
    .forEach(item => {
      const start = clockToMinutes(item.start_time);
      const end = clockToMinutes(item.end_time);
      if (start === null || end === null || end <= start) return;
      for (let minute = start; minute + slotLength <= end; minute += slotLength) {
        if (item.date === today && minute <= currentMinute) continue;
        const slotKey = `${item.date}:${minute}`;
        if (seenSlots.has(slotKey)) continue;
        seenSlots.add(slotKey);
        const occupied = state.db.appointments.filter(appointment =>
          appointment.adviser_id === adviserId
          && appointment.date === item.date
          && appointment.status !== 'Cancelled'
          && clockToMinutes(appointment.time) === minute
        ).length;
        const timeCapacity = state.db.availability.reduce((total, availability) => {
          if (availability.adviser_id !== adviserId || availability.date !== item.date
            || availability.status !== 'Open') return total;
          const availabilityStart = clockToMinutes(availability.start_time);
          const availabilityEnd = clockToMinutes(availability.end_time);
          if (availabilityStart === null || availabilityEnd === null
            || minute < availabilityStart || minute + slotLength > availabilityEnd
            || (minute - availabilityStart) % slotLength) return total;
          return total + Math.max(0, Number(availability.capacity) || 1);
        }, 0);
        const bookedThisHour = state.db.appointments.filter(appointment =>
          appointment.adviser_id === adviserId
          && appointment.date === item.date
          && appointment.status !== 'Cancelled'
          && Math.floor(clockToMinutes(appointment.time) / 60) === Math.floor(minute / 60)
        ).length;
        const status = occupied >= timeCapacity || bookedThisHour >= 5 ? 'busy'
          : studentClassConflict(item.date, minute, minute + slotLength) ? 'conflict'
            : 'open';
        slots.push({
          adviserId,
          date: item.date,
          time: formatClock(minute),
          start: minute,
          end: minute + slotLength,
          status
        });
      }
    });
  return slots;
}

function getAvailabilityHourlyCounts(adviserId, date, startTime, endTime) {
  const period = bookingPeriod();
  const slotLength = Math.max(1, Number(period?.slot_length) || 30);
  const currentSlotsByHour = new Map();
  const proposedSlotsByHour = new Map();
  const projectedSlotsByHour = new Map();
  const addRange = (slotsByHour, startTimeValue, endTimeValue) => {
    const start = clockToMinutes(startTimeValue);
    const end = clockToMinutes(endTimeValue);
    if (start === null || end === null || end <= start) return;
    for (let minute = start; minute + slotLength <= end; minute += slotLength) {
      const hour = Math.floor(minute / 60);
      if (!slotsByHour.has(hour)) slotsByHour.set(hour, new Set());
      slotsByHour.get(hour).add(minute);
    }
  };

  state.db.availability
    .filter(item => item.adviser_id === adviserId && item.date === date && item.status === 'Open')
    .forEach(item => addRange(currentSlotsByHour, item.start_time, item.end_time));
  currentSlotsByHour.forEach((slots, hour) => {
    projectedSlotsByHour.set(hour, new Set(slots));
  });
  addRange(proposedSlotsByHour, startTime, endTime);
  proposedSlotsByHour.forEach((slots, hour) => {
    if (!projectedSlotsByHour.has(hour)) projectedSlotsByHour.set(hour, new Set());
    slots.forEach(minute => projectedSlotsByHour.get(hour).add(minute));
  });
  const hours = new Set([...currentSlotsByHour.keys(), ...projectedSlotsByHour.keys()]);
  return Array.from(hours)
    .map(hour => ({
      hour,
      current: currentSlotsByHour.has(hour) ? currentSlotsByHour.get(hour).size : 0,
      projected: projectedSlotsByHour.has(hour) ? projectedSlotsByHour.get(hour).size : 0,
      proposed: proposedSlotsByHour.has(hour) ? proposedSlotsByHour.get(hour).size : 0
    }))
    .sort((a, b) => a.hour - b.hour);
}

function updateAvailabilityLimitNotice() {
  const notice = document.getElementById('availabilityLimitNotice');
  const submitButton = document.getElementById('addAvailabilityButton');
  if (!notice || !submitButton || !state.user) return;
  const date = document.getElementById('avDate').value;
  const counts = getAvailabilityHourlyCounts(
    state.user.id,
    date,
    document.getElementById('avStart').value,
    document.getElementById('avEnd').value
  );
  const overLimit = counts.some(item => item.projected > 5);
  const full = counts.some(item => item.current >= 5);
  const addingToFullHour = counts.some(item => item.current >= 5 && item.proposed > 0);
  const formatCounts = key => counts.filter(item => item[key] > 0).map(item => {
    const hour = formatClock(item.hour * 60).replace(':00', '');
    const count = item[key];
    return count >= 5
      ? `${hour}: FULL (5-slot hourly maximum reached)`
      : `${hour}: ${count} slot${count === 1 ? '' : 's'}`;
  }).join(' · ');
  const current = formatCounts('current');
  const projected = formatCounts('projected');
  const messages = [
    current ? `Currently open: ${current}` : `No slots currently open for ${date}.`,
    projected ? `After adding this range: ${projected}` : ''
  ];
  if (overLimit) messages.push('This range exceeds the 5-slot hourly maximum.');
  else if (addingToFullHour) messages.push('A selected hour is FULL; remove or change that hour to add availability.');
  notice.textContent = messages.filter(Boolean).join(' ');
  notice.style.color = overLimit || full ? 'var(--danger)' : 'var(--text-muted)';
  submitButton.disabled = overLimit || addingToFullHour;
}

function updateAvailabilityDraft() {
  const date = document.getElementById('avDate');
  const start = document.getElementById('avStart');
  const end = document.getElementById('avEnd');
  const capacity = document.getElementById('avCapacity');
  if (!date || !start || !end) return;
  const capacityValue = capacity
    ? Math.min(5, Math.max(1, parseInt(capacity.value, 10) || 1))
    : 1;
  if (capacity) capacity.value = String(capacityValue);
  state.availabilityDraft = {
    date: date.value,
    start_time: start.value,
    end_time: end.value,
    capacity: capacityValue
  };
  updateAvailabilityLimitNotice();
}

function availabilityTimeChoices() {
  return Array.from({ length: 65 }, (_, index) => 6 * 60 + index * 15);
}

function updateAvailabilityEndOptions() {
  const startSelect = document.getElementById('avStart');
  const endSelect = document.getElementById('avEnd');
  if (!startSelect || !endSelect) return;
  const start = clockToMinutes(startSelect.value);
  const slotLength = Math.max(1, Number(bookingPeriod()?.slot_length) || 30);
  const previousEnd = clockToMinutes(endSelect.value);
  const choices = availabilityTimeChoices().filter(minute =>
    start !== null && minute >= start + slotLength
  );
  endSelect.innerHTML = choices.map(minute =>
    `<option value="${formatClock(minute)}">${formatClock(minute)}</option>`
  ).join('');
  if (choices.includes(previousEnd)) endSelect.value = formatClock(previousEnd);
  else if (choices.length) endSelect.value = formatClock(choices[0]);
}

function adviserRecommendationStats(adviser, preferredDate, preferredTime) {
  const slots = getAdviserSlots(adviser.id);
  const openSlots = slots.filter(slot => slot.status === 'open');
  const hasPreferred = preferredDate && preferredTime
    ? openSlots.some(slot => slot.date === preferredDate && slot.time === preferredTime)
    : false;
  return { adviser, openSlots, score: (hasPreferred ? 100000 : 0) + openSlots.length };
}

function getBookingAlternatives(excludeSelected = true) {
  const candidates = state.db.users
    .filter(user => user.role === 'adviser' && user.status === 'Active')
    .flatMap(adviser => getAdviserSlots(adviser.id).filter(slot => slot.status === 'open'));
  const selectedMinute = clockToMinutes(state.booking.time);
  const selectedDate = state.booking.date || localDateKey(new Date());
  const [year, month, day] = selectedDate.split('-').map(Number);
  const selectedDay = new Date(year, month - 1, day).getTime();
  return candidates
    .filter(slot => !excludeSelected || slot.date !== state.booking.date || slot.time !== state.booking.time)
    .map(slot => {
      const [slotYear, slotMonth, slotDay] = slot.date.split('-').map(Number);
      const dayDistance = Math.abs(new Date(slotYear, slotMonth - 1, slotDay).getTime() - selectedDay) / 86400000;
      const timeDistance = selectedMinute === null ? 0 : Math.abs(slot.start - selectedMinute) / 1440;
      return { ...slot, adviser: state.db.users.find(user => user.id === slot.adviserId), distance: dayDistance + timeDistance };
    })
    .sort((a, b) => a.distance - b.distance || a.date.localeCompare(b.date) || a.start - b.start)
    .slice(0, 4);
}

function getAdviserDays(adviserId) {
  const period = bookingPeriod();
  if (!period) return [];
  const today = localDateKey(new Date());
  const firstDate = today < period.start_date ? period.start_date : today;
  const dates = new Set();
  const cursorParts = firstDate.split('-').map(Number);
  const endParts = period.end_date.split('-').map(Number);
  const cursor = new Date(cursorParts[0], cursorParts[1] - 1, cursorParts[2]);
  const periodEnd = new Date(endParts[0], endParts[1] - 1, endParts[2]);
  for (let count = 0; cursor <= periodEnd && count < 14; count++, cursor.setDate(cursor.getDate() + 1)) {
    dates.add(localDateKey(cursor));
  }
  state.db.availability
    .filter(item => item.adviser_id === adviserId && item.status === 'Open'
      && item.date >= firstDate && item.date <= period.end_date)
    .forEach(item => dates.add(item.date));
  const slots = getAdviserSlots(adviserId);
  return Array.from(dates).sort().map(date => {
    const daySlots = slots.filter(slot => slot.date === date);
    const open = daySlots.filter(slot => slot.status === 'open').length;
    const availableCount = daySlots.filter(slot => slot.status !== 'busy').length;
    return {
      date,
      label: localDateLabel(date),
      short: localDateLabel(date, true),
      open,
      status: open === 0 ? 'none' : availableCount <= 3 ? 'limited' : 'available'
    };
  });
}

function filterAdviserAppointments(appointments) {
  return appointments.filter(a => {
    const student = state.db.users.find(s => s.id === a.student_id);
    const year = student ? student.year_level : (a.student_year_level || '');
    const type = getAppointmentStudentType(a);
    return (state.adviserYearFilter === 'All Years' || year === state.adviserYearFilter)
      && (state.adviserTypeFilter === 'All Types' || type === state.adviserTypeFilter);
  }).slice().sort((a, b) => {
    const typeA = getAppointmentStudentType(a) === 'Irregular' ? 0 : 1;
    const typeB = getAppointmentStudentType(b) === 'Irregular' ? 0 : 1;
    const openA = a.status === 'Active' || a.status === 'Pending' || a.status === 'Incomplete';
    const openB = b.status === 'Active' || b.status === 'Pending' || b.status === 'Incomplete';
    return Number(!openA) - Number(!openB) || typeA - typeB;
  });
}

function calculateDailyAdviserProgress(appointments, adviserId, date) {
  const scheduled = appointments.filter(appointment =>
    appointment.adviser_id === adviserId
    && appointment.date === date
    && appointment.status !== 'Cancelled'
    && Boolean(appointment.student_id)
  );
  const scheduledStudents = new Set(scheduled.map(appointment => appointment.student_id));
  const evaluatedStudents = new Set(
    scheduled
      .filter(appointment => appointment.status === 'Completed')
      .map(appointment => appointment.student_id)
  );
  const total = scheduledStudents.size;
  const evaluated = evaluatedStudents.size;
  return {
    total,
    evaluated,
    remaining: Math.max(0, total - evaluated),
    percentage: total ? Math.round((evaluated / total) * 100) : 0
  };
}

function renderAdviserFilters() {
  return `
    <div class="gap-8 adviser-filters">
      <label for="adviserYearFilter">Year level</label>
      <select class="form-control" id="adviserYearFilter" style="width:auto" onchange="setAdviserFilter('year',this.value)">
        ${['All Years','1st Year','2nd Year','3rd Year','4th Year'].map(year => `<option ${state.adviserYearFilter === year ? 'selected' : ''}>${year}</option>`).join('')}
      </select>
      <label for="adviserTypeFilter">Student type</label>
      <select class="form-control" id="adviserTypeFilter" style="width:auto" onchange="setAdviserFilter('type',this.value)">
        ${['All Types','Regular','Irregular'].map(type => `<option ${state.adviserTypeFilter === type ? 'selected' : ''}>${type}</option>`).join('')}
      </select>
    </div>`;
}

function decorateTitleIcons(root) {
  const iconPaths = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
    chart: '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 16v-5"/><path d="M12 16V8"/><path d="M16 16v-9"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    list: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    camera: '<path d="M14 5h-4l-2 2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    folder: '<path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v6h5M9 13h7M9 17h7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.7z"/>'
  };
  const icons = [
    ['Welcome,', 'user'], ['Dashboard', 'chart'], ['Book Appointment', 'calendar'],
    ['Appointments', 'list'], ['QR Codes', 'qr'], ['Schedule', 'calendar'],
    ['Students Appointment', 'users'], ['Manage Availability', 'clock'],
    ['QR Scanner', 'camera'], ['Profile', 'user'], ['Notifications', 'bell'],
    ['Manage Users', 'users'], ['Evaluation Periods', 'calendar'],
    ['Next Evaluation', 'check'], ['Upcoming', 'calendar'], ['Past', 'folder'],
    ['Advisers', 'users'], ['Evaluation Details', 'file'],
    ['Semester Appointment Already Exists', 'info'],
    ["Today's Schedule", 'calendar'], ['Evaluation Queue', 'list'],
    ['Recent Registrations', 'users'], ['Evaluation Progress', 'chart'],
    ['Recent Appointments', 'list'], ['Add Available Schedule', 'plus'],
    ['Availability Schedule', 'calendar'], ['Camera & QR Upload', 'camera'],
    ['Scan Result', 'search'], ['Upload user roster', 'upload'],
    ['Unassigned Students', 'users'], ['All Periods', 'calendar'],
    ['Create a New Period', 'plus'], ['Personal Details', 'user'],
    ['Display Settings', 'settings'], ['Notification Settings', 'bell'],
    ['Appointment History', 'list']
  ];
  root.querySelectorAll('.page-title, .card-title').forEach(title => {
    const text = title.textContent.trim();
    const match = icons.find(([label]) => text.startsWith(label));
    if (!match) return;
    const textNode = Array.from(title.childNodes).find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    if (textNode) {
      const label = document.createElement('span');
      label.className = 'title-label';
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.classList.add('title-icon');
      icon.innerHTML = iconPaths[match[1]];
      label.appendChild(icon);
      label.appendChild(document.createTextNode(textNode.textContent));
      title.replaceChild(label, textNode);
    } else {
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('aria-hidden', 'true');
      icon.classList.add('title-icon');
      icon.innerHTML = iconPaths[match[1]];
      title.insertBefore(icon, title.firstChild);
    }
  });
}

function initials(name) {
  return (name || 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

function renderAvatar(user, large = false) {
  const cls = large ? 'avatar avatar-lg' : 'avatar';
  if (user && user.avatar) {
    return `<div class="${cls}"><img src="${user.avatar}" alt="Profile" /></div>`;
  }
  return `<div class="${cls}">${initials(user ? user.name : 'U')}</div>`;
}

function stopScanner() {
  if (state.scannerTimer) { clearInterval(state.scannerTimer); state.scannerTimer = null; }
  if (state.scannerStream) {
    state.scannerStream.getTracks().forEach(t => t.stop());
    state.scannerStream = null;
  }
}

// ---------------- AUTH VIEWS ----------------
function renderHome() {
  const variant = document.body.classList.contains('dark') ? 'dark' : 'light';
  return `
    <div class="landing-page">
      <header class="landing-nav">
        <div class="landing-nav-inner">
          <button class="landing-brand" type="button" aria-label="EASE home" onclick="goHome()">
            ${renderEaseLogo(variant, true)}
          </button>
          <nav class="landing-links" aria-label="Main navigation">
            <a href="#home">Home</a>
            <a href="#about-site">About This Site</a>
            <a href="#about-us">About Us</a>
          </nav>
          <div class="landing-actions">
            <button class="landing-theme" type="button" onclick="toggleLandingTheme()" aria-label="Toggle color theme">${variant === 'dark' ? '☀ Light' : '☾ Dark'}</button>
            <button class="btn btn-outline landing-signin" type="button" onclick="setAuthMode('login')">Sign In</button>
            <button class="btn btn-primary landing-register" type="button" onclick="setAuthMode('register')">Register</button>
          </div>
        </div>
      </header>

      <main>
        <section class="hero-section" id="home">
          <div class="hero-grid landing-container">
            <div class="hero-copy">
              <span class="landing-eyebrow"><span class="eyebrow-dot"></span> A smarter way to prepare for enrollment</span>
              <h1>Academic advising, <span>made easy.</span></h1>
              <p class="hero-description">EASE (Evaluation Application and Scheduling Environment) streamlines pre-enrollment evaluation scheduling with real-time adviser slot synchronization, conflict-free time recommendations, and instant QR code check-in verification.</p>
              <div class="hero-ctas">
                <button class="btn btn-primary landing-cta" type="button" onclick="setAuthMode('register')">Get Started <span aria-hidden="true">→</span></button>
                <button class="btn btn-outline landing-cta-secondary" type="button" onclick="setAuthMode('login')">Sign In</button>
                <a class="learn-more-link" href="#about-site">Learn More <span aria-hidden="true">↓</span></a>
              </div>
              <div class="hero-trust"><span class="trust-check">✓</span> One connected experience for students, advisers, and administrators</div>
            </div>
            <div class="hero-visual">
              <div class="hero-visual-glow"></div>
              <article class="hero-visual-card" aria-label="EASE Digital Evaluation Pass preview">
                <div class="pass-topline">
                  <span class="pass-brand">${renderEaseLogo(variant, true)}</span>
                  <span class="pass-status"><span></span> VERIFIED</span>
                </div>
                <div class="pass-divider"></div>
                <div class="pass-badge">PRE-ENROLLMENT EVALUATION</div>
                <h2>Digital Evaluation Pass</h2>
                <p class="pass-caption">Your advising appointment, always within reach.</p>
                <div class="pass-content">
                  <div class="pass-qr-wrap">
                    <svg class="pass-qr" viewBox="0 0 84 84" role="img" aria-label="QR verification code preview">
                      <rect width="84" height="84" rx="4" fill="white"/>
                      <path fill="#171717" d="M5 5h24v24H5zM9 9v16h16V9zM13 13h8v8h-8zM55 5h24v24H55zM59 9v16h16V9zM63 13h8v8h-8zM5 55h24v24H5zM9 59v16h16V59zM13 63h8v8h-8zM35 5h6v6h-6zM43 5h6v12h-6zM33 17h8v6h-8zM45 21h8v6h-8zM33 29h6v8h-6zM43 33h6v6h-6zM53 33h8v6h-8zM65 33h6v8h-6zM77 33h4v8h-4zM5 33h8v6H5zM17 33h8v8h-8zM29 41h8v6h-8zM41 43h6v8h-6zM51 43h12v6H51zM69 45h10v6H69zM33 53h8v8h-8zM45 55h6v6h-6zM55 53h8v8h-8zM67 55h12v6H67zM33 65h6v14h-6zM43 65h12v6H43zM59 65h6v8h-6zM69 67h10v6H69zM43 75h8v4h-8zM55 75h8v4h-8zM69 77h10v4H69z"/>
                    </svg>
                    <span>SCAN TO CHECK IN</span>
                  </div>
                  <div class="pass-details">
                    <span class="pass-label">EVALUATION STATUS</span>
                    <strong>Ready for advising</strong>
                    <span class="pass-label pass-role-label">BUILT FOR EVERY ROLE</span>
                    <div class="pass-roles">
                      <span><b>01</b> Student</span>
                      <span><b>02</b> Adviser</span>
                      <span><b>03</b> Admin</span>
                    </div>
                  </div>
                </div>
                <div class="pass-footer"><span>SECURE DIGITAL CHECK-IN</span><span class="pass-cursor" aria-hidden="true">↗</span></div>
              </article>
              <div class="floating-note"><span class="floating-note-icon">✓</span><span><strong>Slot confirmed</strong><small>Adviser availability synced</small></span></div>
            </div>
          </div>
        </section>

        <section class="section-block about-site-section" id="about-site">
          <div class="landing-container">
            <div class="section-heading">
              <span class="landing-eyebrow">ABOUT THE PLATFORM</span>
              <h2>Less back-and-forth.<br/><span>More focus on your future.</span></h2>
              <p>EASE digitizes the pre-enrollment advising workflow in one connected platform. Students can find and book available evaluation slots, faculty advisers can coordinate schedules and verify arrivals, and administrators can manage users and evaluation periods.</p>
            </div>
            <div class="feature-grid">
              <article class="feature-card"><span class="feature-icon">◷</span><h3>Scheduling in sync</h3><p>Live adviser availability helps students book a suitable evaluation time with fewer conflicts.</p></article>
              <article class="feature-card"><span class="feature-icon">⌁</span><h3>Smarter recommendations</h3><p>Conflict-free time suggestions help make appointment planning clear and efficient.</p></article>
              <article class="feature-card"><span class="feature-icon">▦</span><h3>Fast QR check-in</h3><p>Digital evaluation passes support instant appointment verification when students arrive.</p></article>
            </div>
            <article class="dsa-project-card">
              <div class="dsa-heading"><span class="dsa-icon">DSA</span><div><span class="landing-eyebrow">BUILT AS A COURSE PROJECT</span><h3>A real application, powered by data structures and algorithms.</h3></div></div>
              <p>This system was developed as a <strong>Final Project for the Data Structures and Algorithms (DSA) course</strong>. Its Python backend demonstrates core data structures including Linked List, Stack, Queue, Binary Search Tree, AVL Tree, and Min-Heap / Priority Queue.</p>
              <p>It also features Linear &amp; Binary Search, Merge Sort, Quick Sort, Tree Traversals, Greedy Load Balancing, Divide &amp; Conquer, Dynamic Programming, and Exhaustive Search.</p>
              <div class="dsa-tags"><span>Python backend</span><span>Core data structures</span><span>Applied algorithms</span></div>
            </article>
          </div>
        </section>

        <section class="section-block about-us-section" id="about-us">
          <div class="landing-container">
            <div class="section-heading section-heading-centered">
              <span class="landing-eyebrow">THE PEOPLE BEHIND EASE</span>
              <h2>Built by future engineers.</h2>
              <p>Project proponents and <strong>3rd Year Computer Engineering Students from Batangas State University</strong></p>
              <span class="campus-badge">College of Engineering · Alangilan Campus</span>
            </div>
            <div class="proponent-grid">
              <article class="proponent-card"><div class="proponent-avatar">SL</div><h3>SHAINA LANCETA</h3><p>Project Proponent</p><span>BS Computer Engineering · 3rd Year</span></article>
              <article class="proponent-card"><div class="proponent-avatar">VM</div><h3>VERONICA MERABIL</h3><p>Project Proponent</p><span>BS Computer Engineering · 3rd Year</span></article>
              <article class="proponent-card"><div class="proponent-avatar">JV</div><h3>JHON ROBIN VELORIA</h3><p>Project Proponent</p><span>BS Computer Engineering · 3rd Year</span></article>
            </div>
          </div>
        </section>
      </main>

      <footer class="landing-footer">
        <div class="landing-container">
          <div class="footer-main">
            <div class="footer-brand">${renderEaseLogo(variant, true)}<p>Evaluation Application and Scheduling Environment</p></div>
            <nav class="footer-links" aria-label="Footer navigation">
              <a href="#home">Home</a><a href="#about-site">About This Site</a><a href="#about-us">About Us</a>
              <button type="button" onclick="setAuthMode('login')">Sign In</button><button type="button" onclick="setAuthMode('register')">Register</button>
            </nav>
          </div>
          <div class="footer-bottom"><span>Batangas State University • BS Computer Engineering • Data Structures and Algorithms Final Project</span><a href="#home">Back to top ↑</a></div>
        </div>
      </footer>
    </div>`;
}

function renderAuth() {
  const variant = document.body.classList.contains('dark') ? 'dark' : 'light';
  if (state.authMode === 'login') {
    return `
      <div class="auth-wrapper">
        <div class="auth-card">
          <div class="auth-logo">
            ${renderEaseLogo(variant, false)}
            <div class="auth-subtitle">Evaluation Application and Scheduling Environment</div>
          </div>
          <a href="#" class="auth-back-home" id="backToHome">← Back to Home</a>
          <form id="loginForm">
            <div class="form-group">
              <label>Username or Email</label>
              <input class="form-control" id="loginIdent" placeholder="Enter your school email or username" required />
            </div>
            <div class="form-group">
              <label>Password</label>
              <div class="password-input-wrap">
                <input class="form-control" id="loginPass" type="password" placeholder="Enter password" required />
                ${renderPasswordToggle('loginPass')}
              </div>
            </div>
            <div style="text-align:right;margin:-6px 0 14px">
              <a href="#" id="goForgot" style="font-size:13px;color:var(--primary);font-weight:700">Forgot password?</a>
            </div>
            <button class="btn btn-primary btn-block" type="submit">Sign In</button>
          </form>
          <div style="margin-top:16px;text-align:center;font-size:13px;color:var(--text-muted)">
            Don't have an account? <a href="#" id="goRegister" style="color:var(--primary);font-weight:700">Register here</a>
          </div>
          <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);font-size:12px;color:var(--text-muted)">
            Accounts require an administrator-approved school email.
          </div>
        </div>
      </div>`;
  }

  if (state.authMode === 'forgot') {
    return `
      <div class="auth-wrapper">
        <div class="auth-card">
          <div class="auth-logo">
            ${renderEaseLogo(variant, false)}
            <div class="auth-subtitle">Password Help</div>
          </div>
          <p>For account security, contact an administrator to reset your password.</p>
          <div style="margin-top:14px;text-align:center;font-size:13px;color:var(--text-muted)">
            <a href="#" id="backToLogin" style="color:var(--primary);font-weight:700">Back to sign in</a>
          </div>
        </div>
      </div>`;
  }

  return `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="auth-logo">
          ${renderEaseLogo(variant, false)}
          <div class="auth-subtitle">Create an Account</div>
        </div>
        <a href="#" class="auth-back-home" id="backToHome">← Back to Home</a>
        <div class="tabs">
          <button class="tab-btn ${state.regRole === 'student' ? 'active' : ''}" onclick="setRegRole('student')">Student</button>
          <button class="tab-btn ${state.regRole === 'adviser' ? 'active' : ''}" onclick="setRegRole('adviser')">Adviser</button>
        </div>
        <form id="registerForm">
          <div class="form-group">
            <label>Full Name</label>
            <input class="form-control" id="regName" placeholder="${state.regRole === 'student' ? 'Dela Cruz, Juan M.' : 'Engr. Full Name'}" required />
          </div>
          <div class="form-group">
            <label>${state.regRole === 'student' ? 'G-Suite Email' : 'School Email'}</label>
            <input class="form-control" id="regEmail" type="email" placeholder="username@g.batstate-u.edu.ph" required />
          </div>
          ${state.regRole === 'student' ? `
            <div class="grid-2" style="gap:10px;margin-bottom:0">
              <div class="form-group">
                <label>Year Level</label>
                <select class="form-control" id="regYear">
                  <option>1st Year</option><option>2nd Year</option><option>3rd Year</option><option>4th Year</option>
                </select>
              </div>
              <div class="form-group">
                <label>Student Type</label>
                <select class="form-control" id="regType">
                  <option>Regular</option><option>Irregular</option>
                </select>
              </div>
            </div>
            <p class="registration-hint">Your username will be your first name followed by the last 3 digits of the SR-Code in your email.</p>
          ` : `
            <div class="form-group">
              <label>Employee / Faculty ID</label>
              <input class="form-control" id="regEmpId" placeholder="FAC-XXXX" required />
            </div>
          `}
          <div class="form-group">
            <label>Password</label>
            <div class="password-input-wrap">
              <input class="form-control" id="regPass" type="password" minlength="12" placeholder="At least 12 characters" required />
              ${renderPasswordToggle('regPass')}
            </div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">Register as ${state.regRole === 'student' ? 'Student' : 'Adviser'}</button>
        </form>
        <div style="margin-top:14px;text-align:center;font-size:13px;color:var(--text-muted)">
          Already have an account? <a href="#" id="goLogin" style="color:var(--primary);font-weight:700">Sign in</a>
        </div>
      </div>
    </div>`;
}

// ---------------- NAVIGATION ----------------
function renderNavIcon(name) {
  const paths = {
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M9 9h12"/>',
    calendarPlus: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18M12 12v6M9 15h6"/>',
    calendarCheck: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 9h18m4 8 2 2 4-4"/>',
    qr: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM19 14h2M19 18v3M14 20h3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>'
  };
  return `<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || paths.layout}</svg>`;
}

function getNavItems(role) {
  if (role === 'student') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout' },
      { id: 'book', label: 'Book Appointment', icon: 'calendarPlus' },
      { id: 'appointments', label: 'Appointments', icon: 'calendarCheck' },
      { id: 'qrcodes', label: 'QR Codes', icon: 'qr' },
      { id: 'profile', label: 'Profile', icon: 'user' },
      { id: 'notifications', label: 'Notifications', icon: 'bell' },
    ];
  }
  if (role === 'adviser') {
    return [
      { id: 'dashboard', label: 'Dashboard', icon: 'layout' },
      { id: 'schedule', label: 'Schedule', icon: 'calendarCheck' },
      { id: 'availability', label: 'Manage Availability', icon: 'calendarPlus' },
      { id: 'student_apts', label: 'Students Appointment', icon: 'calendarCheck' },
      { id: 'scanner', label: 'QR Scanner', icon: 'qr' },
      { id: 'profile', label: 'Profile', icon: 'user' },
      { id: 'notifications', label: 'Notifications', icon: 'bell' },
    ];
  }
  return [
    { id: 'dashboard', label: 'Dashboard', icon: 'layout' },
    { id: 'manage_users', label: 'Manage Users', icon: 'users' },
    { id: 'periods', label: 'Evaluation Periods', icon: 'calendarCheck' },
    { id: 'profile', label: 'Profile', icon: 'user' },
  ];
}

// ---------------- STUDENT PAGES ----------------
function renderBookingCalendar(days) {
  if (!days.length) return '';

  const sortedDays = days.slice().sort((a, b) => a.date.localeCompare(b.date));
  const firstMonth = sortedDays[0].date.slice(0, 7);
  const lastMonth = sortedDays[sortedDays.length - 1].date.slice(0, 7);
  const selectedMonth = /^\d{4}-\d{2}$/.test(state.booking.calendarMonth)
    ? state.booking.calendarMonth : '';
  const monthKey = selectedMonth >= firstMonth && selectedMonth <= lastMonth
    ? selectedMonth
    : (state.booking.date ? state.booking.date.slice(0, 7) : firstMonth);
  state.booking.calendarMonth = monthKey;

  const [year, month] = monthKey.split('-').map(Number);
  const monthStart = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = monthStart.getDay();
  const daysByDate = new Map(sortedDays.map(day => [day.date, day]));
  const cells = [];

  for (let blank = 0; blank < firstWeekday; blank++) {
    cells.push('<span class="booking-calendar-day is-empty" aria-hidden="true"></span>');
  }
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber++) {
    const date = localDateKey(new Date(year, month - 1, dayNumber));
    const day = daysByDate.get(date);
    if (!day) {
      cells.push(`<span class="booking-calendar-day is-outside-availability" aria-hidden="true">${dayNumber}</span>`);
      continue;
    }
    const selected = state.booking.date === date;
    cells.push(`<button type="button" class="booking-calendar-day availability-${day.status} ${selected ? 'selected' : ''}"
      aria-label="${escapeHtml(day.label)}: ${day.open} open slot(s)" aria-pressed="${selected}" title="${day.open} open slot(s)"
      onclick="pickDay('${date}')"><span>${dayNumber}</span><span class="availability-dot" aria-hidden="true"></span></button>`);
  }
  const trailingBlanks = (7 - (cells.length % 7)) % 7;
  for (let blank = 0; blank < trailingBlanks; blank++) {
    cells.push('<span class="booking-calendar-day is-empty" aria-hidden="true"></span>');
  }

  const monthLabel = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(monthStart);
  return `<div class="booking-calendar" role="group" aria-label="Choose an appointment date">
    <div class="booking-calendar-header">
      <button type="button" class="booking-calendar-nav" aria-label="Previous month" ${monthKey <= firstMonth ? 'disabled' : ''} onclick="changeBookingCalendarMonth(-1)">&lsaquo;</button>
      <strong>${monthLabel}</strong>
      <button type="button" class="booking-calendar-nav" aria-label="Next month" ${monthKey >= lastMonth ? 'disabled' : ''} onclick="changeBookingCalendarMonth(1)">&rsaquo;</button>
    </div>
    <div class="booking-calendar-grid booking-calendar-weekdays" aria-hidden="true">
      ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(label => `<span>${label}</span>`).join('')}
    </div>
    <div class="booking-calendar-grid">${cells.join('')}</div>
  </div>`;
}

function renderStudentPage() {
  const u = state.user;
  const myApts = state.db.appointments.filter(a => a.student_id === u.id);
  const activeApts = myApts.filter(a => a.status === 'Active' || a.status === 'Pending');
  const completedApts = myApts.filter(a => a.status === 'Completed' || a.status === 'Incomplete');
  const openPeriod = state.db.periods.find(p => p.status === 'Open');
  const semesterAppointment = openPeriod && myApts.find(a =>
    getAppointmentPeriodId(a) === openPeriod.id && a.status !== 'Cancelled'
  );
  const latestSession = myApts.slice().reverse().find(a => a.status !== 'Cancelled');
  const evaluationComplete = latestSession
    ? latestSession.evaluation_result === 'Complete'
    : Boolean(u.evaluated);
  const evaluationIncomplete = latestSession && latestSession.evaluation_result === 'Incomplete';
  const evaluationStarted = Boolean(latestSession) || evaluationComplete;
  const evaluationProgress = evaluationComplete ? 100 : evaluationStarted ? 50 : 0;
  const progressClass = evaluationProgress === 100 ? 'progress-complete'
    : evaluationProgress >= 75 ? 'progress-nearly'
      : evaluationProgress >= 50 ? 'progress-moderate'
        : evaluationProgress >= 26 ? 'progress-in-progress' : 'progress-low';

  if (state.page === 'dashboard') {
    const nextApt = activeApts[0];
    const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const classSchedule = u.class_schedule || [];
    return `
      <div class="page-header">
        <div>
          <div class="page-title">Welcome, ${u.name}!</div>
          <div class="page-sub">Student ID: ${u.student_id} | ${u.course} - ${u.year_level} (${u.student_type})</div>
        </div>
        <button class="btn btn-primary btn-book-appointment" onclick="nav('book')" ${semesterAppointment ? 'disabled' : ''}>Book Appointment</button>
      </div>
      <div class="grid-3">
        <div class="card stat-card"><div class="stat-num">${myApts.length}</div><div class="stat-label">Total Appointments</div></div>
        <div class="card stat-card"><div class="stat-num">${activeApts.length}</div><div class="stat-label">Pending / Active</div></div>
        <div class="card stat-card"><div class="stat-num">${completedApts.length}</div><div class="stat-label">Past Evaluations</div></div>
      </div>
      <div class="card">
        <div class="card-title">Evaluation Progress <span>${evaluationProgress}%</span></div>
        <div class="progress-bar"><div class="progress-fill ${progressClass}" style="width:${evaluationProgress}%"></div></div>
        <div class="progress-caption">
          ${evaluationComplete ? 'Evaluation complete.' : evaluationIncomplete
            ? 'Evaluation incomplete — follow up with your adviser to reschedule.'
            : evaluationStarted ? 'Appointment booked — evaluation still needs to be completed.'
              : u.student_type === 'Regular'
                ? 'Booking is optional for regular students.'
                : 'No evaluation session yet. Book an appointment to get started.'}
        </div>
        <div class="progress-steps"><span class="${evaluationStarted ? 'step-done' : ''}">1. Session booked</span><span class="${evaluationComplete ? 'step-done' : ''}">2. Evaluation complete</span></div>
      </div>
      <div class="card">
        <div class="card-title">Class Schedule <span class="badge ${classSchedule.length ? 'badge-open' : 'badge-upcoming'}">${classSchedule.length ? 'Uploaded' : 'Optional'}</span></div>
        <p class="schedule-upload-description">Upload or replace your weekly class schedule. Available appointment times will be checked against these class meetings.</p>
        ${classSchedule.length ? `
          <div class="schedule-file-summary">
            <strong>${u.class_schedule_file || 'Current schedule'}</strong>
            <span>${classSchedule.length} recognized class meeting${classSchedule.length === 1 ? '' : 's'}${u.class_schedule_updated_at ? ` · Updated ${u.class_schedule_updated_at}` : ''}</span>
          </div>
          <div class="schedule-meeting-list">
            ${classSchedule.slice(0, 8).map(meeting => `
              <span>${weekdayNames[Number(meeting.day)] || 'Day'} · ${formatClock(Number(meeting.start_min))}–${formatClock(Number(meeting.end_min))}</span>
            `).join('')}
            ${classSchedule.length > 8 ? `<span>+ ${classSchedule.length - 8} more</span>` : ''}
          </div>
        ` : '<p class="schedule-empty-note">No schedule uploaded. Recommendations will use adviser availability only.</p>'}
        <form id="classScheduleForm" class="schedule-upload-form">
          <label class="form-group">
            <span>Schedule file</span>
            <input id="classScheduleFile" class="form-control" type="file" accept=".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp,.bmp,.gif,image/*" required />
          </label>
          <button class="btn btn-outline" type="submit">Upload / Replace Schedule</button>
        </form>
        <div id="classScheduleStatus" class="upload-status" role="status">Supported: PDF, DOCX, XLSX, CSV, TXT, PNG, JPG, WEBP, BMP, and GIF (10 MB max).</div>
      </div>
      <div class="card">
        <div class="card-title">Next Evaluation</div>
        ${nextApt ? `
          <div class="row-between">
            <div>
              <strong>${nextApt.date_label}, ${nextApt.time}</strong><br/>
              <span style="color:var(--text-muted)">${nextApt.purpose} with ${nextApt.adviser_name}</span>
            </div>
            <div class="gap-8">
              <span class="badge badge-active">${nextApt.status}</span>
              ${renderEvaluationResult(nextApt)}
              <button class="btn btn-outline btn-sm" onclick="nav('qrcodes')">View QR Code</button>
            </div>
          </div>
        ` : `<p style="color:var(--text-muted)">No upcoming evaluation scheduled. Click <strong>Book Appointment</strong> to schedule one.</p>`}
      </div>`;
  }

  if (state.page === 'book') {
    if (semesterAppointment) {
      return `
        <div class="page-header">
          <div><div class="page-title">Book Appointment</div><div class="page-sub">One appointment is allowed per student each semester.</div></div>
        </div>
        <div class="card">
          <div class="card-title">Semester Appointment Already Exists</div>
          <p>Your appointment is scheduled for <strong>${semesterAppointment.date_label} at ${semesterAppointment.time}</strong> with ${semesterAppointment.adviser_name}.</p>
          <p style="margin-top:8px;color:var(--text-muted)">If you did not complete or pass the requirements, contact your adviser to reschedule this appointment.</p>
        </div>`;
    }
    const advisers = state.db.users.filter(x => x.role === 'adviser' && x.status === 'Active');
    const rankedAdvisers = advisers.map(adviser =>
      adviserRecommendationStats(adviser, state.booking.date, state.booking.time)
    ).sort((a, b) => b.score - a.score || a.adviser.name.localeCompare(b.adviser.name));
    const selectedAdv = advisers.find(a => a.id === state.booking.adviserId)
      || (rankedAdvisers[0] && rankedAdvisers[0].adviser);
    if (selectedAdv && state.booking.adviserId !== selectedAdv.id) state.booking.adviserId = selectedAdv.id;
    const days = selectedAdv ? getAdviserDays(selectedAdv.id) : [];
    if (state.booking.date && !days.some(day => day.date === state.booking.date)) {
      state.booking.date = '';
      state.booking.dateLabel = '';
      state.booking.time = '';
    }
    if (!state.booking.date && days.length) {
      state.booking.date = days[0].date;
      state.booking.dateLabel = days[0].label;
    }
    const slots = selectedAdv && state.booking.date
      ? getAdviserSlots(selectedAdv.id).filter(slot => slot.date === state.booking.date)
      : [];
    if (state.booking.time && !slots.some(slot => slot.time === state.booking.time && slot.status === 'open')) {
      state.booking.time = '';
    }
    const bestAdviserId = rankedAdvisers[0] && rankedAdvisers[0].score > 0
      ? rankedAdvisers[0].adviser.id : null;
    const alternatives = getBookingAlternatives();
    const hasUploadedSchedule = Boolean((u.class_schedule || []).length);

    return `
      <div class="page-header">
        <div><div class="page-title">Book Appointment</div><div class="page-sub">Select an adviser, day, and open time slot.</div></div>
      </div>
      <div class="priority-notice"><strong>Evaluation priority:</strong> Irregular students are prioritized. Regular students may book if they choose, but booking is optional and they are scheduled after irregular students.</div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Advisers <span class="recommendation-caption">Ranked by open, conflict-free slots</span></div>
          ${advisers.map(a => `
            <button type="button" class="adviser-option ${selectedAdv && selectedAdv.id === a.id ? 'selected' : ''}" onclick="selectAdviser('${a.id}')">
              <span class="adviser-option-head">
                <strong>${a.name}</strong>
                ${a.id === bestAdviserId ? '<span class="recommendation-badge">Recommended</span>' : ''}
              </span>
              <span class="adviser-option-meta">${a.department || 'Department of Engineering'}</span>
              <span class="adviser-option-meta">${rankedAdvisers.find(item => item.adviser.id === a.id)?.openSlots.length || 0} conflict-free opening(s)</span>
            </button>
          `).join('')}
          ${!advisers.length ? '<p class="empty-state">No advisers are currently available.</p>' : ''}
        </div>
        <div class="card">
          <div class="card-title">Evaluation Details</div>
          <div class="form-group">
            <label>Selected Adviser</label>
            <div class="static-field">${selectedAdv ? selectedAdv.name : 'None'}</div>
          </div>
          <div class="form-group">
            <label>Purpose of Evaluation</label>
            <div class="static-field">Pre-enrollment Evaluation</div>
          </div>
          <div class="form-group">
            <label>1. Choose a date</label>
            ${renderBookingCalendar(days)}
            ${!bookingPeriod() ? '<p class="empty-state">There is no open evaluation period.</p>' : !days.length ? '<p class="empty-state">No upcoming availability has been published for this adviser. Choose another adviser or check back later.</p>' : ''}
          </div>
          <div class="booking-options-grid">
            <div class="form-group">
              <label>2. Pick a time</label>
              <div class="slot-grid">
                ${slots.map(slot => `
                  <button type="button" class="slot-btn slot-${slot.status} ${state.booking.time === slot.time ? 'selected' : ''}"
                    ${slot.status !== 'open' ? 'disabled' : `onclick="pickTime('${slot.time}')"`}>
                    ${slot.time}<div class="slot-status-label">${slot.status === 'open' ? 'Open' : slot.status === 'busy' ? 'Busy' : 'Class Conflict'}</div>
                  </button>
                `).join('')}
                ${!slots.length ? '<p class="empty-state">Choose a date with published adviser availability.</p>' : ''}
              </div>
              <div class="availability-legend">
                <span><i class="legend-dot legend-available"></i>Available</span>
                <span><i class="legend-dot legend-limited"></i>Limited</span>
                <span><i class="legend-dot legend-unavailable"></i>No slots</span>
                <span><i class="legend-dot legend-selected"></i>Selected date</span>
                <span><i class="legend-dot legend-unselected"></i>Unselected date</span>
                <span><i class="legend-dot legend-busy"></i>Busy</span>
                <span><i class="legend-dot legend-conflict"></i>Class conflict</span>
              </div>
            </div>
            <aside class="recommended-alternatives">
              <div class="alternatives-heading"><strong>Recommended Alternatives</strong><span>Nearest openings</span></div>
              ${alternatives.length ? alternatives.map(slot => `
                <div class="alternative-row">
                  <div><strong>${slot.time}</strong><span>${localDateLabel(slot.date)} · ${slot.adviser ? slot.adviser.name : 'Adviser'}</span></div>
                  <button type="button" class="btn btn-outline btn-sm" onclick="useRecommendedSlot('${slot.adviserId}','${slot.date}','${slot.time}')">Use</button>
                </div>
              `).join('') : `<p class="empty-state">${hasUploadedSchedule ? 'No conflict-free alternatives are available. Try another date or ask an adviser to publish more availability.' : 'No other open appointment times are available.'}</p>`}
            </aside>
          </div>
          <button class="btn btn-primary btn-block btn-book-appointment" onclick="confirmBooking()" ${!state.booking.date || !state.booking.time ? 'disabled' : ''}>Confirm Appointment</button>
        </div>
      </div>`;
  }

  if (state.page === 'appointments') {
    return `
      <div class="page-header">
        <div><div class="page-title">Appointments</div><div class="page-sub">Upcoming and past evaluation schedules.</div></div>
        <button class="btn btn-primary btn-book-appointment" onclick="nav('book')">Book New Appointment</button>
      </div>
      <div class="card">
        <div class="card-title">Upcoming</div>
        ${activeApts.length ? activeApts.map(a => `
          <div class="row-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
            <div>
              <strong>${a.date_label}, ${a.time}</strong>
              <div style="font-size:13px;color:var(--text-muted)">${a.purpose} [${a.adviser_name}]</div>
            </div>
            <div class="gap-8">
              <span class="badge badge-active">${a.status}</span>
              ${renderEvaluationResult(a)}
              <button class="btn btn-outline btn-sm" onclick="nav('qrcodes')">View QR Code</button>
              <button class="btn btn-danger btn-sm" onclick="updateAptStatus('${a.id}','Cancelled')">Cancel</button>
            </div>
          </div>
        `).join('') : '<p style="color:var(--text-muted)">No upcoming appointments.</p>'}
      </div>
      <div class="card">
        <div class="card-title">Past</div>
        ${completedApts.length ? completedApts.map(a => `
          <div class="row-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
            <div>
              <strong>${a.date_label}, ${a.time}</strong>
              <div style="font-size:13px;color:var(--text-muted)">${a.purpose} [${a.adviser_name}]</div>
            </div>
            ${renderEvaluationResult(a) || `<span class="badge badge-${a.status === 'Incomplete' ? 'incomplete' : 'completed'}">${a.status}</span>`}
          </div>
        `).join('') : '<p style="color:var(--text-muted)">No past appointments.</p>'}
      </div>`;
  }

  if (state.page === 'qrcodes') {
    const activeQrApts = activeApts.filter(a => a.status === 'Active');
    return `
      <div class="page-header">
        <div><div class="page-title">QR Codes</div><div class="page-sub">Show the QR code of a confirmed appointment to your adviser when you arrive.</div></div>
      </div>
      ${activeQrApts.map(a => `
        <div class="card">
          <div class="row-between">
            <div>
              <span class="badge badge-active" style="margin-bottom:8px">${a.status}</span>
              <h3>${a.date_label}, ${a.time}</h3>
              <p style="color:var(--text-muted);margin:6px 0">${a.purpose} [${a.adviser_name}]</p>
              <p style="font-size:12px;color:var(--text-muted)">Token: <code>${a.qr_token}</code> | SR-Code: <code>${a.student_sr}</code></p>
            </div>
            <div style="text-align:center">
              <div class="qr-render" id="qr-${a.id}"></div>
              <div style="margin-top:8px"><button class="btn btn-outline btn-sm" onclick="downloadQR('qr-${a.id}','${a.qr_token}')">Download QR</button></div>
            </div>
          </div>
        </div>
      `).join('')}`;
  }

  if (state.page === 'notifications') return renderNotifications();
  if (state.page === 'profile') return renderProfile();
  return '';
}

// ---------------- ADVISER PAGES ----------------
function renderAdviserPage() {
  const u = state.user;
  const advApts = state.db.appointments.filter(a => a.adviser_id === u.id);
  if (!state.adviserProgressDate) state.adviserProgressDate = localDateKey(new Date());
  const dailyProgress = calculateDailyAdviserProgress(advApts, u.id, state.adviserProgressDate);
  const dailyProgressClass = dailyProgress.percentage === 100 ? 'progress-complete'
    : dailyProgress.percentage >= 75 ? 'progress-nearly'
      : dailyProgress.percentage >= 50 ? 'progress-moderate'
        : dailyProgress.percentage >= 26 ? 'progress-in-progress' : 'progress-low';

  if (state.page === 'dashboard') {
    const filteredApts = filterAdviserAppointments(advApts);
    return `
      <div class="page-header">
        <div><div class="page-title">Welcome, ${u.name}!</div><div class="page-sub">Here's your evaluation overview for this period.</div></div>
        <button class="btn btn-primary" onclick="nav('scanner')">Open QR Scanner</button>
      </div>
      <div class="card">
        <div class="daily-progress-heading">
          <div class="card-title">Daily Evaluation Progress <span class="progress-percentage ${dailyProgressClass}">${dailyProgress.percentage}%</span></div>
          <label class="daily-progress-date">Selected date
            <input id="adviserProgressDate" class="form-control" type="date" value="${state.adviserProgressDate}" onchange="setAdviserProgressDate(this.value)" />
          </label>
        </div>
        <div class="progress-bar"><div class="progress-fill ${dailyProgressClass}" style="width:${dailyProgress.percentage}%"></div></div>
        <div class="daily-progress-metrics">
          <div><strong>${dailyProgress.total}</strong><span>Total Students</span></div>
          <div><strong>${dailyProgress.evaluated}</strong><span>Evaluated Students</span></div>
          <div><strong>${dailyProgress.remaining}</strong><span>Remaining Students</span></div>
          <div class="${dailyProgressClass}"><strong>${dailyProgress.percentage}%</strong><span>Daily Progress</span></div>
        </div>
        <div class="progress-caption">${dailyProgress.total ? `${dailyProgress.evaluated} of ${dailyProgress.total} students scheduled for ${localDateLabel(state.adviserProgressDate)} have completed evaluation.` : 'No students are scheduled with you on this date.'}</div>
      </div>
      <div class="card">
        <div class="card-title">Evaluation Queue <button class="btn btn-outline btn-sm" onclick="nav('schedule')">View Full Schedule</button></div>
        ${renderAdviserFilters()}
        <p class="queue-priority-note">Irregular students are listed first; regular students who book are shown after them.</p>
        <table>
          <thead><tr><th>Time</th><th>Student Name</th><th>Year</th><th>Type / Priority</th><th>Status / Result</th><th>Action</th></tr></thead>
          <tbody>
            ${filteredApts.map(a => `
              <tr>
                <td>${a.time_range || a.time}</td>
                <td><strong>${a.student_name}</strong><div style="font-size:12px;color:var(--text-muted)">${a.student_sr}</div></td>
                <td>${(state.db.users.find(s => s.id === a.student_id) || {}).year_level || a.student_year_level || '—'}</td>
                <td>${getAppointmentStudentType(a) === 'Irregular' ? '<span class="badge badge-priority">Priority</span>' : '<span class="badge badge-optional">Optional</span>'}<br/><small>${getAppointmentStudentType(a)}</small></td>
                <td><span class="badge badge-${a.status.toLowerCase()}">${a.status}</span> ${renderEvaluationResult(a)}</td>
                <td>
                  ${a.status === 'Active' || a.status === 'Pending' ? `<button class="btn btn-primary btn-sm" onclick="nav('scanner')">Scan</button>` : a.status === 'Incomplete' ? `<button class="btn btn-outline btn-sm" onclick="nav('schedule')">Reschedule</button>` : `<button class="btn btn-outline btn-sm" disabled>Done</button>`}
                </td>
              </tr>
            `).join('') || '<tr><td colspan="6" class="empty-state">No appointments match these filters.</td></tr>'}
          </tbody>
        </table>
      </div>`;
  }

  if (state.page === 'schedule' || state.page === 'student_apts') {
    const filteredApts = filterAdviserAppointments(advApts);
    return `
      <div class="page-header">
        <div><div class="page-title">${state.page === 'schedule' ? 'Schedule' : 'Students Appointment'}</div><div class="page-sub">Manage and confirm student evaluations.</div></div>
      </div>
      <div class="card">
        ${renderAdviserFilters()}
        <p class="queue-priority-note">Irregular students are prioritized in this list.</p>
        <table>
          <thead><tr><th>Date & Time</th><th>Student</th><th>Course / Year</th><th>Type</th><th>Status / Result</th><th>Actions</th></tr></thead>
          <tbody>
            ${filteredApts.map(a => {
              const student = state.db.users.find(s => s.id === a.student_id);
              const year = student ? student.year_level : (a.student_year_level || '—');
              const period = state.db.periods.find(p => p.id === getAppointmentPeriodId(a));
              const times = ['8:00 AM','9:00 AM','10:00 AM','11:00 AM','1:00 PM','2:00 PM','3:00 PM','4:00 PM'];
              if (!times.includes(a.time)) times.push(a.time);
              return `
              <tr>
                <td>${a.date_label}<br/><small>${a.time}</small></td>
                <td><strong>${a.student_name}</strong><br/><small>${a.student_sr}</small></td>
                <td>${a.student_course}<br/><small>${year}</small></td>
                <td>${getAppointmentStudentType(a) === 'Irregular' ? '<span class="badge badge-priority">Priority</span>' : '<span class="badge badge-optional">Optional</span>'}<br/><small>${getAppointmentStudentType(a)}</small></td>
                <td><span class="badge badge-${a.status.toLowerCase()}">${a.status}</span>
                  ${a.evaluation_result ? `<br/>${renderEvaluationResult(a)}` : ''}
                </td>
                <td class="gap-8">
                  ${a.status === 'Active' || a.status === 'Pending' ? `
                    <button class="btn btn-success btn-sm" onclick="updateAptStatus('${a.id}','Completed')">Complete</button>
                    <button class="btn btn-danger btn-sm" onclick="updateAptStatus('${a.id}','Incomplete')">Incomplete</button>
                  ` : a.status === 'Incomplete' ? `
                    <div class="reschedule-controls">
                      <input class="form-control" id="reschedule-date-${a.id}" type="date" min="${period ? period.start_date : ''}" max="${period ? period.end_date : ''}" required />
                      <select class="form-control" id="reschedule-time-${a.id}">
                        ${times.map(time => `<option ${time === a.time ? 'selected' : ''}>${time}</option>`).join('')}
                      </select>
                      <button class="btn btn-primary btn-sm" onclick="rescheduleAppointment('${a.id}')">Reschedule</button>
                    </div>
                  ` : '—'}
                </td>
              </tr>
            `}).join('')}
          </tbody>
        </table>
      </div>`;
  }

  if (state.page === 'availability') {
    const myAvail = state.db.availability.filter(v => v.adviser_id === u.id);
    const slotLength = Math.max(1, Number(bookingPeriod()?.slot_length) || 30);
    const timeChoices = availabilityTimeChoices();
    const latestEnd = timeChoices[timeChoices.length - 1];
    const draft = state.availabilityDraft || {};
    const requestedStart = clockToMinutes(draft.start_time);
    const defaultStart = requestedStart !== null && timeChoices.includes(requestedStart)
      ? requestedStart : 8 * 60;
    const requestedEnd = clockToMinutes(draft.end_time);
    const defaultEnd = requestedEnd !== null && requestedEnd >= defaultStart + slotLength
      && timeChoices.includes(requestedEnd)
      ? requestedEnd
      : timeChoices.find(minute => minute >= defaultStart + slotLength) || 9 * 60;
    const defaultDate = draft.date || localDateKey(new Date());
    const defaultCapacity = Math.min(5, Math.max(1, Number(draft.capacity) || 1));
    const startChoices = timeChoices.filter(minute => minute + slotLength <= latestEnd);
    const endChoices = timeChoices.filter(minute => minute >= defaultStart + slotLength);
    return `
      <div class="page-header"><div><div class="page-title">Manage Availability</div><div class="page-sub">Set open evaluation slots for students.</div></div></div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Add Available Schedule</div>
          <div id="availabilityLimitNotice" role="status" aria-live="polite" style="font-size:13px;margin-bottom:12px">A maximum of 5 appointment slots can be opened per hour.</div>
          <form id="availForm">
            <div class="form-group"><label>Date</label><input class="form-control" id="avDate" type="date" value="${defaultDate}" required /></div>
            <div class="grid-2" style="gap:10px;margin-bottom:0">
            <div class="form-group"><label for="avStart">Start Time</label><select class="form-control" id="avStart" required>
              ${startChoices.map(minute => `<option value="${formatClock(minute)}" ${minute === defaultStart ? 'selected' : ''}>${formatClock(minute)}</option>`).join('')}
            </select></div>
            <div class="form-group"><label for="avEnd">End Time</label><select class="form-control" id="avEnd" required>
              ${endChoices.map(minute => `<option value="${formatClock(minute)}" ${minute === defaultEnd ? 'selected' : ''}>${formatClock(minute)}</option>`).join('')}
            </select></div>
            </div>
            <div class="form-group"><label for="avCapacity">Concurrent bookings per time (max 5)</label>
              <div style="display:flex;align-items:center;gap:8px">
                <button id="decreaseAvailabilityCapacity" class="btn btn-secondary btn-sm" type="button" aria-label="Decrease concurrent bookings">-</button>
                <input class="form-control" id="avCapacity" type="number" min="1" max="5" step="1" value="${defaultCapacity}" required />
                <button id="increaseAvailabilityCapacity" class="btn btn-secondary btn-sm" type="button" aria-label="Increase concurrent bookings">+</button>
              </div>
            </div>
            <button id="addAvailabilityButton" class="btn btn-primary btn-block" type="submit">+ Add Availability</button>
          </form>
        </div>
        <div class="card">
          <div class="card-title">Availability Schedule</div>
          <table>
            <thead><tr><th>Date</th><th>Time</th><th>Concurrent</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${myAvail.map(v => `
                <tr>
                  <td>${v.date_label}</td>
                  <td>${v.start_time} - ${v.end_time}</td>
                  <td>${v.capacity || 1}</td>
                  <td><span class="badge badge-${v.status.toLowerCase()}">${v.status}</span></td>
                  <td><button class="btn btn-danger btn-sm" onclick="deleteAvail('${v.id}')">Remove</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  if (state.page === 'scanner') {
    const res = state.scanResult;
    return `
      <div class="page-header">
        <div><div class="page-title">QR Scanner</div><div class="page-sub">Point the camera at the student's EASE QR code or enter their SR-code.</div></div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Camera & QR Upload</div>
          <div class="scanner-box">
            <video id="qrVideo" playsinline autoplay muted class="hidden"></video>
            <canvas id="qrCanvas" class="hidden"></canvas>
            <div id="cameraPlaceholder" style="text-align:center;padding:16px">Camera is off. Click <strong>Start Camera</strong> below.</div>
          </div>
          <div class="gap-8" style="margin-bottom:16px">
            <button class="btn btn-primary" onclick="startCameraScanner()">Start Camera</button>
            <button class="btn btn-outline" onclick="stopCameraScanner()">Stop Camera</button>
            <label class="btn btn-outline" style="cursor:pointer">
              Upload QR Image <input type="file" accept="image/*" style="display:none" onchange="decodeQRFile(event)" />
            </label>
          </div>
          <div class="form-group">
            <label>Can't scan? Enter SR-code or QR Token</label>
            <div class="gap-8">
              <input class="form-control" id="manualQrInput" placeholder="Enter an SR-code or appointment QR code" style="flex:1" />
              <button class="btn btn-primary" onclick="lookupQRCode()">Look Up</button>
            </div>
          </div>
        </div>
        <div class="card">
          <div class="card-title">Scan Result</div>
          ${res ? (res.invalid ? `
            <div style="line-height:1.8">
              <span class="badge badge-cancelled">Invalid QR</span>
              <p style="color:var(--danger);font-weight:600;margin-top:8px">${escapeHtml(res.message)}</p>
              <p><strong>Assigned adviser:</strong> ${escapeHtml(res.assigned_adviser)}</p>
            </div>
          ` : res.error ? `<p style="color:var(--danger);font-weight:600">${res.error}</p>` : res.appointment ? `
            <div style="line-height:1.8">
              <span class="badge badge-${res.appointment.status.toLowerCase()}">${res.appointment.status}</span>
              <h3 style="margin-top:8px">${res.appointment.student_name}</h3>
              <div><strong>SR-Code:</strong> ${res.appointment.student_sr}</div>
              <div><strong>Course / Type:</strong> ${res.appointment.student_course} (${res.appointment.student_type})</div>
              <div><strong>Purpose:</strong> ${res.appointment.purpose}</div>
              <div><strong>Schedule:</strong> ${res.appointment.date_label} at ${res.appointment.time}</div>
              <div><strong>Assigned adviser:</strong> ${res.assigned_adviser || res.appointment.adviser_name}</div>
              <div style="margin-top:14px">
                ${res.appointment.status === 'Active' || res.appointment.status === 'Pending' ? `
                  <button class="btn btn-success" onclick="updateAptStatus('${res.appointment.id}','Completed',true)">Mark Complete</button>
                  <button class="btn btn-danger" onclick="updateAptStatus('${res.appointment.id}','Incomplete',true)">Mark Incomplete</button>
                ` : `${renderEvaluationResult(res.appointment) || `<span class="badge badge-${res.appointment.status.toLowerCase()}">${res.appointment.status}</span>`}`}
              </div>
            </div>
          ` : `<p>Student found: <strong>${res.student_only.name}</strong> (${res.student_only.student_id}), but no active appointment.</p>`) : `<p style="color:var(--text-muted)">No code scanned yet. The student's details will appear here.</p>`}
        </div>
      </div>`;
  }

  if (state.page === 'notifications') return renderNotifications();
  if (state.page === 'profile') return renderProfile();
  return '';
}

// ---------------- ADMIN PAGES ----------------
function renderAdminPage() {
  const u = state.user;
  const students = state.db.users.filter(x => x.role === 'student');
  const advisers = state.db.users.filter(x => x.role === 'adviser');
  const pendingUsers = state.db.users.filter(x => x.status === 'Pending');
  const hiddenPendingNames = new Set(['anacieto mercado', 'engr no name']);
  const recentRegistrations = pendingUsers.filter(person => {
    const normalizedName = (person.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return !hiddenPendingNames.has(normalizedName);
  });
  const evaluatedCount = students.filter(s => s.evaluated).length;
  const pct = students.length ? Math.round((evaluatedCount / students.length) * 100) : 0;

  if (state.page === 'dashboard') {
    const openPeriod = state.db.periods.find(p => p.status === 'Open');
    return `
      <div class="page-header">
        <div>
          <div class="page-title">Welcome, ${u.name}!</div>
          <div class="page-sub">${openPeriod ? `${openPeriod.name} is open until ${openPeriod.end_date}` : 'No active evaluation period'}</div>
        </div>
        <button class="btn btn-outline" onclick="nav('profile')">Edit Admin Details</button>
      </div>
      <div class="grid-4">
        <div class="card stat-card"><div class="stat-num">${students.length}</div><div class="stat-label">Registered Students</div></div>
        <div class="card stat-card"><div class="stat-num">${pendingUsers.length}</div><div class="stat-label">Pending Approval</div></div>
        <div class="card stat-card"><div class="stat-num">${advisers.length}</div><div class="stat-label">Advisers</div></div>
        <div class="card stat-card"><div class="stat-num">${state.db.appointments.length}</div><div class="stat-label">Appointments</div></div>
      </div>
      <div class="card">
        <div class="card-title">Recent Registrations <span>${pendingUsers.length} pending</span></div>
        ${recentRegistrations.length ? `
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Status</th></tr></thead>
            <tbody>
              ${recentRegistrations.slice(0, 5).map(person => `
                <tr>
                  <td><strong>${person.name}</strong></td>
                  <td style="text-transform:capitalize">${person.role}</td>
                  <td>${person.email}</td>
                  <td><span class="badge badge-pending">Pending</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<div style="font-size:13px;color:var(--text-muted)">No recent registrations to show.</div>'}
      </div>
      <div class="card">
        <div class="card-title">Evaluation Progress <span>${pct}%</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div style="font-size:13px;color:var(--text-muted)">${evaluatedCount} of ${students.length} students evaluated</div>
      </div>
      <div class="card">
        <div class="card-title">Recent Appointments</div>
        <table>
          <thead><tr><th>Date & Time</th><th>Student</th><th>Adviser</th><th>Status</th></tr></thead>
          <tbody>
            ${state.db.appointments.slice(0, 6).map(a => `
              <tr>
                <td>${a.date_label} ${a.time}</td>
                <td>${a.student_name}</td>
                <td>${a.adviser_name}</td>
                <td><span class="badge badge-${a.status.toLowerCase()}">${a.status}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
  }

  if (state.page === 'manage_users') {
    const q = state.adminSearch.toLowerCase();
    const combineRoster = role => {
      const entries = new Map();
      (state.db.roster || []).filter(item => item.role === role).forEach(item => {
        entries.set(item.email.toLowerCase(), { ...item, status: 'Not Registered' });
      });
      state.db.users.filter(user => user.role === role).forEach(user => {
        const key = user.email.toLowerCase();
        const imported = entries.get(key) || {};
        entries.set(key, {
          ...imported,
          ...user,
          name: user.name || imported.name,
          email: user.email,
          year_level: user.year_level || imported.year_level || '',
          section: user.section || imported.section || ''
        });
      });
      return [...entries.values()].sort((a, b) => a.name.localeCompare(b.name));
    };
    const studentEntries = combineRoster('student');
    const adviserEntries = combineRoster('adviser');
    const yearOptions = ['All Years', ...new Set([
      '1st Year', '2nd Year', '3rd Year', '4th Year',
      ...studentEntries.map(s => s.year_level).filter(Boolean)
    ])];
    const sectionOptions = ['All Sections', ...new Set(studentEntries.map(s => s.section).filter(Boolean))];
    const filteredStudents = studentEntries.filter(s =>
      (s.name || '').toLowerCase().includes(q)
      || (s.email || '').toLowerCase().includes(q)
      || (s.student_id || '').toLowerCase().includes(q)
    ).filter(s =>
      (state.studentYearFilter === 'All Years' || s.year_level === state.studentYearFilter)
      && (state.studentSectionFilter === 'All Sections' || s.section === state.studentSectionFilter)
    );
    const unassigned = students.filter(s => s.status === 'Active' && !s.adviser_id);
    const registeredEmails = new Set(state.db.users.map(user => user.email.toLowerCase()));
    const pendingRoster = (state.db.roster || []).filter(item =>
      !item.role && !registeredEmails.has((item.email || '').toLowerCase())
    ).filter(item =>
      !q || (item.name || '').toLowerCase().includes(q) || (item.email || '').toLowerCase().includes(q)
    );
    const suggested = state.db.dsa_meta.suggested_adviser;

    return `
      <div class="page-header">
        <div><div class="page-title">Manage Users</div><div class="page-sub">Import GSuite rosters, filter students, and manage advisers.</div></div>
      </div>
      <div class="card">
        <div class="card-title">Upload user roster (.xlsx)</div>
        <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px">
          Include only Name and Email columns. During registration, users choose their role and students provide their year level.
          Imported school emails are approved for registration.
        </p>
        <form id="rosterImportForm" class="gap-8">
          <input class="form-control" id="rosterFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
          <button class="btn btn-primary" type="submit">Upload Excel file</button>
        </form>
        <p id="rosterUploadStatus" class="upload-status" role="status" aria-live="polite">Choose a .xlsx workbook, then select Upload Excel file.</p>
        ${state.rosterImportReport ? `
          <div class="import-report">
            <strong>Imported ${state.rosterImportReport.imported_count} user(s).</strong>
            ${state.rosterImportReport.issues.length ? `
              <div>${state.rosterImportReport.issues.length} row(s) skipped:</div>
              <ul>${state.rosterImportReport.issues.map(issue => `<li>${issue}</li>`).join('')}</ul>
            ` : ''}
          </div>
        ` : ''}
      </div>
      <div class="tabs">
        <button class="tab-btn ${state.adminTab === 'students' ? 'active' : ''}" onclick="setAdminTab('students')">Students (${studentEntries.length})</button>
        <button class="tab-btn ${state.adminTab === 'advisers' ? 'active' : ''}" onclick="setAdminTab('advisers')">Advisers (${adviserEntries.length})</button>
        <button class="tab-btn ${state.adminTab === 'unregistered' ? 'active' : ''}" onclick="setAdminTab('unregistered')">Awaiting Registration (${pendingRoster.length})</button>
      </div>
      ${state.adminTab === 'students' ? `
        <div class="card">
          <div class="row-between" style="margin-bottom:12px">
            <input class="form-control" style="max-width:320px" placeholder="Search name or email..." value="${state.adminSearch}" oninput="state.adminSearch=this.value;render()" />
            <div class="gap-8">
              <select class="form-control" style="width:auto" onchange="setStudentRosterFilter('year',this.value)">
                ${yearOptions.map(year => `<option ${state.studentYearFilter === year ? 'selected' : ''}>${year}</option>`).join('')}
              </select>
              <select class="form-control" style="width:auto" onchange="setStudentRosterFilter('section',this.value)">
                ${sectionOptions.map(section => `<option ${state.studentSectionFilter === section ? 'selected' : ''}>${section}</option>`).join('')}
              </select>
            </div>
          </div>
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Year</th><th>Status</th></tr></thead>
            <tbody>
              ${filteredStudents.map(s => {
                const status = s.status || 'Not Registered';
                const badge = status === 'Active' ? 'badge-active' : status === 'Pending' ? 'badge-pending' : 'badge-closed';
                return `
                <tr>
                  <td><strong>${s.name || '—'}</strong></td>
                  <td>${s.email}</td>
                  <td>${s.year_level || '—'}${s.section ? `<div style="font-size:12px;color:var(--text-muted)">Section ${s.section}</div>` : ''}</td>
                  <td><span class="badge ${badge}">${status}</span>
                    ${status === 'Pending' ? `<button class="btn btn-primary btn-sm" onclick="approveUser('${s.id}')">Approve</button>` : ''}
                  </td>
                </tr>
              `}).join('')}
            </tbody>
          </table>
        </div>
      ` : state.adminTab === 'advisers' ? `
        <div class="grid-2">
          <div class="card">
            <div class="card-title">Advisers</div>
            <table>
              <thead><tr><th>Name</th><th>Email</th></tr></thead>
              <tbody>
                ${adviserEntries.map(a => `<tr><td><strong>${a.name || '—'}</strong></td><td>${a.email}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
          <div class="card">
            <div class="card-title">Unassigned Students (${unassigned.length})</div>
            ${suggested ? `<p style="font-size:13px;color:var(--primary);margin-bottom:12px"><strong>Greedy Suggestion:</strong> ${suggested.adviser.name} has the fewest advisees (${suggested.advisee_count}).</p>` : ''}
            ${unassigned.length ? unassigned.map(s => `
              <div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--border)">
                <div><strong>${s.name}</strong><div style="font-size:12px;color:var(--text-muted)">${s.student_id} • ${s.student_type}</div></div>
                <button class="btn btn-primary btn-sm" onclick="assignAdviser('${s.id}','${suggested ? suggested.adviser.id : advisers[0].id}')">Assign to ${suggested ? suggested.adviser.name.split(' ').slice(-1)[0] : 'Adviser'}</button>
              </div>
            `).join('') : '<p style="color:var(--text-muted)">All active students are assigned.</p>'}
          </div>
        </div>
      ` : `
        <div class="card">
          <div class="row-between" style="margin-bottom:12px">
            <div class="card-title" style="margin:0">Imported contacts</div>
            <input class="form-control" style="max-width:320px" placeholder="Search name or email..." value="${state.adminSearch}" oninput="state.adminSearch=this.value;render()" />
          </div>
          <p class="page-sub" style="margin-bottom:12px">These approved contacts choose their account type and enter student details when they register.</p>
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Status</th></tr></thead>
            <tbody>
              ${pendingRoster.map(item => `<tr><td><strong>${item.name || '—'}</strong></td><td>${item.email}</td><td><span class="badge badge-closed">Awaiting Registration</span></td></tr>`).join('')}
            </tbody>
          </table>
          ${pendingRoster.length ? '' : '<p class="empty-state">No imported contacts are awaiting registration.</p>'}
        </div>
      `}`;
  }

  if (state.page === 'periods') {
    return `
      <div class="page-header"><div><div class="page-title">Evaluation Periods</div><div class="page-sub">Only one evaluation period can be open at a time.</div></div></div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">All Periods</div>
          ${state.db.periods.map(p => `
            <div class="row-between" style="padding:12px 0;border-bottom:1px solid var(--border)">
              <div>
                <strong>${p.name}</strong>
                <div style="font-size:12px;color:var(--text-muted)">${p.start_date} to ${p.end_date} (${p.slot_length} mins)</div>
              </div>
              <div class="gap-8">
                <span class="badge badge-${p.status.toLowerCase()}">${p.status}</span>
                ${p.status === 'Open' ? `<button class="btn btn-outline btn-sm" onclick="setPeriodStatus('${p.id}','Closed')">Close</button>` : `<button class="btn btn-primary btn-sm" onclick="setPeriodStatus('${p.id}','Open')">Open Period</button>`}
              </div>
            </div>
          `).join('')}
        </div>
        <div class="card">
          <div class="card-title">Create a New Period</div>
          <form id="periodForm">
            <div class="form-group"><label>Period Name</label><input class="form-control" id="perName" placeholder="e.g. AY 2027-2028 - 1st Semester" required /></div>
            <div class="form-group"><label>Start Date</label><input class="form-control" id="perStart" type="date" required /></div>
            <div class="form-group"><label>End Date</label><input class="form-control" id="perEnd" type="date" required /></div>
            <div class="form-group"><label>Slot Length (minutes)</label><input class="form-control" id="perLen" type="number" value="30" required /></div>
            <button class="btn btn-primary btn-block" type="submit">Create Period</button>
          </form>
        </div>
      </div>`;
  }

  if (state.page === 'profile') return renderProfile();
  return '';
}

// ---------------- SHARED PROFILE & NOTIFICATIONS ----------------
function renderProfile() {
  const u = state.user;
  const isDark = document.body.classList.contains('dark');
  return `
    <div class="page-header">
      <div><div class="page-title">Profile</div><div class="page-sub">Manage personal details, profile picture, and display settings.</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-title">Personal Details</div>
        <div class="gap-8" style="margin-bottom:18px">
          ${renderAvatar(u, true)}
          <div>
            <h3>${u.name}</h3>
            <div style="font-size:13px;color:var(--text-muted);margin-bottom:8px;text-transform:capitalize">${u.role} Account</div>
            <label class="btn btn-outline btn-sm" style="cursor:pointer">
              Upload Picture <input type="file" accept="image/*" style="display:none" onchange="uploadProfilePic(event)" />
            </label>
          </div>
        </div>
        <form id="profileForm">
          <div class="form-group"><label>Full Name</label><input class="form-control" id="profName" value="${u.name || ''}" required /></div>
          <div class="form-group"><label>Username</label><input class="form-control" id="profUser" value="${u.username || ''}" ${u.role === 'student' ? 'readonly' : ''} required /></div>
          <div class="form-group"><label>Email Address</label><input class="form-control" id="profEmail" type="email" value="${u.email || ''}" required /></div>
          <div class="form-group"><label>Contact Number</label><input class="form-control" id="profPhone" value="${u.phone || ''}" placeholder="09XXXXXXXXX" /></div>
          ${u.role === 'admin' ? `
            <div class="form-group"><label>Admin ID</label><input class="form-control" id="profAdminId" value="${u.admin_id || ''}" /></div>
            <div class="form-group"><label>Department / Office</label><input class="form-control" id="profDept" value="${u.department || ''}" /></div>
          ` : u.role === 'adviser' ? `
            <div class="form-group"><label>Faculty ID</label><input class="form-control" id="profFacId" value="${u.faculty_id || ''}" /></div>
            <div class="form-group"><label>Department</label><input class="form-control" id="profDept" value="${u.department || ''}" /></div>
          ` : `
            <div class="form-group"><label>Student ID (SR-Code)</label><input class="form-control" id="profStuId" value="${u.student_id || ''}" readonly /></div>
          `}
          <div class="form-group">
            <label>New Password (leave blank to keep current)</label>
            <div class="password-input-wrap">
              <input class="form-control" id="profNewPass" type="password" minlength="12" placeholder="At least 12 characters" />
              ${renderPasswordToggle('profNewPass')}
            </div>
          </div>
          <button class="btn btn-primary btn-block" type="submit">Save Personal Details</button>
        </form>
      </div>
      <div>
        <div class="card">
          <div class="card-title">Display Settings</div>
          <p style="font-size:13px;color:var(--text-muted);margin-bottom:14px">Choose your preferred appearance mode for EASE.</p>
          <div class="gap-8">
            <button class="btn ${!isDark ? 'btn-primary' : 'btn-outline'}" onclick="changeTheme('light')">Light Mode</button>
            <button class="btn ${isDark ? 'btn-primary' : 'btn-outline'}" onclick="changeTheme('dark')">Dark Mode</button>
          </div>
        </div>
        ${u.role === 'student' ? `
          <div class="card">
            <div class="card-title">Notification Settings</div>
            <label style="display:flex;align-items:center;gap:10px;margin-bottom:10px;cursor:pointer">
              <input type="checkbox" ${u.email_notif ? 'checked' : ''} onchange="toggleNotif('email_notif', this.checked)" />
              <span>Email Notifications (Receive reminders via Email)</span>
            </label>
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
              <input type="checkbox" ${u.sms_notif ? 'checked' : ''} onchange="toggleNotif('sms_notif', this.checked)" />
              <span>Message Notifications (Receive reminders via SMS)</span>
            </label>
          </div>
        ` : ''}
      </div>
    </div>`;
}

function renderNotifications() {
  const list = state.db.notifications.filter(n => n.user_id === state.user.id);
  return `
    <div class="page-header">
      <div><div class="page-title">Notifications</div><div class="page-sub">Updates on your evaluation schedules.</div></div>
      <button class="btn btn-outline btn-sm" onclick="markAllRead()">Mark all as Read</button>
    </div>
    <div class="card">
      ${list.length ? list.map(n => `
        <div style="padding:12px 0;border-bottom:1px solid var(--border);opacity:${n.read ? '0.65' : '1'}">
          <div class="row-between"><strong>${n.title}</strong><small style="color:var(--text-muted)">${n.time}</small></div>
          <div style="font-size:13px;color:var(--text-muted);margin-top:4px">${n.message}</div>
        </div>
      `).join('') : '<p style="color:var(--text-muted)">No notifications yet.</p>'}
    </div>`;
}

// ---------------- MAIN RENDER ----------------
function startAdminAutoRefresh() {
  if (state.adminRefreshTimer) return;
  state.adminRefreshTimer = setInterval(async () => {
    if (!state.user || state.user.role !== 'admin') {
      clearInterval(state.adminRefreshTimer);
      state.adminRefreshTimer = null;
      return;
    }
    if (state.page !== 'dashboard') return;
    try {
      await loadState();
      render();
    } catch (_) {}
  }, 2000);
}

function startBookingAvailabilityRefresh() {
  if (state.bookingRefreshTimer) return;
  state.bookingRefreshTimer = setInterval(async () => {
    if (!state.user || state.user.role !== 'student' || state.page !== 'book') {
      clearInterval(state.bookingRefreshTimer);
      state.bookingRefreshTimer = null;
      return;
    }
    try {
      await loadState();
      if (state.user && state.user.role === 'student' && state.page === 'book') render();
    } catch (error) {
      showToast(`Could not refresh appointment availability: ${error.message}`);
    }
  }, 5000);
}

function render() {
  const root = document.getElementById('app');
  if (!state.user) {
    if (state.adminRefreshTimer) {
      clearInterval(state.adminRefreshTimer);
      state.adminRefreshTimer = null;
    }
    if (state.bookingRefreshTimer) {
      clearInterval(state.bookingRefreshTimer);
      state.bookingRefreshTimer = null;
    }
    stopScanner();
    if (state.authMode === 'home') {
      root.innerHTML = renderHome();
    } else {
      root.innerHTML = renderAuth();
      bindAuthEvents();
    }
    return;
  }

  const variant = document.body.classList.contains('dark') ? 'dark' : 'light';
  const navItems = getNavItems(state.user.role);
  const content = state.user.role === 'student' ? renderStudentPage()
    : state.user.role === 'adviser' ? renderAdviserPage()
    : renderAdminPage();

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="sidebar-header">
          ${renderEaseLogo(variant, true)}
          <div class="sidebar-sub">Evaluation Application and Scheduling Environment</div>
        </div>
        <nav class="sidebar-nav">
          ${navItems.map(item => `
            <button class="nav-item ${state.page === item.id ? 'active' : ''} ${item.id === 'book' ? 'nav-book-appointment' : ''}" onclick="nav('${item.id}')">${renderNavIcon(item.icon)}<span>${item.label}</span></button>
          `).join('')}
          <button class="nav-item nav-logout" style="margin-top:auto" onclick="logout()">${renderNavIcon('logout')}<span>Logout</span></button>
        </nav>
        <div class="sidebar-footer">
          ${renderAvatar(state.user, false)}
          <div class="user-meta">
            <div class="u-name">${state.user.name}</div>
            <div class="u-role">${state.user.role}</div>
          </div>
        </div>
      </aside>
      <main class="main-content">
        ${state.page === 'dashboard' ? `
          <div class="main-toolbar">
            <button id="refreshDataButton" class="btn btn-outline refresh-data-button" type="button" onclick="refreshDisplayedData()" ${state.isRefreshing ? 'disabled aria-busy="true"' : ''}>
              <svg class="refresh-icon ${state.isRefreshing ? 'is-spinning' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/></svg>
              <span>${state.isRefreshing ? 'Refreshing…' : 'Refresh data'}</span>
            </button>
          </div>
        ` : ''}
        ${content}
      </main>
    </div>`;

  saveViewState();
  decorateTitleIcons(root);
  if (state.user.role === 'admin') startAdminAutoRefresh();
  if (state.user.role === 'student' && state.page === 'book') startBookingAvailabilityRefresh();
  else if (state.bookingRefreshTimer) {
    clearInterval(state.bookingRefreshTimer);
    state.bookingRefreshTimer = null;
  }
  bindAppEvents();
  if (state.page === 'qrcodes') renderStudentQRCodes();
}

function restorePageForUser(user, requestedPage) {
  const validPages = getNavItems(user.role).map(item => item.id);
  return validPages.includes(requestedPage) ? requestedPage : 'dashboard';
}

function restoreRouteFromHistory() {
  if (!state.user) return;
  const requestedPage = pageFromRoute();
  const page = restorePageForUser(state.user, requestedPage);
  if (state.user.role === 'adviser' && state.page !== page) {
    state.scanResult = null;
    state.scanRequestId += 1;
  }
  state.page = page;
  if (page !== requestedPage) setRouteHash(page, true);
  stopScanner();
  saveViewState();
  render();
}

async function initializeApp() {
  applyTheme();
  restoreViewState();
  const cachedUser = state.user;
  const requestedPage = pageFromRoute() || state.page;
  try {
    const session = await api('/api/session');
    if (!session.user) {
      clearLocalSession();
    } else {
      state.user = session.user;
      state.page = restorePageForUser(state.user, requestedPage);
      localStorage.setItem('ease_user', JSON.stringify(state.user));
      if (state.page !== requestedPage || pageFromRoute() !== state.page) setRouteHash(state.page, true);
      applyTheme(state.user.theme);
      try {
        await loadState();
      } catch (error) {
        showToast(`Could not refresh system data: ${error.message}`);
      }
    }
  } catch (error) {
    if (cachedUser) {
      state.user = cachedUser;
      state.page = restorePageForUser(state.user, requestedPage);
      if (state.page !== requestedPage || pageFromRoute() !== state.page) setRouteHash(state.page, true);
      showToast(`Could not verify your saved session: ${error.message}`);
    } else {
      state.authMode = 'home';
    }
  }
  if (!state.user) {
    state.authMode = 'home';
    const route = pageFromRoute();
    if (['dashboard', 'book', 'appointments', 'qrcodes', 'profile', 'notifications', 'schedule', 'availability', 'student_apts', 'scanner', 'manage_users', 'periods'].includes(route)) {
      clearRouteHash();
    }
  }
  render();
}

async function extractScheduleText(file, setStatus) {
  const extension = file.name.toLowerCase().split('.').pop();
  if (extension === 'txt') return file.text();
  if (['xlsx', 'docx', 'csv'].includes(extension)) return null;
  if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(extension)) {
    if (!window.Tesseract) throw new Error('Image text recognition is unavailable. Reload the page and try again.');
    setStatus('Reading schedule text from the image. Keep this page open...');
    const result = await Tesseract.recognize(file, 'eng');
    return result.data.text;
  }
  if (extension === 'pdf') {
    if (!window.pdfjsLib) throw new Error('PDF reading is unavailable. Reload the page and try again.');
    const pdfjs = window.pdfjsLib;
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    if (pdf.numPages > 10) throw new Error('PDF schedules must have 10 pages or fewer.');
    const pageTexts = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines = [];
      let line = [];
      let previousY = null;
      content.items.filter(item => item.str).forEach(item => {
        const y = item.transform && item.transform[5];
        if (line.length && y !== undefined && previousY !== null && Math.abs(y - previousY) > 3) {
          lines.push(line.join(' '));
          line = [];
        }
        line.push(item.str);
        if (y !== undefined) previousY = y;
      });
      if (line.length) lines.push(line.join(' '));
      pageTexts.push(lines.join('\n'));
    }
    const text = pageTexts.join('\n');
    if (text.replace(/\s/g, '').length >= 24) return text;
    if (!window.Tesseract) throw new Error('This PDF is scanned. Image text recognition is unavailable; reload and try again.');
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      setStatus(`Reading scanned PDF page ${pageNumber} of ${pdf.numPages}...`);
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
      const result = await Tesseract.recognize(canvas, 'eng');
      pageTexts[pageNumber - 1] = result.data.text;
    }
    return pageTexts.join('\n');
  }
  throw new Error('Choose a supported class schedule file.');
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '').split(',')[1];
      if (content) resolve(content);
      else reject(new Error('Could not read the selected schedule.'));
    };
    reader.onerror = () => reject(new Error('Could not read the selected schedule.'));
    reader.onabort = () => reject(new Error('Schedule file reading was cancelled.'));
    reader.readAsDataURL(file);
  });
}

function renderStudentQRCodes() {
  document.querySelectorAll('.qr-render').forEach(el => { el.innerHTML = ''; });
  const activeApts = state.db.appointments.filter(a => a.student_id === state.user.id && a.status === 'Active');
  activeApts.forEach(a => {
    const el = document.getElementById(`qr-${a.id}`);
    if (el && window.QRCode) {
      el.innerHTML = '';
      new QRCode(el, { text: a.qr_token, width: 140, height: 140 });
    }
  });
}

// ---------------- ACTIONS ----------------
function bindAuthEvents() {
  const lf = document.getElementById('loginForm');
  if (lf) lf.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: document.getElementById('loginIdent').value, password: document.getElementById('loginPass').value })
      });
      state.user = res.user;
      state.page = 'dashboard';
      setRouteHash('dashboard', true);
      localStorage.setItem('ease_user', JSON.stringify(res.user));
      applyTheme(res.user.theme);
      await loadState();
      render();
    } catch (err) { showToast(err.message); }
  };

  const ff = document.getElementById('forgotForm');
  if (ff) ff.onsubmit = async (e) => {
    e.preventDefault();
    const password = document.getElementById('forgotPassword').value;
    const confirmation = document.getElementById('forgotPasswordConfirm').value;
    if (password !== confirmation) {
      showToast('Passwords do not match.');
      return;
    }
    try {
      const res = await api('/api/password-reset', {
        method: 'POST',
        body: JSON.stringify({
          identifier: document.getElementById('forgotIdent').value,
          new_password: password
        })
      });
      showToast(res.message);
      state.authMode = 'login';
      render();
    } catch (err) { showToast(err.message); }
  };

  const rf = document.getElementById('registerForm');
  if (rf) rf.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        role: state.regRole,
        name: document.getElementById('regName').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPass').value,
      };
      if (state.regRole === 'student') {
        payload.year_level = document.getElementById('regYear').value;
        payload.student_type = document.getElementById('regType').value;
      } else {
        payload.faculty_id = document.getElementById('regEmpId').value;
      }
      const res = await api('/api/register', { method: 'POST', body: JSON.stringify(payload) });
      showToast(res.message);
      state.authMode = 'login';
      render();
    } catch (err) { showToast(err.message); }
  };

  const gr = document.getElementById('goRegister');
  if (gr) gr.onclick = (e) => { e.preventDefault(); state.authMode = 'register'; render(); };
  const gf = document.getElementById('goForgot');
  if (gf) gf.onclick = (e) => { e.preventDefault(); state.authMode = 'forgot'; render(); };
  const gl = document.getElementById('goLogin');
  if (gl) gl.onclick = (e) => { e.preventDefault(); state.authMode = 'login'; render(); };
  const bl = document.getElementById('backToLogin');
  if (bl) bl.onclick = (e) => { e.preventDefault(); state.authMode = 'login'; render(); };
  const bh = document.getElementById('backToHome');
  if (bh) bh.onclick = (e) => { e.preventDefault(); state.authMode = 'home'; render(); };
}

function bindAppEvents() {
  const scheduleForm = document.getElementById('classScheduleForm');
  const scheduleFile = document.getElementById('classScheduleFile');
  const scheduleStatus = document.getElementById('classScheduleStatus');
  const setScheduleStatus = (message, type = '') => {
    if (!scheduleStatus) return;
    scheduleStatus.textContent = message;
    scheduleStatus.classList.toggle('error', type === 'error');
    scheduleStatus.classList.toggle('success', type === 'success');
  };
  if (scheduleForm) scheduleForm.onsubmit = async event => {
    event.preventDefault();
    const file = scheduleFile && scheduleFile.files[0];
    if (!file) {
      setScheduleStatus('Choose a schedule file before uploading.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setScheduleStatus('Schedule files must be 10 MB or smaller.', 'error');
      return;
    }
    const submitButton = scheduleForm.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Processing...';
    }
    setScheduleStatus('Preparing schedule...');
    try {
      const extractedText = await extractScheduleText(file, setScheduleStatus);
      const payload = {
        student_id: state.user.id,
        filename: file.name
      };
      if (extractedText !== null) payload.extracted_text = extractedText;
      else payload.content = await readFileAsBase64(file);
      setScheduleStatus('Checking class days and times...');
      const preview = await api('/api/student/class-schedule', {
        method: 'POST',
        body: JSON.stringify({ ...payload, preview: true })
      });
      const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
      const previewLines = preview.class_schedule.slice(0, 12).map(meeting =>
        `${dayNames[Number(meeting.day)]}: ${formatClock(Number(meeting.start_min))}–${formatClock(Number(meeting.end_min))}`
      );
      const more = preview.class_schedule.length > previewLines.length
        ? `\n…and ${preview.class_schedule.length - previewLines.length} more meeting(s).` : '';
      const warnings = preview.warnings.length
        ? `\n\n${preview.warnings.length} additional row(s) could not be read.` : '';
      if (!window.confirm(`EASE recognized ${preview.class_schedule.length} class meeting(s) from ${file.name}:\n\n${previewLines.join('\n')}${more}${warnings}\n\nSave this schedule? You can replace it later.`)) {
        setScheduleStatus('Schedule preview cancelled; your current schedule was not changed.');
        return;
      }
      const result = await api('/api/student/class-schedule', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadState();
      setScheduleStatus(`Saved ${result.class_schedule.length} class meeting(s).`, 'success');
      showToast(`Schedule uploaded. ${result.class_schedule.length} class meeting(s) will be checked against appointments.`);
      if (result.warnings.length) showToast(`${result.warnings.length} schedule row(s) could not be read.`);
      render();
    } catch (error) {
      setScheduleStatus(`Upload failed: ${error.message}`, 'error');
      showToast(error.message);
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = 'Upload / Replace Schedule';
      }
    }
  };

  const rosterForm = document.getElementById('rosterImportForm');
  const rosterFile = document.getElementById('rosterFile');
  const uploadStatus = document.getElementById('rosterUploadStatus');
  const setUploadStatus = (message, type = '') => {
    if (!uploadStatus) return;
    uploadStatus.textContent = message;
    uploadStatus.classList.toggle('error', type === 'error');
    uploadStatus.classList.toggle('success', type === 'success');
  };
  if (rosterFile) rosterFile.onchange = () => {
    const file = rosterFile.files[0];
    setUploadStatus(file ? `Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB).` : 'Choose a .xlsx workbook, then select Upload Excel file.');
  };
  if (rosterForm) rosterForm.onsubmit = async (e) => {
    e.preventDefault();
    const file = rosterFile && rosterFile.files[0];
    if (!file) {
      setUploadStatus('Choose a .xlsx workbook before uploading.', 'error');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setUploadStatus('The selected file must have an .xlsx extension.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadStatus('The workbook must be 10 MB or smaller.', 'error');
      return;
    }

    const submitButton = rosterForm.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Uploading...';
    }
    setUploadStatus('Reading and uploading workbook...');
    try {
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const encoded = String(reader.result || '').split(',')[1];
          if (encoded) resolve(encoded);
          else reject(new Error('Could not read the selected workbook.'));
        };
        reader.onerror = () => reject(new Error('Could not read the selected workbook.'));
        reader.onabort = () => reject(new Error('Workbook reading was cancelled.'));
        reader.readAsDataURL(file);
      });
      const result = await api('/api/admin/import-users', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, content })
      });
      state.rosterImportReport = result;
      setUploadStatus(`Imported ${result.imported_count} contact(s).`, 'success');
      await loadState();
      showToast(`Imported ${result.imported_count} user(s).${result.issues.length ? ` ${result.issues.length} row(s) need attention.` : ''}`);
      render();
    } catch (err) {
      setUploadStatus(`Upload failed: ${err.message}`, 'error');
      showToast(err.message);
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = 'Upload Excel file';
      }
    }
  };

  const profileUsername = document.getElementById('profUser');
  const profileStudentId = document.getElementById('profStuId');
  const profileName = document.getElementById('profName');
  const profileEmail = document.getElementById('profEmail');
  if (profileUsername && profileStudentId) {
    const updateStudentUsernamePreview = () => {
      const srCode = profileEmail.value.split('@')[0];
      const digits = srCode.replace(/\D/g, '');
      let name = profileName.value.trim();
      if (name.includes(',')) name = name.split(',', 2)[1].trim();
      const firstName = name.split(/\s+/)[0] || '';
      profileStudentId.value = srCode;
      profileUsername.value = firstName && digits.length >= 3 ? `${firstName.toLowerCase()}${digits.slice(-3)}` : '';
    };
    if (profileName) profileName.oninput = updateStudentUsernamePreview;
    if (profileEmail) profileEmail.oninput = updateStudentUsernamePreview;
  }

  const pf = document.getElementById('profileForm');
  if (pf) pf.onsubmit = async (e) => {
    e.preventDefault();
    const payload = {
      id: state.user.id,
      name: document.getElementById('profName').value,
      username: document.getElementById('profUser').value,
      email: document.getElementById('profEmail').value,
      phone: document.getElementById('profPhone').value,
      new_password: document.getElementById('profNewPass').value || undefined
    };
    if (document.getElementById('profAdminId')) payload.admin_id = document.getElementById('profAdminId').value;
    if (document.getElementById('profFacId')) payload.faculty_id = document.getElementById('profFacId').value;
    if (document.getElementById('profDept')) payload.department = document.getElementById('profDept').value;
    if (document.getElementById('profStuId')) payload.student_id = document.getElementById('profStuId').value;
    try {
      const res = await api('/api/profile', { method: 'PUT', body: JSON.stringify(payload) });
      state.user = res.user;
      localStorage.setItem('ease_user', JSON.stringify(res.user));
      await loadState();
      showToast('Profile details updated!');
      render();
    } catch (err) { showToast(err.message); }
  };

  const af = document.getElementById('availForm');
  const avStartSelect = document.getElementById('avStart');
  if (avStartSelect) avStartSelect.addEventListener('change', updateAvailabilityEndOptions);
  updateAvailabilityEndOptions();
  const availabilityInputs = ['avDate', 'avStart', 'avEnd', 'avCapacity']
    .map(id => document.getElementById(id))
    .filter(Boolean);
  availabilityInputs.forEach(input => {
    input.addEventListener('input', updateAvailabilityDraft);
    input.addEventListener('change', updateAvailabilityDraft);
  });
  const capacityInput = document.getElementById('avCapacity');
  ['decreaseAvailabilityCapacity', 'increaseAvailabilityCapacity'].forEach((id, index) => {
    const button = document.getElementById(id);
    if (button && capacityInput) button.addEventListener('click', () => {
      const current = Math.min(5, Math.max(1, parseInt(capacityInput.value, 10) || 1));
      capacityInput.value = String(Math.min(5, Math.max(1, current + (index === 0 ? -1 : 1))));
      updateAvailabilityDraft();
    });
  });
  updateAvailabilityDraft();
  if (af) af.onsubmit = async (e) => {
    e.preventDefault();
    const availability = {
      adviser_id: state.user.id,
      date: document.getElementById('avDate').value,
      start_time: document.getElementById('avStart').value,
      end_time: document.getElementById('avEnd').value,
      capacity: Number(document.getElementById('avCapacity').value)
    };
    state.availabilityDraft = {
      date: availability.date,
      start_time: availability.start_time,
      end_time: availability.end_time,
      capacity: availability.capacity
    };
    try {
      await api('/api/availability', {
        method: 'POST',
        body: JSON.stringify(availability)
      });
      await loadState();
      showToast('Availability slot added.');
      render();
    } catch (err) { showToast(err.message); }
  };

  const perf = document.getElementById('periodForm');
  if (perf) perf.onsubmit = async (e) => {
    e.preventDefault();
    await api('/api/periods', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('perName').value,
        start_date: document.getElementById('perStart').value,
        end_date: document.getElementById('perEnd').value,
        slot_length: document.getElementById('perLen').value
      })
    });
    await loadState();
    showToast('Evaluation period created.');
    render();
  };

}

window.setRegRole = (r) => { state.regRole = r; render(); };
window.setAuthMode = (mode) => {
  if (!['login', 'register'].includes(mode)) return;
  state.authMode = mode;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
window.goHome = () => {
  state.authMode = 'home';
  clearRouteHash();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
window.toggleLandingTheme = () => {
  applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
  render();
};
window.nav = (p) => {
  if (!state.user || !getNavItems(state.user.role).some(item => item.id === p)) return;
  if (state.user.role === 'adviser' && state.page !== p) {
    state.scanResult = null;
    state.scanRequestId += 1;
  }
  stopScanner();
  state.page = p;
  setRouteHash(p);
  saveViewState();
  render();
};
window.logout = async () => {
  try {
    await api('/api/logout', { method: 'POST' });
  } catch (err) {
    showToast(`Could not end session: ${err.message}`);
    return;
  }
  stopScanner();
  if (state.adminRefreshTimer) {
    clearInterval(state.adminRefreshTimer);
    state.adminRefreshTimer = null;
  }
  state.user = null;
  clearLocalSession();
  render();
};
window.refreshDisplayedData = async () => {
  if (!state.user || state.isRefreshing) return;
  const scheduleFile = document.getElementById('classScheduleFile');
  if (scheduleFile && scheduleFile.files.length) {
    showToast('Upload or clear the selected class schedule before refreshing.');
    return;
  }
  state.isRefreshing = true;
  render();
  try {
    const session = await api('/api/session');
    if (!session.user || session.user.id !== state.user.id) {
      clearLocalSession();
      showToast('Your session expired. Sign in again to continue.');
      return;
    }
    state.user = session.user;
    await loadState();
    showToast('Latest system information loaded.');
  } catch (error) {
    showToast(`Refresh failed: ${error.message}`);
  } finally {
    state.isRefreshing = false;
    render();
  }
};
window.selectAdviser = (id) => {
  state.booking.adviserId = id;
  const days = getAdviserDays(id);
  if (!days.some(day => day.date === state.booking.date)) {
    state.booking.date = days.length ? days[0].date : '';
    state.booking.dateLabel = days.length ? days[0].label : '';
    state.booking.time = '';
    state.booking.calendarMonth = state.booking.date ? state.booking.date.slice(0, 7) : '';
  }
  render();
};
window.changeBookingCalendarMonth = (offset) => {
  const [year, month] = state.booking.calendarMonth.split('-').map(Number);
  if (!year || !month) return;
  const nextMonth = new Date(year, month - 1 + Number(offset), 1);
  state.booking.calendarMonth = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`;
  render();
};
window.pickDay = (date) => {
  state.booking.date = date;
  state.booking.dateLabel = localDateLabel(date);
  state.booking.time = '';
  state.booking.calendarMonth = date.slice(0, 7);
  render();
};
window.pickTime = (t) => { state.booking.time = t; render(); };
window.useRecommendedSlot = (adviserId, date, time) => {
  state.booking.adviserId = adviserId;
  state.booking.date = date;
  state.booking.dateLabel = localDateLabel(date);
  state.booking.time = time;
  state.booking.calendarMonth = date.slice(0, 7);
  render();
};
window.setAdminTab = (t) => { state.adminTab = t; render(); };
window.setStudentRosterFilter = (filter, value) => {
  if (filter === 'year') state.studentYearFilter = value;
  if (filter === 'section') state.studentSectionFilter = value;
  render();
};
window.setAdviserFilter = (filter, value) => {
  if (filter === 'year') state.adviserYearFilter = value;
  if (filter === 'type') state.adviserTypeFilter = value;
  render();
};
window.setAdviserProgressDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  state.adviserProgressDate = date;
  render();
};

window.confirmBooking = async () => {
  if (!state.booking.adviserId || !state.booking.date || !state.booking.time) {
    showToast('Choose an adviser, date, and available time.');
    return;
  }
  try {
    await api('/api/appointments', {
      method: 'POST',
      body: JSON.stringify({
        student_id: state.user.id,
        adviser_id: state.booking.adviserId,
        date: state.booking.date,
        date_label: state.booking.dateLabel,
        time: state.booking.time
      })
    });
    await loadState();
    showToast('Pre-enrollment Evaluation booked!');
    state.page = 'qrcodes';
    setRouteHash('qrcodes');
    render();
  } catch (err) { showToast(err.message); }
};

window.updateAptStatus = async (id, status, fromScanner = false) => {
  try {
    const result = await api('/api/appointments/status', { method: 'PUT', body: JSON.stringify({ id, status }) });
    await loadState();
    if (fromScanner && state.scanResult && state.scanResult.appointment) state.scanResult.appointment = result.appointment;
    showToast(`Appointment marked as ${status}.`);
    render();
  } catch (error) { showToast(error.message); }
};

window.rescheduleAppointment = async (id) => {
  const date = document.getElementById(`reschedule-date-${id}`).value;
  const time = document.getElementById(`reschedule-time-${id}`).value;
  if (!date) return showToast('Choose a reschedule date.');
  try {
    await api('/api/appointments/reschedule', {
      method: 'PUT',
      body: JSON.stringify({ id, date, time })
    });
    await loadState();
    showToast('Appointment rescheduled.');
    render();
  } catch (err) { showToast(err.message); }
};

window.approveUser = async (id) => {
  await api('/api/users/approve', { method: 'PUT', body: JSON.stringify({ id }) });
  await loadState();
  showToast('User approved!');
  render();
};

window.assignAdviser = async (student_id, adviser_id) => {
  await api('/api/users/assign', { method: 'PUT', body: JSON.stringify({ student_id, adviser_id }) });
  await loadState();
  showToast('Adviser assigned!');
  render();
};

window.setPeriodStatus = async (id, status) => {
  await api('/api/periods/status', { method: 'PUT', body: JSON.stringify({ id, status }) });
  await loadState();
  showToast(`Period set to ${status}.`);
  render();
};

window.deleteAvail = async (id) => {
  await api(`/api/availability?id=${id}`, { method: 'DELETE' });
  await loadState();
  showToast('Availability removed.');
  render();
};

window.markAllRead = async () => {
  await api('/api/notifications/read', { method: 'PUT', body: JSON.stringify({ user_id: state.user.id }) });
  await loadState();
  render();
};

window.changeTheme = async (theme) => {
  applyTheme(theme);
  await api('/api/profile', { method: 'PUT', body: JSON.stringify({ id: state.user.id, theme }) });
  state.user.theme = theme;
  localStorage.setItem('ease_user', JSON.stringify(state.user));
  render();
};

window.toggleNotif = async (field, val) => {
  await api('/api/profile', { method: 'PUT', body: JSON.stringify({ id: state.user.id, [field]: val }) });
  state.user[field] = val;
  localStorage.setItem('ease_user', JSON.stringify(state.user));
  showToast('Notification preference saved.');
};

window.uploadProfilePic = (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    const res = await api('/api/profile', { method: 'PUT', body: JSON.stringify({ id: state.user.id, avatar: reader.result }) });
    state.user = res.user;
    localStorage.setItem('ease_user', JSON.stringify(res.user));
    await loadState();
    showToast('Profile picture updated!');
    render();
  };
  reader.readAsDataURL(file);
};

window.downloadQR = (elId, filename) => {
  const canvas = document.querySelector(`#${elId} canvas`);
  if (!canvas) return showToast('QR not ready.');
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${filename}.png`;
  a.click();
};

// ---------------- WORKING QR SCANNER ----------------
window.lookupQRCode = async (codeOverride) => {
  const code = (codeOverride || document.getElementById('manualQrInput')?.value || '').trim();
  if (!code) return showToast('Enter an SR-code or QR token.');
  const requestId = ++state.scanRequestId;
  try {
    const result = await api(`/api/qr/lookup?code=${encodeURIComponent(code)}`);
    if (requestId !== state.scanRequestId || state.page !== 'scanner') return;
    state.scanResult = result;
  } catch (err) {
    if (requestId !== state.scanRequestId || state.page !== 'scanner') return;
    state.scanResult = { error: err.message };
  }
  render();
};

window.startCameraScanner = async () => {
  stopScanner();
  const video = document.getElementById('qrVideo');
  const canvas = document.getElementById('qrCanvas');
  const ph = document.getElementById('cameraPlaceholder');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    state.scannerStream = stream;
    video.srcObject = stream;
    video.classList.remove('hidden');
    ph.classList.add('hidden');
    const ctx = canvas.getContext('2d');
    state.scannerTimer = setInterval(() => {
      if (video.readyState === video.HAVE_ENOUGH_DATA && window.jsQR) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const qr = jsQR(imgData.data, imgData.width, imgData.height);
        if (qr && qr.data) {
          stopScanner();
          showToast('QR Code detected!');
          lookupQRCode(qr.data);
        }
      }
    }, 300);
  } catch (err) {
    showToast('Camera unavailable. Use Upload QR Image or Manual SR-Code.');
  }
};

window.stopCameraScanner = () => { stopScanner(); render(); };

window.decodeQRFile = (event) => {
  const file = event.target.files[0];
  if (!file || !window.jsQR) return;
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const qr = jsQR(data.data, data.width, data.height);
    if (qr && qr.data) {
      showToast('QR Image decoded!');
      lookupQRCode(qr.data);
    } else {
      showToast('No QR code found in image.');
    }
  };
  img.src = URL.createObjectURL(file);
};

// Init
window.addEventListener('popstate', restoreRouteFromHistory);
initializeApp();

window.addEventListener('focus', async () => {
  if (state.user?.role === 'admin') {
    await loadState();
    if (state.page !== 'manage_users') render();
  }
});

document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && state.user?.role === 'admin') {
    await loadState();
    if (state.page !== 'manage_users') render();
  }
});
