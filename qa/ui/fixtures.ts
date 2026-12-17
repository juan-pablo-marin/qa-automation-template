import { test as base } from '@playwright/test';
import { LoginPage } from './pages/login.page';
import { BoardPage } from './pages/board.page';

export const credentials = {
  username: process.env.APP_USER || 'qa',
  password: process.env.APP_PASSWORD || 'qa-password',
};

type Fixtures = { loginPage: LoginPage; boardPage: BoardPage; signedIn: BoardPage };

export const test = base.extend<Fixtures>({
  loginPage: async ({ page }, use) => use(new LoginPage(page)),
  boardPage: async ({ page }, use) => use(new BoardPage(page)),
  // A page that is already signed in, for tests that are not about login.
  signedIn: async ({ loginPage, boardPage }, use) => {
    await loginPage.goto();
    await loginPage.login(credentials.username, credentials.password);
    await boardPage.newTask.waitFor();
    await use(boardPage);
  },
});

export { expect } from '@playwright/test';
