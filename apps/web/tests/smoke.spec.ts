import { expect, test } from '@playwright/test';

test('unauthenticated visitor sees the login form only', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '登录' })).toBeVisible();
  await expect(page.getByLabel('邮箱')).toBeVisible();
  await expect(page.getByTestId('ontology-object')).toHaveCount(0);
});

test('sales only sees the granted object and rows; no cost, no admin users', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('邮箱').fill('sales@local.test');
  await page.getByLabel('密码').fill('dev-password-123');
  await page.getByRole('button', { name: '登录' }).click();

  await expect(page.getByTestId('current-user')).toContainText('业务员甲');
  await expect(page.getByTestId('current-role')).toContainText('业务员');
  await expect(page.getByTestId('ontology-object')).toHaveCount(1);
  await expect(page.getByTestId('ontology-object')).toContainText('订单');

  await page.getByTestId('ontology-object').click();
  await expect(page.getByTestId('data-table')).toBeVisible();
  await expect(page.getByTestId('data-row')).toHaveCount(2);
  await expect(page.getByTestId('data-table')).toContainText('ORD-002');
  await expect(page.getByTestId('data-table')).toContainText('ORD-003');
  await expect(page.getByTestId('data-table')).not.toContainText('ORD-001');
  await expect(page.getByTestId('data-table')).not.toContainText('成本');
  await expect(page.getByTestId('admin-users')).toHaveCount(0);
});

test('admin sees the user management list', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('邮箱').fill('admin@local.test');
  await page.getByLabel('密码').fill('dev-password-123');
  await page.getByRole('button', { name: '登录' }).click();

  await expect(page.getByTestId('admin-users')).toBeVisible();
  await expect(page.getByTestId('admin-users')).toContainText('admin@local.test');
  await expect(page.getByTestId('admin-users')).toContainText('sales@local.test');
  await expect(page.getByTestId('admin-users')).toContainText('本体管理员');
});

test('a user with no role sees the empty state', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await fetch('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '无角色用户', email: 'norole@local.test', password: 'password123' }),
    });
  });
  await page.getByLabel('邮箱').fill('norole@local.test');
  await page.getByLabel('密码').fill('password123');
  await page.getByRole('button', { name: '登录' }).click();

  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(page.getByTestId('ontology-object')).toHaveCount(0);
});
