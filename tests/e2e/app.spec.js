import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function attachStrictListeners(page, { allowPaths = [] } = {}) {
  const issues = [];

  page.on('pageerror', (err) => {
    issues.push(`pageerror: ${err.message}`);
  });

  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      const text = msg.text();
      // Ignore known benign Chromium/Next prefetch or intentional test mocks if any
      if (text.includes('Download the React DevTools')) return;
      issues.push(`console.${type}: ${text}`);
    }
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400) {
      if (allowPaths.some((p) => url.includes(p))) return;
      issues.push(`HTTP ${status} on ${url}`);
    }
  });

  return issues;
}

test.describe('QuizAI End-to-End & Console-Clean Suite', () => {
  test('OAuth buttons render and mocked OAuth signin flow triggers cleanly', async ({ page }) => {
    const issues = attachStrictListeners(page);

    await page.route('**/api/auth/enabled-providers', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          providers: { github: true, facebook: true, twitter: true, google: true },
        }),
      });
    });

    await page.goto('/login');
    await expect(page.locator('button[data-provider="github"]')).toBeEnabled();
    await expect(page.locator('button[data-provider="facebook"]')).toBeEnabled();
    await expect(page.locator('button[data-provider="twitter"]')).toBeEnabled();
    await expect(page.locator('button[data-provider="google"]')).toBeEnabled();

    // Mock NextAuth CSRF + provider signin redirect
    await page.route('**/api/auth/signin/github**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ url: 'http://127.0.0.1:3100/login?mockOAuth=ok' }),
      });
    });

    await page.locator('button[data-provider="github"]').click();
    expect(issues).toEqual([]);
  });

  test('Full user lifecycle: register -> verify -> login -> reload persistence -> quiz AI -> take -> coach -> flashcards -> analytics/export -> live room (host + 2 players) -> logout', async ({
    page,
    browser,
    request,
  }) => {
    const issues = attachStrictListeners(page);
    const email = `e2e_${Date.now()}@example.store`;
    const password = 'StrongE2E#Password9';

    // 1. Register with strength meter check
    await page.goto('/register');
    await page.getByLabel('Full Name').fill('E2E Learner');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await expect(page.getByText('Strong')).toBeVisible();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();

    // 2. Fetch real SMTP verification email link and verify
    const mailRes = await request.get(
      `http://127.0.0.1:4099/e2e/last-email?to=${encodeURIComponent(email)}`
    );
    const mailJson = await mailRes.json();
    expect(mailJson.found).toBe(true);
    expect(mailJson.verifyUrl).toBeTruthy();

    await page.goto(mailJson.verifyUrl);
    await expect(page.getByText('Email verified successfully')).toBeVisible();

    // 3. Login and check session persistence across reload
    await page.getByRole('link', { name: 'Continue to Sign in' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await page.waitForURL('**/dashboard');
    await expect(page.getByRole('heading', { name: 'Your Quizzes' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your Quizzes' })).toBeVisible();

    // 4. Create quiz via AI wizard (mocked OpenRouter on port 4099)
    await page.goto('/dashboard/quiz/create');
    await page.getByLabel(/Topic \/ Prompt/i).fill('Cell biology and mitochondria');
    await page.getByRole('button', { name: /Next: Settings/i }).click();
    await page.locator('input[type="number"]').first().fill('2');
    await page.getByRole('button', { name: /Next: Review/i }).click();
    await page.getByRole('button', { name: /Generate Quiz/i }).click();

    await page.waitForURL('**/dashboard/quiz/*/edit');
    const editUrl = page.url();
    const quizId = editUrl.match(/\/dashboard\/quiz\/([^/]+)\/edit/)?.[1];
    expect(quizId).toBeTruthy();

    // 5. Take the quiz (miss Q1 intentionally to trigger flashcards & study coach, ace Q2)
    await page.goto(`/dashboard/quiz/${quizId}/view`);
    await expect(page.getByText(/E2E Quiz Question 1/i)).toBeVisible();
    await page.getByText('Golgi Apparatus').click(); // Wrong on Q1
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('Mitochondria').click(); // Correct on Q2
    await page.getByRole('button', { name: /Submit Quiz/i }).click();

    await expect(page.getByText('Quiz Completed!')).toBeVisible();
    await page.getByRole('link', { name: /View Detailed Review/i }).click();
    await page.waitForURL('**/dashboard/quiz/response/*');

    // 6. Trigger AI Study Coach
    await page.getByRole('button', { name: /Analyze My Mistakes/i }).click();
    await expect(page.getByText('Cellular Respiration', { exact: true })).toBeVisible();

    // 7. Review SM-2 Flashcard created from missed Q1
    await page.goto('/dashboard/flashcards');
    await expect(page.getByRole('button', { name: /Show Answer/i })).toBeVisible();
    await page.getByRole('button', { name: /Show Answer/i }).click();
    await page.getByRole('button', { name: /Good/i }).click();
    await expect(page.getByText(/All caught up for today!/i)).toBeVisible();

    // 8. Creator Analytics + CSV export check
    await page.goto(`/dashboard/quiz/${quizId}/responses`);
    await expect(page.getByText(/Pass \/ Fail Ratio/i)).toBeVisible();
    const csvRes = await page.request.get(`/api/quiz/${quizId}/export?format=csv`);
    expect(csvRes.status()).toBe(200);
    expect(await csvRes.text()).toContain('Participant,Score (%)');

    // 9. Live Quiz Room: Host + 2 Players
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Host live room/i }).first().click();
    await page.waitForURL('**/room/*');
    const roomUrl = page.url().split('?')[0];

    const p1Context = await browser.newContext();
    const p2Context = await browser.newContext();
    const p1Page = await p1Context.newPage();
    const p2Page = await p2Context.newPage();
    const p1Issues = attachStrictListeners(p1Page);
    const p2Issues = attachStrictListeners(p2Page);

    await p1Page.goto(roomUrl);
    await p1Page.getByLabel('Player nickname').fill('Alpha');
    await p1Page.getByRole('button', { name: 'Join Game' }).click();

    await p2Page.goto(roomUrl);
    await p2Page.getByLabel('Player nickname').fill('Beta');
    await p2Page.getByRole('button', { name: 'Join Game' }).click();

    await expect(page.getByText('Alpha', { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Beta', { exact: true })).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Start Live Quiz/i }).click();
    await expect(p1Page.getByText('Mitochondria')).toBeVisible({ timeout: 10000 });
    await p1Page.getByRole('button', { name: 'Mitochondria' }).click();
    await p2Page.getByRole('button', { name: 'Golgi Apparatus' }).click();

    await page.getByRole('button', { name: /Reveal Answer/i }).click();
    await expect(page.getByText(/Live Standings/i)).toBeVisible();

    await p1Context.close();
    await p2Context.close();

    // 10. Verify BYOK API keys panel + provider links & visit every remaining route
    await page.goto('/dashboard/settings/profile');
    await expect(page.locator('a[href="https://openrouter.ai/keys"]')).toBeVisible();
    await expect(page.locator('a[href="https://aistudio.google.com/apikey"]')).toBeVisible();
    await page.getByRole('textbox', { name: 'OpenRouter API Key' }).fill('e2e-user-byok-key');
    await page.getByRole('button', { name: /Save Keys to Browser/i }).click();
    await expect(page.getByText(/Using browser keys/i)).toBeVisible();
    await page.getByRole('button', { name: /Clear Keys/i }).click();
    await expect(page.getByText(/Using server keys/i)).toBeVisible();

    for (const routePath of [
      '/',
      '/leaderboard',
      '/feedback',
      '/room',
      '/dashboard/quiz/myresponses',
      '/dashboard/settings',
      '/dashboard/settings/delete-account',
    ]) {
      await page.goto(routePath);
      await page.waitForLoadState('networkidle');
    }

    // 11. Logout & verify middleware protects /dashboard
    await page.goto('/dashboard');
    await page.getByRole('button', { name: /account menu/i }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL('**/login**');

    await page.goto('/dashboard');
    await page.waitForURL('**/login?callbackUrl=%2Fdashboard');

    expect(p1Issues).toEqual([]);
    expect(p2Issues).toEqual([]);
    expect(issues).toEqual([]);
  });

  test('Accessibility (axe WCAG AA) check on key pages', async ({ page }) => {
    const issues = attachStrictListeners(page);
    for (const routePath of ['/', '/login', '/register', '/leaderboard', '/room']) {
      await page.goto(routePath);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const seriousOrCritical = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      expect(seriousOrCritical, `Axe violations on ${routePath}`).toEqual([]);
    }
    expect(issues).toEqual([]);
  });
});
