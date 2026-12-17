import { type Locator, type Page } from '@playwright/test';

export class BoardPage {
  readonly newTask: Locator;
  readonly addButton: Locator;
  readonly items: Locator;
  readonly count: Locator;
  readonly error: Locator;
  readonly signOut: Locator;

  constructor(private readonly page: Page) {
    this.newTask = page.getByLabel('New task');
    this.addButton = page.getByRole('button', { name: 'Add' });
    this.items = page.getByTestId('task-item');
    this.count = page.getByTestId('task-count');
    this.error = page.locator('#task-error');
    this.signOut = page.getByRole('button', { name: 'Sign out' });
  }

  item(title: string) {
    return this.items.filter({ hasText: title });
  }

  async add(title: string) {
    await this.newTask.fill(title);
    await this.addButton.click();
  }

  async complete(title: string) {
    await this.page.getByLabel(`Complete ${title}`).check();
  }

  async remove(title: string) {
    await this.page.getByRole('button', { name: `Delete ${title}` }).click();
  }
}
