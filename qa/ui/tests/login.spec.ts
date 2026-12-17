import { test, expect, credentials } from '../fixtures';

test.describe('Login', () => {
  test('signs in with valid credentials', async ({ loginPage, boardPage }) => {
    await loginPage.goto();
    await loginPage.login(credentials.username, credentials.password);
    await expect(boardPage.newTask).toBeVisible();
  });

  test('shows an error with a wrong password', async ({ loginPage, boardPage }) => {
    await loginPage.goto();
    await loginPage.login(credentials.username, 'wrong-password');
    await expect(loginPage.error).toHaveText('Invalid username or password');
    await expect(boardPage.newTask).toBeHidden();
  });

  test('signs out and returns to the login form', async ({ signedIn, loginPage }) => {
    await signedIn.signOut.click();
    await expect(loginPage.submit).toBeVisible();
  });
});
