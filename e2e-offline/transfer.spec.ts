import { test, expect, ready, goOffline } from './helpers/site';

for (const manual of [false, true]) {
  test(`offline export keeps the board and supports ${manual ? 'manual' : 'clipboard'} copy`, async ({
    page,
    context,
    site,
    browserName,
  }, testInfo) => {
    if (manual && testInfo.project.name === 'portrait')
      await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript((manual) => {
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          async writeText(code: string) {
            if (manual) throw new Error('Clipboard access unavailable');
            sessionStorage.setItem('test-clipboard', code);
          },
        },
      });
      localStorage.setItem('cat-territory-progress-migrated-v3', '1');
      localStorage.setItem('cat-territory-current-level-v3', '2');
    }, manual);
    await page.goto(site.url);
    await expect(page.getByRole('grid')).toBeVisible();
    await ready(page);
    await goOffline(context, site, browserName);
    await page.reload();
    const cell = page.locator('[data-cell-index="0"]');
    await cell.press('Space');
    await expect(cell.locator('.mark-x')).toHaveCount(1);
    const help = page.getByRole('button', { name: 'How to play' });
    await help.click();
    const entry = page.getByRole('button', { name: 'Transfer to Telegram' });
    await expect(entry).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('entry.png'),
      animations: 'disabled',
      scale: 'css',
    });
    await entry.click();
    const button = page.getByRole('button', { name: 'Copy transfer code' });
    const link = page.getByRole('link', { name: 'Open Telegram' });
    const clipboard = () =>
      page.evaluate(() => sessionStorage.getItem('test-clipboard'));
    await expect(link).toHaveCount(0);
    expect(await clipboard()).toBeNull();
    await page.evaluate(() => {
      window.addEventListener(
        'cat-territory-before-game-release',
        (event) => event.preventDefault(),
        { once: true },
      );
    });
    await button.click();
    await expect(page.getByRole('status')).toContainText(
      'Couldn’t save this board',
    );
    await expect(link).toHaveCount(0);
    expect(await clipboard()).toBeNull();
    await button.click();
    await expect(link).toHaveAttribute(
      'href',
      'https://t.me/WhereCatsNapBot?startapp&mode=fullscreen',
    );
    const field = page.getByRole('textbox', { name: 'Transfer code' });
    const format = /^WCN1\.\d{10}\.[a-f0-9]{32}\.[A-Za-z0-9_-]+$/;
    if (manual) {
      await expect(field).toBeFocused();
      await expect(field).toHaveValue(format);
      expect(
        await field.evaluate(
          (el: HTMLInputElement) =>
            el.selectionStart === 0 && el.selectionEnd === el.value.length,
        ),
      ).toBe(true);
      expect(await clipboard()).toBeNull();
    } else {
      await expect(field).toHaveCount(0);
      expect(await clipboard()).toMatch(format);
    }
    await expect(page.getByRole('status')).toContainText('Level 3');
    await page.screenshot({
      path: testInfo.outputPath('transfer.png'),
      animations: 'disabled',
      scale: 'css',
    });
    await page.keyboard.press('Escape');
    await expect(entry).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(help).toBeFocused();
    await page.reload();
    await expect(cell.locator('.mark-x')).toHaveCount(1);
  });
}
