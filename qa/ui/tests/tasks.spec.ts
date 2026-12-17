import { test, expect } from '../fixtures';

// Each test uses a unique title, so tests can run in parallel against the same app.
const unique = (label: string) => `${label} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

test.describe('Tasks', () => {
  test('adds a task', async ({ signedIn }) => {
    const title = unique('Write test plan');
    await signedIn.add(title);
    await expect(signedIn.item(title)).toBeVisible();
    await expect(signedIn.newTask).toHaveValue('');
  });

  test('completes a task', async ({ signedIn }) => {
    const title = unique('Run regression');
    await signedIn.add(title);
    await signedIn.complete(title);
    await expect(signedIn.item(title)).toHaveClass(/done/);
  });

  test('deletes a task', async ({ signedIn }) => {
    const title = unique('Obsolete task');
    await signedIn.add(title);
    await expect(signedIn.item(title)).toBeVisible();
    await signedIn.remove(title);
    await expect(signedIn.item(title)).toHaveCount(0);
  });

  test('does not add an empty task', async ({ signedIn }) => {
    await signedIn.add('   ');
    await expect(signedIn.error).toHaveText('title is required');
  });
});
