let token = sessionStorage.getItem('token');
const $ = (id) => document.getElementById(id);

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

function show(view) {
  $('login-view').classList.toggle('hidden', view !== 'login');
  $('board-view').classList.toggle('hidden', view !== 'board');
}

async function render() {
  const tasks = await api('GET', '/api/tasks');
  $('task-count').textContent = `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`;
  $('task-list').replaceChildren(...tasks.map((task) => {
    const li = document.createElement('li');
    li.className = task.done ? 'done' : '';
    li.dataset.testid = 'task-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = task.done;
    checkbox.setAttribute('aria-label', `Complete ${task.title}`);
    checkbox.addEventListener('change', async () => {
      await api('PATCH', `/api/tasks/${task.id}`, { done: checkbox.checked });
      render();
    });

    const title = document.createElement('span');
    title.textContent = task.title;

    const remove = document.createElement('button');
    remove.className = 'secondary';
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete ${task.title}`);
    remove.addEventListener('click', async () => {
      await api('DELETE', `/api/tasks/${task.id}`);
      render();
    });

    li.append(checkbox, title, remove);
    return li;
  }));
}

$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('login-error').textContent = '';
  try {
    const data = await api('POST', '/api/login', { username: $('username').value, password: $('password').value });
    token = data.token;
    sessionStorage.setItem('token', token);
    show('board');
    await render();
  } catch {
    $('login-error').textContent = 'Invalid username or password';
  }
});

$('task-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('task-error').textContent = '';
  try {
    await api('POST', '/api/tasks', { title: $('task-title').value });
    $('task-title').value = '';
    await render();
  } catch (err) {
    $('task-error').textContent = err.message;
  }
});

$('logout').addEventListener('click', () => {
  token = null;
  sessionStorage.removeItem('token');
  show('login');
});

if (token) {
  show('board');
  render().catch(() => { sessionStorage.removeItem('token'); token = null; show('login'); });
}
